import { describe, expect, it } from "vitest";

import {
  addBuckets,
  averageMain,
  bucketAxisLabel,
  bucketBounds,
  bucketKeyOf,
  bucketLabel,
  bucketRange,
  dominantSide,
  drillRowsToCsv,
  drillSeries,
  groupRowsByDate,
  isPartialBucket,
  isValidBucketKey,
  sortRows,
  summarizeRows,
  weekStart,
} from "./drilldown";

describe("buckets", () => {
  it("starts weeks on Monday", () => {
    expect(weekStart("2026-10-22")).toBe("2026-10-19"); // a Thursday
    expect(weekStart("2026-10-19")).toBe("2026-10-19");
    expect(weekStart("2026-10-25")).toBe("2026-10-19"); // Sunday belongs to the week before
    expect(weekStart("2026-10-26")).toBe("2026-10-26");
    expect(weekStart("2026-01-01")).toBe("2025-12-29"); // across the year boundary
  });

  it("keys a date into every kind of bucket", () => {
    expect(bucketKeyOf("2026-10-22", "day")).toBe("2026-10-22");
    expect(bucketKeyOf("2026-10-22", "week")).toBe("2026-10-19");
    expect(bucketKeyOf("2026-10-22", "month")).toBe("2026-10");
    expect(bucketKeyOf("2026-10-22", "quarter")).toBe("2026-Q4");
    expect(bucketKeyOf("2026-10-22", "year")).toBe("2026");
  });

  it("gives bounds and steps across month and year ends", () => {
    expect(bucketBounds("week", "2026-10-19")).toEqual({ from: "2026-10-19", to: "2026-10-25" });
    expect(bucketBounds("day", "2026-02-28")).toEqual({ from: "2026-02-28", to: "2026-02-28" });
    expect(bucketBounds("quarter", "2026-Q1")).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    expect(addBuckets("day", "2026-03-01", -1)).toBe("2026-02-28");
    expect(addBuckets("week", "2025-12-29", 1)).toBe("2026-01-05");
    expect(addBuckets("month", "2026-01", -1)).toBe("2025-12");
    expect(bucketRange("week", "2026-10-05", "2026-10-19")).toEqual(["2026-10-05", "2026-10-12", "2026-10-19"]);
    expect(bucketRange("day", "2026-10-02", "2026-10-01")).toEqual([]);
  });

  it("labels buckets", () => {
    expect(bucketLabel("day", "2026-10-22")).toBe("Oct 22, 2026");
    expect(bucketLabel("week", "2026-10-19")).toBe("Oct 19 - Oct 25, 2026");
    expect(bucketLabel("week", "2025-12-29")).toBe("Dec 29, 2025 - Jan 4, 2026");
    expect(bucketLabel("month", "2026-10")).toBe("October 2026");
    expect(bucketLabel("quarter", "2026-Q2")).toBe("April - June 2026");
    expect(bucketAxisLabel("day", "2026-10-02")).toBe("2");
    expect(bucketAxisLabel("week", "2026-10-19")).toBe("Oct 19");
    expect(bucketAxisLabel("month", "2026-10")).toBe("Oct");
  });

  it("validates keys against their type", () => {
    expect(isValidBucketKey("day", "2026-10-22")).toBe(true);
    expect(isValidBucketKey("day", "2026-10")).toBe(false);
    expect(isValidBucketKey("week", "2026-10-19")).toBe(true);
    expect(isValidBucketKey("week", "2026-10-22")).toBe(false); // not a Monday
    expect(isValidBucketKey("month", "2026-Q4")).toBe(false);
    expect(isValidBucketKey("quarter", "2026-Q4")).toBe(true);
    expect(isValidBucketKey("year", "2026")).toBe(true);
    expect(isValidBucketKey("year", "2026-13")).toBe(false);
  });

  it("marks only the unfinished week, month, quarter or year as partial", () => {
    expect(isPartialBucket("week", "2026-10-19", "2026-10-22")).toBe(true);
    expect(isPartialBucket("week", "2026-10-12", "2026-10-22")).toBe(false);
    expect(isPartialBucket("month", "2026-10", "2026-10-22")).toBe(true);
    expect(isPartialBucket("day", "2026-10-22", "2026-10-22")).toBe(false);
  });
});

describe("drillSeries", () => {
  const rows = [
    { date: "2026-10-05", amountCents: -1000 },
    { date: "2026-10-06", amountCents: -500 },
    { date: "2026-10-07", amountCents: 300 }, // a refund
    { date: "2026-09-30", amountCents: -200 },
  ];

  it("plots spending above the line and credits below, per week", () => {
    const points = drillSeries(rows, "expense", "week", "2026-09-28", "2026-10-05", "2026-10-22");
    expect(points.map((p) => [p.key, p.mainCents, p.belowCents])).toEqual([
      ["2026-09-28", 200, 0],
      ["2026-10-05", 1500, 300],
    ]);
  });

  it("flips for income and fills empty buckets", () => {
    const points = drillSeries(rows, "income", "day", "2026-10-06", "2026-10-08", "2026-10-22");
    expect(points.map((p) => [p.key, p.mainCents, p.belowCents])).toEqual([
      ["2026-10-06", 0, 500],
      ["2026-10-07", 300, 0],
      ["2026-10-08", 0, 0],
    ]);
  });

  it("averages from the first active bucket to the last finished one", () => {
    const points = drillSeries(rows, "expense", "month", "2026-07", "2026-10", "2026-10-22");
    // July and August are empty before the data starts; October is unfinished.
    expect(averageMain(points)).toBe(200);
    expect(averageMain(drillSeries([], "expense", "month", "2026-07", "2026-10", "2026-10-22"))).toBeNull();
    // With only the unfinished bucket to go on, it is used rather than giving nothing.
    expect(averageMain(drillSeries(rows, "expense", "month", "2026-10", "2026-10", "2026-10-22"))).toBe(1500);
  });

  it("picks the dominant side", () => {
    expect(dominantSide(rows)).toBe("expense");
    expect(dominantSide([{ date: "2026-10-01", amountCents: 900 }, { date: "2026-10-02", amountCents: -100 }])).toBe("income");
    expect(dominantSide([])).toBe("expense");
  });
});

describe("summarizeRows", () => {
  it("summarizes spending, counting credits against it", () => {
    const summary = summarizeRows(
      [
        { date: "2026-10-05", amountCents: -1000 },
        { date: "2026-10-09", amountCents: -500 },
        { date: "2026-10-07", amountCents: 300 },
      ],
      "expense",
    );
    expect(summary).toEqual({ count: 3, totalCents: 1200, largestCents: 1000, averageCents: 400, firstDate: "2026-10-05", lastDate: "2026-10-09" });
  });

  it("summarizes income", () => {
    expect(summarizeRows([{ date: "2026-10-05", amountCents: 1000 }, { date: "2026-10-06", amountCents: 501 }], "income")).toMatchObject({
      totalCents: 1501,
      largestCents: 1000,
      averageCents: 751, // 750.5 rounds up
    });
  });

  it("is empty-safe", () => {
    expect(summarizeRows([], "expense")).toEqual({ count: 0, totalCents: 0, largestCents: null, averageCents: null, firstDate: null, lastDate: null });
  });
});

describe("list order", () => {
  const rows = [
    { id: "a", date: "2026-10-05", amountCents: -100 },
    { id: "b", date: "2026-10-07", amountCents: -900 },
    { id: "c", date: "2026-10-07", amountCents: 300 },
  ];

  it("sorts without touching the input", () => {
    expect(sortRows(rows, "date-desc").map((r) => r.id)).toEqual(["b", "c", "a"]);
    expect(sortRows(rows, "date-asc").map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(sortRows(rows, "amount-desc").map((r) => r.id)).toEqual(["b", "c", "a"]);
    expect(sortRows(rows, "amount-asc").map((r) => r.id)).toEqual(["a", "c", "b"]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("groups under date headings with day totals", () => {
    expect(groupRowsByDate(sortRows(rows, "date-desc"))).toEqual([
      { date: "2026-10-07", rows: [rows[1], rows[2]], totalCents: -600 },
      { date: "2026-10-05", rows: [rows[0]], totalCents: -100 },
    ]);
  });

  it("writes a CSV with plain amounts and a header", () => {
    const csv = drillRowsToCsv([{ date: "2026-10-05", amountCents: -1234, merchant: "Shop, Inc", categoryName: null, accountName: "Checking", notes: null }]);
    expect(csv).toContain("Date,Merchant,Category,Account,Amount,Notes");
    expect(csv).toContain('2026-10-05,"Shop, Inc",Uncategorized,Checking,-12.34,');
  });
});
