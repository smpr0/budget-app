import { toUtcDateString } from "@budget/core";
import { eq, householdMembers, households, plaidItems, user } from "@budget/db";
import { deleteAccountInput, reauthInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { decryptToken } from "../crypto";
import { buildExportZip } from "../export";
import { PlaidApiError } from "../plaid";
import { createTRPCRouter, limitedProcedure } from "../trpc";

/** Both ask for the password, so wrong guesses are counted: a handful a minute is plenty for a person. */
const REAUTH_LIMIT = { max: 5, windowMs: 60_000 };

export const dataRouter = createTRPCRouter({
  /** All of the user's data as a ZIP of CSVs (base64, so it can travel as JSON). Needs the password again. */
  export: limitedProcedure("data.export", REAUTH_LIMIT).input(reauthInput).mutation(async ({ ctx, input }) => {
    await ctx.reauth(input);
    const now = new Date();
    const zip = await buildExportZip(ctx.db, ctx.scope, now);
    return { filename: `budget-export-${toUtcDateString(now)}.zip`, base64: Buffer.from(zip).toString("base64") };
  }),

  /**
   * Deletes the account and everything in it. Needs the email typed back and the password (and code). Bank
   * connections are revoked at Plaid first; if that fails nothing is deleted, so no live bank access is left behind with
   * no way to revoke it. Every other table cascades from the user row.
   */
  deleteAccount: limitedProcedure("data.deleteAccount", REAUTH_LIMIT).input(deleteAccountInput).mutation(async ({ ctx, input }) => {
    const { id: userId, email } = ctx.session.user;
    if (input.confirmEmail.toLowerCase() !== email.toLowerCase()) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That isn't your email address." });
    }
    await ctx.reauth(input);

    const items = await ctx.db.select().from(plaidItems).where(eq(plaidItems.userId, userId));
    if (items.length > 0 && !ctx.plaid) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Bank sync is switched off on this server, so your bank connections can't be revoked. Turn it on first.",
      });
    }
    if (ctx.plaid) {
      for (const item of items) {
        try {
          await ctx.plaid.gateway.removeItem(decryptToken(item.accessTokenEncrypted, ctx.plaid.key));
        } catch (error) {
          // Already gone at Plaid is fine; anything else stops here with nothing deleted.
          if (!(error instanceof PlaidApiError && error.code === "ITEM_NOT_FOUND")) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't disconnect a bank, so nothing was deleted. Try again." });
          }
        }
      }
    }

    // A household that nobody else is in goes with them; the rest of their rows cascade from the user. (Leaving a
    // shared household is handled with the household features.)
    const members = await ctx.db.select({ id: householdMembers.id }).from(householdMembers).where(eq(householdMembers.householdId, ctx.scope.householdId));
    await ctx.db.delete(user).where(eq(user.id, userId));
    if (members.length <= 1) await ctx.db.delete(households).where(eq(households.id, ctx.scope.householdId));
    return { deleted: true };
  }),
});
