"use client";

import { formatDateString } from "@budget/core";
import { UNCATEGORIZED } from "@budget/validators";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { FilterSelect, WidgetCard, WidgetEmpty, WidgetError, WidgetSkeleton } from "./widget-card";

const FILTERS = [
  { value: "all", label: "All transactions" },
  { value: "expense", label: "Spending" },
  { value: "income", label: "Income" },
  { value: "uncategorized", label: "Uncategorized" },
] as const;
type Filter = (typeof FILTERS)[number]["value"];

const TITLE = "Transactions";

export function TransactionsWidget() {
  const trpc = useTRPC();
  const [filter, setFilter] = useState<Filter>("all");
  const { data, isPending, isError, isPlaceholderData } = useQuery(
    trpc.transaction.list.queryOptions(
      {
        limit: 5,
        cursor: 0,
        flow: filter === "expense" || filter === "income" ? filter : undefined,
        categoryId: filter === "uncategorized" ? UNCATEGORIZED : undefined,
      },
      { placeholderData: keepPreviousData },
    ),
  );

  if (isError) return <WidgetError title={TITLE} />;
  if (isPending) return <WidgetSkeleton title={TITLE} height={240} />;

  return (
    <WidgetCard
      title={TITLE}
      summary="Most recent"
      action={<FilterSelect label="Filter transactions" value={filter} options={FILTERS} onChange={setFilter} />}
    >
      {data.items.length === 0 ? (
        <WidgetEmpty>{filter === "all" ? "No transactions yet." : "No transactions match this filter."}</WidgetEmpty>
      ) : (
        <ul className={cn("-mx-1 flex flex-col divide-y transition-opacity", isPlaceholderData && "opacity-60")}>
          {data.items.map((transaction) => (
            <li key={transaction.id}>
              <Link href="/transactions" className="flex items-center gap-3 rounded-md px-1 py-2.5 hover:bg-muted/50">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate font-medium">{transaction.merchant}</span>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{formatDateString(transaction.date)}</span>
                    <Badge variant="secondary">{transaction.transferId ? "Transfer" : (transaction.categoryName ?? "Uncategorized")}</Badge>
                  </div>
                </div>
                <Money cents={transaction.amountCents} signed className="font-medium" />
                <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/transactions" className="self-start text-sm text-muted-foreground underline-offset-4 hover:underline">
        View all transactions
      </Link>
    </WidgetCard>
  );
}
