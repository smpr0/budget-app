"use client";

import {
  detectDelimiter,
  formatCents,
  formatDateString,
  guessColumnMapping,
  mapCsvRows,
  mappingIsComplete,
  parseCsv,
  type ColumnMapping,
  type DateOrder,
} from "@budget/core";
import { MAX_IMPORT_ROWS } from "@budget/validators";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell/page-header";
import { buttonVariants, Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

const NONE = "none";
const MAX_FILE_BYTES = 2 * 1024 * 1024;

type ParsedFile = { name: string; header: string[]; data: string[][] };

export function ImportView() {
  const trpc = useTRPC();
  const router = useRouter();
  const refresh = useRefreshData();

  const [accountId, setAccountId] = useState("");
  const [file, setFile] = useState<ParsedFile | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [splitAmounts, setSplitAmounts] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const accounts = useQuery(trpc.account.list.queryOptions());
  const accountItems = (accounts.data?.items ?? []).map((a) => ({ value: a.id, label: a.name }));

  const mapped = useMemo(
    () => (file && mapping && mappingIsComplete(mapping) ? mapCsvRows(file.data, mapping) : null),
    [file, mapping],
  );
  const tooMany = (mapped?.rows.length ?? 0) > MAX_IMPORT_ROWS;
  const rowsForApi = useMemo(
    () => (mapped && !tooMany ? mapped.rows.map(({ date, amountCents, merchant, notes }) => ({ date, amountCents, merchant, notes })) : []),
    [mapped, tooMany],
  );

  const preview = useQuery({
    ...trpc.transaction.previewImport.queryOptions({ accountId, rows: rowsForApi }),
    enabled: accountId !== "" && rowsForApi.length > 0,
  });
  const duplicateCount = preview.data?.duplicates.filter(Boolean).length ?? 0;

  const importRows = useMutation(
    trpc.transaction.import.mutationOptions({
      onSuccess: ({ imported, skipped }) => {
        refresh();
        toast.success(`Imported ${imported} transaction${imported === 1 ? "" : "s"}${skipped ? `, skipped ${skipped} duplicate${skipped === 1 ? "" : "s"}` : ""}`);
        router.push("/transactions");
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  async function onFile(selected: File | undefined) {
    if (!selected) return;
    if (selected.size > MAX_FILE_BYTES) return void toast.error("That file is too large (2 MB max).");
    const text = await selected.text();
    const rows = parseCsv(text, detectDelimiter(text));
    if (rows.length < 2) return void toast.error("That file has no data rows.");
    const [header, ...data] = rows as [string[], ...string[][]];
    const guess = guessColumnMapping(header);
    setFile({ name: selected.name, header, data });
    setMapping(guess);
    setSplitAmounts(guess.amount === null && (guess.debit !== null || guess.credit !== null));
  }

  const setColumn = (key: "date" | "description" | "amount" | "debit" | "credit" | "notes", value: string | null) =>
    setMapping((m) => m && { ...m, [key]: !value || value === NONE ? null : Number(value) });

  const columnItems = [
    { value: NONE, label: "— none —" },
    ...(file?.header ?? []).map((name, i) => ({ value: String(i), label: name.trim() || `Column ${i + 1}` })),
  ];
  const ready = accountId !== "" && rowsForApi.length > 0 && preview.isSuccess;
  const newCount = rowsForApi.length - (skipDuplicates ? duplicateCount : 0);

  return (
    <>
      <PageHeader title="Import transactions" description="Bring in a CSV export from your bank.">
        <Link href="/transactions" className={buttonVariants({ variant: "outline" })}>
          <ArrowLeftIcon data-icon="inline-start" />
          Back
        </Link>
      </PageHeader>

      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>Import into account</Label>
            <Select items={accountItems} value={accountId || null} onValueChange={(v) => v && setAccountId(v)}>
              <SelectTrigger className="w-full sm:w-72" aria-label="Account to import into">
                <SelectValue placeholder="Choose an account" />
              </SelectTrigger>
              <SelectContent>
                {accountItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {accounts.data?.items.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Add an account first on the <Link href="/accounts" className="underline">Accounts</Link> page.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="csv-file">CSV file</Label>
            <Input id="csv-file" type="file" accept=".csv,.txt,text/csv" onChange={(e) => void onFile(e.target.files?.[0])} />
            <p className="text-xs text-muted-foreground">
              Your file is read in your browser; only the rows you confirm are sent to the server.
            </p>
          </div>
        </CardContent>
      </Card>

      {file && mapping && (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <h2 className="font-medium">Match the columns</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ColumnSelect label="Date" items={columnItems} value={mapping.date} onChange={(v) => setColumn("date", v)} />
              <ColumnSelect label="Description" items={columnItems} value={mapping.description} onChange={(v) => setColumn("description", v)} />
              {splitAmounts ? (
                <>
                  <ColumnSelect label="Money out (debit)" items={columnItems} value={mapping.debit} onChange={(v) => setColumn("debit", v)} />
                  <ColumnSelect label="Money in (credit)" items={columnItems} value={mapping.credit} onChange={(v) => setColumn("credit", v)} />
                </>
              ) : (
                <ColumnSelect label="Amount" items={columnItems} value={mapping.amount} onChange={(v) => setColumn("amount", v)} />
              )}
              <ColumnSelect label="Notes (optional)" items={columnItems} value={mapping.notes} onChange={(v) => setColumn("notes", v)} />
              <div className="flex flex-col gap-2">
                <Label>Date format</Label>
                <Select
                  items={DATE_ORDERS}
                  value={mapping.dateOrder}
                  onValueChange={(v) => v && setMapping({ ...mapping, dateOrder: v as DateOrder })}
                >
                  <SelectTrigger className="w-full" aria-label="Date format">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATE_ORDERS.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={splitAmounts}
                  onChange={(e) => {
                    setSplitAmounts(e.target.checked);
                    setMapping({ ...mapping, amount: null, debit: null, credit: null });
                  }}
                />
                Money in and out are in separate columns
              </label>
              {!splitAmounts && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={mapping.flipSign}
                    onChange={(e) => setMapping({ ...mapping, flipSign: e.target.checked })}
                  />
                  Spending is positive in this file (flip the sign)
                </label>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {mapped && (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <h2 className="font-medium">Preview</h2>
            {tooMany ? (
              <p className="text-sm text-destructive">
                This file has {mapped.rows.length} rows; import up to {MAX_IMPORT_ROWS} at a time. Split it by date and try again.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {mapped.rows.length} row{mapped.rows.length === 1 ? "" : "s"} readable
                {mapped.errors.length > 0 && `, ${mapped.errors.length} skipped because they couldn't be read`}
                {preview.isSuccess && `, ${duplicateCount} already in this account`}.
              </p>
            )}

            {mapped.errors.length > 0 && (
              <ul className="max-h-32 overflow-y-auto rounded-md bg-muted p-3 text-xs">
                {mapped.errors.slice(0, 50).map((error) => (
                  <li key={error.line}>
                    Line {error.line}: {error.message}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-col divide-y">
              {mapped.rows.slice(0, 8).map((row, i) => (
                <div key={row.line} className="flex items-center gap-3 py-2 text-sm">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">{row.merchant}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateString(row.date)}
                      {preview.data?.duplicates[i] && " · duplicate"}
                    </span>
                  </div>
                  <span className={cn("font-medium tabular-nums", row.amountCents > 0 && "text-green-600 dark:text-green-400")}>
                    {formatCents(row.amountCents)}
                  </span>
                </div>
              ))}
              {mapped.rows.length > 8 && <p className="pt-2 text-xs text-muted-foreground">…and {mapped.rows.length - 8} more</p>}
            </div>

            {duplicateCount > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />
                Skip the {duplicateCount} duplicate{duplicateCount === 1 ? "" : "s"}
              </label>
            )}

            <Button
              className="self-start"
              disabled={!ready || newCount === 0 || importRows.isPending}
              onClick={() => importRows.mutate({ accountId, rows: rowsForApi, skipDuplicates })}
            >
              <UploadIcon data-icon="inline-start" />
              {importRows.isPending ? "Importing…" : `Import ${newCount} transaction${newCount === 1 ? "" : "s"}`}
            </Button>
          </CardContent>
        </Card>
      )}
    </>
  );
}

const DATE_ORDERS = [
  { value: "mdy", label: "Month/Day/Year (3/9/2026)" },
  { value: "dmy", label: "Day/Month/Year (9/3/2026)" },
  { value: "ymd", label: "Year-Month-Day (2026-03-09)" },
];

function ColumnSelect({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: { value: string; label: string }[];
  value: number | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label>{label}</Label>
      <Select items={items} value={value === null ? NONE : String(value)} onValueChange={onChange}>
        <SelectTrigger className="w-full" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
