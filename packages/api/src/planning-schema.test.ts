import { accounts, categories, categoryGroups, eq, goalAccounts, goals, recurringItems, transactions, type Database, user as userTable } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { accountBalanceHistory, netWorthInputs } from "./queries";
import { createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

type Owner = { id: string; householdId: string };

async function makeAccount(owner: Owner, openingBalanceCents = 0) {
  const [account] = await db
    .insert(accounts)
    .values({ userId: owner.id, householdId: owner.householdId, name: "Checking", type: "checking", openingBalanceCents })
    .returning();
  return account!;
}

const recurring = (owner: Owner, overrides: Partial<typeof recurringItems.$inferInsert> = {}) => ({
  userId: owner.id,
  householdId: owner.householdId,
  merchantKey: "spotify",
  merchant: "Spotify",
  kind: "expense" as const,
  frequency: "monthly" as const,
  expectedAmountCents: -1199,
  nextDate: "2026-11-03",
  ...overrides,
});

describe("recurring_items", () => {
  it("stores an item with sensible defaults", async () => {
    const user = await createUser(db);
    const [row] = await db.insert(recurringItems).values(recurring(user)).returning();
    expect(row).toMatchObject({ status: "suggested", source: "detected", variable: false, lastDate: null, previousAmountCents: null });
  });

  it("allows one item per merchant and direction for a user", async () => {
    const user = await createUser(db);
    await db.insert(recurringItems).values(recurring(user));
    await expect(db.insert(recurringItems).values(recurring(user))).rejects.toThrow();
    // Income from the same merchant is a different item, and another user may have the same merchant.
    await db.insert(recurringItems).values(recurring(user, { kind: "income", expectedAmountCents: 1199 }));
    const other = await createUser(db);
    await db.insert(recurringItems).values(recurring(other));
  });

  it("keeps the amount's sign in line with its kind", async () => {
    const user = await createUser(db);
    await expect(db.insert(recurringItems).values(recurring(user, { kind: "expense", expectedAmountCents: 1199 }))).rejects.toThrow();
    await expect(db.insert(recurringItems).values(recurring(user, { merchantKey: "pay", kind: "income", expectedAmountCents: -5 }))).rejects.toThrow();
    await expect(db.insert(recurringItems).values(recurring(user, { merchantKey: "zero", expectedAmountCents: 0 }))).rejects.toThrow();
  });

  it("is removed with its user, and only loses the link when an account or category goes", async () => {
    const user = await createUser(db);
    const account = await makeAccount(user);
    const [group] = await db.insert(categoryGroups).values({ userId: user.id, householdId: user.householdId, name: "Bills", kind: "expense" }).returning();
    const [category] = await db.insert(categories).values({ userId: user.id, householdId: user.householdId, groupId: group!.id, name: "Streaming" }).returning();
    const [item] = await db.insert(recurringItems).values(recurring(user, { accountId: account.id, categoryId: category!.id })).returning();

    await db.delete(accounts).where(eq(accounts.id, account.id));
    await db.delete(categories).where(eq(categories.id, category!.id));
    const [after] = await db.select().from(recurringItems).where(eq(recurringItems.id, item!.id));
    expect(after).toMatchObject({ accountId: null, categoryId: null });

    await db.delete(userTable).where(eq(userTable.id, user.id));
    expect(await db.select().from(recurringItems).where(eq(recurringItems.id, item!.id))).toEqual([]);
  });
});

describe("goals", () => {
  const goal = (owner: Owner, overrides: Partial<typeof goals.$inferInsert> = {}) => ({
    userId: owner.id,
    householdId: owner.householdId,
    name: "House",
    targetCents: 1_200_000,
    ...overrides,
  });

  it("stores a goal with defaults", async () => {
    const user = await createUser(db);
    const [row] = await db.insert(goals).values(goal(user)).returning();
    expect(row).toMatchObject({ type: "savings", status: "active", manualCents: 0, targetDate: null, plannedMonthlyCents: null, completedOn: null });
  });

  it("rejects a target of zero or less, and negative planned or saved amounts", async () => {
    const user = await createUser(db);
    await expect(db.insert(goals).values(goal(user, { targetCents: 0 }))).rejects.toThrow();
    await expect(db.insert(goals).values(goal(user, { plannedMonthlyCents: -1 }))).rejects.toThrow();
    await expect(db.insert(goals).values(goal(user, { manualCents: -1 }))).rejects.toThrow();
    await db.insert(goals).values(goal(user, { plannedMonthlyCents: 0 }));
  });

  it("links accounts with a share of 1 to 10000 basis points, once per goal and account", async () => {
    const user = await createUser(db);
    const account = await makeAccount(user);
    const [row] = await db.insert(goals).values(goal(user)).returning();
    const link = (shareBps: number) => ({ userId: user.id, householdId: user.householdId, goalId: row!.id, accountId: account.id, shareBps });

    await expect(db.insert(goalAccounts).values(link(0))).rejects.toThrow();
    await expect(db.insert(goalAccounts).values(link(10_001))).rejects.toThrow();
    await db.insert(goalAccounts).values(link(6000));
    await expect(db.insert(goalAccounts).values(link(1000))).rejects.toThrow();
  });

  it("removes links with their goal or their account, and everything with the user", async () => {
    const user = await createUser(db);
    const a = await makeAccount(user);
    const b = await makeAccount(user);
    const [g] = await db.insert(goals).values(goal(user)).returning();
    await db.insert(goalAccounts).values([
      { userId: user.id, householdId: user.householdId, goalId: g!.id, accountId: a.id, shareBps: 5000 },
      { userId: user.id, householdId: user.householdId, goalId: g!.id, accountId: b.id, shareBps: 5000 },
    ]);

    await db.delete(accounts).where(eq(accounts.id, a.id));
    expect(await db.select().from(goalAccounts).where(eq(goalAccounts.goalId, g!.id))).toHaveLength(1);
    await db.delete(goals).where(eq(goals.id, g!.id));
    expect(await db.select().from(goalAccounts).where(eq(goalAccounts.goalId, g!.id))).toEqual([]);

    const [again] = await db.insert(goals).values(goal(user)).returning();
    await db.insert(goalAccounts).values({ userId: user.id, householdId: user.householdId, goalId: again!.id, accountId: b.id, shareBps: 100 });
    await db.delete(userTable).where(eq(userTable.id, user.id));
    expect(await db.select().from(goals).where(eq(goals.id, again!.id))).toEqual([]);
  });
});

describe("accountBalanceHistory", () => {
  it("gives each account's starting balance and monthly changes, keyed by account", async () => {
    const user = await createUser(db);
    const checking = await makeAccount(user, 100_000);
    const savings = await makeAccount(user, 500_000);
    const tx = (accountId: string, date: string, amountCents: number) => ({ userId: user.id, householdId: user.householdId, accountId, date, amountCents, merchant: "x" });
    await db.insert(transactions).values([
      tx(checking.id, "2026-07-15", -2_000), // before the range
      tx(checking.id, "2026-08-02", -5_000),
      tx(checking.id, "2026-08-20", 40_000),
      tx(checking.id, "2026-10-01", -1_000),
      tx(savings.id, "2026-09-10", 25_000),
      tx(savings.id, "2026-11-01", 99_999), // after the range
    ]);

    const history = await accountBalanceHistory(db, { userId: user.id, householdId: user.householdId }, { from: "2026-08-01", to: "2026-10-31" });
    const byId = new Map(history.map((h) => [h.id, h]));
    expect(byId.get(checking.id)).toMatchObject({ isLiability: false, balanceBeforeCents: 98_000, changeByMonth: { "2026-08": 35_000, "2026-10": -1_000 } });
    expect(byId.get(savings.id)).toMatchObject({ balanceBeforeCents: 500_000, changeByMonth: { "2026-09": 25_000 } });
  });

  it("only includes the user's own accounts", async () => {
    const alice = await createUser(db, "Alice");
    const bob = await createUser(db, "Bob");
    await makeAccount(alice, 1);
    const own = await makeAccount(bob, 2);
    const history = await accountBalanceHistory(db, { userId: bob.id, householdId: bob.householdId }, { from: "2026-01-01", to: "2026-12-31" });
    expect(history.map((h) => h.id)).toEqual([own.id]);
  });

  it("marks liabilities, and net worth inputs are the same numbers without the ids", async () => {
    const user = await createUser(db);
    const [card] = await db.insert(accounts).values({ userId: user.id, householdId: user.householdId, name: "Visa", type: "credit_card", openingBalanceCents: -30_000 }).returning();
    const range = { from: "2026-01-01", to: "2026-12-31" };
    const history = await accountBalanceHistory(db, { userId: user.id, householdId: user.householdId }, range);
    expect(history).toEqual([{ id: card!.id, type: "credit_card", isLiability: true, balanceBeforeCents: -30_000, changeByMonth: {} }]);
    expect(await netWorthInputs(db, { userId: user.id, householdId: user.householdId }, range)).toEqual([{ isLiability: true, balanceBeforeCents: -30_000, changeByMonth: {} }]);
  });
});
