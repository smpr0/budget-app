import { randomUUID } from "node:crypto";

import {
  EQUITY_COMPANY_STATUSES,
  EQUITY_EMPLOYMENT_STATUSES,
  EQUITY_FUNDING_ROUNDS,
  EQUITY_GRANT_TYPES,
  EQUITY_VALUATION_METHODS,
  EQUITY_VESTING_FREQUENCIES,
} from "@budget/core";
import { bigint, boolean, date, index, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { accounts } from "./finance";
import { householdId } from "./households";

// Company equity: shares, options and RSUs in a company. Share prices are integer micro-dollars (1 = $0.000001) because
// a private company's 409A price can be a fraction of a cent; counts are whole shares. Every row has household_id (what
// queries filter on) and user_id (who created it).

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID());

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const equityValuationMethodEnum = pgEnum("equity_valuation_method", EQUITY_VALUATION_METHODS);
export const equityCompanyStatusEnum = pgEnum("equity_company_status", EQUITY_COMPANY_STATUSES);
export const equityEmploymentStatusEnum = pgEnum("equity_employment_status", EQUITY_EMPLOYMENT_STATUSES);
export const equityFundingRoundEnum = pgEnum("equity_funding_round", EQUITY_FUNDING_ROUNDS);
export const equityGrantTypeEnum = pgEnum("equity_grant_type", EQUITY_GRANT_TYPES);
export const equityVestingFrequencyEnum = pgEnum("equity_vesting_frequency", EQUITY_VESTING_FREQUENCIES);

/**
 * A company the person holds equity in. It hangs off an account: either one made for it (`manages_account`, then the
 * account's opening balance is kept equal to the vested value) or an existing asset account it is only linked to (its
 * balance is never touched). The valuation method is fixed when the company is created.
 */
export const equityCompanies = pgTable(
  "equity_companies",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    managesAccount: boolean("manages_account").notNull().default(true),
    name: text("name").notNull(),
    status: equityCompanyStatusEnum("status").notNull().default("private"),
    employmentStatus: equityEmploymentStatusEnum("employment_status"),
    startDate: date("start_date", { mode: "string" }),
    valuationMethod: equityValuationMethodEnum("valuation_method").notNull(),
    fmvPriceMicros: bigint("fmv_price_micros", { mode: "number" }),
    preferredPriceMicros: bigint("preferred_price_micros", { mode: "number" }),
    customPriceMicros: bigint("custom_price_micros", { mode: "number" }),
    latestFundingRound: equityFundingRoundEnum("latest_funding_round"),
    fullyDilutedShares: bigint("fully_diluted_shares", { mode: "number" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("equity_companies_household_idx").on(table.householdId), index("equity_companies_account_idx").on(table.accountId)],
);

/** One grant of options, RSUs or shares. Vested counts are never stored: they come from the schedule and today's date. */
export const equityGrants = pgTable(
  "equity_grants",
  {
    id: id(),
    userId: userId(),
    householdId: householdId(),
    companyId: text("company_id")
      .notNull()
      .references(() => equityCompanies.id, { onDelete: "cascade" }),
    type: equityGrantTypeEnum("type").notNull(),
    quantity: bigint("quantity", { mode: "number" }).notNull(),
    /** Options only: the price to buy one share, in micro-dollars. */
    strikePriceMicros: bigint("strike_price_micros", { mode: "number" }),
    grantDate: date("grant_date", { mode: "string" }).notNull(),
    cliffMonths: integer("cliff_months").notNull().default(0),
    vestingMonths: integer("vesting_months").notNull().default(0),
    vestingFrequency: equityVestingFrequencyEnum("vesting_frequency").notNull().default("monthly"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("equity_grants_company_idx").on(table.companyId)],
);
