import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Marks the format, so the scheme can change later without guessing what an old value is. */
const VERSION = "v1";

/** Decodes a base64 key and checks it is exactly 32 bytes. Throws a message that never includes the key. */
export function parseEncryptionKey(base64: string): Buffer {
  const key = Buffer.from(base64, "base64");
  if (key.length !== KEY_BYTES) throw new Error(`The encryption key must be ${KEY_BYTES} bytes, base64 encoded`);
  return key;
}

/**
 * Encrypts a secret (a bank access token) for storage with AES-256-GCM. Every call uses a fresh random IV, so the same
 * token never encrypts to the same text twice. The result is `v1:` plus base64 of IV, auth tag and ciphertext.
 */
export function encryptToken(plaintext: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `${VERSION}:${Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64")}`;
}

/** Reverses `encryptToken`. Throws if the value was changed or the key is wrong (GCM authenticates the data). */
export function decryptToken(payload: string, key: Buffer): string {
  const [version, body] = payload.split(":");
  if (version !== VERSION || !body) throw new Error("Unrecognised encrypted value");
  const bytes = Buffer.from(body, "base64");
  if (bytes.length < IV_BYTES + TAG_BYTES) throw new Error("Unrecognised encrypted value");

  const decipher = createDecipheriv(ALGORITHM, key, bytes.subarray(0, IV_BYTES));
  decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
}
