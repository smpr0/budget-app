"use client";

import { FLEX_BUCKET_LABELS, FLEX_BUCKETS, formatCents, formatMonthShort } from "@budget/core";
import type { RouterOutputs } from "@budget/api";
import { useQuery } from "@tanstack/react-query";
import { ChevronDownIcon, ChevronRightIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

type Period = RouterOutputs["budget"]["period"];
type Block = { id: string; label: string; totals: number[]; categories: { id: string; name: string; budgeted: boolean; planned: number[] }[] };

/**
 * Year view: one column per month of the year. Decade view: one column per year, ten years from the selected one.
 * The same table as the Month view (Income, Total Income, Expenses, Total Expenses) showing planned amounts; the name
 * column stays put while the columns scroll inside the card. Clicking a month heading opens that month.
 */
export function BudgetPeriodView({ view, month, onPickMonth }: { view: "year" | "decade"; month: string; onPickMonth: (month: string) => void }) {
  const trpc = useTRPC();
  const { data, isPending, isError } = useQuery(trpc.budget.period.queryOptions({ view, month }));

  if (isPending) return <Skeleton className="h-72" />;
  if (isError) return <p className="text-sm text-destructive">Couldn&apos;t load this view. Try refreshing the page.</p>;

  const heading = (column: string) => (view === "year" ? formatMonthShort(column).split(" ")[0]! : column);

  const incomeBlocks: Block[] = data.groups
    .filter((group) => group.kind === "income")
    .map((group) => ({ id: group.id, label: group.name, totals: group.planned, categories: group.categories.map((c) => ({ id: c.categoryId, ...c })) }));

  const expenseGroups = data.groups.filter((group) => group.kind === "expense");
  const expenseBlocks: Block[] =
    data.system === "flex"
      ? FLEX_BUCKETS.map((bucket) => ({
          id: bucket,
          label: FLEX_BUCKET_LABELS[bucket],
          totals: data.buckets[bucket],
          // The flexible number covers its categories, so they have no plan of their own to list.
          categories:
            bucket === "flexible"
              ? []
              : expenseGroups.flatMap((group) => group.categories.filter((c) => c.bucket === bucket).map((c) => ({ id: c.categoryId, ...c }))),
        }))
      : expenseGroups.map((group) => ({ id: group.id, label: group.name, totals: group.planned, categories: group.categories.map((c) => ({ id: c.categoryId, ...c })) }));

  return (
    // w-0 min-w-full: the wide table scrolls inside the card and never widens the page.
    <Card className="w-0 min-w-full gap-0 overflow-hidden p-0">
      <div className="overflow-x-auto">
        <div style={{ minWidth: `${14 + data.columns.length * 6}rem` }}>
          <SectionHeader title="Income" data={data} heading={heading} onPickMonth={onPickMonth} view={view} />
          {incomeBlocks.map((block) => (
            <BlockRows key={block.id} block={block} />
          ))}
          <TotalRow label="Total Income" values={data.incomeTotals} />

          <SectionHeader title="Expenses" data={data} heading={heading} onPickMonth={onPickMonth} view={view} />
          {expenseBlocks.map((block) => (
            <BlockRows key={block.id} block={block} />
          ))}
          <TotalRow label="Total Expenses" values={data.expenseTotals} />
        </div>
      </div>
      <p className="border-t px-3 py-2 text-xs text-muted-foreground">
        Planned amounts only. {view === "year" ? "Each month uses the budget in effect for it." : "Each year adds up its months, so a year whose budgets started part-way is lower."}
        {data.system === "flex" ? " In a flex budget the Flexible row is the flexible number." : ""}
      </p>
    </Card>
  );
}

const rowClass = "flex items-center text-sm tabular-nums";
// Value cells share the width left after the sticky name column (which keeps its place while the rest scrolls).
const cell = "min-w-24 flex-1 shrink-0 basis-24 px-3 text-right";
const stickyName = "sticky left-0 z-10 flex w-44 shrink-0 items-center gap-1.5 px-3 sm:w-56";

function SectionHeader({
  title,
  data,
  heading,
  onPickMonth,
  view,
}: {
  title: string;
  data: Period;
  heading: (column: string) => string;
  onPickMonth: (month: string) => void;
  view: "year" | "decade";
}) {
  return (
    <div className={cn(rowClass, "h-9 bg-muted text-xs font-medium text-muted-foreground")}>
      <span className={cn(stickyName, "h-full bg-muted")}>{title}</span>
      {data.columns.map((column) =>
        view === "year" ? (
          <button key={column} type="button" onClick={() => onPickMonth(column)} aria-label={`Open ${formatMonthShort(column)}`} className={cn(cell, "underline-offset-4 outline-none hover:underline focus-visible:underline")}>
            {heading(column)}
          </button>
        ) : (
          <span key={column} className={cell}>
            {heading(column)}
          </span>
        ),
      )}
    </div>
  );
}

function TotalRow({ label, values }: { label: string; values: number[] }) {
  return (
    <div className={cn(rowClass, "min-h-12 border-y bg-muted font-semibold")}>
      <span className={cn(stickyName, "h-full bg-muted")}>{label}</span>
      {values.map((cents, index) => (
        <span key={index} className={cell}>
          {formatCents(cents)}
        </span>
      ))}
    </div>
  );
}

/** A group or bucket: its totals, its budgeted categories, and the rest behind "Show N unbudgeted". */
function BlockRows({ block }: { block: Block }) {
  const [open, setOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const budgeted = block.categories.filter((c) => c.budgeted);
  const unbudgeted = block.categories.filter((c) => !c.budgeted);
  return (
    <div className="border-t">
      <div className={cn(rowClass, "min-h-12 font-semibold")}>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={cn(stickyName, "h-full bg-card text-left outline-none focus-visible:underline")}>
          {open ? <ChevronDownIcon className="size-4 shrink-0" aria-hidden /> : <ChevronRightIcon className="size-4 shrink-0" aria-hidden />}
          <span className="truncate">{block.label}</span>
        </button>
        {block.totals.map((cents, index) => (
          <span key={index} className={cell}>
            {formatCents(cents)}
          </span>
        ))}
      </div>
      {open && (
        <>
          {budgeted.map((category) => (
            <CategoryRow key={category.id} category={category} />
          ))}
          {showAll && unbudgeted.map((category) => <CategoryRow key={category.id} category={category} />)}
          {unbudgeted.length > 0 && (
            <div className={cn(rowClass, "min-h-9")}>
              <button type="button" onClick={() => setShowAll(!showAll)} className={cn(stickyName, "h-full bg-card text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline")}>
                {showAll ? <EyeOffIcon className="size-3.5" aria-hidden /> : <EyeIcon className="size-3.5" aria-hidden />}
                {showAll ? "Hide unbudgeted" : `Show ${unbudgeted.length} unbudgeted`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CategoryRow({ category }: { category: Block["categories"][number] }) {
  return (
    <div className={cn(rowClass, "min-h-10 border-t border-dashed")}>
      <span className={cn(stickyName, "h-full bg-card pl-9")}>
        <span className="truncate">{category.name}</span>
      </span>
      {category.planned.map((cents, index) => (
        <span key={index} className={cell}>
          {category.budgeted ? formatCents(cents) : ""}
        </span>
      ))}
    </div>
  );
}
