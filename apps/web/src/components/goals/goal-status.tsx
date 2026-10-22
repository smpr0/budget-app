import { goalStandingLabel } from "@budget/core";

import { Badge } from "@/components/ui/badge";

import type { GoalRow } from "./goal-dialog";

/** Where a goal stands, in words (shared with the phone app through core); color only backs the text up. */
export function GoalStatusBadge({ goal }: { goal: GoalRow }) {
  const label = goalStandingLabel(goal);
  if (!label) return null;
  const variant = goal.status !== "active" ? (goal.status === "completed" ? "secondary" : "outline") : goal.standing === "behind" || goal.standing === "overdue" ? "destructive" : goal.standing === "on_track" || goal.standing === "complete" ? "secondary" : "outline";
  return <Badge variant={variant}>{label}</Badge>;
}
