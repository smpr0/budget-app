import { isDemoEnabled } from "@budget/auth";
import { toUtcDateString } from "@budget/core";
import { deleteExpiredDemoUsers } from "@budget/db";
import { TRPCError } from "@trpc/server";

import { seedDemoHousehold } from "../demo";
import { createTRPCRouter, isDemoUser, limitedProcedure, protectedProcedure } from "../trpc";

/**
 * "Try the demo": a visitor signs in as a throwaway user (Better Auth's anonymous sign-in) and `start` fills their own
 * household with sample data. Everything they do afterwards uses the normal procedures; the ones that reach outside the
 * demo (banks, email, export, other people) refuse demo users (see `nonDemoProcedure`).
 */
export const demoRouter = createTRPCRouter({
  /** Whether the caller is a demo user, so the app can show the banner and hide what the demo can't do. */
  status: protectedProcedure.query(({ ctx }) => ({ isDemo: isDemoUser(ctx.session) })),

  /** Fills the caller's household with sample data. Safe to call again: it does nothing once there is data. */
  start: limitedProcedure("demo.start", { max: 3, windowMs: 60_000 }).mutation(async ({ ctx }) => {
    if (!isDemoUser(ctx.session) || !isDemoEnabled()) {
      throw new TRPCError({ code: "FORBIDDEN", message: "The demo isn't available." });
    }
    const now = new Date();
    await deleteExpiredDemoUsers(ctx.db, now);
    await seedDemoHousehold(ctx.db, ctx.scope, toUtcDateString(now));
    return { ok: true };
  }),
});
