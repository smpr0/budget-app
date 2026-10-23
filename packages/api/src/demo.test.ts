import { toUtcDateString } from "@budget/core";
import { deleteExpiredDemoUsers, eq, households, schema, type Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

const startedDemo = async (name = "Demo user") => {
  const demo = await createUser(db, name, true);
  const caller = callerFor(db, demo);
  await caller.demo.start();
  return { demo, caller };
};

describe("demo.start", () => {
  it("fills the demo household so every page has something to show", async () => {
    const { caller } = await startedDemo();
    const month = toUtcDateString(new Date()).slice(0, 7);

    const accounts = await caller.account.list();
    expect(accounts.items.length).toBeGreaterThanOrEqual(8);
    expect(accounts.summary.netWorthCents).toBeGreaterThan(0);
    expect((await caller.transaction.list({ limit: 100, cursor: 0 })).items.length).toBeGreaterThan(50);

    const plan = await caller.budget.plan({ month });
    expect(JSON.stringify(plan)).toContain("Groceries");
    expect((await caller.budget.month({ month })).groups.flatMap((group) => group.categories).length).toBeGreaterThan(5);

    expect((await caller.dashboard.summary()).incomeCents).toBeGreaterThan(0);
    expect(await caller.report.netWorthPerformance({ range: "6m" })).toBeTruthy();
    expect((await caller.goal.list()).length).toBe(2);
    expect(await caller.recurring.month({ month })).toBeTruthy();
  });

  it("detects recurring bills with the real scan: most tracked, one left as a suggestion", async () => {
    const { caller } = await startedDemo();
    const items = await caller.recurring.list();
    const merchants = items.map((item) => item.merchant);
    for (const merchant of ["Netflix", "Spotify", "Verizon Wireless", "ACME Corp Payroll"]) expect(merchants).toContain(merchant);
    expect(items.filter((item) => item.status === "confirmed").length).toBeGreaterThanOrEqual(5);
    expect(items.filter((item) => item.status === "suggested").map((item) => item.merchant)).toEqual(["Planet Fitness"]);
    // The Netflix price rise shows as a price change.
    expect(items.find((item) => item.merchant === "Netflix")?.previousAmountCents).not.toBeNull();
  });

  it("does not double the data when called again", async () => {
    const { demo, caller } = await startedDemo();
    const before = (await caller.transaction.list({ limit: 100, cursor: 0 })).items.length;
    await caller.demo.start();
    expect((await caller.transaction.list({ limit: 100, cursor: 0 })).items.length).toBe(before);
    expect((await caller.account.list()).items).toHaveLength(8);
    expect(await db.select().from(schema.goals).where(eq(schema.goals.householdId, demo.householdId))).toHaveLength(2);
  });

  it("does not double the data when two calls arrive at once", async () => {
    const demo = await createUser(db, "Demo user", true);
    const caller = callerFor(db, demo);
    await Promise.all([caller.demo.start(), caller.demo.start()]);
    expect((await caller.account.list()).items).toHaveLength(8);
  });

  it("refuses a normal account", async () => {
    const user = await createUser(db, "Real Person");
    await expect(callerFor(db, user).demo.start()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await callerFor(db, user).account.list()).items).toHaveLength(0);
  });

  it("keeps two demo users apart", async () => {
    const first = await startedDemo();
    const second = await startedDemo();
    const firstIds = (await first.caller.transaction.list({ limit: 100, cursor: 0 })).items.map((item) => item.id);
    const secondIds = (await second.caller.transaction.list({ limit: 100, cursor: 0 })).items.map((item) => item.id);
    expect(firstIds.length).toBeGreaterThan(0);
    expect(firstIds.some((id) => secondIds.includes(id))).toBe(false);
    // Changing one demo doesn't touch the other.
    const [account] = (await first.caller.account.list()).items;
    await first.caller.account.delete({ id: account!.id });
    expect((await first.caller.account.list()).items).toHaveLength(7);
    expect((await second.caller.account.list()).items).toHaveLength(8);
    // And one can't use the other's ids.
    const secondAccount = (await second.caller.account.list()).items[0]!;
    await expect(first.caller.account.delete({ id: secondAccount.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("demo.status", () => {
  it("says whether the caller is a demo user", async () => {
    const demo = await createUser(db, "Demo user", true);
    const real = await createUser(db, "Real Person");
    expect(await callerFor(db, demo).demo.status()).toEqual({ isDemo: true });
    expect(await callerFor(db, real).demo.status()).toEqual({ isDemo: false });
  });
});

describe("what a demo user can't do", () => {
  const blocked: [string, (caller: ReturnType<typeof callerFor>) => Promise<unknown>][] = [
    ["bank.linkToken", (c) => c.bank.linkToken({})],
    ["bank.exchange", (c) => c.bank.exchange({ publicToken: "public-sandbox-x" })],
    ["bank.sync", (c) => c.bank.sync({ id: "x" })],
    ["bank.syncAll", (c) => c.bank.syncAll()],
    ["bank.remove", (c) => c.bank.remove({ id: "x" })],
    ["data.export", (c) => c.data.export({ password: "x" })],
    ["data.deleteAccount", (c) => c.data.deleteAccount({ password: "x", confirmEmail: "x@example.test" })],
    ["household.rename", (c) => c.household.rename({ name: "Mine" })],
    ["household.createInvite", (c) => c.household.createInvite({})],
    ["household.revokeInvite", (c) => c.household.revokeInvite({ id: "x" })],
    ["household.previewInvite", (c) => c.household.previewInvite({ token: "x".repeat(20) })],
    ["household.join", (c) => c.household.join({ token: "x".repeat(20) })],
    ["household.leave", (c) => c.household.leave()],
    ["household.removeMember", (c) => c.household.removeMember({ userId: "x" })],
    ["household.transferOwnership", (c) => c.household.transferOwnership({ userId: "x" })],
  ];

  it.each(blocked)("%s is refused", async (_name, call) => {
    const demo = await createUser(db, "Demo user", true);
    await expect(call(callerFor(db, demo))).rejects.toMatchObject({ code: "FORBIDDEN", message: expect.stringContaining("demo") });
  });

  it("still lets a demo user change their own sample data", async () => {
    const { caller } = await startedDemo();
    const [account] = (await caller.account.list()).items;
    await caller.account.update({ id: account!.id, name: "Renamed", type: account!.type, openingBalanceCents: account!.openingBalanceCents });
    expect((await caller.account.list()).items.some((item) => item.name === "Renamed")).toBe(true);
  });
});

describe("deleteExpiredDemoUsers", () => {
  it("deletes demo users older than a day, with their household, and nobody else", async () => {
    const old = await createUser(db, "Old demo", true);
    const fresh = await createUser(db, "Fresh demo", true);
    const real = await createUser(db, "Real Person");
    const longAgo = new Date(Date.now() - 25 * 3_600_000);
    await callerFor(db, old).demo.start();
    await db.update(schema.user).set({ createdAt: longAgo }).where(eq(schema.user.id, old.id));
    await db.update(schema.user).set({ createdAt: longAgo }).where(eq(schema.user.id, real.id));

    expect(await deleteExpiredDemoUsers(db, new Date())).toBe(1);

    expect(await db.select().from(schema.user).where(eq(schema.user.id, old.id))).toHaveLength(0);
    expect(await db.select().from(households).where(eq(households.id, old.householdId))).toHaveLength(0);
    expect(await db.select().from(schema.accounts).where(eq(schema.accounts.householdId, old.householdId))).toHaveLength(0);
    expect(await db.select().from(schema.user).where(eq(schema.user.id, fresh.id))).toHaveLength(1);
    expect(await db.select().from(schema.user).where(eq(schema.user.id, real.id))).toHaveLength(1);
  });
});
