import type { Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

const base = { limit: 50, cursor: 0 };

async function person(name: string) {
  const user = await createUser(db, name);
  return { ...user, caller: callerFor(db, user) };
}

/** Alice with a checking and a savings account, categories, a split, a transfer and a note. */
async function seed() {
  const alice = await person("Alice");
  const a = alice.caller;
  const checking = await a.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 100_000 });
  const savings = await a.account.create({ name: "Savings", type: "savings", institution: null, openingBalanceCents: 0 });
  const categories = (await a.category.list()).flatMap((group) => group.categories);
  const groceries = categories.find((c) => c.name === "Groceries")!;
  const paycheck = categories.find((c) => c.name === "Paycheck")!;
  const add = (accountId: string, date: string, amountCents: number, merchant: string, categoryId: string | null = null, notes: string | null = null) =>
    a.transaction.create({ accountId, categoryId, date, amountCents, merchant, notes });

  const market = await add(checking.id, "2026-03-01", -5_000, "Corner Market", groceries.id);
  const market2 = await add(checking.id, "2026-03-01", -2_500, "Corner Market", groceries.id);
  const payroll = await add(checking.id, "2026-03-15", 200_000, "Payroll", paycheck.id);
  const gift = await add(savings.id, "2026-04-02", -1_000, "Gift Shop", null, "Bought a gift");
  const costco = await add(checking.id, "2026-04-02", -9_000, "Costco", null);
  await a.transaction.setSplits({
    transactionId: costco.id,
    parts: [
      { categoryId: groceries.id, amountCents: -6_000, notes: null },
      { categoryId: null, amountCents: -3_000, notes: null },
    ],
  });
  await a.transfer.create({ fromAccountId: checking.id, toAccountId: savings.id, date: "2026-04-02", amountCents: 20_000, notes: null });
  return { alice, a, checking, savings, groceries, paycheck, market, market2, payroll, gift, costco };
}

const names = async (promise: Promise<{ items: { merchant: string }[] }>) => (await promise).items.map((item) => item.merchant).sort();

describe("transaction.list: multi-select filters", () => {
  it("matches any of several accounts, categories or merchants", async () => {
    const { a, checking, savings, groceries, paycheck } = await seed();
    expect(await names(a.transaction.list({ ...base, accountIds: [savings.id] }))).toEqual(["Gift Shop", "Transfer from Checking"]);
    expect((await a.transaction.list({ ...base, accountIds: [checking.id, savings.id] })).items).toHaveLength(7);
    expect(await names(a.transaction.list({ ...base, categoryIds: [paycheck.id] }))).toEqual(["Payroll"]);
    // Costco is split and one part is groceries, so it matches too.
    expect(await names(a.transaction.list({ ...base, categoryIds: [groceries.id, paycheck.id] }))).toEqual(["Corner Market", "Corner Market", "Costco", "Payroll"]);
    expect(await names(a.transaction.list({ ...base, merchants: ["Payroll", "Gift Shop"] }))).toEqual(["Gift Shop", "Payroll"]);
  });

  it("treats the uncategorized id as 'no category', including split parts without one", async () => {
    const { a, groceries } = await seed();
    const uncategorized = await names(a.transaction.list({ ...base, categoryIds: ["none"], isTransfer: false }));
    expect(uncategorized).toEqual(["Costco", "Gift Shop"]);
    expect(await names(a.transaction.list({ ...base, categoryIds: ["none", groceries.id], flow: "income" }))).toEqual([]);
  });

  it("combines different filters with AND and keeps the single-value filters working", async () => {
    const { a, checking, groceries, savings } = await seed();
    expect(await names(a.transaction.list({ ...base, accountIds: [checking.id], merchants: ["Gift Shop", "Payroll"] }))).toEqual(["Payroll"]);
    expect(await names(a.transaction.list({ ...base, accountId: checking.id, categoryId: groceries.id }))).toEqual(["Corner Market", "Corner Market", "Costco"]);
    expect(await names(a.transaction.list({ ...base, accountId: savings.id, accountIds: [checking.id] }))).toEqual([]);
  });

  it("ignores empty lists", async () => {
    const { a } = await seed();
    expect((await a.transaction.list({ ...base, accountIds: [], categoryIds: [], merchants: [] })).items).toHaveLength(7);
  });

  it("filters by the flags, true to keep and false to exclude", async () => {
    const { a } = await seed();
    expect(await names(a.transaction.list({ ...base, hasNotes: true }))).toEqual(["Gift Shop"]);
    expect((await a.transaction.list({ ...base, hasNotes: false })).items).toHaveLength(6);
    expect(await names(a.transaction.list({ ...base, isSplit: true }))).toEqual(["Costco"]);
    expect((await a.transaction.list({ ...base, isTransfer: true })).items).toHaveLength(2);
    expect((await a.transaction.list({ ...base, isTransfer: false })).items).toHaveLength(5);
    expect((await a.transaction.list({ ...base, fromBank: true })).items).toHaveLength(0);
    expect((await a.transaction.list({ ...base, fromBank: false })).items).toHaveLength(7);
  });

  it("sorts by date, amount and merchant", async () => {
    const { a } = await seed();
    const order = async (sort: "date_desc" | "date_asc" | "amount_desc" | "amount_asc" | "merchant_asc") =>
      (await a.transaction.list({ ...base, flow: "expense", isTransfer: false, sort })).items.map((item) => `${item.merchant} ${item.amountCents}`);
    const dates = async (sort: "date_desc" | "date_asc") => (await a.transaction.list({ ...base, sort })).items.map((item) => item.date);
    expect(await dates("date_desc")).toEqual([...(await dates("date_desc"))].sort().reverse());
    expect(await dates("date_asc")).toEqual([...(await dates("date_desc"))].sort());
    // Amount sorts compare the size of the amount, so money in and out mix.
    expect(await order("amount_desc")).toEqual(["Costco -9000", "Corner Market -5000", "Corner Market -2500", "Gift Shop -1000"]);
    expect(await order("amount_asc")).toEqual(["Gift Shop -1000", "Corner Market -2500", "Corner Market -5000", "Costco -9000"]);
    expect((await a.transaction.list({ ...base, sort: "merchant_asc" })).items.map((item) => item.merchant)).toEqual([
      "Corner Market",
      "Corner Market",
      "Costco",
      "Gift Shop",
      "Payroll",
      "Transfer from Checking",
      "Transfer to Savings",
    ]);
    expect((await a.transaction.list({ ...base, sort: "amount_desc" })).items[0]!.merchant).toBe("Payroll");
  });

  it("pages through every row exactly once for any sort", async () => {
    const { a } = await seed();
    for (const sort of ["date_desc", "date_asc", "amount_desc", "amount_asc", "merchant_asc"] as const) {
      const seen: string[] = [];
      let cursor = 0;
      for (;;) {
        const page = await a.transaction.list({ limit: 2, cursor, sort });
        seen.push(...page.items.map((item) => item.id));
        if (page.nextCursor === null) break;
        cursor = page.nextCursor;
      }
      expect(new Set(seen).size).toBe(7);
      expect(seen).toHaveLength(7);
    }
  });

  it("rejects an unknown sort", async () => {
    const { a } = await seed();
    await expect(a.transaction.list({ ...base, sort: "sideways" as never })).rejects.toThrow();
  });
});

describe("transaction.list: day totals", () => {
  it("returns each day's net, leaving transfers out, and exact across pages", async () => {
    const { a } = await seed();
    const first = await a.transaction.list({ limit: 2, cursor: 0 });
    // Newest day is 2026-04-02: gift -1000, costco -9000, two transfer legs (excluded).
    expect(first.items.every((item) => item.date === "2026-04-02")).toBe(true);
    expect(first.dayTotals).toEqual({ "2026-04-02": -10_000 });
    const second = await a.transaction.list({ limit: 2, cursor: 2 });
    expect(second.dayTotals).toEqual({ "2026-04-02": -10_000 });
    const third = await a.transaction.list({ limit: 2, cursor: 4 });
    expect(third.dayTotals).toEqual({ "2026-03-15": 200_000, "2026-03-01": -7_500 });
    const all = await a.transaction.list({ ...base, sort: "date_asc" });
    expect(all.dayTotals).toEqual({ "2026-03-01": -7_500, "2026-03-15": 200_000, "2026-04-02": -10_000 });
  });

  it("totals only what the filters match, and is empty for other sorts", async () => {
    const { a, checking } = await seed();
    expect((await a.transaction.list({ ...base, accountIds: [checking.id], flow: "expense" })).dayTotals).toEqual({
      "2026-03-01": -7_500,
      "2026-04-02": -9_000,
    });
    expect((await a.transaction.list({ ...base, sort: "amount_desc" })).dayTotals).toEqual({});
  });
});

describe("transaction.merchants", () => {
  it("lists distinct merchants with counts, most used first, and searches", async () => {
    const { a } = await seed();
    const all = await a.transaction.merchants({ limit: 100 });
    expect(all[0]).toEqual({ merchant: "Corner Market", count: 2 });
    expect(all.map((m) => m.merchant).sort()).toEqual(["Corner Market", "Costco", "Gift Shop", "Payroll", "Transfer from Checking", "Transfer to Savings"]);
    expect(await a.transaction.merchants({ search: "co", limit: 100 })).toEqual([
      { merchant: "Corner Market", count: 2 },
      { merchant: "Costco", count: 1 },
    ]);
    expect(await a.transaction.merchants({ search: "%", limit: 100 })).toEqual([]);
    expect(await a.transaction.merchants({ limit: 2 })).toHaveLength(2);
  });
});

describe("transaction.list: household and private accounts", () => {
  async function shared() {
    const alice = await person("Alice");
    const checking = await alice.caller.account.create({ name: "Joint", type: "checking", institution: null, openingBalanceCents: 0 });
    await alice.caller.transaction.create({ accountId: checking.id, categoryId: null, date: "2026-03-02", amountCents: -1_000, merchant: "Shared Cafe", notes: null });

    const { token } = await alice.caller.household.createInvite();
    const bob = await person("Bob");
    await bob.caller.household.join({ token });
    const vault = await bob.caller.account.create({ name: "Vault", type: "savings", institution: null, openingBalanceCents: 0 });
    const secret = await bob.caller.transaction.create({ accountId: vault.id, categoryId: null, date: "2026-03-02", amountCents: -4_000, merchant: "Secret Shop", notes: "private note" });
    await bob.caller.account.setPrivate({ id: vault.id, isPrivate: true });
    return { alice, bob, checking, vault, secret };
  }

  it("never returns another member's private rows, even when their ids and names are passed", async () => {
    const { alice, bob, vault } = await shared();
    const a = alice.caller;
    expect(await names(a.transaction.list({ ...base }))).toEqual(["Shared Cafe"]);
    expect(await names(a.transaction.list({ ...base, accountIds: [vault.id] }))).toEqual([]);
    expect(await names(a.transaction.list({ ...base, accountId: vault.id }))).toEqual([]);
    expect(await names(a.transaction.list({ ...base, merchants: ["Secret Shop"] }))).toEqual([]);
    expect(await names(a.transaction.list({ ...base, hasNotes: true }))).toEqual([]);
    expect(await names(a.transaction.list({ ...base, categoryIds: ["none"] }))).toEqual(["Shared Cafe"]);
    // Day totals and the merchant list don't leak it either.
    expect((await a.transaction.list({ ...base })).dayTotals).toEqual({ "2026-03-02": -1_000 });
    expect((await a.transaction.merchants({ limit: 100 })).map((m) => m.merchant)).toEqual(["Shared Cafe"]);
    // The owner still sees everything.
    expect(await names(bob.caller.transaction.list({ ...base }))).toEqual(["Secret Shop", "Shared Cafe"]);
    expect((await bob.caller.transaction.list({ ...base })).dayTotals).toEqual({ "2026-03-02": -5_000 });
  });

  it("never returns another household's rows", async () => {
    const { alice } = await shared();
    const carol = await person("Carol");
    const account = await carol.caller.account.create({ name: "Carol", type: "checking", institution: null, openingBalanceCents: 0 });
    await carol.caller.transaction.create({ accountId: account.id, categoryId: null, date: "2026-03-02", amountCents: -700, merchant: "Carol Store", notes: null });
    expect(await names(carol.caller.transaction.list({ ...base, merchants: ["Shared Cafe", "Carol Store"], accountIds: [account.id] }))).toEqual(["Carol Store"]);
    expect(await names(alice.caller.transaction.list({ ...base, merchants: ["Carol Store"] }))).toEqual([]);
    expect((await carol.caller.transaction.merchants({ limit: 100 })).map((m) => m.merchant)).toEqual(["Carol Store"]);
    expect((await carol.caller.transaction.list({ ...base, accountIds: [account.id] })).dayTotals).toEqual({ "2026-03-02": -700 });
  });

  it("requires a session", async () => {
    const anon = callerFor(db, null);
    await expect(anon.transaction.merchants({ limit: 10 })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
