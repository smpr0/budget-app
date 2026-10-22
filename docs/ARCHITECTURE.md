# Architecture

How the Budget App is put together and why. For day-to-day rules and conventions (what an AI assistant or a new contributor must follow), see [`CLAUDE.md`](../CLAUDE.md). For what each feature does and the API surface, see [`FEATURES.md`](FEATURES.md).

## The big picture

A personal finance app (accounts, transactions, budgets, reports). It is a **responsive web app today and will gain an iOS/Android app**, so the code is organised so that everything except the UI can be shared between platforms.

```
            ┌──────────────┐        ┌────────────────┐
            │  apps/web    │        │  apps/mobile   │  (Phase 6, in progress)
            │  Next.js UI  │        │  Expo / RN UI  │
            └──────┬───────┘        └───────┬────────┘
                   │  tRPC over HTTP        │
                   └───────────┬────────────┘
                               ▼
                    ┌─────────────────────┐
                    │    packages/api     │  tRPC routers: the ONLY place app
                    │  (session-scoped)   │  data is read or written
                    └───┬─────────┬───────┘
          uses          │         │          uses
   ┌────────────────┐   │         │   ┌─────────────────────┐
   │ packages/core  │◄──┘         └──►│    packages/db      │
   │ pure TS logic  │                 │ Drizzle + Postgres  │
   └────────────────┘                 └─────────────────────┘
   ┌────────────────┐                 ┌─────────────────────┐
   │ packages/      │                 │    packages/auth    │
   │ validators     │                 │ Better Auth (server │
   │ Zod schemas    │                 │ config + client)    │
   └────────────────┘                 └─────────────────────┘
```

## Monorepo layout (Turborepo + pnpm workspaces)

| Path | Package | Responsibility |
| --- | --- | --- |
| `apps/web` | `@budget/web` | Next.js 16 App Router UI (React 19, Tailwind v4, shadcn/ui on Base UI). Thin: pages and components only. |
| `apps/mobile` | `@budget/mobile` | Expo SDK 58 + React Native iPhone app (Expo Router, NativeWind 4). Reuses `core` and `validators` directly, and will call `api` over HTTP with the Better Auth session cookie. Never imports server code (enforced by ESLint). |
| `packages/core` | `@budget/core` | **All business logic**: money, dates, accounts/net worth, default categories, CSV parsing and mapping, rules matching, transfers naming, split validation, budget and rollover math, report series. Pure functions, no React, no DB, no browser/Node-only APIs. Vitest tests beside the code. |
| `packages/db` | `@budget/db` | Drizzle schema (`src/schema/`), generated SQL migrations (`drizzle/`), Postgres client, default-category seeding. |
| `packages/auth` | `@budget/auth` | Better Auth server config and browser client (email + password). |
| `packages/api` | `@budget/api` | tRPC routers (`src/routers/`), shared queries (`src/queries.ts`), the fetch handler. Integration tests run against in-memory PGlite with the real migrations. |
| `packages/validators` | `@budget/validators` | Zod schemas shared by browser forms and tRPC inputs, so the same rules validate in both places. |
| `tooling/typescript` | `@budget/tsconfig` | Shared `tsconfig` base. |

Internal packages export TypeScript source directly (`"exports": { ".": "./src/index.ts" }`). Packages never import from `apps/*`. A library dependency lives in the one package that owns it (`@trpc/server` only in `api`, `better-auth` only in `auth`).

## Request flow

1. **Browser → server.** Client Components call `useTRPC()` (TanStack Query + tRPC) and hit `POST/GET /api/trpc/[trpc]`, a thin route handler that forwards to `handleTRPCRequest` in `packages/api`. Auth requests go to `/api/auth/[...all]` → `auth.handler`.
2. **Auth and context.** The handler builds a context with the DB and the Better Auth session. `protectedProcedure` rejects signed-out callers; `ctx.session.user.id` is the only trusted user id.
3. **Procedure.** Zod validates input (schemas from `@budget/validators`); the procedure scopes every query by that user id, checks ownership of any ids the client sends, calls `@budget/core` for calculations, and talks to Postgres through Drizzle.
4. **Server Components** call procedures directly through `getApi()` (`apps/web/src/trpc/server.ts`), inside `<Suspense>`.

Route protection: `apps/web/src/proxy.ts` does only optimistic cookie-based redirects; the real check happens server-side in the API.

### Next.js 16 specifics

Cache Components are on. Anything that reads cookies/headers/session must render inside `<Suspense>`; no `Math.random()`, `Date.now()` or `new Date()` during render of a prerendered component (the Budget page reads the current month with `useSyncExternalStore` for this reason); `params`/`searchParams` are Promises. The Next.js docs for the exact version are in `apps/web/node_modules/next/dist/docs/`.

## Data model

All finance tables are in `packages/db/src/schema/finance.ts`; auth tables (`user`, `session`, `account`, `verification`) in `auth.ts` are generated by Better Auth and not hand-edited. **Every finance row has a `user_id`** (the future household id slots in here), and every query filters on it.

| Table | Key columns | Notes |
| --- | --- | --- |
| `accounts` | `type`, `institution`, `opening_balance_cents` | Balance is never stored: `opening_balance_cents` + sum of its transactions. Liabilities (credit card, loan) hold negative balances. |
| `category_groups` | `kind` (`income` / `expense` / `transfer`), `sort_order` | Seeded per user from `DEFAULT_CATEGORY_GROUPS` at sign-up and lazily on first use. |
| `categories` | `group_id` | Deleting one sets its transactions' category to null. |
| `transactions` | `account_id`, `category_id`, `date`, `amount_cents` (signed), `merchant`, `notes`, `transfer_id` | Negative = money out. `date` is a calendar date, not a timestamp. Deleting an account cascades to its transactions. |
| `transaction_splits` | `transaction_id`, `category_id`, `amount_cents`, `sort_order` | Divides one transaction across categories. Parent keeps the full amount. |
| `rules` | `merchant_match`, `merchant_value`, `direction`, `min/max_amount_cents`, `category_id`, `sort_order` | Auto-categorisation. Deleted with their category. |
| `budgets` | `category_id`, `month` (first of month), `amount_cents`, `rollover` | One row per category per month; in effect until a later row replaces it. Unique per (user, category, month). |

Migrations are in `packages/db/drizzle/` (`0000_init_auth` … `0005_budgets`). Never edit an applied migration; generate a new one.

### Conventions

- `snake_case` columns, `text` ids (UUIDs), `timestamp` with time zone for instants (stored UTC), `date` in `"string"` mode (`YYYY-MM-DD`) for calendar dates, `bigint` in `"number"` mode for cents.
- **Money is never a JS float.** Amounts are integer cents (`Cents` from `@budget/core`). Parse input with `parseAmountToCents`, display with `formatCents`.
- "This month" is currently the **UTC** month everywhere (dashboard, budgets, reports) until there is a user time-zone setting.

## Key design decisions

- **Transfers are two linked transactions** sharing `transfer_id` (out of one account, into another). This keeps per-account balances a simple sum, handles credit-card payments with no special case, and keeps net worth unchanged. They are edited only through `transfer.*`; ordinary transaction mutations and the bulk actions refuse them. Totals exclude them by `transfer_id` as well as by the Transfer category kind.
- **Splits keep the parent's full amount** (so balances, duplicate detection and imports are untouched) and add child rows. Parts must share the parent's sign and sum to it exactly. A split transaction has no category of its own. Anything that needs "spending per category" must use `categoryTotals` / `categoryMonthlyTotals`, which count each part under its own category, never a raw sum over `transactions`.
- **Rules only fill gaps.** They categorise new and imported transactions, or existing uncategorised ones on demand. They never override a category the user chose and skip transfers and split transactions.
- **Budgets are sparse.** A row means "from this month on, until changed", so users only enter a number when it changes. Rollover carries unspent (or overspent) money forward, looking back at most 36 months.
- **CSV import is browser-parsed.** The file is read client-side, mapped to rows with `@budget/core`, previewed with duplicate flags from the API, and only confirmed rows are sent (max 1000 rows per import). Duplicates match on account + date + amount + normalised merchant, one-to-one.
- **Business logic lives in `core`, not in apps or routers**, so the mobile app gets identical behaviour.

## Charts

Recharts is used in `apps/web` only (`src/components/reports/`); the mobile app will use a native chart library. Anything that decides *what* a chart shows is in `core` with tests: `presetRange` (the 3M/6M/12M/YTD/24M presets), `foldSpending` (top N plus a gray "Other"), `labelledMonths` (even x-axis labels), `formatCentsCompact` (axis ticks).

- **One color per entity, everywhere.** Tokens are CSS variables in `globals.css`, with light values in `:root` and dark values in `.dark` (light must come first, or it overrides dark): `--viz-income` blue, `--viz-spending` orange, `--viz-networth` aqua, `--viz-muted` gray (for "Other" and sparklines). They are also Tailwind colors (`bg-viz-income`). The palette was validated for color-blind separation and contrast against the real card surfaces (white and `#171717`); light aqua is just under 3:1 contrast, which is why every chart has direct values and a table view. If you change a color, re-validate the palette (the dataviz skill's `validate_palette.js`) in both modes.
- **Marks:** 2px lines, columns at most 24px wide with 4px rounded data ends and a 2px gap between pairs, hairline solid gridlines, an end-dot with a surface-colored ring, no value on every point. A single series gets no legend box; two or more do.
- **Every chart has a table twin** (`ChartCard` has a Chart / Table switch), so no value is reachable only through a tooltip. Tooltips use the same details on keyboard focus (Recharts' accessibility layer is on).
- **Filters sit in one row above the charts** and scope everything below. While a new range loads, the previous render stays on screen dimmed (`keepPreviousData`), so nothing flashes or jumps.
- **Charts render only in the browser** (`ClientOnly`). They measure their container, so server rendering would produce nothing useful, and it keeps them clear of Next.js's prerender rules about unstable values. The placeholder has the chart's height, so the page doesn't jump.
- **Axis labels fit their container**: `useLabelCapacity` measures the chart's width and `labelledMonths` picks every Nth month counted back from the latest, so spacing is even and the current month is always labelled. Letting Recharts drop colliding labels gave uneven gaps.
- Recharts 3 notes: `Cell` is deprecated (use the `shape` prop for per-bar colors); tooltip content components take `TooltipContentProps`; `ReferenceDot` has no `isFront`.

## Testing

- `packages/core`, `packages/validators`: Vitest unit tests beside the code.
- `packages/api/src/api.test.ts`: integration tests through `createCaller` against in-memory PGlite with the real migrations (`test-utils.ts`). **Every router must include a test that a second user cannot read or change the first user's rows.**
- CI (`.github/workflows/ci.yml`) runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` on every pull request and on pushes to `main`. A separate `audit` job runs `pnpm audit --prod --audit-level=high` (also every Monday, so new advisories are caught in quiet weeks). It covers only packages that ship with the app: build tools such as ESLint and drizzle-kit are excluded because users can't reach them, and an advisory with no patch yet would otherwise block every pull request. It reads the lockfile, so it needs no install.
- Dependabot (`.github/dependabot.yml`) opens weekly pull requests for the npm workspaces and the GitHub Actions. Releases wait 7 days before being proposed (security updates don't). `next` + `eslint-config-next` and the React packages are grouped because they must move together; everything else is one pull request per dependency across all workspaces, with major versions kept separate. Merge them like any other pull request: CI must be green first.

Counts at the time of writing: core 139, validators 13, API 76, mobile 20 tests (plus 6 opt-in mobile integration tests that need a running server). Money and date formatting in `core` is plain code (not `Intl`), and `format-parity.test.ts` compares it with `Intl` across tens of thousands of values. The charts themselves have no automated tests (they are checked visually); everything that decides *what* they show (series, presets, folding, label spacing) lives in `core` and is tested there.

## Known pitfalls (learned the hard way)

- **tRPC infinite queries inject `direction: "forward"`** into the procedure input. Never name a list-input field `direction` (or `cursor`). The transaction list's money in/out filter is called `flow` for this reason.
- **Drizzle drops table prefixes** from raw `sql` column references in a *single-table select list*. Use such fragments in `where` clauses (see `hasSplits` in `queries.ts`), not in `select`.
- **Local PGlite can't serve overlapping queries**, so `.env.local` sets `DATABASE_POOL_MAX=1`. Real Postgres can use a larger pool.
- **Untyped parameters inside a SQL `CASE`** are sent as text; cast them (`::bigint`) when assigning to a bigint column.
- pnpm enforces a minimum release age for new packages; never add `minimumReleaseAgeExclude` entries, pick an older version. pnpm 12 can add them silently during an install (it did when the Expo app was added, listing 37 packages): restore `pnpm-workspace.yaml` and `pnpm-lock.yaml`, depend on the previous patch, and reinstall.
- **Hermes (React Native's JavaScript engine) lacks some `Intl` features on iOS**, notably `notation: "compact"`. Code in `core` that the phone uses must not depend on them.
- **NativeWind with pnpm:** Babel and Metro import `react-native-css-interop` and `babel-preset-expo` by name, so both must be direct dependencies of `apps/mobile` (pnpm's isolated installs hide transitive packages). NativeWind's web runtime throws with the default `darkMode: "media"`; the app uses `"class"`. Metro caches the compiled Tailwind CSS: restart with `--clear` after changing `tailwind.config.js`.
- **Expo packages are exact-version.** `expo-doctor` reports a patch mismatch when we hold a package one patch back for the release-age rule; that is expected until the newest patch is a day old.
- **TypeScript 6 includes no `@types` packages by default**, so any tsconfig that reads Node-using code (the mobile app, through its type-only imports from `@budget/api`) must list `"types": ["node"]`. Vitest's tsconfig loader also needs `extends` to name the full file (`expo/tsconfig.base.json`).
- **Mobile sign-in over the network:** the phone sends `Origin`-like information in an `expo-origin` header, which the server's Expo plugin checks against `trustedOrigins`. Cookies aren't handled by the platform: the client stores the session cookie and the app sends it as a `Cookie` header, with `credentials: "omit"`. A browser can't do this (it forbids setting `Cookie`, and enforces CORS), which is why the browser preview of the mobile app can show the screens but can't complete a sign-in.
- **The first real-iPhone test did not connect** ("The request timed out", Metro log showed no request arriving). The PC side checked out (Wi-Fi up, VPN adapter down, Windows Firewall allows the `node.exe` on Private and Public networks), so the cause is the phone side: iOS "Local Network" permission for Expo Go, or Wi-Fi client isolation. Not resolved: device testing was skipped by choice. Test with Safari on the phone first: `http://<PC Wi-Fi address>:8081/status` should say `packager-status:running`.
- **Two network adapters on the dev PC** (Wi-Fi and a VPN). Next.js printed the VPN address as its "Network" URL; a phone can't reach it. Use the Wi-Fi address for Expo (`REACT_NATIVE_PACKAGER_HOSTNAME`) and the API URL.

## Environments

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. Local default points at PGlite on port 5433. |
| `DATABASE_POOL_MAX` | Connections to open. Must be `1` for local PGlite. |
| `BETTER_AUTH_SECRET` | 32+ character secret (`openssl rand -base64 32`). |
| `BETTER_AUTH_URL` | Public URL of the web app. |

Each package validates its own variables with Zod in `src/env.ts`. A new variable must also go in `.env.example`, `turbo.json` `globalPassThroughEnv` and the CI workflow placeholders.

Local development uses **PGlite** (real Postgres in-process, served on `localhost:5433` by `pnpm dev`, data in `.data/pglite`, git-ignored; delete the folder to reset). Production is any Postgres (Neon recommended) via `DATABASE_URL`; the web app deploys to Vercel with root directory `apps/web` (see the README).
