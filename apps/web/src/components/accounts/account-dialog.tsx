"use client";

import type { RouterOutputs } from "@budget/api";
import {
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPES,
  type AccountType,
  formatCentsForInput,
  isLiability,
  parseAmountToCents,
  startingBalanceToEntered,
  startingBalanceToStored,
} from "@budget/core";
import { accountInput } from "@budget/validators";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

export type AccountRow = RouterOutputs["account"]["list"]["items"][number];

const typeItems = ACCOUNT_TYPES.map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] }));

/** Pass `account` to edit; omit it to create. The form mounts only while the dialog is open. */
export function AccountDialog({
  open,
  onOpenChange,
  account,
  defaultType,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: AccountRow;
  /** The type preselected when creating (the tab the person is on). */
  defaultType?: AccountType;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{account ? "Edit account" : "Add account"}</DialogTitle>
          <DialogDescription>
            {account ? "Update this account's details." : "Add a bank account, card, loan, investment or property."}
          </DialogDescription>
        </DialogHeader>
        <AccountForm account={account} defaultType={defaultType} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function AccountForm({ account, defaultType, onDone }: { account?: AccountRow; defaultType?: AccountType; onDone: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [type, setType] = useState<AccountType>(account?.type ?? defaultType ?? "checking");
  const [error, setError] = useState<string | null>(null);

  const onSuccess = () => {
    refresh();
    toast.success(account ? "Account updated" : "Account added");
    onDone();
  };
  const create = useMutation(trpc.account.create.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const update = useMutation(trpc.account.update.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const pending = create.isPending || update.isPending;

  const liability = isLiability(type);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);

    const balanceText = String(form.get("balance") ?? "").trim();
    const entered = balanceText === "" ? 0 : parseAmountToCents(balanceText);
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
      <div className="flex flex-col gap-2">
        <Label htmlFor="account-institution">Institution (optional)</Label>
        <Input id="account-institution" name="institution" defaultValue={account?.institution ?? ""} placeholder="e.g. Chase" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="account-balance">
          {liability ? "Starting amount owed" : type === "real_estate" ? "Estimated value" : "Starting balance"}
        </Label>
        <Input
          id="account-balance"
          name="balance"
          inputMode="decimal"
          defaultValue={account ? formatCentsForInput(startingBalanceToEntered(account.type, account.openingBalanceCents)) : ""}
          placeholder="0.00"
        />
        <p className="text-xs text-muted-foreground">
          {liability
            ? "What you owed before your first transaction. Enter it as a positive number."
            : type === "real_estate"
              ? "What the property is worth today. Adjust it with a transaction when the value changes."
              : "The balance before your first transaction. Transactions you add change it from here."}
        </p>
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
