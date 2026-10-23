"use client";

import {
  allState,
  groupState,
  searchTree,
  toggleAll,
  toggleGroup,
  toggleItem,
  type CheckState,
  type TreeGroup,
} from "@budget/core";
import { SearchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";

/** A native checkbox that can show the indeterminate dash. */
export function TriCheckbox({ state, onChange, label }: { state: CheckState; onChange: () => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "indeterminate";
  }, [state]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="size-4 shrink-0 accent-primary"
      aria-label={label}
      checked={state === "checked"}
      onChange={onChange}
    />
  );
}

/**
 * A searchable two-level checkbox tree: "Select all", then each group (its box selects or clears its items and shows
 * a dash when only some are selected) with its items. `flat` hides the group rows for a single list. All the selection
 * rules are in `@budget/core`; this only draws them. Search narrows what "Select all" and the group boxes act on.
 */
export function CheckboxTree({
  groups,
  selected,
  onChange,
  flat,
  searchPlaceholder = "Search…",
  emptyText = "Nothing matches.",
}: {
  groups: readonly TreeGroup[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  flat?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
}) {
  const [query, setQuery] = useState("");
  const visible = searchTree(groups, query);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative border-b p-2">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className="border-0 bg-transparent pl-8 focus-visible:ring-0 dark:bg-transparent"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {visible.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            <li>
              <label className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-muted">
                <TriCheckbox
                  state={allState(visible, selected)}
                  onChange={() => onChange(toggleAll(visible, selected))}
                  label="Select all"
                />
                Select all
              </label>
            </li>
            {visible.map((group) => (
              <li key={group.id}>
                {!flat && (
                  <label className="mt-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted">
                    <TriCheckbox
                      state={groupState(group, selected)}
                      onChange={() => onChange(toggleGroup(group, selected))}
                      label={`Select all in ${group.label}`}
                    />
                    {group.label}
                  </label>
                )}
                <ul className={flat ? undefined : "pl-6"}>
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <label className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-primary"
                          checked={selected.has(item.id)}
                          onChange={() => onChange(toggleItem(item.id, selected))}
                        />
                        <span className="min-w-0 truncate">{item.label}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
