import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { ensureHousehold, eq, householdMembers, households, schema, type Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

const membershipsOf = (userId: string) => db.select().from(householdMembers).where(eq(householdMembers.userId, userId));

describe("ensureHousehold", () => {
  it("gives a user a household of their own, owned by them, named after them", async () => {
    const user = await createUser(db, "Alex Doe");
    const [member] = await membershipsOf(user.id);
    expect(member).toMatchObject({ householdId: user.householdId, role: "owner" });
    const [household] = await db.select().from(households).where(eq(households.id, user.householdId));
    expect(household).toMatchObject({ ownerId: user.id, name: "Alex's household" });
  });

  it("is idempotent, even when called at the same moment", async () => {
    const id = crypto.randomUUID();
    await db.insert(schema.user).values({ id, name: "Racer", email: `${id}@example.test` });
    const results = await Promise.all(Array.from({ length: 6 }, () => ensureHousehold(db, id)));
    expect(new Set(results).size).toBe(1);
    expect(await membershipsOf(id)).toHaveLength(1);
    // The losers' spare households were cleaned up: only one household is owned by this user.
    expect(await db.select().from(households).where(eq(households.ownerId, id))).toHaveLength(1);
  });

  it("is created on a user's first request when sign-up didn't make one", async () => {
    const id = crypto.randomUUID();
    await db.insert(schema.user).values({ id, name: "Old Timer", email: `${id}@example.test` });
    expect(await membershipsOf(id)).toHaveLength(0);

    const caller = callerFor(db, { id, name: "Old Timer", email: `${id}@example.test` });
    await caller.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 100 });
    expect(await membershipsOf(id)).toHaveLength(1);
    expect((await caller.account.list()).items).toHaveLength(1);
  });

  it("is removed with the user", async () => {
    const user = await createUser(db);
    await db.delete(schema.user).where(eq(schema.user.id, user.id));
    expect(await db.select().from(households).where(eq(households.id, user.householdId))).toEqual([]);
    expect(await membershipsOf(user.id)).toEqual([]);
  });
});

describe("households keep data apart, and share it between members", () => {
  async function setup() {
    const alice = await createUser(db, "Alice");
    const bob = await createUser(db, "Bob");
    const a = callerFor(db, alice);
    const b = callerFor(db, bob);
    const checking = await a.account.create({ name: "Joint checking", type: "checking", institution: null, openingBalanceCents: 100_000 });
    const groceries = (await a.category.list()).flatMap((group) => group.categories).find((category) => category.name === "Groceries")!;
    await a.transaction.create({ accountId: checking.id, categoryId: groceries.id, date: "2026-03-05", amountCents: -4_000, merchant: "Market", notes: null });
    await a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 50_000, rollover: false });
    await a.rule.create({ merchantMatch: "contains", merchantValue: "market", direction: null, minAmountCents: null, maxAmountCents: null, categoryId: groceries.id });
    await a.goal.create({ name: "Trip", targetCents: 200_000, targetDate: null, plannedMonthlyCents: null, manualCents: 0, links: [{ accountId: checking.id, shareBps: 10_000 }] });
    return { alice, bob, a, b, checking, groceries };
  }

  /** What a caller can see across every shared area. */
  const view = async (caller: ReturnType<typeof callerFor>) => ({
    accounts: (await caller.account.list()).items.map((account) => account.name),
    transactions: (await caller.transaction.list({ limit: 100, cursor: 0 })).items.map((t) => t.merchant),
    rules: (await caller.rule.list()).map((rule) => rule.merchantValue),
    goals: (await caller.goal.list()).map((goal) => goal.name),
  });

  it("a second household sees none of the first one's data and can't change it", async () => {
    const { a, b, checking, groceries } = await setup();
    expect(await view(b)).toEqual({ accounts: [], transactions: [], rules: [], goals: [] });
    expect(await view(a)).toEqual({ accounts: ["Joint checking"], transactions: ["Market"], rules: ["market"], goals: ["Trip"] });

    // Its own categories are its own: the same name in two households is fine.
    const bobCategories = (await b.category.list()).flatMap((group) => group.categories);
    expect(bobCategories.some((category) => category.id === groceries.id)).toBe(false);
    expect(bobCategories.some((category) => category.name === "Groceries")).toBe(true);

    await expect(b.account.delete({ id: checking.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.transaction.create({ accountId: checking.id, categoryId: null, date: "2026-03-06", amountCents: -1, merchant: "Sneaky", notes: null })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await b.budget.month({ month: "2026-03" })).groups.flatMap((group) => group.categories).every((row) => row.progress === null)).toBe(true);
  });

  it("two people in one household see and change the same data, and rows remember who made them", async () => {
    const { alice, bob, a, b, checking, groceries } = await setup();
    // Joining isn't built yet: put Bob in Alice's household directly, as the join flow will.
    await db.update(householdMembers).set({ householdId: alice.householdId, role: "member" }).where(eq(householdMembers.userId, bob.id));

    expect(await view(b)).toEqual(await view(a));
    expect((await b.category.list()).flatMap((group) => group.categories).some((category) => category.id === groceries.id)).toBe(true);

    const added = await b.transaction.create({ accountId: checking.id, categoryId: groceries.id, date: "2026-03-07", amountCents: -1_500, merchant: "Bakery", notes: null });
    expect(added.userId).toBe(bob.id);
    expect(added.householdId).toBe(alice.householdId);
    expect((await a.transaction.list({ limit: 100, cursor: 0 })).items.map((t) => t.merchant)).toContain("Bakery");

    // A change by one is visible to the other.
    await a.transaction.delete({ id: added.id });
    expect((await b.transaction.list({ limit: 100, cursor: 0 })).items.map((t) => t.merchant)).not.toContain("Bakery");
  });
});

describe("migrations 0009 and 0010 put existing rows in their owner's household", () => {
  it("backfills every shared table and keeps two people's data apart", async () => {
    const folder = fileURLToPath(new URL("../../db/drizzle", import.meta.url));
    const read = (name: string) => readFileSync(`${folder}/${name}`, "utf8");
    const client = new PGlite();
    for (const name of ["0000_init_auth", "0001_finance_core", "0002_rules", "0003_transfers", "0004_splits", "0005_budgets", "0006_bank-sync", "0007_recurring-goals", "0008_two-factor"]) {
      await client.exec(read(`${name}.sql`));
    }

    // Two people with the same category names, as the old per-user uniqueness allowed.
    for (const [u, name] of [["u1", "Ann Lee"], ["u2", "Ben Ray"]] as const) {
      await client.exec(`
        insert into "user" (id, name, email) values ('${u}', '${name}', '${u}@x.test');
        insert into category_groups (id, user_id, name, kind) values ('g-${u}', '${u}', 'Food', 'expense');
        insert into categories (id, user_id, group_id, name) values ('c-${u}', '${u}', 'g-${u}', 'Groceries');
        insert into accounts (id, user_id, name, type) values ('a-${u}', '${u}', 'Checking', 'checking');
        insert into transactions (id, user_id, account_id, category_id, date, amount_cents, merchant) values ('t-${u}', '${u}', 'a-${u}', 'c-${u}', '2026-03-01', -500, 'Market');
        insert into transaction_splits (id, user_id, transaction_id, category_id, amount_cents) values ('s-${u}', '${u}', 't-${u}', 'c-${u}', -500);
        insert into rules (id, user_id, merchant_match, merchant_value, category_id) values ('r-${u}', '${u}', 'contains', 'market', 'c-${u}');
        insert into budgets (id, user_id, category_id, month, amount_cents) values ('b-${u}', '${u}', 'c-${u}', '2026-03-01', 10000);
        insert into recurring_items (id, user_id, merchant_key, merchant, kind, frequency, expected_amount_cents, next_date) values ('ri-${u}', '${u}', 'spotify', 'Spotify', 'expense', 'monthly', -999, '2026-04-01');
        insert into goals (id, user_id, name, target_cents) values ('go-${u}', '${u}', 'Trip', 100000);
        insert into goal_accounts (id, user_id, goal_id, account_id, share_bps) values ('ga-${u}', '${u}', 'go-${u}', 'a-${u}', 5000);
      `);
    }

    await client.exec(read("0009_households.sql"));
    await client.exec(read("0010_private-accounts-edited-by.sql"));

    const one = async <T>(sql: string) => (await client.query<T>(sql)).rows;
    const households = await one<{ id: string; name: string; owner_id: string }>("select id, name, owner_id from households order by owner_id");
    expect(households.map((h) => [h.owner_id, h.name])).toEqual([["u1", "Ann's household"], ["u2", "Ben's household"]]);
    const members = await one<{ user_id: string; household_id: string; role: string }>("select user_id, household_id, role from household_members order by user_id");
    expect(members.map((m) => [m.user_id, m.role])).toEqual([["u1", "owner"], ["u2", "owner"]]);

    // 0010: every transaction starts as last edited by its creator, and accounts start out shared.
    expect((await one<{ user_id: string; updated_by: string }>("select user_id, updated_by from transactions")).every((row) => row.updated_by === row.user_id)).toBe(true);
    expect((await one<{ is_private: boolean }>("select is_private from accounts")).every((row) => row.is_private === false)).toBe(true);

    const householdOf = Object.fromEntries(members.map((m) => [m.user_id, m.household_id]));
    for (const table of ["category_groups", "categories", "accounts", "transactions", "transaction_splits", "rules", "budgets", "recurring_items", "goals", "goal_accounts"]) {
      const rows = await one<{ user_id: string; household_id: string | null }>(`select user_id, household_id from ${table}`);
      expect(rows, table).toHaveLength(2);
      for (const row of rows) expect(row.household_id, `${table} row of ${row.user_id}`).toBe(householdOf[row.user_id]);
    }
  });
});
