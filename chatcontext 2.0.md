# YaraPay v2.0 beta handoff

## Production as of 2 January 2027

- [Live app](https://yarapay.vercel.app) · [Admin panel](https://yarapay.vercel.app/yara-admin) · [Vercel deployment](https://vercel.com/hasbeejayleo-7894s-projects/yarapay/GDYGANcvYSQLzViBbKkXhqTwkCUd)
- Package version `2.0.0-beta.1`. Vercel build logs confirmed production commit `263813e` on `main` of `hasbeejay/YaraPay`. The previous commits introduced account lifecycle and admin tools (`c3fcf5e`) and YaraPay IDs and PDF statements (`eb89508`).
- The owner handles commits. Only deploy on explicit request. Pushing to main can automatically deploy production. Check the live alias and build commit before starting a duplicate build. Use Vercel, not Netlify.
- Settings → About shows the version and developer links for [hasbeejay on GitHub](https://github.com/hasbeejay) and [LinkedIn](https://www.linkedin.com/in/hasbeejay/).

## Product and design

YaraPay is an installable mobile-first personal ledger. It records payments without transferring money. PKR is the default. Calculate balances from ledger entries using integer minor units. Positive balances are receivables in green. Negative balances are payables in red. Display amounts without signs. Preserve the transaction options unless the owner asks for changes.

- Home shows two totals and people balances. People searches active and archived contacts. Each ledger shows both sides, the net payment or request, transaction history, a prefilled split and downloadable PDF statements. Activity includes shared expenses.
- Profile owns private contact creation, QR pairing, friend requests, photo upload and profile edits. Empty private contacts can be deleted. Archive contacts with history or disconnect linked friends while preserving both histories.
- Registration uses name, username and password. The public ID is `username@yarapay`. Supabase uses the internal alias in `lib/identity.ts`. Preserve existing aliases. QR pairing includes the handle and a short-lived single-use token. Username accounts have no email recovery flow.
- New accounts get a skippable tour. Supported devices prompt for push on first use. Browser approval requires a tap. Settings includes theme, notifications, privacy, reduced motion, installation, account deletion and sign-out. The font picker and public demo have been removed.
- The palette comes from `color.png`. Use cyan `#0891B2`, orange `#F97316`, cream `#FEF3C7` for the logo, charcoal `#1F2937` and grey `#A3A3A3`. Keep the launch animation, installed icons and light and dark themes consistent.

## Account lifecycle and administration

- Self-service deletion archives the account for 168 hours. Signing in offers Keep my account or Sign out. Restoration is unavailable after the deadline. The active Supabase cron job `yarapay-account-purge` runs every 15 minutes. Push registrations are cleared. Other devices may retain offline data until reconnecting.
- The unlisted `/yara-admin` route requires a signed-in active account whose Supabase Auth UUID is in the server-only `YARAPAY_ADMIN_IDS` allowlist. The provisioned username is `admin`. The API verifies the bearer token and prevents actions against protected admins. Never grant access based on username alone.
- The responsive panel shows 7, 14 and 30-day registration charts, account status, usage totals, searchable accounts and the latest 200 lifecycle events with filters and JSON export. Registration counts reflect surviving accounts. The full directory loads on refresh, so consider pagination as usage grows.
- Controls include suspension, reactivation, scheduled deletion, restoration, clearing push devices, expiring QR invites and replaying onboarding. Immediate deletion requires the exact account login or fallback UUID and bypasses the grace period. The database detaches linked contacts before removing owned records to preserve friends’ copies. Never test destructive actions on real accounts.
- Key files are `components/admin.tsx`, `app/api/yara-admin/route.ts`, `components/lifecycle.tsx` and the migrations ending in `account_lifecycle.sql` and `admin_controls.sql`.

## Engineering and operations

- Next.js App Router, strict TypeScript, Node 24, Supabase Auth and PostgreSQL with RLS. The root layout owns the splash and persistent router. Internal links use the History API. See `components/app.tsx`, `components/screen-link.tsx`, `components/navigation.tsx`, `lib/data.ts` and `lib/ledger.ts`.
- Mobile navigation keeps pointer capture on the original control, selects the nearest tab and suppresses accidental clicks after dragging across the centre button. The service worker cache is `hisab-v15`. Offline support includes saved ledger reads and drafts reviewed before posting.
- Hosted Supabase migrations are applied through `20270114000000_admin_controls.sql`. Ordinary authenticated users cannot call the service-only admin RPC. The underlying removal helper is private.
- Push uses a signed notification ID sent by pg_net to `/api/push/notify`. Supabase Vault holds `yarapay_push_origin` and `yarapay_push_webhook`. Avoid duplicate dashboard webhooks. See `.env.example` for environment variable names. Keep secrets out of Git, documentation and chat.

## Verification and follow-up

- The latest update passed 21 unit tests, nine disposable SQL suites, type checking, lint and a production build. The targeted browser run passed 12 checks and skipped the mobile-only drag test on desktop. This was a focused run, not a full regression of the final commit.
- Live checks confirmed signed-in admin access, anonymous rejection, the sidebar, charts, audit log and bidirectional swipes in mobile Chrome emulation. Immediate deletion was tested locally with disposable data only.
- Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run test:e2e` and `npm run build`. Run SQL suites only against a disposable database. See `README.md` and `.github/workflows/ci.yml`.
- Still verify installed iPhone and Android gestures, offline recovery and closed-app push between two real accounts. Re-enable notifications on each installed device after domain changes or restoration.
- Rotate the previously disclosed database password, Supabase secret key and admin password. Update local and production settings securely, redeploy with approval and revoke the old key.
