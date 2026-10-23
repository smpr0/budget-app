"use client";

import { addMonths, formatCents, formatMonth, monthOf, toUtcDateString } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon, PiggyBankIcon, RepeatIcon, TargetIcon } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { BudgetDialog, type BudgetCategory } from "./budget-dialog";

const subscribeNever = () => () => {};
const currentMonthSnapshot = () => monthOf(toUtcDateString(new Date()));

export function BudgetView() {
  const trpc = useTRPC();
  // The current month is only known in the browser; until then show a placeholder.
  const [month, setMonth] = useState<string | null>(null);
  const currentMonth = useSyncExternalStore(subscribeNever, currentMonthSnapshot, () => null);
  const shown = month ?? currentMonth;
  const [editing, setEditing] = useState<BudgetCategory | null>(null);

  const data = useQuery({ ...trpc.budget.month.queryOptions({ month: shown ?? "2000-01" }), enabled: shown !== null });

  return (
    <>
      <PageHeader title="Budget" description="Plan each month and see what's left to spend.">
        {shown && (
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setMonth(addMonths(shown, -1))}>
              <ChevronLeftIcon />
            </Button>
            <Button variant="outline" className="min-w-36" onClick={() => setMonth(currentMonth)} aria-label="Jump to this month">
              {formatMonth(shown)}
            </Button>
            <Button variant="outline" size="icon" aria-label="Next month" onClick={() => setMonth(addMonths(shown, 1))}>
              <ChevronRightIcon />
            </Button>
          </div>
        )}
      </PageHeader>

      {data.isPending || !shown ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </div>
      ) : data.isError ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your budget. Try refreshing the page.</p>
      ) : (
        <>
          <HiddenAccountsNote count={data.data.hiddenAccountCount} />
          <div className={cn("grid gap-3", data.data.goalsCents > 0 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
            <Summary label="Budgeted" cents={data.data.budgetedCents} />
            <Summary label="Spent" cents={data.data.spentCents} />
            {data.data.goalsCents > 0 && <Summary label="Goals" cents={data.data.goalsCents} />}
            <Summary label="Left" cents={data.data.leftCents} tone={data.data.leftCents < 0 ? "bad" : "good"} />
          </div>
          {data.data.goals.length > 0 && (
            <Card>
              <CardContent className="flex flex-col gap-1">
                <h2 className="flex items-center justify-between pb-2 text-sm font-medium text-muted-foreground">
                  <span>Set aside for goals</span>
                  <Link href="/goals" className="text-xs underline-offset-4 hover:underline">
                    Goals
                  </Link>
                </h2>
                <div className="flex flex-col divide-y">
                  {data.data.goals.map((line) => (
                    <div key={line.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <span className="flex min-w-0 items-center gap-1.5 font-medium">
                        <TargetIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="truncate">{line.name}</span>
                      </span>
                      <span className="shrink-0 text-sm font-medium tabular-nums">{formatCents(line.amountCents)} a month</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
          {(data.data.unbudgetedSpentCents !== 0 || data.data.incomeCents !== 0) && (
            <p className="text-sm text-muted-foreground">
              {data.data.unbudgetedSpentCents !== 0 && <>Also spent {formatCents(data.data.unbudgetedSpentCents)} in categories without a budget. </>}
              {data.data.incomeCents !== 0 && <>Income this month: {formatCents(data.data.incomeCents)}.</>}
            </p>
          )}

          {data.data.budgetedCents === 0 && data.data.spentCents === 0 && (
            <Card>
              <CardContent className="flex flex-col items-center gap-2 py-8 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                  <PiggyBankIcon className="size-6 text-muted-foreground" />
                </div>
                <p className="max-w-sm text-sm text-muted-foreground">
                  No budgets yet for {formatMonth(shown)}. Tap a category below to set one; it carries forward to later months.
                </p>
              </CardContent>
            </Card>
          )}

          {data.data.groups.map((group) => (
            <Card key={group.id}>
              <CardContent className="flex flex-col gap-1">
                <h2 className="pb-2 text-sm font-medium text-muted-foreground">{group.name}</h2>
                <div className="flex flex-col divide-y">
                  {group.categories.map((category) => (
                    <CategoryRow key={category.categoryId} category={category} onEdit={() => setEditing(category)} />
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </>
      )}

      <BudgetDialog
        key={editing?.categoryId ?? "none"}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        category={editing}
        month={shown ?? "2000-01"}
      />
    </>
  );
}

function Summary({ label, cents, tone }: { label: string; cents: number; tone?: "good" | "bad" }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className={cn("truncate text-base font-semibold tabular-nums sm:text-lg", tone === "bad" && "text-destructive")}>
          {formatCents(cents)}
        </span>
      </CardContent>
    </Card>
  );
}

type Row = {
  categoryId: string;
  name: string;
  spentCents: number;
  setThisMonth: boolean;
  progress: {
    budgetCents: number;
    carryCents: number;
    availableCents: number;
    remainingCents: number;
    rollover: boolean;
  } | null;
};

function CategoryRow({ category, onEdit }: { category: Row; onEdit: () => void }) {
  const { progress } = category;
  const available = progress?.availableCents ?? 0;
  const used = progress && available > 0 ? Math.min(100, Math.max(0, (category.spentCents / available) * 100)) : progress ? 100 : 0;
  const over = progress !== null && progress.remainingCents < 0;
  const nearly = progress !== null && !over && available > 0 && category.spentCents / available >= 0.85;

  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={`Edit budget for ${category.name}`}
      className="flex w-full flex-col gap-2 py-3 text-left outline-none first:pt-0 last:pb-0 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-center gap-1.5 font-medium">
          <span className="truncate">{category.name}</span>
          {progress?.rollover && <RepeatIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="Rolls over" />}
        </span>
        {progress ? (
          <span className={cn("shrink-0 text-sm font-medium tabular-nums", over ? "text-destructive" : "text-green-600 dark:text-green-400")}>
            {over ? `${formatCents(-progress.remainingCents)} over` : `${formatCents(progress.remainingCents)} left`}
          </span>
        ) : (
          <span className="shrink-0 text-sm text-muted-foreground">
            {category.spentCents !== 0 ? `${formatCents(category.spentCents)} spent · ` : ""}Set budget
          </span>
        )}
      </div>

      {progress && (
        <>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(used)}
            aria-label={`${category.name} spending`}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn("h-full rounded-full transition-all", over ? "bg-destructive" : nearly ? "bg-amber-500" : "bg-primary")}
              style={{ width: `${used}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>
              {formatCents(category.spentCents)} of {formatCents(available)}
            </span>
            {progress.carryCents !== 0 && (
              <span>
                {progress.carryCents > 0 ? "+" : "−"}
                {formatCents(Math.abs(progress.carryCents))} rolled over
              </span>
            )}
          </div>
        </>
      )}
    </button>
  );
}
