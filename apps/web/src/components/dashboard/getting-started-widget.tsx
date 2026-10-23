"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { ProgressBar, WidgetCard, WidgetError, WidgetSkeleton } from "./widget-card";

const TITLE = "Getting started";

export function GettingStartedWidget() {
  const trpc = useTRPC();
  const { data, isPending, isError } = useQuery(trpc.dashboard.gettingStarted.queryOptions());

  if (isError) return <WidgetError title={TITLE} />;
  if (isPending) return <WidgetSkeleton title={TITLE} height={200} />;

  const total = data.steps.length;
  return (
    <WidgetCard title={TITLE} summary={`${data.doneCount} of ${total} steps done`}>
      <ProgressBar percent={Math.round((data.doneCount / total) * 100)} label="Getting started progress" tone="good" />
      <ul className="flex flex-col divide-y">
        {data.steps.map((step) => (
          <li key={step.id}>
            <Link href={step.href} className="flex items-start gap-3 py-2.5 hover:bg-muted/50">
              {step.done ? (
                <CheckCircle2Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CircleIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              )}
              <span className="flex min-w-0 flex-col">
                <span className={cn("font-medium", step.done && "text-muted-foreground line-through")}>
                  {step.title}
                  {step.done && <span className="sr-only"> (done)</span>}
                </span>
                <span className="text-xs text-muted-foreground">{step.description}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </WidgetCard>
  );
}
