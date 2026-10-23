import {
  categoryFromRules,
  mapPlaidAccountType,
  openingBalanceFor,
  plaidAmountToCents,
  plaidBalanceToStored,
  plaidMerchant,
} from "@budget/core";
import { accounts, and, ensureHousehold, eq, inArray, plaidItems, sql, transactionSplits, transactions, type Database, type Scope } from "@budget/db";
import { TRPCError } from "@trpc/server";

import { decryptToken } from "./crypto";
import { PlaidApiError, type PlaidAccount, type PlaidConfig, type PlaidTransaction } from "./plaid";
import { loadRules } from "./queries";

export type SyncResult = { added: number; modified: number; removed: number };

const MAX_PAGES = 200;
const MAX_RESTARTS = 3;
const CHUNK = 200;

const chunks = <T>(items: readonly T[]): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
};

type Changes = { added: PlaidTransaction[]; modified: PlaidTransaction[]; removed: string[]; cursor: string | null };

/**
 * Reads every page of changes since `startCursor`. If the bank's data changes while pages are being read, Plaid asks
 * for a fresh start from the same cursor, so the loop restarts a few times before giving up. "Not ready yet" (a
 * brand-new link whose history is still being fetched) is not an error: there is simply nothing to read yet.
 */
async function pullChanges(plaid: PlaidConfig, accessToken: string, startCursor: string | null): Promise<Changes> {
  for (let attempt = 0; attempt < MAX_RESTARTS; attempt++) {
    const changes: Changes = { added: [], modified: [], removed: [], cursor: startCursor };
    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const result = await plaid.gateway.syncTransactions(accessToken, changes.cursor);
        changes.added.push(...result.added);
        changes.modified.push(...result.modified);
        changes.removed.push(...result.removed);
        // An empty cursor means "nothing yet": keep what we had.
        if (result.nextCursor !== "") changes.cursor = result.nextCursor;
        if (!result.hasMore) return changes;
      }
      throw new Error("Too many pages");
    } catch (error) {
      if (error instanceof PlaidApiError && error.code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION") continue;
      if (error instanceof PlaidApiError && error.code === "PRODUCT_NOT_READY") {
        return { added: [], modified: [], removed: [], cursor: startCursor };
      }
      throw error;
    }
  }
  throw new Error("The bank's data kept changing during the sync");
}

/** Finds our row for each of the bank's accounts, creating the ones we haven't seen. USD only for now. */
async function upsertAccounts(
  db: Database,
  scope: Scope,
  item: { id: string; institutionName: string | null },
  bankAccounts: PlaidAccount[],
) {
  const usable = bankAccounts.filter((account) => (account.currency ?? "USD") === "USD");
  const existing = usable.length
    ? await db
        .select({ id: accounts.id, plaidAccountId: accounts.plaidAccountId })
        .from(accounts)
        .where(and(eq(accounts.householdId, scope.householdId), inArray(accounts.plaidAccountId, usable.map((a) => a.accountId))))
    : [];
  const byPlaidId = new Map(existing.map((row) => [row.plaidAccountId, row.id]));

  const result = new Map<string, { id: string; account: PlaidAccount }>();
  for (const account of usable) {
    let id = byPlaidId.get(account.accountId);
    if (!id) {
      const [created] = await db
        .insert(accounts)
        .values({
          userId: scope.userId,
          householdId: scope.householdId,
          name: account.name.slice(0, 80),
          type: mapPlaidAccountType(account.type, account.subtype),
          institution: item.institutionName,
          plaidItemId: item.id,
          plaidAccountId: account.accountId,
          mask: account.mask,
        })
        .returning({ id: accounts.id });
      id = created!.id;
    }
    result.set(account.accountId, { id, account });
  }
  return result;
}

/** Applies what the bank reported to our transactions. Safe to run twice: rows are matched on the bank's id. */
async function applyChanges(
  db: Database,
  scope: Scope,
  accountIds: Map<string, { id: string }>,
  changes: Changes,
): Promise<SyncResult> {
  // Pending transactions are skipped: when one posts the bank removes it and adds the settled one.
  const posted = [...changes.added, ...changes.modified].filter((t) => !t.pending && accountIds.has(t.accountId));
  // If the same id appears twice (added, then modified), the later one wins.
  const latest = new Map(posted.map((t) => [t.transactionId, t]));

  const existing = new Map<string, { id: string; amountCents: number }>();
  for (const ids of chunks([...latest.keys()])) {
    const rows = await db
      .select({ id: transactions.id, plaidTransactionId: transactions.plaidTransactionId, amountCents: transactions.amountCents })
      .from(transactions)
      .where(and(eq(transactions.householdId, scope.householdId), inArray(transactions.plaidTransactionId, ids)));
    for (const row of rows) existing.set(row.plaidTransactionId!, row);
  }

  const rules = await loadRules(db, scope.householdId);
  const toInsert: (typeof transactions.$inferInsert)[] = [];
  let modified = 0;

  for (const t of latest.values()) {
    const amountCents = plaidAmountToCents(t.amount);
    const merchant = plaidMerchant(t.merchantName, t.name);
    const accountId = accountIds.get(t.accountId)!.id;
    const current = existing.get(t.transactionId);

    if (!current) {
      toInsert.push({
        userId: scope.userId,
        householdId: scope.householdId,
        accountId,
        categoryId: categoryFromRules(rules, { merchant, amountCents }),
        date: t.date,
        amountCents,
        merchant,
        plaidTransactionId: t.transactionId,
      });
      continue;
    }

    // The bank owns amount, date and merchant; the person's category and notes are never touched.
    await db
      .update(transactions)
      .set({ accountId, date: t.date, amountCents, merchant })
      .where(and(eq(transactions.id, current.id), eq(transactions.householdId, scope.householdId)));
    // Splits add up to the old amount, so a new amount invalidates them (same rule as editing by hand).
    if (current.amountCents !== amountCents) {
      await db.delete(transactionSplits).where(and(eq(transactionSplits.transactionId, current.id), eq(transactionSplits.householdId, scope.householdId)));
    }
    modified++;
  }

  for (const rows of chunks(toInsert)) await db.insert(transactions).values(rows);

  for (const ids of chunks(changes.removed)) {
    await db.delete(transactions).where(and(eq(transactions.householdId, scope.householdId), inArray(transactions.plaidTransactionId, ids)));
  }

  return { added: toInsert.length, modified, removed: changes.removed.length };
}

/** Makes each linked account's balance equal the bank's: opening balance = bank balance minus its transactions. */
async function reconcileBalances(db: Database, householdId: string, linked: Map<string, { id: string; account: PlaidAccount }>) {
  for (const { id, account } of linked.values()) {
    if (account.currentBalance === null) continue;
    const [row] = await db
      .select({ total: sql<string>`coalesce(sum(${transactions.amountCents}), 0)` })
      .from(transactions)
      .where(and(eq(transactions.accountId, id), eq(transactions.householdId, householdId)));
    const type = mapPlaidAccountType(account.type, account.subtype);
    const opening = openingBalanceFor(plaidBalanceToStored(type, account.currentBalance), Number(row?.total ?? 0));
    await db.update(accounts).set({ openingBalanceCents: opening }).where(and(eq(accounts.id, id), eq(accounts.householdId, householdId)));
  }
}

/**
 * Pulls what changed at one bank connection and applies it. This is the single function a "Sync now" button, a
 * webhook or a schedule calls. The cursor is saved last, so a sync that stops halfway simply runs again from the same
 * place. Never logs transaction data or tokens.
 */
export async function syncItem(opts: { db: Database; plaid: PlaidConfig; userId: string; itemId: string }): Promise<SyncResult> {
  const { db, plaid, userId, itemId } = opts;
  const [item] = await db
    .select()
    .from(plaidItems)
    .where(and(eq(plaidItems.id, itemId), eq(plaidItems.userId, userId)));
  if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "Bank connection not found" });

  const accessToken = decryptToken(item.accessTokenEncrypted, plaid.key);
  // The bank belongs to whoever linked it; what it syncs belongs to that person's household.
  const scope: Scope = { userId, householdId: await ensureHousehold(db, userId) };

  try {
    const [changes, bankAccounts] = await Promise.all([
      pullChanges(plaid, accessToken, item.cursor),
      plaid.gateway.getAccounts(accessToken),
    ]);
    const linked = await upsertAccounts(db, scope, item, bankAccounts);
    const result = await applyChanges(db, scope, linked, changes);
    await reconcileBalances(db, scope.householdId, linked);
    await db
      .update(plaidItems)
      .set({ cursor: changes.cursor, status: "ok", lastSyncedAt: new Date() })
      .where(and(eq(plaidItems.id, item.id), eq(plaidItems.userId, userId)));
    return result;
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    if (error instanceof PlaidApiError && error.code === "ITEM_LOGIN_REQUIRED") {
      await db.update(plaidItems).set({ status: "login_required" }).where(and(eq(plaidItems.id, item.id), eq(plaidItems.userId, userId)));
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Your bank needs you to sign in again. Reconnect it on the web app." });
    }
    if (error instanceof PlaidApiError) {
      await db.update(plaidItems).set({ status: "error" }).where(and(eq(plaidItems.id, item.id), eq(plaidItems.userId, userId)));
    }
    // The message is generic on purpose: the underlying error can mention tokens or account details.
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't sync with the bank. Try again in a moment." });
  }
}
