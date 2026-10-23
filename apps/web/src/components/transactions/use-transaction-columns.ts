"use client";

import {
  DEFAULT_TRANSACTION_COLUMNS,
  parseStoredColumns,
  toggleColumn,
  type TransactionColumn,
} from "@budget/core";
import { useCallback, useMemo, useSyncExternalStore } from "react";

const KEY = "budget.transactions.columns";
const CHANGED = "budget:transaction-columns";

// Storage can be missing or throw (private windows, blocked site data): the page then just uses the defaults.
function read(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function write(columns: readonly TransactionColumn[] | null) {
  try {
    if (columns === null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(columns));
  } catch {
    // Not saved; the choice still applies until the page is reloaded.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * The visible transaction columns, remembered in this browser. Server rendering and the first client render use the
 * defaults, then the saved choice takes over without a hydration mismatch.
 */
export function useTransactionColumns() {
  const stored = useSyncExternalStore(subscribe, read, () => null);
  const columns = useMemo(() => parseStoredColumns(stored), [stored]);
  const toggle = useCallback((id: TransactionColumn) => write(toggleColumn(columns, id)), [columns]);
  const reset = useCallback(() => write(null), []);
  const isDefault = columns.join() === DEFAULT_TRANSACTION_COLUMNS.join();
  return { columns, toggle, reset, isDefault };
}
