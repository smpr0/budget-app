// Looks through what is shipped to browsers and phones for anything that must stay on the server.
//
//   pnpm build                                                       (writes apps/web/.next)
//   pnpm --filter @budget/mobile exec expo export --platform ios --output-dir <dir> --no-bytecode
//   node scripts/check-bundles.mjs [<ios export dir>]
//
// It checks two things in every JavaScript file it finds:
//   1. the real values of your secrets (read from .env.local, never printed), and
//   2. names that only exist in server code (Plaid and encryption code, the database layer).
// It exits with 1 if anything is found, and prints only which check matched and in which file.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

/** Values from .env.local that are secrets (long enough to be unique, and not the public URLs). */
function secretValues() {
  const path = join(root, ".env.local");
  if (!existsSync(path)) return [];
  const secretNames = /SECRET|KEY|PASSWORD|TOKEN|DATABASE_URL/;
  return readFileSync(path, "utf8")
    .split(/\r?\n/)
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter((match) => match && secretNames.test(match[1]))
    .map((match) => ({ name: match[1], value: match[2].replace(/^"|"$/g, "") }))
    .filter(({ value }) => value.length >= 12);
}

// (The name BETTER_AUTH_SECRET is not listed: the better-auth library's own client code mentions it in an
// environment-variable reader. That is only a name; the value check above is what protects the secret.)
const SERVER_ONLY = [
  "PLAID_SECRET",
  "PLAID_CLIENT_ID",
  "PLAID_TOKEN_ENCRYPTION_KEY",
  "createPlaidGateway",
  "encryptToken",
  "decryptToken",
  "aes-256-gcm",
  "@budget/db",
  "pglite",
  "scanRecurring",
  "syncItem",
];

function* javascriptFiles(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* javascriptFiles(path);
    else if (/\.(js|mjs|hbc)$/.test(entry)) yield path;
  }
}

const targets = [
  { label: "web (client assets)", dir: join(root, "apps/web/.next/static") },
  ...(process.argv[2] ? [{ label: "iOS bundle", dir: process.argv[2] }] : []),
];

const secrets = secretValues();
let problems = 0;
let scanned = 0;

for (const { label, dir } of targets) {
  if (!existsSync(dir)) {
    console.log(`${label}: ${relative(root, dir)} not found: build it first`);
    problems++;
    continue;
  }
  for (const file of javascriptFiles(dir)) {
    const text = readFileSync(file, "latin1");
    scanned++;
    for (const { name, value } of secrets) {
      if (text.includes(value)) {
        console.log(`PROBLEM  ${label}: the value of ${name} is in ${relative(root, file)}`);
        problems++;
      }
    }
    for (const needle of SERVER_ONLY) {
      if (text.includes(needle)) {
        console.log(`PROBLEM  ${label}: server-only text "${needle}" is in ${relative(root, file)}`);
        problems++;
      }
    }
  }
}

console.log(`Checked ${scanned} files and ${secrets.length} secret values: ${problems === 0 ? "nothing found." : `${problems} problem(s).`}`);
process.exit(problems === 0 ? 0 : 1);
