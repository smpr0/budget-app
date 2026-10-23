import { randomBytes } from "node:crypto";

import { eq, plaidItems, type Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { decryptToken } from "./crypto";
import { PlaidApiError, type PlaidAccount, type PlaidConfig, type PlaidGateway, type PlaidTransaction } from "./plaid";
import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

// ---- A fake Plaid -------------------------------------------------------------------------------------------------

type Batch = { added?: PlaidTransaction[]; modified?: PlaidTransaction[]; removed?: string[] };
type Bank = { itemId: string; accounts: PlaidAccount[]; batches: Batch[]; syncError?: Error; accountsError?: Error };

const checking: PlaidAccount = {
  accountId: "acc-checking",
  name: "Plaid Checking",
  officialName: "Plaid Gold Standard Checking",
  mask: "0000",
  type: "depository",
  subtype: "checking",
  currentBalance: 1000,
  currency: "USD",
};
const card: PlaidAccount = {
  accountId: "acc-card",
  name: "Plaid Credit Card",
  officialName: null,
  mask: "3333",
  type: "credit",
  subtype: "credit card",
  currentBalance: 300,
  currency: "USD",
};

const tx = (
  transactionId: string,
  amount: number,
  name: string,
  extra: Partial<PlaidTransaction> = {},
): PlaidTransaction => ({
  transactionId,
  accountId: checking.accountId,
  date: "2026-03-10",
  amount,
  name,
  merchantName: null,
  pending: false,
  ...extra,
});

/** Plaid's account ids are unique across banks; the tests reuse a few names, so each bank gets its own ids. */
const scoped = (bank: Bank, accountId: string) => `${accountId}@${bank.itemId}`;

/** Several fake banks. The test describes each bank's history as batches; the cursor is how many batches were read. */
function createFake() {
  const banks = new Map<string, Bank>(); // by public token
  const byAccessToken = new Map<string, Bank>();
  const removed: string[] = [];
  const log: string[] = [];
  let removeError: Error | null = null;

  const addBank = (bank: Partial<Bank> & { itemId: string }) => {
    const full: Bank = { accounts: [checking], batches: [], ...bank };
    banks.set(`public-${bank.itemId}`, full);
    return { publicToken: `public-${bank.itemId}`, bank: full };
  };

  const gateway: PlaidGateway = {
    async createLinkToken(userId, accessToken) {
      log.push(accessToken ? `update:${userId}:${accessToken}` : `link:${userId}`);
      return "link-sandbox-token";
    },
    async exchangePublicToken(publicToken) {
      const bank = banks.get(publicToken);
      if (!bank) throw new PlaidApiError("INVALID_PUBLIC_TOKEN");
      const accessToken = `access-sandbox-${bank.itemId}-${randomBytes(4).toString("hex")}`;
      byAccessToken.set(accessToken, bank);
      return { accessToken, itemId: bank.itemId };
    },
    async getInstitutionName() {
      return "Test Bank";
    },
    async getAccounts(accessToken) {
      const bank = byAccessToken.get(accessToken)!;
      if (bank.accountsError) throw bank.accountsError;
      return bank.accounts.map((account) => ({ ...account, accountId: scoped(bank, account.accountId) }));
    },
    async syncTransactions(accessToken, cursor) {
      const bank = byAccessToken.get(accessToken)!;
      if (bank.syncError) throw bank.syncError;
      const index = cursor ? Number(cursor) : 0;
      const batch = bank.batches[index];
      if (!batch) return { added: [], modified: [], removed: [], nextCursor: String(index), hasMore: false };
      const scopedTx = (t: PlaidTransaction) => ({ ...t, accountId: scoped(bank, t.accountId) });
      return {
        added: (batch.added ?? []).map(scopedTx),
        modified: (batch.modified ?? []).map(scopedTx),
        removed: batch.removed ?? [],
        nextCursor: String(index + 1),
        hasMore: index + 1 < bank.batches.length,
      };
    },
    async removeItem(accessToken) {
      if (removeError) throw removeError;
      removed.push(accessToken);
    },
  };

  const config: PlaidConfig = { gateway, key: randomBytes(32) };
  return {
    config,
    addBank,
    removed,
    log,
    failRemoveWith: (error: Error | null) => {
      removeError = error;
    },
    accessTokenFor: (itemId: string) => [...byAccessToken.entries()].find(([, bank]) => bank.itemId === itemId)?.[0],
  };
}

/** Two users and a fake bank holding a checking account with a few transactions. */
async function setup(batches: Batch[] = [{ added: [tx("t1", 4.5, "STARBUCKS #12", { merchantName: "Starbucks" }), tx("t2", -2000, "PAYROLL")] }]) {
  const fake = createFake();
  const alice = await createUser(db, "Alice");
  const bob = await createUser(db, "Bob");
  const a = callerFor(db, alice, fake.config);
  const b = callerFor(db, bob, fake.config);
  const itemId = `item-${alice.id}`;
  const { publicToken, bank } = fake.addBank({ itemId, batches });
  return { fake, alice, bob, a, b, itemId, publicToken, bank };
}

const transactionsOf = async (caller: ReturnType<typeof callerFor>) =>
  (await caller.transaction.list({ limit: 100, cursor: 0 })).items;

// ---- Tests --------------------------------------------------------------------------------------------------------

describe("bank sync: access", () => {
  it("rejects signed-out callers", async () => {
    const anon = callerFor(db, null);
    await expect(anon.bank.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.bank.status()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.bank.syncAll()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("says so when bank sync isn't configured, and refuses to do anything", async () => {
    const user = await createUser(db, "No Plaid");
    const caller = callerFor(db, user, null);
    expect(await caller.bank.status()).toEqual({ configured: false, demo: false });
    expect(await caller.bank.list()).toEqual([]);
    await expect(caller.bank.linkToken()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(caller.bank.exchange({ publicToken: "x" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(caller.bank.sync({ id: "x" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(caller.bank.syncAll()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("reports that it is configured and creates a link token for the signed-in user", async () => {
    const { a, alice, fake } = await setup();
    expect(await a.bank.status()).toEqual({ configured: true, demo: false });
    expect(await a.bank.linkToken()).toEqual({ linkToken: "link-sandbox-token" });
    expect(fake.log).toContain(`link:${alice.id}`);
  });
});

describe("bank sync: signing in again", () => {
  it("makes an update-mode link for the person's own connection", async () => {
    const { a, alice, fake, publicToken, itemId } = await setup();
    const { itemId: id } = await a.bank.exchange({ publicToken });
    expect(await a.bank.linkToken({ itemId: id })).toEqual({ linkToken: "link-sandbox-token" });
    expect(fake.log).toContain(`update:${alice.id}:${fake.accessTokenFor(itemId)}`);
  });

  it("won't make an update-mode link for someone else's connection", async () => {
    const { a, b, fake, publicToken } = await setup();
    const { itemId: id } = await a.bank.exchange({ publicToken });
    await expect(b.bank.linkToken({ itemId: id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.bank.linkToken({ itemId: "no-such-item" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fake.log.some((entry) => entry.startsWith("update:"))).toBe(false);
  });
});

describe("bank sync: linking", () => {
  it("stores the access token encrypted and never returns it", async () => {
    const { a, fake, publicToken, itemId } = await setup();
    await a.bank.exchange({ publicToken });

    const accessToken = fake.accessTokenFor(itemId)!;
    const [row] = await db.select().from(plaidItems).where(eq(plaidItems.plaidItemId, itemId));
    expect(row!.accessTokenEncrypted).not.toContain(accessToken);
    expect(row!.accessTokenEncrypted.startsWith("v1:")).toBe(true);
    expect(decryptToken(row!.accessTokenEncrypted, fake.config.key)).toBe(accessToken);

    const listed = JSON.stringify(await a.bank.list());
    expect(listed).not.toContain(accessToken);
    expect(listed).not.toContain(row!.accessTokenEncrypted);
    expect(listed).not.toContain("accessToken");
  });

  it("creates the accounts and transactions, with the bank's name and signs flipped", async () => {
    const { a, publicToken } = await setup();
    const result = await a.bank.exchange({ publicToken });
    expect(result.synced).toBe(true);

    const [connection] = await a.bank.list();
    expect(connection).toMatchObject({ institutionName: "Test Bank", status: "ok" });
    expect(connection!.lastSyncedAt).toBeInstanceOf(Date);
    expect(connection!.accounts).toHaveLength(1);
    expect(connection!.accounts[0]).toMatchObject({ name: "Plaid Checking", type: "checking", mask: "0000" });

    const items = await transactionsOf(a);
    expect(items).toHaveLength(2);
    const coffee = items.find((t) => t.merchant === "Starbucks")!;
    expect(coffee.amountCents).toBe(-450); // Plaid's +4.50 is money out
    expect(coffee.date).toBe("2026-03-10");
    expect(items.find((t) => t.merchant === "PAYROLL")!.amountCents).toBe(200_000);
  });

  it("makes the account balance equal the bank's", async () => {
    const { a, publicToken } = await setup();
    await a.bank.exchange({ publicToken });
    const { items } = await a.account.list();
    expect(items[0]!.balanceCents).toBe(100_000);
  });

  it("stores credit cards and loans as negative balances", async () => {
    const fake = createFake();
    const user = await createUser(db, "Card holder");
    const caller = callerFor(db, user, fake.config);
    const { publicToken } = fake.addBank({
      itemId: `item-${user.id}`,
      accounts: [checking, card],
      batches: [{ added: [tx("c1", 50, "Gas", { accountId: card.accountId })] }],
    });
    await caller.bank.exchange({ publicToken });

    const { items, summary } = await caller.account.list();
    const visa = items.find((account) => account.type === "credit_card")!;
    expect(visa.balanceCents).toBe(-30_000);
    expect(summary.liabilitiesCents).toBe(-30_000);
  });

  it("keeps the connection when the first sync fails, so Sync now can retry", async () => {
    const { a, publicToken, bank } = await setup();
    bank.syncError = new PlaidApiError("INTERNAL_SERVER_ERROR");
    expect(await a.bank.exchange({ publicToken })).toMatchObject({ synced: false });
    const [connection] = await a.bank.list();
    expect(connection).toBeDefined();

    bank.syncError = undefined;
    await a.bank.sync({ id: connection!.id });
    expect(await transactionsOf(a)).toHaveLength(2);
  });

  it("rejects a public token Plaid doesn't know", async () => {
    const { a } = await setup();
    await expect(a.bank.exchange({ publicToken: "public-unknown" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("links the same bank again without duplicating it or its data", async () => {
    const { a, publicToken } = await setup();
    await a.bank.exchange({ publicToken });
    await a.bank.exchange({ publicToken });
    expect(await a.bank.list()).toHaveLength(1);
    expect(await transactionsOf(a)).toHaveLength(2);
    expect((await a.account.list()).items).toHaveLength(1);
  });
});

describe("bank sync: syncing", () => {
  it("changes nothing when run again with no new data", async () => {
    const { a, publicToken } = await setup();
    const { itemId } = await a.bank.exchange({ publicToken });
    const again = await a.bank.sync({ id: itemId });
    expect(again).toEqual({ added: 0, modified: 0, removed: 0 });
    expect(await transactionsOf(a)).toHaveLength(2);
    expect((await a.account.list()).items[0]!.balanceCents).toBe(100_000);
  });

  it("adds, modifies and removes as the bank reports", async () => {
    const { a, publicToken, bank } = await setup();
    const { itemId } = await a.bank.exchange({ publicToken });

    bank.batches.push({
      added: [tx("t3", 12.34, "Target")],
      modified: [tx("t1", 5.5, "STARBUCKS #12", { merchantName: "Starbucks", date: "2026-03-11" })],
      removed: ["t2"],
    });
    bank.accounts = [{ ...checking, currentBalance: 980 }];
    expect(await a.bank.sync({ id: itemId })).toEqual({ added: 1, modified: 1, removed: 1 });

    const items = await transactionsOf(a);
    expect(items.map((t) => t.merchant).sort()).toEqual(["Starbucks", "Target"]);
    expect(items.find((t) => t.merchant === "Starbucks")).toMatchObject({ amountCents: -550, date: "2026-03-11" });
    expect((await a.account.list()).items[0]!.balanceCents).toBe(98_000);
  });

  it("keeps the person's category and notes when the bank modifies a transaction", async () => {
    const { a, publicToken, bank } = await setup();
    const { itemId } = await a.bank.exchange({ publicToken });
    const dining = (await a.category.list()).flatMap((g) => g.categories).find((c) => c.name === "Coffee shops")!;

    const before = (await transactionsOf(a)).find((t) => t.merchant === "Starbucks")!;
    await a.transaction.update({
      id: before.id,
      accountId: before.accountId,
      categoryId: dining.id,
      date: before.date,
      amountCents: before.amountCents,
      merchant: before.merchant,
      notes: "team lunch",
    });

    bank.batches.push({ modified: [tx("t1", 6, "STARBUCKS #12", { merchantName: "Starbucks" })] });
    await a.bank.sync({ id: itemId });

    const after = (await transactionsOf(a)).find((t) => t.merchant === "Starbucks")!;
    expect(after).toMatchObject({ amountCents: -600, categoryId: dining.id, notes: "team lunch" });
  });

  it("categorises new transactions with the person's rules", async () => {
    const fake = createFake();
    const user = await createUser(db, "Rules");
    const caller = callerFor(db, user, fake.config);
    const dining = (await caller.category.list()).flatMap((g) => g.categories).find((c) => c.name === "Coffee shops")!;
    await caller.rule.create({
      merchantMatch: "contains",
      merchantValue: "starbucks",
      direction: null,
      minAmountCents: null,
      maxAmountCents: null,
      categoryId: dining.id,
    });
    const { publicToken } = fake.addBank({
      itemId: `item-${user.id}`,
      batches: [{ added: [tx("r1", 4.5, "STARBUCKS #1"), tx("r2", 9, "Hardware store")] }],
    });
    await caller.bank.exchange({ publicToken });

    const items = await transactionsOf(caller);
    expect(items.find((t) => t.merchant === "STARBUCKS #1")!.categoryId).toBe(dining.id);
    expect(items.find((t) => t.merchant === "Hardware store")!.categoryId).toBeNull();
  });

  it("skips pending transactions, then takes the settled one when it posts", async () => {
    const { a, publicToken, bank } = await setup([{ added: [tx("p1", 20, "Cafe", { pending: true }), tx("t1", 4.5, "Coffee")] }]);
    const { itemId } = await a.bank.exchange({ publicToken });
    expect((await transactionsOf(a)).map((t) => t.merchant)).toEqual(["Coffee"]);

    bank.batches.push({ removed: ["p1"], added: [tx("p1-posted", 20, "Cafe")] });
    await a.bank.sync({ id: itemId });
    expect((await transactionsOf(a)).map((t) => t.merchant).sort()).toEqual(["Cafe", "Coffee"]);
  });

  it("reads every page of a long history", async () => {
    const many = Array.from({ length: 500 }, (_, i) => tx(`m${i}`, 1 + (i % 9), `Shop ${i}`, { date: "2026-02-01" }));
    const { a, publicToken } = await setup([
      { added: many.slice(0, 200) },
      { added: many.slice(200, 400) },
      { added: many.slice(400) },
    ]);
    await a.bank.exchange({ publicToken });
    expect((await a.transaction.list({ limit: 100, cursor: 0 })).nextCursor).toBe(100);
    expect(await a.account.list().then(({ items }) => items[0]!.transactionCount)).toBe(500);
  });

  it("ignores accounts that aren't in US dollars", async () => {
    const fake = createFake();
    const user = await createUser(db, "Abroad");
    const caller = callerFor(db, user, fake.config);
    const euro: PlaidAccount = { ...checking, accountId: "acc-eur", currency: "EUR" };
    const { publicToken } = fake.addBank({
      itemId: `item-${user.id}`,
      accounts: [checking, euro],
      batches: [{ added: [tx("e1", 10, "Cafe", { accountId: "acc-eur" }), tx("u1", 3, "Bus")] }],
    });
    await caller.bank.exchange({ publicToken });
    expect((await caller.account.list()).items).toHaveLength(1);
    expect((await transactionsOf(caller)).map((t) => t.merchant)).toEqual(["Bus"]);
  });

  it("marks the connection when the bank needs a new sign-in, and recovers afterwards", async () => {
    const { a, publicToken, bank } = await setup();
    const { itemId } = await a.bank.exchange({ publicToken });

    bank.syncError = new PlaidApiError("ITEM_LOGIN_REQUIRED");
    await expect(a.bank.sync({ id: itemId })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect((await a.bank.list())[0]!.status).toBe("login_required");

    bank.syncError = undefined;
    await a.bank.sync({ id: itemId });
    expect((await a.bank.list())[0]!.status).toBe("ok");
  });

  it("never puts tokens or bank details into an error message", async () => {
    const { a, publicToken, bank, fake, itemId } = await setup();
    const { itemId: id } = await a.bank.exchange({ publicToken });
    const secret = fake.accessTokenFor(itemId)!;

    bank.syncError = new Error(`request failed for ${secret} account 1234567890`);
    const error = await a.bank.sync({ id }).catch((e: Error) => e);
    expect((error as Error).message).not.toContain(secret);
    expect((error as Error).message).not.toContain("1234567890");

    bank.syncError = new PlaidApiError("RATE_LIMIT_EXCEEDED");
    await expect(a.bank.sync({ id })).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect((await a.bank.list())[0]!.status).toBe("error");
  });

  it("syncs every connection and carries on when one fails", async () => {
    const { a, alice, fake, publicToken } = await setup();
    await a.bank.exchange({ publicToken });
    const second = fake.addBank({
      itemId: `item-2-${alice.id}`,
      accounts: [{ ...checking, accountId: "acc-second" }],
      batches: [{ added: [tx("s1", 7, "Second bank", { accountId: "acc-second" })] }],
    });
    await a.bank.exchange({ publicToken: second.publicToken });
    second.bank.syncError = new PlaidApiError("ITEM_LOGIN_REQUIRED");

    const { results } = await a.bank.syncAll();
    expect(results).toHaveLength(2);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)!.error).toContain("sign in again");
  });
});

describe("bank sync: disconnecting", () => {
  it("keeps the accounts and transactions as ordinary ones", async () => {
    const { a, publicToken, fake } = await setup();
    const { itemId } = await a.bank.exchange({ publicToken });
    await a.bank.remove({ id: itemId });

    expect(fake.removed).toHaveLength(1);
    expect(await a.bank.list()).toEqual([]);
    const { items } = await a.account.list();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ plaidItemId: null, plaidAccountId: null, balanceCents: 100_000 });
    expect(await transactionsOf(a)).toHaveLength(2);
    await expect(a.bank.sync({ id: itemId })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("keeps the connection if the bank can't be told, and accepts an already-gone item", async () => {
    const { a, publicToken, fake } = await setup();
    const { itemId } = await a.bank.exchange({ publicToken });

    fake.failRemoveWith(new PlaidApiError("INTERNAL_SERVER_ERROR"));
    await expect(a.bank.remove({ id: itemId })).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(await a.bank.list()).toHaveLength(1);

    fake.failRemoveWith(new PlaidApiError("ITEM_NOT_FOUND"));
    await a.bank.remove({ id: itemId });
    expect(await a.bank.list()).toEqual([]);
  });
});

describe("bank sync: other users", () => {
  it("never lets a second user see, sync or disconnect the first user's bank", async () => {
    const { a, b, publicToken, fake } = await setup();
    const { itemId } = await a.bank.exchange({ publicToken });

    expect(await b.bank.list()).toEqual([]);
    await expect(b.bank.sync({ id: itemId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.bank.remove({ id: itemId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await b.bank.syncAll()).results).toEqual([]);

    // Alice's connection and data are untouched.
    expect(fake.removed).toHaveLength(0);
    expect(await a.bank.list()).toHaveLength(1);
    expect(await transactionsOf(a)).toHaveLength(2);
    expect(await transactionsOf(b)).toEqual([]);
    expect((await b.account.list()).items).toEqual([]);
  });

  it("refuses to attach a bank connection that already belongs to someone else", async () => {
    const { a, b, publicToken } = await setup();
    await a.bank.exchange({ publicToken });
    await expect(b.bank.exchange({ publicToken })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await b.bank.list()).toEqual([]);
  });
});
