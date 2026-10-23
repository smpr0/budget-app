"use client";

import { FREQUENCY_LABELS, formatCents, monthOf } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { BillStatusBadge } from "@/components/recurring/bill-status";
import { Money } from "@/components/money";
import { buttonVariants } from "@/components/ui/button";
import { useCurrentMonth } from "@/lib/use-current-month";
import { useTRPC } from "@/trpc/react";

import { WidgetCard, WidgetEmpty, WidgetError, WidgetSkeleton } from "./widget-card";

const TITLE = "Recurring transactions";
const MAX_ROWS = 6;

const dueText = (days: number) => (days === 0 ? "today" : days === 1 ? "tomorrow" : days > 0 ? `in ${days} days` : `${-days} ${days === -1 ? "day" : "days"} ago`);

/**
 * What is still due this month (overdue items too). The list is brought up to date when the dashboard opens, like the
 * Recurring page does, so a bill paid since last time doesn't show as overdue.
 */
export function RecurringWidget() {
  const trpc = useTRPC();
  const month = useCurrentMonth();
  const { data, isPending, isError, refetch } = useQuery(trpc.recurring.list.queryOptions());
  const { mutate: runScan } = useMutation(trpc.recurring.scan.mutationOptions({ onSuccess: () => void refetch() }));
  const scanned = useRef(false);
  useEffect(() => {
    if (scanned.current) return;
    scanned.current = true;
    runScan();
  }, [runScan]);

  if (isError) return <WidgetError title={TITLE} />;
  if (isPending || !month) return <WidgetSkeleton title={TITLE} height={120} />;

  const dueThisMonth = data
    .filter((item) => item.status === "confirmed" && item.billStatus !== "paid" && monthOf(item.nextDate) <= month)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const remainingCents = dueThisMonth.filter((item) => item.kind === "expense").reduce((sum, item) => sum + Math.abs(item.expectedAmountCents), 0);
  const suggestions = data.filter((item) => item.status === "suggested").length;
  const tracked = data.filter((item) => item.status === "confirmed").length;
  const shown = dueThisMonth.slice(0, MAX_ROWS);

  return (
    <WidgetCard
      title={TITLE}
      summary={
        tracked > 0 ? (
          <Link href="/recurring" className="underline-offset-4 hover:underline">
            {formatCents(remainingCents)} remaining due this month
          </Link>
        ) : undefined
      }
    >
      {shown.length === 0 ? (
        <WidgetEmpty>{tracked > 0 ? "Nothing else is due this month." : "No recurring bills or paychecks are tracked yet."}</WidgetEmpty>
      ) : (
        <ul className="flex flex-col divide-y">
          {shown.map((item) => (
            <li key={item.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="truncate font-medium">{item.merchant}</span>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    {FREQUENCY_LABELS[item.frequency]} · due {dueText(item.daysUntilNext)}
                  </span>
                  {item.billStatus === "overdue" && <BillStatusBadge item={item} />}
                </div>
              </div>
              <Money cents={item.expectedAmountCents} signed className="font-medium" />
            </li>
          ))}
          {dueThisMonth.length > shown.length && (
            <li className="pt-2.5 text-xs text-muted-foreground">
              <Link href="/recurring" className="underline-offset-4 hover:underline">
                + {dueThisMonth.length - shown.length} more
              </Link>
            </li>
          )}
        </ul>
      )}
      {suggestions > 0 && (
        <Link href="/recurring" className={buttonVariants({ variant: "outline", size: "sm", className: "self-start" })}>
          Review {suggestions} recurring {suggestions === 1 ? "charge" : "charges"} we found
        </Link>
      )}
    </WidgetCard>
  );
}
