"use client";

import { formatDateString, FREQUENCY_LABELS } from "@budget/core";
import { CheckIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { MerchantAvatar } from "./parts";
import type { RecurringRow } from "./recurring-dialog";
import { useRecurringActions } from "./use-recurring-actions";

/** How many suggestions show before "Show N more". */
const SHOWN = 4;

/** Detected items waiting for a decision: Track keeps one, Dismiss hides it for good. */
export function FoundForYou({ items }: { items: RecurringRow[] }) {
  const { confirm, dismiss } = useRecurringActions();
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const shown = showAll ? items : items.slice(0, SHOWN);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Found for you ({items.length})</CardTitle>
        <CardDescription>These repeat at a regular interval. Track the ones you want; dismiss the rest and they won&apos;t come back.</CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Hide" : "Review"}
          </Button>
        </CardAction>
      </CardHeader>
      {open && (
        <CardContent className="flex flex-col divide-y">
          {shown.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
              <MerchantAvatar name={item.merchant} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{item.merchant}</span>
                <span className="text-xs text-muted-foreground">
                  {FREQUENCY_LABELS[item.frequency]} · next expected {formatDateString(item.nextDate)}
                </span>
              </div>
              <Money cents={item.expectedAmountCents} signed className="font-medium" />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => confirm.mutate({ id: item.id })} aria-label={`Track ${item.merchant}`}>
                  <CheckIcon data-icon="inline-start" />
                  Track
                </Button>
                <Button size="sm" variant="outline" onClick={() => dismiss.mutate({ id: item.id })} aria-label={`Dismiss ${item.merchant}`}>
                  <XIcon data-icon="inline-start" />
                  Dismiss
                </Button>
              </div>
            </div>
          ))}
          {items.length > SHOWN && (
            <div className="pt-3">
              <Button variant="ghost" size="sm" onClick={() => setShowAll((all) => !all)}>
                {showAll ? "Show fewer" : `Show ${items.length - SHOWN} more`}
              </Button>
            </div>
        )}
      </CardContent>
      )}
    </Card>
  );
}
