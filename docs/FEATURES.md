# Features and API reference

What is built, how it behaves, and which tRPC procedures back it. Architecture is in [`ARCHITECTURE.md`](ARCHITECTURE.md); working rules are in [`CLAUDE.md`](../CLAUDE.md).

## Status by roadmap phase

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Setup: Next.js, Tailwind, shadcn/ui, Turborepo monorepo, `@budget/core` | Done |
| 1 | Foundation: responsive app shell, Postgres + Drizzle, Better Auth, tRPC, CI | Done (Vercel deploy pending) |
| 2 | Core data model: accounts, manual transactions, categories, real dashboard | Done |
| 3 | Transactions: search/filters, bulk edit, CSV import, rules, transfers, splits | Done |
| 4 | Budgeting: monthly category budgets, rollover, Budget page | Done |
| 5 | Dashboard and reports: net worth, cash flow, spending charts | Done: report API, Reports page and dashboard charts (Recharts, web only) |
| 6 | Mobile app: Expo app in `apps/mobile`, PWA for web | In progress: 6.0 spike, 6.1 foundation, 6.2 read-only screens and 6.3 writes (add / edit / delete transactions and accounts) and 6.4 budget editing done. Verified by tests, lint, typecheck and an iOS bundle export; **not yet tried on a real iPhone**. Still to do: polish that needs new native packages (tab icons, haptics, app icon and splash), release |
| 7 | Bank sync: Plaid sandbox, background sync | Planned |
| 8 | Smart features: recurring detection, goals, AI categorisation | Planned |
| 9 | Polish: households, 2FA, export, security review | Planned |

## Pages

| Route | What it does |
| --- | --- |
| `/sign-in`, `/sign-up` | Email + password auth. |
| `/dashboard` | Net worth with its change and a 12-month sparkline, spent / income / cash flow this month, top spending categories this month, recent transactions. |
| `/accounts` | Add / edit / delete accounts grouped by type, with balances and assets / liabilities / net worth. Liability accounts take "amount owed" as a positive number. |
| `/transactions` | Search and filter, bulk edit, add / edit / delete, add transfer, split, import CSV. |
| `/transactions/import` | CSV import: pick account and file, map columns, preview with duplicate flags, import. |
| `/budget` | Month switcher, budgeted / spent / left, per-category progress bars, tap to edit budget and rollover. |
| `/reports` | Date-range presets (3M, 6M, 12M, YTD, 24M) scoping summary tiles and three charts: net worth over time, cash flow by month, spending by category. Each chart has a Chart / Table switch. |
| `/settings` | Profile, categories (add / delete), rules (add, reorder, delete, apply to uncategorised), appearance. |

On phones the sidebar becomes a bottom tab bar. Layouts are designed for ~375px first.

### Mobile app (`apps/mobile`, in progress)

The tab bar is text-only for now (icons need an icon font; planned for the polish step). The net-worth sparkline and other charts are not on the phone yet: the Home screen shows the 12-month change as a number.

| Screen | What it does |
| --- | --- |
| Sign in, Sign up | Email and password against the same account as the web app. Checks the form before sending; shows the server's message or "Couldn't reach the server". |
| Home (tab) | Net worth with its 12-month change, assets and liabilities, this month's income / spent / cash flow, top 5 spending categories as bars, recent activity. Pull down to refresh. |
| Accounts (tab) | Net worth summary and accounts grouped like the web app, with balances. "Add account" opens a form; tap an account to edit or delete it (deleting also deletes its transactions, after a confirmation). |
| Activity (tab) | Transactions newest first with infinite scroll, an account filter, pull to refresh. Transfers and splits are labelled. "Add transaction" opens a form (expense or income, amount, merchant, date as YYYY-MM-DD, account, category, notes); tap a row to edit or delete it. Transfers can't be edited here. |
| Budget (tab) | Month switcher, budgeted / spent / left, per-category progress bars ("over" in red with the word, never color alone). Every expense category is listed; tap one to set or change its monthly budget and rollover (applies from that month onward), or undo this month's change. |
| More (tab) | Your name and email, a note on what lives on the web app, Sign out. |
| Setup needed | Shown instead of the app when `EXPO_PUBLIC_API_URL` isn't set. |

Signing out clears the app's cached data and revokes the session on the server.

## Behaviour details

### Transactions
- Amounts are signed cents (negative = money out). Dates are calendar dates.
- **Filters:** free-text search (merchant or notes, `%` and `_` treated literally), account, category (including "Uncategorized"; a split transaction matches if any part does), date range, money in or out (`flow`), and amount range (compared on absolute value). Inverted ranges are rejected.
- **Bulk edit:** change category or delete up to 200 selected rows. Transfer legs are skipped; split transactions are skipped for category changes.
- **Rules** categorise new and imported transactions (see Settings); a category chosen in the form always wins.

### CSV import
- Delimiter detected (comma, semicolon, tab); header row guessed into date / description / amount (or separate debit and credit columns) / notes, all adjustable. Date order (M/D/Y, D/M/Y, ISO) and a "spending is positive" sign flip are selectable.
- Unreadable rows are listed with line numbers rather than dropped silently. Limits: 1000 rows and 2 MB per import.
- Duplicates (same account, date, amount, merchant ignoring case and spacing) are flagged and skipped by default, matched one-to-one against what is already in the account.

### Rules
- "If the merchant contains / starts with / is exactly X" plus optional direction and amount range, then set a category. Lower `sort_order` runs first; first match wins. They only fill missing categories and never touch transfers or split transactions.

### Transfers
- Two linked transactions. Create, update (amount, date, notes) and delete act on both legs together. Changing the accounts means deleting and re-creating. Excluded from income and spending; net worth is unchanged.
- If one account is deleted, only its own leg is removed and the other leg remains (not yet handled).

### Splits
- Divide a transaction across 2 to 20 categories. Parts must share the transaction's sign and add up to its amount exactly. Changing the transaction's amount clears its split. A split transaction has no category of its own, and bulk category changes and rules skip it.

### Budgets
- Set an amount per expense category from a month onward; it carries forward until changed in a later month. "Undo this month's change" reverts to the earlier amount. Optional rollover carries unspent (or overspent) money into the next month.
- Spending counts split parts under their own categories, treats refunds as reducing spending, and excludes transfers. Income categories can't be budgeted.

### Reports
- **Range:** one preset row above everything (3 / 6 / 12 months, year to date, 24 months, ending at the current UTC month; default 6 months). Everything below re-renders for that range, and while new data loads the previous charts stay on screen dimmed instead of flashing a skeleton. The choice isn't remembered across reloads.
- **Summary tiles:** net worth at the end of the range with its change since the end of the first month, plus money in, money out and net cash flow. The change is hidden when there are no balances yet.
- **Charts** (Recharts, `apps/web` only): net worth as a line over a faint wash with the latest month marked; cash flow as paired columns (money in, money out); spending by category as horizontal bars with the value at the tip. Spending shows the top 7 categories and folds the rest into a gray "Other" bar (the dashboard shows the top 5). Hovering shows every value for that month; the same details appear on keyboard focus.
- **Table view:** every chart has a Chart / Table switch. The tables list every value (the category table is not folded), so nothing is reachable only through a tooltip.
- **Colors:** income blue, spending orange, net worth aqua, "Other" gray. Each entity keeps its color on every page, in light and dark mode. See ARCHITECTURE.md ("Charts").
- **What the report API computes** (the numbers behind the charts):
  - **Net worth** at each month-end (assets, liabilities, total), including activity before the range; transfers don't change it.
  - **Cash flow** per month: money in and out using the dashboard's sign-based definition (a refund counts as income), transfers excluded.
  - **Spending by category**: ranked net spending, split parts under their own category, refunds reduce their category, income and transfers excluded. (So a month's "spent" can differ slightly between cash flow and category spending when there are refunds.)
  - The range is an inclusive list of months, at most 60.

## tRPC API reference

All procedures except sign-in are `protectedProcedure`: they require a session and scope every query to the signed-in user. Routers are in `packages/api/src/routers/`, registered in `src/root.ts`. Inputs are Zod schemas from `@budget/validators`.

| Router | Procedures |
| --- | --- |
| `user` | `me` |
| `account` | `list` (with balances and net-worth summary), `create`, `update`, `delete` |
| `category` | `list` (grouped; seeds defaults on first use), `create`, `delete` |
| `transaction` | `list` (filters + paging), `create`, `update`, `delete`, `bulkSetCategory`, `bulkDelete`, `previewImport`, `import`, `getSplits`, `setSplits` |
| `transfer` | `create`, `update`, `delete` |
| `rule` | `list`, `create`, `update`, `delete`, `reorder`, `applyToUncategorized` |
| `budget` | `month`, `set`, `clear` |
| `report` | `netWorth`, `cashFlow`, `spendingByCategory` |
| `dashboard` | `summary` |

Shared queries used by several routers (list filters, duplicate detection, rules loading, per-category totals, cash flow, net-worth inputs) are in `packages/api/src/queries.ts`.

## What's next

1. **Phase 6:** Expo mobile app reusing `api`, `auth`, `validators` and `core`; PWA for the web app. (Charts will be rebuilt there with a native chart library; the report API, range presets, folding and label helpers in `core` are shared.)
2. Later: Plaid bank sync, recurring-transaction detection, goals, AI categorisation, households, 2FA, export, security review.

Ideas not yet scheduled: a custom date range and remembering the chosen range on Reports, an opt-in texture fill for the charts (for color-blind readers, print and forced-colors), a user time-zone setting (so "this month" isn't UTC), collapsing category groups on the Budget page, editing an existing rule in the UI, auto-detecting transfers in imports, handling a deleted account's orphaned transfer leg.
