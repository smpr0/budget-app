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
