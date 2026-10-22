import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { decryptToken, encryptToken, parseEncryptionKey } from "./crypto";

const key = randomBytes(32);
const token = "access-sandbox-0a1b2c3d-4e5f";

describe("encryptToken / decryptToken", () => {
  it("round-trips a token", () => {
    expect(decryptToken(encryptToken(token, key), key)).toBe(token);
  });

  it("round-trips unicode and long values", () => {
    const text = "tökén-✓-".repeat(100);
    expect(decryptToken(encryptToken(text, key), key)).toBe(text);
  });

  it("never stores the plain token", () => {
    const stored = encryptToken(token, key);
    expect(stored).not.toContain(token);
    expect(stored.startsWith("v1:")).toBe(true);
  });

  it("uses a fresh IV each time", () => {
    expect(encryptToken(token, key)).not.toBe(encryptToken(token, key));
  });

  it("fails with the wrong key", () => {
    expect(() => decryptToken(encryptToken(token, key), randomBytes(32))).toThrow();
  });

  it("fails if the stored value was changed", () => {
    const stored = encryptToken(token, key);
    const bytes = Buffer.from(stored.slice(3), "base64");
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
    expect(() => decryptToken(`v1:${bytes.toString("base64")}`, key)).toThrow();
  });

  it("rejects values in an unknown format", () => {
    expect(() => decryptToken("plain-text", key)).toThrow("Unrecognised");
    expect(() => decryptToken("v2:abcd", key)).toThrow("Unrecognised");
    expect(() => decryptToken("v1:", key)).toThrow("Unrecognised");
    expect(() => decryptToken("v1:AAAA", key)).toThrow("Unrecognised");
  });
});

describe("parseEncryptionKey", () => {
  it("accepts a 32 byte base64 key", () => {
    expect(parseEncryptionKey(randomBytes(32).toString("base64"))).toHaveLength(32);
  });

  it("rejects other lengths without echoing the value", () => {
    const short = randomBytes(16).toString("base64");
    expect(() => parseEncryptionKey(short)).toThrow("32 bytes");
    try {
      parseEncryptionKey(short);
    } catch (error) {
      expect(String(error)).not.toContain(short);
    }
  });
});
