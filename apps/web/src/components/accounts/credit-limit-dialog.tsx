"use client";

import { formatCentsForInput, parseAmountToCents } from "@budget/core";
import { creditLimitInput } from "@budget/validators";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

export type CreditLimitTarget = { id: string; name: string; creditLimitCents: number | null };

/** Set (or clear) a credit card's limit. The form mounts only while the dialog is open. */
export function CreditLimitDialog({ card, onClose }: { card: CreditLimitTarget | null; onClose: () => void }) {
  return (
    <Dialog open={card !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Credit limit</DialogTitle>
          <DialogDescription>
            {card ? `The most ${card.name} allows you to owe.` : ""} It is used to show how much of the limit you use.
          </DialogDescription>
        </DialogHeader>
        {card && <LimitForm key={card.id} card={card} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function LimitForm({ card, onDone }: { card: CreditLimitTarget; onDone: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [error, setError] = useState<string | null>(null);
  const save = useMutation(
    trpc.account.setCreditLimit.mutationOptions({
      onSuccess: (account) => {
        refresh();
        toast.success(account.creditLimitCents === null ? "Credit limit removed" : "Credit limit saved");
        onDone();
      },
      onError: (e) => setError(e.message),
    }),
  );

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const text = String(new FormData(event.currentTarget).get("limit") ?? "").trim();
    const entered = text === "" ? null : parseAmountToCents(text);
    if (text !== "" && entered === null) {
      setError("Enter the limit as a number, like 5000");
      return;
    }
    const parsed = creditLimitInput.safeParse({ id: card.id, creditLimitCents: entered });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the limit and try again");
      return;
    }
    save.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="credit-limit">Credit limit</Label>
        <Input
          id="credit-limit"
          name="limit"
          inputMode="decimal"
          autoFocus
          defaultValue={card.creditLimitCents === null ? "" : formatCentsForInput(card.creditLimitCents)}
          placeholder="e.g. 5000.00"
        />
        {card.creditLimitCents !== null && <p className="text-xs text-muted-foreground">Leave it empty to remove the limit.</p>}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save limit"}
        </Button>
      </DialogFooter>
    </form>
  );
}
