"use client";

import { formatDateString, formatTransactionAmount, toLocalDateString } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  MoreHorizontalIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useRefreshData } from "@/lib/use-refresh-data";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { CategoryPicker } from "./category-picker";
import type { TransactionRow } from "./transaction-dialog";
import { useUpdateTransaction } from "./use-update-transaction";

const when = (value: Date | string) => {
  const date = new Date(value);
  return `${formatDateString(toLocalDateString(date))}, ${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
};

/**
 * The right-hand panel (a full-screen sheet on phones) for one existing transaction: review status, in-place edits that
 * save on blur or selection, split, delete, and stepping to the previous or next row of the list. Amount and account
 * are changed in the full edit dialog ("Edit amount and account" in the menu). Transfers are read-only here.
 */
export function TransactionDetailPanel({
  row,
  onClose,
  onPrev,
  onNext,
  onEditFull,
  onSplit,
  onDelete,
  onViewMerchant,
}: {
  row: TransactionRow | null;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onEditFull: (row: TransactionRow) => void;
  onSplit: (row: TransactionRow) => void;
  onDelete: (row: TransactionRow) => void;
  onViewMerchant: (merchant: string) => void;
}) {
  return (
    <Sheet open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent showCloseButton={false} className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetTitle className="sr-only">Transaction details</SheetTitle>
        {row && (
          <PanelBody
            key={row.id}
            row={row}
            onClose={onClose}
            onPrev={onPrev}
            onNext={onNext}
            onEditFull={onEditFull}
            onSplit={onSplit}
            onDelete={onDelete}
            onViewMerchant={onViewMerchant}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function PanelBody({
  row,
  onClose,
  onPrev,
  onNext,
  onEditFull,
  onSplit,
  onDelete,
  onViewMerchant,
}: {
  row: TransactionRow;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onEditFull: (row: TransactionRow) => void;
  onSplit: (row: TransactionRow) => void;
  onDelete: (row: TransactionRow) => void;
  onViewMerchant: (merchant: string) => void;
}) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const { update, pending } = useUpdateTransaction();
  const [events, setEvents] = useState(false);
  const isTransfer = row.transferId !== null;
  const isSplit = row.splitCount > 0;
  const reviewed = row.reviewedAt !== null;

  const review = useMutation(
    trpc.transaction.bulkUpdate.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success(reviewed ? "Marked as needs review" : "Marked as reviewed");
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const sameMerchant = useQuery({ ...trpc.transaction.merchants.queryOptions({ search: row.merchant, limit: 50 }), enabled: !isTransfer });
  const merchantCount = sameMerchant.data?.find((m) => m.merchant.toLowerCase() === row.merchant.toLowerCase())?.count;

  const edited = new Date(row.updatedAt).getTime() - new Date(row.createdAt).getTime() > 2000;
  const eventList = [
    { key: "created", text: `Created${row.createdByName ? ` by ${row.createdByName}` : ""}`, at: row.createdAt },
    ...(edited ? [{ key: "edited", text: `Last edited${row.editedByName ? ` by ${row.editedByName}` : ""}`, at: row.updatedAt }] : []),
  ];

  const commitMerchant = (value: string) => {
    const next = value.trim();
    if (next && next !== row.merchant) update(row, { merchant: next });
  };
  const commitNotes = (value: string) => {
    const next = value.trim() || null;
    if (next !== row.notes) update(row, { notes: next });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1.5 border-b p-3">
        {!isTransfer && (
          <Button
            variant={reviewed ? "secondary" : "outline"}
            size="sm"
            disabled={review.isPending}
            onClick={() => review.mutate({ ids: [row.id], reviewed: !reviewed })}
          >
            <CheckIcon data-icon="inline-start" />
            {reviewed ? "Reviewed" : "Mark as reviewed"}
          </Button>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" aria-label="Previous transaction" disabled={!onPrev} onClick={onPrev}>
            <ChevronUpIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Next transaction" disabled={!onNext} onClick={onNext}>
            <ChevronDownIcon />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="More actions" />}>
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {!isTransfer && <DropdownMenuItem onClick={() => onSplit(row)}>{isSplit ? "Edit split" : "Split"}</DropdownMenuItem>}
              <DropdownMenuItem onClick={() => onEditFull(row)}>{isTransfer ? "Edit transfer" : "Edit amount and account"}</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => onDelete(row)}>
                <Trash2Icon />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
            <XIcon />
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {isTransfer ? (
              <h2 className="truncate text-xl font-semibold">{row.merchant}</h2>
            ) : (
              <Input
                key={row.merchant}
                defaultValue={row.merchant}
                aria-label="Merchant"
                maxLength={120}
                disabled={pending}
                className="h-auto border-transparent px-1 py-1 text-xl font-semibold hover:border-input md:text-xl"
                onBlur={(event) => commitMerchant(event.target.value)}
                onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
              />
            )}
            {!isTransfer && merchantCount !== undefined && merchantCount > 0 && (
              <button
                type="button"
                className="mt-1 ml-1 inline-flex items-center gap-0.5 text-sm text-primary hover:underline"
                onClick={() => onViewMerchant(row.merchant)}
              >
                View {merchantCount} transaction{merchantCount === 1 ? "" : "s"}
                <ChevronRightIcon className="size-3.5" />
              </button>
            )}
          </div>
          <div className="shrink-0 text-right">
            <p className={cn("text-xl font-semibold tabular-nums", row.amountCents > 0 && "text-emerald-600 dark:text-emerald-400")}>
              {formatTransactionAmount(row.amountCents)}
            </p>
            <p className="text-sm text-muted-foreground">{row.accountName}</p>
          </div>
        </div>

        <Field label="Date">
          {isTransfer ? (
            <p className="text-sm">{formatDateString(row.date)}</p>
          ) : (
            <Input
              type="date"
              aria-label="Date"
              defaultValue={row.date}
              disabled={pending}
              onChange={(event) => event.target.value && event.target.value !== row.date && update(row, { date: event.target.value })}
            />
          )}
        </Field>

        <Field
          label="Category"
          action={
            !isTransfer && (
              <button type="button" className="text-xs text-primary hover:underline" onClick={() => onSplit(row)}>
                {isSplit ? "Edit split" : "Split"}
              </button>
            )
          }
        >
          {isTransfer ? (
            <p className="text-sm">Transfer</p>
          ) : isSplit ? (
            <p className="text-sm text-muted-foreground">Split across {row.splitCount} categories</p>
          ) : (
            <CategoryPicker
              value={row.categoryId}
              merchant={row.merchant}
              disabled={pending}
              triggerLabel="Category"
              triggerClassName="flex h-8 w-full items-center rounded-lg border border-input px-2.5 text-sm hover:bg-muted"
              extra={[{ value: "none", label: "Uncategorized" }]}
              onSelect={(value) => update(row, { categoryId: value === "none" ? null : value })}
            >
              <span className={cn("truncate", !row.categoryName && "text-muted-foreground")}>{row.categoryName ?? "Uncategorized"}</span>
            </CategoryPicker>
          )}
        </Field>

        <Field label="Notes">
          {isTransfer ? (
            <p className="text-sm text-muted-foreground">{row.notes ?? "No notes"}</p>
          ) : (
            <Textarea
              key={row.notes ?? ""}
              defaultValue={row.notes ?? ""}
              aria-label="Notes"
              placeholder="Add notes"
              maxLength={500}
              rows={3}
              disabled={pending}
              onBlur={(event) => commitNotes(event.target.value)}
            />
          )}
        </Field>

        <div className="flex flex-col gap-2">
          <button type="button" className="flex items-center gap-1 text-sm font-medium" aria-expanded={events} onClick={() => setEvents(!events)}>
            Activity
            <span className="font-normal text-muted-foreground">
              · {eventList.length} event{eventList.length === 1 ? "" : "s"}
            </span>
            <ChevronDownIcon className={cn("size-4 transition-transform", events && "rotate-180")} />
          </button>
          {events && (
            <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              {eventList.map((event) => (
                <li key={event.key}>
                  {event.text} <span className="text-xs">· {when(event.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="border-t p-3">
        <Button variant="destructive" className="w-full" onClick={() => onDelete(row)}>
          <Trash2Icon data-icon="inline-start" />
          {isTransfer ? "Delete transfer" : "Delete transaction"}
        </Button>
      </div>
    </div>
  );
}

function Field({ label, action, children }: { label: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{label}</span>
        {action}
      </div>
      {children}
    </div>
  );
}
