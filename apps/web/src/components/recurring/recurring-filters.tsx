"use client";

import {
  ACCOUNT_GROUPS,
  countRecurringFilters,
  EMPTY_RECURRING_FILTERS,
  FREQUENCY_LABELS,
  RECURRING_FREQUENCIES,
  type RecurringFilterState,
  type RecurringFrequency,
  type RecurringGroup,
  type TreeGroup,
} from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { FilterIcon, XIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { CheckboxTree } from "@/components/transactions/checkbox-tree";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

const SECTIONS = [
  { id: "type", label: "Type" },
  { id: "accounts", label: "Payment account" },
  { id: "categories", label: "Categories" },
  { id: "frequency", label: "Frequency" },
  { id: "name", label: "Name" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const TYPES: { id: RecurringGroup; label: string }[] = [
  { id: "income", label: "Income" },
  { id: "expense", label: "Expense" },
  { id: "credit_card", label: "Credit card" },
];

/**
 * The Filters button: a popover on desktop, a full-screen dialog on phones, like the Transactions filters. It edits a
 * draft; the page only changes on Apply.
 */
export function RecurringFilters({ value, onApply }: { value: RecurringFilterState; onApply: (filters: RecurringFilterState) => void }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const count = countRecurringFilters(value);
  const label = (
    <>
      <FilterIcon data-icon="inline-start" />
      <span className="hidden sm:inline">Filters</span>
      {count > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">{count}</span>}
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
      <PopoverTrigger render={<Button variant="outline" aria-label="Filters" className={cn(count > 0 && "border-primary/60")} />}>{label}</PopoverTrigger>
      <PopoverContent align="end" className="w-[min(46rem,calc(100vw-2rem))] p-0">
        {body}
      </PopoverContent>
    </Popover>
  );
}

function FiltersBody({ value, onApply, onCancel }: { value: RecurringFilterState; onApply: (filters: RecurringFilterState) => void; onCancel: () => void }) {
  const trpc = useTRPC();
  const accounts = useQuery(trpc.account.list.queryOptions());
  const categories = useQuery(trpc.category.list.queryOptions());
  const [draft, setDraft] = useState<RecurringFilterState>(value);
  const [section, setSection] = useState<SectionId>("type");
  const set = (patch: Partial<RecurringFilterState>) => setDraft((current) => ({ ...current, ...patch }));

  const typeGroups = useMemo<TreeGroup[]>(() => [{ id: "types", label: "Type", items: TYPES }], []);
  const frequencyGroups = useMemo<TreeGroup[]>(
    () => [{ id: "frequency", label: "Frequency", items: RECURRING_FREQUENCIES.map((id) => ({ id, label: FREQUENCY_LABELS[id] })) }],
    [],
  );
  const accountGroups = useMemo<TreeGroup[]>(
    () =>
      ACCOUNT_GROUPS.map((group) => ({
        id: group.label,
        label: group.label,
        items: (accounts.data?.items ?? []).filter((account) => group.types.includes(account.type)).map((account) => ({ id: account.id, label: account.name })),
      })).filter((group) => group.items.length > 0),
    [accounts.data],
  );
  const categoryGroups = useMemo<TreeGroup[]>(
    () =>
      (categories.data ?? []).map((group) => ({
        id: group.id,
        label: group.name,
        items: group.categories.map((category) => ({ id: category.id, label: category.name })),
      })),
    [categories.data],
  );

  const labelOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of [...typeGroups, ...accountGroups, ...categoryGroups, ...frequencyGroups]) for (const item of group.items) map.set(item.id, item.label);
    return map;
  }, [typeGroups, accountGroups, categoryGroups, frequencyGroups]);

  const chips: { key: string; label: string; remove: () => void }[] = [
    ...draft.types.map((id) => ({ key: `t-${id}`, label: labelOf.get(id) ?? id, remove: () => set({ types: draft.types.filter((x) => x !== id) }) })),
    ...draft.accountIds.map((id) => ({ key: `a-${id}`, label: labelOf.get(id) ?? "Account", remove: () => set({ accountIds: draft.accountIds.filter((x) => x !== id) }) })),
    ...draft.categoryIds.map((id) => ({ key: `c-${id}`, label: labelOf.get(id) ?? "Category", remove: () => set({ categoryIds: draft.categoryIds.filter((x) => x !== id) }) })),
    ...draft.frequencies.map((id) => ({ key: `f-${id}`, label: labelOf.get(id) ?? id, remove: () => set({ frequencies: draft.frequencies.filter((x) => x !== id) }) })),
  ];
  if (draft.search.trim()) chips.push({ key: "name", label: `Name: ${draft.search.trim()}`, remove: () => set({ search: "" }) });
  const selectedCount = countRecurringFilters(draft);

  return (
    <div className="flex h-dvh flex-col md:h-auto">
      <div className="flex min-h-0 flex-1 flex-col md:h-[22rem] md:flex-none md:flex-row">
        <nav aria-label="Filter sections" className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 md:w-44 md:flex-col md:overflow-x-visible md:border-r md:border-b-0">
          <p className="hidden px-2 py-1.5 text-sm font-medium md:block">Filters</p>
          {SECTIONS.map((item) => (
            <Button key={item.id} variant={section === item.id ? "secondary" : "ghost"} size="sm" className="justify-start whitespace-nowrap" onClick={() => setSection(item.id)}>
              {item.label}
            </Button>
          ))}
        </nav>

        <div className="flex min-h-0 flex-1 flex-col">
          {section === "type" && (
            <CheckboxTree
              key="type"
              flat
              groups={typeGroups}
              selected={new Set(draft.types)}
              onChange={(next) => set({ types: [...next] as RecurringGroup[] })}
              searchPlaceholder="Search types…"
            />
          )}
          {section === "accounts" && (
            <CheckboxTree key="accounts" groups={accountGroups} selected={new Set(draft.accountIds)} onChange={(next) => set({ accountIds: [...next] })} searchPlaceholder="Search accounts…" />
          )}
          {section === "categories" && (
            <CheckboxTree key="categories" groups={categoryGroups} selected={new Set(draft.categoryIds)} onChange={(next) => set({ categoryIds: [...next] })} searchPlaceholder="Search categories…" />
          )}
          {section === "frequency" && (
            <CheckboxTree
              key="frequency"
              flat
              groups={frequencyGroups}
              selected={new Set(draft.frequencies)}
              onChange={(next) => set({ frequencies: [...next] as RecurringFrequency[] })}
              searchPlaceholder="Search frequencies…"
            />
          )}
          {section === "name" && (
            <div className="flex flex-col gap-2 p-4">
              <label htmlFor="rec-filter-name" className="text-sm font-medium">
                Name contains
              </label>
              <Input id="rec-filter-name" value={draft.search} onChange={(event) => set({ search: event.target.value })} placeholder="Search…" />
            </div>
          )}
        </div>

        <aside aria-label="Selected filters" className="flex max-h-32 shrink-0 flex-col border-t md:max-h-none md:w-52 md:border-t-0 md:border-l">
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
        <Button variant="outline" disabled={selectedCount === 0} onClick={() => setDraft(EMPTY_RECURRING_FILTERS)}>
          Clear
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={() => onApply(draft)}>Apply</Button>
        </div>
      </div>
    </div>
  );
}
