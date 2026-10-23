import type { RouterOutputs } from "@budget/api";
import { barPercent, formatCents, formatDateString, goalStandingLabel } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { Text, View } from "react-native";

import { BackLink, Bar, Card, Money, Muted, QueryState, SectionTitle, Title } from "@/components/data";
import { Screen } from "@/components/ui";
import { useTRPC } from "@/lib/trpc";

type Goal = RouterOutputs["goal"]["list"][number];

function GoalCard({ goal }: { goal: Goal }) {
  const label = goalStandingLabel(goal);
  const worrying = goal.standing === "behind" || goal.standing === "overdue";
  const reached = goal.targetCents !== null && goal.progressCents >= goal.targetCents;

  return (
    <Card>
      <View className="gap-1">
        <Text className="text-lg font-semibold text-foreground dark:text-dark-foreground">{goal.name}</Text>
        {label ? (
          <Text className={`text-sm font-medium ${worrying ? "text-red-700 dark:text-red-400" : "text-muted-foreground dark:text-dark-muted-foreground"}`}>
            {label}
            {goal.targetDate ? ` · by ${formatDateString(goal.targetDate)}` : ""}
          </Text>
        ) : null}
      </View>
      <View className="flex-row items-baseline justify-between gap-3">
        <Money cents={goal.progressCents} className="text-2xl font-bold" />
        <Muted>{goal.targetCents === null ? "Open-ended savings" : `of ${formatCents(goal.targetCents)}`}</Muted>
      </View>
      {goal.targetCents !== null && <Bar percent={barPercent(goal.progressCents, goal.targetCents)} color={reached ? "bg-success dark:bg-dark-success" : "bg-primary dark:bg-dark-primary"} />}
      {goal.targetCents !== null && <Muted>{Math.min(100, Math.round((goal.progressCents / goal.targetCents) * 100))}% of the way there</Muted>}

      {goal.status === "active" ? (
        <View className="gap-1 border-t border-border pt-3 dark:border-dark-border">
          <Text className="text-base text-foreground dark:text-dark-foreground">
            {goal.plannedMonthlyCents != null
              ? `${formatCents(goal.plannedMonthlyCents)} a month planned`
              : goal.neededCents != null
                ? `${formatCents(goal.neededCents)} a month needed`
                : "No monthly amount needed"}
          </Text>
          {goal.plannedMonthlyCents != null && goal.neededCents != null ? <Muted>{formatCents(goal.neededCents)} needed to hit the date</Muted> : null}
          <Muted>
            {goal.averageMonthlyCents === null
              ? "No linked account to measure a pace"
              : goal.projectedDate
                ? `At your recent pace: done ${formatDateString(goal.projectedDate)}`
                : "Not growing lately"}
          </Muted>
        </View>
      ) : null}

      {goal.links.length > 0 || goal.manualCents > 0 ? (
        <View className="gap-1 border-t border-border pt-3 dark:border-dark-border">
          {goal.links.map((link) => (
            <View key={link.accountId} className="flex-row justify-between gap-3">
              <Muted>
                {link.accountName} · {link.shareBps / 100}%
              </Muted>
              <Muted>{formatCents(link.contributionCents)}</Muted>
            </View>
          ))}
          {goal.manualCents > 0 ? (
            <View className="flex-row justify-between gap-3">
              <Muted>Saved separately</Muted>
              <Muted>{formatCents(goal.manualCents)}</Muted>
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

export default function GoalsScreen() {
  const trpc = useTRPC();
  const list = useQuery(trpc.goal.list.queryOptions());
  const goals = list.data ?? [];
  const active = goals.filter((goal) => goal.status === "active");
  const completed = goals.filter((goal) => goal.status === "completed");

  return (
    <Screen edges={["top"]} onRefresh={() => list.refetch()} refreshing={list.isRefetching}>
      <BackLink label="More" />
      <Title>Goals</Title>
      <QueryState query={list} what="your goals">
        {goals.length === 0 ? (
          <Card>
            <Muted>No goals yet. Create one on the web app: a target, a date, and the accounts you save in.</Muted>
          </Card>
        ) : (
          <>
            {active.map((goal) => (
              <GoalCard key={goal.id} goal={goal} />
            ))}
            {completed.length > 0 ? <SectionTitle>Completed</SectionTitle> : null}
            {completed.map((goal) => (
              <GoalCard key={goal.id} goal={goal} />
            ))}
            <Muted>Creating, editing, completing and archiving goals are on the web app.</Muted>
          </>
        )}
      </QueryState>
    </Screen>
  );
}
