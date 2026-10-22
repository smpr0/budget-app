import { toUtcDateString } from "@budget/core";
import { and, eq, goalAccounts, goals, type Database } from "@budget/db";
import { goalInput, goalListInput, goalUpdateInput, idInput, type GoalInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { assertLinksAllowed, computeGoals } from "../goals";
import { createTRPCRouter, protectedProcedure } from "../trpc";

// "Today" is the UTC date until there is a per-user time zone, like "this month" elsewhere.
const today = () => toUtcDateString(new Date());

const goalColumns = (input: GoalInput) => ({
  name: input.name,
  targetCents: input.targetCents,
  targetDate: input.targetDate,
  plannedMonthlyCents: input.plannedMonthlyCents,
  manualCents: input.manualCents,
});

/** Replaces a goal's linked accounts with `links`. */
async function saveLinks(db: Database, userId: string, goalId: string, links: GoalInput["links"]) {
  await db.delete(goalAccounts).where(and(eq(goalAccounts.goalId, goalId), eq(goalAccounts.userId, userId)));
  if (links.length > 0) {
    await db.insert(goalAccounts).values(links.map((link) => ({ userId, goalId, accountId: link.accountId, shareBps: link.shareBps })));
  }
}

async function findGoal(db: Database, userId: string, id: string) {
  const [goal] = await db
    .select()
    .from(goals)
    .where(and(eq(goals.id, id), eq(goals.userId, userId)));
  if (!goal) throw new TRPCError({ code: "NOT_FOUND", message: "Goal not found" });
  return goal;
}

export const goalRouter = createTRPCRouter({
  /**
   * The user's goals with progress, the monthly amount needed, a projected date and where each stands. Active goals
   * first by date, then completed ones; archived goals only on request.
   */
  list: protectedProcedure.input(goalListInput).query(({ ctx, input }) =>
    computeGoals({ db: ctx.db, userId: ctx.session.user.id, today: today(), includeArchived: input?.includeArchived ?? false }),
  ),

  create: protectedProcedure.input(goalInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    await assertLinksAllowed(ctx.db, userId, null, input.links);
    const [goal] = await ctx.db.insert(goals).values({ ...goalColumns(input), userId }).returning();
    await saveLinks(ctx.db, userId, goal!.id, input.links);
    return goal!;
  }),

  /** Changes a goal, including which accounts count toward it (the links are replaced as a whole). */
  update: protectedProcedure.input(goalUpdateInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    const goal = await findGoal(ctx.db, userId, input.id);
    // A goal that isn't active holds no share of any account, so only active goals are checked against the others.
    await assertLinksAllowed(ctx.db, userId, goal.id, input.links, goal.status === "active");
    const [updated] = await ctx.db
      .update(goals)
      .set(goalColumns(input))
      .where(and(eq(goals.id, goal.id), eq(goals.userId, userId)))
      .returning();
    await saveLinks(ctx.db, userId, goal.id, input.links);
    return updated!;
  }),

  /** Marks a goal that has reached its target as completed, keeping the date. */
  complete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    const goal = (await computeGoals({ db: ctx.db, userId, today: today(), includeArchived: true })).find((g) => g.id === input.id);
    if (!goal) throw new TRPCError({ code: "NOT_FOUND", message: "Goal not found" });
    if (goal.status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "Only an active goal can be completed." });
    if (goal.progressCents < goal.targetCents) throw new TRPCError({ code: "BAD_REQUEST", message: "This goal hasn't reached its target yet." });
    const [updated] = await ctx.db
      .update(goals)
      .set({ status: "completed", completedOn: today() })
      .where(and(eq(goals.id, input.id), eq(goals.userId, userId)))
      .returning();
    return updated!;
  }),

  /** Puts a goal in history. Its accounts become free for other goals. */
  archive: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    await findGoal(ctx.db, userId, input.id);
    const [updated] = await ctx.db
      .update(goals)
      .set({ status: "archived" })
      .where(and(eq(goals.id, input.id), eq(goals.userId, userId)))
      .returning();
    return updated!;
  }),

  /** Brings a completed or archived goal back, if its accounts are still free to be allocated to it. */
  reopen: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    await findGoal(ctx.db, userId, input.id);
    const links = await ctx.db
      .select({ accountId: goalAccounts.accountId, shareBps: goalAccounts.shareBps })
      .from(goalAccounts)
      .where(and(eq(goalAccounts.goalId, input.id), eq(goalAccounts.userId, userId)));
    await assertLinksAllowed(ctx.db, userId, input.id, links);
    const [updated] = await ctx.db
      .update(goals)
      .set({ status: "active", completedOn: null })
      .where(and(eq(goals.id, input.id), eq(goals.userId, userId)))
      .returning();
    return updated!;
  }),

  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(goals)
      .where(and(eq(goals.id, input.id), eq(goals.userId, ctx.session.user.id)))
      .returning({ id: goals.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Goal not found" });
    return { id: input.id };
  }),
});
