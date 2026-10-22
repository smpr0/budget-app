import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";

import { describeApiError } from "./error-log";

describe("describeApiError", () => {
  it("logs nothing for ordinary client errors", () => {
    for (const code of ["UNAUTHORIZED", "NOT_FOUND", "BAD_REQUEST", "CONFLICT", "FORBIDDEN", "PRECONDITION_FAILED"] as const) {
      expect(describeApiError("transaction.list", new TRPCError({ code }))).toBeNull();
    }
  });

  it("names the failing call and the error type for an unexpected failure", () => {
    expect(describeApiError("transaction.create", new TRPCError({ code: "INTERNAL_SERVER_ERROR", cause: new TypeError("boom") }))).toBe(
      "tRPC error on transaction.create: TypeError",
    );
  });

  it("includes a database error code but never the message, SQL or parameters", () => {
    const driver = Object.assign(new Error('duplicate key value violates unique constraint "x"'), { name: "PostgresError", code: "23505" });
    const wrapped = new Error('Failed query: insert into "transactions" ... params: 2026-03-07,-1250,Corner Market', { cause: driver });
    const line = describeApiError("transaction.create", new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: wrapped.message, cause: wrapped }));
    expect(line).toBe("tRPC error on transaction.create: PostgresError (23505)");
    expect(line).not.toContain("Corner Market");
    expect(line).not.toContain("insert into");
    expect(line).not.toContain("duplicate key");
  });

  it("never prints a token that sits in an error message", () => {
    const error = new TRPCError({ code: "INTERNAL_SERVER_ERROR", cause: new Error("request failed for access-sandbox-abc-123") });
    expect(describeApiError(undefined, error)).toBe("tRPC error on <no-path>: Error");
  });

  it("copes with a missing path and an error without a cause", () => {
    expect(describeApiError(undefined, new TRPCError({ code: "INTERNAL_SERVER_ERROR" }))).toBe("tRPC error on <no-path>: no underlying error");
  });
});
