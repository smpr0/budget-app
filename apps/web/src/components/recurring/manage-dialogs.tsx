"use client";

import { FREQUENCY_LABELS, formatCents, formatDateString } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { PlusCircleIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useTRPC } from "@/trpc/react";

import { useDebounced } from "../transactions/transaction-filters";

const optionClass =
  "flex min-h-24 flex-col items-start gap-3 rounded-lg bg-muted/60 p-4 text-left text-sm font-semibold transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60";

/** "Manage recurring": the three ways to get items onto the page. */
export function AddRecurringDialog({
  open,
  onOpenChange,
  onManual,
  onFind,
  onSearch,
  finding,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onManual: () => void;
  onFind: () => void;
  onSearch: () => void;
  finding: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add recurring</DialogTitle>
          <DialogDescription>Bills, subscriptions and paychecks that repeat.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Link href="/accounts" className={optionClass} onClick={() => onOpenChange(false)}>
            <RefreshCwIcon className="size-5 text-primary" aria-hidden />
            Manage your synced accounts
          </Link>
          <button type="button" className={optionClass} onClick={onManual}>
            <PlusCircleIcon className="size-5 text-primary" aria-hidden />
            Add a recurring merchant manually
          </button>
          <button type="button" className={optionClass} onClick={onFind} disabled={finding} aria-disabled={finding}>
            <SearchIcon className="size-5 text-primary" aria-hidden />
            {finding ? "Finding recurring merchants…" : "Find recurring merchants in your accounts"}
          </button>
        </div>
        <button type="button" onClick={onSearch} className="w-fit text-sm text-primary hover:underline">
          Or search for a merchant by name
        </button>
      </DialogContent>
    </Dialog>
  );
}

export type MerchantPick = { merchant: string; kind: "expense" | "income"; amountCents: number; frequency: keyof typeof FREQUENCY_LABELS | null; nextDate: string };

/** "Search for a merchant": merchants in the household's transactions that repeat, to add one as recurring. */
export function MerchantSearchDialog({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; onPick: (pick: MerchantPick) => void }) {
  const trpc = useTRPC();
  const [text, setText] = useState("");
  const query = useDebounced(text).trim();
  const enabled = query.length >= 3;
  const results = useQuery({ ...trpc.recurring.searchMerchants.queryOptions({ query }), enabled });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add recurring</DialogTitle>
          <DialogDescription className="sr-only">Search for a merchant that repeats in your transactions.</DialogDescription>
        </DialogHeader>
        <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="Enter 3 characters or more…" aria-label="Search for a merchant" autoFocus />
        <div className="flex min-h-48 flex-col" aria-live="polite">
          {!enabled ? (
            <Empty title="Search for a merchant" text="Enter a search term above to find merchants with recurring transactions." />
          ) : results.isPending ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Searching…</p>
          ) : results.isError ? (
            <p className="py-8 text-center text-sm text-destructive">Couldn&apos;t search. Try again.</p>
          ) : results.data.length === 0 ? (
            <Empty title="No repeating merchants" text="Nothing with that name shows up two or more times in your transactions." />
          ) : (
            <ul className="flex max-h-72 flex-col divide-y overflow-y-auto">
              {results.data.map((match) => (
                <li key={`${match.merchantKey}|${match.kind}`} className="flex items-center gap-3 py-2">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{match.merchant}</span>
                    <span className="text-xs text-muted-foreground">
                      {match.count} transactions · last {formatCents(match.lastAmountCents)} on {formatDateString(match.lastDate)}
                      {match.frequency ? ` · ${FREQUENCY_LABELS[match.frequency]}` : ""}
                    </span>
                  </div>
                  {match.tracked ? (
                    <span className="text-xs text-muted-foreground">Already added</span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Add ${match.merchant}`}
                      onClick={() =>
                        onPick({ merchant: match.merchant, kind: match.kind, amountCents: match.lastAmountCents, frequency: match.frequency, nextDate: match.nextDate })
                      }
                    >
                      Add
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 py-6 text-center">
      <SearchIcon className="mb-2 size-8 text-muted-foreground" aria-hidden />
      <p className="text-sm font-semibold">{title}</p>
      <p className="max-w-xs text-xs text-muted-foreground">{text}</p>
    </div>
  );
}
