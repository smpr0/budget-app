import { addDays, addMonths, defaultDashboardLayout, monthOf, recapWeeks, toUtcDateString } from "@budget/core";
import { accounts, dashboardLayouts, eq, type Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

const today = toUtcDateString(new Date());

async function person(name = "Test User") {
  const user = await createUser(db, name);
  return { ...user, caller: callerFor(db, user) };
}
type Person = Awaited<ReturnType<typeof person>>;

const newAccount = (who: Person, name: string, type: "checking" | "investment" | "credit_card" | "savings" = "checking", openingBalanceCents = 0) =>
  who.caller.account.create({ name, type, institution: null, openingBalanceCents });
const spend = (who: Person, accountId: string, date: string, amountCents: number, merchant = "Shop") =>
  who.caller.transaction.create({ accountId, categoryId: null, date, amountCents, merchant, notes: null });

describe("dashboard layout", () => {
  it("starts as the default for someone who never customized", async () => {
    const a = await person();
    expect(await a.caller.dashboard.layout()).toEqual(defaultDashboardLayout());
  });

  it("is remembered, in the saved order", async () => {
    const a = await person();
    const layout = defaultDashboardLayout().reverse().map((item) => (item.id === "budget" ? { ...item, enabled: false } : item));
    expect(await a.caller.dashboard.saveLayout({ layout })).toEqual(layout);
    expect(await a.caller.dashboard.layout()).toEqual(layout);
    // Saving again replaces it: still one row.
    await a.caller.dashboard.saveLayout({ layout: defaultDashboardLayout() });
    expect(await a.caller.dashboard.layout()).toEqual(defaultDashboardLayout());
    expect(await db.select().from(dashboardLayouts).where(eq(dashboardLayouts.userId, a.id))).toHaveLength(1);
  });

  it("only ever accepts a complete layout of known widgets", async () => {
    const a = await person();
    const full = defaultDashboardLayout();
    await expect(a.caller.dashboard.saveLayout({ layout: full.slice(1) })).rejects.toThrow();
    await expect(a.caller.dashboard.saveLayout({ layout: [...full.slice(1), full[1]!] })).rejects.toThrow();
    await expect(a.caller.dashboard.saveLayout({ layout: [...full.slice(1), { id: "credit_score" as never, enabled: true }] })).rejects.toThrow();
    expect(await a.caller.dashboard.layout()).toEqual(full);
  });

  it("fills in widgets missing from an older saved layout", async () => {
    const a = await person();
    await db.insert(dashboardLayouts).values({ userId: a.id, layout: [{ id: "net_worth", enabled: false }, { id: "retired_widget", enabled: true }] });
    const layout = await a.caller.dashboard.layout();
    expect(layout[0]).toEqual({ id: "net_worth", enabled: false });
    expect(layout).toHaveLength(defaultDashboardLayout().length);
    expect(layout.find((item) => item.id === "getting_started")?.enabled).toBe(false);
  });

  it("is per person: a second user can't read or change the first user's", async () => {
    const a = await person("Alice");
    const b = await person("Bob");
    const custom = defaultDashboardLayout().map((item) => ({ ...item, enabled: false }));
    await a.caller.dashboard.saveLayout({ layout: custom });

    // Bob sees the default, and saving his own doesn't touch Alice's.
    expect(await b.caller.dashboard.layout()).toEqual(defaultDashboardLayout());
    await b.caller.dashboard.saveLayout({ layout: defaultDashboardLayout().reverse() });
    expect(await a.caller.dashboard.layout()).toEqual(custom);
    expect(await b.caller.dashboard.layout()).toEqual(defaultDashboardLayout().reverse());
  });

  it("is per person even inside one household", async () => {
    const a = await person("Alice");
    const b = await person("Bob");
    const { token } = await a.caller.household.createInvite();
    await b.caller.household.join({ token });
    await a.caller.dashboard.saveLayout({ layout: defaultDashboardLayout().map((item) => ({ ...item, enabled: item.id === "goals" })) });
    expect((await b.caller.dashboard.layout()).filter((item) => item.enabled)).toHaveLength(8);
  });

  it("is removed with the person", async () => {
    const a = await person();
    await a.caller.dashboard.saveLayout({ layout: defaultDashboardLayout() });
    await db.delete((await import("@budget/db")).user).where(eq((await import("@budget/db")).user.id, a.id));
    expect(await db.select().from(dashboardLayouts).where(eq(dashboardLayouts.userId, a.id))).toEqual([]);
  });
});

describe("dashboard.spendingTrend", () => {
  it("runs this month's and last month's spending day by day, leaving transfers out", async () => {
    const a = await person();
    const checking = await newAccount(a, "Checking", "checking", 1_000_00);
    const savings = await newAccount(a, "Savings", "savings");
    const lastMonth = addMonths(monthOf(today), -1);
    await spend(a, checking.id, `${lastMonth}-01`, -20_00);
    await spend(a, checking.id, `${lastMonth}-28`, -50_00);
    await spend(a, checking.id, `${monthOf(today)}-01`, -10_00);
    await spend(a, checking.id, `${monthOf(today)}-01`, 400_00, "Paycheck"); // income isn't spending
    await a.caller.transfer.create({ fromAccountId: checking.id, toAccountId: savings.id, date: today, amountCents: 100_00, notes: null });

    const trend = await a.caller.dashboard.spendingTrend();
    expect(trend.month).toBe(monthOf(today));
    expect(trend.points[0]).toMatchObject({ day: 1, thisMonthCents: 10_00, lastMonthCents: 20_00 });
    const day = Number(today.slice(8, 10));
    expect(trend.points[day - 1]!.thisMonthCents).toBe(10_00);
    if (day < trend.points.length) expect(trend.points[day]!.thisMonthCents).toBeNull();
    expect(trend.thisMonthCents).toBe(10_00);
    expect(trend.lastMonthSameDayCents).toBe(day >= 28 ? 70_00 : 20_00);
  });

  it("doesn't count anyone else's data or other members' private accounts", async () => {
    const a = await person("Alice");
    const b = await person("Bob");
    const outsider = await person("Outsider");
    await spend(outsider, (await newAccount(outsider, "Theirs")).id, today, -999_00);

    const { token } = await a.caller.household.createInvite();
    await b.caller.household.join({ token });
    const shared = await newAccount(a, "Joint");
    const secret = await newAccount(a, "Alice private");
    await db.update(accounts).set({ isPrivate: true }).where(eq(accounts.id, secret.id));
    await spend(a, shared.id, today, -5_00);
    await spend(a, secret.id, today, -70_00);

    expect((await b.caller.dashboard.spendingTrend()).thisMonthCents).toBe(5_00);
    expect((await a.caller.dashboard.spendingTrend()).thisMonthCents).toBe(75_00);
    expect((await b.caller.dashboard.spendingTrend()).hiddenAccountCount).toBe(1);
  });
});

describe("dashboard.netWorthTrend", () => {
  it("gives net worth for each day with the change and percentage", async () => {
    const a = await person();
    const checking = await newAccount(a, "Checking", "checking", 1_000_00);
    await newAccount(a, "Card", "credit_card", -200_00); // owes $200 (liabilities are stored negative)
    await spend(a, checking.id, addDays(today, -3), 100_00, "Deposit");
    await spend(a, checking.id, today, -50_00);

    const trend = await a.caller.dashboard.netWorthTrend({ range: "1m" });
    expect(trend.points[trend.points.length - 1]).toMatchObject({ date: today, netWorthCents: 850_00 });
    expect(trend.points[0]!.netWorthCents).toBe(800_00);
    expect(trend.netWorthCents).toBe(850_00);
    expect(trend.changeCents).toBe(50_00);
    expect(trend.changePercent).toBe(6.3);
    expect(trend.hasAccounts).toBe(true);
    expect((await a.caller.dashboard.netWorthTrend({ range: "1y" })).points.length).toBeGreaterThan(360);
  });

  it("has no percentage when it started at zero, and nothing without accounts", async () => {
    const a = await person();
    expect(await a.caller.dashboard.netWorthTrend({ range: "3m" })).toMatchObject({ hasAccounts: false, netWorthCents: 0, changeCents: 0, changePercent: null });
    const checking = await newAccount(a, "Checking");
    await spend(a, checking.id, today, 5_00, "Gift");
    expect(await a.caller.dashboard.netWorthTrend({ range: "1m" })).toMatchObject({ changeCents: 5_00, changePercent: null });
  });

  it("never includes another household's accounts", async () => {
    const a = await person("Alice");
    const b = await person("Bob");
    await newAccount(a, "Checking", "checking", 5_000_00);
    expect(await b.caller.dashboard.netWorthTrend({ range: "1m" })).toMatchObject({ hasAccounts: false, netWorthCents: 0 });
  });
});

describe("dashboard.weeklyRecap", () => {
  it("compares the last full week with the week before and lists what is coming", async () => {
    const a = await person();
    const checking = await newAccount(a, "Checking", "checking", 1_000_00);
    const weeks = recapWeeks(today);
    await spend(a, checking.id, weeks.from, -30_00);
    await spend(a, checking.id, weeks.to, -20_00);
    await spend(a, checking.id, weeks.to, 200_00, "Paycheck");
    await spend(a, checking.id, weeks.previousFrom, -40_00);
    await spend(a, checking.id, today, -999_00, "This week"); // after the recap week

    const recap = await a.caller.dashboard.weeklyRecap();
    expect(recap).toMatchObject({
      from: weeks.from,
      to: weeks.to,
      hasData: true,
      spentCents: 50_00,
      incomeCents: 200_00,
      previousSpentCents: 40_00,
      netWorthChangeCents: 150_00,
      previousNetWorthChangeCents: -40_00,
    });
    expect(recap.netWorthCents).toBe(1_000_00 - 40_00 - 50_00 + 200_00);
    expect(recap.upcoming).toEqual([]);
  });

  it("lists confirmed bills due in the next seven days, and nobody else's", async () => {
    const a = await person("Alice");
    const b = await person("Bob");
    const checking = await newAccount(a, "Checking", "checking", 500_00);
    await a.caller.recurring.create({
      merchant: "Rent",
      kind: "expense",
      frequency: "monthly",
      amountCents: 90_00,
      variable: false,
      nextDate: addDays(today, 2),
      accountId: checking.id,
      categoryId: null,
    });
    await a.caller.recurring.create({
      merchant: "Gym",
      kind: "expense",
      frequency: "monthly",
      amountCents: 30_00,
      variable: false,
      nextDate: addDays(today, 20),
      accountId: checking.id,
      categoryId: null,
    });

    const recap = await a.caller.dashboard.weeklyRecap();
    expect(recap.upcoming.map((item) => [item.merchant, item.amountCents, item.nextDate])).toEqual([["Rent", 90_00, addDays(today, 2)]]);
    expect((await b.caller.dashboard.weeklyRecap()).upcoming).toEqual([]);
  });
});

describe("dashboard.investments", () => {
  it("lists investment accounts only, and says holdings aren't available", async () => {
    const a = await person();
    await newAccount(a, "Checking", "checking", 100_00);
    await newAccount(a, "Brokerage", "investment", 5_000_00);
    await newAccount(a, "Roth IRA", "investment", 9_000_00);

    const result = await a.caller.dashboard.investments();
    expect(result.holdingsAvailable).toBe(false);
    expect(result.totalCents).toBe(14_000_00);
    expect(result.accounts.map((account) => account.name)).toEqual(["Roth IRA", "Brokerage"]);
    expect(result).not.toHaveProperty("movers");
  });

  it("hides other members' private accounts and other households' accounts", async () => {
    const a = await person("Alice");
    const b = await person("Bob");
    const outsider = await person("Outsider");
    await newAccount(outsider, "Theirs", "investment", 1_000_000_00);
    const { token } = await a.caller.household.createInvite();
    await b.caller.household.join({ token });
    await newAccount(a, "Joint brokerage", "investment", 1_000_00);
    const secret = await newAccount(a, "Alice IRA", "investment", 2_000_00);
    await db.update(accounts).set({ isPrivate: true }).where(eq(accounts.id, secret.id));

    expect(await b.caller.dashboard.investments()).toMatchObject({ totalCents: 1_000_00, hiddenAccountCount: 1 });
    expect((await a.caller.dashboard.investments()).totalCents).toBe(3_000_00);
  });
});

describe("dashboard.gettingStarted", () => {
  it("ticks off steps as the household does them", async () => {
    const a = await person();
    const none = await a.caller.dashboard.gettingStarted();
    expect(none.doneCount).toBe(0);
    expect(none.steps).toHaveLength(5);

    const checking = await newAccount(a, "Checking");
    await spend(a, checking.id, today, -5_00);
    await a.caller.goal.create({ name: "Trip", targetCents: 100_00, targetDate: null, plannedMonthlyCents: null, manualCents: 0, links: [] });
    const some = await a.caller.dashboard.gettingStarted();
    expect(some.steps.filter((step) => step.done).map((step) => step.id)).toEqual(["account", "transactions", "goal"]);
  });

  it("is not affected by another household's data", async () => {
    const a = await person("Alice");
    const b = await person("Bob");
    await newAccount(a, "Checking");
    expect((await b.caller.dashboard.gettingStarted()).doneCount).toBe(0);
  });
});
