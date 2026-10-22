import { formatCentsForInput, toLocalDateString } from "@budget/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";

import { Muted, SectionTitle, Title } from "@/components/data";
import { Chip, ErrorText, PrimaryButton, Screen, TextField } from "@/components/ui";
import { buildTransactionInput } from "@/lib/forms";
import { useTRPC } from "@/lib/trpc";

/** Add a transaction, or edit one when `id` is given (the other params carry its current values). */
export default function TransactionFormScreen() {
  const params = useLocalSearchParams<{
    id?: string;
    accountId?: string;
    categoryId?: string;
    date?: string;
    amountCents?: string;
    merchant?: string;
    notes?: string;
  }>();
  const editing = Boolean(params.id);
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const accounts = useQuery(trpc.account.list.queryOptions());
  const categories = useQuery(trpc.category.list.queryOptions());

  const startCents = params.amountCents ? Number(params.amountCents) : null;
  const [kind, setKind] = useState<"expense" | "income">(startCents !== null && startCents > 0 ? "income" : "expense");
  const [amount, setAmount] = useState(startCents !== null ? formatCentsForInput(Math.abs(startCents)) : "");
  const [merchant, setMerchant] = useState(params.merchant ?? "");
  const [date, setDate] = useState(params.date ?? toLocalDateString(new Date()));
  const [notes, setNotes] = useState(params.notes ?? "");
  const [accountId, setAccountId] = useState<string | null>(params.accountId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(params.categoryId || null);
  const [error, setError] = useState<string | null>(null);

  // With a single account there is nothing to choose.
  const onlyAccount = accounts.data?.items.length === 1 ? accounts.data.items[0]!.id : null;
  const chosenAccount = accountId ?? onlyAccount;

  const done = () => {
    // Totals, balances and budgets all change when a transaction does.
    void queryClient.invalidateQueries();
    router.back();
  };
  const handlers = { onSuccess: done, onError: (e: { message: string }) => setError(e.message) };
  const create = useMutation(trpc.transaction.create.mutationOptions(handlers));
  const update = useMutation(trpc.transaction.update.mutationOptions(handlers));
  const remove = useMutation(trpc.transaction.delete.mutationOptions(handlers));

  function submit() {
    setError(null);
    const result = buildTransactionInput({ accountId: chosenAccount, categoryId, date, kind, amount, merchant, notes });
    if (!result.ok) return setError(result.error);
    if (params.id) update.mutate({ ...result.value, id: params.id });
    else create.mutate(result.value);
  }

  function confirmDelete() {
    Alert.alert("Delete this transaction?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => params.id && remove.mutate({ id: params.id }) },
    ]);
  }

  const saving = create.isPending || update.isPending;
  const busy = saving || remove.isPending;

  return (
    <Screen>
      <Title>{editing ? "Edit transaction" : "New transaction"}</Title>

      <View className="flex-row gap-2">
        <Chip label="Expense" selected={kind === "expense"} onPress={() => setKind("expense")} />
        <Chip label="Income" selected={kind === "income"} onPress={() => setKind("income")} />
      </View>

      <TextField label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
      <TextField label="Merchant or description" value={merchant} onChangeText={setMerchant} />
      <TextField
        label="Date (YYYY-MM-DD)"
        value={date}
        onChangeText={setDate}
        keyboardType="numbers-and-punctuation"
        autoCapitalize="none"
        autoCorrect={false}
      />

      {accounts.data && accounts.data.items.length > 1 ? (
        <View className="gap-2">
          <SectionTitle>Account</SectionTitle>
          <View className="flex-row flex-wrap gap-2">
            {accounts.data.items.map((account) => (
              <Chip key={account.id} label={account.name} selected={chosenAccount === account.id} onPress={() => setAccountId(account.id)} />
            ))}
          </View>
        </View>
      ) : accounts.data && accounts.data.items.length === 0 ? (
        <ErrorText>Add an account first (Accounts tab), then come back.</ErrorText>
      ) : null}

      <View className="gap-2">
        <SectionTitle>Category</SectionTitle>
        <View className="flex-row flex-wrap gap-2">
          <Chip label="None" selected={categoryId === null} onPress={() => setCategoryId(null)} />
          {categories.data
            ?.filter((group) => group.kind !== "transfer")
            .flatMap((group) => group.categories)
            .map((category) => (
              <Chip key={category.id} label={category.name} selected={categoryId === category.id} onPress={() => setCategoryId(category.id)} />
            ))}
        </View>
        {categoryId === null ? <Muted>Left empty, your rules may fill it in.</Muted> : null}
      </View>

      <TextField label="Notes (optional)" value={notes} onChangeText={setNotes} multiline />

      {error ? <ErrorText>{error}</ErrorText> : null}
      <PrimaryButton title={editing ? "Save changes" : "Add transaction"} onPress={submit} pending={saving} />
      {editing ? <PrimaryButton title="Delete" onPress={confirmDelete} pending={remove.isPending} secondary /> : null}
      <PrimaryButton title="Cancel" onPress={() => router.back()} pending={busy} secondary />
    </Screen>
  );
}
