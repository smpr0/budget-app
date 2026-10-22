import { formatCents } from "@budget/core";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { ErrorText, PrimaryButton } from "@/components/ui";

/** Page title used at the top of each tab. */
export function Title({ children }: { children: ReactNode }) {
  return <Text className="mt-2 text-3xl font-bold text-neutral-900 dark:text-neutral-50">{children}</Text>;
}

/** A "‹ Back" link for screens that were opened from another one (they have no header of their own). */
export function BackLink({ label = "Back" }: { label?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${label}`} onPress={() => router.back()} hitSlop={10} className="self-start py-1">
      <Text className="text-base font-medium text-blue-700 dark:text-blue-400">‹ {label}</Text>
    </Pressable>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return (
    <View className="gap-3 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text className="text-sm text-neutral-500 dark:text-neutral-400">{children}</Text>;
}

/** An amount in dollars. With `tone`, money in is blue; money out stays in the normal ink (the minus sign says it). */
export function Money({
  cents,
  tone = false,
  className = "",
}: {
  cents: number;
  tone?: boolean;
  className?: string;
}) {
  const color = !tone
    ? "text-neutral-900 dark:text-neutral-50"
    : cents < 0
      ? "text-neutral-900 dark:text-neutral-50"
      : "text-blue-700 dark:text-blue-400";
  return <Text className={`${color} ${className}`}>{formatCents(cents)}</Text>;
}

/** A label above a value, used for the summary tiles. */
export function Stat({ label, cents, tone }: { label: string; cents: number; tone?: boolean }) {
  return (
    <View className="flex-1 gap-1">
      <Muted>{label}</Muted>
      <Money cents={cents} tone={tone} className="text-lg font-semibold" />
    </View>
  );
}

/** A horizontal bar: `percent` (0 to 100) of the track is filled. `color` is a background class such as `bg-orange-500`. */
export function Bar({ percent, color }: { percent: number; color: string }) {
  return (
    <View className="h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
      <View className={`h-2 rounded-full ${color}`} style={{ width: `${percent}%` }} />
    </View>
  );
}

/** Loading spinner, error with a retry button, or the content. */
export function QueryState({
  query,
  children,
  what,
}: {
  query: { isPending: boolean; isError: boolean; isRefetching: boolean; refetch: () => unknown };
  children: ReactNode;
  what: string;
}) {
  if (query.isPending) {
    return (
      <View className="items-center py-10" accessibilityLabel={`Loading ${what}`}>
        <ActivityIndicator />
      </View>
    );
  }
  if (query.isError) {
    return (
      <View className="gap-3">
        <ErrorText>Couldn&apos;t load {what}. Check that your computer&apos;s server is running.</ErrorText>
        <PrimaryButton title="Try again" onPress={() => query.refetch()} pending={query.isRefetching} />
      </View>
    );
  }
  return <>{children}</>;
}
