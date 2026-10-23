import { addMonths, groupFlow, monthOf, periodKeyOf, toUtcDateString } from "@budget/core";
import type { Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

const today = toUtcDateString(new Date());
const thisMonth = monthOf(today);
const lastMonth = addMonths(thisMonth, -1);
const inMonth = (month: string) => `${month}-01`;

async function person(name = "Test User") {
  const user = await createUser(db, name);
  return { ...user, caller: callerFor(db, user) };
}
type Person = Awaited<ReturnType<typeof person>>;

const newAccount = (who: Person, name: string, type: "checking" | "savings" = "checking") =>
  who.caller.account.create({ name, type, institution: null, openingBalanceCents: 0 });
const post = (who: Person, accountId: string, date: string, amountCents: number, merchant: string, categoryId: string | null = null) =>
  who.caller.transaction.create({ accountId, categoryId, date, amountCents, merchant, notes: null });
const category = async (who: Person, name: string) =>
  (await who.caller.category.list()).flatMap((group) => group.categories).find((c) => c.name === name)!;

/** Alice: paycheck and groceries this month, a smaller paycheck and rent last month, plus a transfer that must not count. */
async function seed() {
  const alice = await person("Alice");
  const checking = await newAccount(alice, "Checking");
  const savings = await newAccount(alice, "Savings", "savings");
  const [groceries, rent, paychecks] = await Promise.all([category(alice, "Groceries"), category(alice, "Rent & mortgage"), category(alice, "Paycheck")]);
  await post(alice, checking.id, inMonth(thisMonth), 500_000, "Acme Corp", paychecks.id);
  await post(alice, checking.id, inMonth(thisMonth), -20_000, "Safeway", groceries.id);
  await post(alice, checking.id, inMonth(thisMonth), -5_000, "Trader Joes", groceries.id);
  await post(alice, checking.id, inMonth(lastMonth), 300_000, "Acme Corp", paychecks.id);
  await post(alice, checking.id, inMonth(lastMonth), -150_000, "Landlord", rent.id);
  await alice.caller.transfer.create({ fromAccountId: checking.id, toAccountId: savings.id, date: inMonth(thisMonth), amountCents: 100_000, notes: null });
  return { alice, checking, savings, groceries, rent, paychecks };
}

describe("cashFlow.periods", () => {
  it("returns one point per month with income, expenses, savings and rate, leaving out transfers", async () => {
    const { alice } = await seed();
    const { points, currentKey } = await alice.caller.cashFlow.periods({ type: "month", count: 3 });
    expect(currentKey).toBe(thisMonth);
    expect(points.map((p) => p.key)).toEqual([addMonths(thisMonth, -2), lastMonth, thisMonth]);
    expect(points[0]).toMatchObject({ incomeCents: 0, spentCents: 0, savingsRate: null, partial: false });
    expect(points[1]).toMatchObject({ incomeCents: 300_000, spentCents: 150_000, savingsCents: 150_000, savingsRate: 50 });
    expect(points[2]).toMatchObject({ incomeCents: 500_000, spentCents: 25_000, savingsCents: 475_000, savingsRate: 95, partial: true });
  });

  it("buckets quarters and years, and flags only the current one as partial", async () => {
    const { alice } = await seed();
    const quarters = await alice.caller.cashFlow.periods({ type: "quarter", count: 2 });
    expect(quarters.points.at(-1)!.key).toBe(periodKeyOf(today, "quarter"));
    expect(quarters.points.at(-1)!.partial).toBe(true);
    expect(quarters.points[0]!.partial).toBe(false);
    const years = await alice.caller.cashFlow.periods({ type: "year", count: 1 });
    expect(years.points).toHaveLength(1);
    expect(years.points[0]!.key).toBe(today.slice(0, 4));
    // This year holds at least this month's income (last month may fall in the previous year in January).
    expect(years.points[0]!.incomeCents).toBeGreaterThanOrEqual(500_000);
  });

  it("says whether older periods exist", async () => {
    const { alice } = await seed();
    expect((await alice.caller.cashFlow.periods({ type: "month", count: 1 })).hasOlder).toBe(true);
    expect((await alice.caller.cashFlow.periods({ type: "month", count: 12 })).hasOlder).toBe(false);
    const empty = await person("Empty");
    expect((await empty.caller.cashFlow.periods({ type: "month", count: 1 })).hasOlder).toBe(false);
  });

  it("counts each part of a split under its own category, so filters see the parts", async () => {
    const { alice, checking, groceries, rent } = await seed();
    const tx = await post(alice, checking.id, inMonth(thisMonth), -10_000, "Target", groceries.id);
    await alice.caller.transaction.setSplits({
      transactionId: tx.id,
      parts: [
        { categoryId: groceries.id, amountCents: -7_000, notes: null },
        { categoryId: rent.id, amountCents: -3_000, notes: null },
      ],
    });
    const all = await alice.caller.cashFlow.periods({ type: "month", count: 1 });
    expect(all.points[0]!.spentCents).toBe(35_000);
    const onlyRent = await alice.caller.cashFlow.periods({ type: "month", count: 1, filters: { categoryIds: [rent.id] } });
    expect(onlyRent.points[0]).toMatchObject({ incomeCents: 0, spentCents: 3_000 });
    const onlyGroceries = await alice.caller.cashFlow.periods({ type: "month", count: 1, filters: { categoryIds: [groceries.id] } });
    expect(onlyGroceries.points[0]!.spentCents).toBe(32_000);
  });

  it("filters by account and by uncategorized", async () => {
    const { alice, savings } = await seed();
    await post(alice, savings.id, inMonth(thisMonth), 1_234, "Bank interest");
    const savingsOnly = await alice.caller.cashFlow.periods({ type: "month", count: 1, filters: { accountIds: [savings.id] } });
    expect(savingsOnly.points[0]).toMatchObject({ incomeCents: 1_234, spentCents: 0 });
    const none = await alice.caller.cashFlow.periods({ type: "month", count: 1, filters: { categoryIds: ["none"] } });
    expect(none.points[0]).toMatchObject({ incomeCents: 1_234, spentCents: 0 });
  });

  it("validates its input", async () => {
    const { alice } = await seed();
    await expect(alice.caller.cashFlow.periods({ type: "month", count: 0 })).rejects.toThrow();
    await expect(alice.caller.cashFlow.periods({ type: "year", count: 50 })).rejects.toThrow();
    await expect(alice.caller.cashFlow.periods({ type: "week" as never, count: 3 })).rejects.toThrow();
  });
});

describe("cashFlow.breakdown", () => {
  it("lists what a month was made of, consistent with the bar for that month", async () => {
    const { alice, groceries, paychecks } = await seed();
    const result = await alice.caller.cashFlow.breakdown({ period: thisMonth });
    expect(result).toMatchObject({ incomeCents: 500_000, spentCents: 25_000, savingsCents: 475_000, savingsRate: 95, partial: true });
    expect(result.from).toBe(`${thisMonth}-01`);

    const byCategory = (side: "income" | "expense") => groupFlow(result.rows, result.categories, "category", side);
    expect(byCategory("income").map((i) => [i.name, i.cents])).toEqual([[paychecks.name, 500_000]]);
    expect(byCategory("expense").map((i) => [i.name, i.cents])).toEqual([[groceries.name, 25_000]]);
    expect(groupFlow(result.rows, result.categories, "merchant", "expense").map((i) => [i.name, i.cents])).toEqual([
      ["Safeway", 20_000],
      ["Trader Joes", 5_000],
    ]);
    expect(groupFlow(result.rows, result.categories, "group", "expense")[0]!.name).toBe("Food & dining");

    const periods = await alice.caller.cashFlow.periods({ type: "month", count: 1 });
    expect(periods.points[0]).toMatchObject({ incomeCents: result.incomeCents, spentCents: result.spentCents });
  });

  it("covers a quarter and a year, and respects filters", async () => {
    const { alice, groceries } = await seed();
    const quarter = await alice.caller.cashFlow.breakdown({ period: periodKeyOf(today, "quarter") });
    expect(quarter.incomeCents).toBeGreaterThanOrEqual(500_000);
    const year = await alice.caller.cashFlow.breakdown({ period: today.slice(0, 4), filters: { categoryIds: [groceries.id] } });
    expect(year).toMatchObject({ incomeCents: 0, spentCents: 25_000 });
  });

  it("rejects a malformed period", async () => {
    const { alice } = await seed();
    await expect(alice.caller.cashFlow.breakdown({ period: "2026-13" })).rejects.toThrow();
    await expect(alice.caller.cashFlow.breakdown({ period: "soon" })).rejects.toThrow();
  });

  it("can show spending beyond income", async () => {
    const alice = await person("Spender");
    const checking = await newAccount(alice, "Checking");
    await post(alice, checking.id, inMonth(thisMonth), 10_000, "Gig");
    await post(alice, checking.id, inMonth(thisMonth), -15_000, "Shop");
    const result = await alice.caller.cashFlow.breakdown({ period: thisMonth });
    expect(result).toMatchObject({ incomeCents: 10_000, spentCents: 15_000, savingsCents: -5_000, savingsRate: -50 });
  });
});

describe("cash flow privacy", () => {
  it("a second user in another household sees none of the first user's data", async () => {
    const { alice, groceries } = await seed();
    const bob = await person("Bob");
    const periods = await bob.caller.cashFlow.periods({ type: "month", count: 3 });
    expect(periods.points.every((p) => p.incomeCents === 0 && p.spentCents === 0)).toBe(true);
    expect(periods.hasOlder).toBe(false);
    const breakdown = await bob.caller.cashFlow.breakdown({ period: thisMonth });
    expect(breakdown.rows).toEqual([]);
    expect(breakdown.categories.some((c) => c.id === groceries.id)).toBe(false);

    // Filtering by Alice's ids reveals nothing either.
    const aliceAccount = (await alice.caller.account.list()).items[0]!;
    const sneaky = await bob.caller.cashFlow.breakdown({ period: thisMonth, filters: { accountIds: [aliceAccount.id], categoryIds: [groceries.id] } });
    expect(sneaky.rows).toEqual([]);
  });

  it("hides another member's private account from totals and says how many are hidden", async () => {
    const alice = await person("Alice");
    const { token } = await alice.caller.household.createInvite();
    const bob = await person("Bob");
    await bob.caller.household.join({ token });

    const shared = await newAccount(alice, "Joint");
    const vault = await newAccount(bob, "Vault");
    await post(alice, shared.id, inMonth(thisMonth), 100_000, "Joint pay");
    await post(bob, vault.id, inMonth(thisMonth), 40_000, "Secret pay");
    await post(bob, vault.id, inMonth(thisMonth), -7_000, "Secret shop");

    // Public: both see everything.
    expect((await alice.caller.cashFlow.periods({ type: "month", count: 1 })).points[0]!.incomeCents).toBe(140_000);

    await bob.caller.account.setPrivate({ id: vault.id, isPrivate: true });
    const aliceView = await alice.caller.cashFlow.periods({ type: "month", count: 1 });
    expect(aliceView.points[0]).toMatchObject({ incomeCents: 100_000, spentCents: 0 });
    expect(aliceView.hiddenAccountCount).toBe(1);
    const aliceBreakdown = await alice.caller.cashFlow.breakdown({ period: thisMonth });
    expect(aliceBreakdown).toMatchObject({ incomeCents: 100_000, spentCents: 0, hiddenAccountCount: 1 });
    expect(aliceBreakdown.rows.map((r) => r.merchant)).toEqual(["Joint pay"]);

    // The owner still sees it, and nothing is hidden from them.
    const bobView = await bob.caller.cashFlow.breakdown({ period: thisMonth });
    expect(bobView).toMatchObject({ incomeCents: 140_000, spentCents: 7_000, hiddenAccountCount: 0 });
  });

  it("needs a session", async () => {
    const out = callerFor(db, null);
    await expect(out.cashFlow.periods({ type: "month", count: 1 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(out.cashFlow.breakdown({ period: thisMonth })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
