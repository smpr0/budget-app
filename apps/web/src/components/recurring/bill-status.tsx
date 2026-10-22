import { billStatusLabel, priceChangeLabel } from "@budget/core";

import { Badge } from "@/components/ui/badge";

import type { RecurringRow } from "./recurring-dialog";

/** The status of a tracked item as a badge. The wording comes from core, shared with the phone app; color only backs the text up. */
export function BillStatusBadge({ item }: { item: RecurringRow }) {
  const label = billStatusLabel(item);
  if (!label) return null;
  return <Badge variant={item.billStatus === "overdue" ? "destructive" : item.billStatus === "due" ? "outline" : "secondary"}>{label}</Badge>;
}

/** "Price up: was $15.49, now $17.99" for a confirmed item whose amount changed, else null. */
export function priceChangeText(item: RecurringRow): string | null {
  return priceChangeLabel(item.previousAmountCents, item.expectedAmountCents);
}
