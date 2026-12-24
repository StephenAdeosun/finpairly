# FinPairly v4 verification
Tested 23 December 2026 on Node 24.
- Production Vite compilation: PASS.
- Ten Node unit tests: PASS. Integer pence, signed opening balances, cash-flow calculations, transaction validation, legacy budget key compatibility, CSV escaping, internal transfers, principal-only debt reduction, record linking, and paused/ended monthly recurrence.
- Express production root and /api/health: PASS.
- Chromium headless against Express-served React production build: PASS. Transaction create/edit/delete, new account opening balance, transfer with updated tracked balance, linked deletion prevention, debt creation and repayment principal, budget & copy, savings, recurring preview/post, quarterly reports page, CSV/JSON downloads, mobile navigation and layout at 390px, no uncaught browser exceptions. Demo mode only.
- PostgreSQL-compatible local PGlite test with simulated Supabase auth schema/roles: PASS. Migrations 001–003 and rerun; household creation, verified email-bound invites, wrong-email and single-use denial, cross-household read/insert/delete isolation, shared updates, audit isolation, v4 invalid record rejection, valid transfer, missing linked account rejection, linked account deletion/open date change rejection, immutable IDs, unverified member read/write/invite denial.
- Live Supabase auth, actual hosted PostgreSQL/Realtime, mail delivery, two-device sync, DNS/TLS and deployment: NOT TESTED (no credentials or host supplied). No security audit, load test or regulated financial service certification.
- Demo previews contain illustrative data only.

## Reproduction
- `npm test`; `npm run build`; then install Python Playwright and its Chromium binary and run `python docs/test-browser.py` from the project root (set CHROMIUM_PATH if using an installed executable). The test starts its own backend; port 3001 must be free.
- Install @electric-sql/pglite as a test-only dependency and run `node docs/test-database.mjs` from the project root. The simulated database test creates its own in-memory database; never run it on a real database.
