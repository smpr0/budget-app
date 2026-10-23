// Explicit, opt-in integration check against the configured Neon sandbox.
// Creates only synthetic records and removes its own users/households in finally.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

if (!process.argv.includes("--run")) {
  console.error("Start the app, then run: node scripts/neon-smoke.mjs --run");
  process.exit(1);
}
process.loadEnvFile(new URL("../.env.local", import.meta.url));
const requireDb = createRequire(new URL("../packages/db/package.json", import.meta.url));
const postgres = requireDb("postgres");
const connection = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
assert(new URL(connection).hostname.endsWith(".neon.tech"), "Expected a Neon database");
const base = new URL(process.env.BETTER_AUTH_URL).origin;
assert(["localhost", "127.0.0.1"].includes(new URL(base).hostname), "Run against the local app only");
const sql = postgres(connection, { max: 1 });
const run = randomUUID();
const emails = [0, 1].map((n) => `neon-smoke-${run}-${n}@budget-app.test`);
const password = randomUUID() + randomUUID();

async function auth(path, body, cookie = "") {
  return fetch(`${base}/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, cookie },
    body: JSON.stringify(body),
  });
}
function cookies(response) {
  return response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
}
async function rpc(path, { input, cookie = "", mutation = false } = {}) {
  const payload = JSON.stringify({ json: input });
  const url = `${base}/api/trpc/${path}${!mutation && input !== undefined ? `?input=${encodeURIComponent(payload)}` : ""}`;
  const response = await fetch(url, {
    method: mutation ? "POST" : "GET",
    headers: { "content-type": "application/json", origin: base, cookie },
    ...(mutation ? { body: payload } : {}),
  });
  const result = await response.json();
  return { status: response.status, data: result.result?.data?.json };
}
function pass(label) { console.log(`PASS ${label}`); }

try {
  await sql`select 1`;
  pass("Neon TLS connection");
  assert.equal((await rpc("account.list")).status, 401);
  pass("API rejects signed-out access");
  const sessions = [];
  for (const email of emails) {
    const response = await auth("sign-up/email", { name: "Neon Smoke Test", email, password });
    assert.equal(response.status, 200, "Sign-up must succeed");
    const body = await response.json();
    assert(body.user?.id, "Sign-up must return a user");
    const session = cookies(response);
    assert(session.includes("session_token"), "Sign-up must issue a session");
    sessions.push(session);
  }
  pass("Sign-up creates users and sessions through the real server");
  const [cookie, otherCookie] = sessions;
  const created = await rpc("account.create", {
    cookie, mutation: true,
    input: { name: "Neon smoke account", type: "checking", openingBalanceCents: 10000 },
  });
  assert.equal(created.status, 200);
  assert(created.data?.id);
  const accountId = created.data.id;
  const transaction = await rpc("transaction.create", {
    cookie, mutation: true,
    input: { accountId, categoryId: null, date: new Date().toISOString().slice(0, 10), amountCents: -1250, merchant: "Synthetic smoke purchase" },
  });
  assert.equal(transaction.status, 200);
  const accountList = await rpc("account.list", { cookie });
  assert.equal(accountList.status, 200);
  assert.equal(accountList.data.items.find((item) => item.id === accountId)?.balanceCents, 8750);
  const rows = await sql`select amount_cents from transactions where id = ${transaction.data.id} and account_id = ${accountId}`;
  assert.equal(Number(rows[0]?.amount_cents), -1250);
  pass("Account and transaction writes persist in Neon; API balance is correct");
  const otherList = await rpc("account.list", { cookie: otherCookie });
  assert.equal(otherList.status, 200);
  assert(!otherList.data.items.some((item) => item.id === accountId));
  const forbidden = await rpc("account.update", {
    cookie: otherCookie, mutation: true,
    input: { id: accountId, name: "Unauthorized edit", type: "checking", openingBalanceCents: 0 },
  });
  assert.equal(forbidden.status, 404);
  pass("Second user cannot read or modify the first user's account");
  const signOut = await auth("sign-out", {}, cookie);
  assert.equal(signOut.status, 200);
  assert.equal((await rpc("account.list", { cookie })).status, 401);
  const signIn = await auth("sign-in/email", { email: emails[0], password });
  assert.equal(signIn.status, 200);
  const signedInList = await rpc("account.list", { cookie: cookies(signIn) });
  assert.equal(signedInList.status, 200);
  assert(signedInList.data.items.some((item) => item.id === accountId));
  pass("Sign-out revokes the session; sign-in restores access to persisted data");
  for (const page of ["/dashboard", "/accounts", "/transactions", "/budget"]) {
    const response = await fetch(`${base}${page}`, { headers: { cookie: cookies(signIn) } });
    assert.equal(response.status, 200, `${page} must render`);
    const html = await response.text();
    assert(html.includes("<!DOCTYPE html>"), `${page} must return HTML`);
  }
  pass("Authenticated dashboard, accounts, transactions, and budget pages render");
} catch (error) {
  // Never print responses, database errors, credentials, or session cookies.
  console.error(`FAIL ${error instanceof assert.AssertionError ? error.message : "Integration request failed (details suppressed to protect credentials)"}`);
  process.exitCode = 1;
} finally {
  try {
    // Look up only the unique addresses generated by this run, including a partial sign-up.
    const createdUsers = await sql`select id from "user" where email in ${sql(emails)}`;
    const ids = createdUsers.map((user) => user.id);
    if (ids.length) {
      const households = await sql`select household_id from household_members where user_id in ${sql(ids)}`;
      for (const { household_id: id } of households) await sql`delete from households where id = ${id}`;
      await sql`delete from "user" where id in ${sql(ids)}`;
    }
    pass("Synthetic test users and household data removed");
  } catch {
    console.error("FAIL Test cleanup; inspect only this run's synthetic test records");
    process.exitCode = 1;
  }
  await sql.end();
}
