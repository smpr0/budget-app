import type { MonthString } from "./budgets";
import { formatCentsForInput, type Cents } from "./money";

/** An amount written as plain "-12.34" text. It is a number to a spreadsheet, so it is never neutralised. */
export type MoneyCell = { money: Cents };
export type Cell = string | number | boolean | null | undefined | MoneyCell;

export const money = (cents: Cents): MoneyCell => ({ money: cents });

/** A cell that starts with one of these is run as a formula by spreadsheet programs (tab and CR can hide one). */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * One cell as CSV text. Text that a spreadsheet would run as a formula (`=HYPERLINK(...)` in a merchant name, say) gets a
 * leading apostrophe so it shows as text; numbers and amounts are written as they are. Quotes the cell when it holds a
 * comma, quote or line break.
 */
export function csvCell(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  let text: string;
  if (typeof cell === "object") text = formatCentsForInput(cell.money);
  else if (typeof cell === "number" || typeof cell === "boolean") text = String(cell);
  else text = FORMULA_START.test(cell) ? `'${cell}` : cell;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** A whole CSV file: a header row and the data rows, CRLF line ends, and a byte-order mark so Excel reads UTF-8. */
export function toCsv(header: readonly string[], rows: readonly (readonly Cell[])[]): string {
  const lines = [header.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

/**
 * An account's balance at the end of each month: what it was before the first month, plus each month's change, carried
 * forward. `changeByMonth` is keyed "YYYY-MM"; months with no change keep the previous balance.
 */
export function monthEndBalances(
  balanceBeforeCents: Cents,
  changeByMonth: Readonly<Record<string, Cents>>,
  months: readonly MonthString[],
): Cents[] {
  let balance = balanceBeforeCents;
  return months.map((month) => (balance += changeByMonth[month] ?? 0));
}
