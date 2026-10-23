import { addDays, toUtcDateString } from "@budget/core";
import type { Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

async function person(name: string) {
  const user = await createUser(db, name);
  return { ...user, caller: callerFor(db, user) };
}

const card = { name: "Visa", type: "credit_card", institution: null, openingBalanceCents: -30_000 } as const;
const today = () => toUtcDateString(new Date());

describe("credit limits", () => {
  it("stores a limit on a credit card and returns it in the list", async () => {
    const { caller } = await person("Limit Lee");
    const created = await caller.account.create({ ...card, creditLimitCents: 500_000 });
    expect(created.creditLimitCents).toBe(500_000);
    expect((await caller.account.list()).items[0]).toMatchObject({ creditLimitCents: 500_000, balanceCents: -30_000 });
  });

  it("starts without a limit, and sets and clears it with setCreditLimit", async () => {
    const { caller } = await person("Limit Mo");
    const created = await caller.account.create(card);
    expect(created.creditLimitCents).toBeNull();
    expect((await caller.account.setCreditLimit({ id: created.id, creditLimitCents: 250_000 })).creditLimitCents).toBe(250_000);
    expect((await caller.account.setCreditLimit({ id: created.id, creditLimitCents: null })).creditLimitCents).toBeNull();
  });

  it("keeps the limit when an update leaves it out, and drops it if the account stops being a credit card", async () => {
    const { caller } = await person("Limit Ned");
    const created = await caller.account.create({ ...card, creditLimitCents: 100_000 });
    const renamed = await caller.account.update({ id: created.id, ...card, name: "Visa Gold" });
    expect(renamed).toMatchObject({ name: "Visa Gold", creditLimitCents: 100_000 });
    const changed = await caller.account.update({ id: created.id, ...card, type: "checking", openingBalanceCents: 0, creditLimitCents: 100_000 });
    expect(changed.creditLimitCents).toBeNull();
  });

  it("ignores a limit on accounts that aren't credit cards, and only sets one on cards", async () => {
    const { caller } = await person("Limit Oz");
    const checking = await caller.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 0, creditLimitCents: 5_000 });
    expect(checking.creditLimitCents).toBeNull();
    const mortgage = await caller.account.create({ name: "Home loan", type: "mortgage", institution: null, openingBalanceCents: -30_000_000, creditLimitCents: 5_000 });
    expect(mortgage.creditLimitCents).toBeNull();
    expect(mortgage.openingBalanceCents).toBe(-30_000_000);
    await expect(caller.account.setCreditLimit({ id: checking.id, creditLimitCents: 5_000 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects limits that are zero, negative or fractional", async () => {
    const { caller } = await person("Limit Pat");
    const created = await caller.account.create(card);
    for (const creditLimitCents of [0, -5, 10.5]) {
      await expect(caller.account.setCreditLimit({ id: created.id, creditLimitCents })).rejects.toThrow();
    }
  });

  it("lets nobody else read or change another household's credit limit", async () => {
    const alice = await person("Alice Limit");
    const bob = await person("Bob Limit");
    const created = await alice.caller.account.create({ ...card, creditLimitCents: 100_000 });

    expect((await bob.caller.account.list()).items).toHaveLength(0);
    await expect(bob.caller.account.setCreditLimit({ id: created.id, creditLimitCents: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(bob.caller.account.update({ id: created.id, ...card, creditLimitCents: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await alice.caller.account.list()).items[0]!.creditLimitCents).toBe(100_000);
  });

  it("hides a private card's limit from the rest of the household", async () => {
    const alice = await person("Alice Home");
    const created = await alice.caller.account.create({ ...card, creditLimitCents: 100_000 });
    await alice.caller.account.setPrivate({ id: created.id, isPrivate: true });

    const bob = await person("Bob Home");
    const { token } = await alice.caller.household.createInvite();
    await bob.caller.household.join({ token });

    expect((await bob.caller.account.list()).items).toHaveLength(0);
    expect((await bob.caller.account.trends()).accounts).toHaveLength(0);
    await expect(bob.caller.account.setCreditLimit({ id: created.id, creditLimitCents: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("real estate accounts", () => {
  it("counts as an asset in net worth, with its estimated value as the balance", async () => {
    const { caller } = await person("Estate Eve");
    await caller.account.create({ name: "House", type: "real_estate", institution: null, openingBalanceCents: 40_000_000 });
    await caller.account.create({ ...card, openingBalanceCents: -10_000 });
    const { items, summary } = await caller.account.list();
    expect(items.find((a) => a.type === "real_estate")!.balanceCents).toBe(40_000_000);
    expect(summary).toEqual({ assetsCents: 40_000_000, liabilitiesCents: -10_000, netWorthCents: 39_990_000 });
  });
});

describe("account list activity and trends", () => {
  it("reports the last transaction date", async () => {
    const { caller } = await person("Active Ann");
    const account = await caller.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 0 });
    expect((await caller.account.list()).items[0]!.lastTransactionDate).toBeNull();
    await caller.transaction.create({ accountId: account.id, categoryId: null, date: "2026-03-10", amountCents: -100, merchant: "A", notes: null });
    await caller.transaction.create({ accountId: account.id, categoryId: null, date: "2026-04-02", amountCents: -100, merchant: "B", notes: null });
    expect((await caller.account.list()).items[0]!.lastTransactionDate).toBe("2026-04-02");
  });

  it("gives weekly balances ending at today and the balance a month ago", async () => {
    const { caller } = await person("Trend Tim");
    const account = await caller.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 10_000 });
    const now = today();
    await caller.transaction.create({ accountId: account.id, categoryId: null, date: addDays(now, -5), amountCents: 3_000, merchant: "Pay", notes: null });
    await caller.transaction.create({ accountId: account.id, categoryId: null, date: addDays(now, -50), amountCents: -2_000, merchant: "Rent", notes: null });

    const trends = await caller.account.trends();
    expect(trends.today).toBe(now);
    const row = trends.accounts.find((a) => a.id === account.id)!;
    expect(row.points).toHaveLength(13);
    expect(row.points[12]).toEqual({ date: now, cents: 11_000 });
    expect(row.points[0]).toEqual({ date: addDays(now, -84), cents: 10_000 });
    expect(row.balanceMonthAgoCents).toBe(8_000);
  });

  it("only includes the caller's household", async () => {
    const alice = await person("Trend Alice");
    const bob = await person("Trend Bob");
    await alice.caller.account.create({ name: "Mine", type: "checking", institution: null, openingBalanceCents: 1 });
    expect((await bob.caller.account.trends()).accounts).toHaveLength(0);
  });

  it("needs a session", async () => {
    await expect(callerFor(db, null).account.trends()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(callerFor(db, null).account.setCreditLimit({ id: "x", creditLimitCents: 1 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("net worth chart", () => {
  const tx = (caller: Awaited<ReturnType<typeof person>>["caller"], accountId: string, daysAgo: number, amountCents: number) =>
    caller.transaction.create({ accountId, categoryId: null, date: addDays(today(), -daysAgo), amountCents, merchant: "X", notes: null });

  it("performance: a point per day for a month, the starting value, current value and change", async () => {
    const { caller } = await person("Chart Cy");
    const checking = await caller.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 100_000 });
    await caller.account.create({ ...card, openingBalanceCents: -20_000 });
    await tx(caller, checking.id, 40, 5_000); // before the range
    await tx(caller, checking.id, 3, 10_000);

    const result = await caller.report.netWorthPerformance({ range: "1m" });
    expect(result.granularity).toBe("day");
    expect(result.points.length).toBeGreaterThanOrEqual(28);
    expect(result.points.at(-1)!.key).toBe(today());
    expect(result.baselineCents).toBe(85_000); // 100000 + 5000 - 20000
    expect(result.currentCents).toBe(95_000);
    expect(result).toMatchObject({ changeCents: 10_000, percent: 11.8 });
    expect(result.points.find((p) => p.key === addDays(today(), -3))!.netWorthCents).toBe(95_000);
    expect(result.points.find((p) => p.key === addDays(today(), -4))!.netWorthCents).toBe(85_000);
  });

  it("performance: all time is monthly and starts at the first transaction", async () => {
    const { caller } = await person("Chart Di");
    const account = await caller.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 0 });
    await caller.transaction.create({ accountId: account.id, categoryId: null, date: "2024-02-10", amountCents: 700, merchant: "Old", notes: null });
    const result = await caller.report.netWorthPerformance({ range: "all" });
    expect(result.granularity).toBe("month");
    expect(result.from).toBe("2024-02-10");
    expect(result.points[0]).toMatchObject({ key: "2024-02", netWorthCents: 700 });
    expect(result.currentCents).toBe(700);
  });

  it("performance: only the chosen accounts, and ids that aren't the caller's are ignored", async () => {
    const alice = await person("Chart Alice");
    const bob = await person("Chart Bob");
    const a1 = await alice.caller.account.create({ name: "A1", type: "checking", institution: null, openingBalanceCents: 1_000 });
    await alice.caller.account.create({ name: "A2", type: "savings", institution: null, openingBalanceCents: 4_000 });
    const bobAccount = await bob.caller.account.create({ name: "B1", type: "checking", institution: null, openingBalanceCents: 900_000 });

    const all = await alice.caller.report.netWorthPerformance({ range: "1m" });
    expect(all.currentCents).toBe(5_000);
    const one = await alice.caller.report.netWorthPerformance({ range: "1m", accountIds: [a1.id] });
    expect(one.currentCents).toBe(1_000);
    // Another household's account id doesn't add anything, and selecting only it gives nothing of theirs.
    const sneaky = await alice.caller.report.netWorthPerformance({ range: "1m", accountIds: [a1.id, bobAccount.id] });
    expect(sneaky.currentCents).toBe(1_000);
    const onlyTheirs = await alice.caller.report.netWorthPerformance({ range: "1m", accountIds: [bobAccount.id] });
    expect(onlyTheirs.currentCents).toBe(0);
    expect((await alice.caller.report.netWorthBreakdown({ period: "monthly", accountIds: [bobAccount.id] })).points.every((p) => p.netWorthCents === 0)).toBe(true);
    // An empty list means no filter.
    expect((await alice.caller.report.netWorthPerformance({ range: "1m", accountIds: [] })).currentCents).toBe(5_000);
  });

  it("hides another member's private account from both views, even when its id is passed", async () => {
    const alice = await person("Chart Owner");
    const secret = await alice.caller.account.create({ name: "Secret", type: "savings", institution: null, openingBalanceCents: 70_000 });
    await alice.caller.account.setPrivate({ id: secret.id, isPrivate: true });
    const bob = await person("Chart Member");
    await bob.caller.household.join({ token: (await alice.caller.household.createInvite()).token });

    for (const accountIds of [undefined, [secret.id]]) {
      expect((await bob.caller.report.netWorthPerformance({ range: "1m", accountIds })).currentCents).toBe(0);
      expect((await bob.caller.report.netWorthBreakdown({ period: "monthly", accountIds })).points.every((p) => p.netWorthCents === 0)).toBe(true);
    }
    expect((await alice.caller.report.netWorthPerformance({ range: "1m" })).currentCents).toBe(70_000);
  });

  it("breakdown: balances by group per period, assets up, liabilities down, current period partial", async () => {
    const { caller } = await person("Chart Eli");
    await caller.account.create({ name: "House", type: "real_estate", institution: null, openingBalanceCents: 500_000 });
    await caller.account.create({ name: "Cash", type: "checking", institution: null, openingBalanceCents: 20_000 });
    await caller.account.create({ ...card, openingBalanceCents: -5_000 });
    await caller.account.create({ name: "Loan", type: "loan", institution: null, openingBalanceCents: -100_000 });

    for (const period of ["monthly", "quarterly", "yearly"] as const) {
      const { points } = await caller.report.netWorthBreakdown({ period });
      const last = points.at(-1)!;
      expect(last.groups).toMatchObject({ real_estate: 500_000, cash: 20_000, credit_cards: -5_000, loans: -100_000 });
      expect(last).toMatchObject({ assetsCents: 520_000, liabilitiesCents: -105_000, netWorthCents: 415_000 });
      expect(last.partial).toBe(true);
    }
    expect((await caller.report.netWorthBreakdown({ period: "monthly" })).points.length).toBeLessThanOrEqual(12);
  });

  it("needs a session and rejects an unknown range", async () => {
    await expect(callerFor(db, null).report.netWorthPerformance({ range: "1m" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const { caller } = await person("Chart Fay");
    // @ts-expect-error not a range
    await expect(caller.report.netWorthPerformance({ range: "5y" })).rejects.toThrow();
  });
});