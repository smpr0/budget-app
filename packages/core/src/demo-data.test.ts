import { describe, expect, it } from "vitest";

import { isLiability } from "./accounts";
import { DEFAULT_CATEGORY_GROUPS } from "./categories";
import { addMonthsToDate, monthBounds, toUtcDateString } from "./dates";
import { buildDemoData } from "./demo-data";
import { validateSplitAmounts } from "./splits";

const FIXED_TODAY = "2026-10-23";
const todays = [FIXED_TODAY, "2026-03-01", "2027-01-31", toUtcDateString(new Date())];
const categoryNames = new Set(DEFAULT_CATEGORY_GROUPS.flatMap((group) => group.categories));

describe.each(todays)("buildDemoData(%s)", (today) => {
  const data = buildDemoData(today);

  it("gives the same data for the same date", () => {
    expect(buildDemoData(today)).toEqual(data);
  });

  it("keeps every transaction and transfer between six months ago and today", () => {
    const earliest = addMonthsToDate(monthBounds(today).start, -5);
    const dates = [...data.transactions.map((t) => t.date), ...data.transfers.map((t) => t.date)];
    expect(dates.length).toBeGreaterThan(100);
    for (const date of dates) {
      expect(date >= earliest && date <= today).toBe(true);
    }
  });

  it("only uses categories that exist", () => {
    const used = [
      ...data.transactions.map((t) => t.categoryName),
      ...data.splits.flatMap((s) => s.parts.map((p) => p.categoryName)),
      ...data.rules.map((r) => r.categoryName),
      ...data.budgets.map((b) => b.categoryName),
    ].filter((name): name is string => name !== null);
    for (const name of used) expect(categoryNames.has(name)).toBe(true);
  });

  it("uses whole cents everywhere", () => {
    const amounts = [
      ...data.transactions.map((t) => t.amountCents),
      ...data.transfers.map((t) => t.amountCents),
      ...data.accounts.map((a) => a.openingBalanceCents),
      ...data.budgets.map((b) => b.amountCents),
      ...data.goals.flatMap((g) => [g.targetCents, g.manualCents]),
    ];
    for (const amount of amounts) expect(Number.isInteger(amount)).toBe(true);
    for (const transfer of data.transfers) expect(transfer.amountCents).toBeGreaterThan(0);
  });

  it("splits add up to the transaction they divide", () => {
    expect(data.splits.length).toBeGreaterThan(0);
    for (const split of data.splits) {
      const parent = data.transactions[split.transactionIndex]!;
      expect(parent.categoryName).toBeNull();
      expect(validateSplitAmounts(parent.amountCents, split.parts.map((p) => p.amountCents))).toBeNull();
    }
  });

  it("only refers to accounts that exist", () => {
    const keys = new Set(data.accounts.map((a) => a.key));
    for (const t of data.transactions) expect(keys.has(t.accountKey)).toBe(true);
    for (const t of data.transfers) {
      expect(keys.has(t.fromKey)).toBe(true);
      expect(keys.has(t.toKey)).toBe(true);
      expect(t.fromKey).not.toBe(t.toKey);
    }
    for (const goal of data.goals) for (const link of goal.links) expect(keys.has(link.accountKey)).toBe(true);
  });

  it("has at least three charges for each recurring bill", () => {
    for (const merchant of ["Netflix", "Spotify", "Verizon Wireless", "Comcast Xfinity", "State Farm Insurance", "Planet Fitness", "City Power & Water", "ACME Corp Payroll"]) {
      expect(data.transactions.filter((t) => t.merchant === merchant).length).toBeGreaterThanOrEqual(3);
    }
  });

  it("raises the latest Netflix price by more than $1 and 5%", () => {
    const netflix = data.transactions.filter((t) => t.merchant === "Netflix").sort((a, b) => a.date.localeCompare(b.date));
    const [previous, latest] = netflix.slice(-2) as [(typeof netflix)[number], (typeof netflix)[number]];
    expect(previous.amountCents - latest.amountCents).toBeGreaterThan(100);
    expect(previous.amountCents / latest.amountCents).toBeLessThan(0.95);
  });

  it("stores liabilities as negative and credit limits only on credit cards", () => {
    for (const account of data.accounts) {
      if (isLiability(account.type)) expect(account.openingBalanceCents).toBeLessThan(0);
      expect(account.creditLimitCents !== undefined).toBe(account.type === "credit_card");
    }
  });

  it("budgets the current month and links goals to asset accounts", () => {
    expect(data.budgetMonth).toBe(monthBounds(today).start);
    for (const goal of data.goals) {
      expect(goal.targetCents).toBeGreaterThan(0);
      for (const link of goal.links) {
        const account = data.accounts.find((a) => a.key === link.accountKey)!;
        expect(isLiability(account.type)).toBe(false);
        expect(link.shareBps).toBeLessThanOrEqual(10000);
      }
    }
  });
});
