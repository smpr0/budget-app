import { toUtcDateString, isLiability, assertGoalAllocation } from "@budget/core";
import { accounts, and, eq, debtSettings, goalAccounts, goalAllocations, goals, type Database, type Scope } from "@budget/db";
import { debtSettingsInput, goalAllocationInput, goalInput, goalListInput, goalUpdateInput, idInput, type GoalInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { assertLinksAllowed, computeGoals } from "../goals";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { listAccountsWithBalances } from "../queries";
import { assertOwnsAccount } from "../ownership";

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
async function saveLinks(db: Database, scope: Scope, goalId: string, links: GoalInput["links"]) {
  const { userId, householdId } = scope;
  await db.delete(goalAccounts).where(and(eq(goalAccounts.goalId, goalId), eq(goalAccounts.householdId, householdId)));
  if (links.length > 0) {
    await db.insert(goalAccounts).values(links.map((link) => ({ userId, householdId, goalId, accountId: link.accountId, shareBps: link.shareBps })));
  }
}

async function findGoal(db: Database, householdId: string, id: string) {
  const [goal] = await db
    .select()
    .from(goals)
    .where(and(eq(goals.id, id), eq(goals.householdId, householdId)));
  if (!goal) throw new TRPCError({ code: "NOT_FOUND", message: "Goal not found" });
  return goal;
}

export const goalRouter = createTRPCRouter({
  debts: protectedProcedure.query(async ({ ctx }) => {
    const { items } = await listAccountsWithBalances(ctx.db, ctx.scope);
    const settings = await ctx.db.select().from(debtSettings).where(eq(debtSettings.householdId, ctx.scope.householdId));
    return items.filter((account) => isLiability(account.type) && account.balanceCents < 0).map((account) => {
      const saved = settings.find((row) => row.accountId === account.id);
      return { id: account.id, name: account.name, principalCents: -account.balanceCents, aprBps: saved?.aprBps ?? 0, paymentCents: saved?.paymentCents ?? 0, included: saved?.included ?? true };
    });
  }),
  saveDebt: protectedProcedure.input(debtSettingsInput).mutation(async ({ ctx, input }) => {
    await assertOwnsAccount(ctx.db, ctx.scope, input.accountId);
    const { items } = await listAccountsWithBalances(ctx.db, ctx.scope);
    const account = items.find((row) => row.id === input.accountId)!;
    if (!isLiability(account.type)) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a liability account." });
    const { userId, householdId } = ctx.scope;
    await ctx.db.insert(debtSettings).values({ ...input, userId, householdId }).onConflictDoUpdate({ target: debtSettings.accountId, set: { aprBps: input.aprBps, paymentCents: input.paymentCents, included: input.included, householdId } });
    return { success: true };
  }),
  funds: protectedProcedure.query(async ({ ctx }) => {
    const { items } = await listAccountsWithBalances(ctx.db, ctx.scope);
    const rows = await ctx.db.select().from(goalAllocations).where(eq(goalAllocations.householdId, ctx.scope.householdId));
    const links = await ctx.db.select({ accountId: goalAccounts.accountId }).from(goalAccounts).innerJoin(goals, eq(goals.id, goalAccounts.goalId)).where(and(eq(goalAccounts.householdId, ctx.scope.householdId), eq(goals.status, "active")));
    return items.filter((account) => !isLiability(account.type)).map((account) => {
      const allocatedCents = rows.filter((row) => row.accountId === account.id).reduce((sum, row) => sum + row.amountCents, 0);
      return { id: account.id, name: account.name, balanceCents: account.balanceCents, allocatedCents, availableCents: account.balanceCents - allocatedCents, percentageTracked: links.some((link) => link.accountId === account.id) };
    });
  }),
  activity: protectedProcedure.input(idInput).query(async ({ ctx, input }) => {
    await findGoal(ctx.db, ctx.scope.householdId, input.id);
    const { items } = await listAccountsWithBalances(ctx.db, ctx.scope);
    const visible = new Map(items.map((account) => [account.id, account.name]));
    const rows = await ctx.db.select().from(goalAllocations).where(and(eq(goalAllocations.householdId, ctx.scope.householdId), eq(goalAllocations.goalId, input.id)));
    return rows.filter((row) => visible.has(row.accountId)).map((row) => ({ ...row, accountName: visible.get(row.accountId)! })).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.getTime() - a.createdAt.getTime());
  }),
  allocate: protectedProcedure.input(goalAllocationInput).mutation(async ({ ctx, input }) => {
    if (input.date > today()) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose today or an earlier date." });
    return ctx.db.transaction(async (transaction) => {
      // Helpers only use the query-builder interface shared by databases and transactions.
      const tx = transaction as unknown as Database;
      await assertOwnsAccount(tx, ctx.scope, input.accountId);
      await tx.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.householdId, ctx.scope.householdId), eq(accounts.id, input.accountId))).for("update");
      const goal = await findGoal(tx, ctx.scope.householdId, input.goalId);
      if (input.amountCents > 0 && goal.status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "Reopen this goal before adding money." });
      const { items } = await listAccountsWithBalances(tx, ctx.scope);
      const account = items.find((item) => item.id === input.accountId)!;
      if (isLiability(account.type)) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose an asset account." });
      const links = await tx.select({ accountId: goalAccounts.accountId }).from(goalAccounts).innerJoin(goals, eq(goals.id, goalAccounts.goalId)).where(and(eq(goalAccounts.householdId, ctx.scope.householdId), eq(goalAccounts.accountId, input.accountId), eq(goals.status, "active")));
      if (links.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Remove percentage tracking from this account before assigning dollars." });
      const rows = await tx.select().from(goalAllocations).where(and(eq(goalAllocations.householdId, ctx.scope.householdId), eq(goalAllocations.accountId, input.accountId)));
      const allocatedCents = rows.reduce((sum, row) => sum + row.amountCents, 0);
      try {
        if (input.amountCents > 0) assertGoalAllocation({ balanceCents: account.balanceCents, allocatedCents, reservedCents: 0 }, input.amountCents);
        else if (-input.amountCents > rows.filter((row) => row.goalId === input.goalId).reduce((sum, row) => sum + row.amountCents, 0)) throw new Error("This goal does not have that much assigned from this account.");
      } catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Invalid assignment" }); }
      const [row] = await tx.insert(goalAllocations).values({ ...input, userId: ctx.scope.userId, householdId: ctx.scope.householdId }).returning();
      return row!;
    });
  }),
  /**
   * The user's goals with progress, the monthly amount needed, a projected date and where each stands. Active goals
   * first by date, then completed ones; archived goals only on request.
   */
  list: protectedProcedure.input(goalListInput).query(({ ctx, input }) =>
    computeGoals({ db: ctx.db, scope: ctx.scope, today: today(), includeArchived: input?.includeArchived ?? false }),
  ),

  create: protectedProcedure.input(goalInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;
    return ctx.db.transaction(async (transaction) => {
      const tx = transaction as unknown as Database;
      for (const link of [...input.links].sort((a, b) => a.accountId.localeCompare(b.accountId))) {
        await tx.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.householdId, householdId), eq(accounts.id, link.accountId))).for("update");
      }
      await assertLinksAllowed(tx, ctx.scope, null, input.links);
      const [goal] = await tx.insert(goals).values({ ...goalColumns(input), userId, householdId }).returning();
      await saveLinks(tx, ctx.scope, goal!.id, input.links);
      return goal!;
    });
  }),

  /** Changes a goal, including which accounts count toward it (the links are replaced as a whole). */
  update: protectedProcedure.input(goalUpdateInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    return ctx.db.transaction(async (transaction) => {
    const tx = transaction as unknown as Database;
    for (const link of [...input.links].sort((a, b) => a.accountId.localeCompare(b.accountId))) {
      await tx.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.householdId, householdId), eq(accounts.id, link.accountId))).for("update");
    }
    const goal = await findGoal(tx, householdId, input.id);
    // A goal that isn't active holds no share of any account, so only active goals are checked against the others.
    await assertLinksAllowed(tx, ctx.scope, goal.id, input.links, goal.status === "active");
    const [updated] = await tx
      .update(goals)
      .set(goalColumns(input))
      .where(and(eq(goals.id, goal.id), eq(goals.householdId, householdId)))
      .returning();
    await saveLinks(tx, ctx.scope, goal.id, input.links);
    return updated!;
    });
  }),

  /** Marks a goal that has reached its target as completed, keeping the date. */
  complete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    const goal = (await computeGoals({ db: ctx.db, scope: ctx.scope, today: today(), includeArchived: true })).find((g) => g.id === input.id);
    if (!goal) throw new TRPCError({ code: "NOT_FOUND", message: "Goal not found" });
    if (goal.status !== "active") throw new TRPCError({ code: "BAD_REQUEST", message: "Only an active goal can be completed." });
    if (goal.targetCents === null || goal.progressCents < goal.targetCents) throw new TRPCError({ code: "BAD_REQUEST", message: "Set and reach a target before completing this goal." });
    const [updated] = await ctx.db
      .update(goals)
      .set({ status: "completed", completedOn: today() })
      .where(and(eq(goals.id, input.id), eq(goals.householdId, householdId)))
      .returning();
    return updated!;
  }),

  /** Puts a goal in history. Its accounts become free for other goals. */
  archive: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    await findGoal(ctx.db, householdId, input.id);
    const [updated] = await ctx.db
      .update(goals)
      .set({ status: "archived" })
      .where(and(eq(goals.id, input.id), eq(goals.householdId, householdId)))
      .returning();
    return updated!;
  }),

  /** Brings a completed or archived goal back, if its accounts are still free to be allocated to it. */
  reopen: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    await findGoal(ctx.db, householdId, input.id);
    const links = await ctx.db
      .select({ accountId: goalAccounts.accountId, shareBps: goalAccounts.shareBps })
      .from(goalAccounts)
      .where(and(eq(goalAccounts.goalId, input.id), eq(goalAccounts.householdId, householdId)));
    await assertLinksAllowed(ctx.db, ctx.scope, input.id, links);
    const [updated] = await ctx.db
      .update(goals)
      .set({ status: "active", completedOn: null })
      .where(and(eq(goals.id, input.id), eq(goals.householdId, householdId)))
      .returning();
    return updated!;
  }),

  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(goals)
      .where(and(eq(goals.id, input.id), eq(goals.householdId, ctx.scope.householdId)))
      .returning({ id: goals.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Goal not found" });
    return { id: input.id };
  }),
});
