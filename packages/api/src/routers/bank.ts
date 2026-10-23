import { accounts, and, desc, eq, plaidItems } from "@budget/db";
import { bankExchangeInput, bankLinkTokenInput, idInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { decryptToken, encryptToken } from "../crypto";
import { PlaidApiError } from "../plaid";
import { syncItem } from "../sync";
import { createTRPCRouter, limitedNonDemoProcedure, nonDemoProcedure, protectedProcedure } from "../trpc";

/** Calls that talk to the bank: generous for a person pressing buttons, tight for a runaway loop. */
const BANK_LIMIT = { max: 10, windowMs: 60_000 };

const NOT_CONFIGURED = "Bank sync isn't set up on this server.";

/** Bank connections never expose the access token: not in any response, not in any log. */
export const bankRouter = createTRPCRouter({
  /** Whether bank sync is turned on, so screens can say so instead of failing. */
  /** `demo`: the caller is a demo user, who can't connect banks (the screens hide every bank option). */
  status: protectedProcedure.query(({ ctx }) => ({ configured: ctx.plaid !== null, demo: ctx.session.user.isAnonymous === true })),

  list: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.session.user.id;
    const [items, linkedAccounts] = await Promise.all([
      ctx.db
        .select({
          id: plaidItems.id,
          institutionName: plaidItems.institutionName,
          status: plaidItems.status,
          lastSyncedAt: plaidItems.lastSyncedAt,
          createdAt: plaidItems.createdAt,
        })
        .from(plaidItems)
        .where(eq(plaidItems.userId, userId))
        .orderBy(desc(plaidItems.createdAt)),
      ctx.db
        .select({ id: accounts.id, name: accounts.name, type: accounts.type, mask: accounts.mask, plaidItemId: accounts.plaidItemId })
        .from(accounts)
        .where(eq(accounts.householdId, ctx.scope.householdId)),
    ]);
    return items.map((item) => ({ ...item, accounts: linkedAccounts.filter((account) => account.plaidItemId === item.id) }));
  }),

  /**
   * A short-lived token that lets the browser open Plaid Link. With `itemId` the link signs in again to that existing
   * connection (after the bank asked for it), instead of adding a new bank.
   */
  linkToken: limitedNonDemoProcedure("bank.linkToken", BANK_LIMIT).input(bankLinkTokenInput).mutation(async ({ ctx, input }) => {
    if (!ctx.plaid) throw new TRPCError({ code: "PRECONDITION_FAILED", message: NOT_CONFIGURED });
    const userId = ctx.session.user.id;

    let accessToken: string | undefined;
    if (input?.itemId) {
      const [item] = await ctx.db
        .select({ accessTokenEncrypted: plaidItems.accessTokenEncrypted })
        .from(plaidItems)
        .where(and(eq(plaidItems.id, input.itemId), eq(plaidItems.userId, userId)));
      if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "Bank connection not found" });
      accessToken = decryptToken(item.accessTokenEncrypted, ctx.plaid.key);
    }

    try {
      return { linkToken: await ctx.plaid.gateway.createLinkToken(userId, accessToken) };
    } catch {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't start the bank connection. Try again." });
    }
  }),

  /** Trades the public token from Plaid Link for an access token, stores it encrypted, and does the first sync. */
  exchange: limitedNonDemoProcedure("bank.exchange", BANK_LIMIT).input(bankExchangeInput).mutation(async ({ ctx, input }) => {
    if (!ctx.plaid) throw new TRPCError({ code: "PRECONDITION_FAILED", message: NOT_CONFIGURED });
    const userId = ctx.session.user.id;
    const { gateway, key } = ctx.plaid;

    let exchanged: { accessToken: string; itemId: string };
    try {
      exchanged = await gateway.exchangePublicToken(input.publicToken);
    } catch {
      throw new TRPCError({ code: "BAD_REQUEST", message: "The bank connection couldn't be completed. Try again." });
    }

    const [existing] = await ctx.db.select().from(plaidItems).where(eq(plaidItems.plaidItemId, exchanged.itemId));
    if (existing && existing.userId !== userId) {
      throw new TRPCError({ code: "CONFLICT", message: "This bank connection belongs to another account." });
    }

    const accessTokenEncrypted = encryptToken(exchanged.accessToken, key);
    let itemId: string;
    if (existing) {
      // Linking the same bank again (for example to fix a sign-in problem): keep the history, swap the token.
      await ctx.db
        .update(plaidItems)
        .set({ accessTokenEncrypted, status: "ok" })
        .where(and(eq(plaidItems.id, existing.id), eq(plaidItems.userId, userId)));
      itemId = existing.id;
    } else {
      const institutionName = await gateway.getInstitutionName(exchanged.accessToken);
      const [created] = await ctx.db
        .insert(plaidItems)
        .values({ userId, plaidItemId: exchanged.itemId, accessTokenEncrypted, institutionName })
        .returning({ id: plaidItems.id });
      itemId = created!.id;
    }

    // The connection is saved even if the first sync fails: "Sync now" can try again.
    try {
      await syncItem({ db: ctx.db, plaid: ctx.plaid, userId, itemId });
      return { itemId, synced: true };
    } catch {
      return { itemId, synced: false };
    }
  }),

  sync: limitedNonDemoProcedure("bank.sync", BANK_LIMIT).input(idInput).mutation(async ({ ctx, input }) => {
    if (!ctx.plaid) throw new TRPCError({ code: "PRECONDITION_FAILED", message: NOT_CONFIGURED });
    return syncItem({ db: ctx.db, plaid: ctx.plaid, userId: ctx.session.user.id, itemId: input.id });
  }),

  /** Syncs every connection. One bank failing doesn't stop the others. */
  syncAll: limitedNonDemoProcedure("bank.syncAll", BANK_LIMIT).mutation(async ({ ctx }) => {
    if (!ctx.plaid) throw new TRPCError({ code: "PRECONDITION_FAILED", message: NOT_CONFIGURED });
    const userId = ctx.session.user.id;
    const items = await ctx.db.select({ id: plaidItems.id }).from(plaidItems).where(eq(plaidItems.userId, userId));

    const results: { itemId: string; ok: boolean; error: string | null }[] = [];
    for (const item of items) {
      try {
        await syncItem({ db: ctx.db, plaid: ctx.plaid, userId, itemId: item.id });
        results.push({ itemId: item.id, ok: true, error: null });
      } catch (error) {
        results.push({ itemId: item.id, ok: false, error: error instanceof TRPCError ? error.message : "Couldn't sync" });
      }
    }
    return { results };
  }),

  /** Disconnects a bank. The accounts and transactions stay, as ordinary accounts you manage yourself. */
  remove: nonDemoProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    const [item] = await ctx.db
      .select()
      .from(plaidItems)
      .where(and(eq(plaidItems.id, input.id), eq(plaidItems.userId, userId)));
    if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "Bank connection not found" });

    if (ctx.plaid) {
      try {
        await ctx.plaid.gateway.removeItem(decryptToken(item.accessTokenEncrypted, ctx.plaid.key));
      } catch (error) {
        // Already gone at Plaid is fine. Anything else stops here, so the connection isn't left active at the bank
        // with nothing on our side that could revoke it.
        if (!(error instanceof PlaidApiError && error.code === "ITEM_NOT_FOUND")) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't disconnect from the bank. Try again." });
        }
      }
    }

    await ctx.db
      .update(accounts)
      .set({ plaidItemId: null, plaidAccountId: null })
      .where(and(eq(accounts.plaidItemId, item.id), eq(accounts.householdId, ctx.scope.householdId)));
    await ctx.db.delete(plaidItems).where(and(eq(plaidItems.id, item.id), eq(plaidItems.userId, userId)));
    return { id: item.id };
  }),
});
