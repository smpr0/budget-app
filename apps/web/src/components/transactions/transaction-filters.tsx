"use client";

import { parseAmountToCents } from "@budget/core";
import { UNCATEGORIZED, type TransactionListInput } from "@budget/validators";
import { useQuery } from "@tanstack/react-query";
import { SearchIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTRPC } from "@/trpc/react";

const ALL = "all";

export type TransactionFilters = {
  accountId: string;
  categoryId: string;
  direction: string;
  search: string;
  dateFrom: string;
  dateTo: string;
  minAmount: string;
  maxAmount: string;
};

export const EMPTY_FILTERS: TransactionFilters = {
  accountId: ALL,
  categoryId: ALL,
  direction: ALL,
  search: "",
  dateFrom: "",
  dateTo: "",
  minAmount: "",
  maxAmount: "",
};

export function hasActiveFilters(filters: TransactionFilters) {
  return (Object.keys(EMPTY_FILTERS) as (keyof TransactionFilters)[]).some((key) => filters[key] !== EMPTY_FILTERS[key]);
}

/** Turns form state into the API's filter input. Invalid or half-typed values are ignored. */
export function toListInput(filters: TransactionFilters): Omit<TransactionListInput, "limit" | "cursor"> {
  const min = filters.minAmount ? parseAmountToCents(filters.minAmount) : null;
  const max = filters.maxAmount ? parseAmountToCents(filters.maxAmount) : null;
  const validRange = min === null || max === null || (min >= 0 && max >= 0 && min <= max);
  const datesOk = !filters.dateFrom || !filters.dateTo || filters.dateFrom <= filters.dateTo;
  return {
    accountId: filters.accountId === ALL ? undefined : filters.accountId,
    categoryId: filters.categoryId === ALL ? undefined : filters.categoryId,
    direction: filters.direction === "expense" || filters.direction === "income" ? filters.direction : undefined,
    search: filters.search.trim() || undefined,
    dateFrom: datesOk ? filters.dateFrom || undefined : undefined,
    dateTo: datesOk ? filters.dateTo || undefined : undefined,
    minAmountCents: validRange && min !== null && min >= 0 ? min : undefined,
    maxAmountCents: validRange && max !== null && max >= 0 ? max : undefined,
  };
}

export function useDebounced<T>(value: T, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function TransactionFiltersBar({
  filters,
  onChange,
}: {
  filters: TransactionFilters;
  onChange: (filters: TransactionFilters) => void;
}) {
  const trpc = useTRPC();
  const accounts = useQuery(trpc.account.list.queryOptions());
  const categories = useQuery(trpc.category.list.queryOptions());
  const set = (patch: Partial<TransactionFilters>) => onChange({ ...filters, ...patch });

  const accountItems = [
    { value: ALL, label: "All accounts" },
    ...(accounts.data?.items ?? []).map((a) => ({ value: a.id, label: a.name })),
  ];
  const categoryItems = [
    { value: ALL, label: "All categories" },
    { value: UNCATEGORIZED, label: "Uncategorized" },
    ...(categories.data ?? []).flatMap((g) => g.categories.map((c) => ({ value: c.id, label: c.name }))),
  ];
  const directionItems = [
    { value: ALL, label: "Money in & out" },
    { value: "expense", label: "Money out" },
    { value: "income", label: "Money in" },
  ];

  const rangeError =
    (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo && "Start date is after end date") ||
    (filters.minAmount &&
      filters.maxAmount &&
      (parseAmountToCents(filters.minAmount) ?? 0) > (parseAmountToCents(filters.maxAmount) ?? 0) &&
      "Minimum amount is above maximum") ||
    null;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={filters.search}
          onChange={(e) => set({ search: e.target.value })}
          placeholder="Search merchant or notes"
          aria-label="Search transactions"
          className="pl-8"
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <FilterSelect label="Account" items={accountItems} value={filters.accountId} onChange={(v) => set({ accountId: v })} />
        <FilterSelect label="Category" items={categoryItems} value={filters.categoryId} onChange={(v) => set({ categoryId: v })} />
        <FilterSelect label="Type" items={directionItems} value={filters.direction} onChange={(v) => set({ direction: v })} />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Input type="date" aria-label="From date" value={filters.dateFrom} onChange={(e) => set({ dateFrom: e.target.value })} />
        <Input type="date" aria-label="To date" value={filters.dateTo} onChange={(e) => set({ dateTo: e.target.value })} />
        <Input
          inputMode="decimal"
          placeholder="Min amount"
          aria-label="Minimum amount"
          value={filters.minAmount}
          onChange={(e) => set({ minAmount: e.target.value })}
        />
        <Input
          inputMode="decimal"
          placeholder="Max amount"
          aria-label="Maximum amount"
          value={filters.maxAmount}
          onChange={(e) => set({ maxAmount: e.target.value })}
        />
      </div>

      {rangeError && <p className="text-sm text-destructive">{rangeError}</p>}
      {hasActiveFilters(filters) && (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => onChange(EMPTY_FILTERS)}>
          <XIcon data-icon="inline-start" />
          Clear filters
        </Button>
      )}
    </div>
  );
}

function FilterSelect({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger className="w-full" aria-label={`Filter by ${label.toLowerCase()}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
