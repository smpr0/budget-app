"use client";

import {
  formatCents,
  formatMonthRange,
  formatMonthShort,
  monthOf,
  presetRange,
  REPORT_PRESETS,
  type ReportPresetId,
  toUtcDateString,
} from "@budget/core";
import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { Money } from "@/components/money";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { CashFlowChart, cashFlowLegend, CashFlowTable } from "./cash-flow-chart";
import { ChartCard, EmptyChart } from "./chart-parts";
import { Delta } from "./delta";
import { NetWorthChart, NetWorthTable } from "./net-worth-chart";
import { SpendingBars, SpendingTable } from "./spending-chart";

const subscribeNever = () => () => {};
// The current month is only known in the browser, so nothing is requested until it is.
const currentMonthSnapshot = () => monthOf(toUtcDateString(new Date()));

const shortLabels: Record<ReportPresetId, string> = { "3m": "3M", "6m": "6M", "12m": "12M", ytd: "YTD", "24m": "24M" };

export function ReportsView() {
  const trpc = useTRPC();
  const currentMonth = useSyncExternalStore(subscribeNever, currentMonthSnapshot, () => null);
  const [preset, setPreset] = useState<ReportPresetId>("6m");
  const range = currentMonth ? presetRange(preset, currentMonth) : null;

  // While a new range loads, keep showing the previous one (dimmed) instead of flashing skeletons.
  const keep = { placeholderData: keepPreviousData };
  const netWorth = useQuery(trpc.report.netWorth.queryOptions(range ?? skipToken, keep));
  const cashFlow = useQuery(trpc.report.cashFlow.queryOptions(range ?? skipToken, keep));
  const spending = useQuery(trpc.report.spendingByCategory.queryOptions(range ?? skipToken, keep));

  const failed = netWorth.isError || cashFlow.isError || spending.isError;
  const points = netWorth.data?.points ?? [];
  const first = points[0];
  const last = points[points.length - 1];
  const hasNetWorth = points.some((p) => p.assetsCents !== 0 || p.liabilitiesCents !== 0);
  const hasCashFlow = (cashFlow.data?.incomeCents ?? 0) + (cashFlow.data?.spentCents ?? 0) > 0;

  return (
    <>
      <PageHeader title="Reports" description="Net worth, cash flow and where your money goes." />

      {/* One filter row above everything it scopes. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div role="radiogroup" aria-label="Date range" className="inline-flex gap-0.5 self-start rounded-lg bg-muted p-0.5">
          {REPORT_PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={preset === item.id}
              aria-label={item.label}
              onClick={() => setPreset(item.id)}
              className={cn(
                "h-8 min-w-12 rounded-md px-3 text-sm font-medium transition-colors",
                preset === item.id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {shortLabels[item.id]}
            </button>
          ))}
        </div>
        {range && <p className="text-sm text-muted-foreground">{formatMonthRange(range.from, range.to)}</p>}
      </div>

      <HiddenAccountsNote count={netWorth.data?.hiddenAccountCount} />

      {failed ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your reports. Try refreshing the page.</p>
      ) : !netWorth.data || !cashFlow.data || !spending.data ? (
        <ReportsSkeleton />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <Card size="sm">
              <CardHeader>
                <CardDescription>Net worth</CardDescription>
                <CardTitle className="text-xl sm:text-2xl">
                  <Money cents={last?.netWorthCents ?? 0} />
                </CardTitle>
                {first && last && points.length > 1 && hasNetWorth && (
                  <Delta cents={last.netWorthCents - first.netWorthCents} since={`end of ${formatMonthShort(first.month)}`} />
                )}
              </CardHeader>
            </Card>
            <Stat label="Money in" cents={cashFlow.data.incomeCents} />
            <Stat label="Money out" cents={cashFlow.data.spentCents} />
            <Stat label="Net cash flow" cents={cashFlow.data.netCents} />
          </div>

          <ChartCard
            title="Net worth"
            summary={last ? `${formatCents(last.netWorthCents)} at the end of ${formatMonthShort(last.month)}` : undefined}
            updating={netWorth.isPlaceholderData}
            chart={hasNetWorth ? <NetWorthChart points={points} /> : <EmptyChart>Add an account to see your net worth over time.</EmptyChart>}
            table={<NetWorthTable points={points} />}
          />

          <ChartCard
            title="Cash flow"
            summary="Money in and money out each month. Transfers aren't counted."
            legend={hasCashFlow ? cashFlowLegend : undefined}
            updating={cashFlow.isPlaceholderData}
            chart={hasCashFlow ? <CashFlowChart points={cashFlow.data.points} /> : <EmptyChart>No income or spending in this period.</EmptyChart>}
            table={<CashFlowTable points={cashFlow.data.points} />}
          />

          <ChartCard
            title="Spending by category"
            summary={`${formatCents(spending.data.totalSpentCents)} spent. Refunds reduce their category; split transactions count under each part's category.`}
            updating={spending.isPlaceholderData}
            chart={<SpendingBars items={spending.data.items} totalCents={spending.data.totalSpentCents} maxItems={8} />}
            table={<SpendingTable items={spending.data.items} totalCents={spending.data.totalSpentCents} />}
          />
        </>
      )}
    </>
  );
}

function Stat({ label, cents }: { label: string; cents: number }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-xl sm:text-2xl">
          <Money cents={cents} />
        </CardTitle>
      </CardHeader>
    </Card>
  );
}

function ReportsSkeleton() {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-80" />
      <Skeleton className="h-80" />
      <Skeleton className="h-72" />
    </>
  );
}
