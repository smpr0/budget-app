"use client";

import { accountsCsv, type AccountGroupKey, type CsvAccount, summarizeByGroup, type SummarySide } from "@budget/core";
import { useState } from "react";

import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Each group keeps its colour wherever it appears (tokens in globals.css). */
const GROUP_COLOR: Record<AccountGroupKey, string> = {
  cash: "bg-viz-cash",
  investments: "bg-viz-investments",
  real_estate: "bg-viz-real-estate",
  loans: "bg-viz-loans",
  credit_cards: "bg-viz-credit-cards",
  other_liabilities: "bg-viz-other-liabilities",
  other: "bg-viz-muted",
};

type Mode = "totals" | "percent";

function downloadCsv(accounts: readonly CsvAccount[]) {
  const url = URL.createObjectURL(new Blob([accountsCsv(accounts)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "accounts.csv";
  link.click();
  URL.revokeObjectURL(url);
}

/** Assets and liabilities by group, for the accounts the page is showing (so a filter narrows it too). */
export function AccountsSummary({ accounts }: { accounts: readonly CsvAccount[] }) {
  const [mode, setMode] = useState<Mode>("totals");
  const summary = summarizeByGroup(accounts);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle>Summary</CardTitle>
        <div role="group" aria-label="Show amounts as" className="flex rounded-full bg-muted p-0.5">
          {(["totals", "percent"] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={mode === value ? "secondary" : "ghost"}
              className="rounded-full"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              {value === "totals" ? "Totals" : "Percent"}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <SideBlock title="Assets" side={summary.assets} mode={mode} />
        <div role="separator" className="border-t" />
        <SideBlock title="Liabilities" side={summary.liabilities} mode={mode} />
        <div role="separator" className="border-t" />
        <Button variant="link" className="self-center" disabled={accounts.length === 0} onClick={() => downloadCsv(accounts)}>
          Download CSV
        </Button>
      </CardContent>
    </Card>
  );
}

function SideBlock({ title, side, mode }: { title: string; side: SummarySide; mode: Mode }) {
  // A group at zero (or negative) takes no room in the bar, but keeps its row. "Other" only shows when it has something.
  const rows = side.parts.filter((part) => part.key !== "other" || part.cents !== 0);
  const bar = side.parts.filter((part) => part.percent > 0);
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{title}</h3>
        <Money cents={side.totalCents} className="text-muted-foreground" />
      </div>
      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted" role="presentation">
        {bar.map((part) => (
          <div key={part.key} className={cn("h-full", GROUP_COLOR[part.key])} style={{ width: `${part.percent}%` }} />
        ))}
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {rows.map((part) => (
          <li key={part.key} className="flex items-center gap-2">
            <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", GROUP_COLOR[part.key])} />
            <span className="min-w-0 flex-1 truncate">{part.label}</span>
            {mode === "totals" ? <Money cents={part.cents} /> : <span className="tabular-nums">{part.percent}%</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
