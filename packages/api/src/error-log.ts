import type { TRPCError } from "@trpc/server";

/** The innermost error behind a wrapped one (the database driver's error is a few `cause`s down). */
function rootCause(error: unknown): unknown {
  let current: unknown = error;
  for (let depth = 0; depth < 10; depth++) {
    const next = (current as { cause?: unknown } | null)?.cause;
    if (!(next instanceof Error)) break;
    current = next;
  }
  return current;
}

/**
 * One safe log line for a failed API call. It names where it failed, the error type and a database error code, and
 * **never the message**: database errors carry the SQL text and its parameters (amounts, merchants, account ids), and
 * errors from the bank library can carry tokens. Only unexpected failures (INTERNAL_SERVER_ERROR) are worth a log
 * line; the rest (not signed in, not found, bad input) are normal traffic.
 */
export function describeApiError(path: string | undefined, error: TRPCError): string | null {
  if (error.code !== "INTERNAL_SERVER_ERROR") return null;
  const root = rootCause(error);
  const where = `tRPC error on ${path ?? "<no-path>"}`;
  if (root === error) return `${where}: no underlying error`;
  const name = root instanceof Error ? root.name : "Error";
  const dbCode = (root as { code?: unknown } | null)?.code;
  const code = typeof dbCode === "string" || typeof dbCode === "number" ? ` (${dbCode})` : "";
  return `${where}: ${name}${code}`;
}
