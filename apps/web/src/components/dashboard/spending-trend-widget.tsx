"use client";

import { formatCents, formatMonth } from "@budget/core";
import { useQuery } from "@tanstack/react-query";

import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { ChartCard, EmptyChart } from "@/components/reports/chart-parts";
import { SpendingTrendChart, SpendingTrendTable, spendingTrendLegend } from "@/components/reports/spending-trend-chart";
import { useTRPC } from "@/trpc/react";

import { WidgetError, WidgetSkeleton } from "./widget-card";

const TITLE = "Spending trend";

export function SpendingTrendWidget() {
  const trpc = useTRPC();
  const { data, isPending, isError } = useQuery(trpc.dashboard.spendingTrend.queryOptions());

  if (isError) return <WidgetError title={TITLE} />;
  if (isPending) return <WidgetSkeleton title={TITLE} height={260} />;

  const hasSpending = data.points.some((p) => (p.thisMonthCents ?? 0) > 0 || (p.lastMonthCents ?? 0) > 0);
  return (
    <ChartCard
      title={TITLE}
      summary={
        <>
          {formatCents(data.thisMonthCents)} spent in {formatMonth(data.month)}, against {formatCents(data.lastMonthSameDayCents)} by this day last month.
          <HiddenAccountsNote count={data.hiddenAccountCount} />
        </>
      }
      legend={hasSpending ? spendingTrendLegend : undefined}
      chart={hasSpending ? <SpendingTrendChart points={data.points} /> : <EmptyChart>No spending this month or last month yet.</EmptyChart>}
      table={<SpendingTrendTable points={data.points} />}
    />
  );
}
