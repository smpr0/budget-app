"use client";

import { DRILL_SORTS, type DrillSort, formatCents, formatDateString, groupRowsByDate, sortRows } from "@budget/core";
import { ChevronRightIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type DrillTransaction = {
  id: string;
  date: string;
  merchant: string;
  accountName: string;
  /** The amount that counts toward this page (a part of a split, or the whole amount). */
  shareCents: number;
  shareCategoryName: string | null;
  splitCount: number;
};

/** The transactions of the selected period under date headings with each day's total, and a Sort control. */
export function DrillTransactions<T extends DrillTransaction>({
  rows,
  flowPeriodLabel,
  onOpen,
}: {
  rows: readonly T[];
  flowPeriodLabel: string;
  onOpen: (row: T) => void;
}) {
  const [sort, setSort] = useState<DrillSort>("date-desc");
  const days = useMemo(() => {
    const sorted = sortRows(rows.map((row) => ({ ...row, amountCents: row.shareCents })), sort);
    // Sorting by amount mixes days, so only the date sorts get headings.
    return sort.startsWith("date") ? groupRowsByDate(sorted) : [{ date: "", rows: sorted, totalCents: 0 }];
  }, [rows, sort]);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Transactions</CardTitle>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Sort
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as DrillSort)}
            className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground dark:bg-input/30"
          >
            {DRILL_SORTS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {rows.length === 0 ? (
          <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">No transactions in {flowPeriodLabel}.</p>
        ) : (
          days.map((day) => (
            <section key={day.date || "all"} aria-label={day.date ? formatDateString(day.date) : "All transactions"}>
              {day.date && (
                <h3 className="mb-1 flex items-baseline justify-between gap-2 text-xs font-medium text-muted-foreground">
                  <span>{formatDateString(day.date)}</span>
                  <span className="tabular-nums">{formatCents(day.totalCents)}</span>
                </h3>
              )}
              <ul className="divide-y rounded-lg border">
                {day.rows.map((row) => (
                  <li key={`${row.id}-${row.shareCents}-${row.shareCategoryName}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{row.merchant}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {row.shareCategoryName ?? "Uncategorized"} · {row.accountName}
                        {!day.date && ` · ${formatDateString(row.date)}`}
                      </span>
                    </div>
                    {row.splitCount > 0 && <Badge variant="outline">Split</Badge>}
                    <Money cents={row.shareCents} signed className="shrink-0" />
                    <Button variant="ghost" size="icon-sm" aria-label={`Open ${row.merchant} on ${formatDateString(row.date)}`} onClick={() => onOpen(row)}>
                      <ChevronRightIcon />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </CardContent>
    </Card>
  );
}
