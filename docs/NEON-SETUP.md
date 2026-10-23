# Neon sandbox setup

The workspace is linked to project `shy-pond-64984107`, organization `org-muddy-fire-06788295`, branch `production`. This is the selected personal testing database; the branch name does not make the local app a publicly deployed website.

## Services and connections

- `neon.ts` declares Postgres-only configuration with managed Auth disabled. The existing Better Auth server and tRPC API remain in Next.js.
- `.neon` records the selected project/branch and is ignored by Git.
- `neon deploy` reconciles this configuration and pulls `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and `NEON_BRANCH` into the existing `.env.local` without requiring credentials in code.
- The app keeps Drizzle's `postgres-js` driver and uses the pooled `DATABASE_URL`. This app runs on Node.js, not an edge runtime.
- Migrations and Drizzle Kit prefer `DATABASE_URL_UNPOOLED`; local Postgres/PGlite can omit it and fall back to `DATABASE_URL`.
- Before the first env pull, existing env files were backed up privately in ignored `.data/neon-setup/`. Treat those backups as secrets too.
- Local data is not copied into Neon. The existing Drizzle migrations initialize the schema.

## Repeat deployment and migration

```powershell
neon deploy
pnpm db:migrate
npm run build
pnpm --filter @budget/web start
```

The selected branch is read from `.neon`. Check it before deploying or migrating. `neon deploy` configures the database services; it does not publish the Next.js website. Vercel hosting remains a separate step.

If init reports `ERR_PNPM_ADDING_TO_ROOT`, install its dependencies explicitly with `pnpm add -w @neon/config @neon/env`. An unrelated agent plugin installation failure does not invalidate a successful `neon deploy`.

## End-to-end verification

With the production app running at the localhost URL configured in `BETTER_AUTH_URL`, execute:

```powershell
node scripts/neon-smoke.mjs --run
```

This is an explicit integration test against the configured remote Neon database. It requires a localhost app URL and a Neon database hostname, generates synthetic test users with unique addresses/passwords, and removes its own household/user data in `finally`. It prints pass/fail labels without database URLs, session cookies, passwords, or financial response payloads.

Verified on 2026-10-23:

```text
neon deploy: Utilized services: Postgres; Pulled 3 Neon variables into .env.local
pnpm db:migrate: Migrations applied.
npm run build: Tasks: 1 successful, 1 total
PASS Neon TLS connection
PASS API rejects signed-out access
PASS Sign-up creates users and sessions through the real server
PASS Account and transaction writes persist in Neon; API balance is correct
PASS Second user cannot read or modify the first user's account
PASS Sign-out revokes the session; sign-in restores access to persisted data
PASS Authenticated dashboard, accounts, transactions, and budget pages render
PASS Synthetic test users and household data removed
```

Additional checks passed: `pnpm lint` (2 tasks), `pnpm typecheck` (8 tasks), `pnpm exec turbo run test --concurrency=1` (5 tasks; 1,143 tests passed, 11 opt-in mobile integration tests skipped), and `pnpm security:bundles` (69 browser JavaScript files and 6 configured secret values checked; nothing found).

The first parallel `pnpm test` run failed with a Windows `EPERM` while unlinking a shared Vitest cache file. Running workspace test tasks sequentially resolved it without changing application code. The initial CLI install also needed network-enabled execution. `neon init` initially failed on the pnpm workspace-root dependency check; after dependencies were installed, a repeated init hit an unrelated Claude plugin error. The Codex plugin installed, the generated configuration was retained, and `neon deploy` completed successfully.

Only Postgres was requested and provisioned. Plaid, email delivery, native-device behavior, and public Vercel hosting are separate from this test.
