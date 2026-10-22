"use client";

import { FREQUENCY_LABELS, formatDateString, monthlyEquivalentCents } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, RefreshCwIcon, RepeatIcon, Trash2Icon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell/page-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import { BillStatusBadge, priceChangeText } from "./bill-status";
import { RecurringDialog, type RecurringRow } from "./recurring-dialog";

export function RecurringView() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const { data, isPending, isError } = useQuery(trpc.recurring.list.queryOptions({ includeDismissed: true }));

  const [dialog, setDialog] = useState<{ open: boolean; item?: RecurringRow }>({ open: false });
  const [deleting, setDeleting] = useState<RecurringRow | null>(null);
  const [showDismissed, setShowDismissed] = useState(false);

  const scan = useMutation(trpc.recurring.scan.mutationOptions({ onSuccess: refresh, onError: (e) => toast.error(e.message) }));
  const { mutate: runScan } = scan;
  // Look for new suggestions and move tracked bills forward whenever the page opens.
  const scanned = useRef(false);
  useEffect(() => {
    if (scanned.current) return;
    scanned.current = true;
    runScan();
  }, [runScan]);

  const confirm = useMutation(trpc.recurring.confirm.mutationOptions({ onSuccess: refresh, onError: (e) => toast.error(e.message) }));
  const dismiss = useMutation(
    trpc.recurring.dismiss.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Dismissed. It won't be suggested again.");
      },
      onError: (e) => toast.error(e.message),
    }),
  );
  const acknowledge = useMutation(trpc.recurring.acknowledgePrice.mutationOptions({ onSuccess: refresh, onError: (e) => toast.error(e.message) }));
  const remove = useMutation(
    trpc.recurring.delete.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Removed");
        setDeleting(null);
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  function scanNow() {
    scan.mutate(undefined, {
      onSuccess: (result) =>
        toast.success(
          result.suggested + result.followed === 0
            ? "Nothing new found"
            : `${result.suggested} new ${result.suggested === 1 ? "suggestion" : "suggestions"}, ${result.followed} ${result.followed === 1 ? "bill" : "bills"} updated`,
        ),
    });
  }

  const items = data ?? [];
  const suggested = items.filter((item) => item.status === "suggested");
  const bills = items.filter((item) => item.status === "confirmed" && item.kind === "expense");
  const income = items.filter((item) => item.status === "confirmed" && item.kind === "income");
  const dismissed = items.filter((item) => item.status === "dismissed");

  const perMonth = (rows: RecurringRow[]) => rows.reduce((sum, row) => sum + monthlyEquivalentCents(Math.abs(row.expectedAmountCents), row.frequency), 0);
  const dueSoon = bills.filter((bill) => bill.daysUntilNext <= 30 && bill.billStatus !== "paid").reduce((sum, bill) => sum + Math.abs(bill.expectedAmountCents), 0);

  const rowProps = {
    onEdit: (item: RecurringRow) => setDialog({ open: true, item }),
    onConfirm: (item: RecurringRow) => confirm.mutate({ id: item.id }),
    onDismiss: (item: RecurringRow) => dismiss.mutate({ id: item.id }),
    onDelete: (item: RecurringRow) => setDeleting(item),
    onAcknowledge: (item: RecurringRow) => acknowledge.mutate({ id: item.id }),
  };

  return (
    <>
      <PageHeader title="Recurring" description="Bills, subscriptions and paychecks that repeat.">
        <Button variant="outline" onClick={scanNow} disabled={scan.isPending}>
          <RefreshCwIcon data-icon="inline-start" className={scan.isPending ? "animate-spin" : ""} />
          {scan.isPending ? "Scanning…" : "Scan now"}
        </Button>
        <Button onClick={() => setDialog({ open: true })}>
          <PlusIcon data-icon="inline-start" />
          Add
        </Button>
      </PageHeader>

      {isPending ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-48" />
        </div>
      ) : isError ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your recurring items. Try refreshing the page.</p>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <RepeatIcon className="size-6 text-muted-foreground" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              Nothing recurring found yet. A bill or subscription shows up here once it has been charged 3 times at a regular interval. You can also add one yourself.
            </p>
            <Button onClick={() => setDialog({ open: true })}>Add a recurring item</Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SummaryCard label="Bills per month" cents={perMonth(bills)} />
            <SummaryCard label="Income per month" cents={perMonth(income)} />
            <SummaryCard label="Due in the next 30 days" cents={dueSoon} />
          </div>

          {suggested.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Found for you</CardTitle>
                <CardDescription>
                  These repeat at a regular interval. Keep the ones you want to track; dismiss the rest and they won&apos;t come back.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col divide-y">
                {suggested.map((item) => (
                  <ItemRow key={item.id} item={item} {...rowProps} />
                ))}
              </CardContent>
            </Card>
          )}

          <ItemsCard title="Bills and subscriptions" description="What you pay on a schedule." items={bills} empty="No bills tracked yet. Keep a suggestion above, or add one." {...rowProps} />
          <ItemsCard title="Income" description="Paychecks and other money that repeats." items={income} empty="No recurring income tracked." {...rowProps} />

          {dismissed.length > 0 && (
            <div className="flex flex-col gap-3">
              <div>
                <Button variant="ghost" size="sm" onClick={() => setShowDismissed((shown) => !shown)}>
                  {showDismissed ? "Hide" : "Show"} dismissed ({dismissed.length})
                </Button>
              </div>
              {showDismissed && (
                <ItemsCard title="Dismissed" description="Never suggested again. Bring one back if you change your mind." items={dismissed} empty="" {...rowProps} />
              )}
            </div>
          )}
        </>
      )}

      <RecurringDialog
        key={dialog.item?.id ?? "new"}
        open={dialog.open}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        item={dialog.item}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Remove ${deleting?.merchant ?? "this item"}?`}
        description="It stops being tracked. A regular charge like this may be suggested again; dismiss it instead to hide it for good."
        confirmLabel="Remove"
        pendingLabel="Removing…"
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
      />
    </>
  );
}

type RowHandlers = {
  onEdit: (item: RecurringRow) => void;
  onConfirm: (item: RecurringRow) => void;
  onDismiss: (item: RecurringRow) => void;
  onDelete: (item: RecurringRow) => void;
  onAcknowledge: (item: RecurringRow) => void;
};

function ItemsCard({ title, description, items, empty, ...handlers }: { title: string; description: string; items: RecurringRow[]; empty: string } & RowHandlers) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col divide-y">
        {items.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : items.map((item) => <ItemRow key={item.id} item={item} {...handlers} />)}
      </CardContent>
    </Card>
  );
}

function ItemRow({ item, onEdit, onConfirm, onDismiss, onDelete, onAcknowledge }: { item: RecurringRow } & RowHandlers) {
  const priceText = item.status === "confirmed" ? priceChangeText(item) : null;
  return (
    <div className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-medium">{item.merchant}</span>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary">{FREQUENCY_LABELS[item.frequency]}</Badge>
            {item.status === "confirmed" && <BillStatusBadge item={item} />}
            {item.status === "suggested" && <span>Next expected {formatDateString(item.nextDate)}</span>}
            {item.status === "dismissed" && <Badge variant="outline">Dismissed</Badge>}
            {item.possiblyCancelled && <Badge variant="destructive">Possibly cancelled</Badge>}
            {item.variable && <span>Varies</span>}
            {item.lastDate && item.status !== "dismissed" && <span>Last {formatDateString(item.lastDate)}</span>}
          </div>
        </div>
        <Money cents={item.expectedAmountCents} signed className="font-medium" />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${item.merchant}`} />}>
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => onEdit(item)}>
              <PencilIcon />
              Edit
            </DropdownMenuItem>
            {item.status === "confirmed" && (
              <DropdownMenuItem onClick={() => onDismiss(item)}>
                <XIcon />
                Stop tracking
              </DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(item)}>
              <Trash2Icon />
              Remove
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {/* Their own row, so a phone-width screen keeps room for the name. */}
      {item.status === "suggested" && (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => onConfirm(item)} aria-label={`Track ${item.merchant}`}>
            <CheckIcon data-icon="inline-start" />
            Track
          </Button>
          <Button size="sm" variant="outline" onClick={() => onDismiss(item)} aria-label={`Dismiss ${item.merchant}`}>
            <XIcon data-icon="inline-start" />
            Dismiss
          </Button>
        </div>
      )}
      {item.status === "dismissed" && (
        <div>
          <Button size="sm" variant="outline" onClick={() => onConfirm(item)} aria-label={`Bring back ${item.merchant}`}>
            Bring back
          </Button>
        </div>
      )}
      {priceText && (
        <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
          <span className="flex-1">{priceText}</span>
          <Button size="sm" variant="ghost" onClick={() => onAcknowledge(item)}>
            Got it
          </Button>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ label, cents }: { label: string; cents: number }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-xl">
          <Money cents={cents} />
        </CardTitle>
      </CardHeader>
    </Card>
  );
}
