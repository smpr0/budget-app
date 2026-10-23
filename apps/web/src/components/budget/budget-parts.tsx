"use client";

import { formatCents, formatCentsForInput, parseAmountToCents, rolloverBreakdown, usedPercent, type BudgetScope } from "@budget/core";
import type { RouterOutputs } from "@budget/api";
import { AlertTriangleIcon, RepeatIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export type Plan = RouterOutputs["budget"]["plan"];
export type PlanGroup = Plan["groups"][number];
export type PlanRow = PlanGroup["categories"][number];

/** The planned / actual / remaining columns shared by every row of the budget table. */
export const GRID = "grid grid-cols-[minmax(9rem,1fr)_7.5rem_6rem_8rem] items-center gap-x-2 px-3 sm:grid-cols-[minmax(12rem,1fr)_8rem_6.5rem_8.5rem]";

const SCOPE_LABELS: Record<BudgetScope, string> = { this_month: "This month only", future: "This and all future months" };

/**
 * A planned amount that is typed in place and saved on Enter or when the field loses focus. While it has focus a small
 * panel lets the person choose, for this edit only, whether it applies to this month only or to all future months.
 */
export function AmountInput({
  label,
  cents,
  placeholder,
  defaultScope,
  onCommit,
  emphasis,
}: {
  label: string;
  cents: number;
  placeholder?: string;
  defaultScope: BudgetScope;
  onCommit: (cents: number, scope: BudgetScope) => void;
  emphasis?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const [scope, setScope] = useState<BudgetScope>(defaultScope);
  const cancelled = useRef(false);

  function commit() {
    const typed = text;
    setText(null);
    if (typed === null || cancelled.current) {
      cancelled.current = false;
      return;
    }
    const parsed = typed.trim() === "" ? 0 : parseAmountToCents(typed);
    if (parsed === null || parsed < 0) {
      toast.error("Enter an amount like 250 or 250.00");
      return;
    }
    if (parsed !== cents) onCommit(parsed, scope);
  }

  return (
    <div className="relative">
      <input
        aria-label={label}
        inputMode="decimal"
        className={cn(
          "h-8 w-full rounded-md border bg-background px-2 text-right text-sm tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          emphasis && "font-semibold",
        )}
        value={text ?? (cents === 0 ? "" : formatCents(cents))}
        placeholder={placeholder ?? "$0.00"}
        onFocus={(event) => {
          cancelled.current = false;
          setScope(defaultScope);
          setText(cents === 0 ? "" : formatCentsForInput(cents));
          const input = event.currentTarget;
          requestAnimationFrame(() => input.select());
        }}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            cancelled.current = true;
            event.currentTarget.blur();
          }
        }}
      />
      {text !== null && (
        <div
          role="radiogroup"
          aria-label="Apply this change to"
          className="absolute right-0 top-full z-30 mt-1 flex w-56 flex-col gap-1 rounded-md border bg-popover p-1.5 text-xs shadow-md"
        >
          {(["future", "this_month"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={scope === option}
              // Keep focus in the field so choosing doesn't save it.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setScope(option)}
              className={cn("rounded px-2 py-1.5 text-left", scope === option ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-muted")}
            >
              {SCOPE_LABELS[option]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** What is left, with a word and icon (not only red) when over. */
export function RemainingText({ cents, className }: { cents: number; className?: string }) {
  if (cents < 0) {
    return (
      <span className={cn("inline-flex items-center justify-end gap-1 font-medium tabular-nums text-destructive", className)}>
        <AlertTriangleIcon className="size-3.5 shrink-0" aria-hidden />
        {formatCents(cents)}
        <span className="sr-only">over budget</span>
      </span>
    );
  }
  return <span className={cn("tabular-nums text-green-700 dark:text-green-400", className)}>{formatCents(cents)}</span>;
}

/** A thin progress line under a row; red when over budget. */
export function ProgressLine({ actualCents, availableCents, label }: { actualCents: number; availableCents: number; label: string }) {
  const percent = usedPercent(actualCents, availableCents);
  const over = actualCents > availableCents;
  return (
    <div
      role="progressbar"
      aria-label={`${label} spending`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className="absolute inset-x-0 bottom-0 h-0.5 bg-muted"
    >
      <div className={cn("h-full", over ? "bg-destructive" : percent >= 85 ? "bg-amber-500" : "bg-green-600 dark:bg-green-500")} style={{ width: `${percent}%` }} />
    </div>
  );
}

/**
 * The remaining amount of a budgeted row. The rollover button opens the month's breakdown (rolled over from last month,
 * planned, actual, what moves on) and a switch to turn rollover on or off.
 */
export function RemainingCell({
  remainingCents,
  progress,
  rollover,
  onRolloverChange,
  name,
  allowRollover = true,
}: {
  remainingCents: number;
  progress: PlanRow["progress"];
  rollover: boolean;
  onRolloverChange: (rollover: boolean) => void;
  name: string;
  allowRollover?: boolean;
}) {
  const breakdown = progress ? rolloverBreakdown(progress) : null;
  return (
    <div className="flex items-center justify-end gap-1">
      {allowRollover && progress && breakdown && (
        <Popover>
          <PopoverTrigger
            aria-label={`Rollover for ${name}: ${rollover ? "on" : "off"}`}
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              rollover ? "bg-muted text-foreground" : "text-muted-foreground/50 hover:text-foreground",
            )}
          >
            <RepeatIcon className="size-3.5" aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 gap-2 text-sm">
            <p className="font-medium">{name}</p>
            <dl className="flex flex-col gap-1 text-xs">
              {[
                ["Rolled over from last month", breakdown.rolledOverCents],
                ["Planned", breakdown.plannedCents],
                ["Available", breakdown.availableCents],
                ["Actual", -breakdown.actualCents],
              ].map(([term, cents]) => (
                <div key={term as string} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{term}</dt>
                  <dd className="tabular-nums">{formatCents(cents as number)}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 border-t pt-1 font-medium">
                <dt>{rollover ? "Remaining to roll over" : "Remaining"}</dt>
                <dd className="tabular-nums">{formatCents(breakdown.remainingCents)}</dd>
              </div>
            </dl>
            <label className="flex items-center justify-between gap-3 border-t pt-2 text-xs">
              <span>Roll over unspent and overspent money to next month</span>
              <Switch checked={rollover} onCheckedChange={onRolloverChange} aria-label={`Roll over ${name}`} />
            </label>
          </PopoverContent>
        </Popover>
      )}
      <RemainingText cents={remainingCents} />
    </div>
  );
}
