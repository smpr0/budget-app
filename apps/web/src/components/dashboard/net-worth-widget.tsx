"use client";

import { formatCents, NET_WORTH_RANGES, type NetWorthRangeId } from "@budget/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { ChartCard, EmptyChart } from "@/components/reports/chart-parts";
import { NetWorthTrendChart, NetWorthTrendTable } from "@/components/reports/net-worth-trend-chart";
import { useTRPC } from "@/trpc/react";

import { Change, FilterSelect, WidgetError, WidgetSkeleton } from "./widget-card";

const TITLE = "Net worth";
const RANGE_OPTIONS = NET_WORTH_RANGES.map((range) => ({ value: range.id, label: range.label }));

export function NetWorthWidget() {
  const trpc = useTRPC();
  const [range, setRange] = useState<NetWorthRangeId>("1m");
  const { data, isPending, isError, isPlaceholderData } = useQuery(trpc.dashboard.netWorthTrend.queryOptions({ range }, { placeholderData: keepPreviousData }));

  if (isError) return <WidgetError title={TITLE} />;
  if (isPending) return <WidgetSkeleton title={TITLE} height={260} />;

  const rangeLabel = NET_WORTH_RANGES.find((item) => item.id === range)!.label.toLowerCase();
  return (
    <ChartCard
      title={`${formatCents(data.netWorthCents)} net worth`}
      summary={
        <>
          {data.hasAccounts && (
            <Change
              cents={data.changeCents}
              suffix={
                <>
                  {data.changePercent !== null && `(${data.changePercent > 0 ? "+" : ""}${data.changePercent}%) `}over {range === "1m" ? "the last month" : `the last ${rangeLabel}`}
                </>
              }
            />
          )}
          <HiddenAccountsNote count={data.hiddenAccountCount} />
        </>
      }
      updating={isPlaceholderData}
      action={<FilterSelect label="Net worth range" value={range} options={RANGE_OPTIONS} onChange={setRange} />}
      chart={data.hasAccounts ? <NetWorthTrendChart points={data.points} /> : <EmptyChart>Add an account to see your net worth over time.</EmptyChart>}
      table={<NetWorthTrendTable points={data.points} />}
    />
  );
}
