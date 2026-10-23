"use client";

import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const memory = new Map<string, string>();
const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // private window or blocked storage: behave as if nothing was saved
  }
}

/**
 * A choice remembered in this browser (localStorage). The server and the first render use `fallback`, then the saved
 * value is used if it passes `isValid`. Reads and writes never throw: without storage the choice lasts until reload.
 */
export function useStoredChoice<T extends string>(key: string, isValid: (value: unknown) => value is T, fallback: T) {
  // Memory copy so the choice still works when storage is unavailable.
  const getSnapshot = useCallback(() => {
    const stored = memory.get(key) ?? read(key);
    return isValid(stored) ? stored : fallback;
  }, [key, isValid, fallback]);
  const value = useSyncExternalStore(subscribe, getSnapshot, () => fallback);

  const set = useCallback(
    (next: T) => {
      memory.set(key, next);
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // not saved; the memory copy keeps it for this visit
      }
      notify();
    },
    [key],
  );
  return [value, set] as const;
}
