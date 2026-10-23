"use client";

import { type DashboardLayoutItem, type DashboardWidgetId, splitColumns, visibleWidgets } from "@budget/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutGridIcon } from "lucide-react";
import { type ComponentType, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTRPC } from "@/trpc/react";

import { BudgetWidget } from "./budget-widget";
import { CustomizeDialog } from "./customize-dialog";
import { GettingStartedWidget } from "./getting-started-widget";
import { GoalsWidget } from "./goals-widget";
import { InvestmentsWidget } from "./investments-widget";
import { NetWorthWidget } from "./net-worth-widget";
import { RecurringWidget } from "./recurring-widget";
import { SpendingTrendWidget } from "./spending-trend-widget";
import { TransactionsWidget } from "./transactions-widget";
import { WeeklyRecapWidget } from "./weekly-recap-widget";

const WIDGETS: Record<DashboardWidgetId, ComponentType> = {
  transactions: TransactionsWidget,
  weekly_recap: WeeklyRecapWidget,
  budget: BudgetWidget,
  investments: InvestmentsWidget,
  goals: GoalsWidget,
  recurring: RecurringWidget,
  spending_trend: SpendingTrendWidget,
  net_worth: NetWorthWidget,
  getting_started: GettingStartedWidget,
};

/**
 * The dashboard: the widgets the person turned on, in their order, in two columns on wide screens (the first half of
 * the order on the left, the rest on the right) and one column on a phone. The layout is remembered on the server.
 */
export function DashboardView({ firstName }: { firstName: string }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const layoutKey = trpc.dashboard.layout.queryKey();
  const { data: layout, isError } = useQuery(trpc.dashboard.layout.queryOptions());
  const [customizing, setCustomizing] = useState(false);

  const save = useMutation(
    trpc.dashboard.saveLayout.mutationOptions({
      // If the server refuses the change, go back to what it has.
      onError: (error) => {
        toast.error(error.message || "Couldn't save your dashboard layout.");
        void queryClient.invalidateQueries({ queryKey: layoutKey });
      },
    }),
  );

  /** Applies a change to the latest layout, shows it at once and saves it. Reading the cache each time keeps quick successive changes from overwriting each other. */
  const change = (update: (layout: DashboardLayoutItem[]) => DashboardLayoutItem[]) => {
    const next = update(queryClient.getQueryData<DashboardLayoutItem[]>(layoutKey) ?? layout ?? []);
    void queryClient.cancelQueries({ queryKey: layoutKey });
    queryClient.setQueryData(layoutKey, next);
    save.mutate({ layout: next });
  };
  const ids = layout ? visibleWidgets(layout) : [];
  const [left, right] = splitColumns(ids);

  return (
    <>
      <PageHeader title={`Hi, ${firstName}`} description="Here's where your money stands.">
        <Button variant="outline" onClick={() => setCustomizing(true)} disabled={!layout}>
          <LayoutGridIcon data-icon="inline-start" />
          Customize
        </Button>
      </PageHeader>

      {isError ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your dashboard. Try refreshing the page.</p>
      ) : !layout ? (
        <DashboardSkeleton />
      ) : ids.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="max-w-sm text-sm text-muted-foreground">Every widget is hidden. Choose what you want to see on your dashboard.</p>
            <Button onClick={() => setCustomizing(true)}>Customize dashboard</Button>
          </CardContent>
        </Card>
      ) : (
        // Stacked, the left column and then the right one are the chosen order, which is what a phone shows.
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {[left, right].map((column, i) => (
            <div key={i} className="flex min-w-0 flex-col gap-4 empty:hidden">
              {column.map((id) => {
                const Widget = WIDGETS[id];
                return <Widget key={id} />;
              })}
            </div>
          ))}
        </div>
      )}

      {layout && <CustomizeDialog open={customizing} onOpenChange={setCustomizing} layout={layout} onChange={change} />}
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {[0, 1].map((column) => (
        <div key={column} className="flex flex-col gap-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-48" />
        </div>
      ))}
    </div>
  );
}
