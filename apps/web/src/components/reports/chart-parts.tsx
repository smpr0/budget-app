"use client";

import { type ReactNode, useCallback, useState, useSyncExternalStore } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const subscribeNever = () => () => {};

/** Charts measure the DOM, so render them only in the browser. The placeholder keeps the height, so nothing jumps. */
export function ClientOnly({ height, children }: { height: number; children: ReactNode }) {
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  return mounted ? <>{children}</> : <Skeleton style={{ height }} className="w-full" />;
}

const LABEL_WIDTH = 56; // room for one month label such as "Jan '26" plus breathing space

/**
 * How many month labels fit along a chart's x-axis. Attach `ref` to the element wrapping the chart; the count follows
 * its width, so labels stay evenly spaced and never collide at any window size.
 */
export function useLabelCapacity(leftAxisWidth = 56): { ref: (node: HTMLElement | null) => void | (() => void); capacity: number } {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // Until measured, assume a phone-sized chart.
  return { ref, capacity: width === 0 ? 6 : Math.max(2, Math.floor((width - leftAxisWidth - 12) / LABEL_WIDTH)) };
}

/** Chart / Table switch. Every chart has a table twin, so no value is reachable only through a tooltip. */
export function ViewToggle({ view, onChange }: { view: "chart" | "table"; onChange: (view: "chart" | "table") => void }) {
  return (
    <div role="group" aria-label="Chart or table view" className="grid shrink-0 grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5">
      {(["chart", "table"] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={cn(
            "h-6 rounded-md px-2.5 text-xs font-medium capitalize transition-colors",
            view === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {value}
        </button>
      ))}
    </div>
  );
}

/**
 * Title and summary on the left, chart/table switch on the right. While new data loads the previous render stays
 * in place at reduced opacity (no skeleton flash, no layout jump).
 */
export function ChartCard({
  title,
  summary,
  legend,
  chart,
  table,
  updating,
  action,
}: {
  title: string;
  summary?: ReactNode;
  legend?: ReactNode;
  chart: ReactNode;
  table: ReactNode;
  updating?: boolean;
  /** An extra control beside the chart/table switch, such as a range picker. */
  action?: ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-40 flex-1 flex-col gap-1">
          <CardTitle>{title}</CardTitle>
          {summary && <CardDescription>{summary}</CardDescription>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {action}
          <ViewToggle view={view} onChange={setView} />
        </div>
      </CardHeader>
      <CardContent className={cn("flex flex-col gap-3 transition-opacity", updating && "opacity-60")}>
        {view === "chart" && legend}
        {view === "chart" ? chart : table}
      </CardContent>
    </Card>
  );
}

/** One row per series. A single series needs no legend: the card title already names it. */
export function Legend({ items }: { items: { label: string; className?: string; /** A CSS color, for series that have no Tailwind color class. */ color?: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2.5 rounded-[3px]", item.className)} style={item.color ? { background: item.color } : undefined} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** The popover frame shared by every chart tooltip: title, then one row per value (value first, label second). */
export function TooltipFrame({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string; className?: string }[];
}) {
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <p className="mb-1.5 font-medium">{title}</p>
      <ul className="flex flex-col gap-1">
        {rows.map((row) => (
          <li key={row.label} className="flex items-center gap-2">
            {row.className && <span aria-hidden className={cn("h-0.5 w-3 shrink-0 rounded-full", row.className)} />}
            <span className="font-medium tabular-nums">{row.value}</span>
            <span className="text-muted-foreground">{row.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Accessible table twin of a chart. Numbers right-align in tabular figures. */
export function DataTable({
  caption,
  columns,
  rows,
  renderCell,
}: {
  caption: string;
  columns: { header: string; numeric?: boolean }[];
  rows: string[][];
  /** Replaces a cell's text with something interactive; return undefined to keep the text. */
  renderCell?: (row: number, column: number) => ReactNode | undefined;
}) {
  return (
    <div className="max-h-80 overflow-auto rounded-lg border">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
          <tr>
            {columns.map((column) => (
              <th key={column.header} scope="col" className={cn("px-3 py-2 font-medium", column.numeric ? "text-right" : "text-left")}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className={cn("px-3 py-2", columns[j]?.numeric ? "text-right tabular-nums" : "text-left")}>
                  {renderCell?.(i, j) ?? cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyChart({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">{children}</p>;
}
