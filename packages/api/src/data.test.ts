import { randomBytes } from "node:crypto";

import { accounts, eq, plaidItems, recurringItems, transactionSplits, transactions, user as userTable, type Database } from "@budget/db";
import { unzipSync, strFromU8 } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";

import { encryptToken } from "./crypto";
import { PlaidApiError, type PlaidConfig, type PlaidGateway } from "./plaid";
import { callerFor, createTestDb, createUser, TEST_PASSWORD } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

const files = (zipBase64: string) => {
  const entries = unzipSync(new Uint8Array(Buffer.from(zipBase64, "base64")));
  return Object.fromEntries(Object.entries(entries).map(([name, bytes]) => [name, strFromU8(bytes)]));
};

/** A Plaid that only knows how to revoke a connection, and remembers which ones it was asked to. */
function revokingPlaid(failWith?: Error) {
  const revoked: string[] = [];
  const key = randomBytes(32);
  const gateway = {
    async removeItem(accessToken: string) {
      if (failWith) throw failWith;
      revoked.push(accessToken);
    },
  } as unknown as PlaidGateway;
  const config: PlaidConfig = { gateway, key };
  return { config, revoked, key };
}

async function setup(name = "Exporter") {
  const owner = await createUser(db, name);
  const caller = callerFor(db, owner);
  const checking = await caller.account.create({ name: "Checking", type: "checking", institution: "Test Bank", openingBalanceCents: 100_000 });
  const savings = await caller.account.create({ name: "Savings", type: "savings", institution: null, openingBalanceCents: 0 });
  const categories = (await caller.category.list()).flatMap((group) => group.categories);
  const groceries = categories.find((category) => category.name === "Groceries")!;
  return { owner, caller, checking, savings, groceries };
}

describe("data export", () => {
  it("rejects signed-out callers", async () => {
    await expect(callerFor(db, null).data.export({ password: TEST_PASSWORD })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(callerFor(db, null).data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: "a@b.c" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("needs the password", async () => {
    const { caller } = await setup();
    await expect(caller.data.export({ password: "nope" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("exports every kind of data as CSV files in a zip", async () => {
    const { caller, checking, savings, groceries } = await setup();
    const tx = await caller.transaction.create({ accountId: checking.id, categoryId: groceries.id, date: "2026-03-05", amountCents: -4_550, merchant: "Market", notes: "weekly" });
    await caller.transfer.create({ fromAccountId: checking.id, toAccountId: savings.id, date: "2026-03-06", amountCents: 20_000, notes: null });
    await caller.budget.set({ categoryId: groceries.id, month: "2026-03", amountCents: 50_000, rollover: true });
    await caller.rule.create({ merchantMatch: "contains", merchantValue: "market", direction: null, minAmountCents: null, maxAmountCents: null, categoryId: groceries.id });
    await caller.goal.create({ name: "Trip", targetCents: 300_000, targetDate: null, plannedMonthlyCents: null, manualCents: 1_000, links: [{ accountId: savings.id, shareBps: 5_000 }] });
    await db.insert(transactionSplits).values({ userId: tx.userId, householdId: tx.householdId, transactionId: tx.id, categoryId: groceries.id, amountCents: -4_550, sortOrder: 0 });

    const result = await caller.data.export({ password: TEST_PASSWORD });
    expect(result.filename).toMatch(/^fire-export-\d{4}-\d{2}-\d{2}\.zip$/);
    const out = files(result.base64);

    expect(Object.keys(out).sort()).toEqual(
      [
        "README.txt",
        "accounts.csv",
        "balance-history.csv",
        "bank-connections.csv",
        "budgets.csv",
        "categories.csv",
        "goal-accounts.csv",
        "goal-allocations.csv",
        "debt-settings.csv",
        "goals.csv",
        "recurring.csv",
        "rules.csv",
        "splits.csv",
        "transactions.csv",
      ].sort(),
    );
    expect(out["accounts.csv"]).toContain("Checking,checking,Test Bank");
    expect(out["accounts.csv"]).toContain("1000.00,");
    expect(out["transactions.csv"]).toContain("2026-03-05,Checking,Market,-45.50,Groceries,weekly,no,yes,no");
    expect(out["transactions.csv"]).toContain("Transfer");
    expect(out["splits.csv"]).toContain("2026-03-05,Checking,Market,Groceries,-45.50");
    expect(out["budgets.csv"]).toContain("2026-03-01,Groceries,500.00,yes");
    expect(out["rules.csv"]).toContain("contains,market");
    expect(out["goals.csv"]).toContain("Trip,savings,3000.00");
    expect(out["goal-accounts.csv"]).toContain("Trip,Savings,50");
    expect(out["categories.csv"]).toContain("Groceries");
    // Month-end balances run from the first transaction month to now: checking is 1000 - 45.50 - 200 = 754.50.
    expect(out["balance-history.csv"]).toContain("2026-03,Checking,754.50");
    expect(out["balance-history.csv"]).toContain("2026-03,Savings,200.00");
  });

  it("neutralises text a spreadsheet would run as a formula", async () => {
    const { caller, checking } = await setup();
    await caller.transaction.create({ accountId: checking.id, categoryId: null, date: "2026-03-05", amountCents: -100, merchant: '=HYPERLINK("http://evil.test","pay")', notes: "@SUM(1)" });
    const out = files((await caller.data.export({ password: TEST_PASSWORD })).base64);
    expect(out["transactions.csv"]).toContain(`"'=HYPERLINK(""http://evil.test"",""pay"")"`);
    expect(out["transactions.csv"]).toContain("'@SUM(1)");
    // The amount is still a plain negative number.
    expect(out["transactions.csv"]).toContain(",-1.00,");
  });

  it("includes recurring items and bank connections by name, but never a token", async () => {
    const { owner, caller, checking } = await setup();
    const secretToken = "access-sandbox-SUPER-SECRET-TOKEN";
    const key = randomBytes(32);
    await db.insert(plaidItems).values({
      userId: owner.id,
      plaidItemId: `item-${owner.id}`,
      accessTokenEncrypted: encryptToken(secretToken, key),
      institutionName: "First Test Bank",
      cursor: "cursor-123",
    });
    await db.insert(recurringItems).values({
      userId: owner.id,
      householdId: owner.householdId,
      merchantKey: "netflix",
      merchant: "Netflix",
      kind: "expense",
      frequency: "monthly",
      expectedAmountCents: -1_599,
      nextDate: "2026-04-01",
      accountId: checking.id,
      status: "confirmed",
    });

    const out = files((await caller.data.export({ password: TEST_PASSWORD })).base64);
    expect(out["bank-connections.csv"]).toContain("First Test Bank,ok");
    expect(out["recurring.csv"]).toContain("Netflix,expense,monthly,-15.99");
    const everything = Object.values(out).join("\n");
    expect(everything).not.toContain(secretToken);
    expect(everything).not.toContain("cursor-123");
    expect(everything).not.toContain("v1:");
  });

  it("exports only the caller's own rows", async () => {
    const a = await setup("Alice");
    const b = await setup("Bob");
    await a.caller.transaction.create({ accountId: a.checking.id, categoryId: null, date: "2026-03-05", amountCents: -100, merchant: "AliceOnlyShop", notes: null });
    await b.caller.transaction.create({ accountId: b.checking.id, categoryId: null, date: "2026-03-05", amountCents: -100, merchant: "BobOnlyShop", notes: null });

    const aliceOut = Object.values(files((await a.caller.data.export({ password: TEST_PASSWORD })).base64)).join("\n");
    expect(aliceOut).toContain("AliceOnlyShop");
    expect(aliceOut).not.toContain("BobOnlyShop");
  });

  it("gives a person with no data a valid, mostly empty export", async () => {
    const empty = callerFor(db, await createUser(db, "Empty"));
    const out = files((await empty.data.export({ password: TEST_PASSWORD })).base64);
    // (Decoding the bytes drops the byte-order mark that the file starts with so Excel reads it as UTF-8.)
    expect(out["transactions.csv"]).toBe("Date,Account,Merchant,Amount,Category,Notes,Transfer,Split,From a bank\r\n");
  });
});

describe("delete account", () => {
  it("needs the email typed back", async () => {
    const { caller } = await setup();
    await expect(caller.data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: "someone@else.test" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("needs the password, and deletes nothing without it", async () => {
    const { owner, caller } = await setup();
    await expect(caller.data.deleteAccount({ password: "wrong", confirmEmail: owner.email })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await db.select().from(userTable).where(eq(userTable.id, owner.id))).toHaveLength(1);
  });

  it("deletes the user and all of their rows, and leaves everyone else's alone", async () => {
    const a = await setup("Leaver");
    const b = await setup("Stayer");
    await a.caller.transaction.create({ accountId: a.checking.id, categoryId: a.groceries.id, date: "2026-03-05", amountCents: -100, merchant: "Gone", notes: null });
    await b.caller.transaction.create({ accountId: b.checking.id, categoryId: b.groceries.id, date: "2026-03-05", amountCents: -100, merchant: "Kept", notes: null });

    // Typed in a different case: the email match ignores case.
    await expect(a.caller.data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: a.owner.email.toUpperCase() })).resolves.toEqual({ deleted: true });

    expect(await db.select().from(userTable).where(eq(userTable.id, a.owner.id))).toHaveLength(0);
    expect(await db.select().from(accounts).where(eq(accounts.userId, a.owner.id))).toHaveLength(0);
    expect(await db.select().from(transactions).where(eq(transactions.userId, a.owner.id))).toHaveLength(0);
    expect(await db.select().from(accounts).where(eq(accounts.userId, b.owner.id))).toHaveLength(2);
    expect(await db.select().from(transactions).where(eq(transactions.userId, b.owner.id))).toHaveLength(1);
  });

  it("revokes every bank connection at Plaid before deleting", async () => {
    const owner = await createUser(db, "Banked");
    const fake = revokingPlaid();
    for (const n of [1, 2]) {
      await db.insert(plaidItems).values({
        userId: owner.id,
        plaidItemId: `item-${owner.id}-${n}`,
        accessTokenEncrypted: encryptToken(`access-token-${n}`, fake.key),
      });
    }
    const caller = callerFor(db, owner, fake.config);
    await caller.data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: owner.email });

    expect(fake.revoked.sort()).toEqual(["access-token-1", "access-token-2"]);
    expect(await db.select().from(plaidItems).where(eq(plaidItems.userId, owner.id))).toHaveLength(0);
    expect(await db.select().from(userTable).where(eq(userTable.id, owner.id))).toHaveLength(0);
  });

  it("deletes nothing when a bank can't be revoked", async () => {
    const owner = await createUser(db, "Stuck");
    const fake = revokingPlaid(new Error("Couldn't reach Plaid"));
    await db.insert(plaidItems).values({ userId: owner.id, plaidItemId: `item-${owner.id}`, accessTokenEncrypted: encryptToken("access-token", fake.key) });
    const caller = callerFor(db, owner, fake.config);

    await expect(caller.data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: owner.email })).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(await db.select().from(userTable).where(eq(userTable.id, owner.id))).toHaveLength(1);
    expect(await db.select().from(plaidItems).where(eq(plaidItems.userId, owner.id))).toHaveLength(1);
  });

  it("treats a connection Plaid no longer knows as already revoked", async () => {
    const owner = await createUser(db, "Gone at Plaid");
    const fake = revokingPlaid(new PlaidApiError("ITEM_NOT_FOUND"));
    await db.insert(plaidItems).values({ userId: owner.id, plaidItemId: `item-${owner.id}`, accessTokenEncrypted: encryptToken("access-token", fake.key) });
    const caller = callerFor(db, owner, fake.config);

    await expect(caller.data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: owner.email })).resolves.toEqual({ deleted: true });
  });

  it("refuses when there are bank connections but bank sync is off, rather than leaving them live", async () => {
    const owner = await createUser(db, "No keys");
    await db.insert(plaidItems).values({ userId: owner.id, plaidItemId: `item-${owner.id}`, accessTokenEncrypted: encryptToken("access-token", randomBytes(32)) });
    const caller = callerFor(db, owner, null);

    await expect(caller.data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: owner.email })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(await db.select().from(userTable).where(eq(userTable.id, owner.id))).toHaveLength(1);
  });
});
