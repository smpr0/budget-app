# FIRE — Financial Independence

**Build your freedom.** Budget with purpose, track your progress, and work toward financial independence.

The Green theme uses mostly white and neutral surfaces, very light green background hints and restrained sage accents, with light and dark appearances. See [brand requirements](docs/BRD.md#fire-brand-and-green-theme).

A personal finance and budgeting app for web and (soon) mobile, built as a Turborepo monorepo.

| Workspace | What it is |
| --- | --- |
| `apps/web` | Next.js 16 web app: dashboard, accounts, transactions, budgets, recurring bills, goals, reports (Recharts), settings, auth |
| `apps/mobile` | Expo (React Native) iPhone app, in progress: sign in / sign up / sign out and Home, Accounts, Activity, Budget and More tabs, with add / edit / delete for transactions and accounts, budget editing, bank connections with Sync now, and read-mostly Recurring and Goals screens |
| `packages/api` | tRPC API: the one place app data is read and written (shared by the web and mobile apps), including the Plaid bank-sync engine |
| `packages/auth` | Better Auth (email + password, two-factor, reset and verification) |
| `packages/email` | Email sending (Resend, or a development outbox) and the email templates |
| `packages/db` | Drizzle ORM schema, migrations and Postgres client |
| `packages/core` | Shared business logic (money, dates, accounts, CSV import and export writing, rules, splits, budgets, report series and chart helpers, Plaid mapping, recurring-bill detection, goals, households, device descriptions) |
| `packages/validators` | Zod schemas shared by forms and the API |
| `tooling/typescript` | Shared TypeScript config |

## What it does

- **Accounts** (checking, savings, cards, loans, investments) with balances and net worth.
- **Transactions**: add / edit / delete, search and filters, bulk edit, CSV import with column mapping and duplicate detection, auto-categorisation rules, transfers between accounts, and splits across categories.
- **Budgets**: monthly budget per category with progress bars and optional rollover.
- **Bank sync** (optional): link a bank through Plaid and its accounts and transactions arrive on their own, with your category rules applied and balances matching the bank. Works with Plaid's free sandbox (fake banks) today; see "Bank sync" below.
- **Recurring bills and subscriptions**: regular charges and paychecks are found for you (3 or more at a regular interval); keep or dismiss each one. Tracked bills show paid, due or overdue, price changes are flagged, and an Upcoming bills card sits on the dashboard.
- **Savings goals**: a target, an optional date, and the accounts you save in (a share of each, never more than 100% of an account across goals). Each goal shows progress, the monthly amount needed and a projected finish, and sets aside its monthly amount in the Budget.
- **Households**: invite a partner with a link, share accounts, budgets, goals and bills, mark any account private, and see who last edited a transaction. Anyone can leave and keep their own accounts.
- **Security and your data**: two-factor sign-in (authenticator app), a list of signed-in devices you can sign out, change password, download everything as a ZIP of CSVs, and delete your account. See [docs/SECURITY.md](docs/SECURITY.md).
- **Email** (optional, Resend): password reset, email confirmation, emailed household invites and a new-device sign-in notice. Without a key, mail is written to `.data/outbox` so you can try every flow locally.
- **Dashboard** with net worth and this month's spending, income and cash flow.
- **Reports**: pick a range (3, 6, 12 or 24 months, or year to date) to see net worth over time, cash flow by month and spending by category, each as a chart with a table view. The dashboard shows a net-worth trend and your top spending categories this month.

Planned: the deploy, then real-bank sync and scheduled sync, an email service (password reset, emailed invites, alerts), debt payoff plans, forecasting. AI features (categorisation, an assistant) are deliberately not planned.

## Documentation

| Doc | What's in it |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the pieces fit, request flow, data model, design decisions, testing, known pitfalls, environment variables |
| [docs/FEATURES.md](docs/FEATURES.md) | Roadmap status, pages, behaviour of each feature, full tRPC API reference, what's next |
| [docs/SECURITY.md](docs/SECURITY.md) | What protects your data, the checks that run on every change, findings and fixes, what is still open |
| [docs/BRD.md](docs/BRD.md) | Business requirements: every requirement with its built status, acceptance criteria checks, data model, phasing, open questions, UX |
| [docs/flows.md](docs/flows.md) | Every user flow as built (sign-up, two-factor, bank connect, import, households, export and delete, ...) as numbered steps and Mermaid diagrams |
| [docs/screenshots/](docs/screenshots/) | Screenshots of every screen at desktop and phone width (indexed in the BRD, section 8.3) |
| [CLAUDE.md](CLAUDE.md) | Working rules and conventions for contributors and AI assistants |

**Stack:** Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Recharts, tRPC, TanStack Query, Drizzle, PostgreSQL, Better Auth (with two-factor), Plaid (bank sync), Zod, Vitest, Turborepo, pnpm; Expo and React Native for the iPhone app.

## Getting started

Requirements: Node.js 22+ and pnpm 12. The pnpm version is pinned in `package.json`; run `corepack enable` once and your shell uses it automatically. No Docker needed: local development uses [PGlite](https://pglite.dev), a full Postgres that runs inside Node.

```bash
pnpm install
cp .env.example .env.local
```

Open `.env.local` and set `BETTER_AUTH_SECRET` to a random string of 32+ characters. This command prints one and works on Windows, macOS and Linux:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Then start the app:

```bash
pnpm dev                        # starts the database (PGlite, port 5433, unless DATABASE_URL points elsewhere) and the web app
pnpm db:migrate                 # in a second terminal, first run only (and after schema changes)
```

Open http://localhost:3000 and create an account. The local database starts empty and lives in `.data/pglite` (git-ignored); delete that folder to reset it.

Run `pnpm db:migrate` again whenever you pull changes that add a migration in `packages/db/drizzle/`. If you see database errors after pulling, that is usually why.

To use a regular Postgres instead (one installed on your computer, Docker, Neon, Supabase), set `DATABASE_URL` in `.env.local`, raise `DATABASE_POOL_MAX` (1 is only for local PGlite) and run `pnpm db:migrate`. `pnpm dev` then skips the PGlite server on its own, because `DATABASE_URL` no longer points at port 5433.

**Using a Postgres installed on your computer** (tested with PostgreSQL 18 on Windows): create a login and a database for the app, once, as the Postgres superuser (psql asks for its password):

```sql
CREATE ROLE budget_app LOGIN PASSWORD 'choose-a-password';
CREATE DATABASE budget_app OWNER budget_app;
```

then set `DATABASE_URL="postgres://budget_app:choose-a-password@localhost:5432/budget_app"` and `DATABASE_POOL_MAX=10` in `.env.local` and run `pnpm db:migrate`. The new database is empty: sign up again. To go back to PGlite, restore the commented line `.env.local` keeps (or the values from `.env.example`).

### Environment variables

All apps and packages read one `.env.local` at the repo root (copy [`.env.example`](.env.example); it is git-ignored, never commit it).

| Variable | Local development | Production |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://postgres:postgres@localhost:5433/postgres` (the PGlite server started by `pnpm dev`) | Your Postgres connection string (e.g. from Neon) |
| `DATABASE_URL_UNPOOLED` | Optional; leave empty for local Postgres/PGlite | Neon's direct connection string, used by migrations and Drizzle Kit; the app keeps using the pooled `DATABASE_URL` |
| `DATABASE_POOL_MAX` | `1` (local PGlite can't handle overlapping queries) | `10` (the default when unset) |
| `BETTER_AUTH_SECRET` | Any random 32+ character string | A different random 32+ character string |
| `BETTER_AUTH_URL` | `http://localhost:3000` | The public URL of the deployed app |
| `PLAID_CLIENT_ID`, `PLAID_SECRET` | Optional: your Plaid **sandbox** keys | Optional: production keys, once you have a Plaid plan for real banks |
| `PLAID_ENV` | `sandbox` | `production` |
| `PLAID_TOKEN_ENCRYPTION_KEY` | Optional: 32 random bytes, base64 | A different one. Back it up: changing it makes linked banks unreadable |
| `RESEND_API_KEY` | Optional: a [Resend](https://resend.com) key (sending access); empty means mail goes to `.data/outbox` | Optional, same |
| `EMAIL_FROM` | Optional: Resend's test sender (only delivers to your own Resend address) | `FIRE <noreply@yourdomain.com>` on a domain you verified |
| `EMAIL_DELIVERY` | Optional: `outbox` to keep mail local even with a key | Leave empty |

The Plaid and email variables are all optional: with any Plaid one missing, bank sync is simply off; with no Resend key, email goes to `.data/outbox`. `pnpm --filter @budget/email send-test you@yourdomain.com` sends one real test message.

### Bank sync (optional)

1. Create a free account at [dashboard.plaid.com](https://dashboard.plaid.com) and copy your **sandbox** `client_id` and `secret` (Developers, then Keys) into `.env.local`. Never paste them anywhere else.
2. Generate the encryption key and put it in `.env.local` as `PLAID_TOKEN_ENCRYPTION_KEY`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

3. Run `pnpm db:migrate` (once, for the bank-sync tables), restart `pnpm dev`, open Settings, and press **Connect a bank**. In the sandbox, choose any test bank and sign in with `user_good` / `pass_good`.

Sandbox banks are fake: their data lives only in your local database, and you can delete it (delete the accounts, or reset `.data/pglite`). Real banks need a Plaid plan and the deployed HTTPS site; see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) ("Bank sync").

### Mobile app (in progress)

`apps/mobile` is an Expo SDK 58 app you can open on an iPhone with the free **Expo Go** app. Your phone and PC must be on the same Wi-Fi, and `pnpm dev` (the web app and database) must be running: the phone talks to it.

```bash
cp apps/mobile/.env.example apps/mobile/.env.local   # then put your PC's Wi-Fi address in it (not localhost)
pnpm --filter @budget/mobile start                    # shows a QR code; scan it with the iPhone camera
pnpm --filter @budget/mobile exec expo start --web    # or preview the screens in a browser (sign-in can't complete there)
```

Sign in with the same account you use on the web app.

If the phone can't connect, your PC probably advertises a VPN address. Set your Wi-Fi address first (PowerShell: `$env:REACT_NATIVE_PACKAGER_HOSTNAME = '192.168.x.x'`). Details and pitfalls are in [CLAUDE.md](CLAUDE.md) ("Mobile (Expo)").

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the local database and the web app |
| `pnpm build` | Production build |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript |
| `pnpm test` | Unit and API integration tests (Vitest; the API tests run against in-memory PGlite, no database needed) |
| `pnpm --filter @budget/core test` | Tests for one workspace |
| `pnpm db:generate --name <change>` | Create a migration from schema changes |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:studio` | Browse the database in Drizzle Studio |

CI runs lint, typecheck, test and build on every pull request, plus a security audit (`pnpm audit --prod --audit-level=high`) that also runs every Monday. [Dependabot](.github/dependabot.yml) opens weekly pull requests for dependency updates.

## Deploying (Vercel + Neon)

1. Create a free Postgres database on [Neon](https://neon.com). To manage it with the CLI, install `neon`, run `neon init -y --org-id <org> --project-id <project> --branch <branch> --services postgres`, then `neon deploy`. In this pnpm workspace, install generated dependencies with `pnpm add -w @neon/config @neon/env` if init reports `ERR_PNPM_ADDING_TO_ROOT`.
2. `neon deploy` applies `neon.ts` and merges `DATABASE_URL` (pooled), `DATABASE_URL_UNPOOLED` (direct), and `NEON_BRANCH` into `.env.local`. Keep the existing Better Auth settings. Run `pnpm db:migrate`; migrations automatically use the direct URL when available. With manual setup, paste both connection strings into `.env.local` instead. Never commit them.
3. Import the GitHub repo on [Vercel](https://vercel.com) with **Root Directory** set to `apps/web` (Vercel detects pnpm and Turborepo).
4. Add the environment variables from the table above in Vercel, using the **Production** column: `DATABASE_URL`, `DATABASE_POOL_MAX` (`10`; don't copy the local value `1`), `BETTER_AUTH_SECRET` (a new random value) and `BETTER_AUTH_URL` (your Vercel URL, e.g. `https://budget-app.vercel.app`).

Neon hosts Postgres only in this setup. Better Auth and tRPC remain in the Next.js server; `auth: false` in `neon.ts` leaves Neon managed Auth disabled. The existing Drizzle/postgres-js driver is retained for the Node.js runtime. No database URL belongs in browser or Expo public environment variables.

To verify a Neon sandbox, run `npm run build`, then `pnpm --filter @budget/web start`. In a second terminal run `node scripts/neon-smoke.mjs --run`. This opt-in check requires `BETTER_AUTH_URL` to point to localhost and `DATABASE_URL` to point to Neon. It creates synthetic users, checks API persistence, balances, session revocation, cross-household isolation and authenticated pages, then removes only the test households/users it created. See [docs/NEON-SETUP.md](docs/NEON-SETUP.md) for the current setup and verification.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together and [CLAUDE.md](CLAUDE.md) for conventions and the roadmap.
