# FIRE — Architecture

## Brand architecture

Current visual evidence: [FIRE branding verification](BRANDING-VERIFICATION.md).

The approved logo source is `apps/web/public/brand/fire-logo-source.png` (bright green flame, transparent dollar cutout, bright green wordmark on the right). `scripts/generate-brand-assets.cjs` exports fixed artwork bounds into the horizontal web/native logo, standalone mark, favicon, PWA, native adaptive/monochrome icons and splash assets using existing Sharp tooling. Run it after an approved source change. Source alpha is retained for on-screen artwork; install icons composite onto neutral charcoal (#191E1C). Platform brand components render local raster assets with accessible FIRE labels. No additional runtime library is required.

Web identity is in `apps/web/src/lib/brand.ts` and `components/brand.tsx`. Green light/dark semantic tokens live in `apps/web/src/app/globals.css`; native equivalents live in `apps/mobile/tailwind.config.js` and `src/lib/theme.ts`. Email uses inline Green styles for mail-client support. No database or calculation changes are part of the rebrand. Internal package names, callback schemes and storage keys remain stable.


## Goals upgrade increment

Migrations 0017/0018 add `goal_allocations` (signed cents, goal/account, effective date/note, creator/household) and `debt_settings` (unique account, APR basis points, payment cents, inclusion, creator/household). Savings progress adds visible dollar claims to existing manual money and percentage links. Fixed dollars and percentage links are mutually exclusive per account. Completed/archived dollar claims stay reserved until returned. Member departure drops claims on moved accounts and moves debt settings; account deletion preserves current dollar progress as manual savings. Exports filter account-backed rows by visibility.

Assignments serialize using an account row lock inside a transaction; percentage-link create/update also lock accounts before validation. Real balances are unchanged. The append-only assignment/return history is not yet the full transaction/spending ledger in the plan. Historical dates group activity; future scheduling is rejected. Existing budget planning stays unchanged and assignment events do not count as actuals.

Shared core `availableGoalFunds`/`assertGoalAllocation` validate cents and expose shortfalls. `debtPayoff` simulates bounded monthly amortization, uses BigInt intermediate interest rounding, and supports planned/avalanche/snowball, extras and freed-payment rollover. Settings use tRPC; browser projections use shared core. No holdings, prices, AI or bank execution added. Native savings progress includes dollar assignments; debt controls are web-only for now.

How the FIRE is put together and why. For day-to-day rules and conventions (what an AI assistant or a new contributor must follow), see [`CLAUDE.md`](../CLAUDE.md). For what each feature does and the API surface, see [`FEATURES.md`](FEATURES.md).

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
| `packages/auth` | `@budget/auth` | Better Auth server config and browser client (email + password, two-factor, password reset, email verification, the new-device notice). |
| `packages/email` | `@budget/email` | `EmailSender` (Resend over HTTP, or a development outbox in `.data/outbox`), the email templates, and a `send-test` script. Plain TypeScript, no React. |
| `packages/api` | `@budget/api` | tRPC routers (`src/routers/`), shared queries (`src/queries.ts`), the fetch handler. Integration tests run against in-memory PGlite with the real migrations. |
| `packages/validators` | `@budget/validators` | Zod schemas shared by browser forms and tRPC inputs, so the same rules validate in both places. |
| `tooling/typescript` | `@budget/tsconfig` | Shared `tsconfig` base. |

Internal packages export TypeScript source directly (`"exports": { ".": "./src/index.ts" }`). Packages never import from `apps/*`. A library dependency lives in the one package that owns it (`@trpc/server` only in `api`, `better-auth` only in `auth`).

## Request flow

1. **Browser → server.** Client Components call `useTRPC()` (TanStack Query + tRPC) and hit `POST/GET /api/trpc/[trpc]`, a thin route handler that forwards to `handleTRPCRequest` in `packages/api`. Auth requests go to `/api/auth/[...all]` → `auth.handler`.
2. **Auth and context.** The handler builds a context with the DB, the Better Auth session, the Plaid gateway and `reauth` (the "enter your password again" check, swapped for a fake in tests). `protectedProcedure` rejects signed-out callers and adds `ctx.scope = { userId, householdId }` (looked up from the session; created on first use). `ctx.session.user.id` is the only trusted user id.
3. **Procedure.** Zod validates input (schemas from `@budget/validators`); the procedure scopes every query by `ctx.scope.householdId` (and hides other members' private accounts through `visibleAccount` / `inVisibleAccount`), checks ownership of any ids the client sends, calls `@budget/core` for calculations, and talks to Postgres through Drizzle.
4. **Server Components** call procedures directly through `getApi()` (`apps/web/src/trpc/server.ts`), inside `<Suspense>`.

Route protection: `apps/web/src/proxy.ts` does only optimistic cookie-based redirects; the real check happens server-side in the API.

### Next.js 16 specifics

Cache Components are on. Anything that reads cookies/headers/session must render inside `<Suspense>`; no `Math.random()`, `Date.now()` or `new Date()` during render of a prerendered component (the Budget page reads the current month with `useSyncExternalStore` for this reason); `params`/`searchParams` are Promises. The Next.js docs for the exact version are in `apps/web/node_modules/next/dist/docs/`.

## Data model

All finance tables are in `packages/db/src/schema/finance.ts`; auth tables (`user`, `session`, `account`, `verification`) in `auth.ts` are generated by Better Auth and not hand-edited. **Every shared row has a `household_id`** (what queries filter on: who owns the data) **and a `user_id`** (who created it); both cascade. Households are in `households.ts`.

| Table | Key columns | Notes |
| --- | --- | --- |
| `households`, `household_members`, `household_invites` (`households.ts`) | `owner_id`; member `role` (owner / member), `user_id` unique; invite `token_hash` (unique), `expires_at`, `revoked_at`, `used_at` | A person is in one household at a time. Only the SHA-256 of an invite token is stored. |
| `accounts` | `type`, `institution`, `opening_balance_cents`, `credit_limit_cents` (credit cards only, nullable), `is_private` | `user_id` is the owner: a private account is visible only to them. Balance is never stored: `opening_balance_cents` + sum of its transactions. Liabilities (credit card, loan) hold negative balances. `real_estate` is an asset (balance = estimated value; Plaid never produces it). Groups for the Accounts page (`ACCOUNT_GROUPS`) and the utilization, trend and summary maths are in `packages/core/src/account-overview.ts`; `account.trends` gives each account's weekly balances and its balance a month ago (`accountTrends` in `queries.ts`). |
| `equity_companies`, `equity_grants` | Company equity (`packages/db/src/schema/equity.ts`). A company hangs off an account (`account_id`, cascade; `manages_account` true when the account was made for it). Prices are integer micro-dollars (`*_price_micros`), counts whole shares; the valuation method is fixed at creation. A grant has `type` (options / rsu / shares), `quantity`, `strike_price_micros`, `grant_date`, cliff and vesting months and frequency. Vested counts are never stored: `syncEquityBalances` writes the vested value to a managed account's `opening_balance_cents`. |
| `category_groups` | `kind` (`income` / `expense` / `transfer`), `sort_order` | Seeded per household from `DEFAULT_CATEGORY_GROUPS` at sign-up and lazily on first use. Names are unique per household. |
| `categories` | `group_id` | Deleting one sets its transactions' category to null. |
| `transactions` | `account_id`, `category_id`, `date`, `amount_cents` (signed), `merchant`, `notes`, `transfer_id`, `updated_by` | `updated_by` is who last changed it. Negative = money out. `date` is a calendar date, not a timestamp. Deleting an account cascades to its transactions. |
| `transaction_splits` | `transaction_id`, `category_id`, `amount_cents`, `sort_order` | Divides one transaction across categories. Parent keeps the full amount. |
| `rules` | `merchant_match`, `merchant_value`, `direction`, `min/max_amount_cents`, `category_id`, `sort_order` | Auto-categorisation. Deleted with their category. |
| `budgets` | `category_id`, `month` (first of month), `amount_cents`, `rollover` | One row per category per month (income and expense categories); in effect until a later row replaces it. Unique per (household, category, month). |
| `budget_settings` | `system` (`flex` / `category`), `default_scope` (`this_month` / `future`) | One row per household; no row means category budget + all future months (migration 0016). |
| `category_flex_buckets` | `category_id`, `bucket` (`fixed` / `non_monthly` / `flexible`) | A category's flex bucket; without a row `defaultFlexBucket(name)` in core decides. Unique per (household, category). |
| `flex_budgets` | `month`, `amount_cents`, `rollover` | The one flexible number of a flex budget, same "in effect until replaced" rule as `budgets`. Unique per (household, month). |
| `plaid_items` (`banking.ts`) | `plaid_item_id` (unique), `access_token_encrypted`, `institution_name`, `cursor`, `status` (`ok` / `login_required` / `error`), `last_synced_at` | One bank connection. The access token is AES-256-GCM ciphertext (`v1:` + base64) and never leaves the server. `cursor` is where the last transaction sync stopped. |

| `recurring_items` (`planning.ts`) | `merchant_key`, `merchant`, `kind` (expense / income), `frequency`, `expected_amount_cents` (signed; its sign must agree with `kind`), `variable`, `last_date`, `next_date`, `status` (suggested / confirmed / dismissed), `source` (detected / manual), `previous_amount_cents`, optional `account_id` / `category_id` (set null on delete) | Unique per (household, merchant key, kind). A dismissed row stays so the merchant isn't suggested again. `previous_amount_cents` holds the old price while a price-change notice is pending. |
| `goals` (`planning.ts`) | `name`, `type`, `target_cents` (> 0), `target_date`, `planned_monthly_cents`, `manual_cents`, `status` (active / completed / archived), `completed_on` | Progress is never stored: `manual_cents` plus the linked accounts' shares of their current balances. |
| `goal_accounts` (`planning.ts`) | `goal_id`, `account_id`, `share_bps` (1 to 10000) | Unique per (goal, account); removed with the goal or the account. The "at most 100% of an account across active goals" rule is enforced by the API. |

Bank sync adds columns to two existing tables: `accounts.plaid_item_id` (set null when the connection is removed), `accounts.plaid_account_id` (unique) and `accounts.mask`; `transactions.plaid_transaction_id` (unique per user; null for typed-in and CSV rows).

Migrations are in `packages/db/drizzle/` (`0000_init_auth` … `0012_dashboard-layouts`, `0013_credit-limit-real-estate`, `0014_transaction-reviewed`, `0015_saved-reports`). `known_devices` (`devices.ts`) holds the device labels used by the new-device email. `dashboard_layouts` (`dashboard.ts`) holds one row per person: a JSON list of `{ id, enabled }` in display order. It is per person, not per household, so (like `known_devices`) it has no `household_id`; always read it through `mergeDashboardLayout` in core. Never edit an applied migration; generate a new one. `0009_households` was hand-edited (before it was applied) to add the columns nullable, backfill a household per existing user, then make them required: `households.test.ts` replays migrations 0000 to 0010 on legacy rows to prove it. Two-factor (`0008`) adds the generated `two_factor` table.

### Conventions

- `snake_case` columns, `text` ids (UUIDs), `timestamp` with time zone for instants (stored UTC), `date` in `"string"` mode (`YYYY-MM-DD`) for calendar dates, `bigint` in `"number"` mode for cents.
- **Money is never a JS float.** Amounts are integer cents (`Cents` from `@budget/core`). Parse input with `parseAmountToCents`, display with `formatCents`.
- "This month" is currently the **UTC** month everywhere (dashboard, budgets, reports) until there is a user time-zone setting.

## Key design decisions

- **Transfers are two linked transactions** sharing `transfer_id` (out of one account, into another). This keeps per-account balances a simple sum, handles credit-card payments with no special case, and keeps net worth unchanged. They are edited only through `transfer.*`; ordinary transaction mutations and the bulk actions refuse them. Totals exclude them by `transfer_id` as well as by the Transfer category kind.
- **Splits keep the parent's full amount** (so balances, duplicate detection and imports are untouched) and add child rows. Parts must share the parent's sign and sum to it exactly. A split transaction has no category of its own. Anything that needs "spending per category" must use `categoryTotals` / `categoryMonthlyTotals`, which count each part under its own category, never a raw sum over `transactions`.
- **Rules only fill gaps.** They categorise new and imported transactions, or existing uncategorised ones on demand. They never override a category the user chose and skip transfers and split transactions.
- **Budget maths is one pure function.** `buildBudgetPlan` (`packages/core/src/budget-plan.ts`) turns each category's entries and monthly actuals (and the flexible number's entries) into every row, group, bucket and total the page shows, for either system; `budgetWrites` decides which rows an edit writes ("this month only" restores the earlier amount next month); `suggestPlan` averages the last 3 full months, rounded to $5, for the walkthrough and Recalculate. The API (`packages/api/src/budget-data.ts` loads categories, buckets, entries and `categoryMonthlyTotals`; `routers/budget.ts`) only reads, calls core and stores. `budget.month` stays as the backward-compatible summary (dashboard widget, goals line, phone): with flex the flexible number counts as budgeted and covers every flexible category.
- **Budgets are sparse.** A row means "from this month on, until changed", so users only enter a number when it changes. Rollover carries unspent (or overspent) money forward, looking back at most 36 months.
- **CSV import is browser-parsed.** The file is read client-side, mapped to rows with `@budget/core`, previewed with duplicate flags from the API, and only confirmed rows are sent (max 1000 rows per import). Duplicates match on account + date + amount + normalised merchant, one-to-one.
- **Business logic lives in `core`, not in apps or routers**, so the mobile app gets identical behaviour.
- **Households own the data; people create it.** Every query filters on `householdId`; `user_id` only says who made a row. A security test fails the build if an API query filters a shared table by `user_id`. With one-person households everything behaves as before, which is how the refactor was verified.
- **Private accounts are a filter on every query, not a flag the UI honours.** `visibleAccount` (accounts) and `inVisibleAccount` (a WHERE fragment for transactions) are in every query that reads those tables, including by-id changes, transfers, goals, bills and export. A new query over transactions must include `inVisibleAccount(ctx.scope)`. Bill detection ignores private accounts for everyone.
- **Joining never merges.** A joiner's own household must be empty; it is replaced. Leaving moves the leaver's own accounts and their transactions to a new household and copies the categories used (by name). Both run in a transaction (`inTransaction`), and an invite is claimed with one conditional update so it can't be used twice.
- **Demo mode is a real user, not a special mode.** "Try the demo" uses Better Auth's `anonymous` plugin (`user.is_anonymous`, migration 0021), so a demo visitor has a normal session, household and scope and every page and query works unchanged. One user per visitor: nobody sees or breaks anyone else's demo, so no read-only mode is needed. The sample data is pure code in `@budget/core` (`buildDemoData(today)`, seeded PRNG, no clock) and `seedDemoHousehold` writes it (one transaction, a row lock on the household so two requests can't double it) and then runs the real recurring scan. Anything that reaches outside the household (banks, email, export, account deletion, other people) uses `nonDemoProcedure` / `limitedNonDemoProcedure` instead of `protectedProcedure`; a new procedure like that must too. Demo users are deleted after 24 hours (`deleteExpiredDemoUsers` in `@budget/db`; everything cascades from the user), by `demo.start` and by `pnpm --filter @budget/db demo:cleanup`, which needs a schedule after the deploy. When a feature is added, extend `buildDemoData` so the demo shows it.
- **Sensitive actions re-check the password** through `ctx.reauth` (and a TOTP code when two-factor is on), rate limited per person. It is a dependency on the context, so tests use a fake and the real one calls Better Auth (`verifyPassword`, `verifyTOTP`).

## Bank sync (Plaid)

Linking a bank brings its accounts and transactions in automatically, through the same tables, rules and budgets as everything else. Plaid is the provider (free in its sandbox with fake banks; real banks need a paid or Trial plan and an HTTPS deploy). The provider-specific code is isolated, so another provider could replace it.

**Flow.** `bank.linkToken` (server asks Plaid for a short-lived link token) → the browser opens Plaid Link (`react-plaid-link`, only after the token is fetched) → Link returns a one-time public token → `bank.exchange` trades it for an access token, stores it **encrypted**, and runs the first sync. The connection is kept even if that first sync fails; **Sync now** (`bank.sync`, `bank.syncAll`) retries. `bank.remove` revokes the token at Plaid and unlinks the accounts but **keeps the accounts and transactions** as ordinary ones. If a bank asks for a new sign-in the item becomes `login_required`; `bank.linkToken` with an `itemId` opens Link in Plaid's update mode for that same connection, after which the app just syncs (no new token). Linking happens on the web: Plaid's phone SDK needs a native build, so the phone only lists connections and runs Sync now.

**Files.**
- `packages/api/src/plaid.ts`: the `PlaidGateway` interface (plain data, Plaid's decimal dollars) and the real implementation over the SDK. Failures are reduced to a `PlaidApiError` code, because the SDK's own errors carry the request, including the access token and secret. `getPlaidConfig()` returns the gateway plus the encryption key, or null when any of the four env vars is missing (then the whole feature is off). The tRPC context carries it as `ctx.plaid`, so tests inject a fake.
- `packages/api/src/sync.ts`: `syncItem`, **the one function** that Sync now, and later a webhook or schedule, call.
- `packages/api/src/crypto.ts`: `encryptToken` / `decryptToken` (random IV per value, tampering or the wrong key throws).
- `packages/api/src/routers/bank.ts`: `status`, `list`, `linkToken`, `exchange`, `sync`, `syncAll`, `remove`. No response ever contains the token.
- `packages/core/src/plaid.ts`: pure mapping with tests (sign, cents, account type, balance, merchant).

**What a sync does.**
- Reads every page of Plaid's cursor-based `transactions/sync` (restarting if the bank's data changes mid-read; "not ready yet" on a brand-new link is not an error), then applies `added` / `modified` / `removed`. Rows are matched on `plaid_transaction_id`, so running it twice changes nothing, and **the cursor is saved last**, so a sync that stops halfway resumes from the same place. There is no database transaction around it (the local PGlite server can't serve overlapping work), which is why idempotence matters.
- **Signs and cents:** Plaid reports money out as positive; we store it negative. Amounts are converted from Plaid's decimal text without multiplying floats (`plaidAmountToCents`). Credit card and loan balances (Plaid: amount owed, positive) are stored negative (`plaidBalanceToStored`).
- **Balances match the bank:** after each sync a linked account's `opening_balance_cents` is set to the bank's current balance minus the sum of its transactions (`openingBalanceFor`), so our computed balance equals the bank's. This also absorbs history that falls outside what was imported.
- **Accounts** are created from Plaid's `accounts/get` (not from the sync response, which only lists accounts that have transactions) and typed by `mapPlaidAccountType`. They keep the name Plaid gave them; the person may rename them. **US dollars only:** accounts in another currency are ignored.
- **Transactions:** merchant is Plaid's cleaned merchant name, else the raw description. New ones get a category from the person's rules (`categoryFromRules`), else none. A later `modified` event updates amount, date and merchant but **never category or notes**, and clears splits if the amount changed (the same rule as editing by hand).
- **Pending transactions are skipped.** When one posts, the bank removes the pending id and adds the settled one.
- **Errors:** `ITEM_LOGIN_REQUIRED` sets the status and returns a plain message; other Plaid errors set `error`; anything else leaves the status. Messages are generic on purpose (no tokens, no account details).

**Security.** Access tokens are encrypted at rest with `PLAID_TOKEN_ENCRYPTION_KEY` (32 random bytes, base64). Losing or changing the key makes linked banks unreadable: they must be linked again. Tokens and transaction data are never logged, and the Plaid secret never reaches a client (the iOS bundle was checked for it). Every query is scoped to the signed-in user, and linking a connection that already belongs to another user is refused.

**Not built (on purpose):** real banks, webhooks and scheduled sync (after the Vercel deploy: a webhook or cron just calls `syncItem`), pending transactions, investment holdings, transfer detection between linked accounts, Plaid Link on the phone, de-duplicating against earlier CSV imports. Linking a bank you already imported by CSV creates a second set of accounts.

## Recurring bills and goals

Two "plan" features built on the existing data, with **no AI** (AI categorisation and the assistant were skipped on purpose). All the decisions are pure code in `packages/core` with tests; the API reads data, calls them and stores results.

**Core** (`recurring.ts`, `goals.ts`, plus `addDays` / `daysBetween` / `addMonthsToDate` in `dates.ts`):
- `merchantKey` (lower case, processor prefixes like `SQ *` and numbers removed, first three words), `keysMatch` (equal, or one starts the other on a word boundary, so a typed name finds the bank's wording).
- `detectRecurring`, `classifyGaps`, `nextOccurrence`, `findPayment`, `advanceAfterPayment`, `billStatus`, `isPossiblyCancelled`, `priceChange`, `monthlyEquivalentCents`.
- `goalProgress`, `monthlyNeeded`, `averageMonthlyChange`, `projectedDate`, `goalStatus`, `goalBudgetCents`, `freeShareBps`.
- `billStatusLabel`, `priceChangeLabel`, `goalStandingLabel`: the wording of statuses, shared by the web badges and the phone screens so they always agree.
- Nothing in core reads the clock: callers pass `today`.

**API** (`packages/api`):
- `recurring.ts` / `routers/recurring.ts`: `scanRecurring` reads the user's last ~18 months of transactions (transfers left out), suggests new items, refreshes suggestions, and moves confirmed items forward (catching up on several missed cycles, averaging variable bills, recording a price change and keeping the earliest unseen price). It only touches the user's own rows and is safe to run repeatedly. `listRecurring` works out each item's status for today.
- `goals.ts` / `routers/goal.ts`: `computeGoals` works out progress, monthly needed, the average pace of the linked accounts over the last three full months (via `accountBalanceHistory` in `queries.ts`, which net worth also uses), the projection and the standing. `assertLinksAllowed` checks the accounts are the user's own and not debts, and that shares fit in what other active goals have left.
- `budget.month` adds the goal lines (`goals`, `goalsCents`, `leftCents`); `account.delete` moves each linked goal's share of the balance into the goal's `manual_cents` *after* the delete, so a failed step could only lose a share, never count it twice.
- `ownership.ts`: `assertOwnsAccount` / `assertOwnsCategory` for ids that come from the client.

**Recurring month (migration `0020_recurring-monthly.sql`).** `recurring_items.start_date` (the oldest payment recognised by a scan, or the first date typed by hand; backfilled to the last or next date) bounds how far back the month views reach. `recurring_overrides` (household-scoped, one row per item and date, `kind` paid | skipped, `paid_on`, `amount_cents`, cascades with the item) holds what the person said about a date; month views read it before transactions and scans never write to it. Pure logic is `packages/core/src/recurring-month.ts` (`occurrenceDates`, `itemOccurrences`, `recurringGroup`, `summarizeMonth`, `buildCalendar`, `groupRecurring`, filters, wording), tested in `recurring-month.test.ts`. `packages/api/src/recurring-month.ts` reads items (minus those on another member's private account), transactions through `inVisibleAccount`, and overrides; `markOccurrence` also moves the item's `last_date` / `next_date` forward when the date is the one it was waiting for, and `clearOccurrence` moves `next_date` back. Items are laid out from `next_date` in both directions, so a payment that drifts the day moves the whole rhythm. The web UI is `apps/web/src/components/recurring/`; the table rows share one grid and scroll inside their card (rows are `relative` so the screen-reader-only text cannot widen the page).

**Behaviours worth knowing:**
- Detection works on the newest run of steady amounts, so a new price waits until it has repeated; the price change on a *tracked* item is caught by `findPayment` (within 20% of the old amount) instead.
- A payment late by any amount still clears an overdue bill; the spec's ±5 days is only the early side.
- Twice-a-month dates are approximate (a 15th/last-day pattern drifts by a day in some months, inside the matching window).
- A goal counts for the budget only from the month it was created to the month of its target date; completed and archived goals set nothing aside.
- "Today" and "this month" are UTC until there is a user time zone setting.
- Linked accounts' balances come from `listAccountsWithBalances`; goals never store balances, so they can't drift from the accounts.

## Dashboard widgets

The dashboard is a client component (`apps/web/src/components/dashboard/dashboard-view.tsx`); the page itself only fetches the person's name. `dashboard.layout` returns the saved layout merged with the current widget list; each widget is its own client component that loads its own data (tRPC + TanStack Query) and shows a skeleton, so one slow query never blocks the rest.

- **All decisions are in `@budget/core` (`dashboard.ts`, with tests):** the widget list and defaults (`DASHBOARD_WIDGETS`), `mergeDashboardLayout`, `moveWidget`, `setWidgetEnabled`, `splitColumns`, `netWorthDailySeries`, `netWorthRangeStart`, `percentChange`, `spendingTrendSeries` and `gettingStartedSteps`. To add a widget: add its id to `DASHBOARD_WIDGET_IDS` and `DASHBOARD_WIDGETS` in core, a component in `components/dashboard/`, and an entry in the `WIDGETS` map in `dashboard-view.tsx`; existing people get it at the end of their layout.
- **API:** `dashboard.saveLayout` only accepts a complete list of known widgets (`dashboardLayoutInput`). The daily queries (`dailyCashFlow`, `accountDailyHistory` in `queries.ts`) use `inVisibleAccount` / `visibleAccount` like every other transaction query. Spending is defined as on the old summary: negative amounts outside transfers (a refund counts as income).
- **Saving is optimistic:** the dialog hands `DashboardView` an *updater* (not a layout), which reads the latest cached layout, so quick successive toggles can't overwrite each other.
- **Investments is balances only**, because there are no holdings or prices (`dashboard.investments` returns `holdingsAvailable: false`). When holdings exist, add them there and in the widget; never show a made-up daily change.
- Dragging uses the browser's native drag and drop (no library), plus keyboard arrows on the handle and up / down buttons on touch screens. Native drag doesn't work on touch, hence the buttons.

## Transactions page

`apps/web/src/components/transactions/` (`transactions-view.tsx` is the page; `date-range-popover.tsx`, `filters-panel.tsx`, `checkbox-tree.tsx`, `transaction-row.tsx`, `use-transaction-columns.ts` are its parts).

- **Logic is in `@budget/core`:** `transaction-view.ts` (sorts, columns and their saved-choice parsing, `groupTransactionsByDate`, `formatTransactionAmount`, date range presets, filter state, the views dropdown, `toTransactionQuery`) and `checkbox-tree.ts` (generic two-level tree: select all, group boxes, indeterminate state, search). Both have tests. Filter state lives in the page; the Filters and Date panels edit a draft and hand back the whole state on Apply.
- **API:** `transaction.list` takes the old single-value filters (the dashboard and phone use them) plus lists (`accountIds`, `categoryIds` including `none`, `merchants`: any match), flags (`hasNotes`, `isSplit`, `isTransfer`, `fromBank`: true keeps, false excludes) and `sort` (`date_desc` default). Every sort ends with date, `created_at` and id so offset paging never repeats a row. For date sorts it also returns `dayTotals` (net per date for the dates on the page, over everything the filters match, transfers excluded), so a day split across pages shows the right total. `transaction.merchants` feeds the Merchants filter. All of it goes through `inVisibleAccount`.
- **Detail and bulk panels:** `detail-panel.tsx`, `bulk-edit-panel.tsx` (both Base UI sheets, `data-[side=right]:w-full` is needed to beat the sheet's own 3/4 width on phones), `category-picker.tsx` (shared searchable picker with Recommended) and `use-update-transaction.ts` (saves one field by sending the whole row to `transaction.update`). Pure helpers are in core `transaction-edit.ts` (`buildBulkUpdate`, messages, `recommendedCategoryIds`). `transactions.reviewed_at` (migration `0013_transaction-reviewed.sql`): typed rows and transfers set it, import and Plaid sync leave it null. `transaction.bulkUpdate` updates non-category fields on every eligible row, then the category only on non-split rows, and never re-runs rules.
- **Pitfalls:** column choice is stored in `localStorage` and read with `useSyncExternalStore` (server and first render use the defaults); "today" comes from `useToday` (`useSyncExternalStore` too), never during prerender. The Filters panel is a popover on desktop and a full-screen dialog under 768px (`useIsMobile`); the dialog needs `grid-cols-[minmax(0,1fr)]` or its content grows past the screen. No Tags or Goals filter: there is no tag table and no transaction-to-goal link.

## Charts

Recharts is used in `apps/web` only (`src/components/reports/`); the mobile app will use a native chart library. Anything that decides *what* a chart shows is in `core` with tests: `presetRange` (the 3M/6M/12M/YTD/24M presets), `foldSpending` (top N plus a gray "Other"), `labelledMonths` (even x-axis labels), `formatCentsCompact` (axis ticks).

- **One color per entity, everywhere.** Tokens are CSS variables in `globals.css`, with light values in `:root` and dark values in `.dark` (light must come first, or it overrides dark): `--viz-income` blue, `--viz-spending` orange, `--viz-networth` aqua, `--viz-muted` gray (for "Other" and sparklines). They are also Tailwind colors (`bg-viz-income`). The palette was validated for color-blind separation and contrast against the real card surfaces (white and `#171717`); light aqua is just under 3:1 contrast, which is why every chart has direct values and a table view. If you change a color, re-validate the palette (the dataviz skill's `validate_palette.js`) in both modes.
- **Marks:** 2px lines, columns at most 24px wide with 4px rounded data ends and a 2px gap between pairs, hairline solid gridlines, an end-dot with a surface-colored ring, no value on every point. A single series gets no legend box; two or more do.
- **Every chart has a table twin** (`ChartCard` has a Chart / Table switch), so no value is reachable only through a tooltip. Tooltips use the same details on keyboard focus (Recharts' accessibility layer is on).
- **Filters sit in one row above the charts** and scope everything below. While a new range loads, the previous render stays on screen dimmed (`keepPreviousData`), so nothing flashes or jumps.
- **Charts render only in the browser** (`ClientOnly`). They measure their container, so server rendering would produce nothing useful, and it keeps them clear of Next.js's prerender rules about unstable values. The placeholder has the chart's height, so the page doesn't jump.
- **Axis labels fit their container**: `useLabelCapacity` measures the chart's width and `labelledMonths` picks every Nth month counted back from the latest, so spacing is even and the current month is always labelled. Letting Recharts drop colliding labels gave uneven gaps.
- **Cash Flow page** (`src/components/cash-flow/`): all decisions are in `packages/core/src/cash-flow.ts` with tests (period keys `2026-10` / `2026-Q4` / `2026`, bounds and labels, savings rate, largest-remainder percent shares, grouping by category / group / merchant, the Sankey nodes and links builder, filter checkbox helpers). The API reads rows (`flowByMonth`, `flowDetail`) and the page groups and draws them, so switching Category / Group / Merchant needs no new request. The bar chart is a Recharts `ComposedChart` (stacked signed bars plus two `Line`s, the second dashed, so the unfinished period's segment is dashed); clicks use the chart's `onClick` (so zero-height periods are selectable), keyboard arrows move the selection. The Sankey is a small custom SVG (`sankey-chart.tsx`): Recharts' Sankey can't draw a striped shortfall node or nudge labels apart, and a hand-drawn SVG gives a `<title>`/`<desc>` and a table twin. PNG export serializes the SVG, swaps the `var(--…)` colors for their computed values and draws it on a canvas. The Filters panel uses the shared `checkbox-tree` helpers (`groupState`, `toggleGroup`, `toggleItem`, `allState`, `toggleAll`); `selectionToFilter` turns the selection into the list the API takes (nothing when everything is selected).
- **Reports tabs** (`reports-shell.tsx`): the pieces that decide what is plotted are in core with tests: `report-ranges.ts` (relative and custom date ranges, resolved against today), `report-views.ts` (netting by category kind, signed shares that add up to 100, the pie's "Everything else", the squarified treemap layout, the per-bucket trend and stacks). Pie, treemap and stacked bars need more colors than the four entity tokens, so `globals.css` has `--viz-cat-1` to `--viz-cat-8` (light and dark): they are **not yet validated** with the palette script, so every chart that uses them also prints its values and separates segments with a card-colored gap or border; run the validator before relying on them. `saved_reports` (migration `0015_saved-reports.sql`) is per person like `dashboard_layouts`; its `config` is checked with `savedReportConfig` on every read and write.
- **Drill-down** (`drill-view.tsx`): `packages/core/src/drilldown.ts` holds the bucket maths (weeks start Monday; keys are the date, the Monday, `2026-10`, `2026-Q4`, `2026`), the series, average, summary, sorting and CSV, all tested. `drillRows` in `packages/api/src/cash-flow.ts` is the one query behind the chart, the list and the summary: it returns each transaction once per matching part with a `shareCents`, and also the transaction's own fields so rows can open the usual edit dialog. After a period-type switch the previous type's data stays on screen (keepPreviousData); the page checks the response's `type` and ignores keys from the other type, or the label code would be given a month where it expects a date.
- **Accounts page Net worth chart** (`components/accounts/net-worth-card.tsx`): Performance is an area line; Breakdown is `ComposedChart` with `stackOffset="sign"` (assets stack up, liabilities down) and the net worth line over it, split into a solid and a dashed `Line` so the unfinished current period is dashed. Group colours are `--viz-cash`, `--viz-investments`, `--viz-real-estate`, `--viz-loans`, `--viz-credit-cards`, the same as the Summary bars; the net worth line is the foreground colour so it never matches a group. What it shows is decided in `net-worth-chart.ts` (`netWorthRange`, `seriesKeys`, `groupedSeries`, `netWorthPerformance`, `breakdownFrom`, `breakdownSeries`, `netWorthChange`). A range is daily up to 3 months and monthly beyond, so "All time" ships one point a month.
- Recharts 3 notes: `Cell` is deprecated (use the `shape` prop for per-bar colors); tooltip content components take `TooltipContentProps`; `ReferenceDot` has no `isFront`.

## Testing

- `packages/core`, `packages/validators`: Vitest unit tests beside the code.
- `packages/api/src/api.test.ts`: integration tests through `createCaller` against in-memory PGlite with the real migrations (`test-utils.ts`). **Every router must include a test that a second user cannot read or change the first user's rows.**
- `packages/api/src/bank.test.ts`: the bank router and sync engine against a **fake Plaid** (`callerFor(db, user, plaidConfig)`): encryption at rest, signs and cents, balances, credit cards, paging, rules, pending, login required and recovery, generic errors, disconnecting, update mode, and the cross-user cases. The fake gives each bank its own account ids, because the database requires Plaid account ids to be unique.
- `packages/api/src/household.test.ts`, `households.test.ts`, `data.test.ts`, `security.test.ts`: invites, joining, leaving, removal, handover, private accounts across every area, edited-by, the migrations on legacy rows, concurrent `ensureHousehold`, export contents (formula safety, no tokens, only visible rows), account deletion (including Plaid revocation failures and shared households), and the source/schema scans (every procedure needs a session; scoping by household). Test users come from `createUser`, which also creates their household; `callerFor(db, user, plaid, reauth)` takes a fake `reauth` (password `TEST_PASSWORD`).
- `packages/api/src/crypto.test.ts`: encryption round trips, fresh IVs, tampering and wrong-key failures.
- CI (`.github/workflows/ci.yml`) runs `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` on every pull request and on pushes to `main`. A separate `audit` job runs `pnpm audit --prod --audit-level=high` (also every Monday, so new advisories are caught in quiet weeks). It covers only packages that ship with the app: build tools such as ESLint and drizzle-kit are excluded because users can't reach them, and an advisory with no patch yet would otherwise block every pull request. It reads the lockfile, so it needs no install.
- Dependabot (`.github/dependabot.yml`) opens weekly pull requests for the npm workspaces and the GitHub Actions. Releases wait 7 days before being proposed (security updates don't). `next` + `eslint-config-next` and the React packages are grouped because they must move together; everything else is one pull request per dependency across all workspaces, with major versions kept separate. Merge them like any other pull request: CI must be green first.

- `packages/api/src/recurring.test.ts`, `goal.test.ts`, `planning-schema.test.ts`: scanning, confirming, following payments, price changes, manual items, goal progress, allocation limits, projections, the budget line, the deleted-account fold-in, the table constraints, and the cross-user cases for every procedure. **They use the real current date** (the API judges "overdue" and "due" against today), so dates in these tests are relative to it, not fixed.

Counts at the time of writing: core 304, validators 18, API 346, mobile 37 tests (plus 6 opt-in mobile integration tests that need a running server). Money and date formatting in `core` is plain code (not `Intl`), and `format-parity.test.ts` compares it with `Intl` across tens of thousands of values. The charts themselves have no automated tests (they are checked visually); everything that decides *what* they show (series, presets, folding, label spacing) lives in `core` and is tested there.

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
- **A leftover session cookie must not trap you away from /sign-in.** After the database is reset or switched (or a session is revoked), the browser still holds a cookie whose session no longer exists. The proxy only sees "a cookie exists", so it used to bounce `/sign-in` to `/dashboard`, whose real check sent you back to `/sign-in`: an endless loop ending in "This page couldn't load". The proxy now never redirects away from the sign-in pages; the `(auth)` layout does the real "already signed in" check with `getSession()`.
- **Plaid Link can't be clicked through in the in-app browser pane.** Link opens (a good sign: keys and link token work) but clicks inside its cross-origin frame don't register. To test the rest, mint a sandbox public token from the command line (`POST https://sandbox.plaid.com/sandbox/public_token/create` with your keys, institution `ins_109508`, user `user_good` / `pass_good`) and send it to `bank.exchange` from a signed-in page. Plaid's sandbox history can arrive in stages, so compare counts only after they stop growing.
- **Test fixtures must respect the rules they test.** A recurring fixture whose last charge is more than two intervals old is (correctly) not suggested, because it looks cancelled; build such items by hand instead.
- **Plaid's sandbox makes lots of "recurring" suggestions** (its fake transactions repeat every month, and some payroll lines have odd signs). That is the sandbox, not a bug: dismiss them.
- **Plaid account ids are globally unique** and `accounts.plaid_account_id` is unique, so test data that reuses an id across banks (or users) fails on insert. Scope the fake's ids per bank.
- **Sandbox test data stays in your local database** (14 fake accounts for the test bank). Delete the accounts in the app, or the `.data/pglite` folder, to reset.
- **Every transaction query needs `inVisibleAccount`.** The compiler can't tell a household id from a user id (both are strings), so a query helper that takes a `Scope` (not a bare id) is the guard, plus the household tests. A query that reads transactions without it would leak a private account.
- **`ensureHousehold` can race** on a user's first requests; the unique `household_members.user_id` makes the loser delete its spare household. Don't create households any other way.
- **Dynamic routes and `usePathname`:** the app shell's nav reads the path, which a route like `/join/[token]` only knows per request, so the shell is wrapped in `<Suspense>` in `(app)/layout.tsx`.
- **PowerShell editing:** `R` is an alias for `Invoke-History`, and a one-element array of arrays collapses; use a small Node script for multi-line replacements (a bad replace once rewrote every `a` in a file).
- **Email sends in the background and never throws to the caller** (`sendInBackground`) for reset, verification and the new-device notice, so what the person sees can't depend on whether an address exists. Invites await the send so the owner learns it failed. Test addresses (`@example.test`, `example.com`…) can never deliver; real sending drops them, the outbox keeps them.
- **Resend without a domain only delivers to your own account address** (`onboarding@resend.dev`). A 403 from Resend for any other recipient means the domain isn't verified yet.
- **Two network adapters on the dev PC** (Wi-Fi and a VPN). Next.js printed the VPN address as its "Network" URL; a phone can't reach it. Use the Wi-Fi address for Expo (`REACT_NATIVE_PACKAGER_HOSTNAME`) and the API URL.

## Environments

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. Local default points at PGlite on port 5433. |
| `DATABASE_POOL_MAX` | Connections to open. Must be `1` for local PGlite. |
| `BETTER_AUTH_SECRET` | 32+ character secret (`openssl rand -base64 32`). |
| `BETTER_AUTH_URL` | Public URL of the web app. |
| `PLAID_CLIENT_ID`, `PLAID_SECRET` | Optional. Plaid keys (sandbox keys from dashboard.plaid.com). Server only. |
| `PLAID_ENV` | Optional. `sandbox` (default, fake banks) or `production`. |
| `PLAID_TOKEN_ENCRYPTION_KEY` | Optional. 32 random bytes, base64: encrypts bank access tokens. Keep it; changing it forces banks to be linked again. |
| `RESEND_API_KEY` | Optional. Resend API key (sending access). Without it mail goes to `.data/outbox`. Server only. |
| `EMAIL_FROM` | Optional. Sender, for example `FIRE <noreply@yourdomain.com>`. Default `FIRE <onboarding@resend.dev>`, which only delivers to your own Resend account address. |
| `EMAIL_DELIVERY` | Optional. `outbox` writes mail to `.data/outbox` even when a key is set. |

Each package validates its own variables with Zod in `src/env.ts`. A new variable must also go in `.env.example`, `turbo.json` `globalPassThroughEnv` and the CI workflow placeholders, unless it is optional like the Plaid ones (bank sync is simply off in CI, so no placeholder is needed). Bank sync is on only when all of the Plaid keys and the encryption key are set.

Local development uses **PGlite** (real Postgres in-process, served on `localhost:5433` by `pnpm dev`, data in `.data/pglite`, git-ignored; delete the folder to reset). A Postgres installed on the computer works as well (tested on PostgreSQL 18: create a `budget_app` login and database, point `DATABASE_URL` at it, set `DATABASE_POOL_MAX=10`, run `pnpm db:migrate`); `pnpm dev` starts PGlite only when `DATABASE_URL` points at port 5433, so nothing extra runs. With a real Postgres the local pool limit of 1 is not needed, and parallel queries (the dashboard issues several at once) were checked there. Production is any Postgres (Neon recommended) via `DATABASE_URL`; the web app deploys to Vercel with root directory `apps/web` (see the README).


Migration 0019 makes goals.target_cents nullable. Shared core returns no_target/null estimates for targetless goals; web dashboard and native cards avoid division or false completion. Goal completion requires a concrete reached target.

Forecasting initial page: forecastStartingBalances and forecastCash in core provide liquid-account classification and bounded monthly nominal cash projections; all account reads use the existing scoped account.list API. No forecast persistence or real-data writes. This is not the full FORECASTING-IMPLEMENTATION-PLAN.md engine.
