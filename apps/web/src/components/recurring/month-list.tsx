"use client";

import { frequencyPhrase, occurrenceStatusLabel, relativeDaysLabel, type BlockSummary } from "@budget/core";
import { AlertTriangleIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, SkipForwardIcon } from "lucide-react";
import { useState } from "react";

import { Money } from "@/components/money";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { MerchantAvatar, MONTH_COLUMNS, shortDate, type MonthData, type MonthRowData } from "./parts";
import { RowMenu } from "./row-menu";

type Actions = { onEdit: (itemId: string) => void; onDelete: (itemId: string, merchant: string) => void };

/** The month's strip: Income, Expenses and Credit cards, each with its total, a progress bar, what is paid and what remains. */
export function SummaryStrip({ summary, onAddIncome }: { summary: MonthData["summary"]; onAddIncome: () => void }) {
  return (
    <Card className="grid grid-cols-1 gap-0 divide-y p-0 md:grid-cols-3 md:divide-x md:divide-y-0">
      <Block title="Income" block={summary.income} hint="Money you expect to receive this month.">
        {summary.income.total === 0 && (
          <button type="button" className="w-fit text-sm text-primary hover:underline" onClick={onAddIncome}>
            Add recurring income
          </button>
        )}
      </Block>
      <Block title="Expenses" block={summary.expenses} hint="Bills and subscriptions this month." />
      <Block title="Credit cards" block={summary.creditCards} hint="Payments to your credit cards this month." />
    </Card>
  );
}

function Block({ title, block, hint, children }: { title: string; block: BlockSummary; hint: string; children?: React.ReactNode }) {
  const empty = block.total === 0;
  const percent = empty ? 0 : Math.min(100, Math.round((block.paid / block.total) * 100));
  return (
    <section className="flex flex-col gap-2 p-4" aria-label={title}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium" title={hint}>
          {title}
        </h2>
        {!empty && (
          <span className="text-xs text-muted-foreground tabular-nums">
            <Money cents={block.total} /> total
          </span>
        )}
      </div>
      {children}
      {!(empty && children) && (
        <>
          <div
            role="progressbar"
            aria-label={`${title} paid`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
          </div>
          <div className="flex justify-between gap-2 text-xs font-medium tabular-nums">
            <span>
              <Money cents={block.paid} /> paid
            </span>
            <span>
              <Money cents={block.remaining} /> remaining
            </span>
          </div>
        </>
      )}
    </section>
  );
}

const sectionRank = (row: MonthRowData) => (row.status === "paid" ? "complete" : row.status === "skipped" ? "skipped" : "upcoming");

/** Upcoming (not yet paid, overdue ones first), Complete (paid) and Skipped sections, each with its own total bar. */
export function MonthList({ data, ...actions }: { data: MonthData } & Actions) {
  const rows = data.rows;
  const upcoming = rows.filter((r) => sectionRank(r) === "upcoming").sort((a, b) => (a.status === "overdue" ? 0 : 1) - (b.status === "overdue" ? 0 : 1) || a.date.localeCompare(b.date));
  const complete = rows.filter((r) => sectionRank(r) === "complete");
  const skipped = rows.filter((r) => sectionRank(r) === "skipped");
  const { upcoming: upTotals, complete: doneTotals } = data.summary;

  if (rows.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-muted-foreground">Nothing recurring falls in this month. Use Manage recurring to add a bill, subscription or paycheck.</Card>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <Section title="Upcoming" rows={upcoming} today={data.today} {...actions} empty="Nothing left to pay this month." />
      <TotalBar label="Upcoming" totals={upTotals} />
      <Section title="Complete" rows={complete} today={data.today} {...actions} empty="Nothing paid yet this month." />
      <TotalBar label="Complete" totals={doneTotals} />
      {skipped.length > 0 && <Section title="Skipped" rows={skipped} today={data.today} {...actions} empty="" />}
    </div>
  );
}

function Section({ title, rows, today, empty, ...actions }: { title: string; rows: MonthRowData[]; today: string; empty: string } & Actions) {
  const [open, setOpen] = useState(true);
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <Card className="gap-0 p-0">
      <div className="overflow-x-auto">
        <div className={cn(MONTH_COLUMNS, "min-h-12 py-3 text-xs text-muted-foreground")}>
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 text-left text-base font-semibold text-foreground">
            <Chevron className="size-4" aria-hidden />
            {title}
            <span className="text-xs font-normal text-muted-foreground">({rows.length})</span>
          </button>
          <span>{title === "Complete" ? "Paid" : "Date"}</span>
          <span>Payment Account</span>
          <span>Category</span>
          <span className="text-right">Amount</span>
          <span />
        </div>
        {open &&
          (rows.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">{empty}</p>
          ) : (
            rows.map((row) => <Row key={row.key} row={row} today={today} {...actions} />)
          ))}
      </div>
    </Card>
  );
}

function Row({ row, today, onEdit, onDelete }: { row: MonthRowData; today: string } & Actions) {
  const overdue = row.status === "overdue";
  const paid = row.status === "paid";
  const skipped = row.status === "skipped";
  const shownDate = paid && row.paidDate ? row.paidDate : row.date;
  const cents = paid ? (row.paidAmountCents ?? row.expectedAmountCents) : row.expectedAmountCents;
  return (
    <div className={cn(MONTH_COLUMNS, "min-h-14 border-t py-2 text-sm", skipped && "text-muted-foreground")}>
      <div className="flex min-w-0 items-center gap-3">
        <MerchantAvatar name={row.merchant} />
        <div className="flex min-w-0 flex-col">
          <span className={cn("truncate font-medium", skipped && "line-through")}>{row.merchant}</span>
          <span className="text-xs text-muted-foreground">{frequencyPhrase(row.frequency)}</span>
        </div>
      </div>
      <div className="flex flex-col">
        <span className={cn("flex flex-wrap items-center gap-1", overdue && "font-medium text-orange-600 dark:text-orange-400")}>
          {overdue && <AlertTriangleIcon className="size-3.5" aria-hidden />}
          {shortDate(shownDate, today)}
          <span className={cn("text-xs", overdue ? "" : "text-muted-foreground")}>({relativeDaysLabel(shownDate, today)})</span>
        </span>
        {(overdue || skipped) && <span className="text-xs font-medium">{occurrenceStatusLabel(row.status)}</span>}
        {paid && row.manual && <span className="text-xs text-muted-foreground">Marked as paid</span>}
      </div>
      <span className="truncate text-muted-foreground">{row.accountName ?? "-"}</span>
      <span className="truncate text-muted-foreground">{row.categoryName ?? "-"}</span>
      <span className="flex items-center justify-end gap-1 font-medium tabular-nums">
        {paid && (
          <>
            <CheckIcon className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <span className="sr-only">Paid</span>
          </>
        )}
        {skipped && <SkipForwardIcon className="size-3.5" aria-hidden />}
        <Money cents={Math.abs(cents)} className={cn(skipped && "line-through")} />
      </span>
      <RowMenu
        itemId={row.itemId}
        merchant={row.merchant}
        occurrence={{ date: row.date, status: row.status, manual: row.manual }}
        onEdit={() => onEdit(row.itemId)}
        onDelete={() => onDelete(row.itemId, row.merchant)}
      />
    </div>
  );
}

function TotalBar({ label, totals }: { label: string; totals: { income: number; creditCards: number; expenses: number } }) {
  return (
    <Card className="overflow-x-auto bg-muted/50 p-0">
      <div className="flex min-w-[28rem] items-center justify-between gap-4 px-4 py-3">
        <div className="flex flex-col">
          <span className="text-xs text-muted-foreground">{label}</span>
          <span className="text-base font-semibold">Total</span>
        </div>
        <dl className="flex gap-6 text-right">
          {(
            [
              ["Income", totals.income],
              ["Credit cards", totals.creditCards],
              ["Expenses", totals.expenses],
            ] as const
          ).map(([name, cents]) => (
            <div key={name} className="flex flex-col">
              <dt className="text-xs text-muted-foreground">{name}</dt>
              <dd className="text-base font-semibold tabular-nums">
                <Money cents={cents} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Card>
  );
}
