"use client";

import {
  ACCOUNT_SORTS,
  type AccountSortId,
  buildFilterTree,
  checkState,
  filterCountLabel,
  type FilterAccount,
  type FilterNode,
  isAccountSortId,
  toggleNode,
} from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUpDownIcon, ListFilterIcon, Loader2Icon, RefreshCwIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useStoredChoice } from "@/lib/use-stored-choice";
import { useTRPC } from "@/trpc/react";

const SORT_KEY = "accounts.sort";

/** The chosen sort, remembered in this browser. */
export function useAccountSort() {
  return useStoredChoice<AccountSortId>(SORT_KEY, isAccountSortId, "name_asc");
}

/** Buttons collapse to icons on phones so the header never overflows. */
const labelClass = "hidden sm:inline";

export function SortMenu({ value, onChange }: { value: AccountSortId; onChange: (sort: AccountSortId) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" aria-label="Sort accounts" />}>
        <ArrowUpDownIcon data-icon="inline-start" />
        <span className={labelClass}>Sort</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => isAccountSortId(next) && onChange(next)}>
          {ACCOUNT_SORTS.map((sort) => (
            <DropdownMenuRadioItem key={sort.id} value={sort.id}>
              {sort.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------- Filters ----------

export function FiltersButton({
  accounts,
  applied,
  onApply,
}: {
  accounts: readonly FilterAccount[];
  applied: ReadonlySet<string>;
  onApply: (selected: Set<string>) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" aria-label={applied.size > 0 ? `Filters, ${filterCountLabel(applied.size)}` : "Filters"} onClick={() => setOpen(true)}>
        <ListFilterIcon data-icon="inline-start" />
        <span className={labelClass}>Filters</span>
        {applied.size > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">{applied.size}</span>}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Filters</DialogTitle>
            <DialogDescription>Choose which accounts the page, its summary and the net worth chart show.</DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so the draft always starts from what is applied. */}
          {open && (
            <FiltersForm
              accounts={accounts}
              applied={applied}
              onCancel={() => setOpen(false)}
              onApply={(selected) => {
                onApply(selected);
                setOpen(false);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FiltersForm({
  accounts,
  applied,
  onCancel,
  onApply,
}: {
  accounts: readonly FilterAccount[];
  applied: ReadonlySet<string>;
  onCancel: () => void;
  onApply: (selected: Set<string>) => void;
}) {
  // Nothing changes until Apply: the draft is separate from what the page uses.
  const [draft, setDraft] = useState<ReadonlySet<string>>(() => new Set(applied));
  const [search, setSearch] = useState("");
  const tree = buildFilterTree(accounts, search);

  return (
    <div className="flex flex-col gap-3">
      <Input type="search" aria-label="Search accounts" placeholder="Search accounts" value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="max-h-[50vh] overflow-y-auto rounded-lg border p-2">
        {tree.children.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No accounts match.</p>
        ) : (
          <TreeRow node={tree} depth={0} draft={draft} onToggle={(node) => setDraft((current) => toggleNode(node, current))} />
        )}
      </div>
      <DialogFooter className="items-center sm:justify-between">
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {filterCountLabel(draft.size)}
        </span>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setDraft(new Set())} disabled={draft.size === 0}>
            Clear
          </Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" onClick={() => onApply(new Set(draft))}>
            Apply
          </Button>
        </div>
      </DialogFooter>
    </div>
  );
}

function TreeRow({
  node,
  depth,
  draft,
  onToggle,
}: {
  node: FilterNode;
  depth: number;
  draft: ReadonlySet<string>;
  onToggle: (node: FilterNode) => void;
}) {
  const state = checkState(node, draft);
  return (
    <div>
      <label className="flex cursor-pointer items-center gap-2 rounded-md py-1.5 pr-1 hover:bg-muted/60" style={{ paddingLeft: `${depth * 20 + 4}px` }}>
        <Checkbox aria-label={node.label} checked={state === "checked"} indeterminate={state === "indeterminate"} onCheckedChange={() => onToggle(node)} />
        <span className={node.kind === "account" ? "min-w-0 flex-1 truncate text-sm" : "min-w-0 flex-1 truncate text-sm font-medium"}>{node.label}</span>
        {node.detail && <span className="shrink-0 text-xs text-muted-foreground">{node.detail}</span>}
      </label>
      {node.children.map((child) => (
        <TreeRow key={child.key} node={child} depth={depth + 1} draft={draft} onToggle={onToggle} />
      ))}
    </div>
  );
}

// ---------- Refresh all ----------

/** Syncs every linked bank (`bank.syncAll`), then reloads the page's data. */
export function RefreshAllButton() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const status = useQuery(trpc.bank.status.queryOptions());
  const banks = useQuery(trpc.bank.list.queryOptions());
  const sync = useMutation(
    trpc.bank.syncAll.mutationOptions({
      onSuccess: ({ results }) => {
        refresh();
        const failed = results.filter((result) => !result.ok).length;
        const noun = (count: number) => (count === 1 ? "bank" : "banks");
        if (failed === 0) toast.success(`Synced ${results.length} ${noun(results.length)}`);
        else toast.error(`${failed} of ${results.length} ${noun(results.length)} failed: sign in again on Settings`);
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  const loading = status.isPending || banks.isPending;
  const configured = status.data?.configured ?? false;
  const noBanks = (banks.data?.length ?? 0) === 0;
  const reason = loading ? "Checking your linked banks…" : configured && noBanks ? "No linked banks to refresh. Link one in Settings." : undefined;

  function onClick() {
    if (!configured) {
      toast.info("Bank sync isn't set up on this server.");
      return;
    }
    sync.mutate();
  }

  // Demo users can't connect banks, so there is nothing to refresh.
  if (status.data?.demo) return null;

  return (
    <Button variant="outline" aria-label="Refresh all banks" title={reason ?? "Sync every linked bank"} disabled={!!reason || sync.isPending} onClick={onClick}>
      {sync.isPending ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
      <span className={labelClass}>{sync.isPending ? "Refreshing…" : "Refresh all"}</span>
    </Button>
  );
}
