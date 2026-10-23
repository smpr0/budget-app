"use client";

import { formatCents, formatDateString } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { Money } from "@/components/money";
import { useTRPC } from "@/trpc/react";

import { Change, WidgetCard, WidgetEmpty, WidgetError, WidgetSkeleton } from "./widget-card";

const TITLE = "Your weekly recap";

/** "Oct 11 – Oct 17" from two dates. */
const weekLabel = (from: string, to: string) => `${formatDateString(from).replace(/, \d{4}$/, "")} – ${formatDateString(to).replace(/, \d{4}$/, "")}`;

export function WeeklyRecapWidget() {
  const trpc = useTRPC();
  const { data, isPending, isError } = useQuery(trpc.dashboard.weeklyRecap.queryOptions());

  if (isError) return <WidgetError title={TITLE} />;
  if (isPending) return <WidgetSkeleton title={TITLE} height={200} />;

  return (
    <WidgetCard title={TITLE} summary={weekLabel(data.from, data.to)}>
      {!data.hasData ? (
        <WidgetEmpty>
          Add an account to see how your net worth and spending changed last week.{" "}
          <Link href="/accounts" className="underline underline-offset-4">
            Add an account
          </Link>
        </WidgetEmpty>
      ) : (
        <>
          <dl className="flex flex-col divide-y">
            <Row label="Net worth" value={<Money cents={data.netWorthCents} className="font-medium" />}>
              <Change cents={data.netWorthChangeCents} suffix="last week" />
            </Row>
            <Row label="Spending" value={<Money cents={data.spentCents} className="font-medium" />}>
              <Change cents={data.spentCents - data.previousSpentCents} goodWhenUp={false} suffix={`vs ${formatCents(data.previousSpentCents)} the week before`} />
            </Row>
            <Row label="Income" value={<Money cents={data.incomeCents} className="font-medium" />} />
          </dl>

          <div className="flex flex-col gap-2 border-t pt-3">
            <h3 className="text-sm font-medium">Coming up in the next 7 days</h3>
            {data.upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">No bills or paychecks are due.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {data.upcoming.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">
                      {item.merchant} <span className="text-xs text-muted-foreground">· {formatDateString(item.nextDate).replace(/, \d{4}$/, "")}</span>
                    </span>
                    <Money cents={item.kind === "income" ? item.amountCents : -item.amountCents} signed className="shrink-0" />
                  </li>
                ))}
              </ul>
            )}
            <Link href="/recurring" className="self-start text-xs text-muted-foreground underline-offset-4 hover:underline">
              All recurring items
            </Link>
          </div>
        </>
      )}
    </WidgetCard>
  );
}

function Row({ label, value, children }: { label: string; value: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5 first:pt-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="flex flex-col items-end gap-0.5 text-right">
        {value}
        {children}
      </dd>
    </div>
  );
}
