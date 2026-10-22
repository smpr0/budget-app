"use client";

import type { RouterOutputs } from "@budget/api";
import { foldSpending, formatCents } from "@budget/core";
import {
  Bar,
  BarChart,
  type BarShapeProps,
  LabelList,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";

import { useIsMobile } from "@/hooks/use-mobile";

import { ClientOnly, DataTable, EmptyChart, TooltipFrame } from "./chart-parts";

export type SpendingItem = RouterOutputs["report"]["spendingByCategory"]["items"][number];

type Row = { name: string; spentCents: number; groupName: string | null; isOther: boolean; share: number };

const ROW_HEIGHT = 34;

const truncate = (name: string, max: number) => (name.length > max ? `${name.slice(0, max - 1)}…` : name);
const percent = (share: number) => `${Math.round(share * 100)}%`;

function toRows(items: SpendingItem[], totalCents: number, maxItems: number): Row[] {
  const { shown, other } = foldSpending(items, maxItems);
  const rows: Row[] = shown.map((item) => ({
    name: item.name,
    spentCents: item.spentCents,
    groupName: item.groupName,
    isOther: false,
    share: totalCents > 0 ? item.spentCents / totalCents : 0,
  }));
  if (other) {
    rows.push({
      name: "Other",
      spentCents: other.spentCents,
      groupName: `${other.count} smaller categories`,
      isOther: true,
      share: totalCents > 0 ? other.spentCents / totalCents : 0,
    });
  }
  return rows;
}

function SpendingTooltip({ active, payload }: TooltipContentProps) {
  const row = payload?.[0]?.payload as Row | undefined;
  if (!active || !row) return null;
  return (
    <TooltipFrame
      title={row.name}
      rows={[
        { label: "Spent", value: formatCents(row.spentCents), className: row.isOther ? "bg-viz-muted" : "bg-viz-spending" },
        { label: "of total spending", value: percent(row.share) },
        ...(row.groupName ? [{ label: row.groupName, value: "" }] : []),
      ]}
    />
  );
}

/** Rounded only at the data end, grown from the baseline; "Other" is the gray de-emphasis bar. */
function SpendingBar(props: BarShapeProps) {
  const row = props.payload as Row;
  return <Rectangle {...props} fill={row.isOther ? "var(--viz-muted)" : "var(--viz-spending)"} />;
}

/**
 * Horizontal bars of net spending per category, biggest first, one color (the categories have no order to encode).
 * Anything past `maxItems` folds into a gray "Other" bar. Values sit at the bar tips.
 */
export function SpendingBars({ items, totalCents, maxItems }: { items: SpendingItem[]; totalCents: number; maxItems: number }) {
  const isMobile = useIsMobile();
  if (items.length === 0) return <EmptyChart>No spending in this period.</EmptyChart>;

  const rows = toRows(items, totalCents, maxItems);
  const height = rows.length * ROW_HEIGHT + 8;
  const labelWidth = isMobile ? 104 : 148;
  const labelChars = isMobile ? 12 : 22;
  // Room for the longest value label at the bar tip (about 7px per character at 12px) so it is never clipped.
  const valueWidth = Math.max(...rows.map((row) => formatCents(row.spentCents).length)) * 7 + 12;

  return (
    <ClientOnly height={height}>
      <div role="group" aria-label="Spending by category. The table view lists every value.">
        <ResponsiveContainer width="100%" height={height} initialDimension={{ width: 480, height }}>
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: valueWidth, bottom: 4, left: 0 }} barCategoryGap={10}>
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="name"
              width={labelWidth}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--foreground)", fontSize: isMobile ? 12 : 13 }}
              tickFormatter={(name: string) => truncate(name, labelChars)}
            />
            <Tooltip content={SpendingTooltip} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
            <Bar dataKey="spentCents" maxBarSize={20} radius={[0, 4, 4, 0]} shape={SpendingBar} isAnimationActive={false}>
              <LabelList
                dataKey="spentCents"
                position="right"
                formatter={(value) => formatCents(Number(value))}
                fill="var(--foreground)"
                fontSize={12}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ClientOnly>
  );
}

export function SpendingTable({ items, totalCents }: { items: SpendingItem[]; totalCents: number }) {
  return (
    <DataTable
      caption="Net spending by category, biggest first"
      columns={[{ header: "Category" }, { header: "Group" }, { header: "Spent", numeric: true }, { header: "Share", numeric: true }]}
      rows={items.map((item) => [
        item.name,
        item.groupName ?? "—",
        formatCents(item.spentCents),
        percent(totalCents > 0 ? item.spentCents / totalCents : 0),
      ])}
    />
  );
}
