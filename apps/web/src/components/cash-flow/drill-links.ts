import type { FlowGroupBy } from "@budget/core";
import type { DrillTarget } from "@budget/validators";

/** Where a category, group or merchant item of a breakdown opens ("" is the uncategorized item). */
export function drillHref(by: FlowGroupBy, key: string): string {
  const kind: DrillTarget["kind"] = by === "group" ? "group" : by === "merchant" ? "merchant" : "category";
  return `/cash-flow/${kind}/${encodeURIComponent(key || "none")}`;
}
