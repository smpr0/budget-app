import { formatCents, formatDateString } from "@budget/core";

import { Badge } from "@/components/ui/badge";

import type { RecurringRow } from "./recurring-dialog";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The status of a tracked item as a badge, plus the next date in words. Text always says it, color only backs it up. */
export function BillStatusBadge({ item }: { item: RecurringRow }) {
  const days = item.daysUntilNext;
  switch (item.billStatus) {
    case "overdue":
      return <Badge variant="destructive">Overdue by {plural(-days, "day")}</Badge>;
    case "due":
      return <Badge variant="outline">{days === 0 ? "Due today" : days > 0 ? `Due in ${plural(days, "day")}` : `Due ${plural(-days, "day")} ago`}</Badge>;
    case "paid":
      return <Badge variant="secondary">Paid · next {formatDateString(item.nextDate)}</Badge>;
    case "upcoming":
      return <Badge variant="secondary">Next {formatDateString(item.nextDate)}</Badge>;
    default:
      return null;
  }
}

/** "Price up" or "Price down" with what it used to be, for a confirmed item whose amount changed. */
export function priceChangeText(item: RecurringRow): string | null {
  if (item.previousAmountCents === null) return null;
  const now = Math.abs(item.expectedAmountCents);
  const before = Math.abs(item.previousAmountCents);
  return `${now > before ? "Price up" : "Price down"}: was ${formatCents(before)}, now ${formatCents(now)}`;
}
