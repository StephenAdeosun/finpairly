# FinPairly v4.0
**Better finances, together.** | Proposed production URL: https://finpairly.com

React + Vite, Express REST API, Supabase Auth/PostgreSQL/Realtime. GBP by default, 2027 initial reporting year. FinPairly is the successor to BudgetSync V2/V3, with an additive database migration. This package is a runnable full-stack pilot, not a deployed or audited financial service. No bank connection.

## Quick start — demo mode
Install Node.js 22+ (Node 24 recommended):
```bash
npm ci
npm run dev
```
Visit http://localhost:5173. Without Supabase configuration, the demo shows clearly labelled sample data. Demo changes are temporary and disappear on refresh. Do not enter private financial information in demo mode.

```bash
npm test
npm run build
npm start
```
The Express production server serves frontend/dist and the API at http://localhost:3001. Health: /api/health.

## What's new in v4
- Complete FinPairly brand, favicon, metadata, exports and deployment configuration.
- Account ledger with opening date/balance, manual current/savings/cash accounts, account assignments, and selected-date balances. Existing unassigned transactions remain usable; they are not magically allocated to accounts. Opening balance represents money immediately before the first linked entry on the opening date.
- Internal transfers are stored separately and excluded from income, expense, and available cash flow. Optional savings destination credits the corresponding tracked account; savings continue to reduce available cash flow without becoming expenses. Avoid recording both a savings contribution and a separate internal transfer for the same movement.
- Debt ledger: starting principal, repayment links, principal portion distinct from interest/fees, outstanding balance and target date. Overpaid principal is highlighted for correction; no lending or automatic interest calculation.
- Monthly recurring templates can be paused, ended, previewed and manually posted. Deterministic dates and existing IDs retain duplicate protection.
- Budget approaching-limit alerts (80%), copy limits to next month, quarterly cash-flow table, account and debt columns in transaction CSV.
- Light/dark theme preference persists locally. Responsive mobile interface, shared budgets and goals, manual backup/restore, verified-email accounts and email invitations with automatic household joining.
- Additional SQL validation on inserts and updates, immutable record identity and transaction-deferred link checks to prevent missing or cross-household account/debt links, deletion of linked accounts/debts, or opening dates after linked records.

## Connect Supabase
**Back up existing data first.** Export a previous BudgetSync JSON backup and take a provider database backup. Test migration with a separate project before updating your real database.

1. Fresh installation: run `database/001_base.sql`, then `002_households.sql`, `003_finpairly.sql`, `004_invitation_confirmation.sql`, and `005_invitation_codes.sql` in the Supabase SQL Editor. Existing V3: back up and apply any missing migrations through 005. Migration 005 invalidates pending link-based invitations; resend them as codes after deployment. These migrations preserve finance_items keys, memberships and household IDs. Review existing custom policies and grants.
2. Migration 003 uses a NOT VALID check constraint: existing rows are preserved, but all new/updated rows must pass validation. Use the review query in the migration, resolve incompatible legacy rows carefully, then validate the constraint. This is not an automatic repair or test of live data. Link checks apply to changed linked records; direct privileged/admin operations and any custom policies must still be reviewed.
3. Enable email/password sign-in and email confirmation; leave anonymous sign-ins disabled. In Auth > URL Configuration, set Site URL to your actual HTTPS domain (e.g. https://finpairly.com) and allow the normal sign-up/password-reset redirects (plus localhost for development). Household invitations no longer use an auth redirect URL.
4. Copy frontend/.env.example to frontend/.env and backend/.env.example to backend/.env. Fill in the actual Supabase URL and publishable key (or legacy anon key). Do not use service-role/admin secrets, commit .env files, or expose private credentials. Rebuild the frontend after updating its environment.
5. Configure the backend with the SMTP host, port, username and password used by your email provider, plus a verified sender address and public app URL. If Supabase Auth already uses a custom SMTP provider, you can reuse that provider's SMTP settings. FinPairly emails a one-time invitation code; invitees sign in or register with the same email, then enter the code under Join household and confirm the household. Account verification remains a separate normal Supabase email. Codes are stored hashed, expire after 48 hours, are single-use, and a resend invalidates the previous code. Both members have equal edit/delete rights. One household per user.
6. If records are not already in the database, Settings > Import JSON supports V2 and V3/V4 backups. It merges records by kind/key, updates matching entries, and never deletes unrelated data. Import is capped at 1,000 records and 2 MB. Check matching keys and reconcile totals before using real financial information.
7. Test two separate sessions and an unrelated test household. Verify data isolation, email confirmation, password recovery and realtime/polling sync. See docs/DEPLOYMENT_CHECKLIST.md.

## Deploy on the secured domain
Use a Node web service, not GitHub Pages. The simplest setup serves React and Express on one HTTPS origin. The included Render blueprint and Dockerfile are optional starting points; no cloud account or DNS record has been changed.

- Push this package to a new GitHub repository or a separate branch of the old project. Do not overwrite the working prior version until the staging deployment passes verification.
- Host build command: `npm ci && npm run build`. Start: `npm start`. Node 22+, recommended 24. Expose the host-provided PORT.
- Set VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY on the host. Vite variables must exist at build time. Set backend SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, INVITATION_FROM_EMAIL and PUBLIC_APP_URL using your email provider's SMTP settings. Configure Supabase Auth email delivery for account verification and password resets.
- Leave VITE_API_URL and FRONTEND_ORIGIN unset for a same-origin deployment. For separate servers use the exact HTTPS origins (see env examples). 
- Deploy and verify using the host-generated staging URL first. Add the confirmed domain to the host's custom domain settings and copy the DNS records supplied by that host into the registrar's DNS panel. Configure www only if desired. Do not guess DNS targets or delete existing MX/email records. Ensure TLS is issued and the final HTTPS URL works before changing the Supabase site URL.
- Re-test verification/password-reset links, invitations, two-party sync, cross-household isolation, backups and restored totals. For an existing production app, retain rollback until accepted.

## Scope and limitations
- Account balances are manual, not bank-verified. The dashboard's available cash flow is income less expense and savings for the selected period, not the same as total account balances. Internal transfers are not represented in transaction CSV; the full JSON export includes them. No multi-currency, savings withdrawals, automatic interest, account statement import or bank feed.
- Recurring entries are manual, not proof of payment. Posting preview is based on displayed data; the server recalculates from current data. Deleting a generated entry permits regeneration. Pausing stops generation, not existing entries.
- No member-removal/switching, passwordless/MFA, receipt storage, scheduled jobs, automated provider backup, email/push notifications beyond household invitations, PWA offline/install, subscription billing or commercial onboarding. These remain planned.
- Both members can edit/delete records (last writer wins); no optimistic conflict resolution. Demo runs without persistence. No genuine financial records included.
- New validation and link constraints tested locally against PostgreSQL-compatible PGlite. Live Supabase, real email delivery, two-device sync, hosted security/load tests and registrar DNS/TLS still require configuration and verification. Commercial release needs independent security/privacy/accessibility review and provider backup/monitoring.
- Database/table names and legacy key formats intentionally unchanged for migration compatibility.

## API summary
All API routes except /api/health require verified Supabase Bearer authentication.
| Method | Path | Purpose |
|---|---|---|
| GET | /api/health | Process health and config presence |
| GET | /api/workspace | Own household and records |
| POST | /api/households | Create household |
| POST | /api/invitations | Create invitation |
| POST | /api/join | Accept invitation |
| PUT | /api/items | Validated upsert including accounts/debts/transfers |
| DELETE | /api/items | Delete kind and key, with linked-record protection |
| POST | /api/recurring/post | Post due recurring entries |
| GET | /api/summary?year=2027 | Annual cash-flow summary |
| GET | /api/audit | Last 50 record changes |

## Source structure
- frontend/ React and Vite, charts and UI
- backend/ Express API and tests
- shared/ record validation and financial calculations
- database/ additive SQL migrations
- docs/ deployment, test results and verification scripts

Original V3 backups and record identities remain compatible; v4 exports include additional record kinds and must not be imported into an unmodified V3 app.
