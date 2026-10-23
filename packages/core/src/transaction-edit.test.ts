import { describe, expect, it } from "vitest";

import {
  BULK_CLEAR_CATEGORY,
  BULK_NO_CHANGE,
  buildBulkUpdate,
  bulkDeleteMessage,
  bulkUpdateMessage,
  EMPTY_BULK_EDIT,
  hasBulkChanges,
  recommendedCategoryIds,
} from "./transaction-edit";

describe("buildBulkUpdate", () => {
  it("sends nothing when every field says no change", () => {
    expect(buildBulkUpdate(EMPTY_BULK_EDIT)).toEqual({});
    expect(hasBulkChanges(EMPTY_BULK_EDIT)).toBe(false);
  });
  it("sends only the fields that changed", () => {
    expect(buildBulkUpdate({ ...EMPTY_BULK_EDIT, merchant: "  Shell ", date: "2026-03-01" })).toEqual({ merchant: "Shell", date: "2026-03-01" });
    expect(buildBulkUpdate({ ...EMPTY_BULK_EDIT, category: "c1" })).toEqual({ categoryId: "c1" });
  });
  it("can clear the category and the notes on purpose", () => {
    expect(buildBulkUpdate({ ...EMPTY_BULK_EDIT, category: BULK_CLEAR_CATEGORY, notes: { mode: "clear", text: "ignored" } })).toEqual({
      categoryId: null,
      notes: null,
    });
  });
  it("sets notes only when there is text, and maps review status", () => {
    expect(buildBulkUpdate({ ...EMPTY_BULK_EDIT, notes: { mode: "set", text: "  " } })).toEqual({});
    expect(buildBulkUpdate({ ...EMPTY_BULK_EDIT, notes: { mode: "set", text: " trip " } })).toEqual({ notes: "trip" });
    expect(buildBulkUpdate({ ...EMPTY_BULK_EDIT, review: "reviewed" })).toEqual({ reviewed: true });
    expect(buildBulkUpdate({ ...EMPTY_BULK_EDIT, review: "needs_review" })).toEqual({ reviewed: false });
    expect(hasBulkChanges({ ...EMPTY_BULK_EDIT, category: BULK_NO_CHANGE, review: "reviewed" })).toBe(true);
  });
});

describe("messages", () => {
  it("says what changed and what was skipped", () => {
    expect(bulkUpdateMessage({ changed: 3, skipped: 0, categorySkipped: 0 })).toBe("Updated 3 transactions");
    expect(bulkUpdateMessage({ changed: 1, skipped: 2, categorySkipped: 1 })).toBe(
      "Updated 1 transaction; skipped 2 (transfers can't be edited in bulk); 1 transaction kept their split categories",
    );
    expect(bulkDeleteMessage({ count: 1, skipped: 0 })).toBe("Deleted 1 transaction");
    expect(bulkDeleteMessage({ count: 4, skipped: 2 })).toBe("Deleted 4 transactions; skipped 2 (transfers are deleted one at a time)");
  });
});

describe("recommendedCategoryIds", () => {
  const merchant = [
    { categoryId: "coffee", count: 5 },
    { categoryId: "dining", count: 2 },
  ];
  const overall = [
    { categoryId: "groceries", count: 40 },
    { categoryId: "coffee", count: 12 },
    { categoryId: "gas", count: 9 },
    { categoryId: "rent", count: 3 },
    { categoryId: "fun", count: 1 },
  ];
  it("puts the merchant's categories first, then the most used overall, without repeats", () => {
    expect(recommendedCategoryIds(merchant, overall)).toEqual(["coffee", "dining", "groceries", "gas", "rent"]);
  });
  it("respects the limit and works with no history", () => {
    expect(recommendedCategoryIds(merchant, overall, 2)).toEqual(["coffee", "dining"]);
    expect(recommendedCategoryIds([], overall, 3)).toEqual(["groceries", "coffee", "gas"]);
    expect(recommendedCategoryIds([], [])).toEqual([]);
  });
  it("breaks ties by id so the order is stable", () => {
    expect(recommendedCategoryIds([], [{ categoryId: "b", count: 1 }, { categoryId: "a", count: 1 }])).toEqual(["a", "b"]);
  });
});
