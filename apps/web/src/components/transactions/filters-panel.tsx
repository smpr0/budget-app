"use client";

import {
  ACCOUNT_GROUPS,
  countPanelFilters,
  EMPTY_TRANSACTION_FILTERS,
  formatCents,
  OTHER_FILTERS,
  parseAmountToCents,
  UNCATEGORIZED_CATEGORY_ID,
  type OtherFilter,
  type TransactionFilterState,
  type TreeGroup,
} from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { FilterIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { CheckboxTree } from "./checkbox-tree";

// Tags and Goals are left out on purpose: the app has no transaction tags and no transaction-to-goal links yet.
const SECTIONS = [
  { id: "categories", label: "Categories" },
  { id: "merchants", label: "Merchants" },
  { id: "accounts", label: "Accounts" },
  { id: "amount", label: "Amount" },
  { id: "other", label: "Other" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

/**
 * The Filters button. On desktop it opens a popover, on phones a full-screen dialog. The panel works on a draft: the
 * list only changes on Apply.
 */
export function FiltersPanel({
  value,
  onApply,
}: {
  value: TransactionFilterState;
  onApply: (filters: TransactionFilterState) => void;
}) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const count = countPanelFilters(value);

  const label = (
    <>
      <FilterIcon data-icon="inline-start" />
      <span className="hidden sm:inline">Filters</span>
      {count > 0 && (
        <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">{count}</span>
      )}
    </>
  );
  const body = (
    <FiltersBody
      value={value}
      onApply={(next) => {
        onApply(next);
        setOpen(false);
      }}
      onCancel={() => setOpen(false)}
    />
  );

  if (isMobile) {
    return (
      <>
        <Button variant="outline" aria-label="Filters" onClick={() => setOpen(true)} className={cn(count > 0 && "border-primary/60")}>
          {label}
        </Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            showCloseButton={false}
            className="top-0 left-0 h-dvh w-screen max-w-none translate-x-0 translate-y-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden rounded-none p-0 sm:max-w-none"
          >
            <DialogTitle className="sr-only">Filters</DialogTitle>
            {body}
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" aria-label="Filters" className={cn(count > 0 && "border-primary/60")} />}>
        {label}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(54rem,calc(100vw-2rem))] p-0">
        {body}
      </PopoverContent>
    </Popover>
  );
}

function FiltersBody({
  value,
  onApply,
  onCancel,
}: {
  value: TransactionFilterState;
  onApply: (filters: TransactionFilterState) => void;
  onCancel: () => void;
}) {
  const trpc = useTRPC();
  const categories = useQuery(trpc.category.list.queryOptions());
  const accounts = useQuery(trpc.account.list.queryOptions());
  const merchants = useQuery(trpc.transaction.merchants.queryOptions({ limit: 1000 }));
  const [draft, setDraft] = useState<TransactionFilterState>(value);
  const [section, setSection] = useState<SectionId>("categories");

  const categoryGroups = useMemo<TreeGroup[]>(
    () => [
      ...(categories.data ?? []).map((group) => ({
        id: group.id,
        label: group.name,
        items: group.categories.map((category) => ({ id: category.id, label: category.name })),
      })),
      { id: "no-category", label: "Other", items: [{ id: UNCATEGORIZED_CATEGORY_ID, label: "Uncategorized" }] },
    ],
    [categories.data],
  );
  const accountGroups = useMemo<TreeGroup[]>(
    () =>
      ACCOUNT_GROUPS.map((group) => ({
        id: group.label,
        label: group.label,
        items: (accounts.data?.items ?? [])
          .filter((account) => group.types.includes(account.type))
          .map((account) => ({ id: account.id, label: account.name })),
      })).filter((group) => group.items.length > 0),
    [accounts.data],
  );
  // Merchants already chosen stay listed even when they are beyond the fetched names.
  const merchantGroups = useMemo<TreeGroup[]>(() => {
    const names = new Set((merchants.data ?? []).map((row) => row.merchant));
    const extra = draft.merchants.filter((name) => !names.has(name));
    return [{ id: "merchants", label: "Merchants", items: [...extra, ...names].map((name) => ({ id: name, label: name })) }];
  }, [merchants.data, draft.merchants]);

  const labelOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of [...categoryGroups, ...accountGroups]) for (const item of group.items) map.set(item.id, item.label);
    return map;
  }, [categoryGroups, accountGroups]);

  const set = (patch: Partial<TransactionFilterState>) => setDraft((current) => ({ ...current, ...patch }));
  const toggleOther = (flag: OtherFilter) =>
    set({ other: draft.other.includes(flag) ? draft.other.filter((f) => f !== flag) : [...draft.other, flag] });

  const min = draft.minAmount.trim() ? parseAmountToCents(draft.minAmount) : null;
  const max = draft.maxAmount.trim() ? parseAmountToCents(draft.maxAmount) : null;
  const amountError =
    (draft.minAmount.trim() && (min === null || min < 0) && "Enter a valid minimum amount") ||
    (draft.maxAmount.trim() && (max === null || max < 0) && "Enter a valid maximum amount") ||
    (min !== null && max !== null && min > max && "Minimum is above maximum") ||
    null;

  const chips: { key: string; label: string; remove: () => void }[] = [
    ...draft.categoryIds.map((id) => ({
      key: `c-${id}`,
      label: labelOf.get(id) ?? "Category",
      remove: () => set({ categoryIds: draft.categoryIds.filter((x) => x !== id) }),
    })),
    ...draft.merchants.map((name) => ({
      key: `m-${name}`,
      label: name,
      remove: () => set({ merchants: draft.merchants.filter((x) => x !== name) }),
    })),
    ...draft.accountIds.map((id) => ({
      key: `a-${id}`,
      label: labelOf.get(id) ?? "Account",
      remove: () => set({ accountIds: draft.accountIds.filter((x) => x !== id) }),
    })),
    ...draft.other.map((flag) => ({
      key: `o-${flag}`,
      label: OTHER_FILTERS.find((f) => f.id === flag)!.label,
      remove: () => toggleOther(flag),
    })),
  ];
  if (draft.flow !== "all") {
    chips.push({ key: "flow", label: draft.flow === "expense" ? "Money out" : "Money in", remove: () => set({ flow: "all" }) });
  }
  if (draft.minAmount.trim() || draft.maxAmount.trim()) {
    chips.push({
      key: "amount",
      label: `Amount ${min !== null ? formatCents(min) : "any"} – ${max !== null ? formatCents(max) : "any"}`,
      remove: () => set({ minAmount: "", maxAmount: "" }),
    });
  }
  const selectedCount = countPanelFilters(draft);

  return (
    <div className="flex h-dvh flex-col md:h-auto">
      <div className="flex min-h-0 flex-1 flex-col md:h-[26rem] md:flex-none md:flex-row">
        <nav
          aria-label="Filter sections"
          className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 md:w-40 md:flex-col md:overflow-x-visible md:border-r md:border-b-0"
        >
          <p className="hidden px-2 py-1.5 text-sm font-medium md:block">Filters</p>
          {SECTIONS.map((item) => (
            <Button
              key={item.id}
              variant={section === item.id ? "secondary" : "ghost"}
              size="sm"
              className="justify-start"
              onClick={() => setSection(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </nav>

        <div className="flex min-h-0 flex-1 flex-col">
          {section === "categories" && (
            <CheckboxTree
              key="categories"
              groups={categoryGroups}
              selected={new Set(draft.categoryIds)}
              onChange={(next) => set({ categoryIds: [...next] })}
              searchPlaceholder="Search categories…"
            />
          )}
          {section === "merchants" && (
            <CheckboxTree
              key="merchants"
              flat
              groups={merchantGroups}
              selected={new Set(draft.merchants)}
              onChange={(next) => set({ merchants: [...next] })}
              searchPlaceholder="Search merchants…"
              emptyText={merchants.isPending ? "Loading…" : "No merchants match."}
            />
          )}
          {section === "accounts" && (
            <CheckboxTree
              key="accounts"
              groups={accountGroups}
              selected={new Set(draft.accountIds)}
              onChange={(next) => set({ accountIds: [...next] })}
              searchPlaceholder="Search accounts…"
            />
          )}
          {section === "amount" && (
            <div className="flex flex-col gap-4 p-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Minimum
                  <Input inputMode="decimal" placeholder="$0.00" value={draft.minAmount} onChange={(e) => set({ minAmount: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Maximum
                  <Input inputMode="decimal" placeholder="No limit" value={draft.maxAmount} onChange={(e) => set({ maxAmount: e.target.value })} />
                </label>
              </div>
              {amountError && <p className="text-sm text-destructive">{amountError}</p>}
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-medium">Money</legend>
                {(
                  [
                    ["all", "In and out"],
                    ["expense", "Money out (spending)"],
                    ["income", "Money in (income)"],
                  ] as const
                ).map(([id, text]) => (
                  <label key={id} className="flex items-center gap-2 text-sm">
                    <input type="radio" name="flow" className="size-4 accent-primary" checked={draft.flow === id} onChange={() => set({ flow: id })} />
                    {text}
                  </label>
                ))}
              </fieldset>
            </div>
          )}
          {section === "other" && (
            <div className="flex flex-col gap-1 p-3">
              {OTHER_FILTERS.map((filter) => (
                <label key={filter.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                  <input type="checkbox" className="size-4 accent-primary" checked={draft.other.includes(filter.id)} onChange={() => toggleOther(filter.id)} />
                  {filter.label}
                </label>
              ))}
            </div>
          )}
        </div>

        <aside
          aria-label="Selected filters"
          className="flex max-h-32 shrink-0 flex-col border-t md:max-h-none md:w-60 md:border-t-0 md:border-l"
        >
          <p className="border-b px-3 py-2.5 text-sm font-medium text-muted-foreground">
            {selectedCount} filter{selectedCount === 1 ? "" : "s"} selected
          </p>
          <div className="flex min-h-0 flex-1 flex-wrap content-start gap-1.5 overflow-y-auto p-2">
            {chips.map((chip) => (
              <span key={chip.key} className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2.5 text-xs">
                <span className="truncate">{chip.label}</span>
                <button type="button" aria-label={`Remove ${chip.label}`} className="rounded-full p-0.5 hover:bg-background" onClick={chip.remove}>
                  <XIcon className="size-3" />
                </button>
              </span>
            ))}
          </div>
        </aside>
      </div>

      <div className="flex items-center justify-between gap-2 border-t p-2">
        <Button
          variant="outline"
          disabled={selectedCount === 0 && !draft.search.trim()}
          onClick={() => setDraft({ ...EMPTY_TRANSACTION_FILTERS, dateFrom: draft.dateFrom, dateTo: draft.dateTo })}
        >
          Clear all
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button disabled={amountError !== null} onClick={() => onApply(draft)}>
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}
