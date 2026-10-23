"use client";

import { CheckIcon, EyeIcon, MoreHorizontalIcon, PencilIcon, SkipForwardIcon, Trash2Icon, UndoIcon, XIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { useRecurringActions } from "./use-recurring-actions";

export type MenuOccurrence = { date: string; status: "paid" | "skipped" | "overdue" | "due" | "upcoming"; manual: boolean };

/**
 * The "..." menu of a row. With an `occurrence` (a date in the Monthly tab) it offers Mark as paid and Skip for that
 * date, or Undo when the person already marked it; without one (All recurring) only the item-level actions. A stopped
 * item offers Track again instead of Stop tracking. `trigger` swaps the "..." button for another element (a calendar chip).
 */
export function RowMenu({
  itemId,
  merchant,
  occurrence,
  stopped,
  trigger,
  onEdit,
  onDelete,
}: {
  itemId: string;
  merchant: string;
  occurrence?: MenuOccurrence;
  stopped?: boolean;
  trigger?: React.ReactElement;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { mark, unmark, confirm, dismiss } = useRecurringActions();
  const status = occurrence?.status;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={trigger ?? <Button variant="ghost" size="icon" aria-label={`Actions for ${merchant}`} />}
      >
        {trigger ? undefined : <MoreHorizontalIcon />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={onEdit}>
          <PencilIcon />
          Edit
        </DropdownMenuItem>
        {occurrence && (status === "overdue" || status === "due" || status === "upcoming") && (
          <>
            <DropdownMenuItem onClick={() => mark.mutate({ id: itemId, date: occurrence.date, kind: "paid" })}>
              <CheckIcon />
              Mark as paid
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => mark.mutate({ id: itemId, date: occurrence.date, kind: "skipped" })}>
              <SkipForwardIcon />
              Skip this month
            </DropdownMenuItem>
          </>
        )}
        {occurrence && (status === "skipped" || (status === "paid" && occurrence.manual)) && (
          <DropdownMenuItem onClick={() => unmark.mutate({ id: itemId, date: occurrence.date })}>
            <UndoIcon />
            {status === "skipped" ? "Undo skip" : "Undo marked as paid"}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem render={<Link href={`/transactions?search=${encodeURIComponent(merchant)}`} />}>
          <EyeIcon />
          View transactions
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {stopped ? (
          <DropdownMenuItem onClick={() => confirm.mutate({ id: itemId })}>
            <CheckIcon />
            Track again
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => dismiss.mutate({ id: itemId })}>
            <XIcon />
            Stop tracking
          </DropdownMenuItem>
        )}
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <Trash2Icon />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
