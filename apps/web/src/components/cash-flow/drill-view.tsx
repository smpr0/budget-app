"use client";

import { type BucketType, bucketLabel } from "@budget/core";
import { DRILL_MAX_BUCKETS, type CashFlowFilter, type DrillTarget } from "@budget/validators";
import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { ChartCard, EmptyChart } from "@/components/reports/chart-parts";
import { TransactionDialog, type TransactionRow } from "@/components/transactions/transaction-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTRPC } from "@/trpc/react";

import { DrillChart, DrillTable, drillLegend } from "./drill-chart";
import { BudgetCard, SummaryCard } from "./drill-side-cards";
import { DrillTransactions } from "./drill-transactions";
import { EditCategoryDialog } from "./edit-category-dialog";
import { FiltersSheet } from "./filters-sheet";
import { Segmented } from "./segmented";

const TYPE_OPTIONS = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
  { value: "quarter", label: "Quarterly" },
  { value: "year", label: "Yearly" },
] as const;

const LOAD: Record<BucketType, number> = { day: 90, week: 52, month: 36, quarter: 16, year: 8 };
const WINDOW: Record<BucketType, number> = { day: 31, week: 13, month: 12, quarter: 8, year: 6 };
/** About how many pixels each bar needs, so phones show fewer at once. */
const BAR_PX: Record<BucketType, number> = { day: 16, week: 30, month: 40, quarter: 40, year: 40 };

/** The page for one category, group or merchant: its history as bars, and the selected period's transactions and numbers. */
export function DrillView({ target }: { target: DrillTarget }) {
  const trpc = useTRPC();
  const [type, setType] = useState<BucketType>("month");
  const [selected, setSelected] = useState<string | null>(null);
  const [count, setCount] = useState(LOAD.month);
  const [offset, setOffset] = useState(0);
  const [filters, setFilters] = useState<CashFlowFilter>({});
  const [open, setOpen] = useState<TransactionRow | null>(null);
  const [chartWidth, setChartWidth] = useState(0);
  const measureChart = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setChartWidth(Math.floor(entry?.contentRect.width ?? 0)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const apiFilters = filters.accountIds || filters.categoryIds ? filters : undefined;
  const keep = { placeholderData: keepPreviousData };
  const periods = useQuery(trpc.cashFlow.drillPeriods.queryOptions({ target, type, count, filters: apiFilters }, keep));
  // After switching the period type the previous type's data stays on screen until the new one arrives; ignore its keys.
  const fresh = periods.data?.type === type;
  const currentKey = fresh ? periods.data?.currentKey : undefined;
  const selectedKey = selected ?? currentKey;
  const side = periods.data?.side;
  const detail = useQuery(
    trpc.cashFlow.drillDetail.queryOptions(selectedKey && side ? { target, type, key: selectedKey, side, filters: apiFilters } : skipToken, keep),
  );
  const accounts = useQuery(trpc.account.list.queryOptions());
  const categoryGroups = useQuery(trpc.category.list.queryOptions());

  const points = useMemo(() => periods.data?.points ?? [], [periods.data]);
  const windowSize = chartWidth === 0 ? WINDOW[type] : Math.min(WINDOW[type], Math.max(4, Math.floor((chartWidth - 60) / BAR_PX[type])));
  const maxOffset = Math.max(0, points.length - windowSize);
  const effectiveOffset = Math.min(offset, maxOffset);
  const visible = points.slice(Math.max(0, points.length - effectiveOffset - windowSize), points.length - effectiveOffset);
  const canLoadMore = Boolean(periods.data?.hasOlder) && count < DRILL_MAX_BUCKETS[type];
  const step = Math.ceil(windowSize / 2);

  function changeType(next: BucketType) {
    setType(next);
    setSelected(null);
    setOffset(0);
    setCount(LOAD[next]);
  }

  function older() {
    const target = offset + step;
    if (target > maxOffset && canLoadMore) setCount(Math.min(DRILL_MAX_BUCKETS[type], count + LOAD[type]));
    setOffset(target);
  }

  const name = periods.data?.target.name ?? (target.kind === "merchant" ? target.id : "");
  const label = selectedKey ? bucketLabel(type, selectedKey) : "";
  const canRename = target.kind === "category" && target.id !== "none" && periods.data;
  const failed = periods.isError || detail.isError;
  const hasActivity = points.some((p) => p.mainCents + p.belowCents > 0);

  return (
    <>
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Link href="/cash-flow" className="underline-offset-4 hover:underline">
          Cash Flow
        </Link>
        <ChevronRightIcon className="size-3.5" aria-hidden />
        <span aria-current="page" className="truncate text-foreground">
          {name || "…"}
        </span>
      </nav>
      <PageHeader title={name || "Loading…"} description={target.kind === "group" ? "Category group" : target.kind === "merchant" ? "Merchant" : (periods.data?.target.groupName ?? undefined)}>
        {canRename && <EditCategoryDialog id={target.id} name={periods.data.target.name} />}
        <FiltersSheet
          accounts={accounts.data?.items ?? []}
          groups={(categoryGroups.data ?? []).filter((group) => group.kind !== "transfer")}
          value={filters}
          onApply={(next) => {
            setFilters(next);
            setSelected(null);
            setOffset(0);
          }}
        />
      </PageHeader>
      <HiddenAccountsNote count={periods.data?.hiddenAccountCount} />

      {failed ? (
        <p className="text-sm text-destructive">Couldn&apos;t load this page. It may have been deleted. <Link href="/cash-flow" className="underline">Back to Cash Flow</Link></p>
      ) : !periods.data || !fresh || !side || !selectedKey ? (
        <Skeleton className="h-72" />
      ) : (
        <ChartCard
          title={side === "expense" ? "Spending over time" : "Income over time"}
          summary={hasActivity ? "Select a bar to see that period below." : "Nothing here yet."}
          legend={drillLegend(side)}
          updating={periods.isPlaceholderData}
          action={<Segmented label="Period" value={type} options={TYPE_OPTIONS} onChange={changeType} />}
          chart={
            <div ref={measureChart} className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Button variant="outline" size="icon-sm" aria-label="Show older periods" disabled={effectiveOffset >= maxOffset && !canLoadMore} onClick={older}>
                  <ChevronLeftIcon />
                </Button>
                <p className="text-xs text-muted-foreground">{visible.length > 0 ? `${visible[0]!.label} to ${visible[visible.length - 1]!.label}` : ""}</p>
                <Button variant="outline" size="icon-sm" aria-label="Show newer periods" disabled={effectiveOffset === 0} onClick={() => setOffset(Math.max(0, effectiveOffset - step))}>
                  <ChevronRightIcon />
                </Button>
              </div>
              <DrillChart
                points={visible}
                side={side}
                averageCents={periods.data.averageCents}
                selectedKey={selectedKey}
                onSelect={(key) => setSelected(key === selectedKey || key === currentKey ? null : key)}
              />
            </div>
          }
          table={<DrillTable points={visible} side={side} selectedKey={selectedKey} onSelect={(key) => setSelected(key === currentKey ? null : key)} />}
        />
      )}

      {selectedKey && (
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold sm:text-2xl" aria-live="polite">
            {label}
          </h2>
          {selected !== null && (
            <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
              <RotateCcwIcon />
              Reset
            </Button>
          )}
        </div>
      )}

      {detail.data && side ? (
        <div className={`grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] ${detail.isPlaceholderData ? "opacity-60" : ""}`}>
          <DrillTransactions rows={detail.data.rows} flowPeriodLabel={label} onOpen={(row) => setOpen(row as unknown as TransactionRow)} />
          <div className="flex flex-col gap-4">
            {detail.data.budget && <BudgetCard budget={detail.data.budget} />}
            {target.kind === "category" && !detail.data.budget && side === "expense" && target.id !== "none" && (
              <BudgetCard budget={{ month: detail.data.to.slice(0, 7), progress: null }} />
            )}
            <SummaryCard
              summary={detail.data.summary}
              side={side}
              fileName={`${name || "transactions"}-${selectedKey}.csv`.replace(/[^\w.-]+/g, "_")}
              csvRows={detail.data.rows.map((row) => ({
                date: row.date,
                amountCents: row.shareCents,
                merchant: row.merchant,
                categoryName: row.shareCategoryName,
                accountName: row.accountName,
                notes: row.notes,
              }))}
            />
          </div>
        </div>
      ) : (
        selectedKey && !failed && <Skeleton className="h-64" />
      )}
      {!hasActivity && periods.data && <EmptyChart>No transactions found for this {target.kind} in the periods loaded.</EmptyChart>}

      {open && (
        <TransactionDialog key={open.id} open onOpenChange={(next) => !next && setOpen(null)} transaction={open} />
      )}
    </>
  );
}
