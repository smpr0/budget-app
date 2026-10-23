"use client";

import {
  DATE_RANGE_PRESETS,
  dateRangeForPreset,
  describeDateRange,
  hasDateRange,
  toLocalDateString,
  type DateRange,
} from "@budget/core";
import { CalendarIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";

/**
 * The Date button and its panel: presets on the left fill the Start and End dates on the right, and nothing changes in
 * the list until Apply.
 */
export function DateRangePopover({ value, onApply }: { value: DateRange; onApply: (range: DateRange) => void }) {
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>(value);
  const active = hasDateRange({ dateFrom: value.from, dateTo: value.to });
  const label = active && today ? describeDateRange(value, today) : "Date";
  const inverted = draft.from !== "" && draft.to !== "" && draft.from > draft.to;

  const finish = (range?: DateRange) => {
    if (range) onApply(range);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Start every visit from what is currently applied.
        if (next) setDraft(value);
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={<Button variant="outline" aria-label="Date range" className={cn(active && "border-primary/60")} />}
      >
        <CalendarIcon data-icon="inline-start" />
        <span className="hidden max-w-40 truncate sm:inline">{label}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(34rem,calc(100vw-1.5rem))] p-0">
        <div className="flex flex-col sm:flex-row">
          <div className="flex flex-wrap gap-1 border-b p-2 sm:w-44 sm:flex-col sm:flex-nowrap sm:border-r sm:border-b-0">
            <p className="hidden px-2 py-1.5 text-sm font-medium sm:block">Date range</p>
            {DATE_RANGE_PRESETS.map((preset) => (
              <Button
                key={preset.id}
                variant="ghost"
                size="sm"
                className="justify-start"
                onClick={() => setDraft(dateRangeForPreset(preset.id, toLocalDateString(new Date())))}
              >
                {preset.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-1 flex-col gap-3 p-3">
            <DateField label="Start date" value={draft.from} onChange={(from) => setDraft({ ...draft, from })} />
            <DateField label="End date" value={draft.to} onChange={(to) => setDraft({ ...draft, to })} />
            {inverted && <p className="text-xs text-destructive">Start date is after the end date.</p>}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 border-t p-2">
          <Button variant="outline" onClick={() => finish({ from: "", to: "" })}>
            Clear
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => finish()}>
              Cancel
            </Button>
            <Button disabled={inverted} onClick={() => finish(draft)}>
              Apply
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">{label}</label>
        <button type="button" className="text-xs text-primary hover:underline" onClick={() => onChange("")}>
          Clear
        </button>
      </div>
      <Input type="date" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}
