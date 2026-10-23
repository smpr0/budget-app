"use client";

import {
  addMonths,
  countRecurringFilters,
  EMPTY_RECURRING_FILTERS,
  formatMonth,
  matchesRecurringFilters,
  RECURRING_GROUP_BY,
  RECURRING_GROUP_BY_LABELS,
  summarizeMonth,
  type RecurringFilterState,
  type RecurringGroupBy,
} from "@budget/core";
import { skipToken, useMutation, useQuery } from "@tanstack/react-query";
import { CalendarIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ListIcon, SettingsIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCurrentMonth } from "@/lib/use-current-month";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import { AllRecurring } from "./all-recurring";
import { FoundForYou } from "./found-for-you";
import { AddRecurringDialog, MerchantSearchDialog, type MerchantPick } from "./manage-dialogs";
import { MonthCalendar } from "./month-calendar";
import { MonthList, SummaryStrip } from "./month-list";
import { RecurringDialog, type RecurringDefaults, type RecurringRow } from "./recurring-dialog";
import { RecurringFilters } from "./recurring-filters";
import { useRecurringActions } from "./use-recurring-actions";

type Tab = "monthly" | "all";
type Mode = "list" | "calendar";

export function RecurringView() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const currentMonth = useCurrentMonth();
  const [tab, setTab] = useState<Tab>("monthly");
  const [mode, setMode] = useState<Mode>("list");
  const [pickedMonth, setMonth] = useState<string | null>(null);
  const month = pickedMonth ?? currentMonth;
  const [groupBy, setGroupBy] = useState<RecurringGroupBy>("status");
  const [filters, setFilters] = useState<RecurringFilterState>(EMPTY_RECURRING_FILTERS);

  const monthQuery = useQuery(trpc.recurring.month.queryOptions(month ? { month } : skipToken));
  const listQuery = useQuery(trpc.recurring.list.queryOptions({ includeDismissed: true }));
  const items = useMemo(() => listQuery.data ?? [], [listQuery.data]);

  const [manage, setManage] = useState(false);
  const [searching, setSearching] = useState(false);
  const [form, setForm] = useState<{ open: boolean; id: number; item?: RecurringRow; defaults?: RecurringDefaults }>({ open: false, id: 0 });
  const [deleting, setDeleting] = useState<{ id: string; merchant: string } | null>(null);
  const { remove } = useRecurringActions();

  const scan = useMutation(trpc.recurring.scan.mutationOptions({ onSuccess: refresh }));
  const { mutate: runScan } = scan;
  // Look for new suggestions and move tracked bills forward whenever the page opens (quietly).
  const scanned = useRef(false);
  useEffect(() => {
    if (scanned.current) return;
    scanned.current = true;
    runScan();
  }, [runScan]);

  function findMerchants() {
    setManage(false);
    const id = toast.loading("Finding recurring merchants…", { description: "This may take a few minutes. Feel free to leave this page and come back later." });
    scan.mutate(undefined, {
      onSuccess: (result) =>
        toast.success(result.suggested === 0 ? "No new recurring merchants found" : `Found ${result.suggested} recurring ${result.suggested === 1 ? "merchant" : "merchants"}`, {
          id,
          description: result.suggested > 0 ? "They are under Found for you." : "",
        }),
      onError: (error) => toast.error(error.message, { id, description: "" }),
    });
  }

  const openForm = (patch: { item?: RecurringRow; defaults?: RecurringDefaults } = {}) => setForm((current) => ({ open: true, id: current.id + 1, ...patch }));
  const rowActions = {
    onEdit: (itemId: string) => {
      const item = items.find((i) => i.id === itemId);
      if (item) openForm({ item });
    },
    onDelete: (id: string, merchant: string) => setDeleting({ id, merchant }),
  };

  const filterCount = countRecurringFilters(filters);
  const monthData = useMemo(() => {
    const data = monthQuery.data;
    if (!data) return null;
    const rows = data.rows.filter((row) => matchesRecurringFilters(row, filters));
    return { ...data, rows, summary: summarizeMonth(rows) };
  }, [monthQuery.data, filters]);
  const shownItems = useMemo(() => items.filter((item) => matchesRecurringFilters(item, filters)), [items, filters]);
  const suggested = items.filter((item) => item.status === "suggested");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">Recurring</h1>
          <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
            <TabsList variant="line" aria-label="Recurring views">
              <TabsTrigger value="monthly">Monthly</TabsTrigger>
              <TabsTrigger value="all">All recurring</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="flex items-center gap-2">
          {tab === "all" && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" aria-label="Group by" />}>
                {RECURRING_GROUP_BY_LABELS[groupBy]}
                <ChevronDownIcon data-icon="inline-end" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup value={groupBy} onValueChange={(value) => setGroupBy(value as RecurringGroupBy)}>
                  {RECURRING_GROUP_BY.map((by) => (
                    <DropdownMenuRadioItem key={by} value={by} closeOnClick>
                      {RECURRING_GROUP_BY_LABELS[by]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <RecurringFilters value={filters} onApply={setFilters} />
          <Button onClick={() => setManage(true)}>
            <SettingsIcon data-icon="inline-start" />
            <span className="hidden sm:inline">Manage recurring</span>
            <span className="sm:hidden">Manage</span>
          </Button>
        </div>
      </div>

      {listQuery.isError || monthQuery.isError ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your recurring items. Try refreshing the page.</p>
      ) : (
        <>
          <FoundForYou items={suggested} />
          {tab === "monthly" ? (
            <>
              <Card className="flex-row flex-wrap items-center justify-between gap-3 px-4 py-3">
                <h2 className="text-lg font-semibold" aria-live="polite">
                  {month ? formatMonth(month) : <Skeleton className="h-6 w-36" />}
                </h2>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="icon" aria-label="Previous month" disabled={!month} onClick={() => month && setMonth(addMonths(month, -1))}>
                    <ChevronLeftIcon />
                  </Button>
                  <Button variant="outline" size="icon" aria-label="Next month" disabled={!month} onClick={() => month && setMonth(addMonths(month, 1))}>
                    <ChevronRightIcon />
                  </Button>
                  <Button variant="outline" disabled={!currentMonth} onClick={() => setMonth(null)}>
                    Today
                  </Button>
                  <div role="group" aria-label="View" className="inline-flex rounded-lg border p-0.5">
                    {(
                      [
                        ["list", "List", ListIcon],
                        ["calendar", "Calendar", CalendarIcon],
                      ] as const
                    ).map(([value, label, Icon]) => (
                      <Button key={value} variant={mode === value ? "secondary" : "ghost"} size="sm" aria-pressed={mode === value} onClick={() => setMode(value)}>
                        <Icon data-icon="inline-start" />
                        {label}
                      </Button>
                    ))}
                  </div>
                </div>
              </Card>
              {!monthData || !month ? (
                <div className="flex flex-col gap-3">
                  <Skeleton className="h-24" />
                  <Skeleton className="h-48" />
                </div>
              ) : (
                <>
                  {monthData.hiddenAccountCount > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {monthData.hiddenAccountCount} private account{monthData.hiddenAccountCount === 1 ? "" : "s"} hidden
                    </p>
                  )}
                  <SummaryStrip summary={monthData.summary} onAddIncome={() => openForm({ defaults: { kind: "income" } })} />
                  {mode === "list" ? <MonthList data={monthData} {...rowActions} /> : <MonthCalendar data={monthData} month={month} {...rowActions} />}
                  {filterCount > 0 && <p className="text-xs text-muted-foreground">Filters are on: totals cover only what matches.</p>}
                </>
              )}
            </>
          ) : listQuery.isPending || !monthQuery.data ? (
            <Skeleton className="h-48" />
          ) : (
            <AllRecurring items={shownItems} groupBy={groupBy} today={monthQuery.data.today} {...rowActions} />
          )}
        </>
      )}

      <AddRecurringDialog
        open={manage}
        onOpenChange={setManage}
        onManual={() => {
          setManage(false);
          openForm();
        }}
        onFind={findMerchants}
        onSearch={() => {
          setManage(false);
          setSearching(true);
        }}
        finding={scan.isPending}
      />
      <MerchantSearchDialog
        open={searching}
        onOpenChange={setSearching}
        onPick={(pick: MerchantPick) => {
          setSearching(false);
          openForm({ defaults: { merchant: pick.merchant, kind: pick.kind, amountCents: pick.amountCents, frequency: pick.frequency ?? "monthly", nextDate: pick.nextDate } });
        }}
      />
      <RecurringDialog key={form.id} open={form.open} onOpenChange={(open) => setForm((current) => ({ ...current, open }))} item={form.item} defaults={form.defaults} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.merchant ?? "this item"}?`}
        description="It is removed along with any paid or skipped marks. A regular charge like this may be suggested again; use Stop tracking to hide it for good."
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate({ id: deleting.id }, { onSuccess: () => setDeleting(null) })}
      />
    </>
  );
}
