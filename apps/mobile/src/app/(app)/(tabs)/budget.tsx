import { addMonths, barPercent, formatCents, formatMonth, monthOf, toUtcDateString } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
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
      className="h-10 w-10 items-center justify-center rounded-full bg-muted active:bg-neutral-300 dark:bg-dark-muted dark:active:bg-neutral-700"
    >
      <Text className="text-lg font-semibold text-foreground dark:text-dark-foreground">{label === "Previous month" ? "‹" : "›"}</Text>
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
        <Text className="text-lg font-semibold text-foreground dark:text-dark-foreground">{formatMonth(month)}</Text>
        <MonthButton label="Next month" onPress={() => setMonth(addMonths(month, 1))} />
      </View>

      <QueryState query={budget} what="your budget">
        {data ? (
          <>
            <Card>
              <View className="flex-row gap-4">
                <Stat label="Budgeted" cents={data.budgetedCents} />
                <Stat label="Spent" cents={data.spentCents} />
                {data.goalsCents > 0 ? <Stat label="Goals" cents={data.goalsCents} /> : null}
                <Stat label={data.leftCents < 0 ? "Over" : "Left"} cents={Math.abs(data.leftCents)} />
              </View>
              {data.unbudgetedSpentCents > 0 ? (
                <Muted>{formatCents(data.unbudgetedSpentCents)} spent in categories without a budget</Muted>
              ) : null}
            </Card>

            {data.flex?.budgeted ? (
              <Card>
                <SectionTitle>Flexible budget</SectionTitle>
                <View className="flex-row justify-between gap-3">
                  <Text className="text-base text-foreground dark:text-dark-foreground">One number for everything flexible</Text>
                  <Text className={`text-base font-medium ${data.flex.remainingCents < 0 ? "text-red-700 dark:text-red-400" : "text-foreground dark:text-dark-foreground"}`}>
                    {data.flex.remainingCents < 0 ? `${formatCents(-data.flex.remainingCents)} over` : `${formatCents(data.flex.remainingCents)} left`}
                  </Text>
                </View>
                <Bar percent={barPercent(data.flex.actualCents, data.flex.availableCents)} color={data.flex.remainingCents < 0 ? "bg-destructive dark:bg-dark-destructive" : "bg-primary dark:bg-dark-primary"} />
                <Muted>
                  {formatCents(data.flex.actualCents)} of {formatCents(data.flex.availableCents)} · change it on the web
                </Muted>
              </Card>
            ) : null}

            {data.goals.length > 0 ? (
              <Card>
                <SectionTitle>Set aside for goals</SectionTitle>
                {data.goals.map((line) => (
                  <View key={line.id} className="flex-row items-center justify-between gap-3">
                    <Text className="flex-1 text-base text-foreground dark:text-dark-foreground" numberOfLines={1}>
                      {line.name}
                    </Text>
                    <Text className="text-base font-medium text-foreground dark:text-dark-foreground">{formatCents(line.amountCents)} a month</Text>
                  </View>
                ))}
                <Pressable accessibilityRole="button" accessibilityLabel="Open goals" onPress={() => router.push("/goals")}>
                  <Text className="text-sm font-medium text-primary dark:text-dark-primary">See your goals</Text>
                </Pressable>
              </Card>
            ) : null}

            {data.groups.map((group) => (
              <Card key={group.id}>
                <SectionTitle>{group.name}</SectionTitle>
                {group.categories.map(({ categoryId, name, progress, setThisMonth, inFlexible, spentCents }) => {
                  const over = progress ? progress.remainingCents < 0 : false;
                  // With a flex budget (set up on the web), flexible categories share one number and have no budget of their own.
                  if (inFlexible) {
                    return (
                      <View key={categoryId} className="flex-row justify-between gap-3">
                        <Text className="flex-1 text-base text-foreground dark:text-dark-foreground" numberOfLines={1}>
                          {name}
                        </Text>
                        <Text className="text-base text-muted-foreground dark:text-dark-muted-foreground">{formatCents(spentCents)} · flexible</Text>
                      </View>
                    );
                  }
                  return (
                    <Pressable
                      key={categoryId}
                      accessibilityRole="button"
                      accessibilityLabel={progress ? `Edit ${name} budget` : `Set ${name} budget`}
                      onPress={() =>
                        router.push({
                          pathname: "/budget-form",
                          params: {
                            categoryId,
                            name,
                            month,
                            budgetCents: progress ? String(progress.budgetCents) : "",
                            rollover: progress?.rollover ? "1" : "0",
                            setThisMonth: setThisMonth ? "1" : "0",
                          },
                        })
                      }
                      className="gap-1.5 active:opacity-60"
                    >
                      <View className="flex-row justify-between gap-3">
                        <Text className="flex-1 text-base text-foreground dark:text-dark-foreground" numberOfLines={1}>
                          {name}
                        </Text>
                        {progress ? (
                          <Text className={`text-base font-medium ${over ? "text-red-700 dark:text-red-400" : "text-foreground dark:text-dark-foreground"}`}>
                            {over ? `${formatCents(-progress.remainingCents)} over` : `${formatCents(progress.remainingCents)} left`}
                          </Text>
                        ) : (
                          <Text className="text-base font-medium text-primary dark:text-dark-primary">Set budget</Text>
                        )}
                      </View>
                      {progress ? (
                        <>
                          <Bar
                            percent={barPercent(progress.spentCents, progress.availableCents)}
                            color={over ? "bg-destructive dark:bg-dark-destructive" : "bg-primary dark:bg-dark-primary"}
                          />
                          <Muted>
                            {formatCents(progress.spentCents)} of {formatCents(progress.availableCents)}
                            {progress.rollover ? " · rollover on" : ""}
                          </Muted>
                        </>
                      ) : null}
                    </Pressable>
                  );
                })}
              </Card>
            ))}

            {data.budgetedCents === 0 ? (
              <Card>
                <Muted>No budgets set for this month yet. Tap a category above to set one.</Muted>
              </Card>
            ) : null}
          </>
        ) : null}
      </QueryState>
    </Screen>
  );
}
