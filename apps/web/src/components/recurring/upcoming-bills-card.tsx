"use client";

import { FREQUENCY_LABELS } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useTRPC } from "@/trpc/react";

import { BillStatusBadge } from "./bill-status";

const MAX_ROWS = 5;
/** Bills further away than this don't belong on the dashboard. */
const LOOKAHEAD_DAYS = 14;

/**
 * Overdue, due and soon-to-be-due bills for the dashboard. It brings the list up to date (a scan) when the dashboard
 * opens, so a bill paid since last time doesn't show as overdue. Shows nothing until something is tracked or found.
 */
export function UpcomingBillsCard({ className }: { className?: string }) {
  const trpc = useTRPC();
  const { data, refetch } = useQuery(trpc.recurring.list.queryOptions());
  const scan = useMutation(trpc.recurring.scan.mutationOptions({ onSuccess: () => void refetch() }));
  const { mutate: runScan } = scan;
  const scanned = useRef(false);
  useEffect(() => {
    if (scanned.current) return;
    scanned.current = true;
    runScan();
  }, [runScan]);

  if (!data) return null;
  const bills = data
    .filter((item) => item.status === "confirmed" && item.kind === "expense" && item.billStatus !== "paid" && item.daysUntilNext <= LOOKAHEAD_DAYS)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate))
    .slice(0, MAX_ROWS);
  const suggestions = data.filter((item) => item.status === "suggested").length;
  if (bills.length === 0 && suggestions === 0) return null;

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Upcoming bills</CardTitle>
        <CardDescription>
          <Link href="/recurring" className="underline-offset-4 hover:underline">
            All recurring
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {bills.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing due in the next {LOOKAHEAD_DAYS} days.</p>
        ) : (
          <div className="flex flex-col divide-y">
            {bills.map((bill) => (
              <div key={bill.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate font-medium">{bill.merchant}</span>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="secondary">{FREQUENCY_LABELS[bill.frequency]}</Badge>
                    <BillStatusBadge item={bill} />
                  </div>
                </div>
                <Money cents={bill.expectedAmountCents} className="font-medium" />
              </div>
            ))}
          </div>
        )}
        {suggestions > 0 && (
          <Link href="/recurring" className={buttonVariants({ variant: "outline", size: "sm", className: "self-start" })}>
            Review {suggestions} recurring {suggestions === 1 ? "charge" : "charges"} we found
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
