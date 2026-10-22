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
| 5 | Dashboard and reports: net worth, cash flow, spending charts | In progress: report API done (PR 1); Reports page and dashboard charts next (PR 2, uses Recharts) |
| 6 | Mobile app: Expo app in `apps/mobile`, PWA for web | Planned |
| 7 | Bank sync: Plaid sandbox, background sync | Planned |
| 8 | Smart features: recurring detection, goals, AI categorisation | Planned |
| 9 | Polish: households, 2FA, export, security review | Planned |

## Pages

| Route | What it does |
| --- | --- |
| `/sign-in`, `/sign-up` | Email + password auth. |
| `/dashboard` | Net worth, spent / income / cash flow this month, recent transactions. |
| `/accounts` | Add / edit / delete accounts grouped by type, with balances and assets / liabilities / net worth. Liability accounts take "amount owed" as a positive number. |
| `/transactions` | Search and filter, bulk edit, add / edit / delete, add transfer, split, import CSV. |
| `/transactions/import` | CSV import: pick account and file, map columns, preview with duplicate flags, import. |
| `/budget` | Month switcher, budgeted / spent / left, per-category progress bars, tap to edit budget and rollover. |
| `/reports` | Placeholder until Phase 5 PR 2. |
| `/settings` | Profile, categories (add / delete), rules (add, reorder, delete, apply to uncategorised), appearance. |

On phones the sidebar becomes a bottom tab bar. Layouts are designed for ~375px first.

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

### Reports (API ready, UI next)
- **Net worth** at each month-end (assets, liabilities, total), including activity before the range; transfers don't change it.
- **Cash flow** per month: money in and out using the dashboard's sign-based definition (a refund counts as income), transfers excluded.
- **Spending by category**: ranked net spending, split parts under their own category, refunds reduce their category, income and transfers excluded. (So a month's "spent" can differ slightly between cash flow and category spending when there are refunds.)
- Range is an inclusive list of months, at most 60.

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

1. **Phase 5, PR 2:** the Reports page (net worth line, cash-flow bars, category spending bars, date-range picker) and dashboard additions (net-worth sparkline, top spending categories), using Recharts in `apps/web` only.
2. **Phase 6:** Expo mobile app reusing `api`, `auth`, `validators` and `core`; PWA for the web app.
3. Later: Plaid bank sync, recurring-transaction detection, goals, AI categorisation, households, 2FA, export, security review.

Ideas not yet scheduled: a user time-zone setting (so "this month" isn't UTC), collapsing category groups on the Budget page, editing an existing rule in the UI, auto-detecting transfers in imports, handling a deleted account's orphaned transfer leg.
