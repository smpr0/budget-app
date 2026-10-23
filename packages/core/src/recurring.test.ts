import { describe, expect, it } from "vitest";

import { addDays, addMonthsToDate } from "./dates";
import {
  advanceAfterPayment,
  billStatus,
  billStatusLabel,
  priceChangeLabel,
  classifyGaps,
  detectRecurring,
  findPayment,
  intervalDays,
  isPossiblyCancelled,
  monthlyEquivalentCents,
  keysMatch,
  merchantKey,
  nextOccurrence,
  priceChange,
  type RecurringCandidate,
  type RecurringItemState,
} from "./recurring";

const tx = (date: string, amountCents: number, merchant: string): RecurringCandidate => ({ date, amountCents, merchant });

/** `count` charges, each `step` after the last, starting at `start`. */
const series = (merchant: string, start: string, count: number, amountCents: number, step: (d: string) => string) => {
  const out: RecurringCandidate[] = [];
  let date = start;
  for (let i = 0; i < count; i++) {
    out.push(tx(date, amountCents, merchant));
    date = step(date);
  }
  return out;
};
const monthly = (d: string) => addMonthsToDate(d, 1);

describe("merchantKey", () => {
  it("lower-cases and drops punctuation", () => {
    expect(merchantKey("Netflix.com")).toBe("netflix com");
    expect(merchantKey("  SPOTIFY  ")).toBe("spotify");
  });

  it("drops store, phone and reference numbers", () => {
    expect(merchantKey("STARBUCKS #1234 SEATTLE WA")).toBe(merchantKey("Starbucks #5678 Seattle WA"));
    expect(merchantKey("NETFLIX 866-579-7172")).toBe("netflix");
    expect(merchantKey("ACME REF X1234567")).toBe("acme ref");
  });

  it("keeps names that start with or contain a digit", () => {
    expect(merchantKey("1Password")).toBe("1password");
    expect(merchantKey("7-Eleven #442")).toBe("eleven");
  });

  it("removes payment processor prefixes", () => {
    expect(merchantKey("SQ *COFFEE HOUSE")).toBe("coffee house");
    expect(merchantKey("PAYPAL *SPOTIFY")).toBe("spotify");
  });

  it("keeps only the first three words", () => {
    expect(merchantKey("Pacific Gas and Electric Company Payment")).toBe("pacific gas and");
  });

  it("is empty for text with nothing usable", () => {
    expect(merchantKey("#### 1234")).toBe("");
  });
});

describe("billStatusLabel", () => {
  const item = (billStatus: Parameters<typeof billStatusLabel>[0]["billStatus"], daysUntilNext: number) => ({ billStatus, daysUntilNext, nextDate: "2026-11-17" });

  it("says how late an overdue bill is", () => {
    expect(billStatusLabel(item("overdue", -10))).toBe("Overdue by 10 days");
    expect(billStatusLabel(item("overdue", -3))).toBe("Overdue by 3 days");
  });

  it("says when a due bill is due, in singular and plural", () => {
    expect(billStatusLabel(item("due", 0))).toBe("Due today");
    expect(billStatusLabel(item("due", 1))).toBe("Due in 1 day");
    expect(billStatusLabel(item("due", 5))).toBe("Due in 5 days");
    expect(billStatusLabel(item("due", -1))).toBe("Due 1 day ago");
    expect(billStatusLabel(item("due", -2))).toBe("Due 2 days ago");
  });

  it("gives the next date for paid and upcoming bills", () => {
    expect(billStatusLabel(item("paid", 20))).toBe("Paid · next Nov 17, 2026");
    expect(billStatusLabel(item("upcoming", 20))).toBe("Next Nov 17, 2026");
  });

  it("has nothing to say for an item that isn't tracked", () => {
    expect(billStatusLabel(item(null, 5))).toBeNull();
  });
});

describe("priceChangeLabel", () => {
  it("shows the old and new price, up or down", () => {
    expect(priceChangeLabel(-1549, -1799)).toBe("Price up: was $15.49, now $17.99");
    expect(priceChangeLabel(-1799, -1549)).toBe("Price down: was $17.99, now $15.49");
    expect(priceChangeLabel(300000, 330000)).toBe("Price up: was $3,000.00, now $3,300.00");
  });

  it("is null without a recorded change", () => {
    expect(priceChangeLabel(null, -1799)).toBeNull();
  });
});

describe("monthlyEquivalentCents", () => {
  it("converts each frequency to an average month", () => {
    expect(monthlyEquivalentCents(1200, "monthly")).toBe(1200);
    expect(monthlyEquivalentCents(1200, "yearly")).toBe(100);
    expect(monthlyEquivalentCents(3000, "quarterly")).toBe(1000);
    expect(monthlyEquivalentCents(500, "semimonthly")).toBe(1000);
    expect(monthlyEquivalentCents(1200, "biweekly")).toBe(2600);
    expect(monthlyEquivalentCents(1200, "weekly")).toBe(5200);
  });

  it("rounds to a whole cent and keeps the sign", () => {
    expect(monthlyEquivalentCents(-1000, "weekly")).toBe(-4333);
    expect(monthlyEquivalentCents(-1599, "yearly")).toBe(-133);
  });
});

describe("keysMatch", () => {
  it("matches equal keys", () => {
    expect(keysMatch("netflix", "netflix")).toBe(true);
  });

  it("matches a typed name against the bank's longer version, either way round", () => {
    expect(keysMatch("netflix", merchantKey("NETFLIX.COM 866-579-7172"))).toBe(true);
    expect(keysMatch("netflix com", "netflix")).toBe(true);
  });

  it("only matches on a word boundary", () => {
    expect(keysMatch("net", "netflix")).toBe(false);
    expect(keysMatch("apple", "applebees")).toBe(false);
  });

  it("never matches an empty key", () => {
    expect(keysMatch("", "")).toBe(false);
    expect(keysMatch("", "netflix")).toBe(false);
  });
});

describe("nextOccurrence", () => {
  it("steps by the interval", () => {
    expect(nextOccurrence("2026-03-03", "weekly")).toBe("2026-03-10");
    expect(nextOccurrence("2026-03-03", "biweekly")).toBe("2026-03-17");
    expect(nextOccurrence("2026-03-03", "monthly")).toBe("2026-04-03");
    expect(nextOccurrence("2026-03-03", "quarterly")).toBe("2026-06-03");
    expect(nextOccurrence("2026-03-03", "yearly")).toBe("2027-03-03");
  });

  it("keeps month-end bills on the last day that exists", () => {
    expect(nextOccurrence("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(nextOccurrence("2028-01-31", "monthly")).toBe("2028-02-29");
  });

  it("handles twice a month from either half", () => {
    expect(nextOccurrence("2026-03-01", "semimonthly")).toBe("2026-03-16");
    expect(nextOccurrence("2026-03-15", "semimonthly")).toBe("2026-03-30");
    expect(nextOccurrence("2026-03-30", "semimonthly")).toBe("2026-04-15");
    expect(nextOccurrence("2026-02-15", "semimonthly")).toBe("2026-02-28");
  });
});

describe("classifyGaps", () => {
  it("recognises each rhythm", () => {
    expect(classifyGaps([7, 7, 7])).toBe("weekly");
    expect(classifyGaps([14, 14, 14])).toBe("biweekly");
    expect(classifyGaps([15, 16, 15, 14])).toBe("semimonthly");
    expect(classifyGaps([30, 31, 28, 31])).toBe("monthly");
    expect(classifyGaps([91, 92, 90])).toBe("quarterly");
    expect(classifyGaps([365, 366])).toBe("yearly");
  });

  it("allows a weekend shift", () => {
    expect(classifyGaps([31, 29, 32, 30])).toBe("monthly");
  });

  it("rejects irregular gaps and too little history", () => {
    expect(classifyGaps([10, 45, 22])).toBeNull();
    expect(classifyGaps([30])).toBeNull();
    expect(classifyGaps([])).toBeNull();
  });

  it("rejects a rhythm broken by too many odd gaps", () => {
    expect(classifyGaps([30, 61, 30, 60, 30])).toBeNull();
  });
});

describe("detectRecurring", () => {
  it("AC-REC-1: Spotify at $11.99 on the 3rd of 4 months is suggested monthly, next on the 3rd", () => {
    const found = detectRecurring(series("Spotify", "2026-01-03", 4, -1199, monthly));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      merchantKey: "spotify",
      firstDate: "2026-01-03",
      frequency: "monthly",
      expectedAmountCents: -1199,
      variable: false,
      lastDate: "2026-04-03",
      nextDate: "2026-05-03",
      occurrences: 4,
    });
  });

  it("needs three occurrences", () => {
    expect(detectRecurring(series("Spotify", "2026-01-03", 2, -1199, monthly))).toEqual([]);
    expect(detectRecurring(series("Spotify", "2026-01-03", 3, -1199, monthly))).toHaveLength(1);
  });

  it("detects weekly, every two weeks, twice a month, quarterly and yearly", () => {
    const week = (d: string) => addDays(d, 7);
    const fortnight = (d: string) => addDays(d, 14);
    const quarter = (d: string) => addMonthsToDate(d, 3);
    const year = (d: string) => addMonthsToDate(d, 12);
    const payroll = [tx("2026-01-15", 250000, "ACME PAYROLL"), tx("2026-01-31", 250000, "ACME PAYROLL"), tx("2026-02-15", 250000, "ACME PAYROLL"), tx("2026-02-28", 250000, "ACME PAYROLL")];
    const result = detectRecurring([
      ...series("Cleaner", "2026-01-05", 4, -6000, week),
      ...series("Gym", "2026-01-02", 4, -3000, fortnight),
      ...payroll,
      ...series("Insurance", "2025-01-10", 4, -42000, quarter),
      ...series("Domain", "2022-06-01", 4, -1500, year),
    ]);
    const by = Object.fromEntries(result.map((r) => [r.merchantKey, r.frequency]));
    expect(by).toEqual({ cleaner: "weekly", gym: "biweekly", "acme payroll": "semimonthly", insurance: "quarterly", domain: "yearly" });
  });

  it("finds recurring income as positive amounts", () => {
    const found = detectRecurring(series("Employer Payroll", "2026-01-01", 4, 320000, monthly));
    expect(found[0]).toMatchObject({ expectedAmountCents: 320000, frequency: "monthly" });
  });

  it("keeps money in and money out from the same merchant apart", () => {
    const found = detectRecurring([...series("Venmo", "2026-01-05", 4, -2000, monthly), ...series("Venmo", "2026-01-20", 4, 2000, monthly)]);
    expect(found).toHaveLength(2);
    expect(found.map((f) => Math.sign(f.expectedAmountCents)).sort()).toEqual([-1, 1]);
  });

  it("groups the same merchant written with different store numbers", () => {
    const found = detectRecurring([tx("2026-01-05", -1000, "GYM #12"), tx("2026-02-05", -1000, "GYM #34"), tx("2026-03-05", -1000, "GYM #56")]);
    expect(found).toHaveLength(1);
  });

  it("ignores irregular purchases, even from one merchant", () => {
    const coffee = [tx("2026-01-02", -450, "Cafe"), tx("2026-01-03", -450, "Cafe"), tx("2026-01-20", -450, "Cafe"), tx("2026-03-11", -450, "Cafe")];
    expect(detectRecurring(coffee)).toEqual([]);
  });

  it("ignores amounts that are more than 10% apart", () => {
    const wild = [tx("2026-01-05", -1000, "Shop"), tx("2026-02-05", -2000, "Shop"), tx("2026-03-05", -1000, "Shop"), tx("2026-04-05", -3000, "Shop")];
    expect(detectRecurring(wild)).toEqual([]);
  });

  it("accepts amounts within 10%", () => {
    const close = [tx("2026-01-05", -1000, "Shop"), tx("2026-02-05", -1050, "Shop"), tx("2026-03-05", -950, "Shop")];
    expect(detectRecurring(close)).toHaveLength(1);
  });

  it("uses the average of the last three for a variable bill", () => {
    const bills = [tx("2026-01-10", -9200, "Power Co"), tx("2026-02-10", -9600, "Power Co"), tx("2026-03-10", -10000, "Power Co"), tx("2026-04-10", -9400, "Power Co")];
    const [found] = detectRecurring(bills);
    expect(found).toMatchObject({ variable: true, expectedAmountCents: -Math.round((9600 + 10000 + 9400) / 3) });
  });

  it("uses the latest amount for a fixed bill", () => {
    const [found] = detectRecurring([tx("2026-01-05", -1199, "Spotify"), tx("2026-02-05", -1199, "Spotify"), tx("2026-03-05", -1205, "Spotify")]);
    expect(found).toMatchObject({ variable: false, expectedAmountCents: -1205 });
  });

  it("only counts the newest run of steady amounts, so a fresh price change waits until it repeats", () => {
    // Four charges at $15.49 then one at $17.99: the newest run (one charge) is too short, so nothing is suggested
    // until the new price has repeated. A confirmed item handles the change instead (see priceChange).
    const netflix = [...series("Netflix", "2026-01-03", 4, -1549, monthly), tx("2026-05-03", -1799, "Netflix")];
    expect(detectRecurring(netflix)).toEqual([]);
    expect(detectRecurring([...netflix, tx("2026-06-03", -1799, "Netflix"), tx("2026-07-03", -1799, "Netflix")])[0]).toMatchObject({
      expectedAmountCents: -1799,
      occurrences: 3,
    });
  });

  it("counts two charges on one day once", () => {
    const doubled = [tx("2026-01-05", -500, "X Mart"), tx("2026-01-05", -500, "X Mart"), tx("2026-02-05", -500, "X Mart"), tx("2026-03-05", -500, "X Mart")];
    expect(detectRecurring(doubled)[0]).toMatchObject({ occurrences: 3 });
  });

  it("ignores zero amounts, empty merchants and input order", () => {
    const rows = series("Spotify", "2026-01-03", 4, -1199, monthly);
    expect(detectRecurring([...rows, tx("2026-02-03", 0, "Spotify"), tx("2026-02-04", -100, "####")])).toHaveLength(1);
    expect(detectRecurring([...rows].reverse())).toEqual(detectRecurring(rows));
  });

  it("is empty for no input", () => {
    expect(detectRecurring([])).toEqual([]);
  });
});

const rent: RecurringItemState = {
  merchantKey: "landlord",
  frequency: "monthly",
  expectedAmountCents: -150000,
  variable: false,
  lastDate: "2026-02-01",
  nextDate: "2026-03-01",
};

describe("findPayment", () => {
  it("matches a payment close to the expected date and amount", () => {
    const payment = tx("2026-03-02", -150000, "Landlord");
    expect(findPayment(rent, [tx("2026-02-01", -150000, "Landlord"), payment])).toEqual(payment);
  });

  it("accepts a payment up to 5 days early and up to 20% off", () => {
    expect(findPayment(rent, [tx("2026-02-24", -150000, "Landlord")])).not.toBeNull();
    expect(findPayment(rent, [tx("2026-02-23", -150000, "Landlord")])).toBeNull();
    expect(findPayment(rent, [tx("2026-03-01", -180000, "Landlord")])).not.toBeNull();
    expect(findPayment(rent, [tx("2026-03-01", -181000, "Landlord")])).toBeNull();
  });

  it("still finds a late payment, so a paid bill doesn't stay overdue", () => {
    expect(findPayment(rent, [tx("2026-03-20", -150000, "Landlord")])).not.toBeNull();
  });

  it("finds the bank's wording of a merchant that was typed by hand", () => {
    const manual = { ...rent, merchantKey: "landlord" };
    expect(findPayment(manual, [tx("2026-03-01", -150000, "LANDLORD PROPERTY MGMT 4412")])).not.toBeNull();
  });

  it("ignores other merchants, the other direction and payments already counted", () => {
    expect(findPayment(rent, [tx("2026-03-01", -150000, "Someone Else")])).toBeNull();
    expect(findPayment(rent, [tx("2026-03-01", 150000, "Landlord")])).toBeNull();
    expect(findPayment(rent, [tx("2026-02-01", -150000, "Landlord")])).toBeNull();
  });

  it("picks the payment closest to the expected date", () => {
    const near = tx("2026-03-01", -150000, "Landlord");
    expect(findPayment(rent, [tx("2026-03-05", -150000, "Landlord"), near, tx("2026-02-27", -150000, "Landlord")])).toEqual(near);
  });
});

describe("advanceAfterPayment", () => {
  it("makes the payment the last date and the next date one interval later", () => {
    expect(advanceAfterPayment(rent, tx("2026-03-02", -150000, "Landlord"))).toEqual({ lastDate: "2026-03-02", nextDate: "2026-04-02" });
  });
});

describe("billStatus", () => {
  it("AC-REC-3: rent due on the 1st with no payment by the 4th is overdue", () => {
    expect(billStatus({ lastDate: "2026-02-01", nextDate: "2026-03-01" }, "2026-03-02")).toBe("due");
    expect(billStatus({ lastDate: "2026-02-01", nextDate: "2026-03-01" }, "2026-03-03")).toBe("due");
    expect(billStatus({ lastDate: "2026-02-01", nextDate: "2026-03-01" }, "2026-03-04")).toBe("overdue");
  });

  it("is due within a week and upcoming further out", () => {
    expect(billStatus({ lastDate: "2026-01-30", nextDate: "2026-03-01" }, "2026-02-22")).toBe("due");
    expect(billStatus({ lastDate: "2026-01-30", nextDate: "2026-03-01" }, "2026-02-21")).toBe("upcoming");
  });

  it("is paid when this month's payment is in and the next one is more than a week away", () => {
    expect(billStatus({ lastDate: "2026-03-02", nextDate: "2026-04-02" }, "2026-03-10")).toBe("paid");
  });

  it("shows the next bill as due, not paid, when it is within a week", () => {
    expect(billStatus({ lastDate: "2026-02-01", nextDate: "2026-03-01" }, "2026-02-25")).toBe("due");
  });

  it("is not paid when the next one falls in this month too (a weekly bill)", () => {
    expect(billStatus({ lastDate: "2026-03-02", nextDate: "2026-03-09" }, "2026-03-05")).toBe("due");
  });

  it("is upcoming when nothing has been paid yet and the date is far", () => {
    expect(billStatus({ lastDate: null, nextDate: "2026-06-01" }, "2026-03-01")).toBe("upcoming");
  });
});

describe("isPossiblyCancelled", () => {
  it("is true after two intervals with no payment", () => {
    const item = { frequency: "monthly" as const, lastDate: "2026-01-05", nextDate: "2026-02-05" };
    expect(isPossiblyCancelled(item, "2026-03-05")).toBe(false);
    expect(isPossiblyCancelled(item, "2026-03-07")).toBe(true);
  });

  it("falls back to the expected date when nothing was ever paid", () => {
    expect(isPossiblyCancelled({ frequency: "weekly", lastDate: null, nextDate: "2026-01-08" }, "2026-02-20")).toBe(true);
    expect(isPossiblyCancelled({ frequency: "weekly", lastDate: null, nextDate: "2026-01-08" }, "2026-01-10")).toBe(false);
  });

  it("reports interval lengths", () => {
    expect(intervalDays("monthly")).toBe(30);
  });
});

describe("priceChange", () => {
  it("AC-REC-2: a $15.49 bill that becomes $17.99 is a price increase", () => {
    expect(priceChange(-1549, -1799)).toEqual({ direction: "up", differenceCents: 250 });
  });

  it("notices a drop", () => {
    expect(priceChange(-1799, -1549)).toEqual({ direction: "down", differenceCents: 250 });
  });

  it("needs both more than $1 and more than 5%", () => {
    expect(priceChange(-1000, -1090)).toBeNull(); // $0.90
    expect(priceChange(-100000, -101500)).toBeNull(); // $15 but 1.5%
    expect(priceChange(-1000, -1101)).toEqual({ direction: "up", differenceCents: 101 });
    expect(priceChange(-1000, -1100)).toBeNull(); // exactly $1
  });

  it("works for income and ignores a zero previous amount", () => {
    expect(priceChange(300000, 330000)).toEqual({ direction: "up", differenceCents: 30000 });
    expect(priceChange(0, -500)).toBeNull();
  });
});
