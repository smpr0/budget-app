"use client";

import type { AccountType } from "@budget/core";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { AccountForm, type AccountRow } from "./account-form";

export type { AccountRow };

/** Edits an account, or (with a `defaultType`) adds one of that type directly. The form mounts only while open. */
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
