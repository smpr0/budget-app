"use client";

import {
  formatDateString,
  formatTransactionAmount,
  toLocalDateString,
  type TransactionColumn,
} from "@budget/core";
import { ChevronRightIcon, MoreHorizontalIcon, PencilIcon, SplitIcon, Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import type { TransactionRow } from "./transaction-dialog";

/** Grid track for each column on wide screens. */
const TRACKS: Record<TransactionColumn, string> = {
  merchant: "minmax(0,2fr)",
  category: "minmax(0,1.5fr)",
  account: "minmax(0,1.5fr)",
  date: "7.5rem",
  notes: "minmax(0,1.5fr)",
  edited: "minmax(0,2fr)",
  amount: "7.5rem",
};

export function rowGridTemplate(columns: readonly TransactionColumn[], selectable: boolean) {
  return [selectable ? "1.5rem" : null, ...columns.map((column) => TRACKS[column]), "1.25rem", "2rem"].filter(Boolean).join(" ");
}

function categoryText(row: TransactionRow) {
  if (row.transferId) return "Transfer";
  if (row.splitCount > 0) return `Split · ${row.splitCount}`;
  return row.categoryName;
}

function editedText(row: TransactionRow) {
  const when = formatDateString(toLocalDateString(new Date(row.updatedAt)));
  return row.editedByName ? `${row.editedByName} · ${when}` : when;
}

function AmountText({ row, className }: { row: TransactionRow; className?: string }) {
  return (
    <span className={cn("font-medium tabular-nums", row.amountCents > 0 && "text-emerald-600 dark:text-emerald-400", className)}>
      {formatTransactionAmount(row.amountCents)}
    </span>
  );
}

function Initial({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground"
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

function Cell({ column, row }: { column: TransactionColumn; row: TransactionRow }) {
  switch (column) {
    case "merchant":
      return (
        <div className="flex min-w-0 items-center gap-3">
          <Initial name={row.merchant} />
          <span className="truncate font-medium">{row.merchant}</span>
        </div>
      );
    case "category": {
      const text = categoryText(row);
      return <span className={cn("truncate", !text && "text-muted-foreground")}>{text ?? "Uncategorized"}</span>;
    }
    case "account":
      return <span className="truncate">{row.accountName}</span>;
    case "date":
      return <span className="truncate text-muted-foreground">{formatDateString(row.date)}</span>;
    case "notes":
      return <span className="truncate text-muted-foreground">{row.notes ?? ""}</span>;
    case "edited":
      return <span className="truncate text-muted-foreground">{editedText(row)}</span>;
    case "amount":
      return <AmountText row={row} className="text-right" />;
  }
}

export function TransactionListRow({
  row,
  columns,
  selectMode,
  selected,
  onToggleSelected,
  onEdit,
  onSplit,
  onDelete,
}: {
  row: TransactionRow;
  columns: readonly TransactionColumn[];
  selectMode: boolean;
  selected: boolean;
  onToggleSelected: () => void;
  onEdit: () => void;
  onSplit: () => void;
  onDelete: () => void;
}) {
  const checkbox = (
    <input
      type="checkbox"
      className="size-4 shrink-0 accent-primary"
      aria-label={`Select ${row.merchant}`}
      checked={selected}
      disabled={row.transferId !== null}
      onChange={onToggleSelected}
    />
  );
  const actions = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${row.merchant}`} />}>
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuItem onClick={onEdit}>
          <PencilIcon />
          Edit
        </DropdownMenuItem>
        {!row.transferId && (
          <DropdownMenuItem onClick={onSplit}>
            <SplitIcon />
            {row.splitCount > 0 ? "Edit split" : "Split"}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <Trash2Icon />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const secondary = [
    columns.includes("category") ? categoryText(row) ?? "Uncategorized" : null,
    columns.includes("account") ? row.accountName : null,
    columns.includes("date") ? formatDateString(row.date) : null,
    columns.includes("edited") ? editedText(row) : null,
  ].filter(Boolean);

  return (
    <div className="group border-b last:border-b-0">
      {/* Wide screens: one grid row with a column per choice */}
      <div
        className="hidden items-center gap-x-3 px-4 py-2.5 sm:grid"
        style={{ gridTemplateColumns: rowGridTemplate(columns, selectMode) }}
      >
        {selectMode && checkbox}
        {columns.map((column) => (
          <Cell key={column} column={column} row={row} />
        ))}
        <button type="button" onClick={onEdit} aria-label={`Edit ${row.merchant}`} className="rounded text-muted-foreground hover:text-foreground">
          <ChevronRightIcon className="size-4" />
        </button>
        <div className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">{actions}</div>
      </div>

      {/* Phones: merchant and amount, with the other columns in small text underneath */}
      <div className="flex items-start gap-3 px-3 py-3 sm:hidden">
        {selectMode && <div className="pt-1.5">{checkbox}</div>}
        <button type="button" onClick={onEdit} aria-label={`Edit ${row.merchant}`} className="flex min-w-0 flex-1 items-start gap-3 text-left">
          <Initial name={row.merchant} />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            {columns.includes("merchant") ? (
              <span className="truncate font-medium">{row.merchant}</span>
            ) : (
              <span className="truncate text-sm">{secondary[0] ?? ""}</span>
            )}
            {columns.includes("merchant") && secondary.length > 0 && (
              <span className="truncate text-xs text-muted-foreground">{secondary.join(" · ")}</span>
            )}
            {columns.includes("notes") && row.notes && <span className="truncate text-xs text-muted-foreground">{row.notes}</span>}
          </span>
          {columns.includes("amount") && <AmountText row={row} />}
        </button>
        {actions}
      </div>
    </div>
  );
}
