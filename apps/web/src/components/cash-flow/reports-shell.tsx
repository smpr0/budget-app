"use client";

import {
  type BelowChartViewId,
  BELOW_CHART_VIEWS,
  type BucketType,
  buildSankey,
  CASH_FLOW_CHARTS,
  type CashFlowChartId,
  DEFAULT_RANGE,
  defaultBucketFor,
  formatCents,
  groupFlow,
  INCOME_CHARTS,
  netByItem,
  netTrend,
  type RangeSpec,
  REPORT_TABS,
  type ReportTabId,
  resolvedRangeLabel,
  resolveRange,
  averageMain,
  rowSide,
  savingsRateLabel,
  SPENDING_CHARTS,
  type SpendingChartId,
  sumItems,
  summarizeRows,
  toUtcDateString,
  trendSeries,
  type FlowGroupBy,
} from "@budget/core";
import type { CashFlowFilter, SavedReportConfig } from "@budget/validators";
import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { ChartColumnIcon, ChartPieIcon, DownloadIcon, LayoutGridIcon, ListIcon, WaypointsIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell/page-header";
import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { ChartCard, EmptyChart } from "@/components/reports/chart-parts";
import { NetWorthReport } from "@/components/reports/reports-view";
import { TransactionDialog, type TransactionRow } from "@/components/transactions/transaction-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { DrillChart, drillLegend } from "./drill-chart";
import { SummaryCard } from "./drill-side-cards";
import { DrillTransactions } from "./drill-transactions";
import { FiltersSheet } from "./filters-sheet";
import { FlowList } from "./flow-list";
import { NetList, netAsText } from "./net-list";
import { PieBreakdown } from "./pie-chart";
import { ChartTypeMenu, DateRangeButton } from "./report-controls";
import { SaveReportButton, SavedReportsMenu } from "./saved-reports";
import { downloadSvgAsPng, SankeyChart, SankeyTable } from "./sankey-chart";
import { Segmented } from "./segmented";
import { ShareMenu } from "./share-menu";
import { TreemapBreakdown } from "./treemap-chart";
import { TrendBars, TrendTable } from "./trend-bars";
import { drillHref } from "./drill-links";

type Grouping = Extract<FlowGroupBy, "category" | "group" | "merchant">;

type ReportState = {
  range: RangeSpec;
  filters: CashFlowFilter;
  grouping: Grouping;
  cashChart: CashFlowChartId;
  spendChart: SpendingChartId;
  incomeChart: SpendingChartId;
  below: BelowChartViewId;
  bucket: BucketType | null;
  stacked: boolean;
};

const DEFAULT_STATE: ReportState = {
  range: DEFAULT_RANGE,
  filters: {},
  grouping: "category",
  cashChart: "trend",
  spendChart: "pie",
  incomeChart: "pie",
  below: "breakdown",
  bucket: null,
  stacked: false,
};

const BUCKET_OPTIONS = [
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
  { value: "quarter", label: "Quarterly" },
  { value: "year", label: "Yearly" },
] as const;

const GROUPINGS = [
  { value: "category", label: "By category" },
  { value: "group", label: "By group" },
  { value: "merchant", label: "By merchant" },
] as const;

const CHART_ICONS = {
  trend: <ChartColumnIcon />,
  sankey: <WaypointsIcon />,
  pie: <ChartPieIcon />,
  breakdown: <ListIcon />,
  treemap: <LayoutGridIcon />,
};

const subscribeNever = () => () => {};
const todaySnapshot = () => toUtcDateString(new Date());

/** The Reports page: Cash flow, Spending, Income and Net worth tabs, the date range, filters and saved reports. */
export function ReportsShell() {
  const trpc = useTRPC();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab: ReportTabId = REPORT_TABS.find((t) => t.id === params.get("tab"))?.id ?? "cash-flow";
  const today = useSyncExternalStore(subscribeNever, todaySnapshot, () => null);
  const [state, setState] = useState<ReportState>(DEFAULT_STATE);
  const patch = (next: Partial<ReportState>) => setState((current) => ({ ...current, ...next }));

  const accounts = useQuery(trpc.account.list.queryOptions());
  const categoryGroups = useQuery(trpc.category.list.queryOptions());
  const merchants = useQuery(trpc.cashFlow.merchants.queryOptions());

  const chart = tab === "cash-flow" ? state.cashChart : tab === "spending" ? state.spendChart : state.incomeChart;
  const config: SavedReportConfig = {
    tab,
    range: state.range,
    filters: state.filters,
    chart,
    grouping: state.grouping,
    below: state.below,
    bucket: state.bucket,
    stacked: state.stacked,
  };

  function setTab(next: ReportTabId) {
    router.replace(`${pathname}?tab=${next}`, { scroll: false });
  }

  function open(saved: SavedReportConfig) {
    const valid = <T extends string>(options: readonly { id: T }[], value: string, fallback: T) => options.find((o) => o.id === value)?.id ?? fallback;
    setState({
      range: saved.range,
      filters: saved.filters,
      grouping: saved.grouping,
      below: saved.below,
      bucket: saved.bucket,
      stacked: saved.stacked,
      cashChart: saved.tab === "cash-flow" ? valid(CASH_FLOW_CHARTS, saved.chart, "trend") : DEFAULT_STATE.cashChart,
      spendChart: saved.tab === "spending" ? valid(SPENDING_CHARTS, saved.chart, "pie") : DEFAULT_STATE.spendChart,
      incomeChart: saved.tab === "income" ? valid(INCOME_CHARTS, saved.chart, "pie") : DEFAULT_STATE.incomeChart,
    });
    setTab(saved.tab);
    toast.success("Report opened");
  }

  const filterGroups = (categoryGroups.data ?? []).filter((group) => group.kind !== "transfer");

  return (
    <>
      <PageHeader title="Reports" description="Where your money comes from and where it goes.">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setState(DEFAULT_STATE)}>
            Clear
          </Button>
          {tab !== "net-worth" && today && <DateRangeButton value={state.range} today={today} onChange={(range) => patch({ range })} />}
          {tab !== "net-worth" && (
            <FiltersSheet
              accounts={accounts.data?.items ?? []}
              groups={filterGroups}
              merchants={merchants.data}
              value={state.filters}
              onApply={(filters) => patch({ filters })}
            />
          )}
          <SavedReportsMenu onOpen={open} />
          <SaveReportButton config={config} />
        </div>
      </PageHeader>

      <div role="tablist" aria-label="Report" className="-mb-1 flex gap-1 overflow-x-auto border-b">
        {REPORT_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              "shrink-0 border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              tab === item.id ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "net-worth" ? (
        <NetWorthReport />
      ) : today ? (
        <ReportBody tab={tab} state={state} patch={patch} today={today} />
      ) : (
        <Skeleton className="h-80" />
      )}
    </>
  );
}

function ReportBody({ tab, state, patch, today }: { tab: Exclude<ReportTabId, "net-worth">; state: ReportState; patch: (next: Partial<ReportState>) => void; today: string }) {
  const trpc = useTRPC();
  const range = useMemo(() => resolveRange(state.range, today), [state.range, today]);
  const filters = state.filters.accountIds || state.filters.categoryIds || state.filters.merchants?.length ? state.filters : undefined;
  const keep = { placeholderData: keepPreviousData };
  const side = tab === "income" ? "income" : "expense";
  const chart = tab === "cash-flow" ? state.cashChart : tab === "spending" ? state.spendChart : state.incomeChart;
  const bucket = state.bucket ?? defaultBucketFor(range);
  const chartRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [openRow, setOpenRow] = useState<TransactionRow | null>(null);

  const needsDaily = chart === "trend";
  const needsTransactions = tab !== "cash-flow" || state.below === "transactions";
  const rangeQ = useQuery(trpc.cashFlow.range.queryOptions({ ...range, filters }, keep));
  const dailyQ = useQuery(trpc.cashFlow.daily.queryOptions(needsDaily ? { ...range, filters } : skipToken, keep));
  const txQ = useQuery(trpc.cashFlow.rangeTransactions.queryOptions(needsTransactions ? { ...range, filters } : skipToken, keep));

  const data = rangeQ.data;
  const label = resolvedRangeLabel(state.range, today);
  const updating = rangeQ.isPlaceholderData;

  const items = useMemo(() => (data && tab !== "cash-flow" ? netByItem(data.rows, data.categories, state.grouping, side) : []), [data, tab, state.grouping, side]);
  const totalCents = sumItems(items);

  const sankey = useMemo(() => {
    if (!data || tab !== "cash-flow") return null;
    const by = state.grouping === "merchant" ? "category" : state.grouping;
    return buildSankey(groupFlow(data.rows, data.categories, by, "income"), groupFlow(data.rows, data.categories, by, "expense"));
  }, [data, tab, state.grouping]);

  const trend = useMemo(
    () => (dailyQ.data && tab === "cash-flow" ? trendSeries(dailyQ.data.rows, dailyQ.data.categories, bucket, range, today, state.stacked ? { stackBy: state.grouping === "group" ? "group" : "category" } : {}) : null),
    [dailyQ.data, tab, bucket, range, today, state.stacked, state.grouping],
  );
  const netPoints = useMemo(() => (dailyQ.data && tab !== "cash-flow" ? netTrend(dailyQ.data.rows, dailyQ.data.categories, side, bucket, range, today) : null), [dailyQ.data, tab, side, bucket, range, today]);

  const txRows = useMemo(() => {
    const rows = txQ.data?.rows ?? [];
    return tab === "cash-flow" ? rows : rows.filter((row) => rowSide(row.categoryKind, row.shareCents) === side);
  }, [txQ.data, tab, side]);

  if (rangeQ.isError) return <p className="text-sm text-destructive">Couldn&apos;t load this report. Try refreshing the page.</p>;
  if (!data) return <Skeleton className="h-96" />;

  function download() {
    const svg = chartRef.current?.querySelector<SVGSVGElement>("svg.recharts-surface, svg[role=img]") ?? svgRef.current;
    if (!svg) return toast.error("This view has no picture to download.");
    downloadSvgAsPng(svg, `${tab}-${range.from}-${range.to}.png`).catch(() => toast.error("Couldn't save the image"));
  }
  const canDownload = chart === "trend" || chart === "sankey" || chart === "pie";

  const tiles =
    tab === "cash-flow" ? (
      <>
        <Tile label="Total income" value={formatCents(data.incomeCents)} className="text-viz-income" />
        <Tile label="Total expenses" value={formatCents(data.spentCents)} className="text-viz-spending" />
        <Tile label="Total net income" value={formatCents(data.savingsCents)} />
        <Tile label="Savings rate" value={savingsRateLabel(data.incomeCents, data.spentCents)} />
      </>
    ) : (
      <Tile label={tab === "spending" ? "Total spending" : "Total income"} value={formatCents(totalCents)} className={tab === "spending" ? "text-viz-spending" : "text-viz-income"} />
    );

  const transactions = (
    <DrillTransactions rows={txRows} flowPeriodLabel={label} onOpen={(row) => setOpenRow(row as unknown as TransactionRow)} />
  );

  return (
    <>
      <HiddenAccountsNote count={data.hiddenAccountCount} />
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className={cn("grid gap-3 transition-opacity", tab === "cash-flow" ? "grid-cols-2 lg:grid-cols-4 lg:gap-4" : "max-w-xs grid-cols-1", updating && "opacity-60")}>{tiles}</div>

      {tab === "cash-flow" ? (
        <div className={cn("grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]", updating && "opacity-60")}>
          <div className="flex min-w-0 flex-col gap-4">
            <ChartCard
              title={chart === "sankey" ? "Sankey diagram" : "Trend"}
              summary={chart === "sankey" ? "Income flows into one total, then out to expenses and savings." : "Income above zero, expenses below, with net income as the line."}
              action={
                <>
                  <ChartTypeMenu label="Chart type" value={state.cashChart} options={CASH_FLOW_CHARTS} icons={CHART_ICONS} onChange={(cashChart) => patch({ cashChart })} />
                  {canDownload && (
                    <Button variant="outline" size="icon-sm" aria-label="Download chart as PNG" onClick={download}>
                      <DownloadIcon />
                    </Button>
                  )}
                </>
              }
              chart={
                <div className="flex flex-col gap-3">
                  {state.cashChart === "trend" ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <Segmented label="Period" value={bucket} options={BUCKET_OPTIONS} onChange={(next) => patch({ bucket: next })} />
                        <Segmented label="Stacking" value={state.stacked ? "stacked" : "unstacked"} options={[{ value: "unstacked", label: "Unstacked" }, { value: "stacked", label: "Stacked" }]} onChange={(next) => patch({ stacked: next === "stacked" })} />
                      </div>
                      {trend ? <TrendBars buckets={trend.buckets} stacks={trend.stacks} stacked={state.stacked} containerRef={chartRef} /> : <Skeleton className="h-72" />}
                    </>
                  ) : sankey && sankey.nodes.length > 0 ? (
                    <>
                      <Segmented label="Group the diagram by" value={state.grouping === "merchant" ? "category" : state.grouping} options={[{ value: "category", label: "Category" }, { value: "group", label: "Group" }]} onChange={(grouping) => patch({ grouping })} />
                      <SankeyChart data={sankey} title={`Cash flow, ${label}`} svgRef={svgRef} hrefFor={(node) => (node.key === undefined ? null : drillHref(state.grouping === "group" ? "group" : "category", node.key))} />
                    </>
                  ) : (
                    <EmptyChart>No income or spending in this range.</EmptyChart>
                  )}
                </div>
              }
              table={state.cashChart === "trend" ? (trend ? <TrendTable buckets={trend.buckets} /> : null) : sankey ? <SankeyTable data={sankey} /> : null}
            />

            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <ChartTypeMenu label="Below the chart" value={state.below} options={BELOW_CHART_VIEWS.map((v) => ({ ...v, description: v.id === "breakdown" ? "Income and expenses, biggest first" : "Every transaction in the range" }))} icons={{ breakdown: <ListIcon /> }} onChange={(below) => patch({ below })} />
              </div>
              {state.below === "breakdown" ? (
                <>
                  <FlowList title="Income" side="income" rows={data.rows} categories={data.categories} flowPeriodLabel={label} />
                  <FlowList title="Expenses" side="expense" rows={data.rows} categories={data.categories} flowPeriodLabel={label} />
                </>
              ) : txQ.data ? (
                transactions
              ) : (
                <Skeleton className="h-64" />
              )}
            </div>
          </div>

          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Summary</CardTitle>
              <CardDescription>{label}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <dl className="divide-y text-sm">
                <SummaryLine label="Total income" value={formatCents(data.incomeCents)} />
                <SummaryLine label="Total spending" value={formatCents(data.spentCents)} />
                <SummaryLine label="Net cash flow" value={formatCents(data.savingsCents)} strong />
                <SummaryLine label="Savings rate" value={savingsRateLabel(data.incomeCents, data.spentCents)} />
              </dl>
              {canDownload && (
                <Button variant="outline" size="sm" className="self-start" onClick={download}>
                  <DownloadIcon />
                  Download PNG
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <>
          <ChartCard
            title={tab === "spending" ? "Spending" : "Income"}
            summary={tab === "spending" ? "Refunds reduce spending; transfers are not counted." : "Transfers are not counted."}
            updating={updating}
            action={
              <>
                <ChartTypeMenu label="Chart type" value={chart as SpendingChartId} options={tab === "spending" ? SPENDING_CHARTS : INCOME_CHARTS} icons={CHART_ICONS} onChange={(next) => patch(tab === "spending" ? { spendChart: next as SpendingChartId } : { incomeChart: next as SpendingChartId })} />
                {canDownload && (
                  <Button variant="outline" size="icon-sm" aria-label="Download chart as PNG" onClick={download}>
                    <DownloadIcon />
                  </Button>
                )}
              </>
            }
            chart={
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {chart !== "trend" && <Segmented label="Group by" value={state.grouping} options={GROUPINGS} onChange={(grouping) => patch({ grouping })} />}
                  {chart === "trend" && <Segmented label="Period" value={bucket} options={BUCKET_OPTIONS} onChange={(next) => patch({ bucket: next })} />}
                  {chart !== "trend" && <ShareMenu text={() => netAsText(`${tab === "spending" ? "Spending" : "Income"}, ${label}`, items)} />}
                </div>
                <div ref={chartRef}>
                  {chart === "pie" && <PieBreakdown items={items} by={state.grouping} totalCents={totalCents} noun={tab === "spending" ? "spending" : "income"} />}
                  {chart === "breakdown" && <NetList items={items} by={state.grouping} side={side} />}
                  {chart === "treemap" && <TreemapBreakdown items={items} by={state.grouping} />}
                  {chart === "trend" &&
                    (netPoints ? (
                      <div className="flex flex-col gap-2">
                        {drillLegend(side)}
                        <DrillChart points={netPoints} side={side} averageCents={averageMain(netPoints)} selectedKey="" onSelect={() => {}} />
                      </div>
                    ) : (
                      <Skeleton className="h-60" />
                    ))}
                </div>
              </div>
            }
            table={<NetList items={items} by={state.grouping} side={side} />}
          />

          <div className={cn("grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]", txQ.isPlaceholderData && "opacity-60")}>
            {txQ.data ? transactions : <Skeleton className="h-64" />}
            <SummaryCard
              summary={summaryOf(txRows, side)}
              side={side}
              fileName={`${tab}-${range.from}-${range.to}.csv`}
              csvRows={txRows.map((row) => ({ date: row.date, amountCents: row.shareCents, merchant: row.merchant, categoryName: row.shareCategoryName, accountName: row.accountName, notes: row.notes }))}
            />
          </div>
          {txQ.data?.truncated && <p className="text-xs text-muted-foreground">Showing the newest 3,000 transactions of this range.</p>}
        </>
      )}

      {openRow && <TransactionDialog key={openRow.id} open onOpenChange={(next) => !next && setOpenRow(null)} transaction={openRow} />}
    </>
  );
}

const summaryOf = (rows: readonly { date: string; shareCents: number }[], side: "expense" | "income") =>
  summarizeRows(rows.map((row) => ({ date: row.date, amountCents: row.shareCents })), side);

function Tile({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <Card size="sm">
      <CardHeader className="items-center text-center">
        <CardTitle className={cn("text-xl tabular-nums sm:text-2xl", className)}>{value}</CardTitle>
        <CardDescription>{label}</CardDescription>
      </CardHeader>
    </Card>
  );
}

function SummaryLine({ label, value, strong }: { label: string; value: string; strong?: boolean }): ReactNode {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("tabular-nums", strong && "font-semibold")}>{value}</dd>
    </div>
  );
}
