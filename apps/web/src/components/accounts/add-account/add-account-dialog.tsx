"use client";

import { addAccountCounts, type ManualAccountKind, type ManualAccountKindKey, MORE_ACCOUNT_KINDS } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import { useState } from "react";

import { usePlaidConnect } from "@/components/bank/use-plaid-connect";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTRPC } from "@/trpc/react";

import { AccountForm } from "../account-form";
import { EquityCompanyForm, EquityGrantForm } from "./equity-forms";
import { HomeStep } from "./home-step";
import { ManualStep } from "./manual-step";

type Step =
  | { name: "home" }
  | { name: "manual"; only?: readonly ManualAccountKindKey[] }
  | { name: "form"; kind: ManualAccountKind; only?: readonly ManualAccountKindKey[] }
  | { name: "equity" }
  | { name: "grant"; companyId: string };

/**
 * The Add account screen: connect a bank, or add something by hand. One dialog with a back arrow between steps. The
 * steps mount only while the dialog is open, so each visit starts empty.
 */
export function AddAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  // Lives here, outside the dialog content: Plaid Link must keep running after this dialog closes to make room for it.
  const connect = usePlaidConnect();

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <AddAccountSteps
            connecting={connect.busy}
            onConnect={() => {
              connect.start();
              onOpenChange(false);
            }}
            onDone={() => onOpenChange(false)}
          />
        </DialogContent>
      </Dialog>
      {connect.launcher}
    </>
  );
}

function AddAccountSteps({ connecting, onConnect, onDone }: { connecting: boolean; onConnect: () => void; onDone: () => void }) {
  const trpc = useTRPC();
  const [step, setStep] = useState<Step>({ name: "home" });
  const accounts = useQuery(trpc.account.list.queryOptions());
  const bank = useQuery(trpc.bank.status.queryOptions());

  const equity = useQuery(trpc.equity.list.queryOptions());

  const counts = { ...addAccountCounts(accounts.data?.items ?? []), equity: equity.data?.companies.length ?? 0 };

  const title =
    step.name === "home"
      ? "Add an account"
      : step.name === "manual"
        ? "Add manual account"
        : step.name === "equity"
          ? "First, add your company"
          : step.name === "grant"
            ? "Add your equity"
            : step.kind.label;
  const goBack = () => setStep(step.name === "form" ? { name: "manual", only: step.only } : { name: "home" });

  return (
    <>
      <DialogHeader className="flex-row items-center gap-2 pr-8">
        {step.name !== "home" && step.name !== "grant" && (
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Back" onClick={goBack}>
            <ArrowLeftIcon />
          </Button>
        )}
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">
          {step.name === "home" ? "Connect a bank or add an account by hand." : "Fill in the details for this account."}
        </DialogDescription>
      </DialogHeader>

      {step.name === "home" && (
        <HomeStep
          bankConfigured={bank.data?.configured ?? false}
          demo={bank.data?.demo ?? false}
          connecting={connecting}
          counts={counts}
          onConnect={onConnect}
          onMore={() => setStep({ name: "manual", only: MORE_ACCOUNT_KINDS })}
          onEquity={() => setStep({ name: "equity" })}
          onManual={() => setStep({ name: "manual" })}
        />
      )}
      {step.name === "equity" && <EquityCompanyForm onCancel={onDone} onSaved={(company) => setStep({ name: "grant", companyId: company.id })} />}
      {step.name === "grant" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">Company added. Add the options, RSUs or shares you hold in it, or skip this and add them later.</p>
          <EquityGrantForm companyId={step.companyId} onDone={onDone} doneLabel="Skip for now" />
        </div>
      )}
      {step.name === "manual" && <ManualStep only={step.only} onPick={(kind) => setStep({ name: "form", kind, only: step.only })} />}
      {step.name === "form" && <AccountForm typeChoices={step.kind.types} onDone={onDone} />}
    </>
  );
}
