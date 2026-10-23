# FIRE green theme verification

Verified October 23, 2026 against an isolated local PGlite database using the repository dev test account. No private financial data appears in these captures.

## Results

- The chosen bright green logo (#22C55E) is preserved. Mostly white/neutral surfaces, very light green background hints, muted-green actions and neutral charcoal dark mode form the UI palette.
- 18 web routes at 1440 px desktop and 375 px phone widths in Green light/dark: 72 refreshed screenshots.
- Every capture returned HTTP 200, displayed the correctly sized FIRE logo, loaded the expected surface color, and had no horizontal overflow. Zero browser page errors.
- Primary control text contrast is 6.26:1 light and 9.18:1 dark. Muted text on cards is 5.10:1 light and 8.31:1 dark. Accent and success labels exceed 4.5:1.
- All categorical and named chart series exceed 3:1 against their card surface. Charts keep labels and table alternatives. These targeted checks are not a complete WCAG audit.
- Real sign-in, theme switching, saved appearance, phone navigation, manifest identity and install icons passed against the updated green theme.
- Expo web export compiled the final native theme successfully (1,228 modules). Physical iOS/Android visual QA remains pending.
- Final lint and TypeScript checks passed. All 1,143 tests passed; 11 opt-in integration tests were skipped. The production Turbopack build passed through the direct Node launcher after avoiding the package-wrapper/environment-file flag issue. Native web export also passed.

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

## Latest-main integration and Demo verification

Merged main through f7cf256 before publishing the branding changes, preserving Demo mode, its access restrictions, and the new account/company equity features. The CSS merge retains the new other-liabilities chart token alongside the subtle green palette.

- Final lint and TypeScript checks passed across the workspace.
- All 1,327 tests passed across the packages; 11 opt-in mobile integration tests remain skipped. The API suite passed all 605 tests with two workers after the default parallel run exhausted local database setup capacity.
- Production build passed using the direct Node launcher with Demo enabled only for local review.
- Production-preview browser checks passed for Demo entry, a fully populated dashboard, restricted settings, and the subtle green surface color at 1440 px and 375 px. No horizontal overflow or browser page errors. This focused check does not exercise every Demo action.

Refreshed Demo captures: [landing](screenshots/demo-landing.png), [phone landing](screenshots/demo-landing-mobile.png), [dashboard](screenshots/demo-dashboard.png), [phone dashboard](screenshots/demo-dashboard-mobile.png), [settings](screenshots/demo-settings.png), [phone settings](screenshots/demo-settings-mobile.png). [Machine-readable results](screenshots/demo-branding-results.json).
