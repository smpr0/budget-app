"use client";

import { barPercent, formatCents, formatMonth } from "@budget/core";
import { skipToken, useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { Money } from "@/components/money";
import { useCurrentMonth } from "@/lib/use-current-month";
import { useTRPC } from "@/trpc/react";

import { ProgressBar, WidgetCard, WidgetError, WidgetSkeleton } from "./widget-card";

const TITLE = "Budget";

export function BudgetWidget() {
  const trpc = useTRPC();
  const month = useCurrentMonth();
  const { data, isPending, isError } = useQuery(trpc.budget.month.queryOptions(month ? { month } : skipToken));

  if (isError) return <WidgetError title={TITLE} />;
  if (isPending || !month) return <WidgetSkeleton title={TITLE} height={220} />;

  const over = data.spentCents > data.budgetedCents;
  const budgeted = data.budgetedCents > 0;

  return (
    <WidgetCard
      title={TITLE}
      summary={
        <Link href="/budget" className="underline-offset-4 hover:underline">
          {formatMonth(month)}
        </Link>
      }
    >
      <HiddenAccountsNote count={data.hiddenAccountCount} />
      <section className="flex items-baseline justify-between gap-3" aria-label="Income">
        <h3 className="text-sm font-medium">Income</h3>
        <span className="text-sm font-medium tabular-nums">{formatCents(data.incomeCents)} earned</span>
      </section>

      <section className="flex flex-col gap-2 border-t pt-3" aria-label="Expenses">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-medium">Expenses</h3>
          <span className="text-sm tabular-nums text-muted-foreground">{budgeted ? `${formatCents(data.budgetedCents)} budgeted` : "Nothing budgeted"}</span>
        </div>
        <ProgressBar percent={budgeted ? barPercent(data.spentCents, data.budgetedCents) : 0} label="Budgeted spending so far" tone={over ? "danger" : "spending"} />
        <div className="flex items-baseline justify-between gap-3 text-sm tabular-nums">
          <span className="font-medium">{formatCents(data.spentCents)} spent</span>
          {budgeted && (
            <span className={over ? "text-destructive" : "text-muted-foreground"}>
              {over ? `${formatCents(data.spentCents - data.budgetedCents)} over` : `${formatCents(data.remainingCents)} remaining`}
            </span>
          )}
        </div>
        {!budgeted && (
          <p className="text-sm text-muted-foreground">
            Set a monthly amount for a category on the{" "}
            <Link href="/budget" className="underline underline-offset-4">
              Budget page
            </Link>{" "}
            to track it here.
          </p>
        )}
      </section>

      {(data.goalsCents > 0 || data.unbudgetedSpentCents > 0) && (
        <dl className="flex flex-col gap-1 border-t pt-3 text-sm">
          {data.goalsCents > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Set aside for goals</dt>
              <dd>
                <Money cents={data.goalsCents} />
              </dd>
            </div>
          )}
          {data.goalsCents > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Left after goals</dt>
              <dd className={data.leftCents < 0 ? "text-destructive" : undefined}>
                <Money cents={data.leftCents} />
              </dd>
            </div>
          )}
          {data.unbudgetedSpentCents > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Spent outside the budget</dt>
              <dd>
                <Money cents={data.unbudgetedSpentCents} />
              </dd>
            </div>
          )}
        </dl>
      )}
    </WidgetCard>
  );
}
