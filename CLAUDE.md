@AGENTS.md

# Budget App

A personal finance and budgeting app (accounts, transactions, budgets, reports), built one feature at a time.

## Stack

- **Next.js 16 (App Router) + React 19 + TypeScript** (strict). Source lives in `src/`; import alias `@/*` → `src/*`.
- **Tailwind CSS v4** (configured in `src/app/globals.css`; there is no `tailwind.config` file).
- **shadcn/ui** on Base UI (`components.json`, style `base-nova`). Add components with `pnpm dlx shadcn@latest add <name>`; they land in `src/components/ui/` and may be edited.
- **pnpm** is the package manager. Never use npm or yarn.
- Planned (do not add until the phase that needs it): PostgreSQL + Drizzle ORM, Better Auth, Zod, React Hook Form, TanStack Query/Table, Recharts, Vitest, Playwright.

## Commands

- `pnpm dev`: start the dev server at http://localhost:3000
- `pnpm build`: production build
- `pnpm lint`: ESLint
- `pnpm typecheck`: TypeScript check

Before saying a task is done, run `pnpm lint && pnpm typecheck && pnpm build` and fix any failures.

## Conventions

- Default to Server Components; add `"use client"` only for interactivity.
- Use server actions or route handlers for writes; validate all input with Zod at the boundary.
- Folder layout: routes in `src/app`, shared UI in `src/components`, feature components in `src/components/<feature>`, server-only code (db, auth, queries) in `src/server`, helpers in `src/lib`.
- Keep components small; prefer composition over large prop lists.

## Financial data rules (non-negotiable)

- **Money is never a JS float.** Store amounts as integer cents (`bigint`/`integer`) or Postgres `numeric(14,2)`; format only at display time.
- Store timestamps in UTC; convert to the user's timezone for display. Transaction dates are calendar dates (`date`), not timestamps.
- **Every database query is scoped to the current user** (`userId`/`householdId`). Never trust an ID from the client without checking ownership.
- Never log transaction data, account numbers, or tokens. Encrypt third-party access tokens (e.g. Plaid) at rest.
- Secrets live in `.env.local` (git-ignored). When adding a new env var, also add it to `.env.example`.

## Workflow

- One feature per branch (`feat/<name>`) and per pull request; keep PRs small.
- Use plan mode for anything beyond a small change.
- Add tests for business logic (budget math, rules, imports) once Vitest is set up.

## Roadmap

0. Setup ✅: Next.js, Tailwind, shadcn/ui, git
1. Foundation: app shell/sidebar, Postgres + Drizzle, Better Auth, CI, deploy to Vercel
2. Core data model: accounts, transactions, categories
3. Transactions: table, filters, CSV import, rules, splits
4. Budgeting: monthly category budgets, rollover
5. Dashboard and reports: net worth, cash flow, spending charts
6. Bank sync: Plaid sandbox, background sync
7. Smart features: recurring detection, goals, AI categorization
8. Polish: households, 2FA, export, security review
