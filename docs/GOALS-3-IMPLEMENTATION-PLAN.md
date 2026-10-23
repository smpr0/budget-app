# Goals upgrade: implementation plan

Prepared October 23, 2026. Planning only; this document does not change shipped behavior.

Implementation status: dollar assignment/return history, availability/shortfall UI, savings progress, account-backed debt settings and payoff scenarios are implemented in the current branch. Existing percentage behavior is preserved; dollar and percentage tracking cannot share an account. This is an increment, not full parity. Full transaction attribution, reconciliation, growth forecasts, month-effective plans, Save to Budget, account-mode management and native writes remain outstanding. See BRD 4.8 for delivered scope and screenshots.

## Outcome and reference

Build a friendly goal planner covering savings buckets and debt payoff, using Monarch Goals 3.0 as a behavior reference rather than copying its screens. Keep shared calculations in core and all data access in tRPC so native mobile can reuse the implementation.

References reviewed in the browser:

- [Goals in Monarch](https://help.monarch.com/hc/en-us/articles/44373110771860-Goals-in-Monarch), updated October 20, 2026.
- [Using Save Up Goals](https://help.monarch.com/hc/en-us/articles/44373182867476-Using-Save-Up-Goals), updated October 19, 2026.
- [Using Pay Down Goals](https://help.monarch.com/hc/en-us/articles/44373293932052-Using-Pay-Down-Goals), updated October 19, 2026.
- [Moving Funds In and Out of Goals](https://help.monarch.com/hc/en-us/articles/46420712538260-Moving-Funds-In-and-Out-of-Goals), updated October 8, 2026.

The eight supplied screenshots illustrate the savings overview, allocation dialog, template selection, targets, existing savings, monthly plan, and confirmation. Use these as feature references. Do not import their account names, balances, photographs, or other personal details into fixtures or documentation screenshots.

## What exists and what is missing

This assessment is from source inspection, including the schema, validators, API, existing tests, web form/cards, native screen, and budget integration. Existing tests were inspected, not executed for this planning task.

| Capability | Current implementation | Required change |
| --- | --- | --- |
| Savings goal CRUD and lifecycle | Create/edit/complete/archive/reopen/delete | Preserve; define financial treatment of lifecycle events |
| Target/date | Positive target required; date optional | Optional target, date dependent on target; sensible targetless display |
| Current progress | Manual saved amount + percentage of live asset balances | Add fixed dollar buckets and full-account mode; preserve legacy percentage behavior during migration |
| Multiple accounts/goals | Shares across active goals capped at 100% | Dollar availability, reservations, over-allocation repair, global goal-enabled accounts |
| Monthly plan | One planned amount or calculated need | Effective-month entries; this month vs future; per-account and general contributions |
| Projection/status | Last three full months of account balance changes | Planned-contribution projection, optional expected growth, ahead/on-track/at-risk; label observed pace separately |
| Budget | Goal plan lowers Left; no goal contribution actuals | Contributions planned/actual/remaining; savings-funded expense treatment; debt planning |
| Allocations/activity/timeline | No event ledger or dedicated detail screen | Dated contributions, withdrawals, reallocations, adjustments, audit/history and chart/table |
| Transaction linking | No transaction-to-goal relationship | Income/transfer linking, expense spending, splits, bulk actions and rules |
| Credit card spending | No goal funding reservations/reconciliation | Reserve funds and match later settlement without double counting |
| Debt payoff | Not built; goal type is only `savings` | Automatic visible liability list, APR/payments, scenarios and Save to Budget |
| Presentation | Card grid and one long form | Savings/debt views, guided setup, detail/activity, clear account breakdown |
| Native mobile | Read-only goals screen | Compatible API first, native read parity, then writes as a separate milestone |

Evidence: `packages/core/src/goals.ts`, `packages/db/src/schema/planning.ts`, `packages/validators/src/index.ts`, `packages/api/src/goals.ts`, `packages/api/src/routers/goal.ts`, `packages/api/src/routers/budget.ts`, `packages/api/src/goal.test.ts`, `apps/web/src/components/goals/`, `apps/mobile/src/app/(app)/goals.tsx`. BRD 4.8 already identifies debt payoff as not built and budget integration as partial.

## Product and UX decisions

1. **Savings and Debt payoff tabs.** Savings is the default. Show Saved, Available to assign, and Needs attention with explanatory account breakdowns. On 375px screens stack summaries and put account management in a sheet; avoid a permanent sidebar.
2. **One primary action per context.** Add goal on an empty page; Add money on a goal; Assign money on the overview. Explain that assigning funds earmarks money in the app and does not initiate a bank transfer.
3. **Short, skippable setup.** Choose a template or custom name → target and optional date → existing savings/account mode → monthly plan and review. Templates: emergency, home/down payment, car, vacation, wedding, education, retirement, custom. Single-goal setup is the default; batch creation can follow after the basic flow is stable.
4. **Explicit account choices.** “Assign a dollar amount” for shared savings buckets; “Use the whole account” for a dedicated account. Show dollars available beside each account. Retain percentage mode for existing goals initially, marked clearly; do not silently turn a moving percentage into a fixed allocation.
5. **Goal details explain the total.** Show money available to spend, progress toward target, total spent, monthly planned/actual, projection, funding accounts, and activity. A vacation can preserve earned progress after spending; an emergency fund can reduce progress as it is used. Neither mode may allow spent money to be assigned again.
6. **Friendly attention states.** “Assign $200 less” or “$300 waiting to settle” with a direct repair action. A targetless goal shows its saved balance without a misleading 0% or completed state. A missing APR shows “Add details for a payoff estimate.”
7. **Accessible interactions.** Keyboard support, labeled fields/errors, status words alongside color, reorder buttons as an alternative to dragging, reduced motion, chart tables, and no horizontal page scrolling.
8. **Avoid unnecessary ceremony.** Use icons/colors initially; curated images and custom photo upload are later polish, with storage/privacy requirements scoped separately. The confirmation can be a short success state with View goal.

## Financial behavior contract

Write these rules and examples before implementing schema or UI.

- Separate **real account balances**, **funds earmarked to a goal**, **progress**, **spending**, **monthly planned contributions**, and **budget actuals**. A percentage of live balances is not a contribution history.
- An allocation is bookkeeping only. It must not create finance transactions or alter net worth. Each movement has balanced source/destination entries, a calendar date, actor, budget treatment, and source identity.
- For bucket accounts, derive raw availability from current balance less earmarked balances and outstanding funding reservations. Negative availability is an explicit shortfall, not silently clamped away. Recompute after account edits, bank sync, refunds, and transaction changes.
- A whole-account assignment is exclusive and incompatible with bucket/percentage claims on that account. Its balance changes affect the assigned goal automatically. Intentional linked contributions replace the corresponding adjustment amount rather than adding a second increase. Aggregate unexplained adjustment activity per account/day; exclude it from budget actuals.
- Legacy percentage claims continue reserving their share of the live balance. Mixed legacy/bucket operation must deduct those claims when validating available dollars; block assignment-mode changes until existing claims are resolved.
- Preserve two savings measures: spendable earmarked funds and progress credited toward the target. Spending always consumes earmarked funds; the per-goal setting decides whether it also reduces credited progress. Withdrawals/reallocations are distinct from purchases.
- Receiving-side positive income/transfer links are contributions; negative links are withdrawals. Pair transfers by `transfer_id`; prevent the same movement from contributing twice. Preserve existing protections that generic transaction updates cannot edit/delete transfer legs; goal-linking is a separate scoped operation.
- Whole-account balance growth does not itself count as a budget contribution. A $1,000 linked deposit plus $150 valuation change is $1,150 goal growth, $1,000 contribution actuals, and $150 adjustment.
- Spending funded by prior goal savings is removed from ordinary monthly expense actuals for the funded portion. Keep it visible in cash-flow/report spending with a goal-funded label; do not rewrite real category assignments or hide it from account balances. Document this intentional budget/report difference. Partial funding uses split-level attribution.
- Credit card spending reserves an identified funding account immediately. Later matching the real outgoing transfer/payment releases the reservation without consuming savings again. Support many purchases per settlement and partial reconciliation. A settlement amount cannot be reused across claims beyond its capacity.
- Support full and partial refunds through explicit reversal links, including refunds after settlement; do not require editing a historical purchase amount. This improves on Monarch's documented refund workaround.
- Allocation budget inclusion is explicit. Initial balances, migration events, market adjustments and goal-to-goal reallocations default to excluded. Past/future dates use the effective month; future events must not change today's availability or actuals and must be validated when they take effect. Scheduling may ship after past/today allocations.
- Freeze historical budget plans through month-effective rows. Changes to targets, completion, or monthly plans must not retroactively rewrite past months. Savings and debt payments must count once, with an explicit choice of category-based or contribution-based debt budgeting.
- Complete/archive retain history and define release of remaining funds explicitly. Reopening never silently reclaims already assigned money. Account deletion/member departure/private visibility changes need consistent source attribution and release/preservation rules rather than untraceable additions to `manual_cents`.
- Household scoping and private-account checks apply to every event, reservation, linked transaction, chart, export and mutation. Shared activity and aggregates must not reveal hidden account names, amounts, or counterparties. Private-account protection overrides Monarch's visibility behavior.

## Proposed architecture

Exact table names are proposals; finalize after the financial contract and migration fixtures pass.

| Area | Proposed model |
| --- | --- |
| Goal metadata | Extend goals with template, optional target, spending-progress setting, priority, presentation fields; preserve status/completion fields |
| Account participation | Goal-enabled account settings plus exclusive whole-account assignment; retain legacy percentage links temporarily |
| Savings ledger | Allocation event headers with balanced postings to account-backed goal buckets/available funds; immutable source identity, effective date, actor, reversal reference, idempotency key |
| Linked transactions | Goal attribution by transaction or split, funding source and kind; unique source constraints; handle edits/relinks through reversal/replacement |
| Spending settlement | Funding reservations and reconciliation matches with consumed settlement amounts and reversal links |
| Monthly plans | Month-effective contribution entries, including general/per-account plans and current-month override/next-month restoration |
| Projection inputs | Per-whole-account annual rate in basis points and planned contribution; default to 0% unless a user chooses an assumption |
| Debt settings | Per-liability inclusion, APR, minimum/planned payment, projection exclusion and budget contribution inclusion |
| Debt plan | Persisted selected strategy and monthly extras only when saved; one-time extra applies to one month; scenario previews remain unsaved |

Keep real account balances derived as today. Derive goal totals from ledger/source balances, never a separately editable progress column. Materialized read views, if needed, must be rebuildable. Use integer cents and deterministic rounding; rates use basis points. Compound-growth and interest calculations must define rounding explicitly and never accumulate currency in binary floating point.

New core modules should cover allocation validation/reduction, available funds, spending/settlement, goal budgeting, savings projections and debt amortization. All functions take dates as input. API procedures own transactions and visibility. Suggested procedure groups: `goal.detail/accounts/activity/allocate/reverse/reorder`, transaction goal attribution, monthly contributions, and `debt.list/updateSettings/preview/saveToBudget`.

Use database transactions and account-level locking or equivalent serialized validation for competing allocations, whole-account assignments, settlement and mode switches. Idempotency keys/unique constraints protect double-clicks, retries, sync replay and rules. Review all write paths: manual transaction edits, bulk actions, splits, transfers, import, sync, account delete/type/privacy changes, household leave/removal, user deletion and export.

## Delivery sequence (one focused PR per item where practical)

### 1. Contract, schema and migration foundation

- Add reviewed examples and core tests for funds, progress, allocations, rounding, lifecycle and concurrency invariants.
- Add schema/validators and generated migrations; update security table coverage and export handling.
- Keep the existing API/UI operational during rollout. Preserve existing progress, links, statuses and manual saved amounts. Seed opening events with migration provenance and budget exclusion; label separately saved money as unbacked by an account until assigned.
- Preserve partial percentages as legacy mode. Offer a user-reviewed conversion to fixed dollars with a before/after preview; full 100% links may convert to exclusive whole-account mode only after conflicts are resolved.
- Test a replay against legacy fixtures including completed goals whose accounts were reused. Do not invent historical contribution dates or timelines before migration.

Exit: migrated household totals match the previous app to the cent; replay/retry cannot duplicate opening entries; API responses remain compatible with native mobile.

### 2. Savings buckets and account management

- Build global goal accounts, whole-account mode, dollar allocations, withdrawal and goal-to-goal reassignment with preview and audit history.
- Add availability/shortfall UI and repair actions. Ship today/past-dated allocations first; add scheduled allocations only with activation/conflict semantics.
- Add optional targets, templates, priority, spending-progress setting, and the simplified setup/detail flow.

Exit: a $10,000 account can fund $6,000 emergency and $2,000 vacation with $2,000 available. A further $2,001 assignment is rejected, including concurrent attempts. A later $3,000 balance drop exposes a $1,000 shortfall without silently changing buckets.

### 3. Contribution actuals and stable monthly budgets

- Add income/transfer linking and unlinking; idempotent rule actions and bulk linking; split-level allocation with parent/child exclusivity.
- Add monthly planned/actual/remaining contribution rows to both budget API variants and web; retain phone compatibility.
- Support this month only and this/future edits using the existing budget conventions. Historical plans remain stable after goal changes.
- Integrate whole-account adjustments with every balance mutation path and attribution edits.

Exit: receiving-side transfer increases progress once and actuals once; relink/delete/amount changes reconcile correctly; $1,000 deposit + $150 growth example passes in either sync/link order.

### 4. Spending from goals and settlement

- Add Spend from goal to expense/split editing, funding-source selection, credit-card reservations and reconciliation UI.
- Support partial settlement, overpayment capacity, refund/reversal, deleted/modified payments and multiple goals sharing a payment.
- Update all budget actual calculations consistently; retain cash-flow/category reporting transparency.

Exit: a $500 card purchase against $2,000 savings leaves $1,500 spendable immediately. Settling the $500 does not reduce it again. Test spending-progress both on/off, full/partial refund, and insufficient funds.

### 5. Savings forecasts, timeline and history

- Project from explicit planned contributions, with optional per-whole-account growth assumptions; keep recent observed pace separately labeled.
- Add recommended monthly amounts, target/no-target states, ahead/on-track/at-risk status, and a date projection with a finite horizon.
- Add contribution/spending/adjustment activity filters and historical timeline with table twin. Link summaries to the exact visible activity that explains them, including migration entries.
- Add batch goal creation after the single-goal flow is proven.

Exit: zero growth matches basic monthly-needed examples; zero contributions, negative growth, missing dates, completed and unreachable goals display clearly. Expected investment growth is an assumption, never a fabricated holding/price or guaranteed return.

### 6. Debt payoff foundation

- Derive one entry per visible outstanding liability; include/exclude controls and separate projection/budget participation.
- Add APR (including zero), minimum and planned payments; principal/interest summaries and payoff timeline/table.
- Calculate from real balances and user-supplied assumptions, excluding escrow/taxes/insurance. Missing data prompts setup; payments below interest show no finite payoff date.

Exit: zero-interest debt, final partial payment, growing balances, excluded and deleted/type-changed accounts, and private accounts all behave correctly.

### 7. Debt scenarios and Save to Budget

- Add planned, avalanche and snowball previews; deterministic tie-breaking, monthly/one-time extra, and rollover of freed payments as debts are cleared.
- Show comparison of payoff date and total interest; previews never mutate budgets.
- Save to Budget previews affected accounts/months and identifies existing category plans that could duplicate payments. One-time extra is current month only. Do not silently remove expense budgets.
- Attribute actual payments on liability-side transactions; deduplicate paired transfers and prevent category/contribution double counting.

Exit: scenario schedule equals saved per-account budget plans, extras apply exactly once, and insufficient-payment cases never loop indefinitely.

### 8. Native parity and release validation

- Throughout earlier phases, update native response consumers for nullable targets/new goal modes. Then add savings/debt read parity, followed by create, allocation, linking and settlement in focused native milestones.
- Verify real device behavior, keyboard/money inputs, accessibility, loading/retry/empty states and 375px web layouts.
- Recheck dashboard goals, reports, imports, exports, household transitions and account deletion. No new provider SDK or direct app DB access.

## Test and documentation gates

- Every new core function gets unit tests; router tests use PGlite and real migrations. Include cross-household denial, same-household private account denial, concurrent allocations, sync/rule retries and rollback after partial failures.
- Verify transaction attribution under amount/date/category changes, parent splits, refunds, deletes, transfer deletion and bank sync modification/removal. Ensure one source cannot be linked to both savings and debt actuals incompatibly.
- For every changed screen, capture fresh local dev-data screenshots at desktop and 375px; include populated, empty and key attention states. Do not reuse the supplied personal screenshots as app evidence.
- Update BRD 4.8 and 8 with new requirements/status/acceptance criteria and screen links; update budget/transaction/rules requirements as affected. Update `docs/flows.md` with numbered steps and Mermaid for setup, account assignment, allocation, linking, spending/settlement, debt scenarios and Save to Budget. Update FEATURES and ARCHITECTURE per delivered slice.
- Before declaring an implementation slice done, run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`; fix failures and report results. This planning document makes no claim that those checks or feature tests passed.

## Scope and recommended starting point

Implement the full plan incrementally. Start with the financial contract and migration foundation, followed by savings buckets. Do not begin with a visual redesign alone: the largest gap is the representation of earmarked dollars and their history.

Assumptions: web first with native compatibility; no bank-transfer execution; no AI; no holdings/price service; no custom-image storage in the first release. Optional target, dollar buckets, credit-card reconciliation, contribution actuals, expected-growth projections, and debt scenarios are in scope. Exact Monarch layout, its historical migration quirks, and its refund limitation are not requirements.

BRD updated: no user-visible change; screenshots: none; flows: none
