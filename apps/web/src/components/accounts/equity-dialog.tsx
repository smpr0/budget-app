"use client";

import { EQUITY_GRANT_LABELS, EQUITY_VALUATION_LABELS, formatDateString, formatMicros } from "@budget/core";
import { useMutation } from "@tanstack/react-query";
import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import { type EquityCompany, EquityCompanyForm, EquityGrantForm } from "./add-account/equity-forms";

type Mode = "view" | "edit" | "grant";

/** A company's equity: what it is worth, its grants, and the buttons to change them. */
export function EquityDialog({ company, onClose }: { company: EquityCompany | null; onClose: () => void }) {
  return (
    <Dialog open={company !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        {company && <EquityDetails key={company.id} company={company} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function EquityDetails({ company, onClose }: { company: EquityCompany; onClose: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [mode, setMode] = useState<Mode>("view");
  const [removing, setRemoving] = useState(false);

  const deleteGrant = useMutation(
    trpc.equity.deleteGrant.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Grant removed");
      },
      onError: (e) => toast.error(e.message),
    }),
  );
  const deleteCompany = useMutation(
    trpc.equity.deleteCompany.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Company removed");
        onClose();
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{company.name}</DialogTitle>
        <DialogDescription>
          {EQUITY_VALUATION_LABELS[company.valuationMethod]} at ${formatMicros(company.priceMicros)} a share
          {company.managesAccount ? "" : ". Linked to an existing account, whose balance isn't changed."}
        </DialogDescription>
      </DialogHeader>

      {mode === "edit" && <EquityCompanyForm company={company} onCancel={() => setMode("view")} onSaved={() => setMode("view")} />}
      {mode === "grant" && <EquityGrantForm companyId={company.id} onDone={() => setMode("view")} />}

      {mode === "view" && (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted/50 p-3">
            <div>
              <dt className="text-xs text-muted-foreground">Vested value</dt>
              <dd className="text-lg font-semibold">
                <Money cents={company.vestedCents} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Not yet vested</dt>
              <dd className="text-lg font-semibold">
                <Money cents={company.unvestedCents} />
              </dd>
            </div>
          </dl>

          {company.grants.length === 0 ? (
            <p className="text-sm text-muted-foreground">No grants yet. Add the options, RSUs or shares you hold to see their value.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {company.grants.map((grant) => (
                <li key={grant.id} className="flex items-center gap-3 py-2 text-sm">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">
                      {grant.quantity.toLocaleString("en-US")} {EQUITY_GRANT_LABELS[grant.type].toLowerCase()}
                      {grant.strikePriceMicros !== null && ` at $${formatMicros(grant.strikePriceMicros)}`}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateString(grant.grantDate)} · {grant.vestedQuantity.toLocaleString("en-US")} vested
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove this grant"
                    disabled={deleteGrant.isPending}
                    onClick={() => deleteGrant.mutate({ id: grant.id })}
                  >
                    <Trash2Icon />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setMode("grant")}>Add a grant</Button>
            <Button variant="outline" onClick={() => setMode("edit")}>
              Edit company
            </Button>
            <Button variant="ghost" onClick={() => setRemoving(true)}>
              Remove
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={`Remove ${company.name}?`}
        description={
          company.managesAccount
            ? "This also deletes its Company equity account and all of its grants. This can't be undone."
            : "This removes the company and its grants. The account it was linked to is kept."
        }
        confirmLabel="Remove"
        pendingLabel="Removing…"
        pending={deleteCompany.isPending}
        onConfirm={() => deleteCompany.mutate({ id: company.id })}
      />
    </>
  );
}
