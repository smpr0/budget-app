import { toUtcDateString } from "@budget/core";
import { eq, households, plaidItems, user } from "@budget/db";
import { deleteAccountInput, reauthInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { decryptToken } from "../crypto";
import { buildExportZip } from "../export";
import { memberCount, moveMemberOut, roleOf } from "../households";
import { PlaidApiError } from "../plaid";
import { createTRPCRouter, limitedNonDemoProcedure } from "../trpc";

/** Both ask for the password, so wrong guesses are counted: a handful a minute is plenty for a person. */
const REAUTH_LIMIT = { max: 5, windowMs: 60_000 };

export const dataRouter = createTRPCRouter({
  /** All of the user's data as a ZIP of CSVs (base64, so it can travel as JSON). Needs the password again. */
  export: limitedNonDemoProcedure("data.export", REAUTH_LIMIT).input(reauthInput).mutation(async ({ ctx, input }) => {
    await ctx.reauth(input);
    const now = new Date();
    const zip = await buildExportZip(ctx.db, ctx.scope, now);
    return { filename: `fire-export-${toUtcDateString(now)}.zip`, base64: Buffer.from(zip).toString("base64") };
  }),

  /**
   * Deletes the account and everything in it. Needs the email typed back and the password (and code). Bank
   * connections are revoked at Plaid first; if that fails nothing is deleted, so no live bank access is left behind with
   * no way to revoke it. Every other table cascades from the user row.
   */
  deleteAccount: limitedNonDemoProcedure("data.deleteAccount", REAUTH_LIMIT).input(deleteAccountInput).mutation(async ({ ctx, input }) => {
    const { id: userId, email } = ctx.session.user;
    if (input.confirmEmail.toLowerCase() !== email.toLowerCase()) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That isn't your email address." });
    }
    await ctx.reauth(input);

    // An owner can't take a shared household down with them. A member leaves it first, taking what is theirs.
    const shared = (await memberCount(ctx.db, ctx.scope.householdId)) > 1;
    if (shared && (await roleOf(ctx.db, userId)) === "owner") {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Hand the household over to someone else, or remove the other people, before deleting your account." });
    }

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

    // A member of a shared household takes their own accounts and transactions out first, so nothing of the other
    // people's is deleted with them. Their own household then goes with them.
    const householdId = shared ? await moveMemberOut(ctx.db, userId, ctx.scope.householdId, ctx.session.user.name) : ctx.scope.householdId;
    await ctx.db.delete(user).where(eq(user.id, userId));
    await ctx.db.delete(households).where(eq(households.id, householdId));
    return { deleted: true };
  }),
});
