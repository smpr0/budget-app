"use client";

import { recommendedCategoryIds, searchTree, type TreeGroup } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { CheckIcon, SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

export type PickerOption = { value: string; label: string };

/**
 * A searchable category dropdown: `extra` options on top (for example "No change"), then "Recommended" (the categories
 * this merchant already uses, then the most used overall), then every category under its group. The trigger is
 * whatever `children` draws; `onSelect` gets a category id or an `extra` value.
 */
export function CategoryPicker({
  value,
  onSelect,
  merchant = "",
  extra = [],
  disabled,
  triggerClassName,
  triggerLabel,
  children,
}: {
  value: string | null;
  onSelect: (value: string) => void;
  merchant?: string;
  extra?: readonly PickerOption[];
  disabled?: boolean;
  triggerClassName?: string;
  triggerLabel: string;
  children: React.ReactNode;
}) {
  const trpc = useTRPC();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const categories = useQuery({ ...trpc.category.list.queryOptions(), enabled: open });
  const usage = useQuery({ ...trpc.transaction.categoryUsage.queryOptions({ merchant }), enabled: open });

  const groups = useMemo<TreeGroup[]>(
    () => (categories.data ?? []).map((g) => ({ id: g.id, label: g.name, items: g.categories.map((c) => ({ id: c.id, label: c.name })) })),
    [categories.data],
  );
  const names = useMemo(() => new Map(groups.flatMap((g) => g.items.map((i) => [i.id, i.label] as const))), [groups]);
  const recommended = usage.data ? recommendedCategoryIds(usage.data.forMerchant, usage.data.overall) : [];
  const searching = query.trim() !== "";
  const shown = searchTree(groups, query);
  const matchesExtra = extra.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));

  const choose = (next: string) => {
    onSelect(next);
    setOpen(false);
    setQuery("");
  };
  const option = (id: string, label: string, key = id) => (
    <li key={key}>
      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
        onClick={() => choose(id)}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {value === id && <CheckIcon className="size-4 shrink-0" />}
      </button>
    </li>
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        render={<button type="button" aria-label={triggerLabel} className={cn("text-left", triggerClassName)} />}
      >
        {children}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <div className="relative border-b p-2">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search categories…"
            aria-label="Search categories"
            className="border-0 bg-transparent pl-8 focus-visible:ring-0 dark:bg-transparent"
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1.5">
          <ul>
            {matchesExtra.map((o) => option(o.value, o.label))}
            {!searching && recommended.length > 0 && (
              <li>
                <p className="px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">Recommended</p>
                <ul>{recommended.map((id) => option(id, names.get(id) ?? "Category", `rec-${id}`))}</ul>
              </li>
            )}
            {shown.map((group) => (
              <li key={group.id}>
                <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
                <ul>{group.items.map((item) => option(item.id, item.label))}</ul>
              </li>
            ))}
            {shown.length === 0 && matchesExtra.length === 0 && (
              <li className="p-2 text-sm text-muted-foreground">{categories.isPending ? "Loading…" : "No category matches."}</li>
            )}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  );
}
