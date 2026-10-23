import type { AccountType } from "./accounts";
import { addDays, addMonthsToDate, monthBounds, type DateString } from "./dates";
import type { Cents } from "./money";
import type { RuleMatchType } from "./rules";

// Sample data for the demo: a made-up household with about six months of history, built from `today` alone so it never
// goes stale. Pure code (no clock, no Math.random): the same date always gives the same data. Category names must be
// names from DEFAULT_CATEGORY_GROUPS; the API looks them up when it writes the rows.

export type DemoAccount = {
  key: string;
  name: string;
  type: AccountType;
  institution: string;
  /** Liabilities are negative. */
  openingBalanceCents: Cents;
  /** Credit cards only. */
  creditLimitCents?: Cents;
};

export type DemoTransaction = {
  accountKey: string;
  date: DateString;
  /** Negative is money out. */
  amountCents: Cents;
  merchant: string;
  /** Null for uncategorized transactions and for ones that are split. */
  categoryName: string | null;
  notes?: string;
};

/** Money moved between two accounts; `amountCents` is positive. */
export type DemoTransfer = { fromKey: string; toKey: string; date: DateString; amountCents: Cents };

/** Divides the transaction at `transactionIndex` (in `transactions`); the parts add up to its amount. */
export type DemoSplit = { transactionIndex: number; parts: { categoryName: string; amountCents: Cents }[] };

export type DemoRule = { merchantMatch: RuleMatchType; merchantValue: string; categoryName: string };

export type DemoBudget = { categoryName: string; amountCents: Cents; rollover: boolean };

export type DemoGoal = {
  name: string;
  targetCents: Cents;
  targetDate: DateString;
  plannedMonthlyCents: Cents | null;
  manualCents: Cents;
  links: { accountKey: string; shareBps: number }[];
};

export type DemoData = {
  accounts: DemoAccount[];
  transactions: DemoTransaction[];
  transfers: DemoTransfer[];
  splits: DemoSplit[];
  rules: DemoRule[];
  /** First day of the month the budgets start in. */
  budgetMonth: DateString;
  budgets: DemoBudget[];
  goals: DemoGoal[];
};

/** A demo user, and everything in their household, is deleted this long after they started. */
export const DEMO_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** How many months back the history starts (this month counts as the last of six). */
const HISTORY_MONTHS = 5;

const dollars = (amount: number): Cents => Math.round(amount * 100);

/** A small seeded random number generator (mulberry32): same seed, same sequence. */
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ACCOUNTS: DemoAccount[] = [
  { key: "checking", name: "Everyday Checking", type: "checking", institution: "First Federal", openingBalanceCents: dollars(3800) },
  { key: "savings", name: "High-Yield Savings", type: "savings", institution: "First Federal", openingBalanceCents: dollars(6200) },
  { key: "visa", name: "Rewards Visa", type: "credit_card", institution: "Chase", openingBalanceCents: -dollars(350), creditLimitCents: dollars(10000) },
  { key: "mastercard", name: "Travel Mastercard", type: "credit_card", institution: "Capital One", openingBalanceCents: -dollars(1850), creditLimitCents: dollars(5000) },
  { key: "brokerage", name: "Brokerage", type: "investment", institution: "Fidelity", openingBalanceCents: dollars(18400) },
  { key: "retirement", name: "401(k)", type: "investment", institution: "Fidelity", openingBalanceCents: dollars(42500) },
  { key: "home", name: "Home (estimated value)", type: "real_estate", institution: "Estimate", openingBalanceCents: dollars(385000) },
  { key: "car", name: "Car loan", type: "loan", institution: "Toyota Financial", openingBalanceCents: -dollars(14200) },
];

const RULES: DemoRule[] = [
  { merchantMatch: "contains", merchantValue: "Starbucks", categoryName: "Coffee shops" },
  { merchantMatch: "contains", merchantValue: "Shell", categoryName: "Gas" },
  { merchantMatch: "startsWith", merchantValue: "Trader Joe", categoryName: "Groceries" },
];

// Expense budgets for the current month (some will be over, some under); the paycheck budget is for income.
const BUDGETS: DemoBudget[] = [
  { categoryName: "Paycheck", amountCents: dollars(5700), rollover: false },
  { categoryName: "Rent & mortgage", amountCents: dollars(1650), rollover: false },
  { categoryName: "Utilities", amountCents: dollars(160), rollover: false },
  { categoryName: "Groceries", amountCents: dollars(600), rollover: true },
  { categoryName: "Restaurants", amountCents: dollars(220), rollover: true },
  { categoryName: "Coffee shops", amountCents: dollars(30), rollover: false },
  { categoryName: "Gas", amountCents: dollars(160), rollover: false },
  { categoryName: "General shopping", amountCents: dollars(250), rollover: false },
  { categoryName: "Fitness", amountCents: dollars(45), rollover: false },
  { categoryName: "Subscriptions", amountCents: dollars(35), rollover: false },
  { categoryName: "Phone", amountCents: dollars(85), rollover: false },
  { categoryName: "Internet", amountCents: dollars(70), rollover: false },
  { categoryName: "Insurance", amountCents: dollars(160), rollover: false },
  { categoryName: "Medical", amountCents: dollars(100), rollover: false },
];

type Draft = DemoTransaction & { splitParts?: DemoSplit["parts"] };

export function buildDemoData(today: DateString): DemoData {
  const random = createRandom(20260101);
  const between = (low: number, high: number) => low + random() * (high - low);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;

  const thisMonth = monthBounds(today).start;
  const firstMonth = addMonthsToDate(thisMonth, -HISTORY_MONTHS);
  const months = Array.from({ length: HISTORY_MONTHS + 1 }, (_, i) => addMonthsToDate(firstMonth, i));
  const onDay = (monthStart: DateString, day: number) => addDays(monthStart, day - 1);

  const drafts: Draft[] = [];
  const transfers: DemoTransfer[] = [];
  const add = (draft: Draft) => {
    if (draft.date >= firstMonth && draft.date <= today) drafts.push(draft);
  };
  const addTransfer = (transfer: DemoTransfer) => {
    if (transfer.date >= firstMonth && transfer.date <= today) transfers.push(transfer);
  };

  // Paychecks every other Friday.
  for (let date = "2026-01-02"; date <= today; date = addDays(date, 14)) {
    add({ accountKey: "checking", date, amountCents: dollars(2850), merchant: "ACME Corp Payroll", categoryName: "Paycheck" });
  }
  for (let date = addDays("2026-01-02", -14); date >= firstMonth; date = addDays(date, -14)) {
    add({ accountKey: "checking", date, amountCents: dollars(2850), merchant: "ACME Corp Payroll", categoryName: "Paycheck" });
  }

  for (const month of months) {
    // Bills and subscriptions: same day each month, so they are recognised as recurring.
    add({ accountKey: "checking", date: onDay(month, 1), amountCents: -dollars(1650), merchant: "Wells Home Loans Mortgage", categoryName: "Rent & mortgage" });
    add({ accountKey: "checking", date: onDay(month, 8), amountCents: -dollars(Math.round(between(130, 150) * 100) / 100), merchant: "City Power & Water", categoryName: "Utilities" });
    add({ accountKey: "checking", date: onDay(month, 12), amountCents: -dollars(85), merchant: "Verizon Wireless", categoryName: "Phone" });
    add({ accountKey: "checking", date: onDay(month, 15), amountCents: -dollars(70), merchant: "Comcast Xfinity", categoryName: "Internet" });
    add({ accountKey: "checking", date: onDay(month, 18), amountCents: -dollars(160), merchant: "State Farm Insurance", categoryName: "Insurance" });
    add({ accountKey: "checking", date: onDay(month, 3), amountCents: -dollars(24.99), merchant: "Planet Fitness", categoryName: "Fitness" });
    add({ accountKey: "visa", date: onDay(month, 5), amountCents: -dollars(15.49), merchant: "Netflix", categoryName: "Subscriptions" });
    add({ accountKey: "visa", date: onDay(month, 9), amountCents: -dollars(11.99), merchant: "Spotify", categoryName: "Subscriptions" });
    add({ accountKey: "savings", date: onDay(month, 28), amountCents: dollars(Math.round(between(22, 30))), merchant: "Interest Payment", categoryName: "Interest" });

    // Spending that varies.
    for (let i = 0; i < 5; i++) {
      add({ accountKey: "checking", date: onDay(month, 1 + Math.floor(random() * 28)), amountCents: -dollars(between(55, 150)), merchant: pick(["Whole Foods", "Trader Joe's", "Safeway", "Kroger"]), categoryName: "Groceries" });
    }
    for (let i = 0; i < 5; i++) {
      add({ accountKey: "visa", date: onDay(month, 1 + Math.floor(random() * 28)), amountCents: -dollars(between(18, 70)), merchant: pick(["Chipotle", "Olive Garden", "Thai Orchid", "Local Pizza Co"]), categoryName: "Restaurants" });
    }
    for (let i = 0; i < 6; i++) {
      add({ accountKey: "visa", date: onDay(month, 1 + Math.floor(random() * 28)), amountCents: -dollars(between(4, 9)), merchant: "Starbucks", categoryName: "Coffee shops" });
    }
    for (let i = 0; i < 3; i++) {
      add({ accountKey: "visa", date: onDay(month, 1 + Math.floor(random() * 28)), amountCents: -dollars(between(32, 58)), merchant: pick(["Shell", "Chevron"]), categoryName: "Gas" });
    }
    for (let i = 0; i < 2; i++) {
      add({ accountKey: "mastercard", date: onDay(month, 1 + Math.floor(random() * 28)), amountCents: -dollars(between(40, 140)), merchant: pick(["Target", "Amazon", "Nordstrom Rack", "Best Buy"]), categoryName: "General shopping" });
    }
    add({ accountKey: "mastercard", date: onDay(month, 21), amountCents: -dollars(between(12, 32)), merchant: "AMC Theatres", categoryName: "Movies & games" });
    add({ accountKey: "checking", date: onDay(month, 14), amountCents: -dollars(between(8, 35)), merchant: "CVS Pharmacy", categoryName: "Pharmacy" });
    // A couple of transactions nobody has categorized yet.
    add({ accountKey: "checking", date: onDay(month, 10), amountCents: -dollars(between(10, 40)), merchant: "SQ *CORNER MARKET", categoryName: null });
    add({ accountKey: "checking", date: onDay(month, 23), amountCents: -dollars(between(20, 60)), merchant: "Venmo Payment", categoryName: null });

    // Money moves.
    addTransfer({ fromKey: "checking", toKey: "savings", date: onDay(month, 2), amountCents: dollars(800) });
    addTransfer({ fromKey: "checking", toKey: "brokerage", date: onDay(month, 16), amountCents: dollars(300) });
    addTransfer({ fromKey: "checking", toKey: "car", date: onDay(month, 20), amountCents: dollars(385) });
    addTransfer({ fromKey: "checking", toKey: "mastercard", date: onDay(month, 25), amountCents: dollars(200) });
  }

  // Two big shopping trips divided between groceries and household shopping.
  for (const [offset, day] of [[1, 12], [4, 12]] as const) {
    const total = dollars(between(180, 260));
    const shopping = Math.round(total * 0.3);
    add({
      accountKey: "visa",
      date: onDay(months[offset]!, day),
      amountCents: -total,
      merchant: "Costco",
      categoryName: null,
      splitParts: [
        { categoryName: "Groceries", amountCents: -(total - shopping) },
        { categoryName: "General shopping", amountCents: -shopping },
      ],
    });
  }

  // The Visa is paid in full each month for the month before.
  for (const month of months) {
    const previous = addMonthsToDate(month, -1);
    const next = addMonthsToDate(previous, 1);
    const charged = drafts
      .filter((d) => d.accountKey === "visa" && d.date >= previous && d.date < next)
      .reduce((sum, d) => sum - d.amountCents, 0);
    if (charged > 0) addTransfer({ fromKey: "checking", toKey: "visa", date: onDay(month, 25), amountCents: charged });
  }

  // The latest Netflix charge is a price rise (more than $1 and 5%, but under the 10% a bill can vary and still be recognised), so the demo has a price change to show.
  const lastNetflix = drafts.filter((d) => d.merchant === "Netflix").sort((a, b) => b.date.localeCompare(a.date))[0];
  if (lastNetflix) lastNetflix.amountCents = -dollars(16.99);

  drafts.sort((a, b) => a.date.localeCompare(b.date) || a.merchant.localeCompare(b.merchant) || a.amountCents - b.amountCents);
  const splits: DemoSplit[] = [];
  const transactions = drafts.map(({ splitParts, ...transaction }, index) => {
    if (splitParts) splits.push({ transactionIndex: index, parts: splitParts });
    return transaction;
  });
  transfers.sort((a, b) => a.date.localeCompare(b.date) || a.toKey.localeCompare(b.toKey));

  return {
    accounts: ACCOUNTS,
    transactions,
    transfers,
    splits,
    rules: RULES,
    budgetMonth: thisMonth,
    budgets: BUDGETS,
    goals: [
      {
        name: "Emergency fund",
        targetCents: dollars(15000),
        targetDate: addMonthsToDate(thisMonth, 12),
        plannedMonthlyCents: null,
        manualCents: 0,
        links: [{ accountKey: "savings", shareBps: 10000 }],
      },
      {
        name: "Summer vacation",
        targetCents: dollars(3000),
        targetDate: addMonthsToDate(thisMonth, 8),
        plannedMonthlyCents: dollars(250),
        manualCents: dollars(1150),
        links: [],
      },
    ],
  };
}
