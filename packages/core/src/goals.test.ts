import { describe, expect, it } from "vitest";

import {
  averageMonthlyChange,
  freeShareBps,
  FULL_SHARE_BPS,
  goalBudgetCents,
  goalProgress,
  goalStandingLabel,
  goalStatus,
  monthlyNeeded,
  projectedDate,
} from "./goals";

describe("goalProgress", () => {
  it("keeps targetless savings out of percentage and completion calculations", () => {
    const opts = { targetCents: null, progressCents: 1000, targetDate: null, today: "2026-10-23", averageMonthlyCents: 100, projected: null };
    expect(monthlyNeeded(opts)).toBeNull();
    expect(projectedDate(opts)).toBeNull();
    expect(goalStatus(opts)).toBe("no_target");
  });
  it("adds the manual amount and each linked account's share of its balance", () => {
    expect(goalProgress(50_000, [{ balanceCents: 1_000_000, shareBps: 6000 }, { balanceCents: 200_000, shareBps: 10_000 }])).toBe(
      50_000 + 600_000 + 200_000,
    );
  });

  it("is just the manual amount with no links", () => {
    expect(goalProgress(300_000, [])).toBe(300_000);
  });

  it("counts an overdrawn account as zero", () => {
    expect(goalProgress(0, [{ balanceCents: -50_000, shareBps: 10_000 }])).toBe(0);
  });

  it("rounds each share to a whole cent", () => {
    expect(goalProgress(0, [{ balanceCents: 1001, shareBps: 3333 }])).toBe(334);
  });
});

describe("monthlyNeeded", () => {
  it("AC-GOL-1: $12,000 in 12 months with $3,000 saved needs $750 a month", () => {
    expect(monthlyNeeded({ targetCents: 1_200_000, progressCents: 300_000, targetDate: "2027-10-31", today: "2026-10-22" })).toBe(75_000);
  });

  it("rounds up to a whole cent", () => {
    expect(monthlyNeeded({ targetCents: 1000, progressCents: 0, targetDate: "2027-01-31", today: "2026-10-22" })).toBe(334);
  });

  it("counts the current month: a target this month is the whole remainder", () => {
    expect(monthlyNeeded({ targetCents: 100_000, progressCents: 40_000, targetDate: "2026-10-31", today: "2026-10-22" })).toBe(60_000);
  });

  it("asks for the whole remainder when the date has passed", () => {
    expect(monthlyNeeded({ targetCents: 100_000, progressCents: 40_000, targetDate: "2026-01-01", today: "2026-10-22" })).toBe(60_000);
  });

  it("is null with no date or when the goal is met", () => {
    expect(monthlyNeeded({ targetCents: 100_000, progressCents: 0, targetDate: null, today: "2026-10-22" })).toBeNull();
    expect(monthlyNeeded({ targetCents: 100_000, progressCents: 100_000, targetDate: "2027-01-01", today: "2026-10-22" })).toBeNull();
    expect(monthlyNeeded({ targetCents: 100_000, progressCents: 150_000, targetDate: "2027-01-01", today: "2026-10-22" })).toBeNull();
  });
});

describe("averageMonthlyChange", () => {
  it("averages the last three months", () => {
    expect(averageMonthlyChange([999_999, 10_000, 20_000, 30_000])).toBe(20_000);
  });

  it("uses what exists when there are fewer than three", () => {
    expect(averageMonthlyChange([10_000, 30_000])).toBe(20_000);
  });

  it("is null with no history", () => {
    expect(averageMonthlyChange([])).toBeNull();
  });

  it("can be negative", () => {
    expect(averageMonthlyChange([-5000, -1000])).toBe(-3000);
  });
});

describe("projectedDate", () => {
  it("projects from the recent pace", () => {
    expect(projectedDate({ targetCents: 120_000, progressCents: 0, averageMonthlyCents: 10_000, today: "2026-10-22" })).toBe("2027-10-22");
  });

  it("rounds the months up", () => {
    expect(projectedDate({ targetCents: 25_000, progressCents: 0, averageMonthlyCents: 10_000, today: "2026-10-22" })).toBe("2027-01-22");
  });

  it("is today when the goal is already met", () => {
    expect(projectedDate({ targetCents: 100, progressCents: 100, averageMonthlyCents: null, today: "2026-10-22" })).toBe("2026-10-22");
  });

  it("is null when saving has stalled or the pace is unknown", () => {
    expect(projectedDate({ targetCents: 100_000, progressCents: 0, averageMonthlyCents: 0, today: "2026-10-22" })).toBeNull();
    expect(projectedDate({ targetCents: 100_000, progressCents: 0, averageMonthlyCents: -500, today: "2026-10-22" })).toBeNull();
    expect(projectedDate({ targetCents: 100_000, progressCents: 0, averageMonthlyCents: null, today: "2026-10-22" })).toBeNull();
  });
});

describe("goalStatus", () => {
  const base = { targetCents: 100_000, progressCents: 40_000, targetDate: "2027-06-30", projected: "2027-05-01", today: "2026-10-22" };

  it("is on track when the projection meets the date", () => {
    expect(goalStatus(base)).toBe("on_track");
    expect(goalStatus({ ...base, projected: "2027-06-30" })).toBe("on_track");
  });

  it("is behind when the projection is later", () => {
    expect(goalStatus({ ...base, projected: "2027-07-01" })).toBe("behind");
  });

  it("is complete once the target is reached, whatever the date", () => {
    expect(goalStatus({ ...base, progressCents: 100_000, targetDate: "2025-01-01" })).toBe("complete");
  });

  it("is overdue after the date passes without reaching it", () => {
    expect(goalStatus({ ...base, targetDate: "2026-10-21" })).toBe("overdue");
    expect(goalStatus({ ...base, targetDate: "2026-10-22" })).not.toBe("overdue");
  });

  it("asks for history when there is no projection and no pace to measure", () => {
    expect(goalStatus({ ...base, projected: null })).toBe("needs_history");
    expect(goalStatus({ ...base, projected: null, paceKnown: false })).toBe("needs_history");
  });

  it("is behind when the pace was measured but never reaches the target", () => {
    expect(goalStatus({ ...base, projected: null, paceKnown: true })).toBe("behind");
  });

  it("has no judgement without a target date", () => {
    expect(goalStatus({ ...base, targetDate: null, projected: null })).toBe("no_date");
  });
});

describe("goalStandingLabel", () => {
  it("describes where an active goal stands", () => {
    const label = (standing: Parameters<typeof goalStandingLabel>[0]["standing"]) => goalStandingLabel({ status: "active", standing, completedOn: null });
    expect(label("complete")).toBe("Target reached");
    expect(label("on_track")).toBe("On track");
    expect(label("behind")).toBe("Behind");
    expect(label("overdue")).toBe("Past its date");
    expect(label("needs_history")).toBe("Needs a few months of history");
    expect(label("no_date")).toBe("No target date");
    expect(label(null)).toBeNull();
  });

  it("says completed with the date, and archived", () => {
    expect(goalStandingLabel({ status: "completed", standing: null, completedOn: "2026-10-22" })).toBe("Completed Oct 22, 2026");
    expect(goalStandingLabel({ status: "completed", standing: null, completedOn: null })).toBe("Completed");
    expect(goalStandingLabel({ status: "archived", standing: null, completedOn: "2026-10-22" })).toBe("Archived");
  });
});

describe("goalBudgetCents", () => {
  it("prefers the planned amount, then what is needed, then nothing", () => {
    expect(goalBudgetCents({ status: "active", plannedMonthlyCents: 50_000, neededCents: 75_000 })).toBe(50_000);
    expect(goalBudgetCents({ status: "active", plannedMonthlyCents: null, neededCents: 75_000 })).toBe(75_000);
    expect(goalBudgetCents({ status: "active", plannedMonthlyCents: null, neededCents: null })).toBe(0);
  });

  it("sets nothing aside for completed or archived goals", () => {
    expect(goalBudgetCents({ status: "completed", plannedMonthlyCents: 50_000, neededCents: 75_000 })).toBe(0);
    expect(goalBudgetCents({ status: "archived", plannedMonthlyCents: 50_000, neededCents: null })).toBe(0);
  });

  it("allows a planned amount of zero", () => {
    expect(goalBudgetCents({ status: "active", plannedMonthlyCents: 0, neededCents: 75_000 })).toBe(0);
  });
});

describe("freeShareBps", () => {
  it("AC-GOL-2: with 60% allocated, 40% is free and 50% would not fit", () => {
    const free = freeShareBps([6000]);
    expect(free).toBe(4000);
    expect(5000 <= free).toBe(false);
    expect(4000 <= free).toBe(true);
  });

  it("is everything when nothing is allocated", () => {
    expect(freeShareBps([])).toBe(FULL_SHARE_BPS);
  });

  it("adds up several goals and never goes below zero", () => {
    expect(freeShareBps([3000, 2500])).toBe(4500);
    expect(freeShareBps([7000, 6000])).toBe(0);
  });
});
