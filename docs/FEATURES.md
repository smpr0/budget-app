# FIRE — Features and API reference

## FIRE brand and Green theme

Current visual evidence: [FIRE branding verification](BRANDING-VERIFICATION.md).

**FIRE — Financial Independence** is the public identity. The tagline is **Build your freedom.**
The promise is: budget with purpose, track your progress, and work toward financial independence.
Independence means more choice over how users live and work; early retirement is optional. The descriptor is not a redefinition of the established FIRE acronym.

The approved logo is a bright green flame with a transparent dollar-sign cutout and matching bright green FIRE wordmark on its right. Web landing, authentication and navigation, and native screen headers use the horizontal artwork. Browser, PWA and native install icons and native splash use the flame alone on charcoal (transparent foreground for adaptive icons). The dollar cutout reveals the surrounding surface in both themes. The Financial Independence descriptor remains separate text.
Use confident typography, mostly neutral surfaces with very light green hints and restrained sage accents.
Apply the identity on landing/authentication screens, app navigation, browser titles, install metadata,
native app identity, email, recovery-code downloads and data-export readme.

| Role | Green light | Green dark |
| --- | --- | --- |
| Background | Soft white `#F8FAF8` | Neutral charcoal `#191E1C` |
| Card | `#FFFFFF` | Neutral charcoal `#252B27` |
| Text | `#27332B` | `#F2F5F2` |
| Brand green | `#22C55E` | `#22C55E` |
| Primary action / link | Muted green `#356B4B` with white text | `#A3C8AC` with charcoal text |
| Positive progress | Muted green `#4D7759` | `#A0C4A8` |
| Muted text | `#657169` | `#BDC7BF` |
| Warning / destructive | `#8B651C` / `#B42332` | `#D8B775` / `#F19C9D` |


**Color hierarchy:** neutral surfaces dominate; green is reserved for small accents. The chosen `#22C55E` stays in the logo. Muted green `#356B4B` anchors actions and links; off-white `#F5F8F5` distinguishes navigation; a very light green hint `#EDF4EE` marks selections. Dark mode uses neutral charcoal `#191E1C`, `#252B27` cards and restrained sage `#A3C8AC` controls. Muted blue, copper, lavender and rose distinguish chart series. Warnings retain amber and destructive actions retain red, with text/icons providing meaning beyond color.

Semantic tokens control light/dark surfaces, controls, focus rings and positive states. Green actions must not replace
warning/error labels. Charts retain consistent entity colors (income blue, spending orange, net worth aqua), labels and
table alternatives. Normal text and primary button labels must meet 4.5:1 contrast. No financial outcome or retirement date is guaranteed.

Internal `@budget/*` packages, `budgetapp://` callback scheme, Expo slug, storage keys and existing records remain unchanged
for compatibility. Existing 2FA enrollments keep working; new authenticator enrollments display FIRE.
Forecasting and retirement calculations remain separate functional scope, not features introduced by this rebrand.



**Forecasting planning:** [Forecasting implementation plan](FORECASTING-IMPLEMENTATION-PLAN.md) covers guided setup, account-based projections, scenarios, life events and comparison. Not implemented; release placement is undecided. This can use investment account balances and editable growth assumptions without the deferred holdings screen.

**V1 scope:** the dedicated Investments screen, individual holdings and stock-growth tracking are deferred beyond V1. Existing investment account balances and the balance-only dashboard widget remain. The [Investments implementation plan](INVESTMENTS-IMPLEMENTATION-PLAN.md) is retained for future work.

## Goals upgrade increment (October 2026)

Goals has Save up and Pay down views. Save up adds dated dollar assignments/returns, visible account availability/shortfalls and assignment history. Assignments do not move real money or count as budget actuals. Remove percentage links before assigning dollars from an account. Dollar funds remain reserved through archive/completion until returned. Deleting a funding account folds assignments into saved separately; deleting a goal releases its claims. Member departure drops assignments on moved accounts.

Pay down derives visible outstanding liabilities and saves APR, payment and inclusion. Planned/avalanche/snowball previews support monthly/one-time extras for accelerated strategies and freed-payment rollover. Interest is estimated monthly and rounded to cents; projections stop at 100 years. Zero-payment accounts are excluded. Simulations do not modify budgets or send payments.

New `goal` procedures: `funds`, `activity({id})`, `allocate({goalId,accountId,amountCents,date,note})`, `debts`, `saveDebt({accountId,aprBps,paymentCents,included})`. Positive assignments add funds; negative returns release them. Today/past dates only. Export adds `goal-allocations.csv` and `debt-settings.csv`, filtered to visible accounts.

Remaining Goals 3.0 work: transaction linking, spending/reconciliation, richer forecasts, monthly plan history, debt Save to Budget and native writes. See [implementation plan](GOALS-3-IMPLEMENTATION-PLAN.md).

What is built, how it behaves, and which tRPC procedures back it. Architecture is in [`ARCHITECTURE.md`](ARCHITECTURE.md); working rules are in [`CLAUDE.md`](../CLAUDE.md).

Requirements and their built status are in [`BRD.md`](BRD.md); every user flow is in [`flows.md`](flows.md); screenshots of every screen (desktop and 375px phone) are in [`screenshots/`](screenshots/) and indexed in BRD section 8.3. Whenever a page here changes, those three change in the same branch.

## Status by roadmap phase

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Setup: Next.js, Tailwind, shadcn/ui, Turborepo monorepo, `@budget/core` | Done |
| 1 | Foundation: responsive app shell, Postgres + Drizzle, Better Auth, tRPC, CI | Done (Vercel deploy pending) |
| 2 | Core data model: accounts, manual transactions, categories, real dashboard | Done |
| 3 | Transactions: search/filters, bulk edit, CSV import, rules, transfers, splits | Done |
| 4 | Budgeting: monthly category budgets, rollover, Budget page | Done |
| 5 | Dashboard and reports: net worth, cash flow, spending charts | Done: report API, Reports page and dashboard charts (Recharts, web only) |
| 6 | Mobile app: Expo app in `apps/mobile`, PWA for web | In progress: 6.0 spike, 6.1 foundation, 6.2 read-only screens and 6.3 writes (add / edit / delete transactions and accounts) and 6.4 budget editing done. Verified by tests, lint, typecheck and an iOS bundle export; **not yet tried on a real iPhone**. Polish done: tab icons, haptic feedback, app icon and splash, installable web app (PWA manifest). Still to do: release builds (needs the deploy, an Apple Developer account and an Expo account), mobile charts, offline use |
| 7 | Bank sync: Plaid sandbox, background sync | Sandbox sync done: link a bank on the web, accounts and transactions arrive, Sync now (web and phone), sign in again, disconnect. Tried against the real Plaid sandbox (the connect-and-sync path, balances and counts checked against Plaid; Plaid's own Link window was not clicked through in the in-app browser). Not yet: real banks, webhooks and scheduled sync (both wait for the deploy) |
| 8 | Smart features: recurring detection, goals, AI categorisation | Recurring bills and savings goals done on the web and (read-mostly) on the phone, with a Goals line in the budget. Checked in the browser against a local Postgres with test data. **AI categorisation and the AI assistant were deliberately skipped.** Not yet: debt payoff plans, forecasting, bill calendar, alerts, advice checklists |
| 9 | Polish: households, 2FA, export, security review | Done on the web: security review and hardening (headers, rate limits, safe logs, breached-password check), two-factor sign-in (web and phone second step), signed-in devices and change password, export (ZIP of CSVs) and account deletion, households with invite links, private accounts and "edited by". Checked in the browser against a local Postgres and by tests. Not yet: an email service (invites and resets are by hand), requiring 2FA for a household, managing households on the phone |

## Pages

| Route | What it does |
| --- | --- |
| `/forgot-password`, `/reset-password` | Ask for a reset link by email (the answer is the same for any address), then choose a new password from the link (works for one hour, once; signs you out everywhere). |
| `/sign-in`, `/sign-up`, `/two-factor` | Email + password auth; with two-factor on, a second step takes the 6-digit code or a recovery code. Both forms keep a `?next=` page (an invite link, for example). |
| `/join/<token>` | An invite link: who invited you, what joining means, and a Join button (needs a fresh account). Signed-out visitors go through sign-in or sign-up and come back. |
| `/dashboard` | A customizable set of widgets (see "Dashboard" below): **Customize** in the header opens a dialog to show or hide each widget and drag them into order; the choice is saved per person. |
| `/accounts` | **Tabs** for All, Credit cards, Cash (checking, savings, cash), Loans, Investments, Real estate (and Other when something is in it). Each tab has a group header with its total and the **1 month change** (amount and percent; for debts the change in what you owe, green when it fell), and a row per account with balance, a 12-week sparkline (its text equivalent is the image label), and "Synced 5 hours ago" or "Last transaction <date>". A **Summary** card beside the list (below it on phones) splits Assets (Cash, Investments, Real estate, Other) and Liabilities (Credit cards, Loans) into coloured proportion bars with a Totals / Percent toggle (percentages add to 100) and a **Download CSV** of the accounts shown. **Credit cards** show **utilization** (amount owed divided by the credit limit) per card and overall, banded Good (under 30%), Watch (30 to 50%), High (over 50%) with the word as well as the colour; a card with no limit shows "Set credit limit" and is left out of the overall figure. **Real estate** is an asset whose balance is its estimated value. At the top, a **Net worth chart**: the current total and its change (amount and percent) over the chosen range; **Performance** (area line; ranges 1 month, 3 months, 6 months, Year to date, 1 year, All time; daily points up to 3 months, monthly beyond, so All time stays light) and **Breakdown** (stacked bars per month, quarter or year: Real estate, Cash, Investments up, Loans and Credit cards down, with the net worth line over them, dashed for the current unfinished period), each with a Chart / Table switch. The header has **Sort** (balance either way, name, most recently updated; remembered in the browser), **Filters** (search plus a checkbox tree: Select all, Assets / Liabilities, groups, accounts; nothing changes until Apply; the chosen accounts scope the tab lists, the Summary and the chart) and **Refresh all** (runs `bank.syncAll`; disabled when no bank is linked), then Add account. Add / edit / delete accounts. Liability accounts take "amount owed" as a positive number. Accounts that came from a bank show a "Synced" badge. In a shared household each shows its owner, a **Private** badge, a menu item to make your own account private or shared, and "N private accounts hidden" under the totals. |
| `/transactions` | Monarch-style list: header with Search / Date / Filters / Add (a menu has Add transfer and Import CSV), a view dropdown, Edit multiple, Sort and Columns; rows grouped by day with the day's net. Add / edit / delete, split, bulk edit. |

| `/transactions/import` | CSV import: pick account and file, map columns, preview with duplicate flags, import. |
| `/budget` | Monarch-style budget: Month / Year / Decade views, a Planned / Actual / Remaining table with Income and Expenses sections (a **Category budget** or a **Flex budget**), a Left to budget card with Summary / Income / Expenses progress bars, Budget Settings and a setup walkthrough at `/budget/setup`. See "Budgets" below. |
| `/recurring` | Bills, subscriptions and paychecks: "Found for you" suggestions (Track / Dismiss), tracked bills and income with a status for today, summary tiles (bills per month, income per month, due in 30 days), add by hand, edit, stop tracking, remove, bring back dismissed ones, price-change notices. Scans when it opens and on "Scan now". |
| `/goals` | Savings goals with progress, standing, the monthly amount needed and a projected finish, linked accounts with shares, mark completed, archive, reopen, delete. |
| `/reports` | Four tabs (`?tab=cash-flow`, `spending`, `income`, `net-worth`) under a header with Clear, a date-range button, Filters, a Reports menu (saved reports) and a green Save: see "Reports tabs" below. The Net worth tab is the page as it was (presets 3M to 24M, net worth, cash flow by month, spending by category). |
| `/cash-flow` | Income, expenses and net savings per month, quarter or year (see "Cash Flow" below). Click a bar to choose a period; tiles, lists and a Sankey diagram follow. |
| `/cash-flow/category/<id>`, `/cash-flow/group/<id>`, `/cash-flow/merchant/<name>` | Drill-down for one category, category group or merchant (`none` is uncategorized): see "Cash Flow drill-down" below. Opened by clicking an item in the Cash Flow lists or a node in the Sankey. |
| `/settings` | Profile, **two-factor sign-in**, **household** (members, invite links, rename, leave, remove, make owner), **password**, **signed-in devices**, **your data** (download, delete account), **bank connections** (connect a bank, see each connection's accounts, status and last sync, Sync now, sign in again, disconnect), categories (add / delete), rules (add, reorder, delete, apply to uncategorised), appearance. |

On phones the sidebar becomes a bottom tab bar. Layouts are designed for ~375px first.

### Mobile app (`apps/mobile`, in progress)

Buttons and filter chips give a light haptic tap (iPhone only; ignored on the web preview). The app icon, splash and the web app's icons are simple placeholders (three white bars on blue) generated by a script: replace them with real artwork before a public release. The web app is installable ("Add to Home Screen" on iPhone, "Install" in Chrome) through `apps/web/src/app/manifest.ts`; there is no service worker yet, so it still needs a connection. The net-worth sparkline and other charts are not on the phone yet: the Home screen shows the 12-month change as a number.

| Screen | What it does |
| --- | --- |
| Sign in, Sign up | Email and password against the same account as the web app. Checks the form before sending; shows the server's message or "Couldn't reach the server". |
| Home (tab) | Net worth with its 12-month change, assets and liabilities, this month's income / spent / cash flow, top 5 spending categories as bars, recent activity. Pull down to refresh. |
| Accounts (tab) | Net worth summary and accounts grouped like the web app, with balances. "Add account" opens a form; tap an account to edit or delete it (deleting also deletes its transactions, after a confirmation). |
| Activity (tab) | Transactions newest first with infinite scroll, an account filter, pull to refresh. Transfers and splits are labelled. "Add transaction" opens a form (expense or income, amount, merchant, date as YYYY-MM-DD, account, category, notes); tap a row to edit or delete it. Transfers can't be edited here. |
| Budget (tab) | With a flex budget (set up on the web) the flexible categories show their spending and a Flexible budget card shows the one number; Fixed and Non-Monthly categories behave as before. Month switcher, budgeted / spent / goals / left, a "Set aside for goals" card linking to Goals, per-category progress bars ("over" in red with the word, never color alone). Every expense category is listed; tap one to set or change its monthly budget and rollover (applies from that month onward), or undo this month's change. |
| Recurring (from More) | Suggestions with Track and Dismiss, tracked bills and income with a status in words, "possibly cancelled", price-change notices with "Got it". Scans when it opens and on pull to refresh. Editing, adding by hand and bringing back dismissed items are web-only. |
| Goals (from More) | Read-only: progress, standing, monthly amount needed or planned, projected finish, linked accounts. Creating, editing, completing and archiving are web-only. |
| More (tab) | Your name and email, Plan (links to Recurring and Goals), Bank connections (the banks linked on the web, their status and last sync, and a Sync now button; connecting a bank or signing in again to one happens on the web), a note on what lives on the web app, Sign out. |
| Setup needed | Shown instead of the app when `EXPO_PUBLIC_API_URL` isn't set. |

Signing out clears the app's cached data and revokes the session on the server.

## Behaviour details

### Transactions
- Amounts are signed cents (negative = money out). Dates are calendar dates.
- **Filters:** free-text search (merchant or notes, `%` and `_` treated literally), account, category (including "Uncategorized"; a split transaction matches if any part does), date range, money in or out (`flow`), and amount range (compared on absolute value). Inverted ranges are rejected.
- **Bulk edit:** change category or delete up to 200 selected rows. Transfer legs are skipped; split transactions are skipped for category changes.
- **Page layout (web):** the header has `Search` (opens an inline box), `Date`, `Filters` and `Add` (the new-transaction dialog; a `...` menu holds Add transfer and Import CSV). On phones these are icon buttons. The toolbar has a view dropdown (All transactions, Uncategorized, Transfers, Spending, Income: shortcuts that set the category, transfer and money in/out filters), `Edit multiple` (the bulk mode above), `Sort` (date newest/oldest, amount high/low by size, merchant A to Z) and `Columns`.
- **Date panel:** presets (Last 7 / 14 / 30 days, This month, Last month, This year, Last year) fill Start and End; nothing applies until Apply. "Last N days" end today; month and year presets cover the whole period.
- **Filters panel:** sections Categories (tree with Select all, group boxes with an indeterminate state), Merchants, Accounts (grouped like the Accounts page; other members' private accounts never appear), Amount (min, max, money in/out) and Other (has notes, is split, is a transfer, came from a bank). A summary with removable chips shows "N filters selected"; Clear all, Cancel, Apply. A full-screen dialog on phones. Values within one list match any of them; different filters combine. **Tags and Goals** sections are not built: the app has no transaction tags and no transaction-to-goal links.
- **Columns:** Merchant, Category, Account, Date, Notes, Edited by, Amount (default: merchant, category, account, amount; at least one stays on). Saved in this browser (`localStorage`), with Reset to default. When sorted by something other than date the rows have no date headings, so a Date column is shown.
- **Row detail panel:** clicking a row or its chevron opens a right-hand panel (a full-screen sheet on phones; the new-transaction form stays a dialog). It has Mark as reviewed (toggles), previous / next arrows through the loaded list, a `...` menu (Split, Edit amount and account, Delete), the merchant (edit in place), "View N transactions" (filters the list to that merchant), Date, Category (searchable, with a Split link), Notes, Activity ("N events": created by, last edited by) and a red Delete button. Edits save on blur or selection with `transaction.update` and a toast; the panel stays open. Transfers are read-only there ("Edit transfer" opens the transfer dialog). Not built: Spend from a savings goal, Tags, Needs review by, Attachments, Original statement (the bank's raw text isn't stored), hiding transactions.
- **Review status:** `transactions.reviewed_at` (null = needs review). Typed-in transactions and transfers start reviewed; CSV-imported and bank-synced ones start unreviewed (a small dot on the row). Existing rows were marked reviewed by the migration. Filters > Other has Reviewed and Needs review.
- **Inline category:** click a row's category to open a searchable picker: a Recommended group first (categories used for that merchant, then most used overall), then every group. Saved at once with `transaction.update`. Not offered for transfers or split transactions, nor on the phone list (use the panel).
- **Edit multiple:** the toolbar shows Cancel and `Edit N`; Edit N opens "Edit N transactions" with Merchant, Category, Date, Notes (set or clear) and Review status, all defaulting to "No change", only changed fields are sent (`transaction.bulkUpdate`, up to 200). Transfer legs are skipped, split transactions take every change except the category, rules are not re-run. The panel also has Delete N (confirm, then `transaction.bulkDelete`).
- **Deleting:** from the panel (button and `...` menu), from the row's `...` menu (labelled "Actions for <merchant>", always visible on phones), and in bulk. Each asks first; a split transaction's confirm says its parts go too; deleting a transfer row deletes both legs (`transfer.delete`); bulk reports how many were deleted and how many skipped (transfers).
- **Sort:** Date (new to old, default), Date (old to new), Amount (high to low), Amount (low to high), Merchant (A to Z). Amount sorts by size (money in and out compared by absolute amount). Only date sorts show day headings; other sorts show a flat list with a date on each row.
- **Search:** the Search button opens the box (merchant or notes, debounced); the X or Escape clears and closes it; the button is outlined while a search is active; Clear all in Filters clears it too. It combines with Date, Filters and Sort.
- **Day headings:** "October 22, 2026" with the day's net on the right (money in minus money out, transfers left out; money out shows without a sign, money in as "+$13.26"). The totals come from the API (`dayTotals`) so a day continued on the next page is exact.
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
- Spending counts split parts under their own categories, treats refunds as reducing spending, and excludes transfers. Income categories can be given a planned amount too (rollover is expenses only).
- **Two systems, chosen in Budget Settings** (a household with no setting yet keeps the category budget):
  - **Category budget:** every category has its own planned amount. The table has Income and Expenses sections with collapsible groups; a group's planned amount is the sum of its categories (read-only). Planned amounts are typed in place and saved on Enter or blur; a small panel under the field lets the person choose, for that edit, "This and all future months" or "This month only". Categories with no budget and no spending sit behind "Show N unbudgeted". Remaining shows a word and icon when over (never red alone), a thin progress line, and a rollover button that opens "Rolled over from last month / Planned / Available / Actual / Remaining to roll over" with a switch to turn rollover on or off. Money out with no category shows as an "Uncategorized" row so the totals add up.
  - **Flex budget:** expenses sit in three buckets. **Fixed** and **Non-Monthly** categories are budgeted one by one; **Flexible** has ONE editable number (optional rollover) with an "Unallocated Flexible Budget" row (what is left of it) and the flexible category groups under it, each showing its actual and what is left of the flexible number after it. Each category is in exactly one bucket: the defaults come from its name (`defaultFlexBucket` in core: rent, mortgage, loans, insurance, phone, internet... are Fixed; travel, gifts, donations, taxes, medical, maintenance... are Non-Monthly; the rest Flexible) and the ⋯ menu on a row moves it. Switching systems keeps both sets of numbers.
- **Left to budget** = planned income − planned expenses (category mode: sum of category plans; flex mode: Fixed + Non-Monthly + the flexible number). Green when positive; negative reads "Over-allocated". (The older "Left = budgeted − spent − goals" on the dashboard, goals and phone is unchanged and uses `budget.month`.)
- **Month / Year / Decade:** Month is the table. Year shows one column per month of the year and Decade one column per year (ten years from the selected year, title "2026 - 2035"), in the same Income / Expenses table (groups with their totals, categories, "Show N unbudgeted", Total Income and Total Expenses) showing **planned** amounts only: a year adds up the planned amount in effect for each of its months (so a year where budgets started part-way is lower). In a flex budget the rows are the Fixed and Non-Monthly categories and one Flexible row (the flexible number). The name column stays fixed while the columns scroll inside the card; clicking a month heading opens that month; the arrows move by a month, a year or ten years. Everything comes from one `budget.period` request (`buildPlannedGrid` in core).
- **Budget Settings:** System (Flex, recommended / Category); "By default, apply budget changes to" (This month only / All future months). "All future months" writes one row (it stays in effect until a later row replaces it); "This month only" writes that row plus a row for the next month that restores the amount in effect before the edit (unless next month already has its own row). **Recalculate default budgets** (confirm) replaces every amount from the current month on with each category's average of the last 3 full months, rounded to $5, and the flexible number with the average of all flexible categories; earlier months and rollover choices are kept. **Clear all budget values** (confirm) deletes every planned amount in every month (settings and buckets stay). **Start setup** opens the walkthrough.
- **Walkthrough** (`/budget/setup`, full screen, progress bar, Back and Exit): monthly income → "Two different ways to track your money" (Keep / Continue, the current one marked) → expenses (Flex: Fixed, then Non-Monthly, then the single flexible number with the monthly average of each flexible category; Category: every group) → "You're all set!" (Budgeted income, Budgeted expenses, Left to budget or save). Grey placeholders and "Fill in suggestions" come from the household's own last 3 full months (transfers out, split parts under their category, other members' private accounts left out). **Nothing is saved until "View my budget"** (one `budget.saveSetup` request, amounts apply from this month on); Exit asks to confirm if anything was changed. There is no "Add group" step (categories are managed in Settings).

### Reports
- **Range:** one preset row above everything (3 / 6 / 12 months, year to date, 24 months, ending at the current UTC month; default 6 months). Everything below re-renders for that range, and while new data loads the previous charts stay on screen dimmed instead of flashing a skeleton. The choice isn't remembered across reloads.
- **Summary tiles:** net worth at the end of the range with its change since the end of the first month, plus money in, money out and net cash flow. The change is hidden when there are no balances yet.
- **Charts** (Recharts, `apps/web` only): net worth as a line over a faint wash with the latest month marked; cash flow as paired columns (money in, money out); spending by category as horizontal bars with the value at the tip. Spending shows the top 7 categories and folds the rest into a gray "Other" bar. Hovering shows every value for that month; the same details appear on keyboard focus.
- **Table view:** every chart has a Chart / Table switch. The tables list every value (the category table is not folded), so nothing is reachable only through a tooltip.
- **Colors:** income blue, spending orange, net worth aqua, "Other" gray. Each entity keeps its color on every page, in light and dark mode. See ARCHITECTURE.md ("Charts").
- **What the report API computes** (the numbers behind the charts):
  - **Net worth** at each month-end (assets, liabilities, total), including activity before the range; transfers don't change it.
  - **Cash flow** per month: money in and out using the dashboard's sign-based definition (a refund counts as income), transfers excluded.
  - **Spending by category**: ranked net spending, split parts under their own category, refunds reduce their category, income and transfers excluded. (So a month's "spent" can differ slightly between cash flow and category spending when there are refunds.)
  - The range is an inclusive list of months, at most 60.

### Cash Flow
- **Top chart:** a Monthly / Quarterly / Yearly switch and a **Filters** button. One bar per period: income above zero, expenses below, and a white net-savings line over the bars; the line segment into the unfinished (current) period is dashed. Hover (or focus) shows the period, income, expenses, savings and savings rate. Year changes are labelled on the axis ("2026 →", "← 2025"). The arrows page through the periods (12 months, 8 quarters or 6 years at once, fewer on phones); older ones load on demand, up to 120 months, 40 quarters or 10 years, and the back arrow stops at the oldest transaction.
- **Selecting a period:** click a bar, or focus the chart and use the left / right arrow keys (the Table view has a Select button per row). The selected bar keeps full colour and an outline, the others are dimmed. Clicking it again, the current period, or **Reset** goes back to the current period, which is the default.
- **Below the chart:** a heading ("October 2026", "April - June 2026", "2025", with "(so far)" while unfinished) and a **View** select (Bar chart is the default for Monthly, Sankey diagram for Quarterly and Yearly). Four tiles: Income, Expenses, Total savings (income minus expenses) and Savings rate (savings ÷ income to one decimal; it says "No income" instead of a number when income is zero, and is negative when you spent more than you earned).
- **Bar chart view:** Income and Expenses lists, biggest first, each with its amount and share ("$2,432.12 (61.2%)"; shares are rounded so they add up to 100%). A Category / Group / Merchant switch above each list (group = the household's category group; merchants match ignoring case). Top 10 shown, "Show all" for the rest. Share menu: copy values as text.
- **Sankey view:** income sources on the left flow into one "Total income" node and out to the expense items and a "Net income" (savings) node on the right, every node labelled with its name and "$amount (percent)". Category / Group / Both switch ("Both" names items "Group: Category"). Each side shows at most 10 nodes; the rest fold into "Other (n)". If you spent more than you earned there is no savings node: a striped **"Spent beyond income"** source on the left covers the gap, so the diagram still balances and the shortfall is visible. Share menu: download as PNG, copy values as text. On narrow screens it shrinks to its card and scrolls inside it.
- **Filters** (accounts and categories, with group boxes and "Uncategorized") scope the whole page. Transfers are not offered since they are never counted. Choosing nothing in a list is not allowed (Apply is disabled).
- **Rules:** the same as the Reports cash flow: transfers (by `transfer_id` or the Transfer category kind) never count; income is the sum of positive amounts and spending the sum of negative ones, so a refund counts as income; each part of a split transaction counts under its own category (so a category filter sees the parts). Private accounts of other household members are left out and the page says how many.
- **Colors:** the page uses the project's entity colors (income blue, spending orange; savings in the Sankey is aqua, the center node gray, the net line the text color), not the green / red of the Monarch screenshots, so each entity looks the same on every page. Non-color cues: bars sit above and below the zero line, the shortfall node is striped, the selected bar is outlined, and every value is in the tooltip, the lists, and the Table view.

### Reports tabs
- **Header:** **Clear** resets everything; the **date button** opens presets (Last 7 / 14 / 30 days, This month, Last month, This year, Last year) and Start / End inputs with Clear, Cancel and Apply (a range is at most five years); **Filters** are accounts, categories and merchants (search; tick some to count only those); **Reports** lists the saved reports (open, delete); **Save** names the current report and stores it. The date and filter controls scope the Cash flow, Spending and Income tabs and are hidden on Net worth.
- **Saved reports** are per person (not shared with the household) and keep the tab, date range, filters, chart type, grouping, trend period and stacking. A preset stays relative: a saved "Last month" is last month whenever it is opened. Up to 50 per person.
- **Cash flow tab:** tiles Total income, Total expenses, Total net income, Savings rate. Chart type **Trend bars** (income above zero, expenses below, white net line dashed into the unfinished bucket, dotted zero line, Daily / Weekly / Monthly / Quarterly / Yearly with a default that keeps it near 60 bars, Unstacked / Stacked, PNG download, hover tooltip with Income, Expenses, Net income and Savings rate) or **Sankey** (as on the Cash Flow page). Below it a **Breakdown / Transactions** choice: the Income and Expenses lists, or every transaction in the range with Sort. Summary card: range, Total income, Total spending, Net cash flow, Savings rate and Download PNG.
- **Spending and Income tabs:** one tile (Total spending or Total income) and a chart type of **Pie** (donut with the total in the middle and a legend of names, amounts and shares; top 12, "Show all categories", the rest folded into "Everything else"), **Breakdown** (bars biggest first), **Treemap** (areas proportional; each tile prints its name, amount and share) or **Trend bars**, each by category, group or merchant (not for the trend), with Share (copy values) and a PNG download where there is a picture. Below: the transactions of that side in the range, and a Summary card (count, largest, average, total, first, last, Download CSV).
- **Netting:** spending nets refunds against the category they were filed under, so a category whose refunds outweigh its purchases is kept, last, in green as "+$6.70 (-0.6%)" and is left out of the pie and treemap (the pie says so). Which tab money belongs to follows its category kind; uncategorized money follows its sign. Totals on the Cash flow tab use the sign-based definition from the Cash Flow page, so spending there can differ from the Spending tab by the refunds.
- Clicking a list row, pie slice, treemap tile or Sankey node opens that category, group or merchant page. Same rules everywhere: transfers excluded, split parts under their own category, household scoping, other members' private accounts hidden.
- Not built: a comparison with the previous range.

### Cash Flow drill-down
- **Header:** breadcrumb "Cash Flow > Groceries" (the first part links back), **Edit category** (categories only; renames it, names are unique per household) and the same **Filters** panel as the Cash Flow page (its own state; not carried over from the main page).
- **Chart:** bars of this item's total per Daily / Weekly (Monday to Sunday) / Monthly / Quarterly / Yearly bucket. Spending is the bar above zero; refunds and credits are a **striped aqua** bar below it (the stripes are the non-color cue); an income category is the other way round. A dotted line marks the average (from the first bucket with activity to the last finished one). Back and forward arrows page through the buckets (31 days, 13 weeks, 12 months, 8 quarters or 6 years at once, fewer on phones), older ones load on demand (up to 365 days, 156 weeks, 120 months, 40 quarters, 10 years). Selecting a bucket works like the main page (click, arrow keys, or the table twin's Select button; default is the current one; Reset).
- **Transactions card:** the selected bucket's transactions under date headings with each day's total, with a Sort control (date or amount). A split transaction appears once per matching part with that part's amount and a "Split" badge; the chevron opens the usual **Edit transaction** dialog. This is a simpler list than the Transactions page's: Edit multiple and Columns are not offered here (they live on `feat/transactions-toolbar`).
- **Budget card** (expense categories only): for the selected bucket's month (the current month if the bucket is still running): Starting balance (budget plus rollover), Rolled over last month, Planned, Actual and Remaining to rollover (or Overspent), from the same `budgetProgress` as the Budget page; without a budget it says "No budget set. Set one" with a link. There is no "Reset Rollover" action.
- **Summary card:** Total transactions, Largest, Average, Total spending (or income; credits reduce it), First and Last transaction, and **Download CSV** of the bucket's transactions (`toCsv`).
- Same rules as the main page: transfers excluded, split parts under their own category, a merchant counts whole transactions (matched ignoring case and surrounding spaces), household scoping and other members' private accounts hidden ("N private accounts hidden").

### Add account
- **Accounts → Add account** opens a screen with a bank search box and tiles: Banks & credit cards, Investments & loans (both open Plaid Link; replaced by a note when Plaid isn't set up), Real estate, crypto, and more, Company equity, Import transactions (CSV) and Add manual account. Each tile says how many accounts it holds.
- **Manual picker:** Asset (Cash, Investments, Real estate, Vehicles, Valuables, Other assets) and Liability (Credit card, Mortgage, Loans, Other liabilities). The form for each kind is preset (the Type field only shows for Cash: checking, savings or cash). Vehicles and valuables ask for an estimated value; liabilities for the amount owed.
- **Groups:** mortgages join Loans; vehicles, valuables and other assets are "Other assets"; other liabilities have their own group and colour. The Accounts tab for a group with no accounts is hidden for the two "other" groups.
- **Company equity:** a company (private or public, employment status, start date, valuation method 409a / preferred / custom, funding round, fully diluted shares) with grants (options with a strike price, RSUs, shares; cliff, vesting period, monthly / quarterly / annual vesting). Prices go to fractions of a cent. The vested value (options count the price above the strike, never below zero) is the account's balance; not-yet-vested value is shown apart in **Manage equity** (account menu). The valuation method can't change after the company is created; a company can be linked to an existing asset account, whose balance is then left alone. Balances catch up with vesting when the Accounts page is opened.
- Not built: Zillow/automatic home values, holdings with live prices, grant document upload, balance-history import, bank logos.

### Bank sync
- **Connect** (web, Settings): Plaid Link opens, you sign in at your bank (the app never sees the password), and the bank's accounts and transactions are brought in. In Plaid's sandbox the test bank login is `user_good` / `pass_good`.
- **Accounts** keep the name Plaid gives them (rename freely), are typed automatically (checking, savings, credit card, loan, investment), and their **balance always equals the bank's**: it is re-matched on every sync. Only US-dollar accounts are imported.
- **Transactions** get your rules' categories on arrival. When the bank later changes one, amount, date and merchant update, but your **category and notes are kept**. Pending transactions wait until they post. Removed ones disappear.
- **Sync now** (web and phone) is safe to press repeatedly. If it reports "sign in again", use **Sign in again** on the web: it reconnects the same bank without duplicating anything.
- **Disconnect** stops new transactions and keeps everything already imported as ordinary accounts and transactions. Linking a bank you already imported from CSV creates a second set of accounts (no merging yet).
- Off by default: with no Plaid keys the card says "Bank sync isn't set up on this server".
- Setup, security and limits are in [ARCHITECTURE.md](ARCHITECTURE.md) ("Bank sync (Plaid)").

### Recurring bills
- **Finding them:** 3 or more transactions from one merchant, in one direction (money out = bill, money in = income), at a regular interval (weekly, every 2 weeks, twice a month, monthly, quarterly, yearly), with amounts within 10% of each other. Transfers are left out. Only the newest run of steady amounts counts, so a fresh price change waits until the new price has repeated. A subscription that stopped long ago (no charge for over two intervals) isn't suggested.
- **Suggested, tracked, dismissed:** a found item is *suggested* until you *Track* it or *Dismiss* it; a dismissed merchant is never suggested again (it can be brought back). Adding one by hand tracks it straight away and takes over a suggestion for the same merchant. A name typed by hand ("Netflix") finds the bank's wording ("NETFLIX.COM 866-579-7172").
- **What is expected:** next date = last payment + one interval; amount = the latest amount, or for a variable bill (amounts that differ by more than about 3%) the average of the last 3.
- **Status today:** *Overdue* 3 or more days after the expected date with no payment; *Due* within a week; *Paid* (further out, with this month's payment in); otherwise *Upcoming*. A payment counts if it is the same merchant and direction, within 5 days early and within 20% of the amount; a late payment still counts, so a paid bill never stays overdue. After two missed intervals a tracked item is flagged *possibly cancelled*.
- **Price changes:** a new amount more than $1 **and** 5% away from the old one on a tracked, non-variable item updates it and shows "Price up/down: was X, now Y" until you press "Got it". If it changes twice before you look, the earliest unseen price is kept. There are no push or email alerts yet.
- **When it runs:** a scan runs when the Recurring page or the dashboard opens, on "Scan now", and on pull to refresh on the phone. It needs no bank link: typed, CSV and bank transactions all count. Bank sandbox data repeats monthly, so it produces many suggestions: dismiss them.

- **The Recurring page** has two tabs. **Monthly** shows one month: Income, Expenses and Credit cards (total, progress, paid, remaining), then Upcoming (not yet paid, overdue first, with a total bar), Complete (paid, at the amount actually paid, with a total bar) and Skipped, as a list or a Sunday-first calendar (on a phone each day shows a count and tapping it lists the day's items). **All recurring** is a grouped table (By status: Active and Stopped, By category, By frequency). **Filters** (Type, Payment account, Categories, Frequency, Name) work on both tabs. **Manage recurring** offers synced accounts, adding by hand (start date, weekly / every 2 weeks / twice a month / monthly / every 3 months / yearly, account, category), finding merchants (the scan, with a toast) and searching merchants by name (3 characters or more).
- **Dates in a month:** counted from the item's next date: weekly and every 2 weeks several times, twice a month on its day and the day 15 apart (clamped), monthly on the same day (clamped), every 3 months and yearly only in their months; never before the start date. **Status of a date:** paid (a matching transaction, each transaction settling one date, or Mark as paid), skipped, overdue (3+ days past), due (within 7 days ahead), upcoming.
- **Blocks:** *Credit cards* = Transfer-category items paying one of your credit card accounts (name or last digits match, or charged to a credit card account); *Expenses* and *Income* = the rest by direction; plain transfers are listed but not counted; skipped dates count nowhere.
- **Row menu:** Edit, Mark as paid, Skip this month, Undo, View transactions (`/transactions?search=<name>`), Stop tracking / Track again, Delete. Mark and Skip move the item to its next date; scans never undo them.
- **API:** `recurring.month({ month })` (rows with status, paid amount and date, names, block, plus `summary` and `hiddenAccountCount`), `recurring.mark({ id, date, kind: paid | skipped, paidOn?, amountCents? })`, `recurring.unmark({ id, date })`, `recurring.searchMerchants({ query })`; `recurring.list` now also returns `group`, `accountName`, `categoryName`. Items tied to another member's private account are hidden and their transactions ignored.

### Goals
- **Progress** = the amount saved separately plus each linked account's share of its current balance (an overdrawn account counts as zero). Only savings, checking and other asset accounts can be linked, not debts.
- **Sharing an account:** one account can't be promised to active goals for more than 100% in total; the app says how much is left ("Only 40% of Savings is left to allocate"). Archived and completed goals hold no share. Reopening re-checks it.
- **Monthly needed** = (target − progress) ÷ months left, counting the current month, rounded up: $12,000 in 12 months with $3,000 saved is $750. A date in this month or the past asks for the whole remainder.
- **Pace and projection:** the average monthly change of the linked balances (times their shares) over the last 3 full months gives a projected finish. If the pace is measured but flat or falling, the goal is *behind*; with nothing linked it says it needs history.
- **Standing:** target reached, on track (projection meets the date), behind, past its date, no target date, or needs history. *Mark as completed* is offered once the target is reached and keeps the completion date; completed and archived goals stay in history.
- **In the budget:** each active goal sets aside its planned monthly amount (or the amount needed) in the months it is running, from the month it was created to the month of its target date. The Budget page shows a Goals tile and a card, and **Left = budgeted − spent − goals**.
- **Deleting a linked account** first moves each goal's share of that balance into the goal's saved amount, so progress doesn't drop (an overdrawn account adds nothing).

### Security and sign-in
- **Two-factor:** on from Settings (password, scan the QR code, confirm a 6-digit code, save 10 recovery codes shown once); off or new codes with the password. Sign-in then asks for the code (or a recovery code) and can trust the device for 30 days. The phone's sign-in handles the second step; turning it on is web-only.
- **Devices:** every session with browser, system, IP and sign-in date; sign out one or all others. **Password:** current password, new one of at least 10 characters (checked against known breaches in production), other devices signed out by default.
- **Limits:** sign-in, sign-up and password changes are rate limited in production (5 a minute), and expensive calls (bills scan, bank calls, export, delete) per person.

### Demo mode ("Try the demo")
- **Button:** in the landing page's top bar and hero, and under the sign-in form. It signs in as a throwaway demo user (Better Auth anonymous sign-in, `user.is_anonymous`), calls `demo.start`, and opens the dashboard. Hidden, and the endpoints refuse, when the demo is off.
- **Sample data** (`buildDemoData` in `@budget/core`, built from today's date so it is never stale, the same for the same date): 8 accounts (checking, savings, two credit cards with limits, brokerage, 401(k), a home, a car loan), about six months of transactions, monthly transfers, two split purchases, three rules, this month's budgets, two goals. `seedDemoHousehold` (`packages/api/src/demo.ts`) writes it once per household, then runs the real `scanRecurring`: bills become tracked (linked to account and category) except Planet Fitness, which stays a suggestion; Netflix shows a price rise.
- **Banner and limits:** every signed-in page shows a banner with **Create your own account** and **Exit demo**; the user menu says "Demo with sample data". Settings shows only Categories, Rules and Appearance. The server refuses demo users (`nonDemoProcedure`, "Not available in the demo"): all `bank.*` that talk to Plaid, `data.*`, and the household changes (`rename`, invites, join, leave, remove, hand over). No email is sent for a demo user.
- **Lifetime:** deleted after 24 hours (user row; the household and every table cascade). `demo.start` deletes expired demos each time it runs; `pnpm --filter @budget/db demo:cleanup` does the same from a script, to be scheduled hourly after the deploy. Exit demo, signing up and signing in to a real account delete the demo user at once; nothing carries over.
- **Switch:** `DEMO_MODE=on|off`; unset means on outside production and off in production. The landing and sign-in pages read it when they are built, so set it for the build as well as the server.

### Email
- Needs `RESEND_API_KEY` (and, for real use, `EMAIL_FROM` on a domain you verified at Resend). Without a key, mail is written to `.data/outbox` as text files, so every flow can be tried locally. `pnpm --filter @budget/email send-test you@yourdomain.com` sends one real test message.
- **What is sent:** password reset links, an email-confirmation link at sign-up (resend it from Settings → Profile, which also shows Verified / Not verified; verification is encouraged, not required), household invites (type an address in Settings → Household and the link is emailed as well as shown), and a notice when your account is signed in from a kind of device it hasn't used before (never for the first one).

### Your data
- **Download my data** (password, and code if two-factor is on): a ZIP with `accounts.csv`, `balance-history.csv` (month-end balances), `transactions.csv`, `splits.csv`, `categories.csv`, `rules.csv`, `budgets.csv`, `goals.csv`, `goal-accounts.csv`, `recurring.csv`, `bank-connections.csv` and a README. Amounts are in dollars; text that could run as a spreadsheet formula is prefixed with `'`; no bank credentials. It contains what you can see, so other members' private accounts are left out.
- **Delete my account** (email, password, code): revokes your bank connections, deletes everything and signs you out. In a shared household a member leaves first, taking their own accounts with them; an owner must hand over or remove everyone first.

### Households
- **One household per person.** Everyone starts in their own; accounts, transactions, categories, budgets, goals, rules and bills belong to the household, and a row remembers who created it. Up to 5 people.
- **Inviting:** the owner creates a link (shown once, valid 7 days, one person, revocable, up to 5 open). Joining needs a **fresh account**: nothing is merged, the new person's empty household and its default categories are replaced by the household's.
- **Leaving or removal:** the person keeps the accounts they own and those accounts' transactions, in a household of their own, with the categories those used copied across. Budgets, goals and rules stay behind, and a goal's links to the moved accounts are dropped. The owner can hand over ownership; an owner can't leave while others remain.
- **Private accounts:** the owner of an account can hide it from the others. It then does not appear in their account list, net worth, transactions, budgets, reports, goals, bills or export, they can't change it or move money into it, and every total says "N private accounts hidden". Bill detection ignores private accounts for everyone.
- **Edited by:** each transaction shows who last changed it and when, in its edit dialog.
- **Deleting an account** needs its owner or the household owner.

## tRPC API reference

All procedures except sign-in are `protectedProcedure`: they require a session, and `ctx.scope` (`userId` + `householdId`, taken from the session) scopes every query to the signed-in user's household. Routers are in `packages/api/src/routers/`, registered in `src/root.ts`. Inputs are Zod schemas from `@budget/validators`.

| Router | Procedures |
| --- | --- |
| `user` | `me` |
| `demo` | `status` (`isDemo` for the caller), `start` (fills a demo user's household with sample data, once; rate limited to 3 a minute; refused for real accounts and when the demo is off) |
| `account` | `list` (with balances, owner, privacy and net-worth summary, plus `hiddenAccountCount`), `create`, `update`, `delete`, `setPrivate` (owner only) |
| `equity` | `list` (companies with grants, price and vested / unvested value; also brings managed account balances up to date, `balancesUpdated`), `createCompany` (creates a Company equity account unless `linkedAccountId` names an asset account), `updateCompany` (never the valuation method), `deleteCompany` (also deletes the account it made), `addGrant`, `deleteGrant` |
| `household` | `get` (members; invite links for the owner), `rename`, `createInvite` (optional `email`: also emails the link; returns `emailed`), `revokeInvite`, `previewInvite`, `join`, `leave`, `removeMember`, `transferOwnership` |
| `data` | `export` (ZIP of CSVs as base64) and `deleteAccount`, both re-checking the password (and code) |
| `category` | `list` (grouped; seeds defaults on first use), `create`, `update` (rename), `delete` |
| `transaction` | `list` (filters, multi-select lists `accountIds` / `categoryIds` / `merchants`, flags `hasNotes` / `isSplit` / `isTransfer` / `fromBank`, `sort`, paging; returns `dayTotals` for date sorts), `merchants` (distinct names with counts), `categoryUsage` (category counts for a merchant and overall, for Recommended), `create`, `update`, `delete`, `bulkSetCategory`, `bulkUpdate` (optional merchant / category / date / notes / reviewed on up to 200 ids; returns changed, skipped, categorySkipped), `bulkDelete` (returns count, skipped), `previewImport`, `import`, `getSplits`, `setSplits` |
| `transfer` | `create`, `update`, `delete` |
| `rule` | `list`, `create`, `update`, `delete`, `reorder`, `applyToUncategorized` |
| `budget` | `plan` (everything the page shows for a month: groups with planned / actual / remaining per category, `flex`, `buckets`, `income`, `expenses`, `leftToBudgetCents`, goals), `month` (the older summary the dashboard, goals and phone read; with flex the flexible number counts as budgeted; also returns `hiddenAccountCount`, `goals`, `goalsCents`, `leftCents`), `period` (the whole Year / Decade planned grid in one request), `settings`, `updateSettings`, `set` (income or expense category; optional `scope`), `setFlexible`, `setBucket`, `clear`, `recalculate`, `clearAll`, `suggestions`, `saveSetup` |
| `report` | `netWorth`, `cashFlow`, `spendingByCategory` (each also returns `hiddenAccountCount`); `saved.list`, `saved.save`, `saved.delete` (the signed-in person's own reports only) |
| `cashFlow` | `periods` (income, expenses, savings and rate for the last `count` months / quarters / years, the current one flagged `partial`, plus `hasOlder` and `hiddenAccountCount`), `breakdown` (one period's money in and out per category and merchant with the household's categories, plus its totals; the page groups them by category, group or merchant). Both take optional `filters` (`accountIds`, `categoryIds`; `"none"` means uncategorized). `drillPeriods` (one category, group or merchant per day / week / month / quarter / year: spending, credits, average, whether the page is about spending or income) and `drillDetail` (a bucket's transactions, summary and the category's budget); a category or group of another household is NOT_FOUND. For the Reports tabs: `range` (money per category and merchant between two dates, with category kinds), `daily` (money per day and category), `rangeTransactions` (every transaction in the range, a split once per part, at most 3000), `merchants` (for the Filters panel); filters also take `merchants` |
| `dashboard` | `summary`, `layout` / `saveLayout` (the person's widget layout), `netWorthTrend` (daily net worth over 1M / 3M / 6M / 1Y), `spendingTrend`, `investments`, `gettingStarted` |
| `recurring` | `list` (with status for today; dismissed on request), `scan`, `confirm`, `dismiss`, `create`, `update`, `acknowledgePrice`, `delete` |
| `goal` | `list` (with progress, needed amount, pace, projection and standing; archived on request), `create`, `update` (links replaced as a whole), `complete`, `archive`, `reopen`, `delete` |
| `bank` | `status` (is it configured), `list` (connections with their accounts; never the token), `linkToken` (new bank, or `itemId` to sign in again), `exchange`, `sync`, `syncAll`, `remove` |

Shared queries used by several routers (list filters, duplicate detection, rules loading, per-category totals, cash flow, net-worth inputs) are in `packages/api/src/queries.ts`. The Cash Flow queries (`flowByMonth`, `flowDetail`) are in `packages/api/src/cash-flow.ts`.

## Dashboard

The dashboard (`/dashboard`) is a set of widgets in two columns on wide screens and one column on a phone. **Customize** (top right) opens "Customize dashboard": one row per widget with a drag handle, its name and an on/off switch, in two columns. Changes apply and save immediately.

- **Reordering:** drag a row (mouse), or focus its handle and press the up or down arrow, or (touch screens) use the small up / down buttons that appear there.
- **Remembered per person, on the server** (`dashboard_layouts`, one row per user; household members arrange their own). A new person sees every widget except the Getting started guide. Widgets added later appear at the end with their default setting. There is deliberately **no credit score widget**.
- **Layout:** the shown widgets are cut into a left and a right column where their estimated heights come out closest (`splitColumns` in core); stacked on a phone, left then right is exactly the chosen order.

| Widget | What it shows |
| --- | --- |
| Transactions | The 5 most recent, with a filter (all, spending, income, uncategorized); each row links to Transactions. |
| Budget | This month: income earned (only spending is budgeted, so income has no plan), expenses spent against budgeted with a bar, what is left after goals, and spending outside the budget. |
| Investments | The investment accounts and their balances. **The app has no holdings or prices yet**, so there is no "today's change" and no top movers: the widget says so instead of showing numbers. |
| Savings goals | Active and completed goals with status, progress bar and pace ("a month lately", from the linked accounts' last three full months). |
| Recurring transactions | What is still due this month (overdue included) and the total remaining; scans for new recurring charges when the dashboard opens. |
| Spending trend | A running total of spending by day, this month against last month (chart plus table twin). |
| Net worth | Headline, change and percentage over the range, and a daily chart with a range picker (1 month, 3 months, 6 months, 1 year). |
| Getting started guide | Off by default: five first steps (account, transactions, budget, recurring, goal), ticked off from the household's data. |
## What's next

1. **Phase 6 remainder:** run the app on a real iPhone, deploy (Vercel + Neon), then release builds. (Mobile charts will be rebuilt there with a native chart library; the report API, range presets, folding and label helpers in `core` are shared.)
2. **Phase 7 remainder (after the deploy):** real banks (a Plaid Trial or paid plan, production keys, HTTPS), webhooks and a scheduled sync that call `syncItem`, Plaid Link on the phone (needs a development build).
3. **Phase 8 remainder (later):** debt payoff plans (avalanche / snowball), forecasting, a bill calendar, alerts (needs a notification system), advice checklists, credit-card statement balances and due dates. **AI categorisation and the AI assistant were skipped on purpose.**
4. **Email follow-ups (after the deploy):** a verified sending domain (`EMAIL_FROM`), bill and sync alerts and an "export ready" link (they need scheduled jobs), and a "Forgot password?" link on the phone's sign-in. Also: require two-factor for a household, manage households on the phone, and a shared (not in-memory) rate limiter.

Ideas not yet scheduled: merging a linked bank with accounts already imported by CSV, showing pending transactions, transfer detection between linked accounts, investment holdings, a custom date range and remembering the chosen range on Reports, an opt-in texture fill for the charts (for color-blind readers, print and forced-colors), a user time-zone setting (so "this month" isn't UTC), collapsing category groups on the Budget page, editing an existing rule in the UI, auto-detecting transfers in imports, handling a deleted account's orphaned transfer leg.


Savings setup now offers named templates and optional target amounts. A target date requires a target amount. Open-ended savings show a balance without a progress percentage or automatic completion. Percentage tracking is an optional collapsed section; dollar-backed accounts cannot be selected there.

Forecasting now has an initial /forecasting cash-flow scenario page. It reads visible account balances through account.list, accepts temporary monthly income/expense and cash-interest assumptions, and shows annual nominal cash, modeled net position and funding gaps. Liabilities and noncash assets remain fixed; the full scenario/event planner is not implemented.
