"use client";

import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCents } from "@budget/core";
import { cn } from "@/lib/utils";

/** The frame every dashboard widget shares: a title (with a short summary under it), an optional control on the right, then the body. */
export function WidgetCard({
  title,
  summary,
  action,
  children,
  className,
}: {
  title: ReactNode;
  summary?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle className="text-base">{title}</CardTitle>
          {summary && <CardDescription>{summary}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

/** What a widget shows while its data loads, so the layout doesn't jump. */
export function WidgetSkeleton({ title, height = 160 }: { title: string; height?: number }) {
  return (
    <WidgetCard title={title}>
      <Skeleton style={{ height }} className="w-full" />
    </WidgetCard>
  );
}

export function WidgetError({ title }: { title: string }) {
  return (
    <WidgetCard title={title}>
      <p className="text-sm text-destructive">Couldn&apos;t load this. Try refreshing the page.</p>
    </WidgetCard>
  );
}

export function WidgetEmpty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/**
 * A signed change with an arrow, such as "+$1,200.00". `goodWhenUp` says whether a rise is good news (net worth) or
 * bad (spending). The arrow and the sign carry the direction, so color never does alone.
 */
export function Change({ cents, goodWhenUp = true, suffix, className }: { cents: number; goodWhenUp?: boolean; suffix?: ReactNode; className?: string }) {
  const Icon = cents === 0 ? MinusIcon : cents > 0 ? ArrowUpRightIcon : ArrowDownRightIcon;
  const good = cents === 0 ? null : cents > 0 === goodWhenUp;
  return (
    <span
      className={cn(
        "inline-flex flex-wrap items-center gap-x-1 text-sm tabular-nums",
        good === true && "text-emerald-700 dark:text-emerald-400",
        good === false && "text-destructive",
        good === null && "text-muted-foreground",
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      <span>
        {cents > 0 ? "+" : cents < 0 ? "−" : ""}
        {formatCents(Math.abs(cents))}
      </span>
      {suffix && <span className="text-muted-foreground">{suffix}</span>}
    </span>
  );
}

/** A small dropdown for choosing a range or filter inside a widget's header. */
export function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Select items={[...options]} value={value} onValueChange={(next) => next && onChange(next as T)}>
      <SelectTrigger size="sm" aria-label={label} className="shrink-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A thin horizontal bar for "this much of that". `percent` is 0 to 100. */
export function ProgressBar({ percent, label, className, tone = "primary" }: { percent: number; label: string; className?: string; tone?: "primary" | "spending" | "income" | "danger" | "good" }) {
  const fill = { primary: "bg-primary", spending: "bg-viz-spending", income: "bg-viz-income", danger: "bg-destructive", good: "bg-viz-networth" }[tone];
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-label={label}
      className={cn("h-2 overflow-hidden rounded-full bg-muted", className)}
    >
      <div className={cn("h-full rounded-full transition-all", fill)} style={{ width: `${percent}%` }} />
    </div>
  );
}
