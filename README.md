# Budget App

A personal finance and budgeting app for web and (soon) mobile, built as a Turborepo monorepo.

| Workspace | What it is |
| --- | --- |
| `apps/web` | Next.js 16 web app: dashboard, accounts, transactions, categories, auth |
| `packages/api` | tRPC API: the one place app data is read and written (shared with the future mobile app) |
| `packages/auth` | Better Auth (email + password) |
| `packages/db` | Drizzle ORM schema, migrations and Postgres client |
| `packages/core` | Shared business logic (money math, accounts, dates, default categories) |
| `packages/validators` | Zod schemas shared by forms and the API |
| `tooling/typescript` | Shared TypeScript config |

**Stack:** Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, tRPC, TanStack Query, Drizzle, PostgreSQL, Better Auth, Zod, Vitest, Turborepo, pnpm.

## Getting started

Requirements: Node.js 22+ and pnpm. No Docker needed: local development uses [PGlite](https://pglite.dev), a full Postgres that runs inside Node.

```bash
pnpm install
cp .env.example .env.local      # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm dev                        # starts the database (port 5433) and the web app
pnpm db:migrate                 # in a second terminal, first run only (and after schema changes)
```

Open http://localhost:3000 and create an account.

To use a regular Postgres instead (Docker, Neon, Supabase), set `DATABASE_URL` in `.env.local`, raise `DATABASE_POOL_MAX` (1 is only for local PGlite) and run `pnpm db:migrate`.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the local database and the web app |
| `pnpm build` | Production build |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | TypeScript |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm db:generate --name <change>` | Create a migration from schema changes |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:studio` | Browse the database in Drizzle Studio |

CI runs lint, typecheck, test and build on every pull request.

## Deploying (Vercel + Neon)

1. Create a free Postgres database on [Neon](https://neon.tech) and copy its connection string.
2. Apply migrations to it: set `DATABASE_URL` to the Neon string in `.env.local` temporarily and run `pnpm db:migrate`.
3. Import the GitHub repo on [Vercel](https://vercel.com) with **Root Directory** set to `apps/web` (Vercel detects pnpm and Turborepo).
4. Add environment variables in Vercel: `DATABASE_URL`, `BETTER_AUTH_SECRET` (a new random value), `BETTER_AUTH_URL` (your Vercel URL, e.g. `https://budget-app.vercel.app`).

See [CLAUDE.md](CLAUDE.md) for architecture rules, conventions and the roadmap.
