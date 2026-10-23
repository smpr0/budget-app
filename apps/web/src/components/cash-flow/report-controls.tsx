"use client";

import { DEFAULT_RANGE, isValidCustomRange, rangeLabel, RELATIVE_RANGES, type RangeSpec, resolveRange } from "@budget/core";
import { CalendarIcon, CheckIcon, ChevronDownIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** The date button: shows the range ("Last month") and opens presets plus Start and End inputs. */
export function DateRangeButton({ value, today, onChange }: { value: RangeSpec; today: string; onChange: (value: RangeSpec) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RangeSpec>(value);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const resolved = resolveRange(draft, today);
  const customValid = isValidCustomRange(from, to);
  const typed = from !== "" || to !== "";

  function onOpenChange(next: boolean) {
    if (next) {
      const range = resolveRange(value, today);
      setDraft(value);
      setFrom(value.kind === "custom" ? range.from : "");
      setTo(value.kind === "custom" ? range.to : "");
    }
    setOpen(next);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <CalendarIcon />
        {rangeLabel(value)}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Date range</DialogTitle>
          <DialogDescription>A preset stays relative: &quot;Last month&quot; is always the month before today.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Date range presets" className="grid grid-cols-2 gap-2">
          {RELATIVE_RANGES.map((preset) => {
            const selected = !typed && draft.kind === "preset" && draft.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  setDraft({ kind: "preset", preset: preset.id });
                  setFrom("");
                  setTo("");
                }}
                className={cn("flex items-center justify-between rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted", selected && "border-foreground bg-muted font-medium")}
              >
                {preset.label}
                {selected && <CheckIcon className="size-4" aria-hidden />}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="range-start">Start</Label>
            <Input id="range-start" type="date" value={typed ? from : resolved.from} onChange={(event) => { setFrom(event.target.value); if (!typed) setTo(resolved.to); }} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="range-end">End</Label>
            <Input id="range-end" type="date" value={typed ? to : resolved.to} onChange={(event) => { setTo(event.target.value); if (!typed) setFrom(resolved.from); }} />
          </div>
        </div>
        {typed && !customValid && <p role="alert" className="text-sm text-destructive">Pick a start on or before the end (within five years).</p>}
        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="ghost"
            onClick={() => {
              onChange(DEFAULT_RANGE);
              setOpen(false);
            }}
          >
            Clear
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={typed && !customValid}
              onClick={() => {
                onChange(typed ? { kind: "custom", from, to } : draft);
                setOpen(false);
              }}
            >
              Apply
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A dropdown of chart types, each with a one-line description. */
export function ChartTypeMenu<T extends string>({
  label,
  value,
  options,
  icons,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { id: T; label: string; description: string }[];
  icons?: Partial<Record<T, ReactNode>>;
  onChange: (value: T) => void;
}) {
  const current = options.find((option) => option.id === value) ?? options[0]!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" aria-label={`${label}: ${current.label}`} />}>
        {icons?.[current.id]}
        {current.label}
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {options.map((option) => (
          <DropdownMenuItem key={option.id} onClick={() => onChange(option.id)} className="items-start gap-3">
            <span className="mt-0.5 text-muted-foreground">{icons?.[option.id]}</span>
            <span className="flex flex-1 flex-col">
              <span className="font-medium">{option.label}</span>
              <span className="text-xs text-muted-foreground">{option.description}</span>
            </span>
            {option.id === value && <CheckIcon className="mt-0.5 size-4" aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Colors for pies, treemaps and stacked bars: the categorical tokens in order, gray for "everything else". */
export const catColor = (index: number, other = false) => (other ? "var(--viz-muted)" : `var(--viz-cat-${(index % 8) + 1})`);
