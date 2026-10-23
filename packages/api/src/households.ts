import { createHash, randomBytes, randomUUID } from "node:crypto";

import { inviteState, joinBlockers, type OwnHouseholdContents } from "@budget/core";
import {
  accounts,
  and,
  budgets,
  categories,
  categoryGroups,
  count,
  eq,
  equityCompanies,
  equityGrants,
  goalAccounts,
  goalAllocations,
  debtSettings,
  goals,
  householdInvites,
  householdMembers,
  households,
  inArray,
  isNull,
  recurringItems,
  rules,
  seedDefaultCategories,
  transactionSplits,
  transactions,
  type Database,
} from "@budget/db";
import { TRPCError } from "@trpc/server";

import { env } from "./env";

/** Runs `work` in a database transaction. The transaction has the same query methods as the database itself. */
export const inTransaction = <T>(db: Database, work: (tx: Database) => Promise<T>): Promise<T> =>
  db.transaction((tx) => work(tx as unknown as Database));

/** A fresh invite token: 256 random bits, safe in a URL. Only `hashInviteToken(token)` is ever stored. */
export const newInviteToken = () => randomBytes(32).toString("base64url");

/** Where links in emails point: the web app's public address (BETTER_AUTH_URL), with no trailing slash. */
export const webBaseUrl = () => (env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");

export const hashInviteToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function memberCount(db: Database, householdId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(householdMembers).where(eq(householdMembers.householdId, householdId));
  return Number(row?.n ?? 0);
}

export async function roleOf(db: Database, userId: string): Promise<"owner" | "member" | null> {
  const [row] = await db.select({ role: householdMembers.role }).from(householdMembers).where(eq(householdMembers.userId, userId));
  return row?.role ?? null;
}

/** What a household holds that would have to be merged into another: all of it must be empty to join. */
export async function householdContents(db: Database, householdId: string): Promise<OwnHouseholdContents> {
  const n = async (query: Promise<{ n: number }[]>) => Number((await query)[0]?.n ?? 0);
  const [accountCount, transactionCount, budgetCount, goalCount, ruleCount, recurringCount] = await Promise.all([
    n(db.select({ n: count() }).from(accounts).where(eq(accounts.householdId, householdId))),
    n(db.select({ n: count() }).from(transactions).where(eq(transactions.householdId, householdId))),
    n(db.select({ n: count() }).from(budgets).where(eq(budgets.householdId, householdId))),
    n(db.select({ n: count() }).from(goals).where(eq(goals.householdId, householdId))),
    n(db.select({ n: count() }).from(rules).where(eq(rules.householdId, householdId))),
    n(db.select({ n: count() }).from(recurringItems).where(eq(recurringItems.householdId, householdId))),
  ]);
  return { accounts: accountCount, transactions: transactionCount, budgets: budgetCount, goals: goalCount, rules: ruleCount, recurringItems: recurringCount };
}

/** Why someone whose own household is `ownHouseholdId` can't join `targetHouseholdId` (empty when they can). */
export async function joinProblems(db: Database, ownHouseholdId: string, targetHouseholdId: string): Promise<string[]> {
  const [ownMembers, targetMembers, contents] = await Promise.all([
    memberCount(db, ownHouseholdId),
    memberCount(db, targetHouseholdId),
    householdContents(db, ownHouseholdId),
  ]);
  return joinBlockers({ ownMembers, contents, targetMembers });
}

export async function findInvite(db: Database, token: string) {
  const [invite] = await db.select().from(householdInvites).where(eq(householdInvites.tokenHash, hashInviteToken(token)));
  return invite ?? null;
}

const INVALID_INVITE = "This invite link isn't valid any more. Ask for a new one.";

/**
 * Moves `userId` into the household behind `token`. Their own household must be empty (no merging); it is deleted, so
 * its default categories give way to the household's own. The invite is claimed in one statement, so two people can't
 * use the same link.
 */
export async function joinHousehold(db: Database, userId: string, ownHouseholdId: string, token: string, now: Date) {
  const invite = await findInvite(db, token);
  if (!invite || inviteState(invite, now) !== "valid") throw new TRPCError({ code: "NOT_FOUND", message: INVALID_INVITE });
  if (invite.householdId === ownHouseholdId) throw new TRPCError({ code: "BAD_REQUEST", message: "You are already in this household." });

  const problems = await joinProblems(db, ownHouseholdId, invite.householdId);
  if (problems.length > 0) throw new TRPCError({ code: "BAD_REQUEST", message: problems.join(" ") });

  await inTransaction(db, async (tx) => {
    const claimed = await tx
      .update(householdInvites)
      .set({ usedAt: now })
      .where(and(eq(householdInvites.id, invite.id), isNull(householdInvites.usedAt), isNull(householdInvites.revokedAt)))
      .returning({ id: householdInvites.id });
    if (claimed.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: INVALID_INVITE });

    await tx.update(householdMembers).set({ householdId: invite.householdId, role: "member" }).where(eq(householdMembers.userId, userId));
    // Their old household was empty: removing it also removes the default categories it was seeded with.
    await tx.delete(households).where(eq(households.id, ownHouseholdId));
  });
  return { householdId: invite.householdId };
}


/**
 * Takes a person out of a shared household into a household of their own, together with what is theirs: the accounts
 * they own and those accounts' transactions and splits. The categories those transactions use are copied (by name) into
 * the new household. Shared budgets, goals and rules stay behind, a goal's links to the moved accounts are dropped, and
 * bills that pointed at a moved account lose that link. Returns the new household's id.
 */
export async function moveMemberOut(db: Database, userId: string, fromHouseholdId: string, userName: string): Promise<string> {
  return inTransaction(db, async (tx) => {
    const newId = randomUUID();
    const firstName = userName.trim().split(/\s+/)[0] || "My";
    await tx.insert(households).values({ id: newId, name: `${firstName}'s household`, ownerId: userId });
    await tx.update(householdMembers).set({ householdId: newId, role: "owner" }).where(eq(householdMembers.userId, userId));
    await seedDefaultCategories(tx, { userId, householdId: newId });

    const owned = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.householdId, fromHouseholdId)));
    const accountIds = owned.map((account) => account.id);
    if (accountIds.length === 0) return newId;

    const moving = await tx.select({ id: transactions.id, categoryId: transactions.categoryId }).from(transactions).where(inArray(transactions.accountId, accountIds));
    const transactionIds = moving.map((transaction) => transaction.id);
    const splits = transactionIds.length
      ? await tx.select({ id: transactionSplits.id, categoryId: transactionSplits.categoryId }).from(transactionSplits).where(inArray(transactionSplits.transactionId, transactionIds))
      : [];

    // Copy each category in use into the new household, keyed by name (the defaults were seeded above).
    const usedIds = [...new Set([...moving.map((t) => t.categoryId), ...splits.map((s) => s.categoryId)].filter((id): id is string => id !== null))];
    const idMap = new Map<string, string>();
    if (usedIds.length > 0) {
      const old = await tx
        .select({ id: categories.id, name: categories.name, groupName: categoryGroups.name, kind: categoryGroups.kind, sortOrder: categoryGroups.sortOrder })
        .from(categories)
        .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
        .where(inArray(categories.id, usedIds));
      for (const category of old) {
        await tx.insert(categoryGroups).values({ userId, householdId: newId, name: category.groupName, kind: category.kind, sortOrder: category.sortOrder }).onConflictDoNothing();
        const [group] = await tx.select({ id: categoryGroups.id }).from(categoryGroups).where(and(eq(categoryGroups.householdId, newId), eq(categoryGroups.name, category.groupName)));
        await tx.insert(categories).values({ userId, householdId: newId, groupId: group!.id, name: category.name }).onConflictDoNothing();
        const [created] = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.householdId, newId), eq(categories.name, category.name)));
        idMap.set(category.id, created!.id);
      }
    }

    await tx.update(accounts).set({ householdId: newId }).where(inArray(accounts.id, accountIds));
    const movingCompanies = await tx.select({ id: equityCompanies.id }).from(equityCompanies).where(inArray(equityCompanies.accountId, accountIds));
    if (movingCompanies.length > 0) {
      const companyIds = movingCompanies.map((company) => company.id);
      await tx.update(equityCompanies).set({ householdId: newId }).where(inArray(equityCompanies.id, companyIds));
      await tx.update(equityGrants).set({ householdId: newId }).where(inArray(equityGrants.companyId, companyIds));
    }
    await tx.update(debtSettings).set({ householdId: newId }).where(and(eq(debtSettings.householdId, fromHouseholdId), inArray(debtSettings.accountId, accountIds)));
    if (transactionIds.length > 0) {
      await tx.update(transactions).set({ householdId: newId }).where(inArray(transactions.id, transactionIds));
      await tx.update(transactionSplits).set({ householdId: newId }).where(inArray(transactionSplits.transactionId, transactionIds));
      for (const [oldId, newCategoryId] of idMap) {
        await tx.update(transactions).set({ categoryId: newCategoryId }).where(and(inArray(transactions.id, transactionIds), eq(transactions.categoryId, oldId)));
        await tx.update(transactionSplits).set({ categoryId: newCategoryId }).where(and(inArray(transactionSplits.transactionId, transactionIds), eq(transactionSplits.categoryId, oldId)));
      }
    }
    await tx.delete(goalAccounts).where(inArray(goalAccounts.accountId, accountIds));
    await tx.delete(goalAllocations).where(and(eq(goalAllocations.householdId, fromHouseholdId), inArray(goalAllocations.accountId, accountIds)));
    await tx.update(recurringItems).set({ accountId: null }).where(inArray(recurringItems.accountId, accountIds));
    return newId;
  });
}
