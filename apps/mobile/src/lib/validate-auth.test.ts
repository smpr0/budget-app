import { describe, expect, it } from "vitest";

import { MIN_PASSWORD_LENGTH, validateCredentials } from "./validate-auth";

const base = { name: "Sam", email: "sam@example.com", password: "correct horse" };

describe("validateCredentials", () => {
  it("accepts a good sign-in and a good sign-up", () => {
    expect(validateCredentials({ ...base, mode: "sign-in" })).toBeNull();
    expect(validateCredentials({ ...base, mode: "sign-up" })).toBeNull();
  });

  it("only requires a name when signing up", () => {
    expect(validateCredentials({ ...base, mode: "sign-in", name: "" })).toBeNull();
    expect(validateCredentials({ ...base, mode: "sign-up", name: "  " })).toBe("Enter your name.");
  });

  it.each(["", "sam", "sam@", "@example.com", "sam@example", "sa m@example.com"])("rejects the email %j", (email) => {
    expect(validateCredentials({ ...base, mode: "sign-in", email })).toBe("Enter a valid email address.");
  });

  it("trims spaces around a valid email", () => {
    expect(validateCredentials({ ...base, mode: "sign-in", email: "  sam@example.com " })).toBeNull();
  });

  it("requires a password, and a long enough one when signing up", () => {
    expect(validateCredentials({ ...base, mode: "sign-in", password: "" })).toBe("Enter your password.");
    // Signing in with a short password is allowed through: the server decides whether it matches.
    expect(validateCredentials({ ...base, mode: "sign-in", password: "short" })).toBeNull();
    const short = "x".repeat(MIN_PASSWORD_LENGTH - 1);
    expect(validateCredentials({ ...base, mode: "sign-up", password: short })).toContain(String(MIN_PASSWORD_LENGTH));
    expect(validateCredentials({ ...base, mode: "sign-up", password: "x".repeat(MIN_PASSWORD_LENGTH) })).toBeNull();
  });
});
