import { addMonths, monthOf, toUtcDateString } from "@budget/core";
import type { Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

const THIS_MONTH = monthOf(toUtcDateString(new Date()));
const month = (offset: number) => addMonths(THIS_MONTH, offset);

async function seed() {
  const alice = await createUser(db, "Alice");
  const bob = await createUser(db, "Bob");
  const a = callerFor(db, alice);
  const b = callerFor(db, bob);
  const account = await a.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 0 });
  const category = async (caller: typeof a, name: string) =>
    (await caller.category.list()).flatMap((group) => group.categories).find((c) => c.name === name)!;
  const add = (amountCents: number, date: string, categoryId: string | null) =>
    a.transaction.create({ accountId: account.id, categoryId, date, amountCents, merchant: "Shop", notes: null });
  return { alice, bob, a, b, account, category, add };
}

const rowOf = async (caller: ReturnType<typeof callerFor>, m: string, categoryId: string) =>
  (await caller.budget.plan({ month: m })).groups.flatMap((g) => g.categories).find((c) => c.categoryId === categoryId)!;

describe("budget settings", () => {
  it("defaults to the category budget and all future months, and saves changes", async () => {
    const { a } = await seed();
    expect(await a.budget.settings()).toEqual({ system: "category", defaultScope: "future" });
    await a.budget.updateSettings({ system: "flex", defaultScope: "this_month" });
    expect(await a.budget.settings()).toEqual({ system: "flex", defaultScope: "this_month" });
    await a.budget.updateSettings({ system: "category", defaultScope: "future" });
    expect(await a.budget.settings()).toEqual({ system: "category", defaultScope: "future" });
  });

  it("keeps each household's settings apart", async () => {
    const { a, b } = await seed();
    await a.budget.updateSettings({ system: "flex", defaultScope: "this_month" });
    expect(await b.budget.settings()).toEqual({ system: "category", defaultScope: "future" });
  });
});

describe("setting a budget with a scope", () => {
  it("'future' stays in effect, 'this month only' restores the earlier amount next month", async () => {
    const { a, category } = await seed();
    const groceries = await category(a, "Groceries");
    await a.budget.set({ categoryId: groceries.id, month: month(0), amountCents: 40_000, rollover: false });
    await a.budget.set({ categoryId: groceries.id, month: month(1), amountCents: 60_000, rollover: false, scope: "this_month" });
    expect((await rowOf(a, month(0), groceries.id)).plannedCents).toBe(40_000);
    expect((await rowOf(a, month(1), groceries.id)).plannedCents).toBe(60_000);
    expect((await rowOf(a, month(2), groceries.id)).plannedCents).toBe(40_000);
    await a.budget.set({ categoryId: groceries.id, month: month(0), amountCents: 45_000, rollover: false, scope: "future" });
    expect((await rowOf(a, month(1), groceries.id)).plannedCents).toBe(60_000);
    expect((await rowOf(a, month(3), groceries.id)).plannedCents).toBe(40_000);
  });

  it("uses the household's default scope when none is given", async () => {
    const { a, category } = await seed();
    const groceries = await category(a, "Groceries");
    await a.budget.updateSettings({ system: "category", defaultScope: "this_month" });
    await a.budget.set({ categoryId: groceries.id, month: month(0), amountCents: 10_000, rollover: false });
    expect((await rowOf(a, month(0), groceries.id)).plannedCents).toBe(10_000);
    expect((await rowOf(a, month(1), groceries.id)).plannedCents).toBe(0);
  });

  it("rejects another household's category", async () => {
    const { a, b, category } = await seed();
    const groceries = await category(a, "Groceries");
    await expect(b.budget.set({ categoryId: groceries.id, month: month(0), amountCents: 1, rollover: false })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.budget.setBucket({ categoryId: groceries.id, bucket: "fixed" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("flex budget", () => {
  it("covers flexible categories with one number and keeps fixed ones separate", async () => {
    const { a, category, add } = await seed();
    const rent = await category(a, "Rent & mortgage");
    const groceries = await category(a, "Groceries");
    const restaurants = await category(a, "Restaurants");
    await a.budget.updateSettings({ system: "flex", defaultScope: "future" });
    await add(-100_000, `${month(0)}-02`, rent.id);
    await add(-20_000, `${month(0)}-03`, groceries.id);
    await add(-15_000, `${month(0)}-04`, restaurants.id);
    await a.budget.set({ categoryId: rent.id, month: month(0), amountCents: 100_000, rollover: false });
    await a.budget.setFlexible({ month: month(0), amountCents: 50_000, rollover: false });

    const plan = await a.budget.plan({ month: month(0) });
    expect(plan.system).toBe("flex");
    expect(plan.buckets.fixed).toMatchObject({ plannedCents: 100_000, actualCents: 100_000 });
    expect(plan.flex).toMatchObject({ plannedCents: 50_000, actualCents: 35_000, remainingCents: 15_000 });
    expect(plan.expenses).toMatchObject({ plannedCents: 150_000, actualCents: 135_000 });

    // The older summary treats the flexible number as budgeted and counts everything it covers.
    const summary = await a.budget.month({ month: month(0) });
    expect(summary).toMatchObject({ budgetedCents: 150_000, spentCents: 135_000, remainingCents: 15_000, unbudgetedSpentCents: 0 });
  });

  it("lets a category move between buckets", async () => {
    const { a, category } = await seed();
    const groceries = await category(a, "Groceries");
    expect((await rowOf(a, month(0), groceries.id)).bucket).toBe("flexible");
    await a.budget.setBucket({ categoryId: groceries.id, bucket: "fixed" });
    expect((await rowOf(a, month(0), groceries.id)).bucket).toBe("fixed");
    await a.budget.setBucket({ categoryId: groceries.id, bucket: "non_monthly" });
    expect((await rowOf(a, month(0), groceries.id)).bucket).toBe("non_monthly");
    const paycheck = await category(a, "Paycheck");
    await expect(a.budget.setBucket({ categoryId: paycheck.id, bucket: "fixed" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("keeps the flexible number private to the household", async () => {
    const { a, b } = await seed();
    await a.budget.updateSettings({ system: "flex", defaultScope: "future" });
    await b.budget.updateSettings({ system: "flex", defaultScope: "future" });
    await a.budget.setFlexible({ month: month(0), amountCents: 77_700, rollover: false });
    expect((await b.budget.plan({ month: month(0) })).flex.plannedCents).toBe(0);
    expect((await a.budget.plan({ month: month(0) })).flex.plannedCents).toBe(77_700);
  });

  it("applies 'this month only' to the flexible number", async () => {
    const { a } = await seed();
    await a.budget.setFlexible({ month: month(0), amountCents: 10_000, rollover: false });
    await a.budget.setFlexible({ month: month(1), amountCents: 99_000, rollover: false, scope: "this_month" });
    await a.budget.updateSettings({ system: "flex", defaultScope: "future" });
    expect((await a.budget.plan({ month: month(1) })).flex.plannedCents).toBe(99_000);
    expect((await a.budget.plan({ month: month(2) })).flex.plannedCents).toBe(10_000);
  });
});

describe("suggestions, recalculate and clear", () => {
  it("averages the last three full months, per category and for the flexible total", async () => {
    const { a, category, add } = await seed();
    const groceries = await category(a, "Groceries");
    const rent = await category(a, "Rent & mortgage");
    const paycheck = await category(a, "Paycheck");
    for (const offset of [-3, -2, -1]) {
      await add(-30_100, `${month(offset)}-05`, groceries.id);
      await add(-100_000, `${month(offset)}-01`, rent.id);
      await add(200_000, `${month(offset)}-15`, paycheck.id);
    }
    await add(-999_900, `${month(0)}-05`, groceries.id); // this month is not history
    const suggestions = await a.budget.suggestions({ month: month(0) });
    expect(suggestions.byCategory[groceries.id]).toBe(30_000);
    expect(suggestions.byCategory[rent.id]).toBe(100_000);
    expect(suggestions.byCategory[paycheck.id]).toBe(200_000);
    expect(suggestions.flexibleCents).toBe(30_000);
  });

  it("ignores transfers and other members' private accounts, and counts split parts under their category", async () => {
    const { a, b, alice, category, add, account } = await seed();
    void alice;
    const groceries = await category(a, "Groceries");
    const clothing = await category(a, "Clothing");
    await add(-30_000, `${month(-1)}-05`, null).then(async (t) => {
      await a.transaction.setSplits({ transactionId: t.id, parts: [{ categoryId: groceries.id, amountCents: -20_000, notes: null }, { categoryId: clothing.id, amountCents: -10_000, notes: null }] });
    });
    const savings = await a.account.create({ name: "Savings", type: "savings", institution: null, openingBalanceCents: 0 });
    await a.transfer.create({ fromAccountId: account.id, toAccountId: savings.id, amountCents: 50_000, date: `${month(-1)}-06`, notes: null });
    const suggestions = await a.budget.suggestions({ month: month(0) });
    expect(suggestions.byCategory[groceries.id]).toBe(6_500); // 20,000 / 3 = 6,667 -> $65
    expect(suggestions.byCategory[clothing.id]).toBe(3_500);
    expect(suggestions.flexibleCents).toBe(10_000);
    // Bob can't see any of it.
    expect((await b.budget.suggestions({ month: month(0) })).flexibleCents).toBe(0);
  });

  it("hides another member's private account from the household's suggestions", async () => {
    const alice = await createUser(db, "Alice");
    const bob = await createUser(db, "Bob");
    const a = callerFor(db, alice);
    const b = callerFor(db, bob);
    const { token } = await a.household.createInvite();
    await b.household.join({ token });
    const vault = await b.account.create({ name: "Vault", type: "checking", institution: null, openingBalanceCents: 0 });
    const groceries = (await b.category.list()).flatMap((g) => g.categories).find((c) => c.name === "Groceries")!;
    await b.transaction.create({ accountId: vault.id, categoryId: groceries.id, date: `${month(-1)}-05`, amountCents: -30_000, merchant: "Shop", notes: null });
    await b.account.setPrivate({ id: vault.id, isPrivate: true });
    expect((await a.budget.suggestions({ month: month(0) })).byCategory[groceries.id]).toBe(0);
    expect((await a.budget.plan({ month: month(-1) })).hiddenAccountCount).toBe(1);
    expect((await b.budget.suggestions({ month: month(0) })).byCategory[groceries.id]).toBe(10_000);
    // A recalculation by Alice does not use the hidden spending either.
    expect((await a.budget.recalculate({ month: month(0) })).categories).toBe(0);
  });

  it("recalculate replaces amounts from this month on, keeps earlier months and asks nothing of other households", async () => {
    const { a, b, category, add } = await seed();
    const groceries = await category(a, "Groceries");
    for (const offset of [-3, -2, -1]) await add(-30_000, `${month(offset)}-05`, groceries.id);
    await a.budget.set({ categoryId: groceries.id, month: month(-4), amountCents: 12_300, rollover: true });
    await a.budget.set({ categoryId: groceries.id, month: month(1), amountCents: 1, rollover: true });
    const result = await a.budget.recalculate({ month: month(0) });
    expect(result.categories).toBe(1);
    expect((await rowOf(a, month(-2), groceries.id)).plannedCents).toBe(12_300);
    expect(await rowOf(a, month(0), groceries.id)).toMatchObject({ plannedCents: 30_000, rollover: true });
    expect((await rowOf(a, month(1), groceries.id)).plannedCents).toBe(30_000);
    expect((await a.budget.plan({ month: month(0) })).flex.plannedCents).toBe(0); // category mode
    // The other household has nothing.
    expect((await b.budget.plan({ month: month(0) })).expenses.plannedCents).toBe(0);
  });

  it("clear all removes every budget value but keeps settings and buckets", async () => {
    const { a, b, category } = await seed();
    const groceries = await category(a, "Groceries");
    const other = await category(b, "Groceries");
    await a.budget.updateSettings({ system: "flex", defaultScope: "this_month" });
    await a.budget.setBucket({ categoryId: groceries.id, bucket: "fixed" });
    await a.budget.set({ categoryId: groceries.id, month: month(0), amountCents: 100, rollover: false, scope: "future" });
    await a.budget.setFlexible({ month: month(0), amountCents: 200, rollover: false, scope: "future" });
    await b.budget.set({ categoryId: other.id, month: month(0), amountCents: 300, rollover: false });
    expect((await a.budget.clearAll()).count).toBe(2);
    const plan = await a.budget.plan({ month: month(0) });
    expect(plan.expenses.plannedCents).toBe(0);
    expect(plan.system).toBe("flex");
    expect((await rowOf(a, month(0), groceries.id)).bucket).toBe("fixed");
    expect((await rowOf(b, month(0), other.id)).plannedCents).toBe(300);
  });
});

describe("apply (walkthrough)", () => {
  it("saves the system, buckets and amounts in one go", async () => {
    const { a, category } = await seed();
    const rent = await category(a, "Rent & mortgage");
    const paycheck = await category(a, "Paycheck");
    const groceries = await category(a, "Groceries");
    await a.budget.saveSetup({
      month: month(0),
      system: "flex",
      categories: [
        { categoryId: paycheck.id, amountCents: 400_000 },
        { categoryId: rent.id, amountCents: 150_000 },
      ],
      flexibleCents: 60_000,
      buckets: [{ categoryId: groceries.id, bucket: "flexible" }],
    });
    const plan = await a.budget.plan({ month: month(0) });
    expect(plan).toMatchObject({ system: "flex", leftToBudgetCents: 400_000 - 210_000 });
    expect(plan.income.plannedCents).toBe(400_000);
    expect(plan.flex.plannedCents).toBe(60_000);
  });

  it("rejects categories of another household and transfers", async () => {
    const { a, b, category } = await seed();
    const groceries = await category(a, "Groceries");
    await expect(b.budget.saveSetup({ month: month(0), system: "category", categories: [{ categoryId: groceries.id, amountCents: 1 }] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const transfer = await category(a, "Transfer");
    await expect(a.budget.saveSetup({ month: month(0), system: "category", categories: [{ categoryId: transfer.id, amountCents: 1 }] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    // Nothing was changed by the failed attempts.
    expect((await b.budget.settings()).system).toBe("category");
  });
});

describe("period views (planned grid in one request)", () => {
  const groupOf = (view: Awaited<ReturnType<ReturnType<typeof callerFor>["budget"]["period"]>>, name: string) => view.groups.find((g) => g.name === name)!;

  it("year view: 12 month columns of planned amounts per category and group, with totals", async () => {
    const { a, category } = await seed();
    const groceries = await category(a, "Groceries");
    const paycheck = await category(a, "Paycheck");
    const year = THIS_MONTH.slice(0, 4);
    await a.budget.set({ categoryId: groceries.id, month: `${year}-02`, amountCents: 40_000, rollover: false });
    await a.budget.set({ categoryId: groceries.id, month: `${year}-05`, amountCents: 50_000, rollover: false });
    await a.budget.set({ categoryId: paycheck.id, month: `${year}-01`, amountCents: 200_000, rollover: false });
    const view = await a.budget.period({ view: "year", month: `${year}-06` });
    expect(view.columns).toHaveLength(12);
    const food = groupOf(view, "Food & dining");
    const row = food.categories.find((c) => c.categoryId === groceries.id)!;
    expect(row.budgeted).toBe(true);
    expect(row.planned.slice(0, 6)).toEqual([0, 40_000, 40_000, 40_000, 50_000, 50_000]);
    expect(food.planned[11]).toBe(50_000);
    expect(food.categories.find((c) => c.name === "Restaurants")!.budgeted).toBe(false);
    expect(view.incomeTotals).toEqual(Array(12).fill(200_000));
    expect(view.expenseTotals[1]).toBe(40_000);
  });

  it("flex budgets plan fixed + non-monthly + the flexible number", async () => {
    const { a, category } = await seed();
    const rent = await category(a, "Rent & mortgage");
    const groceries = await category(a, "Groceries");
    const year = THIS_MONTH.slice(0, 4);
    await a.budget.updateSettings({ system: "flex", defaultScope: "future" });
    await a.budget.set({ categoryId: rent.id, month: `${year}-01`, amountCents: 100_000, rollover: false });
    await a.budget.set({ categoryId: groceries.id, month: `${year}-01`, amountCents: 99_000, rollover: false }); // ignored: flexible
    await a.budget.setFlexible({ month: `${year}-03`, amountCents: 60_000, rollover: false });
    const view = await a.budget.period({ view: "year", month: `${year}-06` });
    expect(view.flex.slice(0, 4)).toEqual([0, 0, 60_000, 60_000]);
    expect(view.buckets.fixed[0]).toBe(100_000);
    expect(view.expenseTotals.slice(0, 4)).toEqual([100_000, 100_000, 160_000, 160_000]);
    expect(groupOf(view, "Food & dining").categories.find((c) => c.categoryId === groceries.id)!.planned[3]).toBe(0);
  });

  it("decade view: ten year columns from the selected year, months of each year added up", async () => {
    const { a, category } = await seed();
    const paycheck = await category(a, "Paycheck");
    const year = Number(THIS_MONTH.slice(0, 4));
    await a.budget.set({ categoryId: paycheck.id, month: `${year}-11`, amountCents: 200_000, rollover: false });
    const view = await a.budget.period({ view: "decade", month: THIS_MONTH });
    expect(view.columns).toEqual(Array.from({ length: 10 }, (_, i) => String(year + i)));
    expect(view.incomeTotals[0]).toBe(400_000);
    expect(view.incomeTotals[1]).toBe(2_400_000);
    expect(view.incomeTotals[9]).toBe(2_400_000);
  });

  it("only uses the household's own budgets", async () => {
    const { a, b, category } = await seed();
    const paycheck = await category(a, "Paycheck");
    await a.budget.set({ categoryId: paycheck.id, month: THIS_MONTH, amountCents: 1_000, rollover: false });
    expect((await b.budget.period({ view: "decade", month: THIS_MONTH })).incomeTotals.every((cents) => cents === 0)).toBe(true);
  });
});
