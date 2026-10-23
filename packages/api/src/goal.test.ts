import { addMonths, addMonthsToDate, monthOf, toUtcDateString } from "@budget/core";
import { eq, householdMembers, type Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

const today = toUtcDateString(new Date());
const thisMonth = monthOf(today);

async function setup() {
  const alice = await createUser(db, "Alice");
  const bob = await createUser(db, "Bob");
  const a = callerFor(db, alice);
  const b = callerFor(db, bob);
  const newAccount = (caller: typeof a, name: string, openingBalanceCents: number, type: "savings" | "checking" | "credit_card" = "savings") =>
    caller.account.create({ name, type, institution: null, openingBalanceCents });
  const savings = await newAccount(a, "Savings", 1_000_000);
  const bobSavings = await newAccount(b, "Bob savings", 500_000);

  const base: {
    name: string;
    targetCents: number;
    targetDate: string | null;
    plannedMonthlyCents: number | null;
    manualCents: number;
    links: { accountId: string; shareBps: number }[];
  } = { name: "House", targetCents: 1_200_000, targetDate: null, plannedMonthlyCents: null, manualCents: 0, links: [] };
  const create = (caller: typeof a, overrides: Partial<typeof base> = {}) => caller.goal.create({ ...base, ...overrides });
  const find = async (caller: typeof a, id: string, includeArchived = false) => (await caller.goal.list({ includeArchived })).find((g) => g.id === id)!;
  return { a, b, alice, bob, savings, bobSavings, base, create, find, newAccount };
}

describe("goals: access", () => {
  it("supports open-ended savings without incorrectly completing them", async () => {
    const { a, base } = await setup();
    const goal = await a.goal.create({ ...base, targetCents: null });
    expect((await a.goal.list()).find((row) => row.id === goal.id)).toMatchObject({ targetCents: null, standing: "no_target", projectedDate: null, neededCents: null });
    await expect(a.goal.complete({ id: goal.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("hides private account assignments from another member of the same household", async () => {
    const { a, b, alice, bob, savings, create } = await setup();
    await db.update(householdMembers).set({ householdId: alice.householdId }).where(eq(householdMembers.userId, bob.id));
    const goal = await create(a);
    await a.goal.allocate({ goalId: goal.id, accountId: savings.id, amountCents: 10_000, date: today });
    await a.account.setPrivate({ id: savings.id, isPrivate: true });
    expect((await b.goal.list()).find((row) => row.id === goal.id)?.allocatedCents).toBe(0);
    expect(await b.goal.activity({ id: goal.id })).toEqual([]);
    expect((await b.goal.funds()).some((row) => row.id === savings.id)).toBe(false);
    await expect(b.goal.allocate({ goalId: goal.id, accountId: savings.id, amountCents: -1, date: today })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("lists debts and persists payment details without exposing other households", async () => {
    const { a, b, newAccount } = await setup();
    const debt = await newAccount(a, "Card", -100_000, "credit_card");
    await a.goal.saveDebt({ accountId: debt.id, aprBps: 1900, paymentCents: 5000, included: true });
    expect(await a.goal.debts()).toEqual([expect.objectContaining({ id: debt.id, principalCents: 100_000, aprBps: 1900, paymentCents: 5000 })]);
    expect(await b.goal.debts()).toEqual([]);
    await expect(b.goal.saveDebt({ accountId: debt.id, aprBps: 0, paymentCents: 1, included: true })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("assigns dollars once, returns them, and keeps an audit trail", async () => {
    const { a, savings, create, find } = await setup();
    const goal = await create(a);
    await a.goal.allocate({ goalId: goal.id, accountId: savings.id, amountCents: 600_000, date: today });
    expect((await find(a, goal.id)).progressCents).toBe(600_000);
    expect((await a.goal.funds()).find((row) => row.id === savings.id)?.availableCents).toBe(400_000);
    await expect(a.goal.allocate({ goalId: goal.id, accountId: savings.id, amountCents: 400_001, date: today })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await a.goal.allocate({ goalId: goal.id, accountId: savings.id, amountCents: -200_000, date: today });
    expect((await find(a, goal.id)).progressCents).toBe(400_000);
    expect(await a.goal.activity({ id: goal.id })).toHaveLength(2);
    await expect(a.goal.allocate({ goalId: goal.id, accountId: savings.id, amountCents: -400_001, date: today })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("denies foreign goals and accounts for assignments and history", async () => {
    const { a, b, savings, bobSavings, create } = await setup();
    const goal = await create(a);
    await expect(b.goal.activity({ id: goal.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.goal.allocate({ goalId: goal.id, accountId: bobSavings.id, amountCents: 1, date: today })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.goal.allocate({ goalId: goal.id, accountId: savings.id, amountCents: 1, date: today })).rejects.toThrow();
    expect(await b.goal.funds()).toHaveLength(1);
  });
  it("prevents mixing dollar claims and percentage tracking", async () => {
    const { a, savings, create } = await setup();
    const goal = await create(a, { links: [{ accountId: savings.id, shareBps: 5000 }] });
    await expect(a.goal.allocate({ goalId: goal.id, accountId: savings.id, amountCents: 1, date: today })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("rejects signed-out callers", async () => {
    const anon = callerFor(db, null);
    await expect(anon.goal.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.goal.create({ name: "x", targetCents: 1, targetDate: null, plannedMonthlyCents: null, manualCents: 0, links: [] })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("goals: progress and amounts", () => {
  it("adds the saved amount and the linked share of the balance", async () => {
    const { a, savings, create, find } = await setup();
    const goal = await create(a, { manualCents: 50_000, links: [{ accountId: savings.id, shareBps: 6000 }] });
    const listed = await find(a, goal.id);
    expect(listed.progressCents).toBe(50_000 + 600_000);
    expect(listed.links).toEqual([{ accountId: savings.id, accountName: "Savings", shareBps: 6000, balanceCents: 1_000_000, contributionCents: 600_000 }]);
  });

  it("AC-GOL-1: $12,000 in 12 months with $3,000 saved needs $750 a month", async () => {
    const { a, create, find } = await setup();
    const goal = await create(a, { manualCents: 300_000, targetDate: addMonthsToDate(today, 12) });
    expect(await find(a, goal.id)).toMatchObject({ neededCents: 75_000, budgetCents: 75_000 });
  });

  it("has nothing to say about a goal without a date", async () => {
    const { a, create, find } = await setup();
    const goal = await create(a, { manualCents: 100 });
    expect(await find(a, goal.id)).toMatchObject({ neededCents: null, standing: "no_date", budgetCents: 0 });
  });

  it("prefers the planned monthly amount for the budget", async () => {
    const { a, create, find } = await setup();
    const goal = await create(a, { targetDate: addMonthsToDate(today, 12), plannedMonthlyCents: 50_000 });
    expect(await find(a, goal.id)).toMatchObject({ neededCents: 100_000, budgetCents: 50_000 });
  });

  it("orders active goals by date and puts completed ones after", async () => {
    const { a, create } = await setup();
    const late = await create(a, { name: "Late", targetDate: addMonthsToDate(today, 24) });
    const soon = await create(a, { name: "Soon", targetDate: addMonthsToDate(today, 6) });
    const undated = await create(a, { name: "Undated" });
    const done = await create(a, { name: "Done", manualCents: 1_200_000 });
    await a.goal.complete({ id: done.id });
    expect((await a.goal.list()).map((g) => g.id)).toEqual([soon.id, late.id, undated.id, done.id]);
  });
});

describe("goals: sharing an account (AC-GOL-2)", () => {
  it("blocks a second goal from taking more than what is left of an account", async () => {
    const { a, savings, create } = await setup();
    await create(a, { name: "A", links: [{ accountId: savings.id, shareBps: 6000 }] });
    await expect(create(a, { name: "B", links: [{ accountId: savings.id, shareBps: 5000 }] })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("Only 40%"),
    });
    await create(a, { name: "B", links: [{ accountId: savings.id, shareBps: 4000 }] });
    await expect(create(a, { name: "C", links: [{ accountId: savings.id, shareBps: 100 }] })).rejects.toMatchObject({
      message: expect.stringContaining("already allocated"),
    });
    expect(await a.goal.list()).toHaveLength(2);
  });

  it("doesn't count a goal's own share against itself when it is edited", async () => {
    const { a, savings, base, create } = await setup();
    const first = await create(a, { name: "A", links: [{ accountId: savings.id, shareBps: 6000 }] });
    await create(a, { name: "B", links: [{ accountId: savings.id, shareBps: 4000 }] });
    await a.goal.update({ ...base, id: first.id, name: "A", links: [{ accountId: savings.id, shareBps: 6000 }] });
    await expect(a.goal.update({ ...base, id: first.id, name: "A", links: [{ accountId: savings.id, shareBps: 7000 }] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("frees the share when a goal is archived or deleted", async () => {
    const { a, savings, create } = await setup();
    const first = await create(a, { name: "A", links: [{ accountId: savings.id, shareBps: 10_000 }] });
    await expect(create(a, { name: "B", links: [{ accountId: savings.id, shareBps: 5000 }] })).rejects.toThrow();
    await a.goal.archive({ id: first.id });
    const second = await create(a, { name: "B", links: [{ accountId: savings.id, shareBps: 5000 }] });
    await a.goal.delete({ id: second.id });
    await create(a, { name: "C", links: [{ accountId: savings.id, shareBps: 10_000 }] });
  });

  it("won't reopen a goal whose share was taken in the meantime", async () => {
    const { a, savings, create } = await setup();
    const first = await create(a, { name: "A", links: [{ accountId: savings.id, shareBps: 6000 }] });
    await a.goal.archive({ id: first.id });
    await create(a, { name: "B", links: [{ accountId: savings.id, shareBps: 6000 }] });
    await expect(a.goal.reopen({ id: first.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("only links the user's own asset accounts", async () => {
    const { a, bobSavings, create, newAccount } = await setup();
    await expect(create(a, { links: [{ accountId: bobSavings.id, shareBps: 5000 }] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const card = await newAccount(a, "Visa", -30_000, "credit_card");
    await expect(create(a, { links: [{ accountId: card.id, shareBps: 5000 }] })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("debt") });
  });

  it("rejects an account linked twice, a bad share and a bad target", async () => {
    const { a, savings, create } = await setup();
    await expect(create(a, { links: [{ accountId: savings.id, shareBps: 1000 }, { accountId: savings.id, shareBps: 1000 }] })).rejects.toThrow();
    await expect(create(a, { links: [{ accountId: savings.id, shareBps: 0 }] })).rejects.toThrow();
    await expect(create(a, { links: [{ accountId: savings.id, shareBps: 10_001 }] })).rejects.toThrow();
    await expect(create(a, { targetCents: 0 })).rejects.toThrow();
    await expect(create(a, { name: "  " })).rejects.toThrow();
  });
});

describe("goals: projection and standing", () => {
  /** A savings account that received `amount` on the 15th of each of the last three months. */
  async function savingsWithDeposits(amountCents: number) {
    const s = await setup();
    const account = await s.newAccount(s.a, "Saver", 0);
    for (const k of [3, 2, 1]) {
      await s.a.transaction.create({ accountId: account.id, categoryId: null, date: `${addMonths(thisMonth, -k)}-15`, amountCents, merchant: "Deposit", notes: null });
    }
    return { ...s, account };
  }

  it("projects from the average of the last three months, and is on track when that meets the date", async () => {
    const { a, account, create, find } = await savingsWithDeposits(100_000);
    const goal = await create(a, { targetCents: 600_000, targetDate: addMonthsToDate(today, 6), links: [{ accountId: account.id, shareBps: 10_000 }] });
    const listed = await find(a, goal.id);
    expect(listed.progressCents).toBe(300_000);
    expect(listed).toMatchObject({ averageMonthlyCents: 100_000, projectedDate: addMonthsToDate(today, 3), standing: "on_track" });
  });

  it("is behind when the projection is later than the date", async () => {
    const { a, account, create, find } = await savingsWithDeposits(100_000);
    const goal = await create(a, { targetCents: 600_000, targetDate: addMonthsToDate(today, 2), links: [{ accountId: account.id, shareBps: 10_000 }] });
    expect(await find(a, goal.id)).toMatchObject({ standing: "behind" });
  });

  it("uses only the goal's share of the account's pace", async () => {
    const { a, account, create, find } = await savingsWithDeposits(100_000);
    const goal = await create(a, { targetCents: 600_000, targetDate: addMonthsToDate(today, 24), links: [{ accountId: account.id, shareBps: 5000 }] });
    expect(await find(a, goal.id)).toMatchObject({ progressCents: 150_000, averageMonthlyCents: 50_000, projectedDate: addMonthsToDate(today, 9) });
  });

  it("is behind when saving has stalled, and needs history with nothing linked", async () => {
    const { a, savings, create, find } = await setup();
    const stalled = await create(a, { targetCents: 2_000_000, targetDate: addMonthsToDate(today, 6), links: [{ accountId: savings.id, shareBps: 10_000 }] });
    expect(await find(a, stalled.id)).toMatchObject({ averageMonthlyCents: 0, projectedDate: null, standing: "behind" });
    const manual = await create(a, { name: "Manual", targetCents: 2_000_000, targetDate: addMonthsToDate(today, 6), manualCents: 100 });
    expect(await find(a, manual.id)).toMatchObject({ averageMonthlyCents: null, projectedDate: null, standing: "needs_history" });
  });

  it("is overdue once the date has passed without reaching the target", async () => {
    const { a, create, find } = await setup();
    const goal = await create(a, { targetDate: "2020-01-01", manualCents: 100 });
    expect(await find(a, goal.id)).toMatchObject({ standing: "overdue", neededCents: 1_199_900 });
  });
});

describe("goals: completing, archiving and reopening", () => {
  it("completes a goal that reached its target and keeps the date", async () => {
    const { a, create, find } = await setup();
    const goal = await create(a, { manualCents: 1_200_000, targetDate: addMonthsToDate(today, 12) });
    expect(await find(a, goal.id)).toMatchObject({ standing: "complete", neededCents: null });
    const done = await a.goal.complete({ id: goal.id });
    expect(done).toMatchObject({ status: "completed", completedOn: today });
    expect(await find(a, goal.id)).toMatchObject({ status: "completed", standing: null, budgetCents: 0 });
  });

  it("refuses to complete a goal that hasn't reached its target, or one that isn't active", async () => {
    const { a, create } = await setup();
    const goal = await create(a, { manualCents: 100 });
    await expect(a.goal.complete({ id: goal.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const met = await create(a, { name: "Met", manualCents: 1_200_000 });
    await a.goal.complete({ id: met.id });
    await expect(a.goal.complete({ id: met.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("hides archived goals unless asked, and reopening clears the completion date", async () => {
    const { a, create, find } = await setup();
    const goal = await create(a, { manualCents: 1_200_000 });
    await a.goal.complete({ id: goal.id });
    await a.goal.archive({ id: goal.id });
    expect(await a.goal.list()).toEqual([]);
    expect(await find(a, goal.id, true)).toMatchObject({ status: "archived", completedOn: today });

    await a.goal.reopen({ id: goal.id });
    expect(await find(a, goal.id)).toMatchObject({ status: "active", completedOn: null });
  });

  it("edits a goal's details and replaces its links as a whole", async () => {
    const { a, savings, base, create, find } = await setup();
    const goal = await create(a, { links: [{ accountId: savings.id, shareBps: 5000 }] });
    await a.goal.update({ ...base, id: goal.id, name: "Bigger house", targetCents: 2_000_000, plannedMonthlyCents: 10_000, manualCents: 5, targetDate: "2030-01-01", links: [] });
    expect(await find(a, goal.id)).toMatchObject({ name: "Bigger house", targetCents: 2_000_000, plannedMonthlyCents: 10_000, manualCents: 5, targetDate: "2030-01-01", links: [] });
  });

  it("deletes a goal", async () => {
    const { a, create } = await setup();
    const goal = await create(a);
    await a.goal.delete({ id: goal.id });
    expect(await a.goal.list({ includeArchived: true })).toEqual([]);
    await expect(a.goal.delete({ id: goal.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("goals: the budget", () => {
  it("AC-GOL-4: a $750 a month goal shows as a budget line and lowers what is left", async () => {
    const { a, create } = await setup();
    const goal = await create(a, { name: "House", manualCents: 300_000, targetDate: addMonthsToDate(today, 12) });
    const month = await a.budget.month({ month: thisMonth });
    expect(month.goals).toEqual([{ id: goal.id, name: "House", amountCents: 75_000 }]);
    expect(month).toMatchObject({ goalsCents: 75_000, remainingCents: 0, leftCents: -75_000 });
  });

  it("combines with the category budgets", async () => {
    const { a, create } = await setup();
    const groceries = (await a.category.list()).flatMap((g) => g.categories).find((c) => c.name === "Groceries")!;
    await a.budget.set({ categoryId: groceries.id, month: thisMonth, amountCents: 100_000, rollover: false });
    await create(a, { plannedMonthlyCents: 25_000 });
    expect(await a.budget.month({ month: thisMonth })).toMatchObject({ budgetedCents: 100_000, goalsCents: 25_000, remainingCents: 100_000, leftCents: 75_000 });
  });

  it("only counts a goal for the months it is running", async () => {
    const { a, create } = await setup();
    await create(a, { plannedMonthlyCents: 25_000, targetDate: addMonthsToDate(today, 2) });
    expect((await a.budget.month({ month: addMonths(thisMonth, -1) })).goalsCents).toBe(0);
    expect((await a.budget.month({ month: addMonths(thisMonth, 2) })).goalsCents).toBe(25_000);
    expect((await a.budget.month({ month: addMonths(thisMonth, 3) })).goalsCents).toBe(0);
  });

  it("leaves out completed and archived goals", async () => {
    const { a, create } = await setup();
    const done = await create(a, { name: "Done", manualCents: 1_200_000, plannedMonthlyCents: 5000 });
    await a.goal.complete({ id: done.id });
    const old = await create(a, { name: "Old", plannedMonthlyCents: 7000 });
    await a.goal.archive({ id: old.id });
    expect((await a.budget.month({ month: thisMonth })).goals).toEqual([]);
  });
});

describe("goals: deleting a linked account", () => {
  it("moves the goal's share of the balance into its saved amount, so progress doesn't drop", async () => {
    const { a, savings, create, find } = await setup();
    const goal = await create(a, { manualCents: 50_000, links: [{ accountId: savings.id, shareBps: 6000 }] });
    expect((await find(a, goal.id)).progressCents).toBe(650_000);

    await a.account.delete({ id: savings.id });
    expect(await find(a, goal.id)).toMatchObject({ progressCents: 650_000, manualCents: 650_000, links: [] });
  });

  it("adds up several goals' shares and leaves unlinked goals alone", async () => {
    const { a, savings, create, find } = await setup();
    const one = await create(a, { name: "One", links: [{ accountId: savings.id, shareBps: 2500 }] });
    const two = await create(a, { name: "Two", links: [{ accountId: savings.id, shareBps: 5000 }] });
    const other = await create(a, { name: "Other", manualCents: 7 });
    await a.account.delete({ id: savings.id });
    expect((await find(a, one.id)).manualCents).toBe(250_000);
    expect((await find(a, two.id)).manualCents).toBe(500_000);
    expect((await find(a, other.id)).manualCents).toBe(7);
  });

  it("adds nothing for an overdrawn account", async () => {
    const { a, create, find, newAccount } = await setup();
    const overdrawn = await newAccount(a, "Overdrawn", -5_000, "checking");
    const goal = await create(a, { links: [{ accountId: overdrawn.id, shareBps: 10_000 }] });
    await a.account.delete({ id: overdrawn.id });
    expect((await find(a, goal.id)).manualCents).toBe(0);
  });

  it("still refuses to delete another user's account, and changes nothing", async () => {
    const { a, b, bobSavings, create, find, savings } = await setup();
    const goal = await create(a, { links: [{ accountId: savings.id, shareBps: 5000 }] });
    await expect(a.account.delete({ id: bobSavings.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await find(a, goal.id)).manualCents).toBe(0);
    expect((await b.account.list()).items).toHaveLength(1);
  });
});

describe("goals: other users", () => {
  it("never lets a second user see or change the first user's goals", async () => {
    const { a, b, base, create, savings } = await setup();
    const goal = await create(a, { manualCents: 1_200_000, links: [{ accountId: savings.id, shareBps: 5000 }] });

    expect(await b.goal.list({ includeArchived: true })).toEqual([]);
    await expect(b.goal.update({ ...base, id: goal.id, name: "Hacked" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.goal.complete({ id: goal.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.goal.archive({ id: goal.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.goal.reopen({ id: goal.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.goal.delete({ id: goal.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await a.goal.list())[0]).toMatchObject({ name: "House", status: "active" });
  });

  it("keeps account allocation and the budget separate per user", async () => {
    const { a, b, bobSavings, create, savings } = await setup();
    await create(a, { links: [{ accountId: savings.id, shareBps: 10_000 }], plannedMonthlyCents: 9000 });
    // Alice's 100% doesn't use up anything of Bob's account, and Bob's budget has no goal line.
    await b.goal.create({ name: "Car", targetCents: 500_000, targetDate: null, plannedMonthlyCents: null, manualCents: 0, links: [{ accountId: bobSavings.id, shareBps: 10_000 }] });
    expect((await b.budget.month({ month: thisMonth })).goalsCents).toBe(0);
    expect((await a.budget.month({ month: thisMonth })).goalsCents).toBe(9000);
  });
});
