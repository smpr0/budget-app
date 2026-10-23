import { describe, expect, it } from "vitest";

import {
  buildCalendar,
  countRecurringFilters,
  EMPTY_RECURRING_FILTERS,
  frequencyPhrase,
  groupRecurring,
  itemOccurrences,
  matchesRecurringFilters,
  monthDateRange,
  occurrenceDates,
  occurrencesBetween,
  occurrenceStatusLabel,
  recurringGroup,
  relativeDaysLabel,
  summarizeMonth,
  unpaidStatus,
  type OccurrenceInput,
} from "./recurring-month";

const src = (frequency: Parameters<typeof occurrenceDates>[0]["frequency"], nextDate: string, startDate: string | null = null) => ({ frequency, nextDate, startDate });

describe("occurrenceDates", () => {
  it("monthly: the same day each month, clamped in short months", () => {
    expect(occurrenceDates(src("monthly", "2026-11-17"), "2026-10")).toEqual(["2026-10-17"]);
    expect(occurrenceDates(src("monthly", "2026-01-31"), "2026-02")).toEqual(["2026-02-28"]);
    expect(occurrenceDates(src("monthly", "2026-01-31"), "2028-02")).toEqual(["2028-02-29"]);
  });

  it("weekly: four or five dates, counted back from the next date", () => {
    // Oct 2026 starts on a Thursday: Thursdays are the 1st, 8th, 15th, 22nd and 29th.
    expect(occurrenceDates(src("weekly", "2026-11-05"), "2026-10")).toEqual(["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22", "2026-10-29"]);
    expect(occurrenceDates(src("weekly", "2026-11-05"), "2026-11")).toHaveLength(4);
  });

  it("every 2 weeks: two or three dates and the rhythm carries across months", () => {
    expect(occurrenceDates(src("biweekly", "2026-10-02"), "2026-10")).toEqual(["2026-10-02", "2026-10-16", "2026-10-30"]);
    expect(occurrenceDates(src("biweekly", "2026-10-02"), "2026-11")).toEqual(["2026-11-13", "2026-11-27"]);
    expect(occurrenceDates(src("biweekly", "2026-10-02"), "2026-09")).toEqual(["2026-09-04", "2026-09-18"]);
  });

  it("twice a month: the day and the day 15 apart, clamped in February", () => {
    expect(occurrenceDates(src("semimonthly", "2026-10-05"), "2026-10")).toEqual(["2026-10-05", "2026-10-20"]);
    expect(occurrenceDates(src("semimonthly", "2026-10-20"), "2026-11")).toEqual(["2026-11-05", "2026-11-20"]);
    expect(occurrenceDates(src("semimonthly", "2026-10-15"), "2026-02")).toEqual(["2026-02-15", "2026-02-28"]);
    expect(occurrenceDates(src("semimonthly", "2026-10-15"), "2026-10")).toEqual(["2026-10-15", "2026-10-30"]);
  });

  it("every 3 months: only every third month, in both directions", () => {
    const item = src("quarterly", "2026-12-09");
    expect(occurrenceDates(item, "2026-09")).toEqual(["2026-09-09"]);
    expect(occurrenceDates(item, "2026-10")).toEqual([]);
    expect(occurrenceDates(item, "2026-11")).toEqual([]);
    expect(occurrenceDates(item, "2027-03")).toEqual(["2027-03-09"]);
  });

  it("yearly: only in its month of the year; Feb 29 falls on the 28th in other years", () => {
    expect(occurrenceDates(src("yearly", "2027-02-18"), "2026-02")).toEqual(["2026-02-18"]);
    expect(occurrenceDates(src("yearly", "2027-02-18"), "2026-10")).toEqual([]);
    expect(occurrenceDates(src("yearly", "2028-02-29"), "2027-02")).toEqual(["2027-02-28"]);
  });

  it("leaves out dates before the start date", () => {
    expect(occurrenceDates(src("monthly", "2026-11-17", "2026-10-20"), "2026-10")).toEqual([]);
    expect(occurrenceDates(src("monthly", "2026-11-17", "2026-10-17"), "2026-10")).toEqual(["2026-10-17"]);
    expect(occurrenceDates(src("weekly", "2026-11-05", "2026-10-15"), "2026-10")).toEqual(["2026-10-15", "2026-10-22", "2026-10-29"]);
  });

  it("occurrencesBetween spans months and clips to the range", () => {
    expect(occurrencesBetween(src("monthly", "2026-10-17"), "2026-08-20", "2026-11-17")).toEqual(["2026-09-17", "2026-10-17", "2026-11-17"]);
  });
});

const today = "2026-10-23";
const youtube: OccurrenceInput = { merchantKey: "youtube", frequency: "monthly", nextDate: "2026-10-24", startDate: null, expectedAmountCents: -2299 };
const tx = (date: string, amountCents: number, merchant = "YouTube") => ({ date, amountCents, merchant });
const october = monthDateRange("2026-10");

describe("itemOccurrences", () => {
  it("is upcoming or due with no payment, by distance from today", () => {
    expect(itemOccurrences(youtube, october, today, [], [])).toMatchObject([{ date: "2026-10-24", status: "due", paidAmountCents: null }]);
    const later = { ...youtube, nextDate: "2026-10-31" };
    expect(itemOccurrences(later, october, today, [], [])[0]!.status).toBe("upcoming");
  });

  it("is overdue from 3 days past, due before that", () => {
    expect(unpaidStatus("2026-10-20", today)).toBe("overdue");
    expect(unpaidStatus("2026-10-21", today)).toBe("due");
    expect(unpaidStatus("2026-10-23", today)).toBe("due");
    expect(unpaidStatus("2026-10-30", today)).toBe("due");
    expect(unpaidStatus("2026-10-31", today)).toBe("upcoming");
  });

  it("is paid by a matching transaction, with the amount and date actually paid (late and a bit different)", () => {
    const paid = itemOccurrences({ ...youtube, nextDate: "2026-10-02" }, october, today, [tx("2026-10-04", -2399)], []);
    expect(paid).toMatchObject([{ date: "2026-10-02", status: "paid", paidDate: "2026-10-04", paidAmountCents: -2399, manual: false }]);
  });

  it("ignores another merchant, the wrong direction and an amount more than 20% off", () => {
    const item = { ...youtube, nextDate: "2026-10-02" };
    const rows = itemOccurrences(item, october, today, [tx("2026-10-02", -2299, "Netflix"), tx("2026-10-02", 2299), tx("2026-10-02", -5000)], []);
    expect(rows[0]!.status).toBe("overdue");
  });

  it("a payment settles only one date: weekly items match one transaction per week", () => {
    const weekly: OccurrenceInput = { merchantKey: "gym", frequency: "weekly", nextDate: "2026-10-29", startDate: null, expectedAmountCents: -1000 };
    const rows = itemOccurrences(weekly, october, today, [tx("2026-10-01", -1000, "Gym"), tx("2026-10-08", -1000, "Gym"), tx("2026-10-15", -1000, "Gym")], []);
    expect(rows.map((r) => [r.date, r.status])).toEqual([
      ["2026-10-01", "paid"],
      ["2026-10-08", "paid"],
      ["2026-10-15", "paid"],
      ["2026-10-22", "due"],
      ["2026-10-29", "due"],
    ]);
  });

  it("a late payment of last month's date is not counted for this month's", () => {
    const item = { ...youtube, nextDate: "2026-11-02" };
    // Sept 2 was paid 23 days late, on Sept 25; nothing was paid for Oct 2 yet.
    const rows = itemOccurrences(item, october, "2026-10-03", [tx("2026-09-25", -2299)], []);
    expect(rows).toMatchObject([{ date: "2026-10-02", status: "due" }]);
  });

  it("'Mark as paid' counts as paid and 'skip' as skipped, over what the transactions say", () => {
    const rows = itemOccurrences(youtube, october, today, [], [{ date: "2026-10-24", kind: "paid", paidOn: "2026-10-23", amountCents: -2000 }]);
    expect(rows).toMatchObject([{ status: "paid", manual: true, paidDate: "2026-10-23", paidAmountCents: -2000 }]);
    const noAmount = itemOccurrences(youtube, october, today, [], [{ date: "2026-10-24", kind: "paid", paidOn: null, amountCents: null }]);
    expect(noAmount[0]).toMatchObject({ paidDate: "2026-10-24", paidAmountCents: -2299 });
    const skipped = itemOccurrences(youtube, october, today, [tx("2026-10-24", -2299)], [{ date: "2026-10-24", kind: "skipped", paidOn: null, amountCents: null }]);
    expect(skipped[0]!.status).toBe("skipped");
  });

  it("income matches positive amounts", () => {
    const pay: OccurrenceInput = { merchantKey: "acme payroll", frequency: "biweekly", nextDate: "2026-10-30", startDate: null, expectedAmountCents: 200000 };
    const rows = itemOccurrences(pay, october, today, [tx("2026-10-16", 200000, "ACME PAYROLL")], []);
    expect(rows.map((r) => [r.date, r.status])).toEqual([["2026-10-02", "overdue"], ["2026-10-16", "paid"], ["2026-10-30", "due"]]);
  });

  it("an item that starts later has no earlier dates", () => {
    expect(itemOccurrences({ ...youtube, startDate: "2026-10-24" }, monthDateRange("2026-09"), today, [], [])).toEqual([]);
  });
});

describe("recurringGroup", () => {
  const cards = [{ name: "Citi Double Cash Card", mask: "7968" }];
  const base = { kind: "expense" as const, merchant: "Spotify", categoryKind: "expense", accountType: "checking", cards };

  it("expenses and income by kind", () => {
    expect(recurringGroup(base)).toBe("expense");
    expect(recurringGroup({ ...base, kind: "income", merchant: "Acme Payroll", categoryKind: "income" })).toBe("income");
    expect(recurringGroup({ ...base, categoryKind: null })).toBe("expense");
  });

  it("a subscription charged to a credit card is still an expense", () => {
    expect(recurringGroup({ ...base, accountType: "credit_card" })).toBe("expense");
  });

  it("a transfer that pays a card (by name or last digits) is a credit card payment", () => {
    expect(recurringGroup({ ...base, merchant: "Citi Double Cash Card", categoryKind: "transfer" })).toBe("credit_card");
    expect(recurringGroup({ ...base, merchant: "Payment to card ending 7968", categoryKind: "transfer" })).toBe("credit_card");
    expect(recurringGroup({ ...base, merchant: "Anything", categoryKind: "transfer", accountType: "credit_card" })).toBe("credit_card");
  });

  it("other transfers are plain transfers", () => {
    expect(recurringGroup({ ...base, merchant: "Regions Bank", categoryKind: "transfer" })).toBe("transfer");
    expect(recurringGroup({ ...base, kind: "income", merchant: "Regions Bank", categoryKind: "transfer" })).toBe("transfer");
  });
});

describe("summarizeMonth", () => {
  const rows = [
    { group: "expense" as const, status: "due" as const, expectedAmountCents: -2299, paidAmountCents: null },
    { group: "expense" as const, status: "overdue" as const, expectedAmountCents: -100, paidAmountCents: null },
    { group: "expense" as const, status: "paid" as const, expectedAmountCents: -1000, paidAmountCents: -1200 },
    { group: "income" as const, status: "paid" as const, expectedAmountCents: 500000, paidAmountCents: 500000 },
    { group: "credit_card" as const, status: "upcoming" as const, expectedAmountCents: -30000, paidAmountCents: null },
    { group: "expense" as const, status: "skipped" as const, expectedAmountCents: -999, paidAmountCents: null },
    { group: "transfer" as const, status: "upcoming" as const, expectedAmountCents: -18023, paidAmountCents: null },
    { group: "transfer" as const, status: "paid" as const, expectedAmountCents: -173806, paidAmountCents: -173806 },
  ];

  it("totals each block at what was paid plus what is still expected", () => {
    const s = summarizeMonth(rows);
    expect(s.expenses).toEqual({ total: 2299 + 100 + 1200, paid: 1200, remaining: 2399 });
    expect(s.income).toEqual({ total: 500000, paid: 500000, remaining: 0 });
    expect(s.creditCards).toEqual({ total: 30000, paid: 0, remaining: 30000 });
  });

  it("the Upcoming and Complete bars skip skipped dates and plain transfers", () => {
    const s = summarizeMonth(rows);
    expect(s.upcoming).toEqual({ income: 0, creditCards: 30000, expenses: 2399 });
    expect(s.complete).toEqual({ income: 500000, creditCards: 0, expenses: 1200 });
  });

  it("is all zero for an empty month", () => {
    expect(summarizeMonth([]).expenses).toEqual({ total: 0, paid: 0, remaining: 0 });
  });
});

describe("wording", () => {
  it("relativeDaysLabel", () => {
    expect(relativeDaysLabel("2026-10-24", today)).toBe("1 day");
    expect(relativeDaysLabel("2026-10-28", today)).toBe("5 days");
    expect(relativeDaysLabel("2026-10-16", today)).toBe("7 days ago");
    expect(relativeDaysLabel("2026-10-22", today)).toBe("1 day ago");
    expect(relativeDaysLabel("2026-10-23", today)).toBe("today");
  });
  it("frequencyPhrase", () => {
    expect(frequencyPhrase("monthly")).toBe("Every month");
    expect(frequencyPhrase("biweekly")).toBe("Every 2 weeks");
    expect(frequencyPhrase("semimonthly")).toBe("Twice a month");
  });
  it("occurrenceStatusLabel", () => {
    expect(occurrenceStatusLabel("overdue")).toBe("Overdue");
    expect(occurrenceStatusLabel("paid")).toBe("Paid");
  });
});

describe("buildCalendar", () => {
  const occ = [
    { date: "2026-10-02", key: "a", label: "Regions Bank", amountCents: -173806, status: "paid" as const },
    { date: "2026-10-16", key: "b", label: "Apf Edge", amountCents: -18023, status: "overdue" as const },
    { date: "2026-10-16", key: "c", label: "Aaa", amountCents: -100, status: "paid" as const },
    { date: "2026-10-16", key: "d", label: "Zzz", amountCents: -100, status: "upcoming" as const },
  ];
  const weeks = buildCalendar("2026-10", today, occ);

  it("is Sunday first, whole weeks, padded outside the month", () => {
    expect(weeks).toHaveLength(5);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    // Oct 1, 2026 is a Thursday.
    expect(weeks[0]!.map((d) => d.inMonth)).toEqual([false, false, false, false, true, true, true]);
    expect(weeks[0]![4]!.day).toBe(1);
    expect(weeks[4]!.map((d) => d.day)).toEqual([25, 26, 27, 28, 29, 30, 31]);
  });

  it("puts each item on its day, overdue first then upcoming then paid", () => {
    const day = weeks.flat().find((d) => d.date === "2026-10-16")!;
    expect(day.chips.map((c) => c.key)).toEqual(["b", "d", "c"]);
    expect(weeks.flat().find((d) => d.date === "2026-10-02")!.chips).toHaveLength(1);
  });

  it("marks today only", () => {
    expect(weeks.flat().filter((d) => d.isToday).map((d) => d.date)).toEqual([today]);
  });

  it("needs six weeks when the month starts late in the week", () => {
    // Aug 2026 starts on a Saturday and has 31 days.
    expect(buildCalendar("2026-08", today, [])).toHaveLength(6);
    // Feb 2026 starts on a Sunday and has 28 days.
    expect(buildCalendar("2026-02", today, [])).toHaveLength(4);
  });
});

describe("groupRecurring", () => {
  const item = (id: string, merchant: string, status: "suggested" | "confirmed" | "dismissed", frequency: "monthly" | "yearly" | "weekly", nextDate: string, categoryName: string | null) => ({
    id,
    merchant,
    status,
    frequency,
    nextDate,
    categoryName,
  });
  const items = [
    item("1", "B", "confirmed", "monthly", "2026-11-02", "Transfer"),
    item("2", "A", "confirmed", "yearly", "2027-02-18", null),
    item("3", "C", "dismissed", "monthly", "2026-12-01", "Bills"),
    item("4", "D", "suggested", "weekly", "2026-10-30", "Bills"),
    item("5", "E", "confirmed", "monthly", "2026-10-28", "Transfer"),
  ];

  it("by status: Active then Stopped, suggestions left out, soonest first", () => {
    const groups = groupRecurring(items, "status");
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Active", ["5", "1", "2"]],
      ["Stopped", ["3"]],
    ]);
  });

  it("by category: alphabetical, no category last", () => {
    expect(groupRecurring(items, "category").map((g) => g.label)).toEqual(["Bills", "Transfer", "No category"]);
  });

  it("by frequency: weekly to yearly", () => {
    expect(groupRecurring(items, "frequency").map((g) => g.label)).toEqual(["Monthly", "Yearly"]);
  });
});

describe("filters", () => {
  const row = { group: "expense" as const, accountId: "a1", categoryId: "c1", frequency: "monthly" as const, merchant: "YouTube Premium" };

  it("an empty filter matches everything", () => {
    expect(matchesRecurringFilters(row, EMPTY_RECURRING_FILTERS)).toBe(true);
    expect(countRecurringFilters(EMPTY_RECURRING_FILTERS)).toBe(0);
  });

  it("every section with a choice must match; choices within a section are any-of", () => {
    expect(matchesRecurringFilters(row, { ...EMPTY_RECURRING_FILTERS, types: ["income", "expense"] })).toBe(true);
    expect(matchesRecurringFilters(row, { ...EMPTY_RECURRING_FILTERS, types: ["income"] })).toBe(false);
    expect(matchesRecurringFilters(row, { ...EMPTY_RECURRING_FILTERS, accountIds: ["a2"] })).toBe(false);
    expect(matchesRecurringFilters({ ...row, accountId: null }, { ...EMPTY_RECURRING_FILTERS, accountIds: ["a1"] })).toBe(false);
    expect(matchesRecurringFilters(row, { ...EMPTY_RECURRING_FILTERS, categoryIds: ["c1"], frequencies: ["monthly"] })).toBe(true);
    expect(matchesRecurringFilters(row, { ...EMPTY_RECURRING_FILTERS, categoryIds: ["c1"], frequencies: ["yearly"] })).toBe(false);
  });

  it("searches the name, ignoring case", () => {
    expect(matchesRecurringFilters(row, { ...EMPTY_RECURRING_FILTERS, search: "tube" })).toBe(true);
    expect(matchesRecurringFilters(row, { ...EMPTY_RECURRING_FILTERS, search: "netflix" })).toBe(false);
  });

  it("counts choices", () => {
    expect(countRecurringFilters({ types: ["income"], accountIds: ["a", "b"], categoryIds: [], frequencies: ["yearly"], search: " x " })).toBe(5);
  });
});
