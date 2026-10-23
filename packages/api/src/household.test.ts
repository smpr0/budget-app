import { addMonths, monthOf, toUtcDateString } from "@budget/core";
import { accounts, eq, householdInvites, householdMembers, households, transactions, user as userTable, type Database } from "@budget/db";
import { strFromU8, unzipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";

import { createOutbox } from "@budget/email";

import { hashInviteToken } from "./households";
import { callerFor, createTestDb, createUser, TEST_PASSWORD } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

type Person = Awaited<ReturnType<typeof createUser>> & { caller: ReturnType<typeof callerFor> };

async function person(name: string): Promise<Person> {
  const user = await createUser(db, name);
  return { ...user, caller: callerFor(db, user) };
}

/** Alice owns a household with a checking account and a grocery purchase. */
async function household() {
  const alice = await person("Alice");
  const checking = await alice.caller.account.create({ name: "Joint checking", type: "checking", institution: null, openingBalanceCents: 100_000 });
  const groceries = (await alice.caller.category.list()).flatMap((group) => group.categories).find((category) => category.name === "Groceries")!;
  const today = toUtcDateString(new Date());
  await alice.caller.transaction.create({ accountId: checking.id, categoryId: groceries.id, date: today, amountCents: -4_000, merchant: "Market", notes: null });
  return { alice, checking, groceries, today };
}

/** A fresh account follows an invite link from `owner` and joins their household. */
async function joinWithInvite(owner: Person, name: string) {
  const joiner = await person(name);
  const { token } = await owner.caller.household.createInvite();
  await joiner.caller.household.join({ token });
  return joiner;
}

const membersOf = (householdId: string) => db.select().from(householdMembers).where(eq(householdMembers.householdId, householdId));

describe("household: invites and joining", () => {
  it("shows members to everyone, and invite links only to the owner", async () => {
    const { alice } = await household();
    const bob = await joinWithInvite(alice, "Bob");
    await alice.caller.household.createInvite();

    const ownerView = await alice.caller.household.get();
    expect(ownerView).toMatchObject({ isOwner: true, maxMembers: 5 });
    expect(ownerView.members.map((m) => [m.name, m.role, m.isYou])).toEqual([["Alice", "owner", true], ["Bob", "member", false]]);
    expect(ownerView.invites).toHaveLength(1);

    const memberView = await bob.caller.household.get();
    expect(memberView).toMatchObject({ isOwner: false, id: ownerView.id });
    expect(memberView.invites).toEqual([]);
  });

  it("only the owner can invite, rename, revoke, remove and hand over", async () => {
    const { alice } = await household();
    const bob = await joinWithInvite(alice, "Bob");
    const { id } = await alice.caller.household.createInvite();
    for (const call of [
      () => bob.caller.household.createInvite(),
      () => bob.caller.household.rename({ name: "Mine" }),
      () => bob.caller.household.revokeInvite({ id }),
      () => bob.caller.household.removeMember({ userId: alice.id }),
      () => bob.caller.household.transferOwnership({ userId: alice.id }),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await alice.caller.household.rename({ name: "The Does" });
    expect((await bob.caller.household.get()).name).toBe("The Does");
  });

  it("stores only a hash of the invite token, and expires it in seven days", async () => {
    const { alice } = await household();
    const { id, token, expiresAt } = await alice.caller.household.createInvite();
    const [row] = await db.select().from(householdInvites).where(eq(householdInvites.id, id));
    expect(row!.tokenHash).toBe(hashInviteToken(token));
    expect(row!.tokenHash).not.toContain(token);
    expect(Math.round((expiresAt.getTime() - Date.now()) / 86_400_000)).toBe(7);
  });

  it("allows five open invite links at a time", async () => {
    const { alice } = await household();
    for (let i = 0; i < 5; i++) await alice.caller.household.createInvite();
    await expect(alice.caller.household.createInvite()).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("previews a valid link, and says nothing about one that isn't", async () => {
    const { alice } = await household();
    const stranger = await person("Carol");
    const { token } = await alice.caller.household.createInvite();

    expect(await stranger.caller.household.previewInvite({ token })).toEqual({ householdName: "Alice's household", ownerName: "Alice", canJoin: true, problems: [] });
    await expect(stranger.caller.household.previewInvite({ token: "x".repeat(43) })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects revoked, expired and used links the same way", async () => {
    const { alice } = await household();
    const joiner = await person("Dan");

    const revoked = await alice.caller.household.createInvite();
    await alice.caller.household.revokeInvite({ id: revoked.id });
    const expired = await alice.caller.household.createInvite();
    await db.update(householdInvites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(householdInvites.id, expired.id));
    const used = await alice.caller.household.createInvite();
    await (await person("Eve")).caller.household.join({ token: used.token });

    for (const { token } of [revoked, expired, used]) {
      await expect(joiner.caller.household.previewInvite({ token })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(joiner.caller.household.join({ token })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect((await alice.caller.household.get()).invites).toEqual([]);
  });

  it("moves a fresh account into the household and removes its own empty one", async () => {
    const { alice, checking } = await household();
    const bob = await person("Bob");
    const bobsOwn = bob.householdId;
    expect((await bob.caller.account.list()).items).toEqual([]);

    const { token } = await alice.caller.household.createInvite();
    await bob.caller.household.join({ token });

    expect((await bob.caller.account.list()).items.map((a) => a.id)).toEqual([checking.id]);
    expect(await db.select().from(households).where(eq(households.id, bobsOwn))).toEqual([]);
    expect((await membersOf(alice.householdId)).map((m) => m.role).sort()).toEqual(["member", "owner"]);
    // The household's categories are the ones he sees.
    const bobCategories = (await bob.caller.category.list()).flatMap((group) => group.categories).map((c) => c.id);
    const aliceCategories = (await alice.caller.category.list()).flatMap((group) => group.categories).map((c) => c.id);
    expect(bobCategories.sort()).toEqual(aliceCategories.sort());
  });

  it("lets a link be used only once, even when two people use it at the same moment", async () => {
    const { alice } = await household();
    const [x, y] = await Promise.all([person("Xena"), person("Yuri")]);
    const { token } = await alice.caller.household.createInvite();
    const results = await Promise.allSettled([x.caller.household.join({ token }), y.caller.household.join({ token })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await membersOf(alice.householdId)).toHaveLength(2);
  });

  it("won't merge: an account with data can't join, and says what it has", async () => {
    const { alice } = await household();
    const bob = await person("Bob");
    await bob.caller.account.create({ name: "Mine", type: "checking", institution: null, openingBalanceCents: 0 });
    const { token } = await alice.caller.household.createInvite();

    const preview = await bob.caller.household.previewInvite({ token });
    expect(preview.canJoin).toBe(false);
    expect(preview.problems.join(" ")).toContain("accounts");
    await expect(bob.caller.household.join({ token })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await membersOf(alice.householdId)).toHaveLength(1);
  });

  it("holds at most five people", async () => {
    const { alice } = await household();
    for (const name of ["B", "C", "D", "E"]) await joinWithInvite(alice, name);
    expect(await membersOf(alice.householdId)).toHaveLength(5);

    await expect(alice.caller.household.createInvite()).rejects.toMatchObject({ code: "BAD_REQUEST" });
    // A link made before it filled up can't push it past five either.
    const sixth = await person("F");
    const early = await db.insert(householdInvites).values({ householdId: alice.householdId, tokenHash: hashInviteToken("early".repeat(10)), createdBy: alice.id, expiresAt: new Date(Date.now() + 86_400_000) }).returning();
    expect(early).toHaveLength(1);
    await expect(sixth.caller.household.join({ token: "early".repeat(10) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("won't take someone who already shares a household", async () => {
    const { alice } = await household();
    const bob = await joinWithInvite(alice, "Bob");
    const other = await person("Other owner");
    const { token } = await other.caller.household.createInvite();
    await expect(bob.caller.household.join({ token })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("household: leaving, removing, handing over", () => {
  /** Alice and Bob share; Bob owns a savings account with a purchase, and a goal links to it. */
  async function shared() {
    const base = await household();
    const bob = await joinWithInvite(base.alice, "Bob");
    const savings = await bob.caller.account.create({ name: "Bob savings", type: "savings", institution: null, openingBalanceCents: 50_000 });
    // A category Bob made himself (in the shared household) is copied to his new one if he leaves.
    const food = (await bob.caller.category.list()).find((group) => group.name === "Food & dining")!;
    const dining = await bob.caller.category.create({ groupId: food.id, name: "Date nights" });
    await bob.caller.transaction.create({ accountId: savings.id, categoryId: dining.id, date: base.today, amountCents: -2_500, merchant: "Bobs Diner", notes: null });
    await base.alice.caller.goal.create({ name: "Trip", targetCents: 100_000, targetDate: null, plannedMonthlyCents: null, manualCents: 0, links: [{ accountId: savings.id, shareBps: 5_000 }] });
    return { ...base, bob, savings, dining };
  }

  it("a member who leaves keeps their own accounts and transactions, in a household of their own", async () => {
    const { alice, bob, savings, checking } = await shared();
    const { householdId } = await bob.caller.household.leave();
    expect(householdId).not.toBe(alice.householdId);

    // Bob has his savings account, with its purchase and a category to match; nothing of Alice's.
    expect((await bob.caller.account.list()).items.map((a) => a.id)).toEqual([savings.id]);
    const bobsTransactions = (await bob.caller.transaction.list({ limit: 50, cursor: 0 })).items;
    expect(bobsTransactions.map((t) => [t.merchant, t.categoryName])).toEqual([["Bobs Diner", "Date nights"]]);
    expect(await bob.caller.goal.list()).toEqual([]);

    // Alice keeps the shared account and what Bob added there; Bob's account and its link to her goal are gone.
    expect((await alice.caller.account.list()).items.map((a) => a.id)).toEqual([checking.id]);
    expect((await alice.caller.transaction.list({ limit: 50, cursor: 0 })).items.map((t) => t.merchant)).toEqual(["Market"]);
    const goal = (await alice.caller.goal.list())[0]!;
    expect(goal.links).toEqual([]);
    expect(await membersOf(alice.householdId)).toHaveLength(1);
  });

  it("the owner can't leave while others remain, and a lone person has nothing to leave", async () => {
    const { alice, bob } = await shared();
    await expect(alice.caller.household.leave()).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await bob.caller.household.leave();
    await expect(alice.caller.household.leave()).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("the owner can remove a member, who keeps their own data; nobody can remove a stranger or themselves", async () => {
    const { alice, bob, savings } = await shared();
    const stranger = await person("Stranger");
    await expect(alice.caller.household.removeMember({ userId: stranger.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(alice.caller.household.removeMember({ userId: alice.id })).rejects.toMatchObject({ code: "NOT_FOUND" });

    await alice.caller.household.removeMember({ userId: bob.id });
    expect((await bob.caller.account.list()).items.map((a) => a.id)).toEqual([savings.id]);
    expect((await alice.caller.household.get()).members).toHaveLength(1);
  });

  it("handing over ownership swaps the roles", async () => {
    const { alice, bob } = await shared();
    await alice.caller.household.transferOwnership({ userId: bob.id });
    expect((await bob.caller.household.get()).isOwner).toBe(true);
    expect((await alice.caller.household.get()).isOwner).toBe(false);
    await expect(alice.caller.household.createInvite()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await bob.caller.household.createInvite();
    const [row] = await db.select().from(households).where(eq(households.id, alice.householdId));
    expect(row!.ownerId).toBe(bob.id);
    // And now Alice may leave.
    await alice.caller.household.leave();
  });

  it("deleting an account: an owner with company must hand over first; a member takes nothing of the others' down", async () => {
    const { alice, bob, checking } = await shared();
    await expect(alice.caller.data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: alice.email })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(await db.select().from(userTable).where(eq(userTable.id, alice.id))).toHaveLength(1);

    await bob.caller.data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: bob.email });
    expect(await db.select().from(userTable).where(eq(userTable.id, bob.id))).toHaveLength(0);
    // Everything of Alice's, including what Bob added to her account, is still there.
    expect((await alice.caller.account.list()).items.map((a) => a.id)).toEqual([checking.id]);
    expect((await alice.caller.transaction.list({ limit: 50, cursor: 0 })).items.map((t) => t.merchant)).toEqual(["Market"]);
    expect(await membersOf(alice.householdId)).toHaveLength(1);
  });

  it("only an account's owner or the household owner can delete it", async () => {
    const { alice, bob, checking, savings } = await shared();
    await expect(bob.caller.account.delete({ id: checking.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await alice.caller.account.delete({ id: savings.id });
    expect((await bob.caller.account.list()).items.map((a) => a.id)).toEqual([checking.id]);
  });
});

describe("household: private accounts", () => {
  /** Alice and Bob share; Bob's savings account is private and holds a purchase and four monthly gym charges. */
  async function withPrivate() {
    const base = await household();
    const bob = await joinWithInvite(base.alice, "Bob");
    const vault = await bob.caller.account.create({ name: "Bob vault", type: "savings", institution: null, openingBalanceCents: 777_000 });
    const groceries = (await bob.caller.category.list()).flatMap((group) => group.categories).find((category) => category.name === "Groceries")!;
    const secret = await bob.caller.transaction.create({ accountId: vault.id, categoryId: groceries.id, date: base.today, amountCents: -5_000, merchant: "SecretShop", notes: null });
    for (let i = 1; i <= 4; i++) {
      await bob.caller.transaction.create({ accountId: vault.id, categoryId: null, date: `${addMonths(monthOf(base.today), -i)}-05`, amountCents: -3_000, merchant: "Secret Gym", notes: null });
    }
    await bob.caller.account.setPrivate({ id: vault.id, isPrivate: true });
    return { ...base, bob, vault, secret, groceries };
  }

  const merchants = async (p: Person) => (await p.caller.transaction.list({ limit: 100, cursor: 0 })).items.map((t) => t.merchant);

  it("only the account's owner can make it private or public", async () => {
    const { alice, bob, checking, vault } = await withPrivate();
    await expect(alice.caller.account.setPrivate({ id: vault.id, isPrivate: false })).rejects.toMatchObject({ code: "NOT_FOUND" });
    // A shared account of Alice's can't be made private by Bob either.
    await expect(bob.caller.account.setPrivate({ id: checking.id, isPrivate: true })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("hides the account from the others' lists, and counts it as hidden", async () => {
    const { alice, bob, vault } = await withPrivate();
    const aliceView = await alice.caller.account.list();
    expect(aliceView.items.map((a) => a.name)).toEqual(["Joint checking"]);
    expect(aliceView.hiddenAccountCount).toBe(1);
    expect(aliceView.summary.netWorthCents).toBe(100_000 - 4_000);

    const bobView = await bob.caller.account.list();
    expect(bobView.items.map((a) => [a.name, a.isPrivate, a.isMine, a.ownerName])).toEqual([
      ["Joint checking", false, false, "Alice"],
      ["Bob vault", true, true, "Bob"],
    ]);
    expect(bobView.hiddenAccountCount).toBe(0);
    expect(bobView.items.find((a) => a.id === vault.id)!.balanceCents).toBe(777_000 - 5_000 - 12_000);
  });

  it("hides its transactions, and the owner still sees them", async () => {
    const { alice, bob } = await withPrivate();
    expect(await merchants(alice)).toEqual(["Market"]);
    expect(await merchants(bob)).toEqual(expect.arrayContaining(["Market", "SecretShop", "Secret Gym"]));
  });

  it("keeps it out of the dashboard, budget, reports and net worth for the others", async () => {
    const { alice, bob, today } = await withPrivate();
    const month = monthOf(today);

    const aliceDash = await alice.caller.dashboard.summary();
    const bobDash = await bob.caller.dashboard.summary();
    expect(aliceDash).toMatchObject({ spentCents: 4_000, accountCount: 1, hiddenAccountCount: 1 });
    expect(bobDash).toMatchObject({ spentCents: 9_000, accountCount: 2, hiddenAccountCount: 0 });

    const groceriesRow = async (p: Person) =>
      (await p.caller.budget.month({ month })).groups.flatMap((group) => group.categories).find((row) => row.name === "Groceries")!;
    expect((await alice.caller.budget.month({ month })).hiddenAccountCount).toBe(1);
    expect((await bob.caller.budget.month({ month })).hiddenAccountCount).toBe(0);
    expect((await groceriesRow(alice)).spentCents).toBe(4_000);
    expect((await groceriesRow(bob)).spentCents).toBe(9_000);

    const range = { from: month, to: month };
    expect((await alice.caller.report.netWorth(range)).hiddenAccountCount).toBe(1);
    expect((await alice.caller.report.cashFlow(range)).hiddenAccountCount).toBe(1);
    expect((await alice.caller.report.spendingByCategory(range)).hiddenAccountCount).toBe(1);
    expect((await alice.caller.report.cashFlow(range)).spentCents).toBe(4_000);
    expect((await bob.caller.report.cashFlow(range)).spentCents).toBe(9_000);
    const spending = async (p: Person) => (await p.caller.report.spendingByCategory(range)).totalSpentCents;
    expect(await spending(alice)).toBe(4_000);
    expect(await spending(bob)).toBe(9_000);
    const net = async (p: Person) => (await p.caller.report.netWorth(range)).points.at(-1)!.netWorthCents;
    expect(await net(alice)).toBe(96_000);
    expect(await net(bob)).toBe(96_000 + 760_000);
  });

  it("can't be used by the others: no new transactions, no changes, no splits, no transfers", async () => {
    const { alice, checking, vault, secret, today } = await withPrivate();
    await expect(alice.caller.transaction.create({ accountId: vault.id, categoryId: null, date: today, amountCents: -1, merchant: "Sneaky", notes: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(alice.caller.transaction.update({ id: secret.id, accountId: checking.id, categoryId: null, date: today, amountCents: -5_000, merchant: "Stolen", notes: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(alice.caller.transaction.delete({ id: secret.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(alice.caller.transaction.getSplits({ id: secret.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(alice.caller.transaction.bulkDelete({ ids: [secret.id] })).resolves.toEqual({ count: 0, skipped: 1 });
    await expect(alice.caller.transfer.create({ fromAccountId: checking.id, toAccountId: vault.id, date: today, amountCents: 100, notes: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(alice.caller.account.update({ id: vault.id, name: "Mine now", type: "savings", institution: null, openingBalanceCents: 0 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(alice.caller.account.delete({ id: vault.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const [row] = await db.select().from(transactions).where(eq(transactions.id, secret.id));
    expect(row).toMatchObject({ merchant: "SecretShop", amountCents: -5_000 });
  });

  it("protects a transfer that touches a private account", async () => {
    const { alice, bob, checking, vault, today } = await withPrivate();
    const { transferId } = await bob.caller.transfer.create({ fromAccountId: vault.id, toAccountId: checking.id, date: today, amountCents: 1_000, notes: null });
    await expect(alice.caller.transfer.update({ transferId, date: today, amountCents: 9_999, notes: null })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(alice.caller.transfer.delete({ transferId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await bob.caller.transfer.update({ transferId, date: today, amountCents: 2_000, notes: null });
    await bob.caller.transfer.delete({ transferId });
  });

  it("leaves it out of goals, bills and the export for the others", async () => {
    const { alice, bob, vault, today } = await withPrivate();
    await bob.caller.goal.create({ name: "Bobs fund", targetCents: 900_000, targetDate: null, plannedMonthlyCents: null, manualCents: 0, links: [{ accountId: vault.id, shareBps: 10_000 }] });
    const aliceGoal = (await alice.caller.goal.list()).find((g) => g.name === "Bobs fund")!;
    expect(aliceGoal.links).toEqual([]);
    expect(aliceGoal.progressCents).toBe(0);
    expect((await bob.caller.goal.list()).find((g) => g.name === "Bobs fund")!.progressCents).toBe(760_000);

    // Detection ignores private accounts for everyone: four monthly gym charges don't become a suggestion.
    expect(await alice.caller.recurring.scan()).toMatchObject({ suggested: 0 });
    expect(await bob.caller.recurring.scan()).toMatchObject({ suggested: 0 });

    const files = (p: Person) => p.caller.data.export({ password: TEST_PASSWORD }).then(({ base64 }) => Object.values(unzipSync(new Uint8Array(Buffer.from(base64, "base64")))).map((bytes) => strFromU8(bytes)).join("\n"));
    const aliceExport = await files(alice);
    expect(aliceExport).not.toContain("SecretShop");
    expect(aliceExport).not.toContain("Bob vault");
    expect(aliceExport).toContain("Market");
    const bobExport = await files(bob);
    expect(bobExport).toContain("SecretShop");
    expect(bobExport).toContain("Bob vault");
    void today;
  });

  it("shows everything again once it is made shared", async () => {
    const { alice, bob, vault } = await withPrivate();
    await bob.caller.account.setPrivate({ id: vault.id, isPrivate: false });
    expect((await alice.caller.account.list()).items.map((a) => a.name)).toEqual(["Joint checking", "Bob vault"]);
    expect(await merchants(alice)).toEqual(expect.arrayContaining(["SecretShop"]));
    // Now the gym charges can be detected.
    expect((await alice.caller.recurring.scan()).suggested).toBe(1);
  });

  it("hides a bill that is tied to a private account", async () => {
    const { alice, bob, vault } = await withPrivate();
    await bob.caller.recurring.create({ merchant: "Vault fee", kind: "expense", frequency: "monthly", amountCents: 500, variable: false, nextDate: "2027-01-01", accountId: vault.id, categoryId: null });
    expect((await alice.caller.recurring.list()).map((item) => item.merchant)).not.toContain("Vault fee");
    expect((await bob.caller.recurring.list()).map((item) => item.merchant)).toContain("Vault fee");
  });

  it("a private account of one household is also invisible to another household", async () => {
    const { vault } = await withPrivate();
    const outsider = await person("Outsider");
    expect((await outsider.caller.account.list()).items).toEqual([]);
    await expect(outsider.caller.account.setPrivate({ id: vault.id, isPrivate: false })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("household: who edited a transaction", () => {
  it("records the person who last changed it, and when", async () => {
    const { alice, checking, groceries, today } = await household();
    const bob = await joinWithInvite(alice, "Bob");
    const list = async (p: Person) => (await p.caller.transaction.list({ limit: 10, cursor: 0 })).items[0]!;

    expect((await list(bob)).editedByName).toBe("Alice");

    const row = await list(alice);
    await bob.caller.transaction.update({ id: row.id, accountId: checking.id, categoryId: groceries.id, date: today, amountCents: -4_500, merchant: "Market", notes: "split the bill" });
    const edited = await list(alice);
    expect(edited.editedByName).toBe("Bob");
    expect(edited.updatedAt.getTime()).toBeGreaterThanOrEqual(row.updatedAt.getTime());

    await alice.caller.transaction.bulkSetCategory({ ids: [row.id], categoryId: null });
    expect((await list(bob)).editedByName).toBe("Alice");
  });

  it("is kept when the editor's account is deleted (the name just goes blank)", async () => {
    const { alice, checking, groceries, today } = await household();
    const bob = await joinWithInvite(alice, "Bob");
    const row = (await alice.caller.transaction.list({ limit: 10, cursor: 0 })).items[0]!;
    await bob.caller.transaction.update({ id: row.id, accountId: checking.id, categoryId: groceries.id, date: today, amountCents: -4_000, merchant: "Market", notes: "x" });
    await bob.caller.data.deleteAccount({ password: TEST_PASSWORD, confirmEmail: bob.email });
    expect((await alice.caller.transaction.list({ limit: 10, cursor: 0 })).items[0]!.editedByName).toBeNull();
  });
});

describe("household: emailed invites", () => {
  const outboxOf = async (name: string) => {
    const alice = await createUser(db, name);
    const outbox = createOutbox();
    return { alice, outbox, caller: callerFor(db, alice, null, undefined, outbox) };
  };

  it("emails the link to the address given, and still returns it", async () => {
    const { alice, outbox, caller } = await outboxOf("Dev Owner");
    const result = await caller.household.createInvite({ email: "  Partner@Mail.Test  " });

    expect(result.emailed).toBe(true);
    expect(outbox.sent).toHaveLength(1);
    const mail = outbox.sent[0]!;
    expect(mail.to).toBe("partner@mail.test");
    expect(mail.subject).toContain("Dev Owner invited you");
    expect(mail.text).toContain(`http://localhost:3000/join/${result.token}`);
    expect(mail.text).toContain("Dev's household");
    // The mailed link really joins.
    const joiner = await createUser(db, "Partner");
    await callerFor(db, joiner).household.join({ token: result.token });
  });

  it("sends nothing without an address", async () => {
    const { outbox, caller } = await outboxOf("Quiet");
    expect((await caller.household.createInvite()).emailed).toBe(false);
    expect(outbox.sent).toEqual([]);
  });

  it("rejects an address that isn't one", async () => {
    const { outbox, caller } = await outboxOf("Typo");
    await expect(caller.household.createInvite({ email: "not-an-email" })).rejects.toThrow();
    expect(outbox.sent).toEqual([]);
  });

  it("keeps the invite when the email can't be sent, and says so", async () => {
    const alice = await createUser(db, "Unlucky");
    const failing = { send: async () => Promise.reject(new Error("provider down")) };
    const caller = callerFor(db, alice, null, undefined, failing);
    const result = await caller.household.createInvite({ email: "partner@mail.test" });
    expect(result.emailed).toBe(false);
    expect((await caller.household.get()).invites).toHaveLength(1);
    expect(result.token.length).toBeGreaterThan(20);
  });

  it("only the owner can send one", async () => {
    const { alice, outbox } = await outboxOf("Boss");
    const bob = await createUser(db, "Member");
    const owner = callerFor(db, alice);
    await callerFor(db, bob).household.join({ token: (await owner.household.createInvite()).token });
    const memberCaller = callerFor(db, bob, null, undefined, outbox);
    await expect(memberCaller.household.createInvite({ email: "x@mail.test" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(outbox.sent).toEqual([]);
  });
});

describe("household: signed-out callers", () => {
  it("can't use any household call", async () => {
    const anon = callerFor(db, null);
    await expect(anon.household.get()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.household.createInvite()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.household.join({ token: "x".repeat(43) })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.household.previewInvite({ token: "x".repeat(43) })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

// Keep the imports honest: accounts is read by the private-account tests through the API only.
void accounts;
