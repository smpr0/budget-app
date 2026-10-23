"use client";

import { formatCents, formatMonthShort } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangleIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

/**
 * Year view: the 12 months of the year, planned against actual for each category group (or flex bucket). Decade view:
 * the same for each year of the decade. Clicking a month heading opens that month.
 */
export function BudgetPeriodView({ view, month, onPickMonth }: { view: "year" | "decade"; month: string; onPickMonth: (month: string) => void }) {
  const trpc = useTRPC();
  const { data, isPending, isError } = useQuery(trpc.budget.period.queryOptions({ view, month }));

  if (isPending) return <Skeleton className="h-72" />;
  if (isError) return <p className="text-sm text-destructive">Couldn&apos;t load this view. Try refreshing the page.</p>;

  const heading = (column: string) => (view === "year" ? formatMonthShort(column).split(" ")[0]! : column);
  const columnsTemplate = `minmax(9rem,12rem) repeat(${data.columns.length}, minmax(5.5rem,1fr))`;

  return (
    // w-0 min-w-full: the wide grid scrolls inside the card and never widens the page.
    <Card className="w-0 min-w-full gap-0 overflow-hidden p-0">
      <div className="overflow-x-auto">
        <div className={cn("text-sm", view === "year" ? "min-w-[64rem]" : "min-w-[44rem]")}>
          <div className="grid items-center gap-x-2 border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground" style={{ gridTemplateColumns: columnsTemplate }}>
            <span>{view === "year" ? "Planned vs actual by month" : "Planned vs actual by year"}</span>
            {data.columns.map((column) =>
              view === "year" ? (
                <button key={column} type="button" onClick={() => onPickMonth(column)} className="text-right underline-offset-4 outline-none hover:underline focus-visible:underline" aria-label={`Open ${formatMonthShort(column)}`}>
                  {heading(column)}
                </button>
              ) : (
                <span key={column} className="text-right">
                  {heading(column)}
                </span>
              ),
            )}
          </div>
          {data.sections.map((section) => (
            <div key={section.id}>
              <div className="bg-muted/30 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{section.label}</div>
              {section.rows.map((row) => (
                <Row key={row.id} label={row.label} cells={row.cells} income={section.id === "income"} template={columnsTemplate} />
              ))}
              <Row label={`Total ${section.label}`} cells={section.totals} income={section.id === "income"} template={columnsTemplate} strong />
            </div>
          ))}
        </div>
      </div>
      <p className="border-t px-3 py-2 text-xs text-muted-foreground">
        Each cell shows what was {`earned or spent`} with the planned amount underneath. Flex budgets group expenses into Fixed, Non-Monthly and Flexible.
      </p>
    </Card>
  );
}

function Row({
  label,
  cells,
  income,
  template,
  strong,
}: {
  label: string;
  cells: { plannedCents: number; actualCents: number }[];
  income: boolean;
  template: string;
  strong?: boolean;
}) {
  return (
    <div className={cn("grid items-start gap-x-2 border-b px-3 py-2 tabular-nums", strong && "bg-muted/20 font-semibold")} style={{ gridTemplateColumns: template }}>
      <span className={cn("truncate font-sans", !strong && "font-medium")}>{label}</span>
      {cells.map((cell, index) => {
        const over = !income && cell.plannedCents > 0 && cell.actualCents > cell.plannedCents;
        return (
          <span key={index} className="flex flex-col items-end text-right">
            <span className={cn(over && "text-destructive")}>
              {over && <AlertTriangleIcon className="mr-0.5 inline size-3" aria-label="over budget" />}
              {formatCents(cell.actualCents)}
            </span>
            <span className="text-xs font-normal text-muted-foreground">{cell.plannedCents > 0 ? `of ${formatCents(cell.plannedCents)}` : "no plan"}</span>
          </span>
        );
      })}
    </div>
  );
}
