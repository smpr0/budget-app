"use client";

import { formatCents, formatDateString } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArchiveIcon, CheckIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, TargetIcon, Trash2Icon, Undo2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell/page-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useRefreshData } from "@/lib/use-refresh-data";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { GoalDialog, type GoalRow } from "./goal-dialog";
import { GoalStatusBadge } from "./goal-status";
import { GoalFunds } from "./goal-funds";
import { DebtView } from "./debt-view";

export function GoalsView() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const { data, isPending, isError } = useQuery(trpc.goal.list.queryOptions({ includeArchived: true }));

  const [dialog, setDialog] = useState<{ open: boolean; goal?: GoalRow }>({ open: false });
  const [deleting, setDeleting] = useState<GoalRow | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [tab, setTab] = useState<"savings" | "debt">("savings");

  const done = (message: string) => () => {
    refresh();
    toast.success(message);
  };
  const onError = (e: { message: string }) => toast.error(e.message);
  const complete = useMutation(trpc.goal.complete.mutationOptions({ onSuccess: done("Goal completed. Well done!"), onError }));
  const archive = useMutation(trpc.goal.archive.mutationOptions({ onSuccess: done("Moved to history"), onError }));
  const reopen = useMutation(trpc.goal.reopen.mutationOptions({ onSuccess: done("Goal reopened"), onError }));
  const remove = useMutation(
    trpc.goal.delete.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Goal deleted");
        setDeleting(null);
      },
      onError,
    }),
  );

  const goals = data ?? [];
  const active = goals.filter((goal) => goal.status === "active");
  const completed = goals.filter((goal) => goal.status === "completed");
  const archived = goals.filter((goal) => goal.status === "archived");

  const handlers = {
    onEdit: (goal: GoalRow) => setDialog({ open: true, goal }),
    onComplete: (goal: GoalRow) => complete.mutate({ id: goal.id }),
    onArchive: (goal: GoalRow) => archive.mutate({ id: goal.id }),
    onReopen: (goal: GoalRow) => reopen.mutate({ id: goal.id }),
    onDelete: (goal: GoalRow) => setDeleting(goal),
  };

  return (
    <>
      <PageHeader title="Goals" description="Save toward something and see if you're on track.">
        <Button onClick={() => setDialog({ open: true })}>
          <PlusIcon data-icon="inline-start" />
          New goal
        </Button>
      </PageHeader>

      <div className="flex gap-2" aria-label="Goal type"><Button variant={tab === "savings" ? "default" : "outline"} onClick={() => setTab("savings")}>Save up</Button><Button variant={tab === "debt" ? "default" : "outline"} onClick={() => setTab("debt")}>Pay down</Button></div>
      {tab === "debt" ? <DebtView /> : <>
      {!isPending && !isError && <GoalFunds goals={goals} />}

      {isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : isError ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your goals. Try refreshing the page.</p>
      ) : goals.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <TargetIcon className="size-6 text-muted-foreground" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              A goal could be an emergency fund, a trip or a down payment. Give it a target and a date, and link the accounts you save in.
            </p>
            <Button onClick={() => setDialog({ open: true })}>Create your first goal</Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {active.length === 0 && <p className="text-sm text-muted-foreground">No active goals. Create one, or reopen a finished one below.</p>}
          <div className="grid gap-4 lg:grid-cols-2">
            {active.map((goal) => (
              <GoalCard key={goal.id} goal={goal} {...handlers} />
            ))}
          </div>

          {completed.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-sm font-medium text-muted-foreground">Completed</h2>
              <div className="grid gap-4 lg:grid-cols-2">
                {completed.map((goal) => (
                  <GoalCard key={goal.id} goal={goal} {...handlers} />
                ))}
              </div>
            </section>
          )}

          {archived.length > 0 && (
            <section className="flex flex-col gap-3">
              <div>
                <Button variant="ghost" size="sm" onClick={() => setShowArchived((shown) => !shown)}>
                  {showArchived ? "Hide" : "Show"} archived ({archived.length})
                </Button>
              </div>
              {showArchived && (
                <div className="grid gap-4 lg:grid-cols-2">
                  {archived.map((goal) => (
                    <GoalCard key={goal.id} goal={goal} {...handlers} />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      </>}
      <GoalDialog
        key={dialog.goal?.id ?? "new"}
        open={dialog.open}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        goal={dialog.goal}
        otherGoals={goals}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "this goal"}?`}
        description="The goal and its history are removed. Your accounts and transactions aren't touched. This can't be undone."
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
      />
    </>
  );
}

type Handlers = {
  onEdit: (goal: GoalRow) => void;
  onComplete: (goal: GoalRow) => void;
  onArchive: (goal: GoalRow) => void;
  onReopen: (goal: GoalRow) => void;
  onDelete: (goal: GoalRow) => void;
};

function GoalCard({ goal, onEdit, onComplete, onArchive, onReopen, onDelete }: { goal: GoalRow } & Handlers) {
  const percent = goal.targetCents === null ? 0 : Math.min(100, Math.max(0, Math.round((goal.progressCents / goal.targetCents) * 100)));
  const reached = goal.targetCents !== null && goal.progressCents >= goal.targetCents;
  const active = goal.status === "active";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <CardTitle className="truncate">{goal.name}</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <GoalStatusBadge goal={goal} />
              {goal.targetDate && <span className="text-xs text-muted-foreground">by {formatDateString(goal.targetDate)}</span>}
            </div>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${goal.name}`} />}>
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={() => onEdit(goal)}>
                <PencilIcon />
                Edit
              </DropdownMenuItem>
              {active ? (
                <DropdownMenuItem onClick={() => onArchive(goal)}>
                  <ArchiveIcon />
                  Archive
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onClick={() => onReopen(goal)}>
                  <Undo2Icon />
                  Reopen
                </DropdownMenuItem>
              )}
              {goal.status === "completed" && (
                <DropdownMenuItem onClick={() => onArchive(goal)}>
                  <ArchiveIcon />
                  Archive
                </DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" onClick={() => onDelete(goal)}>
                <Trash2Icon />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <Money cents={goal.progressCents} className="text-2xl font-semibold" />
          <span className="text-sm text-muted-foreground tabular-nums">{goal.targetCents === null ? "Open-ended savings" : `of ${formatCents(goal.targetCents)}`}</span>
        </div>
        {goal.targetCents !== null && <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label={`${goal.name} progress`}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div className={cn("h-full rounded-full transition-all", reached ? "bg-success" : "bg-primary")} style={{ width: `${percent}%` }} />
        </div>}
        {goal.targetCents !== null && <p className="text-xs text-muted-foreground">{percent}% of the way there</p>}

        {active && (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">To save each month</dt>
              <dd className="font-medium tabular-nums">
                {goal.plannedMonthlyCents != null
                  ? `${formatCents(goal.plannedMonthlyCents)} planned`
                  : goal.neededCents != null
                    ? formatCents(goal.neededCents)
                    : "—"}
              </dd>
              {goal.plannedMonthlyCents != null && goal.neededCents != null && (
                <dd className="text-xs text-muted-foreground tabular-nums">{formatCents(goal.neededCents)} needed for the date</dd>
              )}
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">At your recent pace</dt>
              <dd className="font-medium">
                {goal.averageMonthlyCents === null
                  ? "No linked account"
                  : goal.projectedDate
                    ? `Done ${formatDateString(goal.projectedDate)}`
                    : "Not growing"}
              </dd>
              {goal.averageMonthlyCents !== null && (
                <dd className="text-xs text-muted-foreground tabular-nums">
                  {goal.averageMonthlyCents < 0 ? "−" : ""}
                  {formatCents(Math.abs(goal.averageMonthlyCents))} a month lately
                </dd>
              )}
            </div>
          </dl>
        )}

        {(goal.links.length > 0 || goal.manualCents > 0 || goal.allocatedCents > 0) && (
          <ul className="flex flex-col gap-1 border-t pt-3 text-xs text-muted-foreground">
            {goal.allocatedCents > 0 && <li className="flex justify-between gap-3"><span>Dollar assignments</span><span>{formatCents(goal.allocatedCents)}</span></li>}
            {goal.links.map((link) => (
              <li key={link.accountId} className="flex justify-between gap-3">
                <span className="truncate">
                  {link.accountName} · {link.shareBps / 100}%
                </span>
                <span className="tabular-nums">{formatCents(link.contributionCents)}</span>
              </li>
            ))}
            {goal.manualCents > 0 && (
              <li className="flex justify-between gap-3">
                <span>Saved separately</span>
                <span className="tabular-nums">{formatCents(goal.manualCents)}</span>
              </li>
            )}
          </ul>
        )}

        {active && reached && (
          <Button size="sm" className="self-start" onClick={() => onComplete(goal)}>
            <CheckIcon data-icon="inline-start" />
            Mark as completed
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
