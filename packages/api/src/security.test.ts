import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { schema, type Database } from "@budget/db";
import { getTableConfig } from "drizzle-orm/pg-core";
import { beforeAll, describe, expect, it } from "vitest";

import { appRouter } from "./root";
import { callerFor, createTestDb } from "./test-utils";

let db: Database;

beforeAll(async () => {
  db = await createTestDb();
});

/** Calls a procedure by its dotted path ("account.list") on a caller. */
const callPath = (caller: unknown, path: string, input?: unknown) => {
  const fn = path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], caller) as (i?: unknown) => Promise<unknown>;
  return fn(input);
};

describe("every API procedure requires a signed-in user", () => {
  // The only public procedures, on purpose. Anything new has to be added here by a person who decided it is safe.
  const PUBLIC: string[] = [];
  const paths = Object.keys(appRouter._def.procedures);

  it("finds the procedures", () => {
    expect(paths.length).toBeGreaterThan(40);
  });

  it.each(paths.filter((path) => !PUBLIC.includes(path)))("%s rejects a signed-out caller", async (path) => {
    const anon = callerFor(db, null);
    // Bad or missing input must not matter: the session is checked before the input is.
    await expect(callPath(anon, path, undefined)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(callPath(anon, path, { id: "x", month: "2026-01" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe("every table of user data is scoped to a user and a household", () => {
  // Better Auth's own tables (users, sessions, linked sign-in accounts, one-time tokens).
  const AUTH_TABLES = new Set(["user", "session", "account", "verification"]);
  // The package's table objects come from the db package's copy of drizzle, so the types don't line up exactly.
  const configOf = (table: unknown) => getTableConfig(table as never);
  const tables = Object.values(schema).filter((value) => {
    try {
      return Boolean(configOf(value).name);
    } catch {
      return false; // an enum or a helper exported from the schema, not a table
    }
  });

  it("finds the tables", () => {
    expect(tables.length).toBeGreaterThan(10);
  });

  // Tables about households themselves: the column that ties each to a user, and (for invites) to the household.
  const HOUSEHOLD_TABLES: Record<string, string> = { households: "owner_id", household_members: "user_id", household_invites: "created_by" };
  // Owned by the person (the bank they linked, their authenticator secret), not by a household.
  const USER_ONLY_TABLES = new Set(["plaid_items", "two_factor", "known_devices", "dashboard_layouts", "saved_reports"]);

  /** `column` is not null and its foreign key to `target` is removed together with the parent. */
  const expectCascading = (name: string, column: string) => {
    const config = configOf(tables.find((table) => configOf(table).name === name));
    const found = config.columns.find((c) => c.name === column);
    expect(found, `${name} has no ${column} column`).toBeDefined();
    expect(found!.notNull).toBe(true);
    const foreignKey = config.foreignKeys.find((fk) => fk.reference().columns.some((c) => c.name === column));
    expect(foreignKey, `${name}.${column} has no foreign key`).toBeDefined();
    expect(foreignKey!.onDelete).toBe("cascade");
  };
  const names = tables.map((table) => configOf(table).name).filter((name) => !AUTH_TABLES.has(name));

  it.each(names.filter((name) => !(name in HOUSEHOLD_TABLES)))("%s has a user_id that is removed with the user", (name) => {
    expectCascading(name, "user_id");
  });

  it.each(names.filter((name) => !(name in HOUSEHOLD_TABLES) && !USER_ONLY_TABLES.has(name)))(
    "%s has a household_id that is removed with the household (queries filter on it)",
    (name) => {
      expectCascading(name, "household_id");
    },
  );

  it.each(Object.entries(HOUSEHOLD_TABLES))("%s is tied to its user through %s", (name, column) => {
    expectCascading(name, column);
  });

  it("household_members and household_invites are removed with their household", () => {
    expectCascading("household_members", "household_id");
    expectCascading("household_invites", "household_id");
  });
});

describe("shared data is filtered by household, never by user", () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? sources(`${dir}/${entry.name}`) : entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [`${dir}/${entry.name}`] : [],
    );
  const apiSrc = fileURLToPath(new URL("./", import.meta.url));

  it("no query in the api filters a shared table by user_id (only bank connections, an account's owner, household membership, dashboard layouts and saved reports are per person)", () => {
    const offenders = sources(apiSrc).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) => (/\b(?!plaidItems\b|accounts\b|householdMembers\b|dashboardLayouts\b|savedReports\b)\w+\.userId\b\s*,/.test(line) && /\b(eq|and|inArray)\(/.test(line) ? [`${file.slice(apiSrc.length)}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(offenders).toEqual([]);
  });
});

describe("source code never logs what it shouldn't", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url)); // packages/
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      if (entry === "node_modules" || entry === "dist" || entry === ".next") continue;
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry) && !entry.endsWith(".d.ts")) files.push(path);
    }
  };
  walk(root);

  // The only places allowed to call console.error: they log a safe line or a fixed message, never a message from the
  // database or the bank (see error-log.ts).
  const CONSOLE_ERROR_ALLOWED = new Set(["api/src/fetch-handler.ts"]);

  it("finds the source files", () => {
    expect(files.length).toBeGreaterThan(30);
  });

  /** True if a line of actual code (not a comment) matches. */
  const codeMatches = (file: string, pattern: RegExp) =>
    readFileSync(file, "utf8")
      .split(/\r?\n/)
      .some((line) => !/^\s*(\/\/|\/?\*)/.test(line) && pattern.test(line));
  const name = (file: string) => relative(root, file).replaceAll("\\", "/");

  // Command-line scripts that print a fixed message ("Migrations applied", which database host is in use).
  const CONSOLE_LOG_ALLOWED = new Set(["db/src/migrate.ts", "db/src/dev-server.ts"]);

  it("has no console.log, console.info or console.debug in the packages (apart from two scripts)", () => {
    const offenders = files.filter((file) => codeMatches(file, /console\.(log|info|debug)\(/)).map(name).filter((file) => !CONSOLE_LOG_ALLOWED.has(file));
    expect(offenders).toEqual([]);
  });

  it("only calls console.error or console.warn where that has been reviewed", () => {
    const offenders = files.filter((file) => codeMatches(file, /console\.(error|warn)\(/)).map(name).filter((file) => !CONSOLE_ERROR_ALLOWED.has(file));
    expect(offenders).toEqual([]);
  });
});

