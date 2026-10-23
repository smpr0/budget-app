import { addMonths, barPercent, formatCents, formatDateString, monthOf, toUtcDateString } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { Text, View } from "react-native";

import { Bar, Card, Money, Muted, QueryState, SectionTitle, Stat, Title } from "@/components/data";
import { Screen } from "@/components/ui";
import { useTRPC } from "@/lib/trpc";

const TOP_CATEGORIES = 5;

export default function DashboardScreen() {
  const trpc = useTRPC();
  // "This month" is the UTC month, the same as the web dashboard.
  const month = monthOf(toUtcDateString(new Date()));
  const me = useQuery(trpc.user.me.queryOptions());
  const summary = useQuery(trpc.dashboard.summary.queryOptions());
  const netWorth = useQuery(trpc.report.netWorth.queryOptions({ from: addMonths(month, -11), to: month }));
  const spending = useQuery(trpc.report.spendingByCategory.queryOptions({ from: month, to: month }));

  const refreshing = summary.isRefetching || netWorth.isRefetching || spending.isRefetching;
  const refresh = () => Promise.all([summary.refetch(), netWorth.refetch(), spending.refetch()]);

  const firstPoint = netWorth.data?.points[0];
  const change = summary.data && firstPoint ? summary.data.netWorthCents - firstPoint.netWorthCents : null;
  const topSpending = spending.data?.items.slice(0, TOP_CATEGORIES) ?? [];
  const biggest = topSpending[0]?.spentCents ?? 0;

  return (
    <Screen edges={["top"]} onRefresh={refresh} refreshing={refreshing}>
      <Title>{me.data ? `Hi, ${me.data.name.split(" ")[0]}` : "Home"}</Title>

      <QueryState query={summary} what="your summary">
        {summary.data ? (
          <>
            <Card>
              <Muted>Net worth</Muted>
              <Money cents={summary.data.netWorthCents} className="text-3xl font-bold" />
              {change !== null && firstPoint ? (
                <Muted>
                  {change >= 0 ? "Up " : "Down "}
                  {formatCents(Math.abs(change))} in the last 12 months
                </Muted>
              ) : null}
              <View className="flex-row gap-4 border-t border-border pt-3 dark:border-dark-border">
                <Stat label="Assets" cents={summary.data.assetsCents} />
                <Stat label="Liabilities" cents={summary.data.liabilitiesCents} />
              </View>
            </Card>

            <Card>
              <SectionTitle>This month</SectionTitle>
              <View className="flex-row gap-4">
                <Stat label="Income" cents={summary.data.incomeCents} tone />
                <Stat label="Spent" cents={summary.data.spentCents} />
                <Stat label="Cash flow" cents={summary.data.cashFlowCents} tone />
              </View>
            </Card>

            <Card>
              <SectionTitle>Top spending</SectionTitle>
              {spending.isPending ? (
                <Muted>Loading…</Muted>
              ) : spending.isError ? (
                <Muted>Couldn&apos;t load spending.</Muted>
              ) : topSpending.length === 0 ? (
                <Muted>No spending yet this month.</Muted>
              ) : (
                topSpending.map((item) => (
                  <View key={item.categoryId ?? "uncategorized"} className="gap-1.5">
                    <View className="flex-row justify-between gap-3">
                      <Text className="flex-1 text-base text-foreground dark:text-dark-foreground" numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Money cents={item.spentCents} className="text-base font-medium" />
                    </View>
                    <Bar percent={barPercent(item.spentCents, biggest)} color="bg-spending dark:bg-dark-spending" />
                  </View>
                ))
              )}
            </Card>

            <Card>
              <SectionTitle>Recent activity</SectionTitle>
              {summary.data.recent.length === 0 ? (
                <Muted>No transactions yet. Add some on the web app.</Muted>
              ) : (
                summary.data.recent.map((tx) => (
                  <View key={tx.id} className="flex-row items-center justify-between gap-3">
                    <View className="flex-1">
                      <Text className="text-base text-foreground dark:text-dark-foreground" numberOfLines={1}>
                        {tx.merchant}
                      </Text>
                      <Muted>{formatDateString(tx.date)}</Muted>
                    </View>
                    <Money cents={tx.amountCents} tone className="text-base font-medium" />
                  </View>
                ))
              )}
            </Card>
          </>
        ) : null}
      </QueryState>
    </Screen>
  );
}
