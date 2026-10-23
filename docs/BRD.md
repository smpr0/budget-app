# Budget App — Business Requirements Document

Oct 21, 2026

## 1. Executive summary

This BRD specifies **Budget App**, a personal-finance platform: one place to see every account, track spending, budget, plan goals and manage money with a partner, on web, iOS and Android.

Budget App makes five promises: **Track** (net worth, spending, cash flow), **Budget** (flexible budgets), **Collaborate** (a partner or advisor), **Plan** (goals and forecasts) and **Assist** (an AI assistant over the user's own data). Requirements below are grouped into 15 modules and prioritised MoSCoW (Must, Should, Could).

| Item | Value |
| --- | --- |
| Document type | Business Requirements Document (BRD) |
| Product | Budget App: responsive web first, then iOS and Android |
| Version | 0.1 draft |
| Sources | Product research and general product knowledge |
| Approvers | Product owner, engineering lead, security lead (to be named) |

## 2. Objectives, success metrics and scope

The business goal is a product people keep using: their whole financial picture appears within minutes, and they stay because the weekly review habit is easy.

| Objective | Metric | Target (proposed) |
| --- | --- | --- |
| Fast time to value | Median time from sign-up to first synced account | < 5 minutes |
| Retention | Users still active at 12 months | ≥ 70% |
| Data quality | Transactions auto-categorised correctly (no user change) | ≥ 85% |
| Connection health | Linked institutions syncing without error | ≥ 95% |
| Engagement | Weekly active / monthly active users | ≥ 50% |
| Couples adoption | Households with a second member invited | ≥ 25% |

Targets are proposals for discussion.

**In scope**

- Account aggregation for banks, cards, loans, investments, crypto, real estate and vehicles, plus manual accounts
- Transactions, categories, rules, splits, tags, attachments and review workflow
- Budgets (flex and category), cash flow, recurring bills and subscriptions, goals, forecasting
- Net worth, investments and reports; customisable dashboard
- Household collaboration (partner and advisor access)
- AI assistant and AI categorisation
- Web app, iOS and Android apps

**Out of scope**

- Moving money: payments, transfers, trading or bill pay (the product is read-only)
- Tax filing, credit scores and lending or product offers
- Business bookkeeping beyond simple personal tagging

## 3. Stakeholders and personas

Four personas drive the requirements; the couple is the primary design target because collaboration is a core differentiator.

| Persona | Who | Needs | Key modules |
| --- | --- | --- | --- |
| The couple (primary) | Two partners, 28–45, shared and separate accounts | One shared view, a joint budget, shared goals, without sharing logins | Collaboration, Budgets, Goals |
| The detail tracker | Former Mint or spreadsheet user, reviews every transaction | Precise categories, rules, splits, CSV import, reports | Transactions, Rules, Reports |
| The wealth builder | 35–60, brokerage, retirement, property, equity comp | Net worth, holdings, allocation, performance, forecasting | Investments, Net worth, Forecasting |
| The professional | Financial advisor or coach invited by a client | Read access to a client's picture, joint planning | Advisor access, Reports |

| Stakeholder | Interest |
| --- | --- |
| Product owner | Scope, priorities |
| Engineering | Aggregation, sync, platform delivery |
| Security and compliance | Data protection, SOC 2, privacy law (CCPA/GDPR) |
| Customer support | Connection issues, data fixes |
| Data aggregation partners | Institution coverage and connection reliability |

## 4. Functional requirements

The product needs 15 modules; aggregation, transactions, budgets and collaboration are Must for launch. Priority: M = Must, S = Should, C = Could. Each module lists its requirements, then user stories, business rules, acceptance criteria (given / when / then) and edge cases. Thresholds and limits in the business rules (days, percentages, dollar amounts) are proposed defaults to tune.

### 4.1 Onboarding

| ID | Requirement | Priority |
| --- | --- | --- |
| ONB-1 | Sign up with email and password, Google or Apple; email verification | M |
| ONB-2 | Guided setup: connect first account, choose budget style, invite partner (skippable) | M |
| ONB-3 | Import history from Mint, other apps or a spreadsheet via CSV | S |

**User stories**

- As a new user, I want to sign up with Apple or Google, so that I don't create another password.
- As a new user, I want to see my real accounts within minutes, so that I can judge the app quickly.
- As a former Mint user, I want to import my history, so that my reports start years back, not today.

**Business rules**

1. Setup steps can each be skipped and resumed from a checklist on the dashboard.
2. CSV import accepts date, description, amount and optional category, account and tags; up to 100,000 rows per file.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-ONB-1 | A visitor on the sign-up page | They sign up with email and verify it | The account is created, setup opens at "Connect an account" |
| AC-ONB-2 | A user with a Mint CSV export | They upload it and map columns | Transactions are created on the chosen account, categories are mapped or created, and a summary shows rows imported and skipped |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Email already registered | Offer sign-in and password reset; never reveal whether the email exists beyond that screen |
| CSV with duplicates of synced rows | Flag likely duplicates (same account, date, amount) and let the user skip them |
| CSV in another date or decimal format | Let the user pick the format; preview the first 20 rows before import |
| User abandons setup | Resume from the dashboard checklist on next sign-in |

### 4.2 Accounts and data aggregation

| ID | Requirement | Priority |
| --- | --- | --- |
| ACC-1 | Connect 13,000+ institutions through several aggregators, falling back to another when one fails | M |
| ACC-2 | Account types: checking, savings, credit card, loan, mortgage, brokerage, retirement, crypto, other asset/liability | M |
| ACC-3 | Read-only connections; never store bank credentials | M |
| ACC-4 | Manual accounts with balance history and manual transactions | M |
| ACC-5 | Property value by address and vehicle value by make/model/VIN, refreshed automatically | S |
| ACC-6 | Connection health per account (last sync, error), one-tap reconnect, public status page of institutions | M |
| ACC-7 | Hide, close or exclude an account from budgets and net worth; keep history | M |
| ACC-8 | Balance history chart per account | S |
| ACC-9 | Multi-currency: accounts in their own currency, converted to the household's display currency at daily rates | C |

**User stories**

- As a user, I want to search for my bank and connect it in one flow, so that my balances appear without typing.
- As a user, I want to know when a connection breaks and fix it in one tap, so that my numbers stay right.
- As a homeowner, I want my house's estimated value tracked, so that my net worth is realistic.
- As a user with a cash envelope or an unsupported bank, I want a manual account, so that nothing is left out.
- As a user, I want to hide an old closed account but keep its history, so that past reports stay accurate.

**Business rules**

1. Each institution is routed to the aggregator with the best recent success rate for it; the user can retry with another provider when one fails.
2. Connections are read-only; the app never asks for or stores bank credentials (the aggregator's hosted flow collects them).
3. On first connect, import up to 24 months of history where the provider offers it.
4. Sync runs at least daily per connection, plus on demand (limited to once per 15 minutes per connection).
5. Account balance = latest balance reported by the institution for synced accounts; for manual accounts, opening balance + manual transactions, or a balance the user enters.
6. Liabilities (credit card, loan, mortgage) are stored as negative balances and shown as "amount owed".
7. Property and vehicle values refresh monthly; the user can override with a manual value.
8. A connection in error for 7 days triggers an email and a dashboard banner; balances show "last updated \<date>".
9. Deleting a connection asks whether to keep the accounts (as manual, history kept) or delete them with their transactions.
10. An account can be excluded from net worth, from budgets and cash flow, or both, independently.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-ACC-1 | A user on "Add account" | They search "Chase", complete the provider flow and pick accounts | The chosen accounts appear with balances within 60 s and history imports in the background |
| AC-ACC-2 | A connection whose bank password changed | Sync fails with a login error | The account shows "Reconnect"; tapping it reopens the provider flow; on success sync resumes without duplicating transactions |
| AC-ACC-3 | A user adds property by address | The valuation returns | The asset shows the estimated value and updates monthly; a manual override replaces it |
| AC-ACC-4 | A user hides a closed account | They view a report for last year | That account's transactions still count in last year's report |
| AC-ACC-5 | A user deletes a connection and chooses "keep accounts" | Deletion completes | Accounts become manual, transactions and balance history are kept |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Same bank connected twice (e.g. by both partners) | Detect matching account numbers' last 4 digits and institution; offer to merge, never double-count |
| Provider sends a transaction then changes its id | Match on account, date, amount and description; update instead of duplicating |
| Pending transaction posts with a different amount (tip, hotel hold) | Replace the pending row with the posted one; keep the user's category and notes |
| Institution not supported by any provider | Offer a manual account and CSV import; let the user request the institution |
| Account currency differs from display currency | Show native amount and converted amount; net worth uses the day's rate (ACC-9) |
| Provider reports a balance that disagrees with the sum of transactions | Trust the reported balance; flag the gap for the user's review |

### 4.3 Transactions

| ID | Requirement | Priority |
| --- | --- | --- |
| TXN-1 | Single searchable list across accounts; filter by date, account, category, merchant, tag, amount | M |
| TXN-2 | Edit merchant name, category, date, amount (manual only), notes | M |
| TXN-3 | Review workflow: new transactions marked "needs review"; mark reviewed singly or in bulk | M |
| TXN-4 | Split one transaction across categories; amounts must sum exactly | M |
| TXN-5 | Tags (multiple per transaction) and file/receipt attachments | S |
| TXN-6 | Bulk edit: category, tags, hide, review status | M |
| TXN-7 | Detect transfers between own accounts and credit-card payments; exclude from spending | M |
| TXN-8 | Hide from reports/budgets; pending vs posted status | M |
| TXN-9 | Itemised retailer orders (e.g. Amazon) matched to card charges | C |
| TXN-10 | Export transactions to CSV | M |

**User stories**

- As a user, I want one list of every transaction across accounts, so that I don't log in to five banks.
- As a weekly reviewer, I want new transactions queued for review, so that I can check each one once and move on.
- As a user, I want to split a Costco charge into groceries and household, so that each budget is right.
- As a user, I want a payment from checking to my credit card not counted as spending, so that I don't count it twice.
- As a user, I want to attach a receipt and a note, so that I can find it at tax time.

**Business rules**

1. Amounts are signed integer cents: negative = money out, positive = money in. Never stored as floating point.
2. Synced transactions: date, amount and account are read-only; merchant, category, notes, tags, attachments and hidden flag are editable. Manual transactions: everything is editable.
3. Every new synced transaction starts "needs review"; editing its category marks it reviewed (configurable).
4. Split parts share the parent's sign, each has its own category, and sum exactly to the parent. The parent keeps its amount and has no category while split. Changing the parent amount (manual only) clears the splits after confirmation.
5. Transfers: two transactions in the user's own accounts with opposite amounts within 5 days are proposed as a transfer pair; the user can confirm, unlink or create one manually. Transfers are excluded from spending and income.
6. Hidden transactions stay in account balances but are excluded from budgets, cash flow and reports.
7. Pending transactions are shown greyed out and are excluded from budgets until they post.
8. Attachments: JPG, PNG, PDF up to 10 MB each, 10 per transaction, stored encrypted.
9. Search matches merchant, original description, notes and amount ("42.50" or ">100").

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-TXN-1 | 1,000 transactions across 4 accounts | The user filters to "Groceries" last month | Only matching rows show, with a total, in under 500 ms |
| AC-TXN-2 | A $120.00 charge | The user splits it $80.00 Groceries and $30.00 Household | Saving is blocked with "$10.00 left to assign" until parts sum to $120.00 |
| AC-TXN-3 | A −$500 checking debit and a +$500 credit-card credit 2 days apart | Sync completes | They are proposed as a transfer and, once confirmed, disappear from spending |
| AC-TXN-4 | 30 transactions selected | The user sets category "Dining" in bulk | All 30 change, transfer legs are skipped with a message saying how many |
| AC-TXN-5 | A filtered list | The user exports | A CSV downloads with date, merchant, category, account, amount, tags, notes for exactly the filtered rows |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Refund of an earlier purchase | Positive amount in the expense category reduces that category's spending, not counted as income |
| Transaction in a hidden or excluded account | Excluded from budgets; still searchable when the filter includes hidden accounts |
| Split transaction later re-synced with a new amount | Keep the splits only if amounts still sum; otherwise clear them and flag for review |
| Two identical charges same day (two coffees) | Keep both; never auto-merge identical synced rows with different provider ids |
| Transfer to an account not connected to the app | Category "Transfer" stays one-sided and is still excluded from spending |
| Bulk edit of 10,000 rows | Runs as a background job with progress; the list stays usable |

### 4.4 Categories, merchants and rules

| ID | Requirement | Priority |
| --- | --- | --- |
| CAT-1 | Default category groups (income, expense, transfer), editable, with icons; custom categories | M |
| CAT-2 | Merchant clean-up: normalised names and logos; rename a merchant everywhere | S |
| CAT-3 | Rules: if merchant/amount/account/description matches, then set category, merchant, tags, hide, or review status; ordered, first match wins | M |
| CAT-4 | Offer to create a rule when the user re-categorises; apply rule to past transactions | S |
| CAT-5 | AI auto-categorisation for transactions no rule matches | S |

**User stories**

- As a user, I want sensible default categories, so that I can start without setting anything up.
- As a user, I want "AMZN Mktp US\*2K4" shown as "Amazon" with its logo, so that my list is readable.
- As a user, I want to say "always put Shell in Gas" once, so that I never fix it again.
- As a detail tracker, I want rules to set tags and hide items too, so that reimbursable work costs sort themselves.

**Business rules**

1. Every category belongs to one group and one kind: income, expense or transfer. Kind decides how it counts in budgets and cash flow.
2. Default groups and categories are created at sign-up; users can rename, re-icon, hide, add and delete them.
3. Deleting a category asks for a replacement; its transactions, budgets and rules move to the replacement (or become uncategorised if none is chosen).
4. Merchants are normalised from the raw description; renaming a merchant applies to all its past and future transactions.
5. Rules have conditions (merchant, original description contains, amount equals or in a range, account, direction) joined by AND, and actions (set category, merchant, tags, hide, mark reviewed). Rules are ordered; the first match wins.
6. Rules run on new synced and imported transactions only. They never overwrite a category the user set by hand, and skip transfers and split transactions.
7. "Apply to past transactions" previews the rows it would change before applying.
8. When the user re-categorises a merchant twice the same way, offer to create a rule.
9. AI categorisation runs only when no rule matches; its result is marked "suggested" until the user reviews it.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-CAT-1 | A rule "merchant = Shell → Gas" | A new Shell transaction syncs | It is categorised Gas and the rule name shows on its detail |
| AC-CAT-2 | A transaction the user set to "Travel" | A rule that would set "Gas" is applied to past transactions | That transaction stays "Travel" |
| AC-CAT-3 | Category "Coffee" with 40 transactions and a budget | The user deletes it, choosing "Dining" | All 40 transactions and the budget move to Dining |
| AC-CAT-4 | Two rules match one transaction | It syncs | Only the higher-ordered rule's actions apply |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Rule edited after it ran | Changes apply going forward; offer "re-apply to past" with preview |
| Category deleted that a rule targets | Rule moves to the replacement category, or is disabled with a notice |
| Merchant name shared by two businesses ("Square \*") | Match on full original description, not the cleaned name |
| Amount condition on a refund | Conditions compare signed amounts; "amount between 10 and 20" excludes −10 to −20 unless the rule says "either direction" |
| User hides a default category in use | Existing transactions keep it; it is no longer offered for new choices |

### 4.5 Budgets

| ID | Requirement | Priority |
| --- | --- | --- |
| BUD-1 | Two styles: Flex budgeting (fixed, flexible and non-monthly buckets; the default) and category budgeting (limit per category) | M |
| BUD-2 | Monthly budget per category or group, carried forward until changed | M |
| BUD-3 | Rollover of unspent or overspent amounts to next month, per category | S |
| BUD-4 | Budget vs actual with remaining amount, progress bars and over-budget states | M |
| BUD-5 | Budget suggestions from past spending averages | S |
| BUD-6 | Planned income and left-to-budget | M |
| BUD-7 | Budget Settings: choose the system, whether edits apply to this month only or all future months, recalculate defaults from history, clear all values, start the setup walkthrough | M |
| BUD-8 | Setup walkthrough: confirm income, choose Flex or Category, review expenses with suggestions from history, see a summary | S |
| BUD-9 | Month, Year and Decade views of the planned budget (one column per month or per year) | S |
| BUD-10 | Move a category between the Fixed, Non-Monthly and Flexible buckets | M |

**Status (web, `feat/budget-flex`):** BUD-1 to BUD-10 are built on the web. The phone app keeps its category budget screen (with a Flexible budget card and flexible categories shown as "flexible" when the household uses Flex); setting up Flex, Settings, the walkthrough and the Year / Decade views are web-only for now. Not built yet: the accumulated balance for Non-monthly categories (rule 3 below: today the person types the monthly set-aside), "Add group" in the walkthrough, and the Flex rollover of a single bucket per category.

**User stories**

- As a busy user, I want one number for flexible spending, so that I don't manage 30 category limits.
- As a detail tracker, I want a limit per category, so that I see exactly where I overspend.
- As a user with annual bills, I want car insurance saved for monthly, so that the renewal month doesn't look like a disaster.
- As a user, I want unspent grocery money to roll into next month, so that a frugal month is rewarded.
- As a new user, I want budgets suggested from my history, so that I start from realistic numbers.

**Business rules**

1. A household chooses Flex or Category budgeting; switching keeps all amounts.
2. Flex: every expense category is tagged Fixed, Flexible or Non-monthly. Fixed and Non-monthly have per-category amounts; Flexible has one shared amount.
3. Non-monthly categories budget a monthly set-aside (annual amount ÷ 12) and track the accumulated balance until the bill hits.
4. A budget amount set for a month stays in effect for later months until changed; changing a past month affects only that month.
5. Rollover is per category: remaining = budget + carried amount − spent; a positive or negative remaining carries into the next month. Turning rollover off resets the carry from that month.
6. Spent = sum of expense transactions and split parts in that category in the month, refunds netting off; transfers, hidden and pending items are excluded.
7. Left to budget = planned income − total budgeted expenses (and goal contributions).
8. Suggestions use the average of the last 3 full months, rounded up to the nearest $5.
9. Months are calendar months in the household's time zone.
10. A household with no setting yet uses the Category budget with "all future months". Each edit can override the default: "all future months" writes one row that stays in effect until changed; "this month only" writes that row plus a row for the next month that restores the amount in effect before (unless the next month already has its own row).
11. In Flex, planned expenses = Fixed + Non-monthly category amounts + the one flexible number; the flexible number covers every Flexible category, so those have no amount of their own. Left to budget = planned income − planned expenses (green when positive; negative reads "Over-allocated"). The flexible number can roll over like a category.
12. Default buckets come from the category name (rent, mortgage, loans, insurance, phone, internet and similar are Fixed; travel, gifts, donations, taxes, medical, maintenance and similar are Non-monthly; the rest Flexible); the person can move any expense category.
13. **Recalculate default budgets** (after a confirmation) replaces every amount from the current month on with each category's average of the last 3 full months, rounded to the nearest $5, and the flexible number with the average of all flexible categories; earlier months and rollover settings are kept. **Clear all budget values** (after a confirmation) deletes every planned amount in every month; settings and buckets are kept. Both use only data the person can see (transfers out, split parts under their category, other members' private accounts left out).
14. The Year view shows 12 monthly columns, the Decade view ten yearly columns from the selected year (a year adds up the planned amount in effect for each of its months, so a year where budgets started part-way is lower); both show planned amounts only, for Income and Expenses with totals, from one request.
15. The walkthrough saves nothing until its last step ("View my budget"); leaving earlier asks for confirmation if anything changed.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-BUD-1 | Groceries budget $600 with rollover, $550 spent in March | April starts | April shows $650 available ($600 + $50) |
| AC-BUD-2 | Dining budget $300, $340 spent | The user opens the budget | Dining shows $40 over in the warning colour and the total remaining drops by $40 |
| AC-BUD-3 | Flex budget, Flexible bucket $1,500 | $200 is spent across 5 flexible categories | The Flexible bucket shows $1,300 left; no per-category limit is shown |
| AC-BUD-4 | Car insurance $1,200/year marked Non-monthly | 6 months pass with no charge | The category shows $600 set aside |
| AC-BUD-5 | A $90 refund in Clothing | The month's budget recalculates | Clothing spent falls by $90 |
| AC-BUD-6 | Dining budget $300 since January; default is "all future months" | The user edits October to $400 choosing "This month only" | October shows $400; November shows $300 again |
| AC-BUD-7 | Flex budget: Rent $1,500 (Fixed), Insurance $120 (Fixed), Travel $100 (Non-monthly), flexible number $800, income $4,000 | The user opens the month | Planned expenses $2,520 and Left to budget $1,480 in green |
| AC-BUD-8 | Spending in the last 3 full months averaged $302 in Groceries | The user confirms Recalculate default budgets | Groceries is planned at $300 from this month on; earlier months are unchanged |
| AC-BUD-9 | A Paycheck planned at $4,000 from 1 October 2026 | The user opens the Decade view | 2026 shows $12,000, 2027 to 2035 show $48,000; the name column stays in place while the years scroll |
| AC-BUD-10 | The user leaves the walkthrough after changing an amount | They press Exit | The app asks to confirm and nothing is saved until they finish |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Transaction re-dated into a closed month | That month's spent and every later rollover recalculate |
| Category deleted mid-month | Its budget and spending move to the replacement category |
| Overspent category with rollover off | Overspend counts in this month's total only; next month starts at the budget |
| Split transaction across a budgeted and an unbudgeted category | Each part counts in its own category; unbudgeted parts appear under "Other spending" |
| Income arrives in two currencies | Planned income and actuals convert to display currency (ACC-9) |

### 4.6 Cash flow

| ID | Requirement | Priority |
| --- | --- | --- |
| CF-1 | Income vs expenses and savings rate by month, quarter, year | M |
| CF-2 | Breakdown by category, group or merchant; Sankey view of where income goes | S |

**User stories**

- As a user, I want to see whether I earned more than I spent each month, so that I know if I'm saving.
- As a user, I want to see where my paycheck goes, so that I can spot the biggest leaks.
- As a couple, we want our savings rate over the year, so that we can track a shared target.

**Business rules**

1. Income = sum of income-kind transactions; expenses = sum of expense-kind transactions and split parts (refunds net off); transfers and hidden items are excluded.
2. Net cash flow = income − expenses; savings rate = net cash flow ÷ income, shown only when income > 0.
3. Periods: month, quarter, year, or custom range; the current period is labelled "to date".
4. The flow view (Sankey) shows income sources on the left, category groups in the middle, categories on the right, plus "Saved" when net is positive.
5. Every chart has a table view with the same numbers.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-CF-1 | March income $8,000 and expenses $6,000 | The user opens Cash flow for March | It shows net $2,000 and savings rate 25% |
| AC-CF-2 | A $1,000 transfer from checking to savings | Cash flow is computed | Neither income nor expenses change |
| AC-CF-3 | Year view | The user taps a month | The breakdown filters to that month |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Month with zero income | Savings rate shows "—", not infinity or a negative percentage |
| Net negative month | Sankey shows a "From savings" source on the left balancing the overspend |
| Reimbursement from an employer | User can categorise it to the original expense category so it nets out instead of counting as income |

### 4.7 Recurring bills and subscriptions

| ID | Requirement | Priority |
| --- | --- | --- |
| REC-1 | Detect recurring charges and income (frequency, expected amount, next date) | M |
| REC-2 | Upcoming bills list and calendar; paid vs due status this month | M |
| REC-3 | Confirm, edit or dismiss a detected recurring item; add one manually | M |
| REC-4 | Credit-card and loan statement balances and due dates where the aggregator provides them | S |
| REC-5 | Alert on price increases and new subscriptions | S |

**User stories**

- As a user, I want all my subscriptions found for me, so that I can cancel the ones I forgot.
- As a user, I want a calendar of bills due this month, so that I keep enough in checking.
- As a user, I want to know when Netflix raises its price, so that I can decide whether to keep it.
- As a user, I want my credit card's statement balance and due date, so that I never pay late.

**Business rules**

1. Detection: 3 or more transactions from the same merchant at a regular interval (weekly, every 2 weeks, twice a month, monthly, quarterly, yearly) with amounts within 10% of each other.
2. Detected items are "suggested" until the user confirms or dismisses them; dismissed merchants are not suggested again.
3. Expected next date = last date + interval; expected amount = the latest amount (or average, for variable bills such as utilities).
4. A bill is "paid" when a matching transaction (same merchant, within ±5 days and ±20% of the expected amount) posts; otherwise "due" and then "overdue" 3 days after its date.
5. A price change is a new amount differing by more than $1 and 5% from the previous amount for a confirmed item.
6. Recurring income (paychecks) is tracked the same way and feeds forecasting.
7. Statement balance and due date come from the aggregator's liability data when available; otherwise the user can enter the due day.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-REC-1 | Spotify charges of $11.99 on the 3rd of 4 consecutive months | Detection runs | Spotify is suggested as monthly, $11.99, next on the 3rd |
| AC-REC-2 | A confirmed $15.49 Netflix bill | A $17.99 Netflix charge posts | The item updates to $17.99 and a price-increase alert is sent |
| AC-REC-3 | Rent due on the 1st | No matching transaction by the 4th | It shows as overdue on the calendar and dashboard |
| AC-REC-4 | A user adds a yearly bill manually | Its date arrives | It appears on the calendar for that month and in the upcoming list 14 days ahead |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Bill date falls on a weekend or holiday | Match within the ±5-day window, not only on the exact date |
| Free trial converts to paid | First paid charge after $0 charges counts as a new subscription alert |
| Subscription billed through Apple or Google | Shows as "Apple" by default; user can rename the merchant to the real service |
| Cancelled subscription | No charge for 2 intervals → mark "possibly cancelled" and ask the user |
| Variable bill (electricity) | Expected amount = average of last 3; no price-change alerts |

### 4.8 Goals and planning

| ID | Requirement | Priority |
| --- | --- | --- |
| GOL-1 | Savings goals (e.g. emergency fund, house, vacation) with target amount and date | M |
| GOL-2 | Link one or more accounts or a share of an account balance to a goal | S |
| GOL-3 | Monthly contribution needed and projected completion date | M |
| GOL-4 | Debt payoff goals with avalanche or snowball strategy | S |
| GOL-5 | Goal contributions appear in the budget and cash flow | S |
| GOL-6 | Forecasting: project balances and net worth from income, budget and goals | C |
| GOL-7 | Advice checklists: guided steps for common plans (emergency fund, pay off credit cards, save for retirement) with progress | C |

**User stories**

- As a couple, we want a "House down payment: $60,000 by June 2028" goal, so that we save toward it together.
- As a user, I want to know how much to save each month to hit my date, so that the goal is concrete.
- As a user with three credit cards, I want a payoff plan with a debt-free date, so that I stay motivated.
- As a user, I want goal contributions to show in my budget, so that I don't spend money I meant to save.

**Business rules**

1. Savings goal: name, target amount, optional target date, linked accounts (or a fixed amount or percentage of one account's balance).
2. Progress = sum of the linked balances (or allocated amounts) toward the goal; one account's balance cannot be allocated more than 100% across goals.
3. Monthly contribution needed = (target − progress) ÷ months left; projected date = from the average contribution of the last 3 months.
4. Status: on track when the projected date ≤ target date; behind otherwise; complete at 100%.
5. Debt payoff goal: chosen liability accounts, extra monthly payment, strategy avalanche (highest rate first) or snowball (smallest balance first); interest rates come from the aggregator or user input.
6. A goal's planned monthly contribution appears as a budget line and reduces "left to budget".
7. Archived and completed goals stay in history with their completion date.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-GOL-1 | Goal $12,000 in 12 months, $3,000 saved | The goal is shown | Needed per month = $750 |
| AC-GOL-2 | A savings account with $10,000 | The user allocates 60% to goal A and tries 50% to goal B | Saving B is blocked: only 40% is free |
| AC-GOL-3 | Cards at 24% ($2,000) and 18% ($5,000), avalanche, $500/month | The plan is computed | The 24% card is paid first and a debt-free month and total interest are shown |
| AC-GOL-4 | Goal contribution $750/month | The user opens the budget | A $750 goal line appears and left-to-budget falls by $750 |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Linked account balance falls (market drop) | Progress falls; status may flip to behind; no alert spam (one per week max) |
| Target date in the past and not reached | Status "overdue"; offer to move the date |
| Linked account disconnected or deleted | Goal keeps last known progress and asks the user to relink |
| Missing interest rate on a debt | Ask the user; until entered, exclude that debt from the projected date |

### 4.9 Investments

| ID | Requirement | Priority |
| --- | --- | --- |
| INV-1 | Holdings across accounts: symbol, quantity, cost basis, value, gain/loss | M |
| INV-2 | Manual holdings with daily price updates | S |
| INV-3 | Allocation by asset class, account and holding; performance vs benchmark (e.g. S&P 500) | S |
| INV-4 | Equity compensation: options, RSUs, RSAs, private-company equity, vesting schedules | C |

**User stories**

- As an investor, I want all holdings across brokerages in one list, so that I see my real exposure.
- As an investor, I want my allocation by asset class, so that I know when to rebalance.
- As an investor, I want my performance against the S&P 500, so that I know whether my picks pay off.
- As an employee with RSUs, I want my vesting schedule tracked, so that I know what's mine and when.

**Business rules**

1. Holdings sync from the aggregator: security, quantity, price, value, cost basis (when provided).
2. Manual holdings take a symbol and quantity; price updates daily from the market data provider.
3. Unrealised gain = value − cost basis; shown only when cost basis is known.
4. Asset classes: US stocks, international stocks, bonds, cash, real estate, crypto, other; funds are classified by their primary class.
5. Performance = time-weighted return over the period, so deposits and withdrawals don't look like gains; benchmark uses the same period.
6. Equity compensation: grant type, shares, strike price (options), vesting schedule; only vested value counts in net worth, unvested shows separately.
7. Prices are end-of-day; the screen shows the price date.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-INV-1 | VTI held in two brokerages (10 + 5 shares) | The user opens Holdings | VTI shows 15 shares with combined value, expandable by account |
| AC-INV-2 | A $10,000 deposit into a brokerage | Performance is computed for the month | The deposit is not counted as return |
| AC-INV-3 | RSU grant of 400 shares vesting 25% yearly | One year passes | 100 shares count in net worth; 300 show as unvested |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Provider sends no cost basis | Show value only; let the user enter cost basis |
| Delisted or unknown symbol | Keep last price, mark stale, allow manual price |
| Stock split | Quantity and cost basis per share adjust; total cost unchanged |
| Crypto in a self-custody wallet | Manual holding with daily price; wallet address optional |

### 4.10 Net worth

| ID | Requirement | Priority |
| --- | --- | --- |
| NW-1 | Net worth = assets − liabilities, with history from the earliest synced data | M |
| NW-2 | Breakdown by account type and change over a period | M |

**User stories**

- As a user, I want one net worth number, so that I know if I'm better off than last year.
- As a user, I want to see what moved it this month, so that I know whether it was saving or markets.

**Business rules**

1. Net worth = sum of included asset balances − sum of included liability balances, on a given day.
2. A daily snapshot is stored per account; history before the first sync comes from imported balance history where available, else starts at the first sync.
3. Change over a period is broken down by account type (cash, investments, property, vehicles, credit cards, loans).
4. Accounts excluded from net worth (ACC-7) are left out of both totals and history.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-NW-1 | Assets $500,000 and liabilities $320,000 | The user opens Net worth | It shows $180,000 and a chart since the first snapshot |
| AC-NW-2 | Net worth up $4,000 this month | The user opens the breakdown | It shows each account type's change, summing to $4,000 |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| An account is added with years of history | Back-fill its snapshots; the chart jumps are marked "account added" |
| A connection is stale for a week | Use the last known balance and show a stale marker on the chart |

### 4.11 Dashboard and reports

| ID | Requirement | Priority |
| --- | --- | --- |
| DSH-1 | Customisable dashboard widgets: net worth, budget, spending, recurring, goals, investments, recent transactions, review queue | M |
| RPT-1 | Reports on spending, income and net worth over time; group by category, merchant, tag, account | M |
| RPT-2 | Custom date ranges, filters, saved reports and chart/table toggle | S |
| RPT-3 | Export a report to CSV | S |
| RPT-4 | Weekly and monthly recap (in-app and email) | S |
| DSH-2 | Phone home-screen widgets (iOS and Android): budget left, net worth, upcoming bills | C |

**User stories**

- As a user, I want my dashboard to show only what I care about, so that one glance tells me where I stand.
- As a user, I want to see spending by category over 12 months, so that I can spot trends.
- As a user, I want to save "Vacation spending by tag" as a report, so that I can reopen it later.
- As a user, I want a weekly email recap, so that I stay on top without opening the app.

**Business rules**

1. The dashboard is a set of widgets the user can add, remove and reorder; layout is per user, not per household.
2. Default widgets for new users: review queue, budget, net worth, upcoming bills, recent transactions.
3. Reports group by category, group, merchant, tag or account, over any date range, with chart or table view.
4. Report totals use the same rules as budgets and cash flow (transfers and hidden excluded; split parts counted per category).
5. Saved reports store filters and grouping, not results, so they always show current data.
6. Weekly recap goes out Monday morning in the user's time zone: last week's spending vs average, top categories, bills due, items to review. Users can turn it off.
7. Phone widgets show cached data no older than 6 hours and open the matching screen when tapped; balances are hidden on the lock screen.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-RPT-1 | A user removes the net worth widget | They sign in on another device | The dashboard is the same, without net worth |
| AC-RPT-2 | A report "Dining by merchant, last 6 months" | The user saves it and reopens it next month | It shows the most recent 6 months |
| AC-RPT-3 | A report total for Groceries in March | The user compares it with the March budget | Both show the same spent amount |
| AC-RPT-4 | Any chart | The user switches to table view | The same numbers show in rows, exportable to CSV |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Date range with no data | Empty state with a hint, not a blank chart |
| Report grouped by tag where a transaction has 2 tags | It counts under each tag; the total row notes overlap |
| Very long range (10 years, 100k rows) | Aggregate on the server; first render under 2 s |
| Partner's private account (COL-6) | Excluded from the other partner's widgets and reports |

### 4.12 Collaboration and households

| ID | Requirement | Priority |
| --- | --- | --- |
| COL-1 | Invite a partner to the household; each has own login | M |
| COL-2 | Shared view of all accounts, budgets, goals and transactions | M |
| COL-3 | Show who owns an account and who reviewed or edited a transaction | S |
| COL-4 | Invite a financial professional with scoped access; revoke anytime | S |
| COL-5 | Professional directory to find an advisor | C |
| COL-6 | Shared vs private: each member can mark own accounts private (hidden from others) and filter views to "mine", "partner's" or "household" | S |

**User stories**

- As a partner, I want to invite my spouse with their own login, so that we never share a password.
- As a couple, we want one shared budget and goals, so that we plan together.
- As a partner, I want to keep one account private, so that I can buy a gift without spoiling it.
- As a user, I want my advisor to see my finances read-only, so that they can help without changing anything.
- As a user, I want to see who categorised a transaction, so that we can sort out disagreements.

**Business rules**

1. A household has one owner and up to 4 more members. Roles: owner (members), member (full data access), advisor (scoped, read-only by default).
2. Invites are by email, expire after 7 days, and can be revoked before acceptance.
3. Members see all household accounts except ones marked private by their owner; private accounts are excluded from the other members' budgets, reports and net worth, and the household view says "1 private account hidden".
4. Budgets, goals, rules and categories are household-wide; dashboard layout and notification settings are per user.
5. Every edit records who and when; the transaction detail shows the last editor and reviewer.
6. Advisor access grants a chosen scope (all, or selected accounts) and an expiry date; the owner can revoke it at any time, effective immediately.
7. A member who leaves keeps nothing by default; the owner can transfer the member's connected accounts to the member's own new household (connections must be re-authorised).
8. Only the owner can delete the household.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-COL-1 | An owner invites partner@email | The partner accepts and signs up | The partner sees all non-private accounts, budgets and goals |
| AC-COL-2 | Partner B marks a card private | Partner A opens Transactions and Budget | None of that card's data appears; a "1 private account hidden" note shows |
| AC-COL-3 | An advisor with read-only access | They try to edit a category | The control is disabled and the API rejects the change |
| AC-COL-4 | The owner revokes the advisor | The advisor reloads | Access is denied immediately |
| AC-COL-5 | Partner A re-categorises a transaction | Partner B opens it | It shows "Edited by A" with the time |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Both partners edit the same transaction at once | Last write wins, the earlier editor sees a refresh notice; no silent loss of splits |
| Owner wants to leave | Must transfer ownership first, or delete the household |
| Couple separates | Each member can export data; the owner removes the member; accounts can move as in rule 7 |
| Invited email already has its own household | Ask to leave it or merge accounts into the new household |
| Private account involved in a transfer to a shared account | The shared leg shows as "Transfer from private account" with no further detail |

### 4.13 AI assistant

| ID | Requirement | Priority |
| --- | --- | --- |
| AI-1 | Chat assistant that answers questions about the user's transactions, categories, budgets and trends | S |
| AI-2 | Proactive insights: unusual spending, patterns, upcoming cash shortfalls | S |
| AI-3 | Strategy guidance (e.g. debt payoff order) framed as education, not regulated advice | C |
| AI-4 | Send minimum data per request; no retention or training by model providers | M |

**User stories**

- As a user, I want to ask "How much did we spend on restaurants this year vs last?", so that I get an answer without building a report.
- As a user, I want to be told when something looks unusual, so that I catch fraud or overspending early.
- As a user with debt, I want to ask which card to pay first, so that I understand my options.

**Business rules**

1. The assistant answers only from the household's own data plus general financial education; it never invents numbers. Each figure links to the transactions or report it came from.
2. Answers are computed by the app's own queries (tools); the language model writes the explanation, not the arithmetic.
3. Each request sends the minimum data needed; providers are contracted for zero retention and no training; no account numbers or credentials are ever sent.
4. The assistant is read-only: it can suggest a rule, budget or goal, and the user confirms before anything changes.
5. Strategy answers carry a short note that they are educational, not personalised investment advice; no buy or sell recommendations on securities.
6. Proactive insights: a charge 3× above the merchant's average, a category trending 25% above its 3-month average, a projected low balance before the next paycheck. At most 3 insights a week.
7. Members only see answers built from data they can access (private accounts excluded).
8. Conversations are stored for the user to reopen and can be deleted.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-AI-1 | Restaurants spending $3,200 this year, $2,700 last year to date | The user asks the comparison question | The answer gives both figures, the $500 change and a link to the report |
| AC-AI-2 | The user asks "Should I buy Tesla stock?" | The assistant replies | It declines the recommendation and offers educational context only |
| AC-AI-3 | The assistant proposes a rule | The user does nothing | No rule is created |
| AC-AI-4 | Partner B has a private account | Partner A asks about total spending | The answer excludes B's private account |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Question about data not synced yet | Say which accounts are stale and answer with a caveat |
| Ambiguous question ("how am I doing?") | Give a short summary (cash flow, budget, net worth change) and offer follow-ups |
| LLM provider outage | Show that the assistant is unavailable; the rest of the app works |
| Prompt injection inside a merchant name or note | Treated as data; the assistant never follows instructions found in transactions |

### 4.14 Notifications

| ID | Requirement | Priority |
| --- | --- | --- |
| NOT-1 | Push and email: large transactions, low balance, budget exceeded, bill due, connection error | M |
| NOT-2 | Per-user notification preferences and thresholds | M |

**User stories**

- As a user, I want an alert for any charge over $500, so that I catch fraud fast.
- As a user, I want a heads-up two days before a bill, so that my checking account has enough.
- As a user, I want to choose push, email or neither per alert, so that I'm not spammed.

**Business rules**

1. Alert types and defaults: large transaction (on, $500), low balance (off), budget exceeded (on, at 100%; optional at 80%), bill due (on, 2 days before), connection error (on), price increase (on), goal milestone (on, at 25/50/75/100%).
2. Each alert has push and email toggles per user; thresholds are per user and per account where relevant.
3. Notifications never include full account numbers; push text omits amounts when the phone's "hide sensitive content" setting is on.
4. The same event triggers at most one notification per channel; alerts are batched if more than 5 fire within 10 minutes.
5. Quiet hours (default 10 pm–7 am local) delay push, not email.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-NOT-1 | Large-transaction threshold $500 | A $612 charge syncs at 3 pm | A push arrives within 5 minutes of sync with merchant and amount |
| AC-NOT-2 | Dining budget $300, alert at 100% | Spending reaches $300 | One alert is sent; no repeat for the rest of the month |
| AC-NOT-3 | The user turns off email for bills | A bill comes due | Only the push is sent |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Initial sync imports 2 years of history | No alerts for historical transactions |
| Transaction re-synced with a new id | No duplicate alert |
| Both partners subscribed to the same alert | Each gets it, per their own settings |

### 4.15 Settings, data and support

| ID | Requirement | Priority |
| --- | --- | --- |
| SET-1 | Profile, password, 2FA, active sessions, linked devices | M |
| SET-2 | Export all data; delete account and all data permanently | M |
| SET-3 | Help center, in-app support chat, "What's new" changelog | S |
| SET-4 | Calculators: financial health, debt payoff, mortgage | C |

**User stories**

- As a user, I want 2FA, so that a stolen password isn't enough to see my finances.
- As a user, I want to export everything, so that I'm never locked in.
- As a user, I want to delete my account and data, so that nothing stays behind when I leave.
- As a user, I want help inside the app when a bank won't connect, so that I don't give up.

**Business rules**

1. 2FA via authenticator app with 10 one-time recovery codes; SMS is not offered. Owners can require 2FA for all household members.
2. Sessions list device, location (city) and last active; the user can sign out any or all.
3. Changing email or password, disabling 2FA and exporting data require re-entering the password (and 2FA code).
4. Full export: a ZIP of CSVs (accounts, balances history, transactions, splits, categories, rules, budgets, goals) emailed as a link valid 24 hours.
5. Account deletion: confirmation by typing the household name; data is removed within 30 days, including backups as they age out; aggregator connections are revoked immediately.
6. The changelog ("What's new") lists releases newest first; support chat is available in-app with an option to share diagnostic info (no transaction data) with consent.
7. Calculators (financial health, debt payoff, mortgage) work without connected data and can prefill from the user's accounts.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-SET-1 | 2FA enabled | The user signs in on a new device | They are asked for the 6-digit code, then a one-time email passcode for an unrecognised device |
| AC-SET-2 | A user requests export | The job completes | An email arrives with a link; the ZIP contains every listed CSV |
| AC-SET-3 | A user deletes their account | They try to sign in next day | Sign-in fails and the aggregator shows the connection revoked |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| User loses their 2FA device and recovery codes | Identity check by support; 2FA reset after a 48-hour wait with email notices |
| Owner deletes a household with a partner | Partner is warned 7 days ahead by email and can export first |
| Export of a very large household (500k rows) | Background job; email when ready; no timeout |

## 5. Non-functional requirements

Security is the gating requirement: the product holds a complete picture of a household's money, so it ships with the controls below.

| ID | Area | Requirement |
| --- | --- | --- |
| NFR-1 | Encryption | All data encrypted in transit (TLS 1.2+) and at rest; aggregator tokens encrypted with separately managed keys |
| NFR-2 | Access | Read-only aggregation; no money movement; no bank credentials stored |
| NFR-3 | Authentication | 2FA (authenticator app), one-time passcode on unrecognised devices, breached-password check |
| NFR-4 | Compliance | SOC 2 Type 2 audit; CCPA and GDPR rights (access, export, deletion, "do not share") |
| NFR-5 | Privacy | No sale of personal data; AI providers under no-retention, no-training agreements |
| NFR-6 | Isolation | Every query scoped to the user's household; tested for cross-tenant leaks |
| NFR-7 | Availability | 99.9% monthly uptime for the app and API; aggregator outages shown, not hidden |
| NFR-8 | Performance | Pages and screens interactive in < 2 s at p95; transaction search < 500 ms at p95 for 100k rows |
| NFR-9 | Sync | Balances and transactions refreshed at least daily, plus on demand |
| NFR-10 | Accuracy | Money stored as integer cents; balances reconcile to the institution |
| NFR-11 | Platforms | Responsive web, iOS and Android with real-time sync across devices |
| NFR-12 | Accessibility | WCAG 2.1 AA; every chart has a table equivalent |
| NFR-13 | Observability | No transaction data, account numbers or tokens in logs |
| NFR-14 | Backup | Point-in-time recovery; RPO ≤ 15 min, RTO ≤ 4 h |

## 6. Integrations and data model

**External integrations**

| Integration | Purpose |
| --- | --- |
| Bank data aggregators (e.g. Plaid, MX, Finicity) | Accounts, balances, transactions, holdings |
| Crypto exchanges and wallets | Crypto balances |
| Property and vehicle valuation services | Automatic asset values |
| Market data provider | Security prices and benchmarks |
| LLM provider (enterprise, no retention) | AI assistant and categorisation |
| Email and push providers | Notifications and recaps |

Aggregator names are examples; providers are chosen during vendor selection.

**Core data entities**

| Entity | Key fields |
| --- | --- |
| Household | members |
| User | email, role (owner, partner, advisor), 2FA |
| Connection | provider, institution, status, last sync, encrypted token |
| Account | type, owner, balance, opening balance, hidden, include in net worth |
| Transaction | date, amount (cents, signed), merchant, category, tags, notes, review status, transfer link, splits |
| Category / group | name, kind (income, expense, transfer), icon |
| Rule | conditions, actions, order |
| Budget | category, month, amount, rollover |
| Recurring item | merchant, frequency, expected amount, next date |
| Goal | type (save, payoff), target, date, linked accounts |
| Holding / security | symbol, quantity, cost basis, price |

## 7. Assumptions, risks, phasing and open questions

The biggest risk is connection reliability, not features: users judge the product by whether their bank syncs.

**Assumptions**

- US market first (USD, US institutions); other currencies later
- At least two aggregators can be contracted to reach 13,000+ institutions
- The AI assistant gives education, not regulated investment advice

**Risks**

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Aggregator outages or broken institution connections | High: missing data, churn | Multiple providers with fallback; status page; easy reconnect |
| Data breach | Critical: trust and legal exposure | Encryption, SOC 2, least-privilege access, bug bounty, pen tests |
| Miscategorisation erodes trust | Medium | Rules, AI categorisation, review workflow |
| AI answers read as financial advice | Medium: regulatory | Disclaimers, education framing, guardrails |

**Release phasing**

![release roadmap · 3 phases, 2 gates](brd-images/release-roadmap.png)

Each phase starts only when the gate before it is met; phases are ordered, not dated.

**Open questions**

- [ ] Which aggregators to contract first?
- [ ] Launch markets beyond the US (Canada?) and currency support?
- [ ] Advisor access: read-only or edit?

## 8. UX design: principles, references and structure

The design goal is that a user finds out where they stand in one glance, then fixes what needs attention in under two minutes a week. The screens below are wireframe-level mockups with sample data, drawn to agree on layout and flow, not final visual design.

**Design principles**

| Principle | What it means on screen |
| --- | --- |
| One glance, then detail | Every top-level page opens with a summary number and chart; detail is one tap deeper |
| Needs-attention first | Review queue, overdue bills and broken connections sit at the top of the dashboard |
| Same numbers everywhere | A figure on the dashboard, budget, report and AI answer comes from one calculation and links to its transactions |
| Calm colour | Blue for income, orange for spending, one warning colour for over-budget; no red-green-only signals |
| Mobile and desktop parity | Same features on both; phone is a bottom tab bar, desktop is a left sidebar |
| Edit in place | Category, merchant and notes change inline in the list without opening a new page |

**Design references** (patterns to borrow, from general product knowledge; verify against the live apps before final design)

| Reference | Pattern worth borrowing | Used in |
| --- | --- | --- |
| YNAB | Category-by-category plan with a clear "left to assign" number | Budget |
| Copilot Money | Dense but calm transaction list with inline category pickers and clean merchant logos | Transactions |
| Apple Wallet and banking apps | Large balance at top, grouped list below, lock-screen safe widgets | Phone dashboard |
| Mint (retired) | Familiar "all accounts in one list" and category donut that Mint importers expect | Accounts, Reports |

**Navigation structure**

| Surface | Items |
| --- | --- |
| Desktop sidebar | Dashboard, Transactions, Budget, Cash flow, Recurring, Goals, Investments, Net worth, Reports, Accounts, Settings |
| Phone bottom tabs | Dashboard, Transactions, Budget, Goals, More (the rest) |
| Global | Search, "Add transaction", assistant button, household switcher and profile menu |

### 8.1 Screen map

![screen map · dashboard hub, 5 groups, 20 screens](brd-images/screen-map.png)

New users pass through sign-up and the setup checklist once; after that the dashboard is the hub. On desktop all five groups sit in the sidebar; on phones the first four tabs are Dashboard, Transactions, Budget and Goals, and everything else lives under More.

### 8.2 User flows

**Onboarding and first sync** (requirements ONB-1, ONB-2, ACC-1, ACC-4)

![onboarding flow · 10 steps, 1 decision](brd-images/flow-onboarding.png)

A user with an unsupported bank is never stuck: they add a manual account or import a CSV and rejoin setup at the budget-style step.

**Weekly review** (TXN-3, CAT-3, CAT-4)

![weekly review flow · loop with 1 decision](brd-images/flow-weekly-review.png)

The review is meant to take under two minutes: most items are confirmed in one tap, and the app offers a rule the second time the same merchant is re-categorised.

**Invite a partner** (COL-1, COL-2, COL-6)

![partner invite flow · 1 decision, 1 retry path](brd-images/flow-partner-invite.png)

The partner joins the same household; accounts either member marked private stay hidden from the other.

**Budget setup walkthrough** (BUD-7, BUD-8)

```mermaid
flowchart TD
  A[Budget Settings → Start setup] --> B[Monthly income: confirm or edit]
  B --> C{Two ways to track your money}
  C -- Flex --> D[Fixed expenses with suggestions]
  D --> E[Non-monthly expenses]
  E --> F[One flexible number, suggested from history]
  C -- Category --> G[Every category group with suggestions]
  F --> H[You're all set: income, expenses, left to budget]
  G --> H
  H --> I[View my budget: saves everything in one step]
  B -. Exit with changes .-> X[Confirm leaving, nothing saved]
```

Screenshots: [income](screenshots/budget-walkthrough-income.png), [two ways to track](screenshots/budget-walkthrough-system.png), [fixed expenses](screenshots/budget-walkthrough-fixed.png), [summary](screenshots/budget-walkthrough-summary.png).

### 8.3 Mockups

All mockups use sample data that agrees across screens (March, budget $4,300, net worth $180,240). They show layout and hierarchy only; colours, type and icons come later in visual design.

**Dashboard** (DSH-1, REC-2, BUD-4, NW-1)

![dashboard mockup · desktop, sample data](brd-images/mockup-dashboard.png)

The strip at the top is the one place the app asks for attention: items to review, bills due and broken connections. Widgets below can be reordered or removed.

**Transactions and split** (TXN-1, TXN-3, TXN-4)

![transactions mockup · list, detail and split panel](brd-images/mockup-transactions.png)

Filled dots mark items that need review; the "Needs review" chip filters the list to them. The detail panel edits in place; Save stays disabled and shows the amount left to assign until the split parts add up to the total.

**Budget, Flex style** (BUD-1, BUD-4, BUD-6)

![budget mockup · Flex style, desktop](brd-images/mockup-budget.png)

**As built (web)** (BUD-1, BUD-4, BUD-6 to BUD-10): the Month table with the Flex buckets, Left to budget and the Summary / Income / Expenses panel; Budget Settings; the Year and Decade views (planned amounts, one column per month or year, name column fixed); and the 375px layout (summary above the table, table scrolls inside its card).

![budget page · Flex, month, desktop](screenshots/budget-month.png)
![budget page · month, 375px](screenshots/budget-month-mobile.png)
![Budget Settings](screenshots/budget-settings.png)
![budget page · Year view](screenshots/budget-year.png)
![budget page · Decade view](screenshots/budget-decade.png)
![budget page · Decade view, 375px](screenshots/budget-decade-mobile.png)

The three summary numbers always add up (planned − spent = left). Only the Flexible bucket expands into categories; Fixed and Non-monthly stay one line each. A Category toggle switches to a limit per category.

**Goals and recurring bills** (GOL-1 to GOL-4, REC-1 to REC-5)

![goals and recurring mockup · two screens, desktop](brd-images/mockup-goals-recurring.png)

Each goal states its status and the monthly amount needed. The recurring list shows paid, due and price-increase states; the Calendar toggle shows the same items by date.

**Phone** (NFR-11, TXN-3, DSH-1, BUD-4)

![phone mockups · dashboard, review queue, budget](brd-images/mockup-phone.png)

One card per decision on the review screen: "Looks right" confirms in one tap, "Change" opens the category picker, and the suggested category and split are chips under the amount. Screens use the same numbers as desktop.

### 8.4 States every screen must handle

| State | Behaviour |
| --- | --- |
| Loading | Skeleton rows and cards; no spinner over the whole page |
| Empty | A one-line explanation and one action, for example "No transactions yet. Connect an account" |
| Stale data | "Last updated \<date>" label with a Reconnect button when a connection is in error (ACC-6) |
| Error | Inline message beside the failed item, with Retry; never a blank page |
| Over budget | Warning colour and the overspent amount as text, not colour alone |
| Offline (phone) | Last synced numbers stay readable; edits queue and sync when back online |
| Private account | "1 private account hidden" note wherever totals could look short (COL-6) |

Note: some features (Sankey cash flow, retailer order sync, vehicle values) come from general product knowledge and should be validated before build.
