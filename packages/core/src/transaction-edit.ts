// ---- Edit multiple ------------------------------------------------------------------------------------------------

/** What the "Edit N transactions" panel holds. Every field starts as "no change". */
export type BulkEditState = {
  merchant: string;
  /** `NO_CHANGE`, `CLEAR_CATEGORY` or a category id. */
  category: string;
  /** "YYYY-MM-DD", or "" for no change. */
  date: string;
  notes: { mode: "keep" | "set" | "clear"; text: string };
  review: "keep" | "reviewed" | "needs_review";
};

export const BULK_NO_CHANGE = "__keep";
export const BULK_CLEAR_CATEGORY = "none";

export const EMPTY_BULK_EDIT: BulkEditState = {
  merchant: "",
  category: BULK_NO_CHANGE,
  date: "",
  notes: { mode: "keep", text: "" },
  review: "keep",
};

/** The fields `transaction.bulkUpdate` accepts: only the ones the person changed are present. */
export type BulkUpdate = {
  merchant?: string;
  categoryId?: string | null;
  date?: string;
  notes?: string | null;
  reviewed?: boolean;
};

/** Builds the update from the panel: only changed fields, with blank text counting as no change (notes can be cleared on purpose). */
export function buildBulkUpdate(state: BulkEditState): BulkUpdate {
  const update: BulkUpdate = {};
  if (state.merchant.trim()) update.merchant = state.merchant.trim();
  if (state.category === BULK_CLEAR_CATEGORY) update.categoryId = null;
  else if (state.category !== BULK_NO_CHANGE) update.categoryId = state.category;
  if (state.date) update.date = state.date;
  if (state.notes.mode === "clear") update.notes = null;
  else if (state.notes.mode === "set" && state.notes.text.trim()) update.notes = state.notes.text.trim();
  if (state.review === "reviewed") update.reviewed = true;
  if (state.review === "needs_review") update.reviewed = false;
  return update;
}

export const hasBulkChanges = (state: BulkEditState) => Object.keys(buildBulkUpdate(state)).length > 0;

/** Toast text after a bulk update: how many changed, and how many were skipped and why. */
export function bulkUpdateMessage(result: { changed: number; skipped: number; categorySkipped: number }): string {
  const plural = (n: number) => `${n} transaction${n === 1 ? "" : "s"}`;
  const parts = [`Updated ${plural(result.changed)}`];
  if (result.skipped > 0) parts.push(`skipped ${result.skipped} (transfers can't be edited in bulk)`);
  if (result.categorySkipped > 0) parts.push(`${plural(result.categorySkipped)} kept their split categories`);
  return parts.join("; ");
}

/** Toast text after a bulk delete. */
export function bulkDeleteMessage(result: { count: number; skipped: number }): string {
  const deleted = `Deleted ${result.count} transaction${result.count === 1 ? "" : "s"}`;
  return result.skipped > 0 ? `${deleted}; skipped ${result.skipped} (transfers are deleted one at a time)` : deleted;
}

// ---- Recommended categories ----------------------------------------------------------------------------------------

export type CategoryUsage = { categoryId: string; count: number };

/**
 * The categories to suggest first in the category picker: the ones this merchant's transactions already use (most used
 * first), then the household's most used overall, without repeats, up to `limit`.
 */
export function recommendedCategoryIds(
  forMerchant: readonly CategoryUsage[],
  overall: readonly CategoryUsage[],
  limit = 5,
): string[] {
  const byCount = (usage: readonly CategoryUsage[]) =>
    [...usage].sort((a, b) => b.count - a.count || a.categoryId.localeCompare(b.categoryId)).map((u) => u.categoryId);
  return [...new Set([...byCount(forMerchant), ...byCount(overall)])].slice(0, limit);
}
