"use client";

import type { RouterOutputs } from "@budget/api";
import {
  EQUITY_COMPANY_STATUSES,
  EQUITY_EMPLOYMENT_LABELS,
  EQUITY_EMPLOYMENT_STATUSES,
  EQUITY_FUNDING_LABELS,
  EQUITY_FUNDING_ROUNDS,
  EQUITY_GRANT_LABELS,
  EQUITY_GRANT_TYPES,
  EQUITY_VALUATION_LABELS,
  EQUITY_VALUATION_METHODS,
  EQUITY_VESTING_FREQUENCIES,
  type EquityCompanyStatus,
  type EquityEmploymentStatus,
  type EquityFundingRound,
  type EquityGrantType,
  type EquityValuationMethod,
  type EquityVestingFrequency,
  isLiability,
  microsForInput,
  parsePriceToMicros,
} from "@budget/core";
import { equityCompanyInput, equityCompanyUpdateInput, equityGrantInput } from "@budget/validators";
import { useMutation, useQuery } from "@tanstack/react-query";
import { InfoIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

export type EquityCompany = RouterOutputs["equity"]["list"]["companies"][number];

const NONE = "none";

function Choice<T extends string>({
  label,
  id,
  value,
  onChange,
  items,
  placeholder,
}: {
  label: string;
  id: string;
  value: T | typeof NONE;
  onChange: (value: T | typeof NONE) => void;
  items: { value: T; label: string }[];
  placeholder: string;
}) {
  const all: { value: string; label: string }[] = [{ value: NONE, label: placeholder }, ...items];
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select items={all} value={value as string} onValueChange={(next) => next && onChange(next as T | typeof NONE)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {all.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Radio({ name, value, checked, disabled, onChange, children }: { name: string; value: string; checked: boolean; disabled?: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={onChange} className="size-4 accent-[var(--primary)]" />
      {children}
    </label>
  );
}

/** Reads a price field: empty is none, anything else must be a price. `undefined` means it was typed wrong. */
function readPrice(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  return parsePriceToMicros(trimmed) ?? undefined;
}

/**
 * The company equity form. Pass `company` to edit one: its valuation method is then locked. A new company can be tied
 * to an existing asset account instead of getting an account of its own.
 */
export function EquityCompanyForm({
  company,
  onSaved,
  onCancel,
}: {
  company?: EquityCompany;
  onSaved: (company: { id: string }) => void;
  onCancel: () => void;
}) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const accounts = useQuery(trpc.account.list.queryOptions());
  const [status, setStatus] = useState<EquityCompanyStatus>(company?.status ?? "private");
  const [employment, setEmployment] = useState<EquityEmploymentStatus | typeof NONE>(company?.employmentStatus ?? NONE);
  const [method, setMethod] = useState<EquityValuationMethod>(company?.valuationMethod ?? "fmv_409a");
  const [linked, setLinked] = useState<string>(NONE);
  const [round, setRound] = useState<EquityFundingRound | typeof NONE>(company?.latestFundingRound ?? NONE);
  const [error, setError] = useState<string | null>(null);

  const onSuccess = (saved: { id: string }) => {
    refresh();
    toast.success(company ? "Company updated" : "Company added");
    onSaved(saved);
  };
  const create = useMutation(trpc.equity.createCompany.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const update = useMutation(trpc.equity.updateCompany.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const pending = create.isPending || update.isPending;

  const linkable = (accounts.data?.items ?? []).filter((account) => !isLiability(account.type) && account.type !== "company_equity");

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");

    // The price for the chosen method sits under its radio; the other two can only be set from the optional section.
    // A price whose field isn't on screen keeps what is stored.
    const price = (name: string, stored: number | null | undefined) => (form.has(name) ? readPrice(text(name)) : (stored ?? null));
    const prices = {
      fmv: price("fmvPrice", company?.fmvPriceMicros),
      preferred: price("preferredPrice", company?.preferredPriceMicros),
      custom: price("customPrice", company?.customPriceMicros),
    };
    if (Object.values(prices).some((price) => price === undefined)) {
      setError("Enter prices as numbers, like 4.25 or 0.0412 (up to 6 decimals)");
      return;
    }
    const sharesText = text("fullyDiluted").trim().replace(/,/g, "");
    const shares = sharesText === "" ? null : Number(sharesText);
    if (shares !== null && !Number.isInteger(shares)) {
      setError("Enter fully diluted shares as a whole number");
      return;
    }

    const fields = {
      name: text("name"),
      status,
      employmentStatus: employment === NONE ? null : employment,
      startDate: text("startDate") || null,
      fmvPriceMicros: prices.fmv ?? null,
      preferredPriceMicros: prices.preferred ?? null,
      customPriceMicros: prices.custom ?? null,
      latestFundingRound: round === NONE ? null : round,
      fullyDilutedShares: shares,
    };

    if (company) {
      const parsed = equityCompanyUpdateInput.safeParse({ id: company.id, ...fields });
      if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
      update.mutate(parsed.data);
    } else {
      const parsed = equityCompanyInput.safeParse({ ...fields, valuationMethod: method, linkedAccountId: linked === NONE ? null : linked });
      if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
      create.mutate(parsed.data);
    }
  }

  const priceField = (which: EquityValuationMethod, name: string, current: number | null | undefined) => (
    <Input
      name={name}
      aria-label={`${EQUITY_VALUATION_LABELS[which]} per share`}
      inputMode="decimal"
      defaultValue={microsForInput(current ?? null)}
      placeholder="Enter price"
    />
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {company ? "Update this company." : "First, add your company. Then add the options, RSUs or shares you hold in it."}
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="equity-name">Company name</Label>
        <Input id="equity-name" name="name" defaultValue={company?.name} placeholder="Type your company name…" required autoFocus />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Company status</legend>
        {EQUITY_COMPANY_STATUSES.map((value) => (
          <Radio key={value} name="status" value={value} checked={status === value} onChange={() => setStatus(value)}>
            {value === "private" ? "Private" : "Public"}
          </Radio>
        ))}
      </fieldset>

      <Choice
        id="equity-employment"
        label="Employment status (optional)"
        placeholder="Select your employment status…"
        value={employment}
        onChange={setEmployment}
        items={EQUITY_EMPLOYMENT_STATUSES.map((value) => ({ value, label: EQUITY_EMPLOYMENT_LABELS[value] }))}
      />

      <div className="flex flex-col gap-2">
        <Label htmlFor="equity-start">Start date (optional)</Label>
        <Input id="equity-start" name="startDate" type="date" defaultValue={company?.startDate ?? ""} />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Valuation method</legend>
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>Once you set your valuation method, it will stay fixed for this company. However, you can update the share value at any time.</p>
        </div>
        {EQUITY_VALUATION_METHODS.map((value) => {
          const name = value === "fmv_409a" ? "fmvPrice" : value === "preferred" ? "preferredPrice" : "customPrice";
          const stored = value === "fmv_409a" ? company?.fmvPriceMicros : value === "preferred" ? company?.preferredPriceMicros : company?.customPriceMicros;
          return (
            <div key={value} className="flex flex-col gap-2">
              <Radio name="valuationMethod" value={value} checked={method === value} disabled={!!company} onChange={() => setMethod(value)}>
                {EQUITY_VALUATION_LABELS[value]}
              </Radio>
              {method === value && priceField(value, name, stored)}
            </div>
          );
        })}
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <InfoIcon className="size-3.5" aria-hidden /> A price per share in dollars. Fractions of a cent are fine.
        </p>
      </fieldset>

      <div className="-mx-4 bg-muted/60 px-4 py-2 text-xs font-medium text-muted-foreground">Optional</div>

      {!company && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="equity-link">Associate with an existing account</Label>
          <Select
            items={[{ value: NONE, label: "Select an account to link…" }, ...linkable.map((account) => ({ value: account.id, label: account.name }))]}
            value={linked}
            onValueChange={(next) => next && setLinked(next)}
          >
            <SelectTrigger id="equity-link" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Select an account to link…</SelectItem>
              {linkable.map((account) => (
                <SelectItem key={account.id} value={account.id}>
                  {account.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            A linked account keeps its own balance; the equity value is shown on the company only. Leave empty to get a new Company equity account.
          </p>
        </div>
      )}

      {method !== "preferred" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="equity-preferred">Preferred price</Label>
          <Input id="equity-preferred" name="preferredPrice" inputMode="decimal" defaultValue={microsForInput(company?.preferredPriceMicros ?? null)} placeholder="Enter price" />
        </div>
      )}

      <Choice
        id="equity-round"
        label="Latest funding round"
        placeholder="Select your latest funding round…"
        value={round}
        onChange={setRound}
        items={EQUITY_FUNDING_ROUNDS.map((value) => ({ value, label: EQUITY_FUNDING_LABELS[value] }))}
      />

      <div className="flex flex-col gap-2">
        <Label htmlFor="equity-diluted">Fully diluted shares</Label>
        <Input id="equity-diluted" name="fullyDiluted" inputMode="numeric" defaultValue={company?.fullyDilutedShares ?? ""} />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : company ? "Save changes" : "Add company"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const FREQUENCY_LABELS: Record<EquityVestingFrequency, string> = { monthly: "Monthly", quarterly: "Quarterly", annually: "Annually" };

/** One grant of options, RSUs or shares for a company. */
export function EquityGrantForm({ companyId, onDone, doneLabel = "Cancel" }: { companyId: string; onDone: () => void; doneLabel?: string }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [type, setType] = useState<EquityGrantType>("options");
  const [frequency, setFrequency] = useState<EquityVestingFrequency>("monthly");
  const [error, setError] = useState<string | null>(null);

  const add = useMutation(
    trpc.equity.addGrant.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Grant added");
        onDone();
      },
      onError: (e) => setError(e.message),
    }),
  );

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim().replace(/,/g, "");
    const strike = readPrice(text("strike"));
    if (type === "options" && strike === undefined) return setError("Enter the strike price as a number, like 1.25");
    const whole = (name: string) => (text(name) === "" ? 0 : Number(text(name)));

    const parsed = equityGrantInput.safeParse({
      companyId,
      type,
      quantity: Number(text("quantity")),
      strikePriceMicros: type === "options" ? (strike ?? null) : null,
      grantDate: text("grantDate"),
      cliffMonths: type === "shares" ? 0 : whole("cliff"),
      vestingMonths: type === "shares" ? 0 : whole("vesting"),
      vestingFrequency: frequency,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
    add.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Choice
        id="grant-type"
        label="Type"
        placeholder=""
        value={type}
        onChange={(next) => next !== NONE && setType(next)}
        items={EQUITY_GRANT_TYPES.map((value) => ({ value, label: EQUITY_GRANT_LABELS[value] }))}
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor="grant-quantity">Number of shares</Label>
        <Input id="grant-quantity" name="quantity" inputMode="numeric" required />
      </div>
      {type === "options" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="grant-strike">Strike price per share</Label>
          <Input id="grant-strike" name="strike" inputMode="decimal" placeholder="e.g. 1.25" required />
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="grant-date">{type === "shares" ? "Purchase date" : "Grant date"}</Label>
        <Input id="grant-date" name="grantDate" type="date" required />
      </div>
      {type !== "shares" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="grant-vesting">Vesting period (months)</Label>
              <Input id="grant-vesting" name="vesting" inputMode="numeric" defaultValue="48" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="grant-cliff">Cliff (months)</Label>
              <Input id="grant-cliff" name="cliff" inputMode="numeric" defaultValue="12" />
            </div>
          </div>
          <Choice
            id="grant-frequency"
            label="Vests"
            placeholder=""
            value={frequency}
            onChange={(next) => next !== NONE && setFrequency(next)}
            items={EQUITY_VESTING_FREQUENCIES.map((value) => ({ value, label: FREQUENCY_LABELS[value] }))}
          />
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={add.isPending}>
          {doneLabel}
        </Button>
        <Button type="submit" disabled={add.isPending}>
          {add.isPending ? "Saving…" : "Add grant"}
        </Button>
      </DialogFooter>
    </form>
  );
}
