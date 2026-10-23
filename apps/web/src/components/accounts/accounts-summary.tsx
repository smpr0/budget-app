"use client";

import { type AccountGroupKey, type BalanceLine, type SummarySide, summarizeByGroup } from "@budget/core";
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
  other: "bg-viz-muted",
};

type Mode = "totals" | "percent";

export function AccountsSummary({ accounts }: { accounts: readonly BalanceLine[] }) {
  const [mode, setMode] = useState<Mode>("totals");
  const summary = summarizeByGroup(accounts);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle>Summary</CardTitle>
        <div role="group" aria-label="Show amounts as" className="flex rounded-lg bg-muted p-0.5">
          {(["totals", "percent"] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={mode === value ? "default" : "ghost"}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              {value === "totals" ? "Totals" : "Percent"}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <SideBlock title="Assets" side={summary.assets} mode={mode} />
        <SideBlock title="Liabilities" side={summary.liabilities} mode={mode} />
        <div className="flex items-center justify-between border-t pt-4 font-medium">
          <span>Net worth</span>
          <Money cents={summary.netWorthCents} />
        </div>
      </CardContent>
    </Card>
  );
}

function SideBlock({ title, side, mode }: { title: string; side: SummarySide; mode: Mode }) {
  const parts = side.parts.filter((part) => part.cents !== 0);
  const bar = parts.filter((part) => part.percent > 0);
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex items-center justify-between font-medium">
        <h3>{title}</h3>
        <Money cents={side.totalCents} />
      </div>
      {bar.length > 0 ? (
        <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full" role="presentation">
          {bar.map((part) => (
            <div key={part.key} className={cn("h-full first:rounded-l-full last:rounded-r-full", GROUP_COLOR[part.key])} style={{ width: `${part.percent}%` }} />
          ))}
        </div>
      ) : (
        <div className="h-2.5 w-full rounded-full bg-muted" role="presentation" />
      )}
      {parts.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing here yet.</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {parts.map((part) => (
            <li key={part.key} className="flex items-center gap-2">
              <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", GROUP_COLOR[part.key])} />
              <span className="min-w-0 flex-1 truncate">{part.label}</span>
              {mode === "totals" ? (
                <Money cents={part.cents} />
              ) : (
                <span className="tabular-nums">{part.percent}%</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
