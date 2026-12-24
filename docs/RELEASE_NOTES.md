# FinPairly 4.0 — release notes
23 December 2026

The confirmed FinPairly identity replaces BudgetSync in product copy, wordmark, favicon, HTML metadata, filenames, package identity and Render service name. Database identifiers are intentionally stable.

## SRS progress
| Area | v4 status |
|---|---|
| Authentication and household, transaction, dashboard, monthly budgets, savings, exports | Retained; cloud credentials and live acceptance still required |
| Ledger accounts, linking, internal transfers | Implemented |
| Debt tracking and principal-only reduction | Implemented (no automatic interest) |
| Recurring template end/pause, due preview | Implemented; posting remains manual |
| Approaching-budget alert, copying budget to next month, quarterly reports | Implemented |
| Database-level validation and access hardening | Additive migration; local tests pass |
| Custom domain | Documented; DNS/TLS not configured |
| Notifications, receipt upload, scheduling, savings withdrawals, conflict resolution, advanced roles, multiple workspaces, PWA, multi-currency, commercial plans | Future backlog |

The SRS remains the target specification; not all future or commercial requirements are implemented. The v4 pilot is meant for staged deployment and testing with the two intended users first.
