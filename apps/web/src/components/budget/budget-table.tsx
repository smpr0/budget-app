"use client";

import { FLEX_BUCKET_LABELS, FLEX_BUCKETS, flexibleWaterfall, formatCents, type FlexBucket } from "@budget/core";
import { ChevronDownIcon, ChevronRightIcon, EyeIcon, EyeOffIcon, MoreHorizontalIcon } from "lucide-react";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import { AmountInput, GRID, type Plan, type PlanGroup, type PlanRow, ProgressLine, RemainingCell, RemainingText } from "./budget-parts";
import { useBudgetActions } from "./use-budget-actions";

type Actions = ReturnType<typeof useBudgetActions>;

/** The Income and Expenses tables of the Budget page, as a category budget or a flex budget. Scrolls sideways on a phone. */
export function BudgetTable({ plan, month }: { plan: Plan; month: string }) {
  const actions = useBudgetActions(month);
  const flexMode = plan.system === "flex";
  const [closedSections, setClosedSections] = useState<ReadonlySet<string>>(new Set());
  const toggleSection = (id: string, closed: ReadonlySet<string>, set: (next: Set<string>) => void) => {
    const next = new Set(closed);
    if (!next.delete(id)) next.add(id);
    set(next);
  };

  const incomeGroups = plan.groups.filter((group) => group.kind === "income");
  const expenseGroups = plan.groups.filter((group) => group.kind === "expense");
  const section = (id: string) => ({ open: !closedSections.has(id), onToggle: () => toggleSection(id, closedSections, setClosedSections) });

  return (
    // w-0 min-w-full: the table scrolls inside the card and never widens the page.
    <Card className="w-0 min-w-full gap-0 overflow-hidden p-0">
      <div className="overflow-x-auto">
        <div className="min-w-[34rem] pb-24">
          <SectionBar title="Income" {...section("income")} />
          {!closedSections.has("income") && (
            <div className="flex flex-col gap-2 px-2 pb-2">
              {incomeGroups.map((group) => (
                <GroupBlock key={group.id} group={group} plan={plan} actions={actions} />
              ))}
            </div>
          )}
          <TotalRow label="Total Income" totals={plan.income} income />

          <SectionBar title="Expenses" {...section("expenses")} />
          {!closedSections.has("expenses") && (
            <div className="flex flex-col gap-2 px-2 pb-2">
              {flexMode ? (
                <FlexExpenses plan={plan} actions={actions} />
              ) : (
                expenseGroups.map((group) => <GroupBlock key={group.id} group={group} plan={plan} actions={actions} />)
              )}
              {plan.uncategorizedSpentCents !== 0 && (
                <div className={cn(GRID, "min-h-11 rounded-lg border bg-card py-1.5 text-sm")}>
                  <span className="pl-6 italic text-muted-foreground">Uncategorized</span>
                  <span />
                  <span className="text-right tabular-nums">{formatCents(plan.uncategorizedSpentCents)}</span>
                  <span />
                </div>
              )}
            </div>
          )}
          <TotalRow label="Total Expenses" totals={plan.expenses} />
        </div>
      </div>
    </Card>
  );
}

function SectionBar({ title, open, onToggle }: { title: string; open: boolean; onToggle: () => void }) {
  return (
    <div className={cn(GRID, "h-9 bg-muted/50 text-xs font-medium text-muted-foreground")}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex items-center gap-1.5 text-left outline-none focus-visible:underline">
        {open ? <ChevronDownIcon className="size-3.5" aria-hidden /> : <ChevronRightIcon className="size-3.5" aria-hidden />}
        {title}
      </button>
      <span className="text-right">Planned</span>
      <span className="text-right">Actual</span>
      <span className="text-right">Remaining</span>
    </div>
  );
}

function TotalRow({ label, totals, income }: { label: string; totals: Plan["income"]; income?: boolean }) {
  return (
    <div className={cn(GRID, "min-h-12 border-y bg-muted/30 py-2 text-sm font-semibold tabular-nums")}>
      <span>{label}</span>
      <span className="text-right">{formatCents(totals.plannedCents)}</span>
      <span className="text-right">{formatCents(totals.actualCents)}</span>
      <span className="text-right">{income ? <span className="font-normal text-muted-foreground">{formatCents(totals.remainingCents)}</span> : <RemainingText cents={totals.remainingCents} />}</span>
    </div>
  );
}

function GroupHeader({
  name,
  open,
  onToggle,
  planned,
  actual,
  remaining,
  income,
  children,
}: {
  name: string;
  open: boolean;
  onToggle: () => void;
  planned?: React.ReactNode;
  actual: number;
  remaining?: number | null;
  income?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn(GRID, "relative min-h-12 py-2 text-sm font-semibold")}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 items-center gap-1.5 text-left outline-none focus-visible:underline">
        {open ? <ChevronDownIcon className="size-4 shrink-0" aria-hidden /> : <ChevronRightIcon className="size-4 shrink-0" aria-hidden />}
        <span className="truncate">{name}</span>
      </button>
      <span className="text-right tabular-nums">{planned}</span>
      <span className="text-right tabular-nums">{formatCents(actual)}</span>
      <span className="text-right">
        {remaining === null || remaining === undefined ? null : income ? (
          <span className="font-normal tabular-nums text-muted-foreground">{formatCents(remaining)}</span>
        ) : (
          <RemainingText cents={remaining} />
        )}
      </span>
      {children}
    </div>
  );
}

/** A category group of the category budget: its totals, and its categories when open. */
function GroupBlock({ group, plan, actions }: { group: PlanGroup; plan: Plan; actions: Actions }) {
  const [open, setOpen] = useState(true);
  const income = group.kind === "income";
  return (
    <div className="rounded-lg border bg-card">
      <GroupHeader
        name={group.name}
        open={open}
        onToggle={() => setOpen(!open)}
        planned={formatCents(group.totals.plannedCents)}
        actual={group.totals.actualCents}
        remaining={group.totals.remainingCents}
        income={income}
      />
      {open && <CategoryList rows={group.categories} plan={plan} actions={actions} />}
    </div>
  );
}

/** Categories that have a budget or spending are listed; the rest sit behind "Show N unbudgeted". */
function CategoryList({ rows, plan, actions, moveMenu }: { rows: PlanRow[]; plan: Plan; actions: Actions; moveMenu?: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const visible = rows.filter((row) => row.budgeted || row.actualCents !== 0);
  const hidden = rows.filter((row) => !visible.includes(row));
  return (
    <div>
      {visible.map((row) => (
        <CategoryLine key={row.categoryId} row={row} plan={plan} actions={actions} moveMenu={moveMenu} />
      ))}
      {showAll && hidden.map((row) => <CategoryLine key={row.categoryId} row={row} plan={plan} actions={actions} moveMenu={moveMenu} />)}
      {hidden.length > 0 && (
        <div className="border-t px-3 py-2">
          <button
            type="button"
            onClick={() => setShowAll(!showAll)}
            className="flex items-center gap-1.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:underline"
          >
            {showAll ? <EyeOffIcon className="size-3.5" aria-hidden /> : <EyeIcon className="size-3.5" aria-hidden />}
            {showAll ? "Hide unbudgeted" : `Show ${hidden.length} unbudgeted`}
          </button>
        </div>
      )}
    </div>
  );
}

function CategoryLine({ row, plan, actions, moveMenu }: { row: PlanRow; plan: Plan; actions: Actions; moveMenu?: boolean }) {
  const income = row.kind === "income";
  const showProgress = row.budgeted && !income && !row.inFlexible;
  return (
    <div className={cn(GRID, "relative min-h-11 border-t py-1.5 text-sm")}>
      <span className="flex min-w-0 items-center gap-1 pl-6">
        <span className="truncate">{row.name}</span>
        {moveMenu && <BucketMenu row={row} actions={actions} />}
      </span>
      <AmountInput
        label={`${row.name} planned amount`}
        cents={row.plannedCents}
        defaultScope={plan.defaultScope}
        onCommit={(cents, scope) => actions.setCategory(row.categoryId, cents, row.rollover, scope)}
      />
      <span className="text-right tabular-nums">{formatCents(row.actualCents)}</span>
      <span className="text-right">
        {income ? (
          row.budgeted ? <span className="tabular-nums text-muted-foreground">{formatCents(row.remainingCents)}</span> : null
        ) : row.budgeted ? (
          <RemainingCell
            name={row.name}
            remainingCents={row.remainingCents}
            progress={row.progress}
            rollover={row.rollover}
            onRolloverChange={(rollover) => actions.setCategory(row.categoryId, row.plannedCents, rollover, "future")}
          />
        ) : null}
      </span>
      {showProgress && <ProgressLine label={row.name} actualCents={row.actualCents} availableCents={row.availableCents} />}
    </div>
  );
}

function BucketMenu({ row, actions }: { row: PlanRow; actions: Actions }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Move ${row.name} to another bucket`}
        className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <MoreHorizontalIcon className="size-3.5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel>Move to bucket</DropdownMenuLabel>
        {FLEX_BUCKETS.filter((bucket) => bucket !== row.bucket).map((bucket) => (
          <DropdownMenuItem key={bucket} onClick={() => actions.moveToBucket(row.categoryId, bucket)}>
            {FLEX_BUCKET_LABELS[bucket]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Fixed, Flexible and Non-Monthly: fixed and non-monthly categories are budgeted one by one, flexible ones by one number. */
function FlexExpenses({ plan, actions }: { plan: Plan; actions: Actions }) {
  const expenseGroups = plan.groups.filter((group) => group.kind === "expense");
  const inBucket = (bucket: FlexBucket) => expenseGroups.flatMap((group) => group.categories).filter((row) => row.bucket === bucket);
  return (
    <>
      <BucketBlock bucket="fixed" plan={plan} rows={inBucket("fixed")} actions={actions} />
      <FlexibleBlock plan={plan} actions={actions} />
      <BucketBlock bucket="non_monthly" plan={plan} rows={inBucket("non_monthly")} actions={actions} />
    </>
  );
}

function BucketBlock({ bucket, plan, rows, actions }: { bucket: Exclude<FlexBucket, "flexible">; plan: Plan; rows: PlanRow[]; actions: Actions }) {
  const [open, setOpen] = useState(true);
  const totals = plan.buckets[bucket];
  return (
    <div className="rounded-lg border bg-card">
      <GroupHeader
        name={FLEX_BUCKET_LABELS[bucket]}
        open={open}
        onToggle={() => setOpen(!open)}
        planned={formatCents(totals.plannedCents)}
        actual={totals.actualCents}
        remaining={totals.remainingCents}
      />
      {open && (rows.length === 0 ? <p className="border-t px-3 py-3 pl-9 text-xs text-muted-foreground">No categories here. Move one in with its ⋯ menu.</p> : <CategoryList rows={rows} plan={plan} actions={actions} moveMenu />)}
    </div>
  );
}

function FlexibleBlock({ plan, actions }: { plan: Plan; actions: Actions }) {
  const [open, setOpen] = useState(true);
  const { flex } = plan;
  const groups = plan.groups
    .filter((group) => group.kind === "expense")
    .map((group) => ({ group, rows: group.categories.filter((row) => row.bucket === "flexible") }))
    .filter(({ rows }) => rows.length > 0);
  const left = flexibleWaterfall(flex.availableCents, groups.map(({ group }) => group.totals.flexibleActualCents));

  return (
    <div className="rounded-lg border bg-card">
      <GroupHeader
        name="Flexible"
        open={open}
        onToggle={() => setOpen(!open)}
        planned={
          <AmountInput
            label="Flexible budget planned amount"
            cents={flex.plannedCents}
            defaultScope={plan.defaultScope}
            emphasis
            onCommit={(cents, scope) => actions.setFlexible(cents, flex.rollover, scope)}
          />
        }
        actual={flex.actualCents}
        remaining={null}
      >
        <div className="col-start-4 row-start-1 flex justify-end">
          {flex.budgeted ? (
            <RemainingCell
              name="Flexible budget"
              remainingCents={flex.remainingCents}
              progress={flex.progress}
              rollover={flex.rollover}
              onRolloverChange={(rollover) => actions.setFlexible(flex.plannedCents, rollover, "future")}
            />
          ) : null}
        </div>
        {flex.budgeted && <ProgressLine label="Flexible budget" actualCents={flex.actualCents} availableCents={flex.availableCents} />}
      </GroupHeader>
      {open && (
        <>
          <div className={cn(GRID, "min-h-11 border-t py-1.5 text-sm italic text-muted-foreground")}>
            <span className="pl-6">Unallocated Flexible Budget</span>
            <span />
            <span />
            <span className="text-right not-italic">{flex.budgeted ? <RemainingText cents={flex.remainingCents} /> : "Not set"}</span>
          </div>
          {groups.map(({ group, rows }, index) => (
            <FlexibleGroup key={group.id} name={group.name} actual={group.totals.flexibleActualCents} left={flex.budgeted ? left[index]! : null} rows={rows} actions={actions} />
          ))}
        </>
      )}
    </div>
  );
}

function FlexibleGroup({ name, actual, left, rows, actions }: { name: string; actual: number; left: number | null; rows: PlanRow[]; actions: Actions }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t">
      <div className={cn(GRID, "min-h-11 py-1.5 text-sm font-medium")}>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 items-center gap-1.5 pl-3 text-left outline-none focus-visible:underline">
          {open ? <ChevronDownIcon className="size-3.5 shrink-0" aria-hidden /> : <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden />}
          <span className="truncate">{name}</span>
        </button>
        <span />
        <span className="text-right tabular-nums">{formatCents(actual)}</span>
        <span className="text-right">{left === null ? null : <RemainingText cents={left} className="font-normal" />}</span>
      </div>
      {open &&
        rows.map((row) => (
          <div key={row.categoryId} className={cn(GRID, "min-h-10 border-t border-dashed py-1 text-sm")}>
            <span className="flex min-w-0 items-center gap-1 pl-9">
              <span className="truncate">{row.name}</span>
              <BucketMenu row={row} actions={actions} />
            </span>
            <span />
            <span className="text-right tabular-nums">{formatCents(row.actualCents)}</span>
            <span />
          </div>
        ))}
    </div>
  );
}
