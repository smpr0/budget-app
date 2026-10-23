"use client";

import { buildCalendar, formatCents, formatDateLong, occurrenceStatusLabel, type CalendarChip, type OccurrenceStatus } from "@budget/core";
import { AlertTriangleIcon, CheckIcon, SkipForwardIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { MerchantAvatar, type MonthData, type MonthRowData } from "./parts";
import { RowMenu } from "./row-menu";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Each state has an icon and a word (the word is in the tooltip and the screen-reader text) as well as a colour.
const CHIP_STYLE: Record<OccurrenceStatus, string> = {
  upcoming: "bg-sky-500/15 text-sky-800 dark:text-sky-200",
  due: "bg-sky-500/15 text-sky-800 dark:text-sky-200",
  paid: "bg-amber-500/20 text-amber-900 dark:text-amber-200",
  overdue: "bg-red-500/15 text-red-800 dark:text-red-200",
  skipped: "bg-muted text-muted-foreground line-through",
};

function StatusIcon({ status }: { status: OccurrenceStatus }) {
  if (status === "paid") return <CheckIcon className="size-3 shrink-0" aria-hidden />;
  if (status === "overdue") return <AlertTriangleIcon className="size-3 shrink-0" aria-hidden />;
  if (status === "skipped") return <SkipForwardIcon className="size-3 shrink-0" aria-hidden />;
  return null;
}

type Actions = { onEdit: (itemId: string) => void; onDelete: (itemId: string, merchant: string) => void };

/**
 * The month as a grid, Sunday first. From the `sm` width each day lists its items as chips (name and amount; state
 * shown by colour, an icon and the tooltip). On a phone the cells only show a count (with "!" when something is
 * overdue) and tapping a day lists its items underneath.
 */
export function MonthCalendar({ data, month, ...actions }: { data: MonthData; month: string } & Actions) {
  const rowByKey = useMemo(() => new Map(data.rows.map((row) => [row.key, row])), [data.rows]);
  const weeks = useMemo(
    () =>
      buildCalendar(
        month,
        data.today,
        data.rows.map((row) => ({
          date: row.date,
          key: row.key,
          label: row.merchant,
          amountCents: Math.abs(row.status === "paid" ? (row.paidAmountCents ?? row.expectedAmountCents) : row.expectedAmountCents),
          status: row.status,
        })),
      ),
    [data.rows, data.today, month],
  );
  const [picked, setPicked] = useState<string | null>(null);
  // Today when it is in this month, else the 1st, until the person taps a day.
  const selected = picked && picked.slice(0, 7) === month ? picked : data.today.slice(0, 7) === month ? data.today : `${month}-01`;
  const selectedDay = weeks.flat().find((day) => day.date === selected);

  return (
    <div className="flex flex-col gap-3">
      <Card className="gap-0 overflow-hidden p-0">
        <div role="grid" aria-label="Recurring items by day" className="grid grid-cols-7 text-xs">
          {WEEKDAYS.map((name) => (
            <div key={name} role="columnheader" className="border-b px-1 py-2 text-center text-muted-foreground">
              <span className="sm:hidden">{name.slice(0, 1)}</span>
              <span className="hidden sm:inline">{name}</span>
            </div>
          ))}
          {weeks.flat().map((day) => {
            const overdue = day.chips.some((chip) => chip.status === "overdue");
            return (
              <div
                key={day.date}
                role="gridcell"
                aria-label={day.inMonth ? `${formatDateLong(day.date)}, ${day.chips.length} item${day.chips.length === 1 ? "" : "s"}` : undefined}
                className={cn("flex min-h-16 flex-col gap-1 border-r border-b p-1 sm:min-h-24 sm:p-1.5", !day.inMonth && "bg-muted/30", day.date === selected && "bg-muted/60 sm:bg-transparent")}
              >
                {day.inMonth && (
                  <>
                    <button
                      type="button"
                      onClick={() => setPicked(day.date)}
                      className={cn(
                        "flex size-6 items-center justify-center self-start rounded-full text-xs font-medium sm:pointer-events-none",
                        day.isToday && "bg-primary text-primary-foreground",
                      )}
                      aria-label={`${formatDateLong(day.date)}${day.isToday ? " (today)" : ""}`}
                      aria-current={day.isToday ? "date" : undefined}
                    >
                      {day.day}
                    </button>
                    {day.chips.length > 0 && (
                      <span className={cn("self-start rounded-full bg-muted px-1.5 text-[10px] font-medium sm:hidden", overdue && "bg-red-500/15 text-red-800 dark:text-red-200")}>
                        {day.chips.length}
                        {overdue ? "!" : ""}
                      </span>
                    )}
                    <div className="hidden min-w-0 flex-col gap-1 sm:flex">
                      {day.chips.map((chip) => {
                        const row = rowByKey.get(chip.key)!;
                        return <Chip key={chip.key} chip={chip} row={row} {...actions} />;
                      })}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Phone: the tapped day's items as rows. */}
      <Card className="gap-0 p-0 sm:hidden">
        <h3 className="border-b px-4 py-3 text-sm font-medium">{formatDateLong(selected)}</h3>
        {selectedDay && selectedDay.chips.length > 0 ? (
          selectedDay.chips.map((chip) => {
            const row = rowByKey.get(chip.key)!;
            return (
              <div key={chip.key} className="flex items-center gap-3 border-b px-4 py-2 last:border-b-0">
                <MerchantAvatar name={row.merchant} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{row.merchant}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <StatusIcon status={row.status} />
                    {occurrenceStatusLabel(row.status)}
                  </span>
                </div>
                <span className="text-sm font-medium tabular-nums">{formatCents(chip.amountCents)}</span>
                <RowMenu
                  itemId={row.itemId}
                  merchant={row.merchant}
                  occurrence={{ date: row.date, status: row.status, manual: row.manual }}
                  onEdit={() => actions.onEdit(row.itemId)}
                  onDelete={() => actions.onDelete(row.itemId, row.merchant)}
                />
              </div>
            );
          })
        ) : (
          <p className="px-4 py-4 text-sm text-muted-foreground">Nothing recurring on this day.</p>
        )}
      </Card>
    </div>
  );
}

function Chip({ chip, row, onEdit, onDelete }: { chip: CalendarChip; row: MonthRowData } & Actions) {
  const word = occurrenceStatusLabel(chip.status);
  return (
    <RowMenu
      itemId={row.itemId}
      merchant={row.merchant}
      occurrence={{ date: row.date, status: row.status, manual: row.manual }}
      onEdit={() => onEdit(row.itemId)}
      onDelete={() => onDelete(row.itemId, row.merchant)}
      trigger={
        <button
          type="button"
          title={`${chip.label}: ${word}`}
          className={cn("flex w-full min-w-0 items-center gap-1 rounded px-1.5 py-0.5 text-left text-[11px] leading-tight font-medium", CHIP_STYLE[chip.status])}
        >
          <StatusIcon status={chip.status} />
          <span className="sr-only">{word}: </span>
          <span className="min-w-0 flex-1 truncate">{chip.label}</span>
          <span className="shrink-0 tabular-nums">{formatCents(chip.amountCents)}</span>
        </button>
      }
    />
  );
}
