import { createHmac, randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it, vi } from "vitest";

// Opt-in: runs the real Better Auth Expo client (the code the phone runs) against a real server. It needs the web app
// running with its database, so it is skipped unless you point it at one:
//
//   pnpm dev                                                                   (in one terminal)
//   MOBILE_INTEGRATION_URL=http://localhost:3000 pnpm --filter @budget/mobile test     (PowerShell: $env:MOBILE_INTEGRATION_URL=...)
//
// Each run creates throwaway users in that server's database: only ever use a local development database.
const baseURL = process.env.MOBILE_INTEGRATION_URL;
const describeIntegration = baseURL ? describe : describe.skip;

// The three phone-only modules the client imports are replaced by stand-ins. `createURL` supplies the "origin" the
// phone presents to the server, which we switch to test the server's trusted-origin rules.
const phone = vi.hoisted(() => ({ origin: "exp://192.168.0.28:8081/--/" }));
vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove() {} }) },
  Platform: { OS: "ios" },
}));
vi.mock("expo-constants", () => ({ default: { expoConfig: { scheme: "budgetapp" }, platform: {} } }));
vi.mock("expo-linking", () => ({ createURL: (path: string) => `${phone.origin}${path}` }));

/** The in-memory stand-in for the phone's secure storage. */
function createStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    getItemAsync: async (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    setItemAsync: async (key: string, value: string) => void items.set(key, value),
  };
}

async function newPhone(origin: string) {
  phone.origin = origin;
  const [{ createAuthClient }, { expoClient }, { twoFactorClient }] = await Promise.all([
    import("better-auth/react"),
    import("@better-auth/expo/client"),
    import("better-auth/client/plugins"),
  ]);
  return createAuthClient({
    baseURL: baseURL!,
    plugins: [expoClient({ scheme: "budgetapp", storagePrefix: "budgetapp", storage: createStorage() as never }), twoFactorClient()],
  });
}

/** The 6-digit code an authenticator app would show for a base32 secret right now (RFC 6238: SHA-1, 30 second steps). */
function authenticatorCode(base32Secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...base32Secret.toUpperCase().replace(/=+$/, "")].map((ch) => alphabet.indexOf(ch).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** An API call the way the app makes it: the session cookie sent by hand as a header. */
async function callMe(cookie: string) {
  const response = await fetch(`${baseURL}/api/trpc/user.me`, { headers: { Cookie: cookie }, credentials: "omit" });
  const body = (await response.json()) as { result?: { data: { json: { email: string; name: string } } } };
  return { status: response.status, me: body.result?.data.json };
}

describeIntegration("phone sign-in against the real server", () => {
  const email = `phone-test-${Date.now()}@budget-app.test`;
  const password = randomUUID(); // a throwaway password for a throwaway account
  let expoGo: Awaited<ReturnType<typeof newPhone>>;
  let savedCookie = "";

  beforeAll(async () => {
    expoGo = await newPhone("exp://192.168.0.28:8081/--/");
  });

  it("signs up, and the stored cookie works as an API credential", async () => {
    const result = await expoGo.signUp.email({ name: "Phone Test", email, password });
    expect(result.error).toBeNull();

    savedCookie = await expoGo.getCookie();
    expect(savedCookie).toContain("session_token");

    const { status, me } = await callMe(savedCookie);
    expect(status).toBe(200);
    expect(me).toMatchObject({ email, name: "Phone Test" });
  });

  it("refuses the API without the cookie", async () => {
    const response = await fetch(`${baseURL}/api/trpc/user.me`);
    expect(response.status).toBe(401);
  });

  it("signing out ends the session on the server, not just on the phone", async () => {
    await expoGo.signOut();
    const { status } = await callMe(savedCookie); // the old cookie, replayed
    expect(status).toBe(401);
  });

  it("rejects a wrong password with a message and no cookie", async () => {
    const result = await expoGo.signIn.email({ email, password: "definitely-wrong-1" });
    expect(result.error?.status).toBe(401);
    expect(result.error?.message).toMatch(/invalid/i);
    expect(await expoGo.getCookie()).not.toContain("session_token");
  });

  it("signs back in, from the production app scheme too", async () => {
    const standalone = await newPhone("budgetapp://");
    const result = await standalone.signIn.email({ email, password });
    expect(result.error).toBeNull();
    const { status, me } = await callMe(await standalone.getCookie());
    expect(status).toBe(200);
    expect(me?.email).toBe(email);
  });

  it("rejects an origin that isn't Expo Go or this app", async () => {
    const stranger = await newPhone("evil-app://");
    const result = await stranger.signIn.email({ email, password });
    expect(result.error).not.toBeNull();
    expect(result.error?.status).toBe(403);
  });
});

describeIntegration("two-factor sign-in on the phone against the real server", () => {
  const email = `phone-2fa-${Date.now()}@budget-app.test`;
  const password = randomUUID();
  let secret = "";
  let recoveryCodes: string[] = [];

  it("turns two-factor on (the web app does this; the phone only signs in)", async () => {
    const phoneA = await newPhone("budgetapp://");
    expect((await phoneA.signUp.email({ name: "Phone 2FA", email, password })).error).toBeNull();

    const enabled = await phoneA.twoFactor.enable({ password });
    expect(enabled.error).toBeNull();
    expect(enabled.data).toMatchObject({ method: "totp" });
    if (enabled.data?.method !== "totp") throw new Error("expected a TOTP setup");
    secret = new URL(enabled.data.totpURI).searchParams.get("secret")!;
    recoveryCodes = enabled.data.backupCodes;
    expect(recoveryCodes).toHaveLength(10);

    expect((await phoneA.twoFactor.verifyTotp({ code: authenticatorCode(secret) })).error).toBeNull();
    await phoneA.signOut();
  });

  it("after the password it asks for a code and gives no session yet", async () => {
    const phone = await newPhone("budgetapp://");
    const result = await phone.signIn.email({ email, password });
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ twoFactorRedirect: true });
    expect(await phone.getCookie()).not.toContain("session_token");
  });

  it("refuses a wrong code and gives no session", async () => {
    const phone = await newPhone("budgetapp://");
    await phone.signIn.email({ email, password });
    const wrong = await phone.twoFactor.verifyTotp({ code: "000000" });
    expect(wrong.error).not.toBeNull();
    expect(await phone.getCookie()).not.toContain("session_token");
  });

  it("signs in with the authenticator code, and the cookie then works as an API credential", async () => {
    const phone = await newPhone("budgetapp://");
    await phone.signIn.email({ email, password });
    const verified = await phone.twoFactor.verifyTotp({ code: authenticatorCode(secret) });
    expect(verified.error).toBeNull();
    const { status, me } = await callMe(await phone.getCookie());
    expect(status).toBe(200);
    expect(me?.email).toBe(email);
  });

  it("signs in with a recovery code, once", async () => {
    const [code] = recoveryCodes;
    const phone = await newPhone("budgetapp://");
    await phone.signIn.email({ email, password });
    expect((await phone.twoFactor.verifyBackupCode({ code: code! })).error).toBeNull();
    expect((await callMe(await phone.getCookie())).status).toBe(200);

    const again = await newPhone("budgetapp://");
    await again.signIn.email({ email, password });
    expect((await again.twoFactor.verifyBackupCode({ code: code! })).error).not.toBeNull();
  });
});
