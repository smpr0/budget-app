"use client";

import { FLEX_BUCKET_LABELS, FLEX_BUCKETS, formatCents, usedPercent } from "@budget/core";
import { AlertTriangleIcon, InfoIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

import type { Plan } from "./budget-parts";

/** Left to budget, and Summary / Income / Expenses progress bars. On a phone it sits above the table. */
export function BudgetSummary({ plan }: { plan: Plan }) {
  const left = plan.leftToBudgetCents;
  const expenseGroups = plan.groups.filter((group) => group.kind === "expense");
  const incomeGroups = plan.groups.filter((group) => group.kind === "income");

  return (
    <div className="flex flex-col gap-3">
      <Card size="sm" className={cn(left >= 0 ? "bg-green-600/10 dark:bg-green-500/10" : "bg-destructive/10")}>
        <CardContent className="flex flex-col items-center gap-1 py-2 text-center">
          <span className={cn("text-2xl font-semibold tabular-nums", left >= 0 ? "text-green-700 dark:text-green-400" : "text-destructive")}>
            {formatCents(left)}
          </span>
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            {left < 0 && <AlertTriangleIcon className="size-3.5" aria-hidden />}
            {left < 0 ? "Over-allocated" : "Left to budget"}
            <span title="Planned income minus planned expenses" className="inline-flex">
              <InfoIcon className="size-3.5" aria-label="Planned income minus planned expenses" />
            </span>
          </span>
        </CardContent>
      </Card>

      <Card size="sm">
        <CardContent>
          <Tabs defaultValue="summary" className="gap-4">
            <TabsList className="self-center">
              <TabsTrigger value="summary">Summary</TabsTrigger>
              <TabsTrigger value="income">Income</TabsTrigger>
              <TabsTrigger value="expenses">Expenses</TabsTrigger>
            </TabsList>
            <TabsContent value="summary" className="flex flex-col gap-5">
              <Bar label="Income" planned={plan.income.plannedCents} actual={plan.income.actualCents} kind="income" />
              <Bar label="Expenses" planned={plan.expenses.availableCents} actual={plan.expenses.actualCents} kind="expense" />
            </TabsContent>
            <TabsContent value="income" className="flex flex-col gap-5">
              {incomeGroups.map((group) => (
                <Bar key={group.id} label={group.name} planned={group.totals.plannedCents} actual={group.totals.actualCents} kind="income" />
              ))}
            </TabsContent>
            <TabsContent value="expenses" className="flex flex-col gap-5">
              {plan.system === "flex"
                ? FLEX_BUCKETS.map((bucket) => (
                    <Bar key={bucket} label={FLEX_BUCKET_LABELS[bucket]} planned={plan.buckets[bucket].availableCents} actual={plan.buckets[bucket].actualCents} kind="expense" />
                  ))
                : expenseGroups.map((group) => (
                    <Bar key={group.id} label={group.name} planned={group.totals.availableCents} actual={group.totals.actualCents} kind="expense" />
                  ))}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

/** Earned or spent against what was planned, with the remainder in words (over budget has a word and icon, not just red). */
function Bar({ label, planned, actual, kind }: { label: string; planned: number; actual: number; kind: "income" | "expense" }) {
  const percent = usedPercent(actual, planned);
  const over = kind === "expense" && actual > planned;
  const remaining = planned - actual;
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-sm font-semibold">{label}</span>
        <span className="shrink-0 text-muted-foreground tabular-nums">{formatCents(planned)} planned</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${label}: ${kind === "income" ? "earned" : "spent"} ${formatCents(actual)} of ${formatCents(planned)}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className={cn("h-full rounded-full", over ? "bg-destructive" : kind === "income" ? "bg-viz-income" : "bg-viz-spending")} style={{ width: `${percent}%` }} />
      </div>
      <div className="flex items-baseline justify-between gap-3 tabular-nums">
        <span className="font-semibold">
          {formatCents(actual)} {kind === "income" ? "earned" : "spent"}
        </span>
        {over ? (
          <span className="flex items-center gap-1 font-medium text-destructive">
            <AlertTriangleIcon className="size-3" aria-hidden />
            {formatCents(-remaining)} over
          </span>
        ) : (
          <span className="text-muted-foreground">{formatCents(Math.max(0, remaining))} remaining</span>
        )}
      </div>
    </div>
  );
}
