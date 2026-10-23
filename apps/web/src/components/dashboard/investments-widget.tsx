"use client";

import { formatCents } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { InfoIcon } from "lucide-react";
import Link from "next/link";

import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { Money } from "@/components/money";
import { useTRPC } from "@/trpc/react";

import { WidgetCard, WidgetEmpty, WidgetError, WidgetSkeleton } from "./widget-card";

const TITLE = "Investments";
const MAX_ROWS = 5;

/**
 * Balances of the investment accounts. There are no holdings or prices in the app yet, so there is no daily change
 * and no top movers: the widget says so instead of showing made-up numbers.
 */
export function InvestmentsWidget() {
  const trpc = useTRPC();
  const { data, isPending, isError } = useQuery(trpc.dashboard.investments.queryOptions());

  if (isError) return <WidgetError title={TITLE} />;
  if (isPending) return <WidgetSkeleton title={TITLE} height={180} />;

  const shown = data.accounts.slice(0, MAX_ROWS);
  const more = data.accounts.length - shown.length;

  return (
    <WidgetCard
      title={data.accounts.length > 0 ? `${formatCents(data.totalCents)} investments` : TITLE}
      summary={data.accounts.length > 0 ? `Across ${data.accounts.length} ${data.accounts.length === 1 ? "account" : "accounts"}` : undefined}
    >
      <HiddenAccountsNote count={data.hiddenAccountCount} />
      {data.accounts.length === 0 ? (
        <WidgetEmpty>
          No investment accounts yet.{" "}
          <Link href="/accounts" className="underline underline-offset-4">
            Add one
          </Link>{" "}
          with the type &ldquo;Investment&rdquo;.
        </WidgetEmpty>
      ) : (
        <ul className="flex flex-col divide-y">
          {shown.map((account) => (
            <li key={account.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{account.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {data.totalCents > 0 ? `${Math.round((account.balanceCents / data.totalCents) * 100)}% of your investments` : "Investment account"}
                </span>
              </div>
              <Money cents={account.balanceCents} className="font-medium" />
            </li>
          ))}
          {more > 0 && (
            <li className="pt-2.5 text-xs text-muted-foreground">
              <Link href="/accounts" className="underline-offset-4 hover:underline">
                + {more} more {more === 1 ? "account" : "accounts"}
              </Link>
            </li>
          )}
        </ul>
      )}
      <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
        <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        <span>Holdings and prices aren&apos;t tracked yet, so today&apos;s change and top movers aren&apos;t available. These are your account balances.</span>
      </p>
    </WidgetCard>
  );
}
