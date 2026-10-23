import {
  ACCOUNT_TYPE_LABELS,
  MANUAL_ACCOUNT_TYPES,
  type AccountType,
  formatCentsForInput,
  isLiability,
  startingBalanceToEntered,
} from "@budget/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";

import { Muted, SectionTitle, Title } from "@/components/data";
import { Chip, ErrorText, PrimaryButton, Screen, TextField } from "@/components/ui";
import { buildAccountInput } from "@/lib/forms";
import { useTRPC } from "@/lib/trpc";

/** Add an account, or edit one when `id` is given (the other params carry its current values). */
export default function AccountFormScreen() {
  const params = useLocalSearchParams<{
    id?: string;
    name?: string;
    type?: string;
    institution?: string;
    openingBalanceCents?: string;
  }>();
  const editing = Boolean(params.id);
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const startType = (MANUAL_ACCOUNT_TYPES as readonly string[]).includes(params.type ?? "") ? (params.type as AccountType) : "checking";
  const [type, setType] = useState<AccountType>(startType);
  const [name, setName] = useState(params.name ?? "");
  const [institution, setInstitution] = useState(params.institution ?? "");
  const [balance, setBalance] = useState(
    params.openingBalanceCents ? formatCentsForInput(startingBalanceToEntered(startType, Number(params.openingBalanceCents))) : "",
  );
  const [error, setError] = useState<string | null>(null);

  const handlers = {
    onSuccess: () => {
      void queryClient.invalidateQueries();
      router.back();
    },
    onError: (e: { message: string }) => setError(e.message),
  };
  const create = useMutation(trpc.account.create.mutationOptions(handlers));
  const update = useMutation(trpc.account.update.mutationOptions(handlers));
  const remove = useMutation(trpc.account.delete.mutationOptions(handlers));

  function submit() {
    setError(null);
    const result = buildAccountInput({ name, type, institution, startingBalance: balance });
    if (!result.ok) return setError(result.error);
    if (params.id) update.mutate({ ...result.value, id: params.id });
    else create.mutate(result.value);
  }

  function confirmDelete() {
    Alert.alert(
      "Delete this account?",
      "Every transaction in it is deleted too. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => params.id && remove.mutate({ id: params.id }) },
      ],
    );
  }

  const saving = create.isPending || update.isPending;

  return (
    <Screen>
      <Title>{editing ? "Edit account" : "New account"}</Title>
      <TextField label="Name" value={name} onChangeText={setName} />

      <View className="gap-2">
        <SectionTitle>Type</SectionTitle>
        <View className="flex-row flex-wrap gap-2">
          {MANUAL_ACCOUNT_TYPES.map((value) => (
            <Chip key={value} label={ACCOUNT_TYPE_LABELS[value]} selected={type === value} onPress={() => setType(value)} />
          ))}
        </View>
      </View>

      <TextField label="Institution (optional)" value={institution} onChangeText={setInstitution} />
      <TextField
        label={isLiability(type) ? "Amount owed" : "Starting balance"}
        value={balance}
        onChangeText={setBalance}
        keyboardType="decimal-pad"
        placeholder="0.00"
      />
      {isLiability(type) ? <Muted>Enter what you owe as a positive number.</Muted> : null}

      {error ? <ErrorText>{error}</ErrorText> : null}
      <PrimaryButton title={editing ? "Save changes" : "Add account"} onPress={submit} pending={saving} />
      {editing ? <PrimaryButton title="Delete" onPress={confirmDelete} pending={remove.isPending} secondary /> : null}
      <PrimaryButton title="Cancel" onPress={() => router.back()} pending={saving || remove.isPending} secondary />
    </Screen>
  );
}
