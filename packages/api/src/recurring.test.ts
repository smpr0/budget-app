import { addDays, addMonthsToDate, toUtcDateString } from "@budget/core";
import { eq, recurringItems, transactions, type Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

// Dates are relative to the real today, because the API judges "paid", "due" and "overdue" against it.
const today = toUtcDateString(new Date());
const ago = (days: number) => addDays(today, -days);

/** `count` monthly dates ending `lastDaysAgo` days before today. */
const monthlyDates = (lastDaysAgo: number, count: number) =>
  Array.from({ length: count }, (_, i) => addMonthsToDate(ago(lastDaysAgo), -(count - 1 - i)));

async function setup() {
  const alice = await createUser(db, "Alice");
  const bob = await createUser(db, "Bob");
  const a = callerFor(db, alice);
  const b = callerFor(db, bob);
  const account = await a.account.create({ name: "Checking", type: "checking", institution: null, openingBalanceCents: 0 });
  const bobAccount = await b.account.create({ name: "Bob checking", type: "checking", institution: null, openingBalanceCents: 0 });

  const charge = (caller: typeof a, accountId: string, date: string, amountCents: number, merchant: string) =>
    caller.transaction.create({ accountId, categoryId: null, date, amountCents, merchant, notes: null });
  const chargeMonthly = async (merchant: string, amountCents: number, lastDaysAgo: number, count = 4, caller = a, accountId = account.id) => {
    for (const date of monthlyDates(lastDaysAgo, count)) await charge(caller, accountId, date, amountCents, merchant);
  };
  const find = async (caller: typeof a, merchant: string, includeDismissed = false) =>
    (await caller.recurring.list({ includeDismissed })).find((item) => item.merchant === merchant);

  return { a, b, alice, bob, account, bobAccount, charge, chargeMonthly, find };
}

describe("recurring: access", () => {
  it("rejects signed-out callers", async () => {
    const anon = callerFor(db, null);
    await expect(anon.recurring.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.recurring.scan()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.recurring.confirm({ id: "x" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("recurring: finding suggestions", () => {
  it("AC-REC-1: suggests a monthly charge with its amount and next date", async () => {
    const { a, chargeMonthly, find } = await setup();
    await chargeMonthly("Spotify", -1199, 5);

    expect(await a.recurring.scan()).toEqual({ suggested: 1, refreshed: 0, followed: 0 });
    const spotify = await find(a, "Spotify");
    expect(spotify).toMatchObject({
      status: "suggested",
      source: "detected",
      kind: "expense",
      frequency: "monthly",
      expectedAmountCents: -1199,
      variable: false,
      billStatus: null,
      lastDate: ago(5),
      nextDate: addMonthsToDate(ago(5), 1),
    });
  });

  it("is safe to run again: it refreshes, never duplicates", async () => {
    const { a, chargeMonthly } = await setup();
    await chargeMonthly("Spotify", -1199, 5);
    await a.recurring.scan();
    expect(await a.recurring.scan()).toEqual({ suggested: 0, refreshed: 1, followed: 0 });
    expect(await a.recurring.list()).toHaveLength(1);
  });

  it("finds recurring income too", async () => {
    const { a, chargeMonthly, find } = await setup();
    await chargeMonthly("Acme Payroll", 320_000, 3);
    await a.recurring.scan();
    expect(await find(a, "Acme Payroll")).toMatchObject({ kind: "income", expectedAmountCents: 320_000 });
  });

  it("ignores too little history, irregular purchases and transfers", async () => {
    const { a, alice, account, charge, chargeMonthly } = await setup();
    await chargeMonthly("Rare Charge", -500, 5, 2);
    await charge(a, account.id, ago(2), -450, "Cafe");
    await charge(a, account.id, ago(9), -450, "Cafe");
    await charge(a, account.id, ago(40), -450, "Cafe");
    for (const date of monthlyDates(5, 4)) {
      await db.insert(transactions).values({ userId: alice.id, householdId: alice.householdId, accountId: account.id, date, amountCents: -10_000, merchant: "Move to savings", transferId: "t-1" });
    }
    expect(await a.recurring.scan()).toEqual({ suggested: 0, refreshed: 0, followed: 0 });
  });

  it("doesn't suggest a subscription that stopped long ago", async () => {
    const { a, chargeMonthly } = await setup();
    await chargeMonthly("Old Magazine", -900, 200);
    expect((await a.recurring.scan()).suggested).toBe(0);
  });
});

describe("recurring: confirming and dismissing", () => {
  it("confirming tracks the item and gives it a bill status", async () => {
    const { a, chargeMonthly, find } = await setup();
    await chargeMonthly("Spotify", -1199, 5);
    await a.recurring.scan();
    const item = (await find(a, "Spotify"))!;

    await a.recurring.confirm({ id: item.id });
    const confirmed = (await find(a, "Spotify"))!;
    expect(confirmed.status).toBe("confirmed");
    expect(["paid", "upcoming", "due"]).toContain(confirmed.billStatus);
    expect(confirmed.possiblyCancelled).toBe(false);
  });

  it("a dismissed merchant is hidden and never suggested again", async () => {
    const { a, chargeMonthly, find } = await setup();
    await chargeMonthly("Spotify", -1199, 5);
    await a.recurring.scan();
    const item = (await find(a, "Spotify"))!;

    await a.recurring.dismiss({ id: item.id });
    expect(await find(a, "Spotify")).toBeUndefined();
    expect(await find(a, "Spotify", true)).toMatchObject({ status: "dismissed" });

    expect(await a.recurring.scan()).toEqual({ suggested: 0, refreshed: 0, followed: 0 });
    expect(await find(a, "Spotify")).toBeUndefined();
  });

  it("a dismissed one can be brought back", async () => {
    const { a, chargeMonthly, find } = await setup();
    await chargeMonthly("Spotify", -1199, 5);
    await a.recurring.scan();
    const item = (await find(a, "Spotify"))!;
    await a.recurring.dismiss({ id: item.id });
    await a.recurring.confirm({ id: item.id });
    expect((await find(a, "Spotify"))!.status).toBe("confirmed");
  });

  it("lists tracked items before suggestions, overdue first", async () => {
    const { a, chargeMonthly } = await setup();
    await chargeMonthly("Rent", -150_000, 40); // next date about 10 days ago: overdue
    await chargeMonthly("Gym", -3000, 5);
    await chargeMonthly("Hulu", -1799, 6);
    await a.recurring.scan();
    const suggestions = await a.recurring.list();
    const idOf = (merchant: string) => suggestions.find((i) => i.merchant === merchant)!.id;
    await a.recurring.confirm({ id: idOf("Gym") });
    await a.recurring.confirm({ id: idOf("Rent") });

    const list = await a.recurring.list();
    expect(list.map((i) => i.merchant)).toEqual(["Rent", "Gym", "Hulu"]);
    expect(list.map((i) => i.status)).toEqual(["confirmed", "confirmed", "suggested"]);
  });
});

describe("recurring: following payments", () => {
  it("AC-REC-3: a bill with no payment is overdue three days after its date", async () => {
    const { a, chargeMonthly, find } = await setup();
    await chargeMonthly("Rent", -150_000, 40);
    await a.recurring.scan();
    await a.recurring.confirm({ id: (await find(a, "Rent"))!.id });

    const rent = (await find(a, "Rent"))!;
    expect(rent.billStatus).toBe("overdue");
    expect(rent.daysUntilNext).toBeLessThanOrEqual(-3);
  });

  it("moves forward when the payment arrives, and the bill is no longer overdue", async () => {
    const { a, account, charge, chargeMonthly, find } = await setup();
    await chargeMonthly("Rent", -150_000, 40);
    await a.recurring.scan();
    const before = (await find(a, "Rent"))!;
    await a.recurring.confirm({ id: before.id });

    const paidOn = addDays(before.nextDate, 1);
    await charge(a, account.id, paidOn, -150_000, "Rent");
    expect((await a.recurring.scan()).followed).toBe(1);

    const after = (await find(a, "Rent"))!;
    expect(after.lastDate).toBe(paidOn);
    expect(after.nextDate).toBe(addMonthsToDate(paidOn, 1));
    expect(after.billStatus).not.toBe("overdue");
    // Running again finds nothing new.
    expect((await a.recurring.scan()).followed).toBe(0);
  });

  it("catches up on several missed cycles at once", async () => {
    const { a, account, charge, find } = await setup();
    // Tracked three months ago and never scanned since: four payments are waiting to be noticed.
    const first = ago(95);
    await a.recurring.create({ merchant: "Rent", kind: "expense", frequency: "monthly", amountCents: 150_000, nextDate: first, accountId: null, categoryId: null, variable: false });
    let next = first;
    for (let i = 0; i < 4; i++) {
      await charge(a, account.id, next, -150_000, "Rent");
      next = addMonthsToDate(next, 1);
    }
    expect((await a.recurring.scan()).followed).toBe(1);
    expect(await find(a, "Rent")).toMatchObject({ lastDate: addMonthsToDate(first, 3), nextDate: next });
  });

  it("AC-REC-2: a price rise on a confirmed bill updates it and flags the change", async () => {
    const { a, account, charge, chargeMonthly, find } = await setup();
    await chargeMonthly("Netflix", -1549, 40);
    await a.recurring.scan();
    const netflix = (await find(a, "Netflix"))!;
    await a.recurring.confirm({ id: netflix.id });

    await charge(a, account.id, netflix.nextDate, -1799, "Netflix");
    await a.recurring.scan();
    expect(await find(a, "Netflix")).toMatchObject({ expectedAmountCents: -1799, previousAmountCents: -1549 });

    await a.recurring.acknowledgePrice({ id: netflix.id });
    expect(await find(a, "Netflix")).toMatchObject({ expectedAmountCents: -1799, previousAmountCents: null });
  });

  it("follows a small change in amount without flagging it", async () => {
    const { a, account, charge, chargeMonthly, find } = await setup();
    await chargeMonthly("Netflix", -1549, 40);
    await a.recurring.scan();
    const netflix = (await find(a, "Netflix"))!;
    await a.recurring.confirm({ id: netflix.id });

    await charge(a, account.id, netflix.nextDate, -1559, "Netflix");
    await a.recurring.scan();
    expect(await find(a, "Netflix")).toMatchObject({ expectedAmountCents: -1559, previousAmountCents: null });
  });

  it("keeps the earliest unseen price when it changes twice", async () => {
    const { a, account, charge, chargeMonthly, find } = await setup();
    await chargeMonthly("Netflix", -1549, 55);
    await a.recurring.scan();
    const netflix = (await find(a, "Netflix"))!;
    await a.recurring.confirm({ id: netflix.id });

    const second = addMonthsToDate(netflix.nextDate, 1);
    await charge(a, account.id, netflix.nextDate, -1799, "Netflix");
    await charge(a, account.id, second, -1999, "Netflix");
    await a.recurring.scan();
    expect(await find(a, "Netflix")).toMatchObject({ expectedAmountCents: -1999, previousAmountCents: -1549 });
  });

  it("uses the average of the last three payments for a variable bill, with no price flag", async () => {
    const { a, account, charge, find } = await setup();
    for (const [i, date] of monthlyDates(40, 4).entries()) await charge(a, account.id, date, -[9200, 9600, 10_000, 9400][i]!, "Power Co");
    await a.recurring.scan();
    const power = (await find(a, "Power Co"))!;
    expect(power.variable).toBe(true);
    await a.recurring.confirm({ id: power.id });

    await charge(a, account.id, power.nextDate, -9900, "Power Co");
    await a.recurring.scan();
    const after = (await find(a, "Power Co"))!;
    expect(after.expectedAmountCents).toBe(-Math.round((10_000 + 9400 + 9900) / 3));
    expect(after.previousAmountCents).toBeNull();
  });

  it("marks a tracked item that stopped as possibly cancelled", async () => {
    const { a, chargeMonthly, find } = await setup();
    await chargeMonthly("Gym", -3000, 5);
    await a.recurring.scan();
    const gym = (await find(a, "Gym"))!;
    await a.recurring.confirm({ id: gym.id });
    expect(gym.possiblyCancelled).toBe(false);

    // Same item, but its history ends long ago.
    await db.update(recurringItems).set({ lastDate: ago(100), nextDate: ago(70) }).where(eq(recurringItems.id, gym.id));
    expect((await find(a, "Gym"))!.possiblyCancelled).toBe(true);
  });
});

describe("recurring: adding and editing by hand", () => {
  const yearly = { merchant: "Domain renewal", kind: "expense", frequency: "yearly", amountCents: 1500, nextDate: addMonthsToDate(today, 5), accountId: null, categoryId: null, variable: false } as const;

  it("adds a tracked item with the amount signed by its kind", async () => {
    const { a } = await setup();
    const bill = await a.recurring.create(yearly);
    expect(bill).toMatchObject({ status: "confirmed", source: "manual", expectedAmountCents: -1500, nextDate: yearly.nextDate, lastDate: null });

    const pay = await a.recurring.create({ ...yearly, merchant: "Side gig", kind: "income", amountCents: 20_000 });
    expect(pay.expectedAmountCents).toBe(20_000);
  });

  it("refuses to track the same merchant twice", async () => {
    const { a } = await setup();
    await a.recurring.create(yearly);
    await expect(a.recurring.create({ ...yearly, merchant: "DOMAIN RENEWAL" })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("takes over a suggestion for the same merchant instead of adding a second one", async () => {
    const { a, chargeMonthly } = await setup();
    await chargeMonthly("Netflix", -1549, 5);
    await a.recurring.scan();
    const created = await a.recurring.create({ ...yearly, merchant: "Netflix", frequency: "monthly", amountCents: 1599, nextDate: addMonthsToDate(today, 1) });
    expect(created).toMatchObject({ status: "confirmed", source: "manual", expectedAmountCents: -1599 });
    expect(await a.recurring.list()).toHaveLength(1);
  });

  it("follows a typed name through the bank's wording of it", async () => {
    const { a, account, charge, find } = await setup();
    const due = ago(2);
    await a.recurring.create({ ...yearly, merchant: "Netflix", frequency: "monthly", amountCents: 1549, nextDate: due });
    await charge(a, account.id, due, -1549, "NETFLIX.COM 866-579-7172");
    expect((await a.recurring.scan()).followed).toBe(1);
    expect((await find(a, "Netflix"))!.lastDate).toBe(due);
  });

  it("rejects bad input", async () => {
    const { a } = await setup();
    await expect(a.recurring.create({ ...yearly, amountCents: 0 })).rejects.toThrow();
    await expect(a.recurring.create({ ...yearly, merchant: "   " })).rejects.toThrow();
    await expect(a.recurring.create({ ...yearly, merchant: "#### 1234" })).rejects.toThrow();
    await expect(a.recurring.create({ ...yearly, nextDate: "2026-02-30" })).rejects.toThrow();
  });

  it("only accepts the user's own account and category", async () => {
    const { a, b, bobAccount } = await setup();
    await expect(a.recurring.create({ ...yearly, accountId: bobAccount.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const bobCategory = (await b.category.list()).flatMap((g) => g.categories)[0]!;
    await expect(a.recurring.create({ ...yearly, categoryId: bobCategory.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("edits an item, and a typed amount settles the price notice", async () => {
    const { a, account, charge, chargeMonthly, find } = await setup();
    await chargeMonthly("Netflix", -1549, 40);
    await a.recurring.scan();
    const netflix = (await find(a, "Netflix"))!;
    await a.recurring.confirm({ id: netflix.id });
    await charge(a, account.id, netflix.nextDate, -1799, "Netflix");
    await a.recurring.scan();
    expect((await find(a, "Netflix"))!.previousAmountCents).toBe(-1549);

    const updated = await a.recurring.update({ id: netflix.id, merchant: "Netflix Premium", kind: "expense", frequency: "monthly", amountCents: 1999, nextDate: addMonthsToDate(today, 1), accountId: account.id, categoryId: null, variable: false });
    expect(updated).toMatchObject({ merchant: "Netflix Premium", expectedAmountCents: -1999, previousAmountCents: null, accountId: account.id });
  });

  it("won't rename an item onto another one", async () => {
    const { a } = await setup();
    await a.recurring.create(yearly);
    const other = await a.recurring.create({ ...yearly, merchant: "Insurance" });
    await expect(a.recurring.update({ id: other.id, ...yearly })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("deletes an item", async () => {
    const { a } = await setup();
    const bill = await a.recurring.create(yearly);
    await a.recurring.delete({ id: bill.id });
    expect(await a.recurring.list()).toEqual([]);
    await expect(a.recurring.delete({ id: bill.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("recurring: other users", () => {
  it("never lets a second user see or change the first user's items", async () => {
    const { a, b, chargeMonthly, find } = await setup();
    await chargeMonthly("Spotify", -1199, 5);
    await a.recurring.scan();
    const item = (await find(a, "Spotify"))!;
    const update = { id: item.id, merchant: "Hacked", kind: "expense", frequency: "monthly", amountCents: 1, nextDate: today, accountId: null, categoryId: null, variable: false } as const;

    expect(await b.recurring.list({ includeDismissed: true })).toEqual([]);
    await expect(b.recurring.confirm({ id: item.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.recurring.dismiss({ id: item.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.recurring.update(update)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.recurring.acknowledgePrice({ id: item.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.recurring.delete({ id: item.id })).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect(await find(a, "Spotify")).toMatchObject({ status: "suggested", merchant: "Spotify" });
  });

  it("scans only the caller's own transactions, so the same merchant is suggested to each separately", async () => {
    const { a, b, chargeMonthly, bobAccount } = await setup();
    await chargeMonthly("Spotify", -1199, 5);
    expect((await b.recurring.scan()).suggested).toBe(0);
    await chargeMonthly("Spotify", -999, 5, 4, b, bobAccount.id);
    expect((await b.recurring.scan()).suggested).toBe(1);
    expect((await a.recurring.scan()).suggested).toBe(1);
    expect((await a.recurring.list())[0]!.expectedAmountCents).toBe(-1199);
    expect((await b.recurring.list())[0]!.expectedAmountCents).toBe(-999);
  });

  it("does not move another user's tracked items when a scan runs", async () => {
    const { a, b, bobAccount, charge, chargeMonthly, find } = await setup();
    await chargeMonthly("Rent", -150_000, 40);
    await a.recurring.scan();
    const rent = (await find(a, "Rent"))!;
    await a.recurring.confirm({ id: rent.id });
    // Bob pays a "Rent" too; Alice's item must not count it.
    await charge(b, bobAccount.id, addDays(rent.nextDate, 1), -150_000, "Rent");
    expect((await b.recurring.scan()).followed).toBe(0);
    expect((await find(a, "Rent"))!.lastDate).toBe(rent.lastDate);
  });
});
