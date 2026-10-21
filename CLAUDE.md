@apps/web/AGENTS.md

# Budget App

A personal finance and budgeting app (accounts, transactions, budgets, reports), built one feature at a time. It starts as a responsive web app and will gain an iOS/Android app, so **code is organized to be shared across platforms**.

## Monorepo layout (Turborepo + pnpm workspaces)

```
apps/
  web/            Next.js 16 web app (responsive, later a PWA)       @budget/web
  mobile/         Expo + React Native app (planned)                   @budget/mobile
packages/
  core/           Pure TS business logic: money, budgets, rules, CSV  @budget/core
  validators/     Zod schemas shared by forms, API, mobile (Phase 1)  @budget/validators
  db/             Drizzle schema, migrations, Postgres client (Ph 1)  @budget/db
  auth/           Better Auth config for web + Expo (Phase 1)         @budget/auth
  api/            tRPC routers: the only place data is read/written   @budget/api
tooling/
  typescript/     Shared tsconfig (base.json)                         @budget/tsconfig
```

Create a package only when the phase that needs it starts. Internal packages export TypeScript source directly (`"exports": { ".": "./src/index.ts" }`); add each one used by the web app to `transpilePackages` in `apps/web/next.config.ts`.

## Where code goes (cross-platform rules)

- **Business logic never lives in an app.** Calculations, parsing and rules go in `packages/core` (pure functions, no React, no DB, no Node- or browser-only APIs) with Vitest tests next to them.
- **All data access goes through tRPC procedures in `packages/api`.** Web and mobile both call it. Do not put business logic in Next.js server actions or route handlers; those may only be thin adapters to `packages/api`.
- Zod schemas live in `packages/validators` and are reused by forms (web + mobile) and API input.
- UI is per platform: `apps/web` uses shadcn/ui + Tailwind; `apps/mobile` will use React Native + NativeWind. Share logic and hooks, not JSX.
- Packages must not import from `apps/*`.

## Stack

- **Web:** Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4 (configured in `apps/web/src/app/globals.css`, no `tailwind.config`), shadcn/ui on Base UI (`apps/web/components.json`, style `base-nova`).
  - Add shadcn components from `apps/web`: `pnpm dlx shadcn@latest add <name>`.
  - Import alias `@/*` → `apps/web/src/*` (web app only; packages use relative imports).
- **Planned:** PostgreSQL + Drizzle ORM, Better Auth, tRPC + TanStack Query, Zod, React Hook Form, TanStack Table, Recharts, Playwright, Expo + Expo Router + NativeWind + EAS Build.
- **pnpm** only. Never use npm or yarn. Add deps to the right workspace: `pnpm --filter @budget/web add <pkg>`; root-only tools use `pnpm add -Dw <pkg>`.

## Commands (run from repo root)

- `pnpm dev`: start everything (web at http://localhost:3000)
- `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`: run through Turborepo across all workspaces
- One workspace only: `pnpm --filter @budget/core test`

Before saying a task is done, run `pnpm lint && pnpm typecheck && pnpm test && pnpm build` and fix any failures.

## Web conventions

- Default to Server Components; add `"use client"` only for interactivity.
- Mobile-first responsive layouts: design for ~375px wide first, then `sm:`/`md:`/`lg:`. No horizontal scrolling except inside data tables.
- Folder layout: routes in `src/app`, shared UI in `src/components`, feature components in `src/components/<feature>`, helpers in `src/lib`.

## Financial data rules (non-negotiable)

- **Money is never a JS float.** Amounts are integer cents (`Cents` from `@budget/core`; Postgres `bigint` or `numeric(14,2)`). Use `parseAmountToCents` for input and `formatCents` for display.
- Store timestamps in UTC; convert to the user's timezone for display. Transaction dates are calendar dates (`date`), not timestamps.
- **Every database query is scoped to the current user** (`userId`/`householdId`). Never trust an ID from the client without checking ownership.
- Never log transaction data, account numbers, or tokens. Encrypt third-party access tokens (e.g. Plaid) at rest.
- Secrets live in `.env.local` (git-ignored). When adding a new env var, also add it to `.env.example`.

## Workflow

- One feature per branch (`feat/<name>`) and per pull request; keep PRs small.
- Use plan mode for anything beyond a small change.
- Every function added to `packages/core` gets tests.

## Roadmap

0. Setup ✅: Next.js, Tailwind, shadcn/ui, Turborepo monorepo, `@budget/core`
1. Foundation: app shell (responsive sidebar / mobile nav), Postgres + Drizzle (`db`), Better Auth (`auth`), tRPC (`api`), CI, deploy to Vercel
2. Core data model: accounts, transactions, categories
3. Transactions: table, filters, CSV import, rules, splits
4. Budgeting: monthly category budgets, rollover
5. Dashboard and reports: net worth, cash flow, spending charts
6. Mobile app: Expo app in `apps/mobile` reusing `api`, `auth`, `validators`, `core`; PWA for web
7. Bank sync: Plaid sandbox, background sync
8. Smart features: recurring detection, goals, AI categorization
9. Polish: households, 2FA, export, security review
