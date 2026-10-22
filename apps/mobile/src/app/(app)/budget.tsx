import { addMonths, barPercent, formatCents, formatMonth, monthOf, toUtcDateString } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Bar, Card, Muted, QueryState, SectionTitle, Stat, Title } from "@/components/data";
import { Screen } from "@/components/ui";
import { useTRPC } from "@/lib/trpc";

function MonthButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      className="h-10 w-10 items-center justify-center rounded-full bg-neutral-200 active:bg-neutral-300 dark:bg-neutral-800 dark:active:bg-neutral-700"
    >
      <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">{label === "Previous month" ? "‹" : "›"}</Text>
    </Pressable>
  );
}

export default function BudgetScreen() {
  const trpc = useTRPC();
  const [month, setMonth] = useState(() => monthOf(toUtcDateString(new Date())));
  const budget = useQuery(trpc.budget.month.queryOptions({ month }));
  const data = budget.data;

  return (
    <Screen edges={["top"]} onRefresh={() => budget.refetch()} refreshing={budget.isRefetching}>
      <Title>Budget</Title>
      <View className="flex-row items-center justify-between">
        <MonthButton label="Previous month" onPress={() => setMonth(addMonths(month, -1))} />
        <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">{formatMonth(month)}</Text>
        <MonthButton label="Next month" onPress={() => setMonth(addMonths(month, 1))} />
      </View>

      <QueryState query={budget} what="your budget">
        {data ? (
          <>
            <Card>
              <View className="flex-row gap-4">
                <Stat label="Budgeted" cents={data.budgetedCents} />
                <Stat label="Spent" cents={data.spentCents} />
                <Stat label={data.remainingCents < 0 ? "Over" : "Left"} cents={Math.abs(data.remainingCents)} />
              </View>
              {data.unbudgetedSpentCents > 0 ? (
                <Muted>{formatCents(data.unbudgetedSpentCents)} spent in categories without a budget</Muted>
              ) : null}
            </Card>

            {data.groups.map((group) => {
              const budgeted = group.categories.filter((category) => category.progress);
              if (budgeted.length === 0) return null;
              return (
                <Card key={group.id}>
                  <SectionTitle>{group.name}</SectionTitle>
                  {budgeted.map(({ categoryId, name, progress }) => {
                    if (!progress) return null;
                    const over = progress.remainingCents < 0;
                    return (
                      <View key={categoryId} className="gap-1.5">
                        <View className="flex-row justify-between gap-3">
                          <Text className="flex-1 text-base text-neutral-900 dark:text-neutral-50" numberOfLines={1}>
                            {name}
                          </Text>
                          <Text className={`text-base font-medium ${over ? "text-red-700 dark:text-red-400" : "text-neutral-900 dark:text-neutral-50"}`}>
                            {over ? `${formatCents(-progress.remainingCents)} over` : `${formatCents(progress.remainingCents)} left`}
                          </Text>
                        </View>
                        <Bar
                          percent={barPercent(progress.spentCents, progress.availableCents)}
                          color={over ? "bg-red-600" : "bg-orange-500"}
                        />
                        <Muted>
                          {formatCents(progress.spentCents)} of {formatCents(progress.availableCents)}
                          {progress.rollover ? " · rollover on" : ""}
                        </Muted>
                      </View>
                    );
                  })}
                </Card>
              );
            })}

            {data.budgetedCents === 0 ? (
              <Card>
                <Muted>No budgets set for this month. Set them on the web app; editing here comes soon.</Muted>
              </Card>
            ) : null}
          </>
        ) : null}
      </QueryState>
    </Screen>
  );
}
