import { describe, expect, it } from "vitest";

import {
  balanceOn,
  balanceTrend,
  creditUtilization,
  describeTrend,
  groupChange,
  overallUtilization,
  sparklinePoints,
  summarizeByGroup,
  utilizationBand,
} from "./account-overview";
import { ACCOUNT_GROUPS, ACCOUNT_TYPES, accountGroupOf, isLiability } from "./accounts";
import { formatTimeAgo } from "./dates";

describe("formatTimeAgo", () => {
  const now = Date.UTC(2026, 9, 22, 12);
  const ago = (ms: number) => formatTimeAgo(now - ms, now);
  it("uses the largest whole unit", () => {
    expect(ago(20_000)).toBe("just now");
    expect(ago(60_000)).toBe("1 minute ago");
    expect(ago(5 * 60_000)).toBe("5 minutes ago");
    expect(ago(15 * 3_600_000)).toBe("15 hours ago");
    expect(ago(86_400_000)).toBe("1 day ago");
    expect(ago(10 * 30 * 86_400_000)).toBe("10 months ago");
    expect(ago(800 * 86_400_000)).toBe("2 years ago");
  });
  it("treats a time in the future as just now", () => {
    expect(formatTimeAgo(now + 5_000, now)).toBe("just now");
  });
});

describe("account groups", () => {
  it("puts every account type in exactly one group, and liabilities only in liability groups", () => {
    for (const type of ACCOUNT_TYPES) {
      expect(ACCOUNT_GROUPS.filter((group) => group.types.includes(type))).toHaveLength(1);
      expect(accountGroupOf(type).side === "liability").toBe(isLiability(type));
    }
  });

  it("treats real estate as an asset and cash as checking, savings and cash", () => {
    expect(accountGroupOf("real_estate")).toMatchObject({ key: "real_estate", side: "asset" });
    expect(isLiability("real_estate")).toBe(false);
    expect(accountGroupOf("savings").key).toBe("cash");
    expect(accountGroupOf("cash").key).toBe("cash");
  });
});

describe("credit utilization", () => {
  it("bands: under 30 good, 30 to 50 watch, over 50 high", () => {
    expect(utilizationBand(0)).toBe("good");
    expect(utilizationBand(29)).toBe("good");
    expect(utilizationBand(30)).toBe("watch");
    expect(utilizationBand(50)).toBe("watch");
    expect(utilizationBand(51)).toBe("high");
    expect(utilizationBand(120)).toBe("high");
  });

  it("is the amount owed over the limit", () => {
    expect(creditUtilization(-25_000, 100_000)).toEqual({ owedCents: 25_000, limitCents: 100_000, percent: 25, band: "good" });
    expect(creditUtilization(-60_000, 100_000)?.band).toBe("high");
    expect(creditUtilization(-150_000, 100_000)?.percent).toBe(150);
  });

  it("is zero for a card in credit, and null without a limit", () => {
    expect(creditUtilization(5_000, 100_000)?.percent).toBe(0);
    expect(creditUtilization(-5_000, null)).toBeNull();
    expect(creditUtilization(-5_000, undefined)).toBeNull();
    expect(creditUtilization(-5_000, 0)).toBeNull();
  });

  it("combines only the cards that have a limit", () => {
    const overall = overallUtilization([
      { balanceCents: -20_000, creditLimitCents: 100_000 },
      { balanceCents: -40_000, creditLimitCents: 300_000 },
      { balanceCents: -999_900, creditLimitCents: null },
    ]);
    expect(overall).toMatchObject({ owedCents: 60_000, limitCents: 400_000, percent: 15, counted: 2, skipped: 1 });
    expect(overallUtilization([{ balanceCents: -1, creditLimitCents: null }])).toBeNull();
    expect(overallUtilization([])).toBeNull();
  });
});

describe("balance trend", () => {
  const today = "2026-10-22";
  const changes = [
    { date: "2026-10-20", cents: 5_000 },
    { date: "2026-09-30", cents: -2_000 },
    { date: "2026-08-01", cents: 1_000 },
  ];

  it("works backwards from the current balance", () => {
    expect(balanceOn(10_000, changes, today)).toBe(10_000);
    expect(balanceOn(10_000, changes, "2026-10-19")).toBe(5_000);
    expect(balanceOn(10_000, changes, "2026-09-29")).toBe(7_000);
    expect(balanceOn(10_000, changes, "2026-07-31")).toBe(6_000);
  });

  it("samples one point a week for 12 weeks, ending today", () => {
    const trend = balanceTrend(10_000, changes, today);
    expect(trend).toHaveLength(13);
    expect(trend[0]!.date).toBe("2026-07-30");
    expect(trend[12]!).toEqual({ date: today, cents: 10_000 });
    expect(trend[0]!.cents).toBe(6_000);
  });

  it("describes a trend in words", () => {
    const text = describeTrend(balanceTrend(10_000, changes, today), (c) => `$${c / 100}`);
    expect(text).toContain("from $60 to $100");
    expect(describeTrend([], String)).toBe("No balance history");
  });
});

describe("groupChange", () => {
  it("assets: more is favourable", () => {
    const change = groupChange("asset", [{ currentCents: 110_000, previousCents: 100_000 }]);
    expect(change).toMatchObject({ currentCents: 110_000, changeCents: 10_000, percent: 10, favourable: true });
  });

  it("liabilities are shown as the amount owed; less debt is favourable", () => {
    const change = groupChange("liability", [
      { currentCents: -96_200, previousCents: -100_000 },
      { currentCents: 0, previousCents: 0 },
    ]);
    expect(change).toMatchObject({ currentCents: 96_200, previousCents: 100_000, changeCents: -3_800, percent: -3.8, favourable: true });
    expect(groupChange("liability", [{ currentCents: -2, previousCents: -1 }]).favourable).toBe(false);
  });

  it("has no percent when there was nothing before, and no negative zero", () => {
    expect(groupChange("asset", [{ currentCents: 500, previousCents: 0 }]).percent).toBeNull();
    expect(groupChange("liability", []).currentCents).toBe(0);
    expect(Object.is(groupChange("liability", []).currentCents, 0)).toBe(true);
  });
});

describe("sparklinePoints", () => {
  it("scales the series into the box, high values at the top", () => {
    expect(sparklinePoints([0, 10], 100, 20, 0)).toBe("0,20 100,0");
  });
  it("centres a flat series and handles empty and single values", () => {
    expect(sparklinePoints([5, 5, 5], 100, 20, 0)).toBe("0,10 50,10 100,10");
    expect(sparklinePoints([], 100, 20)).toBe("");
    expect(sparklinePoints([3], 100, 20, 0)).toBe("50,10");
  });
});

describe("summarizeByGroup", () => {
  const accounts = [
    { type: "checking" as const, balanceCents: 100_000 },
    { type: "savings" as const, balanceCents: 100_000 },
    { type: "investment" as const, balanceCents: 200_000 },
    { type: "real_estate" as const, balanceCents: 600_000 },
    { type: "credit_card" as const, balanceCents: -30_000 },
    { type: "loan" as const, balanceCents: -270_000 },
  ];

  it("splits assets and liabilities by group and matches the net-worth totals", () => {
    const summary = summarizeByGroup(accounts);
    expect(summary.assets.totalCents).toBe(1_000_000);
    expect(summary.assets.parts.map((p) => [p.key, p.cents, p.percent])).toEqual([
      ["cash", 200_000, 20],
      ["investments", 200_000, 20],
      ["real_estate", 600_000, 60],
      ["other", 0, 0],
    ]);
    expect(summary.liabilities.totalCents).toBe(300_000);
    expect(summary.liabilities.parts.map((p) => [p.key, p.cents, p.percent])).toEqual([
      ["credit_cards", 30_000, 10],
      ["loans", 270_000, 90],
      ["other_liabilities", 0, 0],
    ]);
    expect(summary.netWorthCents).toBe(700_000);
  });

  it("is all zero for no accounts", () => {
    const summary = summarizeByGroup([]);
    expect(summary.assets.totalCents).toBe(0);
    expect(summary.netWorthCents).toBe(0);
    expect(summary.assets.parts.every((p) => p.percent === 0)).toBe(true);
  });

  it("gives an overdrawn group no share of the bar but keeps it in the total", () => {
    const summary = summarizeByGroup([
      { type: "checking", balanceCents: -10_000 },
      { type: "investment", balanceCents: 50_000 },
    ]);
    expect(summary.assets.totalCents).toBe(40_000);
    expect(summary.assets.parts.find((p) => p.key === "cash")).toMatchObject({ cents: -10_000, percent: 0 });
    expect(summary.assets.parts.find((p) => p.key === "investments")?.percent).toBe(100);
  });
});
