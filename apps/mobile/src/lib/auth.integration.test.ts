import { randomUUID } from "node:crypto";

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
  const [{ createAuthClient }, { expoClient }] = await Promise.all([import("better-auth/react"), import("@better-auth/expo/client")]);
  return createAuthClient({
    baseURL: baseURL!,
    plugins: [expoClient({ scheme: "budgetapp", storagePrefix: "budgetapp", storage: createStorage() as never })],
  });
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
