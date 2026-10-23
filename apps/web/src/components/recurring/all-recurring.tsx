"use client";

import { formatDateString, frequencyPhrase, groupRecurring, relativeDaysLabel, type RecurringGroupBy } from "@budget/core";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { priceChangeText } from "./bill-status";
import { MerchantAvatar, MONTH_COLUMNS } from "./parts";
import type { RecurringRow } from "./recurring-dialog";
import { RowMenu } from "./row-menu";
import { useRecurringActions } from "./use-recurring-actions";

type Actions = { onEdit: (itemId: string) => void; onDelete: (itemId: string, merchant: string) => void };

/** Every tracked (and stopped) item, in collapsible groups. Suggestions are not here: they sit in "Found for you". */
export function AllRecurring({ items, groupBy, today, ...actions }: { items: RecurringRow[]; groupBy: RecurringGroupBy; today: string } & Actions) {
  const groups = groupRecurring(items, groupBy);
  if (groups.length === 0) {
    return <Card className="p-6 text-center text-sm text-muted-foreground">No recurring items match. Use Manage recurring to add one or find them in your accounts.</Card>;
  }
  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => (
        <Group key={group.id} label={group.label} items={group.items} today={today} {...actions} />
      ))}
    </div>
  );
}

function Group({ label, items, today, ...actions }: { label: string; items: RecurringRow[]; today: string } & Actions) {
  const [open, setOpen] = useState(true);
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <Card className="gap-0 p-0">
      <div className="overflow-x-auto">
        <div className={cn(MONTH_COLUMNS, "min-h-12 py-3 text-xs text-muted-foreground")}>
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 text-left text-base font-semibold text-foreground">
            <Chevron className="size-4" aria-hidden />
            {label}
            <span className="text-xs font-normal text-muted-foreground">({items.length})</span>
          </button>
          <span>Next Due Date</span>
          <span>Payment Account</span>
          <span>Category</span>
          <span className="text-right">Amount</span>
          <span />
        </div>
        {open && items.map((item) => <Row key={item.id} item={item} today={today} {...actions} />)}
      </div>
    </Card>
  );
}

function Row({ item, today, onEdit, onDelete }: { item: RecurringRow; today: string } & Actions) {
  const { acknowledge } = useRecurringActions();
  const stopped = item.status === "dismissed";
  const price = !stopped ? priceChangeText(item) : null;
  return (
    <div className="border-t">
      <div className={cn(MONTH_COLUMNS, "min-h-14 py-2 text-sm")}>
        <div className="flex min-w-0 items-center gap-3">
          <MerchantAvatar name={item.merchant} />
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{item.merchant}</span>
            <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {frequencyPhrase(item.frequency)}
              {item.variable && <span>· Varies</span>}
              {stopped && <Badge variant="outline">Stopped</Badge>}
              {item.possiblyCancelled && <Badge variant="destructive">Possibly cancelled</Badge>}
            </span>
          </div>
        </div>
        <span>
          {stopped ? (
            <span className="text-muted-foreground">-</span>
          ) : (
            <>
              {formatDateString(item.nextDate)} <span className="text-xs text-muted-foreground">({relativeDaysLabel(item.nextDate, today)})</span>
            </>
          )}
        </span>
        <span className="truncate text-muted-foreground">{item.accountName ?? "-"}</span>
        <span className="truncate text-muted-foreground">{item.categoryName ?? "-"}</span>
        <span className="text-right font-medium">
          <Money cents={Math.abs(item.expectedAmountCents)} />
        </span>
        <RowMenu itemId={item.id} merchant={item.merchant} stopped={stopped} onEdit={() => onEdit(item.id)} onDelete={() => onDelete(item.id, item.merchant)} />
      </div>
      {price && (
        <div className="mx-4 mb-2 flex min-w-0 items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
          <span className="flex-1">{price}</span>
          <Button size="sm" variant="ghost" onClick={() => acknowledge.mutate({ id: item.id })}>
            Got it
          </Button>
        </div>
      )}
    </div>
  );
}
