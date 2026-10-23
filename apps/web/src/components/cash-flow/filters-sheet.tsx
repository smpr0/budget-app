"use client";

import { allState, groupState, selectionToFilter, toggleAll, toggleGroup, toggleItem, type TreeGroup } from "@budget/core";
import { CASH_FLOW_UNCATEGORIZED, type CashFlowFilter } from "@budget/validators";
import { SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export type FilterAccount = { id: string; name: string };
export type FilterMerchant = { key: string; name: string; count: number };
export type FilterGroup = { id: string; name: string; categories: { id: string; name: string }[] };

function Check({ label, state, onChange, indent }: { label: string; state: "checked" | "unchecked" | "indeterminate"; onChange: () => void; indent?: boolean }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted ${indent ? "ml-6" : "font-medium"}`}>
      <input
        type="checkbox"
        className="size-4 accent-primary"
        checked={state === "checked"}
        ref={(element) => {
          if (element) element.indeterminate = state === "indeterminate";
        }}
        onChange={onChange}
      />
      <span className="min-w-0 truncate">{label}</span>
    </label>
  );
}

/**
 * The Filters button and its panel: pick which accounts and categories the whole page counts. Everything is checked
 * until you narrow it. Transfers never appear, since they are not counted anywhere on this page.
 */
export function FiltersSheet({
  accounts,
  groups,
  merchants,
  value,
  onApply,
}: {
  accounts: readonly FilterAccount[];
  groups: readonly FilterGroup[];
  /** When given, the panel also offers "only these merchants". */
  merchants?: readonly FilterMerchant[];
  value: CashFlowFilter;
  onApply: (value: CashFlowFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  // The shared checkbox-tree helpers (core) work on groups of items.
  const accountTree: TreeGroup = { id: "accounts", label: "Accounts", items: accounts.map((a) => ({ id: a.id, label: a.name })) };
  const categoryTree: TreeGroup[] = groups.map((g) => ({ id: g.id, label: g.name, items: g.categories.map((c) => ({ id: c.id, label: c.name })) }));
  const uncategorizedTree: TreeGroup = { id: "uncategorized", label: "Uncategorized", items: [{ id: CASH_FLOW_UNCATEGORIZED, label: "Uncategorized" }] };
  const allCategoryTree = [...categoryTree, uncategorizedTree];
  const allAccountIds = accountTree.items.map((i) => i.id);
  const allCategoryIds = allCategoryTree.flatMap((g) => g.items.map((i) => i.id));
  const [accountSel, setAccountSel] = useState<Set<string>>(new Set());
  const [categorySel, setCategorySel] = useState<Set<string>>(new Set());
  const [merchantSel, setMerchantSel] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

  const activeCount = (value.accountIds ? 1 : 0) + (value.categoryIds ? 1 : 0) + (value.merchants?.length ? 1 : 0);
  const shownMerchants = (merchants ?? []).filter((m) => m.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 60);

  function onOpenChange(next: boolean) {
    if (next) {
      setAccountSel(new Set(value.accountIds ?? allAccountIds));
      setCategorySel(new Set(value.categoryIds ?? allCategoryIds));
      setMerchantSel(new Set(value.merchants ?? []));
      setSearch("");
    }
    setOpen(next);
  }

  const nothingChosen = accountSel.size === 0 || categorySel.size === 0;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger render={<Button variant="outline" size="sm" />}>
        <SlidersHorizontalIcon />
        Filters
        {activeCount > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{activeCount}</span>}
      </SheetTrigger>
      <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-sm">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Choose what the whole Cash Flow page counts.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-5 overflow-y-auto px-4 pb-4">
          <section aria-labelledby="cf-accounts">
            <h3 id="cf-accounts" className="mb-1 text-sm font-semibold">Accounts</h3>
            <Check label="All accounts" state={allState([accountTree], accountSel)} onChange={() => setAccountSel(toggleAll([accountTree], accountSel))} />
            {accounts.map((account) => (
              <Check key={account.id} indent label={account.name} state={accountSel.has(account.id) ? "checked" : "unchecked"} onChange={() => setAccountSel(toggleItem(account.id, accountSel))} />
            ))}
          </section>
          <section aria-labelledby="cf-categories">
            <h3 id="cf-categories" className="mb-1 text-sm font-semibold">Categories</h3>
            <Check label="All categories" state={allState(allCategoryTree, categorySel)} onChange={() => setCategorySel(toggleAll(allCategoryTree, categorySel))} />
            {categoryTree.map((group) => (
              <div key={group.id}>
                <Check label={group.label} state={groupState(group, categorySel)} onChange={() => setCategorySel(toggleGroup(group, categorySel))} />
                {group.items.map((category) => (
                  <Check key={category.id} indent label={category.label} state={categorySel.has(category.id) ? "checked" : "unchecked"} onChange={() => setCategorySel(toggleItem(category.id, categorySel))} />
                ))}
              </div>
            ))}
            <Check label="Uncategorized" state={categorySel.has(CASH_FLOW_UNCATEGORIZED) ? "checked" : "unchecked"} onChange={() => setCategorySel(toggleItem(CASH_FLOW_UNCATEGORIZED, categorySel))} />
          </section>
          {merchants && (
            <section aria-labelledby="cf-merchants">
              <h3 id="cf-merchants" className="mb-1 text-sm font-semibold">Merchants</h3>
              <p className="mb-2 text-xs text-muted-foreground">{merchantSel.size === 0 ? "All merchants. Tick some to count only those." : `${merchantSel.size} chosen`}</p>
              <Input type="search" aria-label="Search merchants" placeholder="Search merchants" value={search} onChange={(event) => setSearch(event.target.value)} className="mb-1" />
              {shownMerchants.map((merchant) => (
                <Check key={merchant.key} indent label={`${merchant.name} (${merchant.count})`} state={merchantSel.has(merchant.key) ? "checked" : "unchecked"} onChange={() => setMerchantSel(toggleItem(merchant.key, merchantSel))} />
              ))}
            </section>
          )}
        </div>
        <SheetFooter className="flex-row justify-between gap-2 border-t">
          <Button
            variant="ghost"
            onClick={() => {
              onApply({});
              setOpen(false);
            }}
          >
            Reset
          </Button>
          <Button
            disabled={nothingChosen}
            onClick={() => {
              onApply({ accountIds: selectionToFilter(allAccountIds, accountSel), categoryIds: selectionToFilter(allCategoryIds, categorySel), merchants: merchantSel.size > 0 ? [...merchantSel] : undefined });
              setOpen(false);
            }}
          >
            {nothingChosen ? "Choose at least one of each" : "Apply"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
