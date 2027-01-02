# YaraPay

Every rupee accounted for.

YaraPay tracks personal loans, payments on behalf of others, shared bills and repayments. It does not move funds.

## Version 1.5

- Apply `20270110000000_delete_private_contacts.sql` before enabling contact deletion. Delete empty private contacts from their ledger. Contacts with entries or shared bills can be archived and restored. Disconnecting a friend keeps both histories.
- The launch animation runs once per page load. Private contacts, QR pairing and friend requests are managed in Profile.

- In App settings, choose **Hide balances on launch** or **Reduce motion** for this device. The eye button reveals balances for the current session. Hiding balances does not redact notifications, drafts or editor details.
- People retains your search and archive selection when you return from a friend’s ledger. Search inside the ledger is independent.
- Profile supports replacing or removing your photo and confirming a new password. Leave the password blank to keep it unchanged.
- Sign out ends the session on this device. Post any saved drafts first.

## Install on a phone

Deploy the production Next build over HTTPS with Supabase configured. Share the site URL.

- Tap **Install YaraPay** on the landing page, or in App settings. The app uses the browser install prompt when available and shows manual steps otherwise.
- [iPhone instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios) use Safari → Share → Add to Home Screen → Open as Web App → Add.
- [Android instructions](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en) use Chrome → Menu → Add to Home screen → Install.
- Launch from the icon. Sign in if prompted. Returning sessions start at Overview. After the app loads online, the service worker keeps the app shell and static assets, and the last live ledger is cached on the device for read-only offline viewing. While offline, add a transaction for an existing contact and choose **Save offline draft**. Review it after reconnecting and choose **Post entry** or **Discard**. Unposted drafts do not affect balances or send notifications. Other changes, including settlements and shared bills, require a connection. Opening the app or a link while offline shows the saved shell and last synced ledger with an offline banner.

Before rollout check the installed app on Android and iOS at small and large text sizes, in landscape, and with the keyboard open during custom splits. Check bottom navigation, screen cutouts, session persistence, sign-out, offline launch and reconnection, and push notifications while the app is closed. Automated tests cover the manifest, PNG dimensions, simulated service worker offline/push behavior and Playwright browser flows on mobile and desktop viewports. Physical device installation, visual checks and real push delivery remain pending.

## Development

Use Node 24 and npm. From the project root run

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Visit http://localhost:3000 and sign in with a Supabase account. Use the checked-in package lock for reproducible installs.

## Supabase

1. Create a dedicated Supabase project with PostgreSQL 15 or newer. Apply all SQL files in supabase/migrations in timestamp order, once each via the SQL editor, by linking the project with the Supabase CLI and running supabase db push, or locally by running ./Migrate-Hisab.command for initial setup and ./Apply-Hisab-Updates.command for an existing project (both read connection settings from .env.migration and prompt for the current database password). The migrations expect the standard public and auth schemas and authenticated and anon roles.
2. Enable the password provider. Username-only signup uses a case-insensitive alias under accounts.hisab.invalid. This requires Confirm email to be off in a dedicated project. Do not treat these aliases as verified real email addresses. Set the site URL to the application origin. Password recovery is unavailable. Login accepts a username, a username@yarapay ID or an existing legacy email.
3. Copy the project URL into NEXT_PUBLIC_SUPABASE_URL and the publishable key into NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Restart Next after changing these values. The publishable key is the only Supabase key exposed to the browser. SUPABASE_SERVICE_ROLE_KEY is server-only, is used by /api/push/* to read push subscriptions, and must never be prefixed with NEXT_PUBLIC_ or exposed to the browser.
4. Register with a name, username and password. New profiles default to PKR. Upload a photo from Profile or when creating a contact. Images are center-cropped and re-encoded as 240px JPEG thumbnails stored in owner-only rows. Existing HTTPS avatars remain supported. Profile credentials are changed through Supabase Auth separately from the profile row.
5. Add a person, enter a loan and open their ledger to preview a settlement. Use Expenses or Split bill to divide a bill. On mobile use Activity for Split bill or Profile for the bill list.

## Friends and notifications

For an existing YaraPay database, run ./Apply-Hisab-Updates.command (or apply pending migrations in order through 20270106000000_push_subscriptions.sql via the Supabase CLI or SQL editor).

1. Register two accounts at /register in separate browser profiles. Complete onboarding using the same currency. Each account gets a random friend code.
2. In Profile, open Friends & requests, copy your code and give it privately to your friend. They paste it in Profile and send a request. Accept under Profile → Friends & requests. You can decline or cancel pending requests.
3. Choose the new contact marked Friend. Existing private ledgers remain separate. Record money lent, repayments or a shared bill once. Both accounts see opposite entries automatically. This records an obligation and does not transfer funds. Acceptance enables automatic future entries without per-entry review.
4. For example, pay a Rs. 2,400 dinner bill split equally with one connected friend. They see their Rs. 1,200 share in the inbox and ledger. A friend sees the date, category, amount and description on their own entry. Other participants and private contact fields stay private. If another person paid, only your share with the payer is recorded. No entries are created between third parties.
5. The author edits or removes the original entry. Bill changes replace generated entries, so the recipient may see removal and addition notices. Repayments can originate on either account. Disconnect in People to archive both ledgers and stop future synchronization. Archiving a contact alone does not disconnect friends.

The database trigger writes the matching entry and inbox record in the same transaction. The bell checks for new records every 6 seconds while visible and on focus. Notifications persist until read and remain in the inbox thereafter. The inbox remains the source of truth; Web Push is an additional alert when the app is closed.

### Push notifications for the installed app

Add these server-only values to the deployment environment (and to local .env.local when testing a production build):

- NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT: generate with `npx web-push generate-vapid-keys --json`. Keep the private key server-only.
- SUPABASE_SERVICE_ROLE_KEY: server-only key used by /api/push/notify and /api/push/test to read subscriptions and remove expired endpoints.
- PUSH_WEBHOOK_SECRET: random shared secret that authenticates the database webhook.

Apply migrations through `20270109000000_push_origin.sql`. Store the same random PUSH_WEBHOOK_SECRET in Supabase Vault under `yarapay_push_webhook` and in the production server environment. Redeploy after rotating it. Set the Vault secret `yarapay_push_origin` to the production HTTPS origin without a trailing slash. Until configured, automatic pushes are paused. The trigger uses pg_net to POST a signed ID to `/api/push/notify` after commit. Avoid adding a second dashboard webhook. Plain PostgreSQL skips delivery without Vault and pg_net. New unread events notify the other party. The recipient needs an active push subscription. Delivery is best effort, with no retry queue. The inbox remains available even if delivery fails.

On a supported phone or browser (installed PWA on iOS 16.4+ and Android; desktop Chromium or Firefox), open Settings → Push notifications → Enable, allow permission, and use Send test. Registering a device moves its endpoint to the signed-in account, and signing out unsubscribes it. Subscriptions live in public.push_subscriptions with RLS and the register_push RPC; endpoints that report HTTP 404/410 are pruned automatically. Automated tests cover payload formatting, the service worker push/click handlers and the subscription SQL policy. Live closed-app delivery must be verified on real devices after deployment. For database delivery checks, run tests/friends.sql and tests/push.sql on a disposable project and use two real accounts.

## Requests and settlements

Open a friend’s ledger and tap the center card. You request sends a note without changing balances. You pay records a payment already sent outside YaraPay. Enter a bank or payment method, an optional message and the amount. Use Settle to record money received. Connected accounts get a notification with a snapshot showing the two obligations, offset, net amount, payment and remainder. Open an incoming request to record a partial or full payment. Each confirmed payment creates one ledger entry per friend. An existing payment notification never needs to be recorded again.

App settings holds theme, installation and notification controls. Notifications appear in the in-app inbox and, when enabled on a device, as Web Push alerts.

## IDs and PDF statements

Apply migrations through 20270112000000_friend_handles.sql. An exact username@yarapay ID works as a friend code. A QR also includes the ID when available. Only its temporary token authorizes pairing. Previous UUID codes still work.

Select Download Hisab PDF at the bottom of a contact ledger. A local PDF includes the entire loaded history, archived entries, both outstanding sides and signed direction labels. Search and archive filters do not change the statement. Offline drafts are excluded. Pages are rendered as images to preserve device font support for multilingual notes.

## QR and transaction gestures

Choose Add contact in Profile for a private ledger. To connect accounts of the same currency, one person selects Show my QR in Profile. Only show the QR to your intended friend. The other chooses Scan QR on HTTPS, grants camera access, checks the display name and selects Connect & sync. This creates a fresh shared ledger in both accounts immediately. The invitation is single use, expires after two minutes, and is replaced when you generate another. Camera frames are decoded locally. Manual friend codes use the separate request and acceptance flow. Pre-existing private entries stay private.

Activity includes a Shared expenses tab. Light and Dark preferences persist on the account.

Swipe left to archive a paid entry. YaraPay records the lesser of its amount and the outstanding net in that direction. Already settled items and repayments are only archived. The original and any generated repayment remain in the ledger and appear in Archive. Swipe right to confirm deletion of an entry you created. Removing a shared bill affects all of its entries. The row menu provides both actions without swiping.

## Architecture and behavior

- app/[[...path]] routes the landing page, login, register, onboarding, overview, people, people/:id, transactions, expenses, profile and settings. The route shell is public. The client verifies the Supabase user before loading account data. PostgreSQL enforces access independently using RLS, column grants, composite foreign keys and authenticated RPC checks. The Supabase browser client maintains sessions. app/api/push/notify and /api/push/test are Node Route Handlers that send Web Push using the server-only service-role key.
- components contains the workspace in app.tsx plus extracted avatar, navigation and workspace modules (summary, directory, timeline), auth forms, the shared editor, preferences/push controls, settlement/inbox panels and a locally adapted shadcn button. Tailwind and CSS variables provide responsive light and dark themes. public/sw.js supports installation, precaches public assets and the offline page, preloads a generic shell and Next static assets, never caches /api/ or Supabase requests, and handles push and notificationclick events.
- lib/data.ts handles Supabase access. The app reads all pages of the current ledger, derives balances and refreshes after saving. Live snapshots are cached per user in localStorage (hisab-offline-v1:<userId>) and used read-only when the browser is offline or the network request fails; database writes are blocked offline. New transaction drafts use separate per-owner and per-entry storage keys. A stable UUID prevents duplicate posting on retries. Both drafts and snapshots are local browser data, unencrypted at the application level. Signing out clears them. Browser storage eviction can also remove them. Request guards and stable UUIDs prevent repeated submissions of a new entry within an editor session. If connectivity fails during a save, reconnect, refresh and inspect the ledger before retrying. lib/push.ts, lib/push-format.ts and lib/push-server.ts handle browser subscription, payload formatting and server delivery.
- lib/ledger.ts parses decimal strings into integer minor units without floating-point multiplication. Positive amounts are receivables. Lending, paying on behalf of another person and repaying them increase the signed balance. Borrowing, their payments for you and repayments received decrease it. Entries sort by transaction date, creation time and UUID. Running totals are calculated before filtering. Archived contacts keep their history and outstanding amounts in totals.
- PKR is the default. Choose a single two-decimal currency per account. Foreign keys prevent changing it while entries or bills exist. Each amount is limited to 9999999999.99. Display calculations reject integer overflow. No exchange rates are applied.
- The write_expense function validates ownership, participant uniqueness, payer inclusion and allocation totals. The account holder is represented by a null participant contact. Equal splits assign leftover minor units in selection order, starting with the account holder. If you pay, each other participant owes their allocation. If a contact pays, only your own share enters your ledger with them. Other participants' mutual debts stay outside the account. Bill edits replace the related entries atomically. Open any generated share to edit or delete the whole bill. Transaction triggers keep before and after records in transaction_audit_logs. Audit records remain until account deletion.
- Settlements append repayments. The editor checks against the displayed outstanding amount. Manual repayment entries can cross zero. Changes from other tabs or devices require refreshing. Simultaneous edits are not version-checked and settlement previews may become stale.

## Verification

```sh
npm test
npm run typecheck
npm run lint
npm run build
npm run test:e2e
```

The unit tests use Node's built-in TypeScript stripping and cover ledger invariants, push payload formatting and the service worker offline/push handlers. `npm run test:e2e` runs Playwright flows with test-only Supabase fixtures on Google Pixel 7 and desktop viewports, with additional iPhone WebKit checks, including the offline PWA test. It builds and serves the production app in `.next-e2e` via `HISAB_DIST_DIR` so it can run alongside a dev server on `.next`. Install WebKit with `npx playwright install webkit`. Local runs use installed Google Chrome; set `CI=1` to use bundled Chromium (`npx playwright install chromium`).

For SQL integration coverage, bootstrap a disposable PostgreSQL database (or use the CI database job) and apply all migrations. tests/bootstrap-auth.sql only provides a minimal auth schema and must never be run against a hosted Supabase project.

```sh
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/bootstrap-auth.sql
for file in supabase/migrations/*.sql; do
  psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f "$file"
done
for file in tests/integration.sql tests/friends.sql tests/archive.sql tests/settlements.sql tests/qr.sql tests/push.sql; do
  psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f "$file"
done
```

These SQL suites create temporary test users inside rolled-back transactions, switch JWT subjects, and check persistence, audit history, dashboard totals, invalid split rollback, friend visibility, archive/repayment behavior, QR invites and push subscription isolation. Never run test fixtures on production.

CI (.github/workflows/ci.yml) runs an app job (`npm test`, typecheck, lint, Playwright Chromium e2e) and a database job using a PostgreSQL 18 service container with bootstrap + all migrations + all SQL suites on pushes to main and pull requests.

Before release, verify two separate accounts, YaraPay ID login, logout and browser back navigation, contact archiving, shared bill edits and deletions, currency locking, mobile keyboard usability, PWA installation and push delivery with the app closed. Check a Rs. 2,400 bill shared by you and three contacts. When you pay, each contact should owe Rs. 600 and receivables should increase by Rs. 1,800.

## Deployment and remaining work

Deploy the repository root to Vercel with the Next.js preset and Node 24. Set the public variables plus server-only `SUPABASE_SERVICE_ROLE_KEY`, VAPID keys and `PUSH_WEBHOOK_SECRET` for each environment before building (all seven variables in the host's environment settings; `NEXT_PUBLIC_*` must be available at build time), apply all migrations to the corresponding database (including `20270106000000_push_subscriptions.sql`), configure the signed push trigger and Vault secret described above, and configure exact auth redirects. Use HTTPS. Keep preview data separate from production.

### Production readiness

Run `node --env-file=.env.local scripts/check-production.mjs` for a local configuration check. It validates variable presence, key placement, URL format and VAPID settings without printing secrets or deploying. The Vercel production build runs this check automatically. Configure all seven variables in the production build environment and the server variables in the functions environment. Use a Supabase publishable key for the client. Keep private keys out of public variables and preview builds. Rotate any credentials previously shared in chat before release.

The repository does not include a deploy step in CI. Connected Git hosts may independently trigger automatic builds, so check the site's deployment controls before pushing. Only publish when explicitly requested.

The server restricts push delivery to recognized browser push providers. Verify a target device can receive a test notification before relying on delivery. The current CSP restricts framing, forms, plugins, base URLs and workers. It does not enforce a script nonce policy. Test physical installation and reconnection with fictional data on both platforms. After reconnecting, verify the draft remains unposted until confirmed and a linked friend sees exactly one update.

### Optional hosted integration check

Run a production build on loopback with the same Supabase environment as the test. Prefer a dedicated staging project. With Node 24 and Google Chrome installed, run the following from the repository root.

```sh
node --env-file=.env.local tests/live.mjs PROJECT_REF.supabase.co
```

The hostname must match the configured Supabase project. Set HISAB_TEST_PORT to override port 3000. This manually invoked check creates two disposable users, uses public signup if automatic confirmation is enabled, and otherwise uses preconfirmed test accounts and reports public signup as blocked. It drives browser login, onboarding, QR generation and simulated camera capture, checks ledger and inbox changes through authenticated clients, and posts a synthetic webhook to the local server. Cleanup runs when the test exits normally or throws. Interrupting the process can leave test accounts behind.

Append `--push` to request a real test notification in an isolated Chrome profile. This requires a browser with working Web Push. A local webhook test does not verify the hosted database trigger. After deployment, independently verify public registration, physical camera scanning and closed-app delivery on installed devices.


Future milestones include consistent paged snapshots for large ledgers, optimistic concurrency checks, groups, trip scoping and real-time updates. Later work can add attachments, statement exports, reminders, receipt and note import, debt simplification and currency-specific summaries. 

### Account management and first use

Apply migrations in order through `20270113000000_account_lifecycle.sql` **before deploying this client**. Run the migration as the database owner. Existing accounts skip the walkthrough. New users see three illustrated examples, then choose whether to allow notifications. Each supported device with undecided permission gets a first-use prompt. Browser permission requires a tap. On iOS open the installed Home Screen app. Settings remains available for opting in later.

Settings → Delete account requires typing DELETE. The account immediately loses ledger access and registered push endpoints. Sign in and choose **Keep my account** before the server deadline (168 hours), or sign out to keep deletion scheduled. Re-enable notifications after restoration. Offline copies on other devices can remain available until those devices reconnect. After expiry, the purge removes Auth and owned ledger data, detaches shared contacts and retains the other person's copies. Account actions retain opaque actor and subject IDs for audit.

The migration schedules the purge every 15 minutes when pg_cron is available. Verify as database owner before enabling deletion in production.

```sql
select jobid, schedule, active from cron.job where jobname='yarapay-account-purge';
select count(*) as overdue from public.account_states
where status='pending' and purge_after < now() - interval '15 minutes';
```

If pg_cron is unavailable, schedule `select public.purge_expired_accounts();` with a trusted database-owner scheduler. Do not expose that function to clients. Investigate overdue rows and database warnings if a purge fails.

### Administration

Set the **server-only** environment variable `YARAPAY_ADMIN_IDS` to comma-separated Supabase Auth UUIDs for trusted administrators and configure the existing service key. An empty allowlist denies access. Sign in normally and open `/yara-admin` directly. No navigation link is shown. Remove a UUID from the deployment environment and restart to revoke access.

The overview counts accounts, signups, contact records, ledger entries (including mirrored copies), bills and push devices. Accounts supports searching, filtering, inspection, suspension, reactivation and scheduled deletion or recovery. Listed admins cannot be targeted through the panel. Audit log shows the last 200 lifecycle actions. The report excludes passwords, private notes, amounts and push endpoints. It currently loads the whole account directory per refresh. Add server-side pagination for large deployments.

#### Admin controls and reporting

Apply `20270114000000_admin_controls.sql` before releasing the expanded panel. It adds a service-only RPC for clearing push devices, expiring a QR invite, replaying onboarding and deleting a single account immediately. Applying the migration does not remove any users. The API checks the signed-in admin and blocks protected targets. Immediate removal requires typing the target's current YaraPay login (or UUID for an account without a login). The database checks it under lock before permanently deleting the account and logging the action. The seven-day self-service window and scheduled deletion option remain available.

Registration charts count currently registered accounts by local calendar day. The status ring shows active, suspended and pending accounts. Audit search, account history and JSON downloads use the latest 200 lifecycle events. Exported logs contain account UUIDs and should be handled as private data.
