"use client";

import { addMonths, formatCents, formatMonth, monthOf, toUtcDateString, yearsOfDecade } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon, SettingsIcon, TargetIcon } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { BudgetPeriodView } from "./budget-period-view";
import { BudgetSettingsDialog } from "./budget-settings-dialog";
import { BudgetSummary } from "./budget-summary";
import { BudgetTable } from "./budget-table";

const subscribeNever = () => () => {};
const currentMonthSnapshot = () => monthOf(toUtcDateString(new Date()));

type View = "month" | "year" | "decade";
const VIEWS: { value: View; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
  { value: "decade", label: "Decade" },
];
const STEP: Record<View, number> = { month: 1, year: 12, decade: 120 };

export function BudgetView() {
  const trpc = useTRPC();
  // The current month is only known in the browser; until then show a placeholder.
  const [month, setMonth] = useState<string | null>(null);
  const [view, setView] = useState<View>("month");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const currentMonth = useSyncExternalStore(subscribeNever, currentMonthSnapshot, () => null);
  const shown = month ?? currentMonth;

  const plan = useQuery({ ...trpc.budget.plan.queryOptions({ month: shown ?? "2000-01" }), enabled: shown !== null && view === "month" });
  const settings = useQuery(trpc.budget.settings.queryOptions());

  const title =
    shown === null ? "Budget" : view === "month" ? formatMonth(shown) : view === "year" ? shown.slice(0, 4) : `${yearsOfDecade(shown)[0]} - ${yearsOfDecade(shown)[9]}`;
  const move = (direction: 1 | -1) => shown && setMonth(addMonths(shown, direction * STEP[view]));

  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight" aria-live="polite">
          {title}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label={view === "month" ? "Previous month" : view === "year" ? "Previous year" : "Previous decade"} disabled={!shown} onClick={() => move(-1)}>
            <ChevronLeftIcon />
          </Button>
          <Button variant="outline" size="icon" aria-label={view === "month" ? "Next month" : view === "year" ? "Next year" : "Next decade"} disabled={!shown} onClick={() => move(1)}>
            <ChevronRightIcon />
          </Button>
          <Button variant="outline" disabled={!currentMonth} onClick={() => setMonth(currentMonth)}>
            Today
          </Button>
          <div role="group" aria-label="View" className="flex rounded-lg border p-0.5">
            {VIEWS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={view === option.value}
                onClick={() => setView(option.value)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  view === option.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <Button variant="outline" onClick={() => setSettingsOpen(true)} disabled={!settings.data}>
            <SettingsIcon data-icon="inline-start" />
            Settings
          </Button>
        </div>
      </div>

      {shown && view !== "month" ? (
        <BudgetPeriodView
          view={view}
          month={shown}
          onPickMonth={(picked) => {
            setMonth(picked);
            setView("month");
          }}
        />
      ) : plan.isPending || !shown ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </div>
      ) : plan.isError ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your budget. Try refreshing the page.</p>
      ) : (
        <>
          <HiddenAccountsNote count={plan.data.hiddenAccountCount} />
          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="order-2 flex min-w-0 flex-col gap-3 lg:order-1">
              <BudgetTable plan={plan.data} month={shown} />
              {plan.data.unbudgetedSpentCents > 0 && (
                <p className="text-sm text-muted-foreground">
                  {formatCents(plan.data.unbudgetedSpentCents)} was spent outside your budget
                  {plan.data.system === "flex" ? " (in categories with no amount, or with no category)" : " (in categories with no budget, or with no category)"}.
                </p>
              )}
              {plan.data.goals.length > 0 && (
                <Card>
                  <CardContent className="flex flex-col gap-1">
                    <h2 className="flex items-center justify-between pb-2 text-sm font-medium text-muted-foreground">
                      <span>Set aside for goals ({formatCents(plan.data.goalsCents)} a month)</span>
                      <Link href="/goals" className="text-xs underline-offset-4 hover:underline">
                        Goals
                      </Link>
                    </h2>
                    <div className="flex flex-col divide-y">
                      {plan.data.goals.map((line) => (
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
            </div>
            <div className="order-1 lg:order-2">
              <BudgetSummary plan={plan.data} />
            </div>
          </div>
        </>
      )}

      {settings.data && (
        <BudgetSettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          system={settings.data.system}
          defaultScope={settings.data.defaultScope}
          month={currentMonth ?? shown ?? "2000-01"}
        />
      )}
    </>
  );
}
