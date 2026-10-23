# FIRE branding verification

Verified October 23, 2026 against an isolated local PGlite database using the repository dev test account. No private financial data appears in these captures.

## Results

- 18 web routes, each at 1440 px desktop and 375 px phone widths, in Ember light and dark: 72 screenshots.
- All routes returned HTTP 200, displayed FIRE, and had no horizontal page overflow.
- Zero browser page errors after correcting the responsive sidebar hydration snapshot.
- Primary control text contrast: 5.02:1 light, 7.12:1 dark. Body: 14.79:1; muted text: 5.32:1 light and 7.90:1 dark. These are token checks, not a complete WCAG audit.
- Real sign-in, appearance toggle, appearance persistence after reload, phone navigation, manifest identity and all referenced install icons passed.
- Existing workspace tests passed: 1,143 tests; 11 opt-in native/server integration tests skipped.
- Expo native web export compiled successfully. Physical iOS/Android appearance has not been tested.
- Lint, TypeScript and production-build checks are run for the final source before delivery.

Machine-readable evidence: [screens](screenshots/fire-review-results.json), [interactions](screenshots/fire-interaction-results.json).

## Captures

| Screen | Light desktop | Light phone | Dark desktop | Dark phone |
| --- | --- | --- | --- | --- |
| / | [view](screenshots/fire-landing.png) | [view](screenshots/fire-landing-mobile.png) | [view](screenshots/fire-landing-dark.png) | [view](screenshots/fire-landing-dark-mobile.png) |
| /sign-in | [view](screenshots/auth-sign-in.png) | [view](screenshots/auth-sign-in-mobile.png) | [view](screenshots/auth-sign-in-dark.png) | [view](screenshots/auth-sign-in-dark-mobile.png) |
| /sign-up | [view](screenshots/auth-sign-up.png) | [view](screenshots/auth-sign-up-mobile.png) | [view](screenshots/auth-sign-up-dark.png) | [view](screenshots/auth-sign-up-dark-mobile.png) |
| /forgot-password | [view](screenshots/auth-forgot-password.png) | [view](screenshots/auth-forgot-password-mobile.png) | [view](screenshots/auth-forgot-password-dark.png) | [view](screenshots/auth-forgot-password-dark-mobile.png) |
| /reset-password | [view](screenshots/auth-reset-password.png) | [view](screenshots/auth-reset-password-mobile.png) | [view](screenshots/auth-reset-password-dark.png) | [view](screenshots/auth-reset-password-dark-mobile.png) |
| /two-factor | [view](screenshots/auth-two-factor.png) | [view](screenshots/auth-two-factor-mobile.png) | [view](screenshots/auth-two-factor-dark.png) | [view](screenshots/auth-two-factor-dark-mobile.png) |
| /dashboard | [view](screenshots/dashboard-home.png) | [view](screenshots/dashboard-home-mobile.png) | [view](screenshots/dashboard-home-dark.png) | [view](screenshots/dashboard-home-dark-mobile.png) |
| /accounts | [view](screenshots/accounts-all.png) | [view](screenshots/accounts-all-mobile.png) | [view](screenshots/accounts-all-dark.png) | [view](screenshots/accounts-all-dark-mobile.png) |
| /transactions | [view](screenshots/fire-transactions.png) | [view](screenshots/fire-transactions-mobile.png) | [view](screenshots/fire-transactions-dark.png) | [view](screenshots/fire-transactions-dark-mobile.png) |
| /transactions/import | [view](screenshots/transactions-import.png) | [view](screenshots/transactions-import-mobile.png) | [view](screenshots/transactions-import-dark.png) | [view](screenshots/transactions-import-dark-mobile.png) |
| /budget | [view](screenshots/fire-budget.png) | [view](screenshots/fire-budget-mobile.png) | [view](screenshots/fire-budget-dark.png) | [view](screenshots/fire-budget-dark-mobile.png) |
| /budget/setup | [view](screenshots/fire-budget-setup.png) | [view](screenshots/fire-budget-setup-mobile.png) | [view](screenshots/fire-budget-setup-dark.png) | [view](screenshots/fire-budget-setup-dark-mobile.png) |
| /cash-flow | [view](screenshots/fire-cash-flow.png) | [view](screenshots/fire-cash-flow-mobile.png) | [view](screenshots/fire-cash-flow-dark.png) | [view](screenshots/fire-cash-flow-dark-mobile.png) |
| /reports | [view](screenshots/fire-reports.png) | [view](screenshots/fire-reports-mobile.png) | [view](screenshots/fire-reports-dark.png) | [view](screenshots/fire-reports-dark-mobile.png) |
| /recurring | [view](screenshots/recurring-list.png) | [view](screenshots/recurring-list-mobile.png) | [view](screenshots/recurring-list-dark.png) | [view](screenshots/recurring-list-dark-mobile.png) |
| /goals | [view](screenshots/fire-goals.png) | [view](screenshots/fire-goals-mobile.png) | [view](screenshots/fire-goals-dark.png) | [view](screenshots/fire-goals-dark-mobile.png) |
| /forecasting | [view](screenshots/fire-forecasting.png) | [view](screenshots/fire-forecasting-mobile.png) | [view](screenshots/fire-forecasting-dark.png) | [view](screenshots/fire-forecasting-dark-mobile.png) |
| /settings | [view](screenshots/settings-profile.png) | [view](screenshots/settings-profile-mobile.png) | [view](screenshots/settings-profile-dark.png) | [view](screenshots/settings-profile-dark-mobile.png) |

Additional phone navigation: [dark phone](screenshots/fire-navigation-dark-mobile.png).

Other screenshots remain historical feature/scenario references; only this index is evidence for the current FIRE theme. Financial behavior and permissions were not changed by this rebrand.
