import { addDays, toUtcDateString } from "@budget/core";
import type { Database } from "@budget/db";
import { beforeAll, describe, expect, it } from "vitest";

import { callerFor, createTestDb, createUser } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

async function person(name: string) {
  const user = await createUser(db, name);
  return { ...user, caller: callerFor(db, user) };
}

const company = { name: "Acme", status: "private", valuationMethod: "fmv_409a", fmvPriceMicros: 5_000_000 } as const;
const today = () => toUtcDateString(new Date());
/** A grant that started long enough ago to be fully vested today. */
const oldGrant = (companyId: string) => ({
  companyId,
  type: "rsu",
  quantity: 1000,
  grantDate: addDays(today(), -365 * 6),
  cliffMonths: 12,
  vestingMonths: 48,
  vestingFrequency: "monthly",
}) as const;

describe("company equity", () => {
  it("creates a company with its own account, valued from its vested grants", async () => {
    const { caller } = await person("Eq One");
    const created = await caller.equity.createCompany(company);
    expect(created.managesAccount).toBe(true);

    let accounts = (await caller.account.list()).items;
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ id: created.accountId, type: "company_equity", name: "Acme", balanceCents: 0 });

    await caller.equity.addGrant(oldGrant(created.id));
    accounts = (await caller.account.list()).items;
    expect(accounts[0]!.balanceCents).toBe(500_000); // 1000 shares at $5.00

    const listed = await caller.equity.list();
    expect(listed.companies).toHaveLength(1);
    expect(listed.companies[0]).toMatchObject({ vestedCents: 500_000, unvestedCents: 0, priceMicros: 5_000_000 });
  });

  it("keeps an unvested grant out of the balance and reports it apart", async () => {
    const { caller } = await person("Eq Two");
    const created = await caller.equity.createCompany(company);
    await caller.equity.addGrant({ ...oldGrant(created.id), grantDate: today() });
    expect((await caller.account.list()).items[0]!.balanceCents).toBe(0);
    expect((await caller.equity.list()).companies[0]).toMatchObject({ vestedCents: 0, unvestedCents: 500_000 });
  });

  it("values options at the price above their strike", async () => {
    const { caller } = await person("Eq Three");
    const created = await caller.equity.createCompany(company);
    await caller.equity.addGrant({ ...oldGrant(created.id), type: "options", strikePriceMicros: 2_000_000 });
    expect((await caller.account.list()).items[0]!.balanceCents).toBe(300_000);
  });

  it("requires a strike price for options and a cliff within the vesting period", async () => {
    const { caller } = await person("Eq Four");
    const created = await caller.equity.createCompany(company);
    await expect(caller.equity.addGrant({ ...oldGrant(created.id), type: "options" })).rejects.toThrow();
    await expect(caller.equity.addGrant({ ...oldGrant(created.id), cliffMonths: 60 })).rejects.toThrow();
  });

  it("updates the price and the account name, but not the valuation method", async () => {
    const { caller } = await person("Eq Five");
    const created = await caller.equity.createCompany(company);
    await caller.equity.addGrant(oldGrant(created.id));
    const updated = await caller.equity.updateCompany({ id: created.id, name: "Acme Inc", status: "public", fmvPriceMicros: 10_000_000 });
    expect(updated.valuationMethod).toBe("fmv_409a");
    const [account] = (await caller.account.list()).items;
    expect(account).toMatchObject({ name: "Acme Inc", balanceCents: 1_000_000 });
  });

  it("links an existing asset account without touching its balance", async () => {
    const { caller } = await person("Eq Six");
    const brokerage = await caller.account.create({ name: "Brokerage", type: "investment", institution: null, openingBalanceCents: 123_00 });
    const created = await caller.equity.createCompany({ ...company, linkedAccountId: brokerage.id });
    expect(created).toMatchObject({ accountId: brokerage.id, managesAccount: false });
    await caller.equity.addGrant(oldGrant(created.id));
    const accounts = (await caller.account.list()).items;
    expect(accounts).toHaveLength(1);
    expect(accounts[0]!.balanceCents).toBe(123_00);
    expect((await caller.equity.list()).companies[0]!.vestedCents).toBe(500_000);
  });

  it("won't link a liability account", async () => {
    const { caller } = await person("Eq Seven");
    const card = await caller.account.create({ name: "Visa", type: "credit_card", institution: null, openingBalanceCents: -100 });
    await expect(caller.equity.createCompany({ ...company, linkedAccountId: card.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("deletes a managed company together with its account, but keeps a linked account", async () => {
    const { caller } = await person("Eq Eight");
    const made = await caller.equity.createCompany(company);
    await caller.equity.deleteCompany({ id: made.id });
    expect((await caller.account.list()).items).toHaveLength(0);

    const brokerage = await caller.account.create({ name: "Brokerage", type: "investment", institution: null, openingBalanceCents: 0 });
    const linked = await caller.equity.createCompany({ ...company, linkedAccountId: brokerage.id });
    await caller.equity.deleteCompany({ id: linked.id });
    expect((await caller.account.list()).items).toHaveLength(1);
    expect((await caller.equity.list()).companies).toHaveLength(0);
  });

  it("removes a grant and updates the balance", async () => {
    const { caller } = await person("Eq Nine");
    const created = await caller.equity.createCompany(company);
    const grant = await caller.equity.addGrant(oldGrant(created.id));
    await caller.equity.deleteGrant({ id: grant.id });
    expect((await caller.account.list()).items[0]!.balanceCents).toBe(0);
  });

  it("brings a balance up to date when the list is read", async () => {
    const { caller, householdId } = await person("Eq Ten");
    const created = await caller.equity.createCompany(company);
    await caller.equity.addGrant(oldGrant(created.id));
    const { schema, eq } = await import("@budget/db");
    await db.update(schema.accounts).set({ openingBalanceCents: 1 }).where(eq(schema.accounts.householdId, householdId));
    expect((await caller.equity.list()).balancesUpdated).toBe(true);
    expect((await caller.account.list()).items[0]!.balanceCents).toBe(500_000);
    expect((await caller.equity.list()).balancesUpdated).toBe(false);
  });

  it("does not let a second user see or change the first user's companies", async () => {
    const alice = await person("Eq Alice");
    const bob = await person("Eq Bob");
    const created = await alice.caller.equity.createCompany(company);
    const grant = await alice.caller.equity.addGrant(oldGrant(created.id));

    expect((await bob.caller.equity.list()).companies).toHaveLength(0);
    await expect(bob.caller.equity.updateCompany({ id: created.id, name: "Mine", status: "private", fmvPriceMicros: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(bob.caller.equity.addGrant(oldGrant(created.id))).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(bob.caller.equity.deleteGrant({ id: grant.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(bob.caller.equity.deleteCompany({ id: created.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(bob.caller.equity.createCompany({ ...company, linkedAccountId: created.accountId })).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect((await alice.caller.equity.list()).companies[0]).toMatchObject({ name: "Acme", vestedCents: 500_000 });
  });
});
