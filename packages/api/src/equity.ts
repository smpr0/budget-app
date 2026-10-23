import {
  activePriceMicros,
  companyEquityValue,
  type EquityGrant,
  grantValue,
  isLiability,
  toUtcDateString,
} from "@budget/core";
import { accounts, and, type Database, eq, equityCompanies, equityGrants, inArray, type Scope } from "@budget/db";

import { visibleAccount } from "./queries";

type CompanyRow = typeof equityCompanies.$inferSelect;
type GrantRow = typeof equityGrants.$inferSelect;

export const toEquityGrant = (row: GrantRow): EquityGrant => ({
  type: row.type,
  quantity: row.quantity,
  strikePriceMicros: row.strikePriceMicros,
  grantDate: row.grantDate,
  cliffMonths: row.cliffMonths,
  vestingMonths: row.vestingMonths,
  vestingFrequency: row.vestingFrequency,
});

/** The current price of a company, by its valuation method. */
export const companyPriceMicros = (company: CompanyRow) => activePriceMicros(company);

/** Companies whose account the caller can see, each with its grants valued as of `today`. */
export async function listCompaniesWithValues(db: Database, scope: Scope, today: string) {
  const companies = await db
    .select({ company: equityCompanies })
    .from(equityCompanies)
    .innerJoin(accounts, eq(accounts.id, equityCompanies.accountId))
    .where(and(eq(equityCompanies.householdId, scope.householdId), visibleAccount(scope)))
    .orderBy(equityCompanies.createdAt);
  const rows = companies.map((row) => row.company);
  const grants = rows.length
    ? await db
        .select()
        .from(equityGrants)
        .where(and(eq(equityGrants.householdId, scope.householdId), inArray(equityGrants.companyId, rows.map((company) => company.id))))
        .orderBy(equityGrants.grantDate)
    : [];

  return rows.map((company) => {
    const priceMicros = companyPriceMicros(company);
    const own = grants.filter((grant) => grant.companyId === company.id);
    const value = companyEquityValue(own.map(toEquityGrant), priceMicros, today);
    return {
      ...company,
      priceMicros,
      ...value,
      grants: own.map((grant) => ({ ...grant, ...grantValue(toEquityGrant(grant), priceMicros, today) })),
    };
  });
}

/**
 * Writes each managed company's vested value into its account (as the opening balance, since an equity account has no
 * transactions). Companies linked to an existing account are left alone. Safe to run any time; returns whether any
 * balance changed. The vested value moves with the date, so this also runs whenever the equity list is read.
 */
export async function syncEquityBalances(db: Database, scope: Scope, today: string, companyId?: string): Promise<boolean> {
  const listed = await listCompaniesWithValues(db, scope, today);
  let changed = false;
  for (const company of listed) {
    if (!company.managesAccount || (companyId !== undefined && company.id !== companyId)) continue;
    const [account] = await db
      .select({ openingBalanceCents: accounts.openingBalanceCents, type: accounts.type })
      .from(accounts)
      .where(and(eq(accounts.id, company.accountId), visibleAccount(scope)));
    if (!account || isLiability(account.type) || account.openingBalanceCents === company.vestedCents) continue;
    await db.update(accounts).set({ openingBalanceCents: company.vestedCents }).where(and(eq(accounts.id, company.accountId), visibleAccount(scope)));
    changed = true;
  }
  return changed;
}

export const todayUtc = () => toUtcDateString(new Date());
