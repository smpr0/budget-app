"use client";

import {
  BULK_CLEAR_CATEGORY,
  BULK_NO_CHANGE,
  buildBulkUpdate,
  bulkUpdateMessage,
  EMPTY_BULK_EDIT,
  hasBulkChanges,
  type BulkEditState,
} from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useRefreshData } from "@/lib/use-refresh-data";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { CategoryPicker } from "./category-picker";
import type { TransactionRow } from "./transaction-dialog";

const NOTES_ITEMS = [
  { value: "keep", label: "No change" },
  { value: "set", label: "Set notes" },
  { value: "clear", label: "Clear notes" },
];
const REVIEW_ITEMS = [
  { value: "keep", label: "No change" },
  { value: "reviewed", label: "Reviewed" },
  { value: "needs_review", label: "Needs review" },
];

/**
 * "Edit N transactions": a right-hand panel (a full-screen sheet on phones) whose fields all start as "No change".
 * Only the fields the person changes are sent.
 */
export function BulkEditPanel({
  open,
  onOpenChange,
  rows,
  onSaved,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: readonly TransactionRow[];
  onSaved: () => void;
  onDelete: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent showCloseButton={false} className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        {open && <BulkBody rows={rows} onClose={() => onOpenChange(false)} onSaved={onSaved} onDelete={onDelete} />}
      </SheetContent>
    </Sheet>
  );
}

function BulkBody({
  rows,
  onClose,
  onSaved,
  onDelete,
}: {
  rows: readonly TransactionRow[];
  onClose: () => void;
  onSaved: () => void;
  onDelete: () => void;
}) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [state, setState] = useState<BulkEditState>(EMPTY_BULK_EDIT);
  const categories = useQuery(trpc.category.list.queryOptions());
  const accounts = new Set(rows.map((row) => row.accountId)).size;
  const categoryName = (id: string) =>
    (categories.data ?? []).flatMap((g) => g.categories).find((c) => c.id === id)?.name ?? "Category";

  const save = useMutation(
    trpc.transaction.bulkUpdate.mutationOptions({
      onSuccess: (result) => {
        refresh();
        toast.success(bulkUpdateMessage(result));
        onSaved();
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const set = (patch: Partial<BulkEditState>) => setState((current) => ({ ...current, ...patch }));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b p-4">
        <SheetTitle className="text-base font-semibold">
          Edit {rows.length} transaction{rows.length === 1 ? "" : "s"}
        </SheetTitle>
        <p className="text-sm text-muted-foreground">
          {accounts} account{accounts === 1 ? "" : "s"}. Fields left as “No change” stay as they are.
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <Field label="Merchant">
          <Input value={state.merchant} maxLength={120} placeholder="No change" onChange={(event) => set({ merchant: event.target.value })} />
        </Field>

        <Field label="Category">
          <CategoryPicker
            value={state.category}
            triggerLabel="Category"
            triggerClassName="flex h-8 w-full items-center rounded-lg border border-input px-2.5 text-sm hover:bg-muted"
            extra={[
              { value: BULK_NO_CHANGE, label: "No change" },
              { value: BULK_CLEAR_CATEGORY, label: "Uncategorized" },
            ]}
            onSelect={(category) => set({ category })}
          >
            <span className={cn("truncate", state.category === BULK_NO_CHANGE && "text-muted-foreground")}>
              {state.category === BULK_NO_CHANGE ? "No change" : state.category === BULK_CLEAR_CATEGORY ? "Uncategorized" : categoryName(state.category)}
            </span>
          </CategoryPicker>
        </Field>

        <Field label="Date">
          <div className="flex gap-2">
            <Input type="date" aria-label="Date" value={state.date} onChange={(event) => set({ date: event.target.value })} />
            {state.date && (
              <Button variant="ghost" size="sm" onClick={() => set({ date: "" })}>
                No change
              </Button>
            )}
          </div>
        </Field>

        <Field label="Notes">
          <Select
            items={NOTES_ITEMS}
            value={state.notes.mode}
            onValueChange={(mode) => mode && set({ notes: { ...state.notes, mode: mode as BulkEditState["notes"]["mode"] } })}
          >
            <SelectTrigger className="w-full" aria-label="Notes change">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {NOTES_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {state.notes.mode === "set" && (
            <Textarea
              aria-label="New notes"
              placeholder="Notes for every selected transaction"
              maxLength={500}
              rows={3}
              value={state.notes.text}
              onChange={(event) => set({ notes: { ...state.notes, text: event.target.value } })}
            />
          )}
        </Field>

        <Field label="Review status">
          <Select
            items={REVIEW_ITEMS}
            value={state.review}
            onValueChange={(review) => review && set({ review: review as BulkEditState["review"] })}
          >
            <SelectTrigger className="w-full" aria-label="Review status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REVIEW_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <div className="flex flex-col gap-2 border-t p-3">
        <Button variant="destructive" onClick={onDelete}>
          <Trash2Icon data-icon="inline-start" />
          Delete {rows.length} transaction{rows.length === 1 ? "" : "s"}
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="flex-1"
            disabled={!hasBulkChanges(state) || save.isPending}
            onClick={() => save.mutate({ ids: rows.map((row) => row.id), ...buildBulkUpdate(state) })}
          >
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </div>
  );
}
