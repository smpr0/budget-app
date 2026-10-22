import { describe, expect, it } from "vitest";

import { parseApiUrl } from "./env";

describe("parseApiUrl", () => {
  it("accepts http and https addresses and removes trailing slashes", () => {
    expect(parseApiUrl("http://192.168.0.28:3000")).toEqual({ ok: true, url: "http://192.168.0.28:3000" });
    expect(parseApiUrl("https://budget.example.com/")).toEqual({ ok: true, url: "https://budget.example.com" });
    expect(parseApiUrl("  http://localhost:3000///  ")).toEqual({ ok: true, url: "http://localhost:3000" });
  });

  it("explains what is wrong when the address is missing", () => {
    expect(parseApiUrl(undefined)).toEqual({ ok: false, error: "EXPO_PUBLIC_API_URL is not set." });
    expect(parseApiUrl("   ")).toMatchObject({ ok: false });
  });

  it.each(["192.168.0.28:3000", "ftp://example.com", "http://", "not a url", "http:///path"])(
    "rejects %s",
    (value) => {
      const result = parseApiUrl(value);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("http://");
    },
  );
});
