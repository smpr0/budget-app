"use client";

import { useEffect, useState } from "react";

/** Returns `value` after it has stopped changing for `delayMs`, so typing doesn't fire a query per keystroke. */
export function useDebounced<T>(value: T, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
