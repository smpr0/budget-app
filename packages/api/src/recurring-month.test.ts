import { addDays, toUtcDateString } from "@budget/core";
import { and, eq, householdMembers, recurringItems, type Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

// Dates are relative to the real today, because statuses (due, overdue) are judged against it.
const today = toUtcDateString(new Date());
const ahead = (days: number) => addDays(today, days);

async function setup() {
  const alice = await createUser(db, "Alice");
  const bob = await createUser(db, "Bob");
  const a = callerFor(db, alice);
  const b = callerFor(db, bob);
  const account = await a.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 0 });
  const categories = (await a.category.list()).flatMap((group) => group.categories);
  const track = (caller: typeof a, merchant: string, amountCents: number, nextDate: string, extra: Record<string, unknown> = {}) =>
    caller.recurring.create({
      merchant,
      kind: "expense",
      frequency: "monthly",
      amountCents,
      nextDate,
      accountId: null,
      categoryId: null,
      variable: false,
      ...extra,
    });
  const monthOf = (date: string) => date.slice(0, 7);
  const rowsOf = async (caller: typeof a, month: string) => (await caller.recurring.month({ month })).rows;
  return { alice, bob, a, b, account, categories, track, monthOf, rowsOf };
}

describe("recurring.month", () => {
  it("rejects signed-out callers", async () => {
    const anon = callerFor(db, null);
    await expect(anon.recurring.month({ month: "2026-10" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.recurring.mark({ id: "x", date: today, kind: "paid" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.recurring.unmark({ id: "x", date: today })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.recurring.searchMerchants({ query: "abc" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("lists a tracked item's date with its status and the month's totals; only tracked items appear", async () => {
    const { a, track, monthOf } = await setup();
    const gym = ahead(3);
    await track(a, "Gym", 4500, gym);
    const result = await a.recurring.month({ month: monthOf(gym) });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      merchant: "Gym",
      date: gym,
      status: "due",
      group: "expense",
      expectedAmountCents: -4500,
      paidAmountCents: null,
      manual: false,
    });
    expect(result.summary.expenses).toEqual({ total: 4500, paid: 0, remaining: 4500 });
    expect(result.summary.income.total).toBe(0);
  });

  it("an item does not appear before its start date", async () => {
    const { a, track, monthOf } = await setup();
    await track(a, "Later", 1000, ahead(40));
    expect(await a.recurring.month({ month: monthOf(addDays(today, -40)) }).then((r) => r.rows)).toEqual([]);
  });

  it("a weekly item has several dates in a month and a yearly one only in its month", async () => {
    const { a, track, monthOf } = await setup();
    const next = ahead(2);
    await track(a, "Weekly lunch", 1000, next, { frequency: "weekly" });
    await track(a, "Domain", 1500, next, { frequency: "yearly" });
    const rows = (await a.recurring.month({ month: monthOf(next) })).rows;
    expect(rows.filter((r) => r.merchant === "Weekly lunch").length).toBeGreaterThanOrEqual(1);
    expect(rows.filter((r) => r.merchant === "Domain")).toHaveLength(1);
    const otherMonth = (await a.recurring.month({ month: monthOf(addDays(next, 90)) })).rows;
    expect(otherMonth.filter((r) => r.merchant === "Domain")).toEqual([]);
    expect(otherMonth.filter((r) => r.merchant === "Weekly lunch").length).toBeGreaterThanOrEqual(4);
  });

  it("is paid by a matching transaction, with what was actually paid", async () => {
    const { a, account, track, monthOf } = await setup();
    const due = addDays(today, -2);
    await track(a, "Netflix", 1549, due);
    await a.transaction.create({ accountId: account.id, categoryId: null, date: due, amountCents: -1599, merchant: "NETFLIX.COM", notes: null });
    const [row] = await a.recurring.month({ month: monthOf(due) }).then((r) => r.rows.filter((x) => x.date === due));
    expect(row).toMatchObject({ status: "paid", paidAmountCents: -1599, paidDate: due, manual: false });
  });

  it("is overdue three or more days past, with no payment", async () => {
    const { a, track, monthOf } = await setup();
    const due = addDays(today, -5);
    await track(a, "Water", 3000, due);
    const rows = await a.recurring.month({ month: monthOf(due) }).then((r) => r.rows.filter((x) => x.date === due));
    expect(rows[0]!.status).toBe("overdue");
  });

  it("Mark as paid moves it to paid, moves the item on, and a scan does not undo it", async () => {
    const { a, track, monthOf, rowsOf } = await setup();
    const due = addDays(today, -1);
    const item = await track(a, "Rent share", 50000, due);
    await a.recurring.mark({ id: item.id, date: due, kind: "paid" });

    const row = (await rowsOf(a, monthOf(due))).find((r) => r.date === due)!;
    expect(row).toMatchObject({ status: "paid", manual: true, paidAmountCents: -50000, paidDate: today });
    const listed = (await a.recurring.list()).find((i) => i.id === item.id)!;
    expect(listed.lastDate).toBe(today);
    expect(listed.nextDate > due).toBe(true);

    await a.recurring.scan();
    expect((await rowsOf(a, monthOf(due))).find((r) => r.date === due)!.status).toBe("paid");
  });

  it("Mark as paid can record another day and amount", async () => {
    const { a, track, monthOf, rowsOf } = await setup();
    const due = addDays(today, 1);
    const item = await track(a, "Electric", 8000, due);
    await a.recurring.mark({ id: item.id, date: due, kind: "paid", paidOn: today, amountCents: 7210 });
    expect((await rowsOf(a, monthOf(due))).find((r) => r.date === due)).toMatchObject({ status: "paid", paidAmountCents: -7210, paidDate: today });
  });

  it("Skip removes the date from the totals, and unmark brings it back", async () => {
    const { a, track, monthOf } = await setup();
    const due = ahead(2);
    const item = await track(a, "Magazine", 1200, due);
    await a.recurring.mark({ id: item.id, date: due, kind: "skipped" });
    let result = await a.recurring.month({ month: monthOf(due) });
    expect(result.rows[0]).toMatchObject({ status: "skipped" });
    expect(result.summary.expenses.total).toBe(0);

    await a.recurring.unmark({ id: item.id, date: due });
    result = await a.recurring.month({ month: monthOf(due) });
    expect(result.rows[0]!.status).toBe("due");
    expect(result.summary.expenses.total).toBe(1200);
    expect((await a.recurring.list()).find((i) => i.id === item.id)!.nextDate).toBe(due);
    await expect(a.recurring.unmark({ id: item.id, date: due })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("only accepts a date the item falls on", async () => {
    const { a, track } = await setup();
    const item = await track(a, "Odd", 1000, ahead(2));
    await expect(a.recurring.mark({ id: item.id, date: ahead(3), kind: "paid" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("a credit card payment (a transfer to a credit card) has its own block; other transfers are not counted", async () => {
    const { a, categories, track, monthOf } = await setup();
    await a.account.create({ name: "Citi Double Cash", type: "credit_card", institution: null, openingBalanceCents: 0 });
    const transfer = categories.find((c) => c.name === "Transfer")!;
    const next = ahead(4);
    await track(a, "Citi Double Cash", 30000, next, { categoryId: transfer.id });
    await track(a, "Regions Bank", 170000, next, { categoryId: transfer.id });
    await track(a, "Hulu", 1000, next);
    const result = await a.recurring.month({ month: monthOf(next) });
    expect(Object.fromEntries(result.rows.map((r) => [r.merchant, r.group]))).toEqual({ "Citi Double Cash": "credit_card", "Regions Bank": "transfer", Hulu: "expense" });
    expect(result.summary.creditCards.total).toBe(30000);
    expect(result.summary.expenses.total).toBe(1000);
  });

  it("shows a category and account name on each row", async () => {
    const { a, account, categories, track, monthOf } = await setup();
    const entertainment = categories[0]!;
    const next = ahead(4);
    await track(a, "Disney", 1099, next, { accountId: account.id, categoryId: entertainment.id });
    const [row] = (await a.recurring.month({ month: monthOf(next) })).rows;
    expect(row).toMatchObject({ accountName: "Checking", categoryName: entertainment.name });
  });
});

describe("recurring.month: other people", () => {
  it("a second user in another household sees nothing and can't change the first user's items", async () => {
    const { a, b, track, monthOf } = await setup();
    const due = ahead(2);
    const item = await track(a, "Private gym", 4000, due);
    expect((await b.recurring.month({ month: monthOf(due) })).rows).toEqual([]);
    await expect(b.recurring.mark({ id: item.id, date: due, kind: "paid" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.recurring.unmark({ id: item.id, date: due })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await a.recurring.month({ month: monthOf(due) })).rows[0]!.status).toBe("due");
  });

  it("a household member sees shared items but not those on another member's private account, nor their transactions", async () => {
    const { alice, bob, a, b, track, monthOf } = await setup();
    await db.update(householdMembers).set({ householdId: alice.householdId, role: "member" }).where(eq(householdMembers.userId, bob.id));
    const secret = await a.account.create({ name: "Secret", type: "checking", institution: null, openingBalanceCents: 0 });
    await a.account.setPrivate({ id: secret.id, isPrivate: true });
    const due = ahead(2);
    await track(a, "Shared bill", 1000, due);
    await track(a, "Secret bill", 2000, due, { accountId: secret.id });
    // A payment in the private account must not settle a shared item for Bob.
    await a.recurring.create({ merchant: "Streaming", kind: "expense", frequency: "monthly", amountCents: 900, nextDate: addDays(today, -1), accountId: null, categoryId: null, variable: false });
    await a.transaction.create({ accountId: secret.id, categoryId: null, date: addDays(today, -1), amountCents: -900, merchant: "Streaming", notes: null });

    const bobRows = (await b.recurring.month({ month: monthOf(due) })).rows;
    expect(bobRows.map((r) => r.merchant)).toContain("Shared bill");
    expect(bobRows.map((r) => r.merchant)).not.toContain("Secret bill");
    expect(await b.recurring.mark({ id: (await b.recurring.list()).find((i) => i.merchant === "Shared bill")!.id, date: due, kind: "skipped" })).toBeTruthy();
    const bobStreaming = (await b.recurring.month({ month: monthOf(addDays(today, -1)) })).rows.find((r) => r.merchant === "Streaming")!;
    expect(bobStreaming.status).not.toBe("paid");
    const aliceStreaming = (await a.recurring.month({ month: monthOf(addDays(today, -1)) })).rows.find((r) => r.merchant === "Streaming")!;
    expect(aliceStreaming.status).toBe("paid");

    const secretItem = (await a.recurring.list()).find((i) => i.merchant === "Secret bill")!;
    await expect(b.recurring.mark({ id: secretItem.id, date: due, kind: "paid" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await b.recurring.month({ month: monthOf(due) })).hiddenAccountCount).toBe(1);
  });
});

describe("recurring.searchMerchants", () => {
  async function withHistory() {
    const ctx = await setup();
    const charge = (caller: typeof ctx.a, accountId: string, date: string, amountCents: number, merchant: string) =>
      caller.transaction.create({ accountId, categoryId: null, date, amountCents, merchant, notes: null });
    for (const days of [95, 65, 35, 5]) await charge(ctx.a, ctx.account.id, addDays(today, -days), -999, "Spotify USA");
    await charge(ctx.a, ctx.account.id, addDays(today, -10), -400, "Spot Cafe");
    await charge(ctx.a, ctx.account.id, addDays(today, -20), -450, "Spot Cafe");
    await charge(ctx.a, ctx.account.id, addDays(today, -3), -800, "Spotless Cleaners");
    return { ...ctx, charge };
  }

  it("needs 3 characters", async () => {
    const { a } = await setup();
    await expect(a.recurring.searchMerchants({ query: "sp" })).rejects.toThrow();
  });

  it("finds merchants that repeat, with the detected rhythm, and skips ones seen once", async () => {
    const { a } = await withHistory();
    const found = await a.recurring.searchMerchants({ query: "spot" });
    expect(found.map((m) => m.merchant)).toEqual(["Spotify USA", "Spot Cafe"]);
    expect(found[0]).toMatchObject({ count: 4, lastAmountCents: 999, frequency: "monthly", kind: "expense", tracked: false });
    expect(found[1]).toMatchObject({ count: 2, frequency: null });
  });

  it("marks a merchant that is already tracked", async () => {
    const { a, track } = await withHistory();
    await track(a, "Spotify", 999, ahead(20));
    const found = await a.recurring.searchMerchants({ query: "spotify" });
    expect(found[0]).toMatchObject({ merchant: "Spotify USA", tracked: true });
  });

  it("does not match wildcard characters in the search text", async () => {
    const { a } = await withHistory();
    expect(await a.recurring.searchMerchants({ query: "%%%" })).toEqual([]);
  });

  it("searches only the caller's own household, and not transactions in another member's private account", async () => {
    const { alice, bob, a, b, account, charge } = await withHistory();
    expect(await b.recurring.searchMerchants({ query: "spot" })).toEqual([]);
    await db.update(householdMembers).set({ householdId: alice.householdId, role: "member" }).where(eq(householdMembers.userId, bob.id));
    expect((await b.recurring.searchMerchants({ query: "spotify" })).length).toBe(1);
    await a.account.setPrivate({ id: account.id, isPrivate: true });
    expect(await b.recurring.searchMerchants({ query: "spot" })).toEqual([]);
    void charge;
  });
});

describe("scan keeps the start date", () => {
  it("a detected item's start date is the oldest payment of its run; a manual item's is its first date", async () => {
    const { a, account, track } = await setup();
    const dates = [95, 65, 35, 5].map((d) => addDays(today, -d));
    for (const date of dates) await a.transaction.create({ accountId: account.id, categoryId: null, date, amountCents: -1500, merchant: "Cloud storage", notes: null });
    await a.recurring.scan();
    const detected = (await a.recurring.list()).find((i) => i.merchant === "Cloud storage")!;
    expect(detected.startDate).toBe(dates[0]);

    const manual = await track(a, "Hand made", 1000, ahead(10));
    expect(manual.startDate).toBe(ahead(10));
    const rows = await db.select().from(recurringItems).where(and(eq(recurringItems.id, manual.id)));
    expect(rows[0]!.startDate).toBe(ahead(10));
  });
});
