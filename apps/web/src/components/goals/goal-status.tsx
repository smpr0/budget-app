import { formatDateString } from "@budget/core";

import { Badge } from "@/components/ui/badge";

import type { GoalRow } from "./goal-dialog";

/** Where a goal stands, in words (color only backs the text up). */
export function GoalStatusBadge({ goal }: { goal: GoalRow }) {
  if (goal.status === "completed") return <Badge variant="secondary">Completed{goal.completedOn ? ` ${formatDateString(goal.completedOn)}` : ""}</Badge>;
  if (goal.status === "archived") return <Badge variant="outline">Archived</Badge>;
  switch (goal.standing) {
    case "complete":
      return <Badge variant="secondary">Target reached</Badge>;
    case "on_track":
      return <Badge variant="secondary">On track</Badge>;
    case "behind":
      return <Badge variant="destructive">Behind</Badge>;
    case "overdue":
      return <Badge variant="destructive">Past its date</Badge>;
    case "needs_history":
      return <Badge variant="outline">Needs a few months of history</Badge>;
    case "no_date":
      return <Badge variant="outline">No target date</Badge>;
    default:
      return null;
  }
}
