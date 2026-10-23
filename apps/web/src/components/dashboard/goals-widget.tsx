"use client";

import { formatCents, formatDateString } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { GoalStatusBadge } from "@/components/goals/goal-status";
import { Money } from "@/components/money";
import { useTRPC } from "@/trpc/react";

import { Change, ProgressBar, WidgetCard, WidgetEmpty, WidgetError, WidgetSkeleton } from "./widget-card";

const TITLE = "Savings goals";
const MAX_GOALS = 4;

export function GoalsWidget() {
  const trpc = useTRPC();
  const { data, isPending, isError } = useQuery(trpc.goal.list.queryOptions());

  if (isError) return <WidgetError title={TITLE} />;
  if (isPending) return <WidgetSkeleton title={TITLE} height={220} />;

  const goals = data.filter((goal) => goal.status !== "archived");
  const shown = goals.slice(0, MAX_GOALS);
  const savedCents = goals.reduce((sum, goal) => sum + goal.progressCents, 0);

  return (
    <WidgetCard
      title={TITLE}
      summary={
        goals.length > 0 ? (
          <Link href="/goals" className="underline-offset-4 hover:underline">
            {formatCents(savedCents)} saved across {goals.length} {goals.length === 1 ? "goal" : "goals"}
          </Link>
        ) : undefined
      }
    >
      {goals.length === 0 ? (
        <WidgetEmpty>
          No goals yet.{" "}
          <Link href="/goals" className="underline underline-offset-4">
            Create one
          </Link>{" "}
          and link the accounts you save in.
        </WidgetEmpty>
      ) : (
        <ul className="flex flex-col divide-y">
          {shown.map((goal) => {
            const percent = goal.targetCents === null ? 0 : Math.min(100, Math.max(0, Math.round((goal.progressCents / goal.targetCents) * 100)));
            return (
              <li key={goal.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="truncate font-medium">{goal.name}</span>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <GoalStatusBadge goal={goal} />
                      <span>{goal.targetDate ? `by ${formatDateString(goal.targetDate)}` : "No target date"}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <Money cents={goal.progressCents} className="font-medium" />
                    {goal.status === "active" && goal.averageMonthlyCents !== null && <Change cents={goal.averageMonthlyCents} suffix="a month lately" className="text-xs" />}
                  </div>
                </div>
                {goal.targetCents !== null && <ProgressBar percent={percent} label={`${goal.name} progress`} tone={goal.progressCents >= goal.targetCents ? "good" : "primary"} />}
                <p className="text-xs text-muted-foreground tabular-nums">
                  {goal.targetCents === null ? "Open-ended savings" : `${percent}% of ${formatCents(goal.targetCents)}`}
                </p>
              </li>
            );
          })}
          {goals.length > shown.length && (
            <li className="pt-3 text-xs text-muted-foreground">
              <Link href="/goals" className="underline-offset-4 hover:underline">
                + {goals.length - shown.length} more
              </Link>
            </li>
          )}
        </ul>
      )}
    </WidgetCard>
  );
}
