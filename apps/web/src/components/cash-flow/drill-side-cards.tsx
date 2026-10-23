"use client";

import { type BudgetProgress, type DrillSummary, type DrillSide, drillRowsToCsv, formatCents, formatDateString, formatMonth } from "@budget/core";
import { DownloadIcon } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

function Line({ label, value, emphasis }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("tabular-nums", emphasis && "font-semibold")}>{value}</dd>
    </div>
  );
}

/** The selected month's budget for an expense category, or a nudge to set one. */
export function BudgetCard({ budget }: { budget: { month: string; progress: BudgetProgress | null } }) {
  const { progress } = budget;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Budget</CardTitle>
        <p className="text-xs text-muted-foreground">{formatMonth(budget.month)}</p>
      </CardHeader>
      <CardContent>
        {progress ? (
          <dl className="divide-y">
            <Line label="Starting balance" value={formatCents(progress.availableCents)} />
            <Line label="Rolled over last month" value={formatCents(progress.carryCents)} />
            <Line label="Planned" value={formatCents(progress.budgetCents)} />
            <Line label="Actual" value={formatCents(progress.spentCents)} />
            <Line label={progress.remainingCents < 0 ? "Overspent" : "Remaining to rollover"} value={formatCents(progress.remainingCents)} emphasis />
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            No budget set.{" "}
            <Link href="/budget" className="underline underline-offset-4">
              Set one
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

type CsvRow = Parameters<typeof drillRowsToCsv>[0][number];

/** Count, total, largest, average, first and last transaction of the period, and a CSV download of its rows. */
export function SummaryCard({
  summary,
  side,
  csvRows,
  fileName,
}: {
  summary: DrillSummary;
  side: DrillSide;
  csvRows: readonly CsvRow[];
  fileName: string;
}) {
  function download() {
    const url = URL.createObjectURL(new Blob([drillRowsToCsv(csvRows)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const money = (cents: number | null) => (cents === null ? "–" : formatCents(cents));
  const date = (value: string | null) => (value ? formatDateString(value) : "–");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Summary</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <dl className="divide-y">
          <Line label="Total transactions" value={String(summary.count)} />
          <Line label="Largest transaction" value={money(summary.largestCents)} />
          <Line label="Average transaction" value={money(summary.averageCents)} />
          <Line label={side === "expense" ? "Total spending" : "Total income"} value={formatCents(summary.totalCents)} emphasis />
          <Line label="First transaction" value={date(summary.firstDate)} />
          <Line label="Last transaction" value={date(summary.lastDate)} />
        </dl>
        <button type="button" onClick={download} disabled={summary.count === 0} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}>
          <DownloadIcon />
          Download CSV
        </button>
      </CardContent>
    </Card>
  );
}
