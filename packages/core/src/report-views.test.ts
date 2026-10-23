import { describe, expect, it } from "vitest";

import type { FlowCategory, FlowRow } from "./cash-flow";
import { bucketCount, defaultBucketFor, foldPie, netByItem, netTrend, rowSide, signedShares, sumItems, treemapLayout, trendSeries, type FlowDayRow } from "./report-views";

const categories: FlowCategory[] = [
  { id: "groc", name: "Groceries", groupId: "food", groupName: "Food", kind: "expense" },
  { id: "rest", name: "Restaurants", groupId: "food", groupName: "Food", kind: "expense" },
  { id: "gas", name: "Gas", groupId: "auto", groupName: "Auto", kind: "expense" },
  { id: "pay", name: "Paychecks", groupId: "inc", groupName: "Income", kind: "income" },
];

describe("rowSide", () => {
  it("follows the category kind, and the sign when there is none", () => {
    expect(rowSide("expense", 500)).toBe("expense"); // a refund stays spending
    expect(rowSide("income", -500)).toBe("income");
    expect(rowSide(null, -500)).toBe("expense");
    expect(rowSide(undefined, 500)).toBe("income");
  });
});

describe("signedShares", () => {
  it("adds up to exactly 100", () => {
    const shares = signedShares([1, 1, 1]);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
    expect(signedShares([5, 5])).toEqual([50, 50]);
  });

  it("allows negatives, which show as negative shares of the net total", () => {
    const shares = signedShares([100_66, 50_00, -6_70]);
    expect(shares[2]).toBeLessThan(0);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
    expect(signedShares([0, 0])).toEqual([0, 0]);
    expect(signedShares([5, -5])).toEqual([0, 0]); // zero total
  });
});

describe("netByItem", () => {
  const rows: FlowRow[] = [
    { categoryId: "groc", merchant: "Safeway", incomeCents: 0, spentCents: 3000 },
    { categoryId: "groc", merchant: "Safeway", incomeCents: 500, spentCents: 0 }, // a refund
    { categoryId: "rest", merchant: "Cafe", incomeCents: 900, spentCents: 200 }, // refunds outweigh purchases
    { categoryId: "gas", merchant: "Shell", incomeCents: 0, spentCents: 4000 },
    { categoryId: null, merchant: "Cash", incomeCents: 0, spentCents: 100 },
    { categoryId: null, merchant: "Gift", incomeCents: 700, spentCents: 0 },
    { categoryId: "pay", merchant: "Acme", incomeCents: 10000, spentCents: 0 },
  ];

  it("nets refunds against their category and keeps a negative one, last, with a negative share", () => {
    const items = netByItem(rows, categories, "category", "expense");
    expect(items.map((i) => [i.name, i.cents])).toEqual([
      ["Gas", 4000],
      ["Groceries", 2500],
      ["Uncategorized", 100],
      ["Restaurants", -700],
    ]);
    expect(items.at(-1)!.share).toBeLessThan(0);
    expect(items.reduce((sum, i) => sum + i.share, 0)).toBeCloseTo(100, 5);
    expect(sumItems(items)).toBe(5900);
  });

  it("splits income from spending by category kind, with uncategorized by sign", () => {
    expect(netByItem(rows, categories, "category", "income").map((i) => [i.name, i.cents])).toEqual([
      ["Paychecks", 10000],
      ["Uncategorized", 700],
    ]);
  });

  it("groups by group and by merchant", () => {
    expect(netByItem(rows, categories, "group", "expense").map((i) => [i.name, i.cents])).toEqual([
      ["Auto", 4000],
      ["Food", 1800],
      ["Uncategorized", 100],
    ]);
    expect(netByItem(rows, categories, "merchant", "expense")[0]).toMatchObject({ name: "Shell", cents: 4000 });
  });
});

describe("foldPie", () => {
  const items = Array.from({ length: 15 }, (_, i) => ({ key: `k${i}`, name: `Item ${i}`, cents: 1000 - i * 10 }));

  it("keeps the biggest 12 and folds the rest into Everything else, adding up to 100", () => {
    const slices = foldPie(items, 12);
    expect(slices).toHaveLength(13);
    const other = slices.at(-1)!;
    expect(other).toMatchObject({ name: "Everything else", other: true, count: 3 });
    expect(other.cents).toBe(items.slice(12).reduce((sum, i) => sum + i.cents, 0));
    expect(slices.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(100, 5);
  });

  it("folds nothing when everything fits and leaves out negatives", () => {
    const slices = foldPie([{ key: "a", name: "A", cents: 300 }, { key: "b", name: "B", cents: 100 }, { key: "c", name: "C", cents: -50 }]);
    expect(slices.map((s) => s.key)).toEqual(["a", "b"]);
    expect(slices.map((s) => s.share)).toEqual([75, 25]);
    expect(foldPie([])).toEqual([]);
  });
});

describe("treemapLayout", () => {
  const items = [
    { key: "a", cents: 600 },
    { key: "b", cents: 250 },
    { key: "c", cents: 100 },
    { key: "d", cents: 50 },
    { key: "neg", cents: -5 },
  ];

  it("gives each positive item an area in proportion to its amount and tiles the box exactly", () => {
    const tiles = treemapLayout(items, 400, 250);
    expect(tiles.map((t) => t.key).sort()).toEqual(["a", "b", "c", "d"]);
    const area = (t: { w: number; h: number }) => t.w * t.h;
    expect(tiles.reduce((sum, t) => sum + area(t), 0)).toBeCloseTo(400 * 250, 4);
    for (const tile of tiles) {
      expect(area(tile) / (400 * 250)).toBeCloseTo(items.find((i) => i.key === tile.key)!.cents / 1000, 6);
      expect(tile.x).toBeGreaterThanOrEqual(-1e-9);
      expect(tile.y).toBeGreaterThanOrEqual(-1e-9);
      expect(tile.x + tile.w).toBeLessThanOrEqual(400 + 1e-6);
      expect(tile.y + tile.h).toBeLessThanOrEqual(250 + 1e-6);
    }
  });

  it("does not overlap tiles", () => {
    const tiles = treemapLayout(items, 400, 250);
    for (const a of tiles) {
      for (const b of tiles) {
        if (a === b) continue;
        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        expect(overlapX <= 1e-6 || overlapY <= 1e-6).toBe(true);
      }
    }
  });

  it("is empty with nothing to draw", () => {
    expect(treemapLayout([], 100, 100)).toEqual([]);
    expect(treemapLayout([{ key: "x", cents: 0 }], 100, 100)).toEqual([]);
    expect(treemapLayout([{ key: "x", cents: 5 }], 0, 100)).toEqual([]);
    expect(treemapLayout([{ key: "x", cents: 5 }], 100, 50)).toEqual([{ key: "x", x: 0, y: 0, w: 100, h: 50 }]);
  });
});

describe("trendSeries", () => {
  const rows: FlowDayRow[] = [
    { date: "2026-09-05", categoryId: "pay", incomeCents: 5000, spentCents: 0 },
    { date: "2026-09-10", categoryId: "groc", incomeCents: 0, spentCents: 1000 },
    { date: "2026-10-02", categoryId: "pay", incomeCents: 6000, spentCents: 0 },
    { date: "2026-10-03", categoryId: "gas", incomeCents: 0, spentCents: 400 },
    { date: "2026-10-04", categoryId: "rest", incomeCents: 0, spentCents: 100 },
  ];
  const range = { from: "2026-08-15", to: "2026-10-31" };

  it("totals each bucket with net and savings rate, and marks the unfinished one", () => {
    const { buckets } = trendSeries(rows, categories, "month", range, "2026-10-23");
    expect(buckets.map((b) => [b.key, b.incomeCents, b.spentCents, b.netCents])).toEqual([
      ["2026-08", 0, 0, 0],
      ["2026-09", 5000, 1000, 4000],
      ["2026-10", 6000, 500, 5500],
    ]);
    expect(buckets[0]!.savingsRate).toBeNull();
    expect(buckets[1]!.savingsRate).toBe(80);
    expect(buckets.map((b) => b.partial)).toEqual([false, false, true]);
  });

  it("stacks by category, folding small ones into Other", () => {
    const { buckets, stacks } = trendSeries(rows, categories, "month", range, "2026-10-23", { stackBy: "category", maxStacks: 3 });
    expect(stacks.map((s) => s.name)).toEqual(["Paychecks", "Groceries", "Other"]);
    expect(buckets[2]!.stacks).toEqual({ pay: { income: 6000, spent: 0 }, other: { income: 0, spent: 500 } });
    // Stacks add up to the bucket's totals.
    for (const bucket of buckets) {
      const entries = Object.values(bucket.stacks);
      expect(entries.reduce((sum, e) => sum + e.income, 0)).toBe(bucket.incomeCents);
      expect(entries.reduce((sum, e) => sum + e.spent, 0)).toBe(bucket.spentCents);
    }
  });

  it("stacks by group", () => {
    const { stacks } = trendSeries(rows, categories, "month", range, "2026-10-23", { stackBy: "group" });
    expect(stacks.map((s) => s.name).sort()).toEqual(["Auto", "Food", "Income"]);
  });

  it("buckets by week and picks a sensible default bucket", () => {
    const weeks = trendSeries(rows, categories, "week", { from: "2026-10-01", to: "2026-10-11" }, "2026-10-23").buckets;
    expect(weeks.map((b) => b.key)).toEqual(["2026-09-28", "2026-10-05"]);
    expect(bucketCount("day", { from: "2026-10-01", to: "2026-10-31" })).toBe(31);
    expect(defaultBucketFor({ from: "2026-10-01", to: "2026-10-31" })).toBe("day");
    expect(defaultBucketFor({ from: "2026-01-01", to: "2026-12-31" })).toBe("week");
    expect(defaultBucketFor({ from: "2022-01-01", to: "2026-12-31" })).toBe("month");
  });
});

describe("netTrend", () => {
  const rows: FlowDayRow[] = [
    { date: "2026-10-02", categoryId: "groc", incomeCents: 0, spentCents: 1000 },
    { date: "2026-10-03", categoryId: "groc", incomeCents: 300, spentCents: 0 },
    { date: "2026-10-04", categoryId: "pay", incomeCents: 5000, spentCents: 0 },
    { date: "2026-10-05", categoryId: null, incomeCents: 0, spentCents: 50 },
  ];

  it("plots purchases above the line and refunds below, leaving income out of spending", () => {
    const points = netTrend(rows, categories, "expense", "month", { from: "2026-10-01", to: "2026-10-31" }, "2026-10-23");
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ mainCents: 1050, belowCents: 300 });
  });

  it("plots income on the other tab", () => {
    const points = netTrend(rows, categories, "income", "month", { from: "2026-10-01", to: "2026-10-31" }, "2026-10-23");
    expect(points[0]).toMatchObject({ mainCents: 5000, belowCents: 0 });
  });
});
