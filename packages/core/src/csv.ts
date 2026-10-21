import { isValidDateString, type DateString } from "./dates";
import { parseAmountToCents, type Cents } from "./money";

/**
 * Parses CSV text (RFC 4180: quoted fields, escaped quotes, newlines inside quotes,
 * CRLF or LF) into rows of strings. Blank lines are skipped.
 */
export function parseCsv(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    if (row.some((value) => value.trim() !== "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"' && field === "") {
      inQuotes = true;
    } else if (char === delimiter) {
      endField();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      endRow();
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) endRow();
  return rows;
}

/** Picks the delimiter that appears most often in the header line. */
export function detectDelimiter(text: string): string {
  const header = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, header.split(d).length - 1] as const);
  return counts.reduce((best, current) => (current[1] > best[1] ? current : best))[0];
}

export type DateOrder = "ymd" | "mdy" | "dmy";

/** Parses "2026-03-09", "3/9/2026", "09.03.26" etc. into YYYY-MM-DD. `order` only matters for non-ISO dates. */
export function parseDateWithOrder(input: string, order: DateOrder): DateString | null {
  const parts = input.trim().split(/[-/.]/);
  if (parts.length !== 3 || parts.some((part) => !/^\d+$/.test(part))) return null;

  let year: string;
  let month: string;
  let day: string;
  if (parts[0]!.length === 4) {
    [year, month, day] = parts as [string, string, string];
  } else if (order === "mdy") {
    [month, day, year] = parts as [string, string, string];
  } else if (order === "dmy") {
    [day, month, year] = parts as [string, string, string];
  } else {
    return null;
  }
  if (year.length === 2) year = `20${year}`;
  if (year.length !== 4) return null;

  const result = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isValidDateString(result) ? result : null;
}

export type ColumnMapping = {
  /** Column indexes; null means "not in this file". */
  date: number | null;
  description: number | null;
  /** A single signed amount column... */
  amount: number | null;
  /** ...or separate debit (money out) and credit (money in) columns. */
  debit: number | null;
  credit: number | null;
  notes: number | null;
  dateOrder: DateOrder;
  /** Some banks export spending as positive numbers. */
  flipSign: boolean;
};

const HEADER_HINTS: Record<"date" | "description" | "amount" | "debit" | "credit" | "notes", RegExp> = {
  date: /^(transaction |posted |post |posting )?date$|^date /i,
  description: /description|merchant|payee|name|memo|details?$/i,
  amount: /^amount$|^(transaction )?amount/i,
  debit: /debit|withdrawal|money out|paid out/i,
  credit: /credit|deposit|money in|paid in/i,
  notes: /^notes?$|^note |comment/i,
};

/** Guesses a mapping from the header row. Anything it can't find is left null for the user to pick. */
export function guessColumnMapping(header: readonly string[]): ColumnMapping {
  const find = (key: keyof typeof HEADER_HINTS, taken: Set<number>) => {
    const index = header.findIndex((name, i) => !taken.has(i) && HEADER_HINTS[key].test(name.trim()));
    if (index >= 0) taken.add(index);
    return index >= 0 ? index : null;
  };
  const taken = new Set<number>();
  const date = find("date", taken);
  const amount = find("amount", taken);
  const debit = find("debit", taken);
  const credit = find("credit", taken);
  const description = find("description", taken);
  const notes = find("notes", taken);
  return {
    date,
    description,
    amount,
    debit: amount === null ? debit : null,
    credit: amount === null ? credit : null,
    notes,
    dateOrder: "mdy",
    flipSign: false,
  };
}

export type ImportRow = {
  /** 1-based line number in the file, for error messages. */
  line: number;
  date: DateString;
  amountCents: Cents;
  merchant: string;
  notes: string | null;
};
export type ImportError = { line: number; message: string };

export function mappingIsComplete(mapping: ColumnMapping): boolean {
  const hasAmount = mapping.amount !== null || mapping.debit !== null || mapping.credit !== null;
  return mapping.date !== null && mapping.description !== null && hasAmount;
}

/** Applies a mapping to the data rows (everything after the header). Rows that can't be read are reported, not dropped silently. */
export function mapCsvRows(
  dataRows: readonly (readonly string[])[],
  mapping: ColumnMapping,
  firstLine = 2,
): { rows: ImportRow[]; errors: ImportError[] } {
  const rows: ImportRow[] = [];
  const errors: ImportError[] = [];
  const cell = (row: readonly string[], index: number | null) => (index === null ? "" : (row[index] ?? "").trim());

  dataRows.forEach((row, i) => {
    const line = firstLine + i;
    const date = parseDateWithOrder(cell(row, mapping.date), mapping.dateOrder);
    if (!date) return void errors.push({ line, message: `Unreadable date "${cell(row, mapping.date)}"` });

    const merchant = cell(row, mapping.description).slice(0, 120);
    if (!merchant) return void errors.push({ line, message: "Missing description" });

    let amount: Cents | null;
    if (mapping.amount !== null) {
      amount = parseAmountToCents(cell(row, mapping.amount));
    } else {
      const debit = cell(row, mapping.debit);
      const credit = cell(row, mapping.credit);
      const debitCents = debit ? parseAmountToCents(debit) : 0;
      const creditCents = credit ? parseAmountToCents(credit) : 0;
      amount = debitCents === null || creditCents === null ? null : Math.abs(creditCents) - Math.abs(debitCents);
    }
    if (amount === null) return void errors.push({ line, message: "Unreadable amount" });
    if (mapping.amount !== null && mapping.flipSign) amount = -amount;
    if (amount === 0) return void errors.push({ line, message: "Amount is zero" });

    rows.push({ line, date, amountCents: amount, merchant, notes: cell(row, mapping.notes).slice(0, 500) || null });
  });
  return { rows, errors };
}

/** Two transactions are "the same" if account, date, amount and merchant (ignoring case and spacing) match. */
export function duplicateKey(row: { date: string; amountCents: number; merchant: string }): string {
  return `${row.date}|${row.amountCents}|${row.merchant.trim().replace(/\s+/g, " ").toLowerCase()}`;
}

/**
 * Flags incoming rows that already exist. Matching is one-to-one: if you already have one
 * "Coffee $4" on a day and the file has two, only the first is a duplicate.
 */
export function flagDuplicates(incomingKeys: readonly string[], existingKeys: readonly string[]): boolean[] {
  const remaining = new Map<string, number>();
  for (const key of existingKeys) remaining.set(key, (remaining.get(key) ?? 0) + 1);
  return incomingKeys.map((key) => {
    const left = remaining.get(key) ?? 0;
    if (left === 0) return false;
    remaining.set(key, left - 1);
    return true;
  });
}
