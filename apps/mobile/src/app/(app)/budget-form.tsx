import { formatCentsForInput, formatMonth } from "@budget/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Switch, Text, View } from "react-native";

import { Muted, Title } from "@/components/data";
import { ErrorText, PrimaryButton, Screen, TextField } from "@/components/ui";
import { buildBudgetInput } from "@/lib/forms";
import { useTRPC } from "@/lib/trpc";

/** Set one category's budget from `month` onward. `budgetCents` and `rollover` carry the current values. */
export default function BudgetFormScreen() {
  const params = useLocalSearchParams<{
    categoryId: string;
    name?: string;
    month: string;
    budgetCents?: string;
    rollover?: string;
    setThisMonth?: string;
  }>();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState(params.budgetCents ? formatCentsForInput(Number(params.budgetCents)) : "");
  const [rollover, setRollover] = useState(params.rollover === "1");
  const [error, setError] = useState<string | null>(null);

  const handlers = {
    onSuccess: () => {
      void queryClient.invalidateQueries();
      router.back();
    },
    onError: (e: { message: string }) => setError(e.message),
  };
  const set = useMutation(trpc.budget.set.mutationOptions(handlers));
  const clear = useMutation(trpc.budget.clear.mutationOptions(handlers));

  function submit() {
    setError(null);
    const result = buildBudgetInput({ categoryId: params.categoryId, month: params.month, amount, rollover });
    if (!result.ok) return setError(result.error);
    set.mutate(result.value);
  }

  return (
    <Screen>
      <Title>{params.name ? `${params.name} budget` : "Budget"}</Title>
      <Muted>Applies from {formatMonth(params.month)} onward, until you change it in a later month.</Muted>

      <TextField label="Monthly budget" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />

      <View className="flex-row items-center justify-between gap-4">
        <View className="flex-1">
          <Text className="text-base text-foreground dark:text-dark-foreground">Roll over</Text>
          <Muted>Carry what&apos;s left (or overspent) into the next month.</Muted>
        </View>
        <Switch accessibilityLabel="Roll over" value={rollover} onValueChange={setRollover} />
      </View>

      {error ? <ErrorText>{error}</ErrorText> : null}
      <PrimaryButton title="Save" onPress={submit} pending={set.isPending} />
      {params.setThisMonth === "1" ? (
        <PrimaryButton
          title="Undo this month's change"
          onPress={() => clear.mutate({ categoryId: params.categoryId, month: params.month })}
          pending={clear.isPending}
          secondary
        />
      ) : null}
      <PrimaryButton title="Cancel" onPress={() => router.back()} pending={set.isPending || clear.isPending} secondary />
    </Screen>
  );
}
