"use client";

import { type BudgetScope, type BudgetSystem, formatMonth } from "@budget/core";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRefreshData } from "@/lib/use-refresh-data";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

const SYSTEMS: { value: BudgetSystem; title: string; description: string; recommended?: boolean }[] = [
  { value: "flex", title: "Flex Budget", description: "Simplify your budget by focusing on your flexible expense number.", recommended: true },
  { value: "category", title: "Category Budget", description: "Budget every category individually, the traditional way." },
];

const SCOPES: { value: BudgetScope; title: string; description: string }[] = [
  {
    value: "this_month",
    title: "This month only",
    description: "Your budget changes only apply to the month you're editing. You can override this each time you change a budget to apply to all future months.",
  },
  {
    value: "future",
    title: "All future months",
    description: "Your budget changes apply to the month you're editing and all future months by default. You can change this each time you modify a budget.",
  },
];

export function BudgetSettingsDialog({
  open,
  onOpenChange,
  system,
  defaultScope,
  month,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  system: BudgetSystem;
  defaultScope: BudgetScope;
  month: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Budget Settings</DialogTitle>
          <DialogDescription className="sr-only">Choose how you budget and how changes apply.</DialogDescription>
        </DialogHeader>
        {open && <SettingsForm system={system} defaultScope={defaultScope} month={month} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SettingsForm({ system, defaultScope, month, onDone }: { system: BudgetSystem; defaultScope: BudgetScope; month: string; onDone: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [chosenSystem, setSystem] = useState(system);
  const [chosenScope, setScope] = useState(defaultScope);
  const [confirm, setConfirm] = useState<"recalculate" | "clear" | null>(null);

  const save = useMutation(
    trpc.budget.updateSettings.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Budget settings saved");
        onDone();
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const recalculate = useMutation(
    trpc.budget.recalculate.mutationOptions({
      onSuccess: (result) => {
        refresh();
        setConfirm(null);
        toast.success(`Default budgets recalculated for ${result.categories} categories`);
        onDone();
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const clearAll = useMutation(
    trpc.budget.clearAll.mutationOptions({
      onSuccess: () => {
        refresh();
        setConfirm(null);
        toast.success("All budget values cleared");
        onDone();
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  return (
    <>
      <div className="flex flex-col gap-5">
        <Section title="System">
          <RadioList name="System" value={chosenSystem} onChange={setSystem} options={SYSTEMS} />
        </Section>
        <Section title="By default, apply budget changes to">
          <RadioList name="Apply budget changes to" value={chosenScope} onChange={setScope} options={SCOPES} />
        </Section>
        <Section title="More options">
          <div className="flex flex-col gap-2">
            <Option title="Recalculate default budgets" description="Use your historical averages to automatically generate a new default budget. This will override all existing budget amounts from this month on.">
              <Button variant="outline" size="sm" onClick={() => setConfirm("recalculate")}>
                Recalculate
              </Button>
            </Option>
            <Option title="Clear all budget values" description="Clear all budget values going back to the starting month and start over from scratch.">
              <Button variant="outline" size="sm" onClick={() => setConfirm("clear")}>
                Clear all
              </Button>
            </Option>
            <Option title="Budget walkthrough" description="Modify your budget step by step with explanations for how budgeting works.">
              <Link href="/budget/setup" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Start setup
              </Link>
            </Option>
          </div>
        </Section>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onDone} disabled={save.isPending}>
          Cancel
        </Button>
        <Button onClick={() => save.mutate({ system: chosenSystem, defaultScope: chosenScope })} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>

      <AlertDialog open={confirm !== null} onOpenChange={(next) => !next && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "recalculate" ? "Recalculate default budgets?" : "Clear all budget values?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "recalculate"
                ? `This replaces every budget amount from ${formatMonth(month)} on with your average spending and income over the last 3 full months, rounded to $5. Earlier months stay as they are.`
                : "This deletes every planned amount in every month, for categories and the flexible number. Your transactions, settings and flex buckets are not touched. This can't be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn(confirm === "clear" && buttonVariants({ variant: "destructive" }))}
              onClick={(event) => {
                event.preventDefault();
                if (confirm === "recalculate") recalculate.mutate({ month });
                else clearAll.mutate();
              }}
              disabled={recalculate.isPending || clearAll.isPending}
            >
              {confirm === "recalculate" ? "Recalculate" : "Clear all"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Option({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function RadioList<T extends string>({
  name,
  value,
  onChange,
  options,
}: {
  name: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; title: string; description: string; recommended?: boolean }[];
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-col divide-y rounded-lg border">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className="flex items-start gap-3 p-3 text-left outline-none first:rounded-t-lg last:rounded-b-lg focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span
            aria-hidden
            className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border", value === option.value ? "border-primary bg-primary" : "border-muted-foreground/50")}
          >
            {value === option.value && <span className="size-1.5 rounded-full bg-primary-foreground" />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center justify-between gap-2 text-sm font-medium">
              {option.title}
              {option.recommended && <Badge variant="secondary">Recommended</Badge>}
            </span>
            <span className="text-xs text-muted-foreground">{option.description}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
