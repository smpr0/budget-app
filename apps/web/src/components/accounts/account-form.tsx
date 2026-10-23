"use client";

import type { RouterOutputs } from "@budget/api";
import {
  ACCOUNT_TYPE_LABELS,
  type AccountType,
  balanceFieldText,
  formatCentsForInput,
  MANUAL_ACCOUNT_TYPES,
  parseAmountToCents,
  startingBalanceToEntered,
  startingBalanceToStored,
} from "@budget/core";
import { accountInput } from "@budget/validators";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

export type AccountRow = RouterOutputs["account"]["list"]["items"][number];

/**
 * Pass `account` to edit; omit it to create. `typeChoices` limits which types can be picked: one choice hides the Type
 * field (the kind was already chosen), several show only those.
 */
export function AccountForm({
  account,
  defaultType,
  typeChoices,
  onDone,
}: {
  account?: AccountRow;
  defaultType?: AccountType;
  typeChoices?: readonly AccountType[];
  onDone: () => void;
}) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  // Company equity accounts are made (and valued) by the equity form, so the type list never offers it; an existing one
  // keeps its own type.
  const choices =
    typeChoices && typeChoices.length > 0 ? typeChoices : account?.type === "company_equity" ? (["company_equity"] as const) : MANUAL_ACCOUNT_TYPES;
  const [type, setType] = useState<AccountType>(account?.type ?? defaultType ?? choices[0] ?? "checking");
  const [error, setError] = useState<string | null>(null);

  const onSuccess = () => {
    refresh();
    toast.success(account ? "Account updated" : "Account added");
    onDone();
  };
  const create = useMutation(trpc.account.create.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const update = useMutation(trpc.account.update.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const pending = create.isPending || update.isPending;

  const typeItems = choices.map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] }));
  const balanceText = balanceFieldText(type);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);

    const enteredText = String(form.get("balance") ?? "").trim();
    const entered = enteredText === "" ? 0 : parseAmountToCents(enteredText);
    if (entered === null) {
      setError("Enter the balance as a number, like 1250.00");
      return;
    }

    let creditLimitCents: number | null | undefined;
    if (type === "credit_card") {
      const limitText = String(form.get("creditLimit") ?? "").trim();
      creditLimitCents = limitText === "" ? null : parseAmountToCents(limitText);
      if (limitText !== "" && creditLimitCents === null) {
        setError("Enter the credit limit as a number, like 5000");
        return;
      }
    }

    const parsed = accountInput.safeParse({
      name: form.get("name"),
      type,
      institution: form.get("institution"),
      openingBalanceCents: startingBalanceToStored(type, entered),
      creditLimitCents,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
      return;
    }

    if (account) update.mutate({ id: account.id, ...parsed.data });
    else create.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="account-name">Name</Label>
        <Input id="account-name" name="name" defaultValue={account?.name} placeholder="e.g. Everyday checking" required autoFocus />
      </div>
      {choices.length > 1 && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="account-type">Type</Label>
          <Select items={typeItems} value={type} onValueChange={(value) => value && setType(value as AccountType)}>
            <SelectTrigger id="account-type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {typeItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="account-institution">Institution (optional)</Label>
        <Input id="account-institution" name="institution" defaultValue={account?.institution ?? ""} placeholder="e.g. Chase" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="account-balance">{balanceText.label}</Label>
        <Input
          id="account-balance"
          name="balance"
          inputMode="decimal"
          defaultValue={account ? formatCentsForInput(startingBalanceToEntered(account.type, account.openingBalanceCents)) : ""}
          placeholder="0.00"
        />
        <p className="text-xs text-muted-foreground">{balanceText.help}</p>
      </div>
      {type === "credit_card" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="account-credit-limit">Credit limit (optional)</Label>
          <Input
            id="account-credit-limit"
            name="creditLimit"
            inputMode="decimal"
            defaultValue={account?.creditLimitCents != null ? formatCentsForInput(account.creditLimitCents) : ""}
            placeholder="e.g. 5000.00"
          />
          <p className="text-xs text-muted-foreground">Used to show how much of your limit you use.</p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : account ? "Save changes" : "Add account"}
        </Button>
      </DialogFooter>
    </form>
  );
}
