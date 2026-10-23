import {
  addMonths,
  averageMonthlyChange,
  FULL_SHARE_BPS,
  freeShareBps,
  goalBudgetCents,
  goalProgress,
  goalStatus,
  isLiability,
  monthEndDate,
  monthlyNeeded,
  monthOf,
  projectedDate,
  type GoalProgressStatus,
} from "@budget/core";
import { and, eq, goalAccounts, goalAllocations, goals, inArray, type Database, type Scope } from "@budget/db";
import { TRPCError } from "@trpc/server";

import { assertOwnsAccount } from "./ownership";
import { accountBalanceHistory, listAccountsWithBalances } from "./queries";

type Goal = typeof goals.$inferSelect;

export type GoalLinkView = {
  accountId: string;
  accountName: string;
  shareBps: number;
  balanceCents: number;
  /** This account's part of the goal's progress. */
  contributionCents: number;
};

export type ComputedGoal = Goal & {
  links: GoalLinkView[];
  progressCents: number;
  /** What to save each month to hit the date. Null for inactive goals, goals without a date, and goals already met. */
  neededCents: number | null;
  /** Average monthly change in the linked balances over the last three full months. Null with no linked accounts. */
  averageMonthlyCents: number | null;
  projectedDate: string | null;
  /** Complete, on track, behind, overdue, no date or needs history. Null for completed and archived goals. */
  standing: GoalProgressStatus | null;
  /** What this goal sets aside in the budget each month (0 when inactive). */
  budgetCents: number;
  allocatedCents: number;
};

/** The three full months before `today`, oldest first. */
const projectionMonths = (today: string) => {
  const thisMonth = monthOf(today);
  return [addMonths(thisMonth, -3), addMonths(thisMonth, -2), addMonths(thisMonth, -1)];
};

/**
 * Every goal of the user with its progress worked out from the accounts' current balances, plus the monthly amount
 * needed, the projected date and where it stands. Archived goals are left out unless asked for.
 */
export async function computeGoals(opts: { db: Database; scope: Scope; today: string; includeArchived: boolean }): Promise<ComputedGoal[]> {
  const { db, scope, today } = opts;
  const months = projectionMonths(today);

  const [goalRows, linkRows, accountList, history, allocationRows] = await Promise.all([
    db.select().from(goals).where(eq(goals.householdId, scope.householdId)),
    db.select().from(goalAccounts).where(eq(goalAccounts.householdId, scope.householdId)),
    listAccountsWithBalances(db, scope),
    accountBalanceHistory(db, scope, { from: `${months[0]}-01`, to: monthEndDate(months[2]!) }),
    db.select().from(goalAllocations).where(eq(goalAllocations.householdId, scope.householdId)),
  ]);
  const accountById = new Map(accountList.items.map((account) => [account.id, account]));
  const changesByAccount = new Map(history.map((h) => [h.id, h.changeByMonth]));

  const computed = goalRows
    .filter((goal) => opts.includeArchived || goal.status !== "archived")
    .map((goal): ComputedGoal => {
      const links = linkRows
        .filter((link) => link.goalId === goal.id && accountById.has(link.accountId))
        .map((link) => {
          const account = accountById.get(link.accountId)!;
          return {
            accountId: link.accountId,
            accountName: account.name,
            shareBps: link.shareBps,
            balanceCents: account.balanceCents,
            contributionCents: goalProgress(0, [{ balanceCents: account.balanceCents, shareBps: link.shareBps }]),
          };
        });
      const allocatedCents = allocationRows.filter((row) => row.goalId === goal.id && accountById.has(row.accountId) && row.date <= today).reduce((sum, row) => sum + row.amountCents, 0);
      const progressCents = goalProgress(goal.manualCents, links) + allocatedCents;
      const active = goal.status === "active";

      // Pace: each linked account's monthly change, times its share, added up per month.
      const average =
        links.length === 0
          ? null
          : averageMonthlyChange(
              months.map((month) =>
                links.reduce((sum, link) => sum + Math.round(((changesByAccount.get(link.accountId)?.[month] ?? 0) * link.shareBps) / FULL_SHARE_BPS), 0),
              ),
            );
      const projected = active ? projectedDate({ targetCents: goal.targetCents, progressCents, averageMonthlyCents: average, today }) : null;
      const needed = active ? monthlyNeeded({ targetCents: goal.targetCents, progressCents, targetDate: goal.targetDate, today }) : null;

      return {
        ...goal,
        allocatedCents,
        links,
        progressCents,
        neededCents: needed,
        averageMonthlyCents: average,
        projectedDate: projected,
        standing: active ? goalStatus({ targetCents: goal.targetCents, progressCents, targetDate: goal.targetDate, projected, paceKnown: average !== null, today }) : null,
        budgetCents: goalBudgetCents({ status: goal.status, plannedMonthlyCents: goal.plannedMonthlyCents, neededCents: needed }),
      };
    });

  const order: Record<string, number> = { active: 0, completed: 1, archived: 2 };
  return computed.sort(
    (a, b) =>
      order[a.status]! - order[b.status]! ||
      (a.targetDate ?? "9999-12-31").localeCompare(b.targetDate ?? "9999-12-31") ||
      a.name.localeCompare(b.name),
  );
}

/**
 * Checks that every link is to the user's own asset account and that each share fits in what other active goals have
 * left of that account (an account can't be promised to goals for more than 100%). `goalId` is the goal being saved,
 * whose own existing shares don't count against it.
 */
export async function assertLinksAllowed(
  db: Database,
  scope: Scope,
  goalId: string | null,
  links: readonly { accountId: string; shareBps: number }[],
  checkShares = true,
) {
  if (links.length === 0) return;
  const accountList = await listAccountsWithBalances(db, scope);
  const accountById = new Map(accountList.items.map((account) => [account.id, account]));

  for (const link of links) {
    await assertOwnsAccount(db, scope, link.accountId);
    const account = accountById.get(link.accountId)!;
    const assigned = await db.select().from(goalAllocations).where(and(eq(goalAllocations.householdId, scope.householdId), eq(goalAllocations.accountId, link.accountId)));
    if (assigned.reduce((sum, row) => sum + row.amountCents, 0) > 0) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Return this account's dollar assignments before using percentage tracking." });
    }
    if (isLiability(account.type)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `“${account.name}” is a debt, so it can't count toward a savings goal.` });
    }
  }

  // Goals in history hold no share of an account, so there is nothing to check for them.
  if (!checkShares) return;

  const accountIds = links.map((link) => link.accountId);
  const others = await db
    .select({ goalId: goalAccounts.goalId, accountId: goalAccounts.accountId, shareBps: goalAccounts.shareBps })
    .from(goalAccounts)
    .innerJoin(goals, eq(goals.id, goalAccounts.goalId))
    .where(and(eq(goalAccounts.householdId, scope.householdId), inArray(goalAccounts.accountId, accountIds), eq(goals.status, "active")));

  for (const link of links) {
    const free = freeShareBps(others.filter((o) => o.accountId === link.accountId && o.goalId !== goalId).map((o) => o.shareBps));
    if (link.shareBps > free) {
      const name = accountById.get(link.accountId)!.name;
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: free === 0 ? `All of “${name}” is already allocated to other goals.` : `Only ${free / 100}% of “${name}” is left to allocate.`,
      });
    }
  }
}
