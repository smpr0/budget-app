import { toUtcDateString } from "@budget/core";
import type { Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { categoryTotals } from "./queries";
import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

/** Two users, each with a checking account, a category and their own caller. */
async function setup() {
  const alice = await createUser(db, "Alice");
  const bob = await createUser(db, "Bob");
  const a = callerFor(db, alice);
  const b = callerFor(db, bob);

  const aliceAccount = await a.account.create({
    name: "Alice checking",
    type: "checking",
    institution: null,
    openingBalanceCents: 100_000,
  });
  const bobAccount = await b.account.create({
    name: "Bob checking",
    type: "checking",
    institution: null,
    openingBalanceCents: 5_000,
  });

  const findCategory = async (caller: typeof a, name: string) =>
    (await caller.category.list()).flatMap((group) => group.categories).find((category) => category.name === name)!;

  return { a, b, alice, bob, aliceAccount, bobAccount, findCategory };
}

const baseTransaction = { categoryId: null, notes: null, date: "2026-03-10" } as const;

describe("authentication", () => {
  it("rejects signed-out callers on every router", async () => {
    const anon = callerFor(db, null);
    await expect(anon.account.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.category.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.budget.month({ month: "2026-03" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.rule.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.report.cashFlow({ from: "2026-01", to: "2026-03" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.transaction.list({ limit: 10, cursor: 0 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.dashboard.summary()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("accounts", () => {
  it("computes balance as opening balance plus transactions", async () => {
    const { a, aliceAccount } = await setup();
    await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -2_550, merchant: "Coffee" });
    await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: 40_000, merchant: "Refund" });

    const { items, summary } = await a.account.list();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ balanceCents: 100_000 - 2_550 + 40_000, transactionCount: 2 });
    expect(summary.netWorthCents).toBe(137_450);
  });

  it("subtracts liabilities from net worth", async () => {
    const { a } = await setup();
    await a.account.create({ name: "Visa", type: "credit_card", institution: null, openingBalanceCents: -30_000 });

    const { summary } = await a.account.list();
    expect(summary).toEqual({ assetsCents: 100_000, liabilitiesCents: -30_000, netWorthCents: 70_000 });
  });

  it("never shows one user's accounts to another", async () => {
    const { a, b } = await setup();
    expect((await a.account.list()).items.map((x) => x.name)).toEqual(["Alice checking"]);
    expect((await b.account.list()).items.map((x) => x.name)).toEqual(["Bob checking"]);
  });

  it("refuses to update or delete another user's account", async () => {
    const { a, b, aliceAccount } = await setup();

    await expect(
      b.account.update({ id: aliceAccount.id, name: "Hijacked", type: "checking", institution: null, openingBalanceCents: 0 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.account.delete({ id: aliceAccount.id })).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect((await a.account.list()).items[0]).toMatchObject({ name: "Alice checking", openingBalanceCents: 100_000 });
  });

  it("deletes an account's transactions with it", async () => {
    const { a, aliceAccount } = await setup();
    await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -100, merchant: "Gum" });

    await a.account.delete({ id: aliceAccount.id });

    expect((await a.account.list()).items).toHaveLength(0);
    expect((await a.transaction.list({ limit: 10, cursor: 0 })).items).toHaveLength(0);
  });
});

describe("transactions", () => {
  it("cannot be created in another user's account", async () => {
    const { a, bobAccount } = await setup();
    await expect(
      a.transaction.create({ ...baseTransaction, accountId: bobAccount.id, amountCents: -100, merchant: "Sneaky" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("cannot use another user's category", async () => {
    const { a, b, aliceAccount, findCategory } = await setup();
    const bobsGroceries = await findCategory(b, "Groceries");
    await expect(
      a.transaction.create({
        ...baseTransaction,
        accountId: aliceAccount.id,
        categoryId: bobsGroceries.id,
        amountCents: -100,
        merchant: "Sneaky",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("cannot be moved into another user's account on update", async () => {
    const { a, aliceAccount, bobAccount } = await setup();
    const tx = await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -100, merchant: "Gum" });
    await expect(
      a.transaction.update({ ...baseTransaction, id: tx.id, accountId: bobAccount.id, amountCents: -100, merchant: "Gum" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("cannot be edited or deleted by another user", async () => {
    const { a, b, aliceAccount, bobAccount } = await setup();
    const tx = await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -100, merchant: "Gum" });

    await expect(
      b.transaction.update({ ...baseTransaction, id: tx.id, accountId: bobAccount.id, amountCents: -999, merchant: "Hijacked" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.transaction.delete({ id: tx.id })).rejects.toMatchObject({ code: "NOT_FOUND" });

    const { items } = await a.transaction.list({ limit: 10, cursor: 0 });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ merchant: "Gum", amountCents: -100 });
    expect((await b.transaction.list({ limit: 10, cursor: 0 })).items).toHaveLength(0);
  });

  it("lists newest first and pages with a cursor", async () => {
    const { a, aliceAccount } = await setup();
    for (let day = 1; day <= 5; day++) {
      await a.transaction.create({
        ...baseTransaction,
        accountId: aliceAccount.id,
        date: `2026-03-0${day}`,
        amountCents: -day * 100,
        merchant: `Day ${day}`,
      });
    }

    const first = await a.transaction.list({ limit: 2, cursor: 0 });
    expect(first.items.map((t) => t.merchant)).toEqual(["Day 5", "Day 4"]);
    expect(first.nextCursor).toBe(2);

    const last = await a.transaction.list({ limit: 2, cursor: 4 });
    expect(last.items.map((t) => t.merchant)).toEqual(["Day 1"]);
    expect(last.nextCursor).toBeNull();
  });

  it("filters by account", async () => {
    const { a, aliceAccount } = await setup();
    const savings = await a.account.create({ name: "Savings", type: "savings", institution: null, openingBalanceCents: 0 });
    await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -100, merchant: "From checking" });
    await a.transaction.create({ ...baseTransaction, accountId: savings.id, amountCents: 100, merchant: "To savings" });

    const { items } = await a.transaction.list({ accountId: savings.id, limit: 10, cursor: 0 });
    expect(items.map((t) => t.merchant)).toEqual(["To savings"]);
  });

  it("rejects invalid input", async () => {
    const { a, aliceAccount } = await setup();
    await expect(
      a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: 0, merchant: "Zero" }),
    ).rejects.toThrow();
    await expect(
      a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: 1.5, merchant: "Fractional" }),
    ).rejects.toThrow();
  });
});

describe("categories", () => {
  it("seeds the default categories on first use, once", async () => {
    const { a } = await setup();
    const groups = await a.category.list();
    const names = groups.flatMap((group) => group.categories.map((category) => category.name));

    expect(groups.map((g) => g.name)).toContain("Income");
    expect(names).toContain("Groceries");
    expect(new Set(names).size).toBe(names.length);
    expect(await a.category.list()).toEqual(groups);
  });

  it("rejects duplicate names and groups from other users", async () => {
    const { a, b } = await setup();
    const [firstGroup] = await a.category.list();
    const [bobsGroup] = await b.category.list();

    await a.category.create({ groupId: firstGroup!.id, name: "Pet care" });
    await expect(a.category.create({ groupId: firstGroup!.id, name: "Pet care" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(a.category.create({ groupId: bobsGroup!.id, name: "Sneaky" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("leaves transactions uncategorized when their category is deleted", async () => {
    const { a, aliceAccount, findCategory } = await setup();
    const groceries = await findCategory(a, "Groceries");
    await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, categoryId: groceries.id, amountCents: -100, merchant: "Market" });

    await a.category.delete({ id: groceries.id });

    const { items } = await a.transaction.list({ limit: 10, cursor: 0 });
    expect(items[0]).toMatchObject({ merchant: "Market", categoryId: null, categoryName: null });
  });

  it("cannot delete another user's category", async () => {
    const { a, b, findCategory } = await setup();
    const groceries = await findCategory(a, "Groceries");
    await expect(b.category.delete({ id: groceries.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("transaction filters and bulk edits", () => {
  async function seed() {
    const ctx = await setup();
    const { a, aliceAccount, findCategory } = ctx;
    const groceries = await findCategory(a, "Groceries");
    const paycheck = await findCategory(a, "Paycheck");
    const add = (date: string, amountCents: number, merchant: string, categoryId: string | null, notes: string | null = null) =>
      a.transaction.create({ accountId: aliceAccount.id, categoryId, date, amountCents, merchant, notes });
    const market = await add("2026-03-01", -5_000, "Corner Market", groceries.id);
    const payroll = await add("2026-03-15", 200_000, "Payroll", paycheck.id);
    const discount = await add("2026-04-02", -1_000, "100% Discount_Store", null, "Bought a gift");
    return { ...ctx, groceries, paycheck, market, payroll, discount };
  }
  const merchants = (result: { items: { merchant: string }[] }) => result.items.map((item) => item.merchant).sort();
  const base = { limit: 50, cursor: 0 };

  it("filters by search text, treating % and _ literally", async () => {
    const { a } = await seed();
    expect(merchants(await a.transaction.list({ ...base, search: "market" }))).toEqual(["Corner Market"]);
    expect(merchants(await a.transaction.list({ ...base, search: "gift" }))).toEqual(["100% Discount_Store"]);
    expect(merchants(await a.transaction.list({ ...base, search: "%" }))).toEqual(["100% Discount_Store"]);
    expect(merchants(await a.transaction.list({ ...base, search: "_" }))).toEqual(["100% Discount_Store"]);
  });

  it("filters by date range, money in or out, amount range and category", async () => {
    const { a, groceries } = await seed();
    expect(merchants(await a.transaction.list({ ...base, dateFrom: "2026-03-10", dateTo: "2026-03-31" }))).toEqual(["Payroll"]);
    expect(merchants(await a.transaction.list({ ...base, flow: "income" }))).toEqual(["Payroll"]);
    expect(merchants(await a.transaction.list({ ...base, flow: "expense" }))).toEqual(["100% Discount_Store", "Corner Market"]);
    expect(merchants(await a.transaction.list({ ...base, minAmountCents: 2_000, maxAmountCents: 10_000 }))).toEqual(["Corner Market"]);
    expect(merchants(await a.transaction.list({ ...base, categoryId: groceries.id }))).toEqual(["Corner Market"]);
    expect(merchants(await a.transaction.list({ ...base, categoryId: "none" }))).toEqual(["100% Discount_Store"]);
  });

  it("rejects inverted ranges", async () => {
    const { a } = await seed();
    await expect(a.transaction.list({ ...base, dateFrom: "2026-05-01", dateTo: "2026-04-01" })).rejects.toThrow();
    await expect(a.transaction.list({ ...base, minAmountCents: 500, maxAmountCents: 100 })).rejects.toThrow();
  });

  it("never returns another user's rows, even when filtering", async () => {
    const { b, bobAccount } = await seed();
    await b.transaction.create({ ...baseTransaction, accountId: bobAccount.id, amountCents: -100, merchant: "Bob Market" });
    expect(merchants(await b.transaction.list({ ...base, search: "market" }))).toEqual(["Bob Market"]);
  });

  it("bulk-sets and clears categories", async () => {
    const { a, groceries, market, discount } = await seed();
    expect(await a.transaction.bulkSetCategory({ ids: [market.id, discount.id], categoryId: groceries.id })).toEqual({ count: 2 });
    expect(merchants(await a.transaction.list({ ...base, categoryId: groceries.id }))).toEqual(["100% Discount_Store", "Corner Market"]);
    await a.transaction.bulkSetCategory({ ids: [market.id], categoryId: null });
    expect(merchants(await a.transaction.list({ ...base, categoryId: "none" }))).toEqual(["Corner Market"]);
  });

  it("bulk-deletes", async () => {
    const { a, market, payroll } = await seed();
    expect(await a.transaction.bulkDelete({ ids: [market.id, payroll.id] })).toEqual({ count: 2, skipped: 0 });
    expect(merchants(await a.transaction.list(base))).toEqual(["100% Discount_Store"]);
  });

  it("won't let a second user bulk-edit or bulk-delete the first user's rows", async () => {
    const { a, b, groceries, market } = await seed();
    const bobCategory = (await b.category.list()).flatMap((group) => group.categories)[0]!;
    expect(await b.transaction.bulkSetCategory({ ids: [market.id], categoryId: bobCategory.id })).toEqual({ count: 0 });
    expect(await b.transaction.bulkDelete({ ids: [market.id] })).toEqual({ count: 0, skipped: 1 });
    await expect(b.transaction.bulkSetCategory({ ids: [market.id], categoryId: groceries.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const kept = (await a.transaction.list({ ...base, search: "Corner" })).items[0]!;
    expect(kept.categoryId).toBe(groceries.id);
  });
});

describe("CSV import", () => {
  const row = (merchant: string, amountCents = -450, date = "2026-03-09") => ({ date, amountCents, merchant, notes: null });

  it("imports rows, then skips them as duplicates on a second import", async () => {
    const { a, aliceAccount } = await setup();
    const rows = [row("Coffee"), row("Rent", -100_000, "2026-03-01")];
    expect(await a.transaction.previewImport({ accountId: aliceAccount.id, rows })).toEqual({ duplicates: [false, false] });
    expect(await a.transaction.import({ accountId: aliceAccount.id, rows })).toEqual({ imported: 2, skipped: 0 });

    expect(await a.transaction.previewImport({ accountId: aliceAccount.id, rows: [row("COFFEE "), row("Tea")] })).toEqual({
      duplicates: [true, false],
    });
    expect(await a.transaction.import({ accountId: aliceAccount.id, rows })).toEqual({ imported: 0, skipped: 2 });
    expect((await a.transaction.list({ limit: 50, cursor: 0 })).items).toHaveLength(2);
  });

  it("keeps genuine repeats within one file but dedupes against existing rows one-to-one", async () => {
    const { a, aliceAccount } = await setup();
    await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, date: "2026-03-09", amountCents: -450, merchant: "Coffee" });
    const result = await a.transaction.import({ accountId: aliceAccount.id, rows: [row("Coffee"), row("Coffee")] });
    expect(result).toEqual({ imported: 1, skipped: 1 });
  });

  it("can import duplicates when asked", async () => {
    const { a, aliceAccount } = await setup();
    await a.transaction.import({ accountId: aliceAccount.id, rows: [row("Coffee")] });
    const again = await a.transaction.import({ accountId: aliceAccount.id, rows: [row("Coffee")], skipDuplicates: false });
    expect(again).toEqual({ imported: 1, skipped: 0 });
  });

  it("validates rows", async () => {
    const { a, aliceAccount } = await setup();
    await expect(a.transaction.import({ accountId: aliceAccount.id, rows: [] })).rejects.toThrow();
    await expect(a.transaction.import({ accountId: aliceAccount.id, rows: [row("Zero", 0)] })).rejects.toThrow();
    await expect(a.transaction.import({ accountId: aliceAccount.id, rows: [row("Bad date", -1, "2026-13-01")] })).rejects.toThrow();
  });

  it("won't import into, or reveal duplicates from, another user's account", async () => {
    const { a, b, aliceAccount, bobAccount } = await setup();
    await a.transaction.import({ accountId: aliceAccount.id, rows: [row("Coffee")] });
    await expect(b.transaction.import({ accountId: aliceAccount.id, rows: [row("Sneaky")] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.transaction.previewImport({ accountId: aliceAccount.id, rows: [row("Coffee")] })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    // Bob importing the same row into his own account is not a duplicate of Alice's.
    expect(await b.transaction.import({ accountId: bobAccount.id, rows: [row("Coffee")] })).toEqual({ imported: 1, skipped: 0 });
    expect((await a.transaction.list({ limit: 50, cursor: 0 })).items).toHaveLength(1);
  });
});

describe("rules", () => {
  const uber = { merchantMatch: "contains", merchantValue: "uber", direction: null, minAmountCents: null, maxAmountCents: null } as const;

  it("auto-categorizes new and imported transactions, but never overrides a chosen category", async () => {
    const { a, aliceAccount, findCategory } = await setup();
    const transport = await findCategory(a, "Public transit");
    const dining = await findCategory(a, "Restaurants");
    await a.rule.create({ ...uber, categoryId: transport.id });

    const matched = await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -1500, merchant: "UBER *TRIP" });
    expect(matched.categoryId).toBe(transport.id);
    const chosen = await a.transaction.create({ ...baseTransaction, categoryId: dining.id, accountId: aliceAccount.id, amountCents: -1500, merchant: "Uber Eats" });
    expect(chosen.categoryId).toBe(dining.id);
    const other = await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -500, merchant: "Coffee" });
    expect(other.categoryId).toBeNull();

    await a.transaction.import({
      accountId: aliceAccount.id,
      rows: [{ date: "2026-03-11", amountCents: -2000, merchant: "Uber trip", notes: null }],
    });
    const imported = (await a.transaction.list({ limit: 50, cursor: 0, search: "Uber trip" })).items[0]!;
    expect(imported.categoryId).toBe(transport.id);
  });

  it("applies the first rule in priority order, and reordering changes the result", async () => {
    const { a, aliceAccount, findCategory } = await setup();
    const transport = await findCategory(a, "Public transit");
    const dining = await findCategory(a, "Restaurants");
    const broad = await a.rule.create({ ...uber, categoryId: transport.id });
    const specific = await a.rule.create({ ...uber, merchantValue: "uber eats", categoryId: dining.id });

    const first = await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -900, merchant: "Uber Eats" });
    expect(first.categoryId).toBe(transport.id);

    await a.rule.reorder({ ids: [specific.id, broad.id] });
    expect((await a.rule.list()).map((rule) => rule.id)).toEqual([specific.id, broad.id]);
    const second = await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -900, merchant: "Uber Eats" });
    expect(second.categoryId).toBe(dining.id);

    await expect(a.rule.reorder({ ids: [specific.id] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(a.rule.reorder({ ids: [specific.id, specific.id] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("applies to existing uncategorized transactions only", async () => {
    const { a, aliceAccount, findCategory } = await setup();
    const transport = await findCategory(a, "Public transit");
    const dining = await findCategory(a, "Restaurants");
    const make = (merchant: string, categoryId: string | null) =>
      a.transaction.create({ ...baseTransaction, categoryId, accountId: aliceAccount.id, amountCents: -100, merchant });
    await make("Uber one", null);
    await make("Uber two", null);
    await make("Uber three", dining.id);
    await make("Bakery", null);

    await a.rule.create({ ...uber, categoryId: transport.id });
    expect(await a.rule.applyToUncategorized()).toEqual({ count: 2 });
    expect(await a.rule.applyToUncategorized()).toEqual({ count: 0 });

    const items = (await a.transaction.list({ limit: 50, cursor: 0 })).items;
    const byMerchant = Object.fromEntries(items.map((item) => [item.merchant, item.categoryId]));
    expect(byMerchant).toEqual({ "Uber one": transport.id, "Uber two": transport.id, "Uber three": dining.id, Bakery: null });
  });

  it("filters rules by direction and amount", async () => {
    const { a, aliceAccount, findCategory } = await setup();
    const paycheck = await findCategory(a, "Paycheck");
    await a.rule.create({ ...uber, merchantValue: "acme", direction: "income", minAmountCents: 100_000, categoryId: paycheck.id });
    const pay = await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: 250_000, merchant: "ACME Corp payroll" });
    const small = await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: 5_000, merchant: "ACME Corp bonus" });
    const spend = await a.transaction.create({ ...baseTransaction, accountId: aliceAccount.id, amountCents: -250_000, merchant: "ACME Corp store" });
    expect([pay.categoryId, small.categoryId, spend.categoryId]).toEqual([paycheck.id, null, null]);
  });

  it("updates, deletes, and drops rules with their category", async () => {
    const { a, findCategory } = await setup();
    const transport = await findCategory(a, "Public transit");
    const dining = await findCategory(a, "Restaurants");
    const rule = await a.rule.create({ ...uber, categoryId: transport.id });
    await a.rule.update({ id: rule.id, ...uber, merchantValue: "lyft", categoryId: dining.id });
    expect((await a.rule.list())[0]).toMatchObject({ merchantValue: "lyft", categoryName: "Restaurants" });

    await a.category.delete({ id: dining.id });
    expect(await a.rule.list()).toHaveLength(0);

    const other = await a.rule.create({ ...uber, categoryId: transport.id });
    await a.rule.delete({ id: other.id });
    expect(await a.rule.list()).toHaveLength(0);
  });

  it("validates input", async () => {
    const { a, findCategory } = await setup();
    const transport = await findCategory(a, "Public transit");
    await expect(a.rule.create({ ...uber, merchantValue: "  ", categoryId: transport.id })).rejects.toThrow();
    await expect(a.rule.create({ ...uber, minAmountCents: 500, maxAmountCents: 100, categoryId: transport.id })).rejects.toThrow();
  });

  it("keeps rules private between users", async () => {
    const { a, b, aliceAccount, bobAccount, findCategory } = await setup();
    const aliceTransport = await findCategory(a, "Public transit");
    const bobTransport = await findCategory(b, "Public transit");
    const rule = await a.rule.create({ ...uber, categoryId: aliceTransport.id });

    expect(await b.rule.list()).toHaveLength(0);
    await expect(b.rule.create({ ...uber, categoryId: aliceTransport.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.rule.update({ id: rule.id, ...uber, categoryId: bobTransport.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.rule.delete({ id: rule.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.rule.reorder({ ids: [rule.id] })).rejects.toMatchObject({ code: "BAD_REQUEST" });

    // Alice's rule doesn't categorize Bob's transactions, and Bob's bulk apply can't touch Alice's.
    const bobTx = await b.transaction.create({ ...baseTransaction, accountId: bobAccount.id, amountCents: -100, merchant: "Uber ride" });
    expect(bobTx.categoryId).toBeNull();
    const aliceTx = await a.transaction.create({ ...baseTransaction, categoryId: null, accountId: aliceAccount.id, amountCents: -100, merchant: "Lyft" });
    await a.rule.update({ id: rule.id, ...uber, merchantValue: "lyft", categoryId: aliceTransport.id });
    expect(await b.rule.applyToUncategorized()).toEqual({ count: 0 });
    expect((await a.transaction.list({ limit: 50, cursor: 0, search: "Lyft" })).items[0]!.categoryId).toBeNull();
    expect(aliceTx.id).toBeTruthy();
  });
});

describe("transfers", () => {
  async function seed() {
    const ctx = await setup();
    const savings = await ctx.a.account.create({ name: "Savings", type: "savings", institution: null, openingBalanceCents: 0 });
    const card = await ctx.a.account.create({ name: "Card", type: "credit_card", institution: null, openingBalanceCents: -50_000 });
    return { ...ctx, savings, card };
  }
  const balances = async (a: Awaited<ReturnType<typeof setup>>["a"]) =>
    Object.fromEntries((await a.account.list()).items.map((account) => [account.name, account.balanceCents]));

  it("moves money between two accounts as a pair of linked transactions", async () => {
    const { a, aliceAccount, savings } = await seed();
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-03-10", amountCents: 25_000, notes: "Rainy day" });

    expect(await balances(a)).toMatchObject({ "Alice checking": 75_000, Savings: 25_000 });
    const { items } = await a.transaction.list({ limit: 10, cursor: 0 });
    expect(items).toHaveLength(2);
    expect(new Set(items.map((item) => item.transferId)).size).toBe(1);
    expect(items.map((item) => [item.accountName, item.amountCents, item.merchant, item.categoryName]).sort()).toEqual([
      ["Alice checking", -25_000, "Transfer to Savings", "Transfer"],
      ["Savings", 25_000, "Transfer from Alice checking", "Transfer"],
    ]);
  });

  it("paying a credit card reduces what is owed", async () => {
    const { a, aliceAccount, card } = await seed();
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: card.id, date: "2026-03-10", amountCents: 20_000, notes: null });
    expect(await balances(a)).toMatchObject({ "Alice checking": 80_000, Card: -30_000 });
  });

  it("is excluded from the dashboard's income and spending", async () => {
    const { a, aliceAccount, savings } = await seed();
    const today = toUtcDateString(new Date());
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: today, amountCents: 25_000, notes: null });
    const summary = await a.dashboard.summary();
    expect(summary).toMatchObject({ incomeCents: 0, spentCents: 0, netWorthCents: 100_000 - 50_000 });
  });

  it("is excluded from totals even if its category was deleted", async () => {
    const { a, aliceAccount, savings, findCategory } = await seed();
    const today = toUtcDateString(new Date());
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: today, amountCents: 25_000, notes: null });
    await a.category.delete({ id: (await findCategory(a, "Transfer")).id });
    expect(await a.dashboard.summary()).toMatchObject({ incomeCents: 0, spentCents: 0 });
  });

  it("updates both legs together, keeping each leg's sign", async () => {
    const { a, aliceAccount, savings } = await seed();
    const { transferId } = await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-03-10", amountCents: 25_000, notes: null });
    await a.transfer.update({ transferId, date: "2026-03-12", amountCents: 10_000, notes: "Smaller" });
    expect(await balances(a)).toMatchObject({ "Alice checking": 90_000, Savings: 10_000 });
    const { items } = await a.transaction.list({ limit: 10, cursor: 0 });
    expect(items.every((item) => item.date === "2026-03-12" && item.notes === "Smaller")).toBe(true);
  });

  it("deletes both legs together", async () => {
    const { a, aliceAccount, savings } = await seed();
    const { transferId } = await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-03-10", amountCents: 25_000, notes: null });
    await a.transfer.delete({ transferId });
    expect((await a.transaction.list({ limit: 10, cursor: 0 })).items).toHaveLength(0);
    expect(await balances(a)).toMatchObject({ "Alice checking": 100_000, Savings: 0 });
    await expect(a.transfer.delete({ transferId })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("can't be edited, deleted or recategorized as ordinary transactions", async () => {
    const { a, aliceAccount, savings } = await seed();
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-03-10", amountCents: 25_000, notes: null });
    const [leg] = (await a.transaction.list({ limit: 10, cursor: 0 })).items;
    await expect(
      a.transaction.update({ ...baseTransaction, id: leg!.id, accountId: aliceAccount.id, amountCents: -1, merchant: "Hacked" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(a.transaction.delete({ id: leg!.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await a.transaction.bulkDelete({ ids: [leg!.id] })).toEqual({ count: 0, skipped: 1 });
    expect(await a.transaction.bulkSetCategory({ ids: [leg!.id], categoryId: null })).toEqual({ count: 0 });
    expect((await a.transaction.list({ limit: 10, cursor: 0 })).items).toHaveLength(2);
  });

  it("validates input", async () => {
    const { a, aliceAccount, savings } = await seed();
    const ok = { fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-03-10", amountCents: 100, notes: null };
    await expect(a.transfer.create({ ...ok, toAccountId: aliceAccount.id })).rejects.toThrow();
    await expect(a.transfer.create({ ...ok, amountCents: 0 })).rejects.toThrow();
    await expect(a.transfer.create({ ...ok, amountCents: -100 })).rejects.toThrow();
    await expect(a.transfer.create({ ...ok, date: "2026-02-31" })).rejects.toThrow();
  });

  it("keeps transfers private between users", async () => {
    const { a, b, aliceAccount, savings, bobAccount } = await seed();
    const { transferId } = await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-03-10", amountCents: 25_000, notes: null });

    await expect(b.transfer.create({ fromAccountId: bobAccount.id, toAccountId: savings.id, date: "2026-03-10", amountCents: 1, notes: null })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(b.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: bobAccount.id, date: "2026-03-10", amountCents: 1, notes: null })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(b.transfer.update({ transferId, date: "2026-03-11", amountCents: 1, notes: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.transfer.delete({ transferId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await a.transaction.list({ limit: 10, cursor: 0 })).items).toHaveLength(2);
    expect((await b.transaction.list({ limit: 10, cursor: 0 })).items).toHaveLength(0);
  });
});

describe("split transactions", () => {
  async function seed() {
    const ctx = await setup();
    const groceries = await ctx.findCategory(ctx.a, "Groceries");
    const pharmacy = await ctx.findCategory(ctx.a, "Pharmacy");
    const tx = await ctx.a.transaction.create({
      ...baseTransaction,
      accountId: ctx.aliceAccount.id,
      categoryId: groceries.id,
      amountCents: -10_000,
      merchant: "Target",
    });
    return { ...ctx, groceries, pharmacy, tx };
  }
  const part = (categoryId: string | null, amountCents: number) => ({ categoryId, amountCents, notes: null });
  const listAll = async (a: Awaited<ReturnType<typeof setup>>["a"], extra = {}) =>
    (await a.transaction.list({ limit: 50, cursor: 0, ...extra })).items;

  it("splits a transaction across categories without changing the balance", async () => {
    const { a, tx, groceries, pharmacy } = await seed();
    const before = (await a.account.list()).items[0]!.balanceCents;
    expect(await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -7_000), part(pharmacy.id, -3_000)] })).toEqual({ count: 2 });

    expect((await a.account.list()).items[0]!.balanceCents).toBe(before);
    const [row] = await listAll(a);
    expect(row).toMatchObject({ amountCents: -10_000, splitCount: 2, categoryId: null });
    const parts = await a.transaction.getSplits({ id: tx.id });
    expect(parts.map((p) => [p.categoryId, p.amountCents])).toEqual([[groceries.id, -7_000], [pharmacy.id, -3_000]]);
  });

  it("replaces and removes splits", async () => {
    const { a, tx, groceries, pharmacy } = await seed();
    await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -7_000), part(pharmacy.id, -3_000)] });
    await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -1_000), part(null, -9_000)] });
    expect((await a.transaction.getSplits({ id: tx.id })).map((p) => p.amountCents)).toEqual([-1_000, -9_000]);
    await a.transaction.setSplits({ transactionId: tx.id, parts: [] });
    expect(await a.transaction.getSplits({ id: tx.id })).toEqual([]);
    expect((await listAll(a))[0]!.splitCount).toBe(0);
  });

  it("rejects parts that don't add up, point the wrong way, or are too few", async () => {
    const { a, tx, groceries, pharmacy } = await seed();
    const bad = (parts: ReturnType<typeof part>[]) => a.transaction.setSplits({ transactionId: tx.id, parts });
    await expect(bad([part(groceries.id, -7_000), part(pharmacy.id, -2_999)])).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(bad([part(groceries.id, -15_000), part(pharmacy.id, 5_000)])).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(bad([part(groceries.id, -10_000)])).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(bad([part(groceries.id, -10_000), part(pharmacy.id, 0)])).rejects.toThrow();
    expect(await a.transaction.getSplits({ id: tx.id })).toEqual([]);
  });

  it("can't split transfers", async () => {
    const { a, aliceAccount, groceries } = await seed();
    const savings = await a.account.create({ name: "Savings", type: "savings", institution: null, openingBalanceCents: 0 });
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-03-10", amountCents: 1_000, notes: null });
    const leg = (await listAll(a)).find((row) => row.transferId)!;
    await expect(
      a.transaction.setSplits({ transactionId: leg.id, parts: [part(groceries.id, -500), part(null, -500)] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("clears the split when the amount changes, and keeps it when it doesn't", async () => {
    const { a, tx, aliceAccount, groceries, pharmacy } = await seed();
    await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -7_000), part(pharmacy.id, -3_000)] });
    const same = { ...baseTransaction, id: tx.id, accountId: aliceAccount.id, amountCents: -10_000, merchant: "Target (edited)" };
    await a.transaction.update(same);
    expect(await a.transaction.getSplits({ id: tx.id })).toHaveLength(2);
    await a.transaction.update({ ...same, amountCents: -12_000 });
    expect(await a.transaction.getSplits({ id: tx.id })).toEqual([]);
  });

  it("keeps a split transaction uncategorized when it's edited", async () => {
    const { a, tx, aliceAccount, groceries, pharmacy } = await seed();
    await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -7_000), part(pharmacy.id, -3_000)] });
    const edited = await a.transaction.update({ ...baseTransaction, id: tx.id, accountId: aliceAccount.id, categoryId: groceries.id, amountCents: -10_000, merchant: "Target" });
    expect(edited.categoryId).toBeNull();
    await a.transaction.update({ ...baseTransaction, id: tx.id, accountId: aliceAccount.id, categoryId: groceries.id, amountCents: -12_000, merchant: "Target" });
    expect((await listAll(a))[0]).toMatchObject({ categoryId: groceries.id, splitCount: 0 });
  });

  it("matches category filters on any part, and uncategorized filters on uncategorized parts", async () => {
    const { a, tx, groceries, pharmacy } = await seed();
    const other = await a.transaction.create({ ...baseTransaction, accountId: (await a.account.list()).items[0]!.id, amountCents: -100, merchant: "Plain" });
    await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -7_000), part(null, -3_000)] });

    expect((await listAll(a, { categoryId: groceries.id })).map((r) => r.merchant)).toEqual(["Target"]);
    expect(await listAll(a, { categoryId: pharmacy.id })).toHaveLength(0);
    expect((await listAll(a, { categoryId: "none" })).map((r) => r.merchant).sort()).toEqual(["Plain", "Target"]);
    expect(other.categoryId).toBeNull();

    await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -7_000), part(pharmacy.id, -3_000)] });
    expect((await listAll(a, { categoryId: "none" })).map((r) => r.merchant)).toEqual(["Plain"]);
  });

  it("is left alone by bulk category changes and rules", async () => {
    const { a, tx, groceries, pharmacy } = await seed();
    await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -7_000), part(pharmacy.id, -3_000)] });
    expect(await a.transaction.bulkSetCategory({ ids: [tx.id], categoryId: groceries.id })).toEqual({ count: 0 });
    await a.rule.create({ merchantMatch: "contains", merchantValue: "target", direction: null, minAmountCents: null, maxAmountCents: null, categoryId: pharmacy.id });
    expect(await a.rule.applyToUncategorized()).toEqual({ count: 0 });
    expect(await a.transaction.getSplits({ id: tx.id })).toHaveLength(2);
  });

  it("leaves a part uncategorized when its category is deleted, and removes parts with the transaction", async () => {
    const { a, tx, groceries, pharmacy } = await seed();
    await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -7_000), part(pharmacy.id, -3_000)] });
    await a.category.delete({ id: pharmacy.id });
    expect((await a.transaction.getSplits({ id: tx.id })).map((p) => p.categoryId)).toEqual([groceries.id, null]);
    await a.transaction.delete({ id: tx.id });
    await expect(a.transaction.getSplits({ id: tx.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("totals spending per category, using each part of a split", async () => {
    const { a, alice, tx, aliceAccount, groceries, pharmacy, findCategory } = await seed();
    const paycheck = await findCategory(a, "Paycheck");
    const transferCat = await findCategory(a, "Transfer");
    await a.transaction.setSplits({ transactionId: tx.id, parts: [part(groceries.id, -7_000), part(pharmacy.id, -3_000)] });
    const add = (amountCents: number, merchant: string, categoryId: string | null, date = "2026-03-10") =>
      a.transaction.create({ accountId: aliceAccount.id, categoryId, date, amountCents, merchant, notes: null });
    await add(-2_000, "Market", groceries.id);
    await add(300_000, "Payroll", paycheck.id);
    await add(-500, "Mystery", null);
    await add(-50_000, "Outside range", groceries.id, "2026-04-20");
    await add(-9_999, "Categorized as transfer", transferCat.id);

    const totals = await categoryTotals(db, { userId: alice.id, householdId: alice.householdId }, { from: "2026-03-01", to: "2026-03-31" });
    const byCategory = Object.fromEntries(totals.map((row) => [row.categoryId ?? "uncategorized", row.totalCents]));
    expect(byCategory).toEqual({
      [groceries.id]: -7_000 - 2_000,
      [pharmacy.id]: -3_000,
      [paycheck.id]: 300_000,
      uncategorized: -500,
    });
  });

  it("keeps splits private between users", async () => {
    const { a, b, tx, groceries } = await seed();
    const bobCategory = (await b.category.list()).flatMap((group) => group.categories)[0]!;
    await expect(b.transaction.getSplits({ id: tx.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      b.transaction.setSplits({ transactionId: tx.id, parts: [part(bobCategory.id, -5_000), part(null, -5_000)] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    // Alice can't split using Bob's category either.
    await expect(
      a.transaction.setSplits({ transactionId: tx.id, parts: [part(bobCategory.id, -5_000), part(groceries.id, -5_000)] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await a.transaction.getSplits({ id: tx.id })).toEqual([]);
  });
});

describe("budgets", () => {
  async function seed() {
    const ctx = await setup();
    const groceries = await ctx.findCategory(ctx.a, "Groceries");
    const restaurants = await ctx.findCategory(ctx.a, "Restaurants");
    const paycheck = await ctx.findCategory(ctx.a, "Paycheck");
    const add = (amountCents: number, date: string, categoryId: string | null, merchant = "Shop") =>
      ctx.a.transaction.create({ accountId: ctx.aliceAccount.id, categoryId, date, amountCents, merchant, notes: null });
    return { ...ctx, groceries, restaurants, paycheck, add };
  }
  const find = (month: Awaited<ReturnType<Awaited<ReturnType<typeof setup>>["a"]["budget"]["month"]>>, categoryId: string) =>
    month.groups.flatMap((group) => group.categories).find((category) => category.categoryId === categoryId)!;

  it("shows spending against a budget", async () => {
    const { a, groceries, add } = await seed();
    await add(-30_000, "2026-03-05", groceries.id);
    await add(-5_000, "2026-03-20", groceries.id);
    await add(-99_000, "2026-04-02", groceries.id);
    await a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 50_000, rollover: false });

    const march = await a.budget.month({ month: "2026-03" });
    expect(find(march, groceries.id).progress).toMatchObject({ budgetCents: 50_000, spentCents: 35_000, remainingCents: 15_000 });
    expect(march).toMatchObject({ budgetedCents: 50_000, spentCents: 35_000, remainingCents: 15_000 });
  });

  it("carries the budget forward to later months until changed", async () => {
    const { a, groceries } = await seed();
    await a.budget.set({ categoryId: groceries.id, month: "2026-01", amountCents: 40_000, rollover: false });
    await a.budget.set({ categoryId: groceries.id, month: "2026-04", amountCents: 45_000, rollover: false });

    expect(find(await a.budget.month({ month: "2026-03" }), groceries.id)).toMatchObject({ setThisMonth: false });
    expect(find(await a.budget.month({ month: "2026-04" }), groceries.id)).toMatchObject({ setThisMonth: true });
    expect(find(await a.budget.month({ month: "2026-03" }), groceries.id).progress?.budgetCents).toBe(40_000);
    expect(find(await a.budget.month({ month: "2026-06" }), groceries.id).progress?.budgetCents).toBe(45_000);
    expect(find(await a.budget.month({ month: "2025-12" }), groceries.id).progress).toBeNull();

    await a.budget.clear({ categoryId: groceries.id, month: "2026-04" });
    expect(find(await a.budget.month({ month: "2026-06" }), groceries.id).progress?.budgetCents).toBe(40_000);
    await expect(a.budget.clear({ categoryId: groceries.id, month: "2026-04" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rolls unspent and overspent money into the next month", async () => {
    const { a, groceries, restaurants, add } = await seed();
    await add(-30_000, "2026-01-10", groceries.id);
    await add(-15_000, "2026-01-12", restaurants.id);
    await a.budget.set({ categoryId: groceries.id, month: "2026-01", amountCents: 50_000, rollover: true });
    await a.budget.set({ categoryId: restaurants.id, month: "2026-01", amountCents: 10_000, rollover: true });

    const feb = await a.budget.month({ month: "2026-02" });
    expect(find(feb, groceries.id).progress).toMatchObject({ carryCents: 20_000, availableCents: 70_000 });
    expect(find(feb, restaurants.id).progress).toMatchObject({ carryCents: -5_000, availableCents: 5_000 });
  });

  it("counts each part of a split under its own category, and ignores transfers", async () => {
    const { a, aliceAccount, groceries, restaurants, add } = await seed();
    const meal = await add(-10_000, "2026-03-05", null, "Target");
    await a.transaction.setSplits({
      transactionId: meal.id,
      parts: [{ categoryId: groceries.id, amountCents: -7_000, notes: null }, { categoryId: restaurants.id, amountCents: -3_000, notes: null }],
    });
    const savings = await a.account.create({ name: "Savings", type: "savings", institution: null, openingBalanceCents: 0 });
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-03-06", amountCents: 50_000, notes: null });
    await a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 20_000, rollover: false });
    await a.budget.set({ categoryId: restaurants.id, month: "2026-03", amountCents: 20_000, rollover: false });

    const march = await a.budget.month({ month: "2026-03" });
    expect(find(march, groceries.id).spentCents).toBe(7_000);
    expect(find(march, restaurants.id).spentCents).toBe(3_000);
    expect(march.spentCents).toBe(10_000);
    expect(march.unbudgetedSpentCents).toBe(0);
  });

  it("reports unbudgeted spending, uncategorized spending and income separately", async () => {
    const { a, groceries, restaurants, paycheck, add } = await seed();
    await add(-4_000, "2026-03-05", groceries.id);
    await add(-1_500, "2026-03-06", restaurants.id);
    await add(-700, "2026-03-07", null);
    await add(250_000, "2026-03-01", paycheck.id);
    await a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 10_000, rollover: false });

    const march = await a.budget.month({ month: "2026-03" });
    expect(march).toMatchObject({ spentCents: 4_000, unbudgetedSpentCents: 2_200, incomeCents: 250_000 });
    expect(find(march, restaurants.id).progress).toBeNull();
  });

  it("refunds reduce spending", async () => {
    const { a, groceries, add } = await seed();
    await add(-10_000, "2026-03-05", groceries.id);
    await add(2_500, "2026-03-08", groceries.id, "Refund");
    await a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 20_000, rollover: false });
    expect(find(await a.budget.month({ month: "2026-03" }), groceries.id).progress?.spentCents).toBe(7_500);
  });

  it("budgets income and expense categories (never transfers) and validates input", async () => {
    const { a, groceries, paycheck, findCategory } = await seed();
    await a.budget.set({ categoryId: paycheck.id, month: "2026-03", amountCents: 100, rollover: true });
    const income = (await a.budget.plan({ month: "2026-03" })).groups.flatMap((g) => g.categories).find((c) => c.categoryId === paycheck.id);
    expect(income).toMatchObject({ plannedCents: 100, rollover: false });
    const transfer = await findCategory(a, "Transfer");
    await expect(a.budget.set({ categoryId: transfer.id, month: "2026-03", amountCents: 100, rollover: false })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(a.budget.set({ categoryId: groceries.id, month: "2026-13", amountCents: 100, rollover: false })).rejects.toThrow();
    await expect(a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: -1, rollover: false })).rejects.toThrow();
    await expect(a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 1.5, rollover: false })).rejects.toThrow();
  });

  it("updates an existing month's budget instead of duplicating it", async () => {
    const { a, groceries } = await seed();
    await a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 100, rollover: false });
    await a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 250, rollover: true });
    expect(find(await a.budget.month({ month: "2026-03" }), groceries.id).progress).toMatchObject({ budgetCents: 250, rollover: true });
  });

  it("drops a category's budgets when the category is deleted", async () => {
    const { a, groceries } = await seed();
    await a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 100, rollover: false });
    await a.category.delete({ id: groceries.id });
    const march = await a.budget.month({ month: "2026-03" });
    expect(march.groups.flatMap((g) => g.categories).some((c) => c.categoryId === groceries.id)).toBe(false);
    expect(march.budgetedCents).toBe(0);
  });

  it("keeps budgets private between users", async () => {
    const { a, b, groceries, add } = await seed();
    await add(-4_000, "2026-03-05", groceries.id);
    await a.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 10_000, rollover: false });
    const bobCategory = (await b.category.list()).flatMap((group) => group.categories).find((c) => c.name === "Groceries")!;

    await expect(b.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 1, rollover: false })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.budget.clear({ categoryId: groceries.id, month: "2026-03" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const bobMarch = await b.budget.month({ month: "2026-03" });
    expect(bobMarch).toMatchObject({ budgetedCents: 0, spentCents: 0, unbudgetedSpentCents: 0, incomeCents: 0 });
    expect(find(bobMarch, bobCategory.id)).toMatchObject({ spentCents: 0, progress: null });
    expect(find(await a.budget.month({ month: "2026-03" }), groceries.id).progress?.budgetCents).toBe(10_000);
  });
});

describe("reports", () => {
  const range = { from: "2026-01", to: "2026-03" };

  async function seed() {
    const ctx = await setup();
    const { a, aliceAccount, findCategory } = ctx;
    const groceries = await findCategory(a, "Groceries");
    const restaurants = await findCategory(a, "Restaurants");
    const paycheck = await findCategory(a, "Paycheck");
    const card = await a.account.create({ name: "Card", type: "credit_card", institution: null, openingBalanceCents: -20_000 });
    const savings = await a.account.create({ name: "Savings", type: "savings", institution: null, openingBalanceCents: 0 });
    const add = (amountCents: number, date: string, categoryId: string | null, merchant = "Shop", accountId = aliceAccount.id) =>
      a.transaction.create({ accountId, categoryId, date, amountCents, merchant, notes: null });
    return { ...ctx, groceries, restaurants, paycheck, card, savings, add };
  }

  it("builds net worth month by month, including activity before the range", async () => {
    const { a, card, paycheck, groceries, add } = await seed();
    await add(10_000, "2025-12-15", paycheck.id); // before the range: part of the starting balance
    await add(300_000, "2026-01-05", paycheck.id);
    await add(-40_000, "2026-02-10", groceries.id);
    await add(15_000, "2026-02-12", null, "Card payment", card.id);
    await add(-5_000, "2026-04-01", groceries.id); // after the range: ignored

    const { points } = await a.report.netWorth(range);
    expect(points).toEqual([
      // Alice starts at 100,000 + 10,000; the card at -20,000.
      { month: "2026-01", assetsCents: 410_000, liabilitiesCents: -20_000, netWorthCents: 390_000 },
      { month: "2026-02", assetsCents: 370_000, liabilitiesCents: -5_000, netWorthCents: 365_000 },
      { month: "2026-03", assetsCents: 370_000, liabilitiesCents: -5_000, netWorthCents: 365_000 },
    ]);
  });

  it("matches the Accounts page for the current balances", async () => {
    const { a, paycheck, groceries, add } = await seed();
    const today = toUtcDateString(new Date());
    await add(250_000, today, paycheck.id);
    await add(-1_234, today, groceries.id);
    const month = today.slice(0, 7);
    const { points } = await a.report.netWorth({ from: month, to: month });
    const { summary } = await a.account.list();
    expect(points[0]).toMatchObject({
      assetsCents: summary.assetsCents,
      liabilitiesCents: summary.liabilitiesCents,
      netWorthCents: summary.netWorthCents,
    });
  });

  it("transfers move money between accounts without changing net worth", async () => {
    const { a, aliceAccount, savings } = await seed();
    const before = (await a.report.netWorth(range)).points.map((p) => p.netWorthCents);
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-02-03", amountCents: 30_000, notes: null });
    const after = await a.report.netWorth(range);
    expect(after.points.map((p) => p.netWorthCents)).toEqual(before);
    expect(after.points[1]).toMatchObject({ assetsCents: 100_000 });
  });

  it("totals income and spending per month, leaving out transfers", async () => {
    const { a, aliceAccount, savings, paycheck, groceries, add } = await seed();
    await add(300_000, "2026-01-05", paycheck.id);
    await add(-12_000, "2026-01-20", groceries.id);
    await add(-8_000, "2026-03-02", null);
    await add(2_000, "2026-03-09", groceries.id, "Refund");
    await add(-9_999, "2025-12-31", groceries.id);
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-01-15", amountCents: 50_000, notes: null });

    const flow = await a.report.cashFlow(range);
    expect(flow.points).toEqual([
      { month: "2026-01", incomeCents: 300_000, spentCents: 12_000, netCents: 288_000 },
      { month: "2026-02", incomeCents: 0, spentCents: 0, netCents: 0 },
      { month: "2026-03", incomeCents: 2_000, spentCents: 8_000, netCents: -6_000 },
    ]);
    expect(flow).toMatchObject({ incomeCents: 302_000, spentCents: 20_000, netCents: 282_000 });
  });

  it("doesn't double count a split transaction in cash flow", async () => {
    const { a, groceries, restaurants, add } = await seed();
    const tx = await add(-10_000, "2026-02-05", null, "Target");
    await a.transaction.setSplits({
      transactionId: tx.id,
      parts: [
        { categoryId: groceries.id, amountCents: -7_000, notes: null },
        { categoryId: restaurants.id, amountCents: -3_000, notes: null },
      ],
    });
    expect((await a.report.cashFlow(range)).spentCents).toBe(10_000);
  });

  it("ranks spending by category using split parts, net of refunds, without income or transfers", async () => {
    const { a, aliceAccount, savings, groceries, restaurants, paycheck, add } = await seed();
    const meal = await add(-10_000, "2026-02-05", null, "Target");
    await a.transaction.setSplits({
      transactionId: meal.id,
      parts: [
        { categoryId: groceries.id, amountCents: -7_000, notes: null },
        { categoryId: restaurants.id, amountCents: -3_000, notes: null },
      ],
    });
    await add(-5_000, "2026-01-10", groceries.id);
    await add(1_000, "2026-01-12", groceries.id, "Refund");
    await add(-2_500, "2026-03-01", null, "Mystery");
    await add(300_000, "2026-01-05", paycheck.id);
    await add(-99_000, "2026-05-01", groceries.id);
    await a.transfer.create({ fromAccountId: aliceAccount.id, toAccountId: savings.id, date: "2026-02-03", amountCents: 40_000, notes: null });

    const spending = await a.report.spendingByCategory(range);
    expect(spending.items).toEqual([
      { categoryId: groceries.id, name: "Groceries", groupName: "Food & dining", spentCents: 7_000 + 5_000 - 1_000 },
      { categoryId: restaurants.id, name: "Restaurants", groupName: "Food & dining", spentCents: 3_000 },
      { categoryId: null, name: "Uncategorized", groupName: null, spentCents: 2_500 },
    ]);
    expect(spending.totalSpentCents).toBe(11_000 + 3_000 + 2_500);
  });

  it("is empty for a new user, and validates the range", async () => {
    const user = await createUser(db, "Empty");
    const empty = callerFor(db, user);
    expect((await empty.report.netWorth(range)).points.map((p) => p.netWorthCents)).toEqual([0, 0, 0]);
    expect((await empty.report.cashFlow(range)).points).toHaveLength(3);
    expect(await empty.report.spendingByCategory(range)).toMatchObject({ totalSpentCents: 0, items: [], hiddenAccountCount: 0 });
    await expect(empty.report.cashFlow({ from: "2026-04", to: "2026-01" })).rejects.toThrow();
    await expect(empty.report.cashFlow({ from: "2020-01", to: "2026-01" })).rejects.toThrow();
    await expect(empty.report.cashFlow({ from: "2026-1", to: "2026-01" })).rejects.toThrow();
  });

  it("only reports on the signed-in user's own data", async () => {
    const { a, b, groceries, paycheck, add } = await seed();
    await add(300_000, "2026-01-05", paycheck.id);
    await add(-12_000, "2026-01-20", groceries.id);

    const bobFlow = await b.report.cashFlow(range);
    expect(bobFlow).toMatchObject({ incomeCents: 0, spentCents: 0 });
    expect(await b.report.spendingByCategory(range)).toMatchObject({ totalSpentCents: 0, items: [], hiddenAccountCount: 0 });
    expect((await b.report.netWorth(range)).points.map((p) => p.netWorthCents)).toEqual([5_000, 5_000, 5_000]);
    expect((await a.report.cashFlow(range)).incomeCents).toBe(300_000);
  });
});

describe("dashboard", () => {
  it("totals this month's income and spending, excluding transfers and other months", async () => {
    const { a, aliceAccount, findCategory } = await setup();
    const today = toUtcDateString(new Date());
    const thisMonth = today.slice(0, 7);
    const lastMonth = toUtcDateString(new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 15))).slice(0, 7);

    const paycheck = await findCategory(a, "Paycheck");
    const groceries = await findCategory(a, "Groceries");
    const transfer = await findCategory(a, "Transfer");

    const add = (date: string, amountCents: number, merchant: string, categoryId: string | null) =>
      a.transaction.create({ accountId: aliceAccount.id, categoryId, date, amountCents, merchant, notes: null });

    await add(`${thisMonth}-01`, 300_000, "Payroll", paycheck.id);
    await add(`${thisMonth}-02`, -5_000, "Market", groceries.id);
    await add(`${thisMonth}-03`, -2_000, "Uncategorized spend", null);
    await add(`${thisMonth}-04`, -50_000, "Move to savings", transfer.id);
    await add(`${lastMonth}-15`, -99_999, "Last month", groceries.id);

    const summary = await a.dashboard.summary();
    expect(summary.incomeCents).toBe(300_000);
    expect(summary.spentCents).toBe(7_000);
    expect(summary.cashFlowCents).toBe(293_000);
    expect(summary.accountCount).toBe(1);
    expect(summary.recent).toHaveLength(5);
  });

  it("is empty for a brand-new user", async () => {
    const user = await createUser(db, "New");
    const summary = await callerFor(db, user).dashboard.summary();
    expect(summary).toMatchObject({ netWorthCents: 0, incomeCents: 0, spentCents: 0, accountCount: 0, recent: [] });
  });
});
