"use client";

import {
  FLEX_BUCKET_LABELS,
  type BudgetSystem,
  type FlexBucket,
  formatCents,
  formatCentsForInput,
  formatMonth,
  parseAmountToCents,
  setupTotals,
} from "@budget/core";
import { skipToken, useMutation, useQuery } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentMonth } from "@/lib/use-current-month";
import { useRefreshData } from "@/lib/use-refresh-data";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import type { Plan, PlanRow } from "./budget-parts";

type Step = "income" | "system" | "fixed" | "non_monthly" | "flexible" | "expenses" | "summary";

/** The steps of the setup: income, which system, expenses (by bucket for flex), then a summary. */
const stepsFor = (system: BudgetSystem): Step[] =>
  system === "flex" ? ["income", "system", "fixed", "non_monthly", "flexible", "summary"] : ["income", "system", "expenses", "summary"];

/**
 * A full-screen guided setup. Nothing is saved until "View my budget" at the end (one request); Exit asks first if
 * anything was changed. Amounts you don't touch keep what is budgeted now; grey placeholders (and "Fill in
 * suggestions") come from the last three full months of the household's own history.
 */
export function BudgetWalkthrough() {
  const trpc = useTRPC();
  const month = useCurrentMonth();
  const plan = useQuery(trpc.budget.plan.queryOptions(month ? { month } : skipToken));
  const suggestions = useQuery(trpc.budget.suggestions.queryOptions(month ? { month } : skipToken));

  return (
    <div className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-background">
      {plan.data && suggestions.data && month ? (
        <Setup key={month} plan={plan.data} month={month} suggested={suggestions.data} />
      ) : plan.isError || suggestions.isError ? (
        <p className="p-6 text-sm text-destructive">Couldn&apos;t load your budget. Try refreshing the page.</p>
      ) : (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 p-6">
          <Skeleton className="h-8" />
          <Skeleton className="h-64" />
        </div>
      )}
    </div>
  );
}

type Suggested = { byCategory: Record<string, number>; flexibleCents: number };

function Setup({ plan, month, suggested }: { plan: Plan; month: string; suggested: Suggested }) {
  const trpc = useTRPC();
  const router = useRouter();
  const refresh = useRefreshData();
  const [system, setSystem] = useState<BudgetSystem>(plan.system);
  const [stepIndex, setStepIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [flexDraft, setFlexDraft] = useState<string | undefined>(undefined);
  const [confirmExit, setConfirmExit] = useState(false);

  const steps = stepsFor(system);
  const step = steps[Math.min(stepIndex, steps.length - 1)]!;
  const dirty = Object.keys(drafts).length > 0 || flexDraft !== undefined || system !== plan.system;

  const rows = plan.groups.flatMap((group) => group.categories);
  const incomeRows = rows.filter((row) => row.kind === "income");
  const expenseRows = rows.filter((row) => row.kind === "expense");
  const rowsOf = (bucket: FlexBucket) => expenseRows.filter((row) => row.bucket === bucket);

  const parse = (text: string | undefined, fallback: number) => {
    if (text === undefined) return fallback;
    if (text.trim() === "") return 0;
    const cents = parseAmountToCents(text);
    return cents === null || cents < 0 ? fallback : cents;
  };
  const amountOf = (row: PlanRow) => parse(drafts[row.categoryId], row.plannedCents);
  const flexibleCents = parse(flexDraft, plan.flex.plannedCents);

  // What each system budgets one by one: every expense category, or (flex) only fixed and non-monthly ones.
  const budgetedExpenseRows = system === "flex" ? expenseRows.filter((row) => row.bucket !== "flexible") : expenseRows;
  const totals = setupTotals(
    incomeRows.map(amountOf),
    budgetedExpenseRows.map(amountOf),
    system === "flex" ? flexibleCents : 0,
  );

  const save = useMutation(
    trpc.budget.saveSetup.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Budget saved");
        router.push("/budget");
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  function finish() {
    save.mutate({
      month,
      system,
      categories: [...incomeRows, ...budgetedExpenseRows]
        .filter((row) => amountOf(row) !== row.plannedCents)
        .map((row) => ({ categoryId: row.categoryId, amountCents: amountOf(row) })),
      flexibleCents: system === "flex" && flexibleCents !== plan.flex.plannedCents ? flexibleCents : undefined,
    });
  }

  const exit = () => (dirty ? setConfirmExit(true) : router.push("/budget"));
  const back = () => (stepIndex === 0 ? exit() : setStepIndex(stepIndex - 1));
  const next = () => setStepIndex(Math.min(stepIndex + 1, steps.length - 1));
  const setDraft = (row: PlanRow, text: string) => setDrafts((current) => ({ ...current, [row.categoryId]: text }));
  const fillSuggestions = (list: PlanRow[]) =>
    setDrafts((current) => ({
      ...current,
      ...Object.fromEntries(list.filter((row) => (suggested.byCategory[row.categoryId] ?? 0) > 0).map((row) => [row.categoryId, formatCentsForInput(suggested.byCategory[row.categoryId]!)])),
    }));

  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-background">
        <div className="flex h-14 items-center justify-between px-4">
          <Button variant="outline" size="sm" onClick={back}>
            Back
          </Button>
          <span className="font-semibold">Budget setup</span>
          <Button variant="outline" size="sm" onClick={exit}>
            Exit
          </Button>
        </div>
        <div role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={stepIndex + 1} className="h-0.5 bg-muted">
          <div className="h-full bg-primary transition-all" style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }} />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-8">
        {step === "income" && (
          <>
            <Heading title="Does this look right for your monthly income?">
              Before we get started, let&apos;s confirm your income looks correct. The numbers below are from your current budget, but you can adjust them now. Changes apply from {formatMonth(month)} on.
            </Heading>
            <AmountList rows={incomeRows} drafts={drafts} suggested={suggested} onChange={setDraft} />
            <TotalLine label="Total budgeted income" cents={totals.incomeCents} />
            <Button variant="outline" className="self-start" onClick={() => fillSuggestions(incomeRows)}>
              Fill in suggestions
            </Button>
          </>
        )}

        {step === "system" && (
          <>
            <Heading title="Two different ways to track your money">
              Try flex budgeting if you&apos;re looking for a simpler way to track your money. You can switch back to category budgeting whenever you want.
            </Heading>
            <div className="flex flex-col divide-y rounded-lg border">
              {(
                [
                  {
                    value: "flex",
                    title: "Flex Budget",
                    badge: "Recommended",
                    text: "Organize your expenses into Fixed, Non-Monthly and Flexible buckets to get one number to focus on. This makes sticking to a budget easier, and you don't have to itemize everything.",
                  },
                  {
                    value: "category",
                    title: "Category Budget",
                    badge: null,
                    text: "Organize your income and spending categories by type, and create a budget for each category. This is great if you like to track your spending closely and learn more about how you spend.",
                  },
                ] as const
              ).map((option) => (
                <div key={option.value} className="flex items-center justify-between gap-4 p-4">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex items-center gap-2 font-medium">
                      {option.title}
                      {option.badge && <Badge variant="secondary">{option.badge}</Badge>}
                      {plan.system === option.value && <Badge variant="outline">Current</Badge>}
                    </span>
                    <span className="text-sm text-muted-foreground">{option.text}</span>
                  </div>
                  <Button
                    variant={system === option.value && plan.system !== option.value ? "default" : "outline"}
                    className="shrink-0"
                    onClick={() => {
                      setSystem(option.value);
                      setStepIndex(stepIndex + 1);
                    }}
                  >
                    {plan.system === option.value ? "Keep" : "Continue"}
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}

        {(step === "fixed" || step === "non_monthly") && (
          <>
            <Heading title={step === "fixed" ? "Does this look right for your fixed expenses?" : "What about your non-monthly expenses?"}>
              {step === "fixed"
                ? "Fixed expenses are bills that stay about the same each month, like your mortgage, loans and insurance. Grey amounts are suggestions based on your last 3 months."
                : "Non-monthly expenses are irregular or large, like annual or quarterly charges and travel. Set aside a monthly amount for each so they don't throw off your flexible number."}
            </Heading>
            <AmountList rows={rowsOf(step)} drafts={drafts} suggested={suggested} onChange={setDraft} emptyText={`No categories are in ${FLEX_BUCKET_LABELS[step]}. Move categories into it from the Budget page.`} />
            <Button variant="outline" className="self-start" onClick={() => fillSuggestions(rowsOf(step))}>
              Fill in suggestions
            </Button>
          </>
        )}

        {step === "flexible" && (
          <>
            <Heading title="What's your flexible number?">
              Everything else, like groceries, dining out and shopping, shares one flexible number. A common starting point is the average of the last 3 months of flexible spending.
            </Heading>
            <div className="flex flex-col gap-3 rounded-lg border p-4">
              <label className="flex items-center justify-between gap-4 text-sm font-medium">
                Flexible budget per month
                <DraftInput
                  label="Flexible budget per month"
                  value={flexDraft}
                  currentCents={plan.flex.plannedCents}
                  suggestionCents={suggested.flexibleCents}
                  onChange={setFlexDraft}
                />
              </label>
              <p className="text-xs text-muted-foreground">Suggested from your history: {formatCents(suggested.flexibleCents)}</p>
              <Button variant="outline" className="self-start" disabled={suggested.flexibleCents === 0} onClick={() => setFlexDraft(formatCentsForInput(suggested.flexibleCents))}>
                Use suggestion
              </Button>
            </div>
            <div className="rounded-lg border">
              <p className="px-4 py-2 text-xs font-medium text-muted-foreground">Flexible categories and their monthly average</p>
              {rowsOf("flexible").map((row) => (
                <div key={row.categoryId} className="flex justify-between gap-3 border-t px-4 py-2 text-sm">
                  <span className="truncate">{row.name}</span>
                  <span className="tabular-nums text-muted-foreground">{formatCents(suggested.byCategory[row.categoryId] ?? 0)}</span>
                </div>
              ))}
            </div>
          </>
        )}

        {step === "expenses" && (
          <>
            <Heading title="Does this look right for your monthly expenses?">
              Review your monthly budgets and update them if you need to. Any updates you make here affect {formatMonth(month)} and future months, but won&apos;t change past months. Grey amounts are suggestions based on your last 3 months.
            </Heading>
            {plan.groups
              .filter((group) => group.kind === "expense")
              .map((group) => (
                <section key={group.id} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="font-semibold">{group.name}</h2>
                    <span className="text-sm font-semibold tabular-nums">{formatCents(group.categories.reduce((sum, row) => sum + amountOf(row), 0))}</span>
                  </div>
                  <AmountList rows={group.categories} drafts={drafts} suggested={suggested} onChange={setDraft} />
                </section>
              ))}
            <Button variant="outline" className="self-start" onClick={() => fillSuggestions(expenseRows)}>
              Fill in suggestions
            </Button>
          </>
        )}

        {step === "summary" && (
          <div className="flex flex-col items-center gap-5 py-6 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-green-600 text-white" aria-hidden>
              <CheckIcon className="size-8" />
            </span>
            <h1 className="text-xl font-semibold">You&apos;re all set!</h1>
            <p className="max-w-md text-sm text-muted-foreground">Here&apos;s a high-level summary of how your budget shakes out right now. You can adjust it every month, whenever you need to.</p>
            <dl className="flex w-full max-w-md flex-col gap-2 text-left">
              <TotalLine label="Budgeted income" cents={totals.incomeCents} tone="good" />
              <TotalLine label="Budgeted expenses" cents={totals.expensesCents} />
              <TotalLine label="Left to budget or save" cents={totals.leftCents} tone={totals.leftCents < 0 ? "bad" : undefined} />
            </dl>
            {totals.leftCents < 0 && <p className="text-sm text-destructive">You&apos;ve planned to spend more than you earn.</p>}
          </div>
        )}
      </main>

      <footer className="sticky bottom-0 border-t bg-background p-4">
        <div className="mx-auto flex max-w-2xl justify-center">
          {step === "system" ? null : step === "summary" ? (
            <Button className="w-full max-w-sm" size="lg" onClick={finish} disabled={save.isPending}>
              {save.isPending ? "Saving…" : "View my budget"}
            </Button>
          ) : (
            <Button className="w-full max-w-sm" size="lg" onClick={next}>
              Continue
            </Button>
          )}
        </div>
      </footer>

      <AlertDialog open={confirmExit} onOpenChange={setConfirmExit}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave setup?</AlertDialogTitle>
            <AlertDialogDescription>You have changes that haven&apos;t been saved. If you leave now they will be lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={() => router.push("/budget")}>Leave without saving</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Heading({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

function TotalLine({ label, cents, tone }: { label: string; cents: number; tone?: "good" | "bad" }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm font-semibold">
      <span>{label}</span>
      <span className={cn("tabular-nums", tone === "good" && "text-green-700 dark:text-green-400", tone === "bad" && "text-destructive")}>{formatCents(cents)}</span>
    </div>
  );
}

function AmountList({
  rows,
  drafts,
  suggested,
  onChange,
  emptyText,
}: {
  rows: PlanRow[];
  drafts: Record<string, string>;
  suggested: Suggested;
  onChange: (row: PlanRow, text: string) => void;
  emptyText?: string;
}) {
  if (rows.length === 0 && emptyText) return <p className="rounded-lg border p-4 text-sm text-muted-foreground">{emptyText}</p>;
  return (
    <div className="flex flex-col divide-y rounded-lg border">
      {rows.map((row) => (
        <label key={row.categoryId} className="flex items-center justify-between gap-4 px-4 py-2 text-sm">
          <span className="min-w-0 truncate">{row.name}</span>
          <DraftInput
            label={`${row.name} monthly amount`}
            value={drafts[row.categoryId]}
            currentCents={row.plannedCents}
            suggestionCents={suggested.byCategory[row.categoryId] ?? 0}
            onChange={(text) => onChange(row, text)}
          />
        </label>
      ))}
    </div>
  );
}

/** An amount field: blank keeps what is budgeted now; the placeholder shows the suggestion when nothing is budgeted. */
function DraftInput({
  label,
  value,
  currentCents,
  suggestionCents,
  onChange,
}: {
  label: string;
  value: string | undefined;
  currentCents: number;
  suggestionCents: number;
  onChange: (text: string) => void;
}) {
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      className="h-8 w-32 shrink-0 rounded-md border bg-background px-2 text-right text-sm tabular-nums outline-none placeholder:text-muted-foreground/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      value={value ?? (currentCents > 0 ? formatCentsForInput(currentCents) : "")}
      placeholder={currentCents === 0 && suggestionCents > 0 ? formatCents(suggestionCents) : "$0.00"}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
