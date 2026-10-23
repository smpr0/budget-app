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

async function seed() {
  const alice = await person("Alice");
  const a = alice.caller;
  const checking = await a.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 0 });
  const savings = await a.account.create({ name: "Savings", type: "savings", institution: null, openingBalanceCents: 0 });
  const categories = (await a.category.list()).flatMap((group) => group.categories);
  const groceries = categories.find((c) => c.name === "Groceries")!;
  const dining = categories.find((c) => c.name === "Restaurants")!;
  const add = (merchant: string, categoryId: string | null = null, accountId = checking.id) =>
    a.transaction.create({ accountId, categoryId, date: "2026-03-01", amountCents: -1_000, merchant, notes: null });
  const one = await add("Shop One", groceries.id);
  const two = await add("Shop Two");
  const three = await add("Shop Three", null, savings.id);
  return { alice, a, checking, savings, groceries, dining, one, two, three, add };
}

const byId = async (a: Awaited<ReturnType<typeof seed>>["a"]) =>
  new Map((await a.transaction.list({ ...base })).items.map((item) => [item.id, item]));

describe("transaction.bulkUpdate", () => {
  it("changes only the fields given and sets updatedBy", async () => {
    const { a, one, two, groceries } = await seed();
    const result = await a.transaction.bulkUpdate({ ids: [one.id, two.id], notes: "trip", date: "2026-03-09" });
    expect(result).toEqual({ changed: 2, skipped: 0, categorySkipped: 0 });
    const rows = await byId(a);
    expect(rows.get(one.id)).toMatchObject({ notes: "trip", date: "2026-03-09", merchant: "Shop One", categoryId: groceries.id, editedByName: "Alice" });
    expect(rows.get(two.id)).toMatchObject({ notes: "trip", merchant: "Shop Two", categoryId: null });
  });

  it("sets and clears the category, the merchant and the notes", async () => {
    const { a, one, two, dining } = await seed();
    await a.transaction.bulkUpdate({ ids: [one.id, two.id], categoryId: dining.id, merchant: "Renamed" });
    expect((await byId(a)).get(two.id)).toMatchObject({ categoryId: dining.id, merchant: "Renamed" });
    await a.transaction.bulkUpdate({ ids: [one.id], categoryId: null });
    expect((await byId(a)).get(one.id)!.categoryId).toBeNull();
    await a.transaction.bulkUpdate({ ids: [one.id], notes: "x" });
    await a.transaction.bulkUpdate({ ids: [one.id], notes: null });
    expect((await byId(a)).get(one.id)!.notes).toBeNull();
  });

  it("marks reviewed and needs review", async () => {
    const { a, one } = await seed();
    expect((await byId(a)).get(one.id)!.reviewedAt).not.toBeNull(); // typed-in transactions start reviewed
    await a.transaction.bulkUpdate({ ids: [one.id], reviewed: false });
    expect((await byId(a)).get(one.id)!.reviewedAt).toBeNull();
    expect(await a.transaction.list({ ...base, reviewed: false }).then((r) => r.items.map((i) => i.id))).toEqual([one.id]);
    await a.transaction.bulkUpdate({ ids: [one.id], reviewed: true });
    expect((await a.transaction.list({ ...base, reviewed: false })).items).toHaveLength(0);
    expect((await a.transaction.list({ ...base, reviewed: true })).items).toHaveLength(3);
  });

  it("imported transactions start unreviewed", async () => {
    const { a, checking } = await seed();
    await a.transaction.import({ accountId: checking.id, skipDuplicates: false, rows: [{ date: "2026-03-02", amountCents: -500, merchant: "From CSV", notes: null }] });
    const rows = (await a.transaction.list({ ...base, reviewed: false })).items;
    expect(rows.map((row) => row.merchant)).toEqual(["From CSV"]);
  });

  it("skips transfer legs, and leaves a split transaction's category alone but applies the rest", async () => {
    const { a, one, two, checking, savings, groceries, dining } = await seed();
    await a.transaction.setSplits({
      transactionId: two.id,
      parts: [
        { categoryId: groceries.id, amountCents: -400, notes: null },
        { categoryId: dining.id, amountCents: -600, notes: null },
      ],
    });
    await a.transfer.create({ fromAccountId: checking.id, toAccountId: savings.id, date: "2026-03-01", amountCents: 100, notes: null });
    const leg = (await a.transaction.list({ ...base, isTransfer: true })).items[0]!;

    const result = await a.transaction.bulkUpdate({ ids: [one.id, two.id, leg.id], categoryId: dining.id, notes: "n" });
    expect(result).toEqual({ changed: 2, skipped: 1, categorySkipped: 1 });
    const rows = await byId(a);
    expect(rows.get(one.id)).toMatchObject({ categoryId: dining.id, notes: "n" });
    expect(rows.get(two.id)).toMatchObject({ categoryId: null, notes: "n", splitCount: 2 });
    expect(rows.get(leg.id)!.notes).toBeNull();

    // A category-only change on a split transaction changes nothing and says so.
    expect(await a.transaction.bulkUpdate({ ids: [two.id], categoryId: groceries.id })).toEqual({ changed: 0, skipped: 0, categorySkipped: 1 });
  });

  it("rejects an empty change, an unknown category and too many ids", async () => {
    const { a, one } = await seed();
    await expect(a.transaction.bulkUpdate({ ids: [one.id] })).rejects.toThrow();
    await expect(a.transaction.bulkUpdate({ ids: [one.id], categoryId: "nope" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(a.transaction.bulkUpdate({ ids: Array.from({ length: 201 }, (_, i) => `id${i}`), notes: "x" })).rejects.toThrow();
  });

  it("never touches another household's rows or another member's private account", async () => {
    const { a, one } = await seed();
    const carol = await person("Carol");
    const result = await carol.caller.transaction.bulkUpdate({ ids: [one.id], notes: "hijack", reviewed: false });
    expect(result).toEqual({ changed: 0, skipped: 1, categorySkipped: 0 });
    expect((await byId(a)).get(one.id)).toMatchObject({ notes: null });

    const owner = await person("Owner");
    const { token } = await owner.caller.household.createInvite();
    const bob = await person("Bob");
    await bob.caller.household.join({ token });
    const vault = await bob.caller.account.create({ name: "Vault", type: "savings", institution: null, openingBalanceCents: 0 });
    const secret = await bob.caller.transaction.create({ accountId: vault.id, categoryId: null, date: "2026-03-01", amountCents: -100, merchant: "Secret", notes: null });
    await bob.caller.account.setPrivate({ id: vault.id, isPrivate: true });
    expect(await owner.caller.transaction.bulkUpdate({ ids: [secret.id], notes: "peek" })).toEqual({ changed: 0, skipped: 1, categorySkipped: 0 });
    expect((await bob.caller.transaction.list({ ...base })).items[0]!.notes).toBeNull();
  });

  it("requires a session", async () => {
    await expect(callerFor(db, null).transaction.bulkUpdate({ ids: ["x"], notes: "y" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("delete paths", () => {
  it("deletes one transaction with its splits, and reports transfers as skipped in bulk", async () => {
    const { a, one, two, checking, savings, groceries, dining } = await seed();
    await a.transaction.setSplits({
      transactionId: one.id,
      parts: [
        { categoryId: groceries.id, amountCents: -400, notes: null },
        { categoryId: dining.id, amountCents: -600, notes: null },
      ],
    });
    await a.transaction.delete({ id: one.id });
    expect((await byId(a)).has(one.id)).toBe(false);
    expect(await a.transaction.getSplits({ id: one.id }).catch((e: { code: string }) => e.code)).toBe("NOT_FOUND");

    const { transferId } = await a.transfer.create({ fromAccountId: checking.id, toAccountId: savings.id, date: "2026-03-01", amountCents: 100, notes: null });
    const leg = (await a.transaction.list({ ...base, isTransfer: true })).items[0]!;
    await expect(a.transaction.delete({ id: leg.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await a.transaction.bulkDelete({ ids: [two.id, leg.id] })).toEqual({ count: 1, skipped: 1 });
    await a.transfer.delete({ transferId });
    expect((await a.transaction.list({ ...base, isTransfer: true })).items).toHaveLength(0);
  });
});

describe("transaction.categoryUsage", () => {
  it("counts categories for a merchant (case-insensitive) and overall, within the household", async () => {
    const { a, add, groceries, dining } = await seed();
    await add("Corner Cafe", dining.id);
    await add("corner cafe", dining.id);
    await add("Corner Cafe", groceries.id);
    const usage = await a.transaction.categoryUsage({ merchant: "CORNER CAFE" });
    expect(usage.forMerchant).toEqual([
      { categoryId: dining.id, count: 2 },
      { categoryId: groceries.id, count: 1 },
    ]);
    expect(usage.overall.find((u) => u.categoryId === dining.id)!.count).toBe(2);
    expect(usage.overall.find((u) => u.categoryId === groceries.id)!.count).toBe(2);

    const other = await person("Other");
    expect(await other.caller.transaction.categoryUsage({ merchant: "Corner Cafe" })).toEqual({ forMerchant: [], overall: [] });
    expect((await a.transaction.categoryUsage({ merchant: "" })).forMerchant).toEqual([]);
  });
});

describe("transaction.list creator", () => {
  it("returns who created a transaction and when", async () => {
    const { a, one } = await seed();
    const row = (await byId(a)).get(one.id)!;
    expect(row.createdByName).toBe("Alice");
    expect(row.createdAt).toBeInstanceOf(Date);
  });
});
