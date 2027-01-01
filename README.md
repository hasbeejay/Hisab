# Hisab

Every rupee accounted for.

Hisab tracks personal loans, payments on behalf of others, shared bills and repayments. It does not move funds.

## Try the demo

Open [Hisab-demo.html](./Hisab-demo.html) directly in a modern browser with session storage enabled. This standalone snapshot bundles cached React 18 and Lucide, uses browser form validation and includes no Supabase connection or authentication. It is separate from the Next build. Use fictional data only. The sample ledger starts with Rs. 28,500 receivable and Rs. 8,200 payable. Use settings to reset it. If your browser blocks storage for local files, use the Next demo below.

The Next app also has an isolated /demo route that uses the normal editors with Zod validation. Demo changes use sessionStorage in the current tab. No sample data is written to Supabase.

## Install on a phone

Deploy the production Next build over HTTPS with Supabase configured. Share the site URL. The HTML preview is a layout demo only. The installable version is the deployed site.

- Tap **Install Hisab** on the landing page, at the end of Overview or in Profile. The app uses the browser install prompt when available and shows manual steps otherwise.
- [iPhone instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios) use Safari → Share → Add to Home Screen → Open as Web App → Add.
- [Android instructions](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en) use Chrome → Menu → Add to Home screen → Install.
- Launch from the icon. Sign in if prompted. Returning sessions start at Overview. The offline help page becomes available after the service worker installs online. Live balances, changes and notifications require a connection.

Before rollout check the installed app on Android and iOS at small and large text sizes, in landscape, and with the keyboard open during custom splits. Check bottom navigation, screen cutouts, session persistence, sign-out, offline launch and reconnection. Automated tests cover the manifest, PNG dimensions and simulated service worker requests. Device installation and visual checks remain pending.

## Development

Use Node 24 and npm. From the project root run

```sh
npm install
cp .env.example .env.local
npm run dev
```

Visit http://localhost:3000 or http://localhost:3000/demo. The landing page and demo can run with blank environment values. The first connected install must resolve stable npm tags for Next, React, React DOM, eslint-config-next and the listed package ranges. Check compatibility with npm ls, commit the generated package-lock.json after verification, then use npm ci for deployments. No dependency lock was generated in the offline workspace.

## Supabase

1. Create a dedicated Supabase project with PostgreSQL 15 or newer. Apply both SQL files in supabase/migrations in timestamp order, once each via the SQL editor or link the project with the Supabase CLI and run supabase db push. The migration expects the standard public and auth schemas and authenticated and anon roles.
2. Enable email/password authentication. Set the site URL to your application origin. Allow the exact /onboarding and /reset redirect URLs on localhost and the deployed origin. Check confirmation and recovery email delivery.
3. Copy the project URL into NEXT_PUBLIC_SUPABASE_URL and the publishable key into NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Restart Next after changing these values. Never provide a service-role key to this application.
4. Register, follow the email confirmation if enabled, and complete your profile. Names, contact details and avatar HTTPS URLs are optional except for display names. Remote avatar hosts can receive browser requests.
5. Add a person, enter a loan and open their ledger to preview a settlement. Use Expenses or Split bill to divide a bill. On mobile use Activity for Split bill or Profile for the bill list.

## Friends and notifications

For an existing Hisab database, apply only the new 20270102000000_friends.sql migration before deploying the updated client. The standalone demo remains single-user.

1. Register two accounts at /register in separate browser profiles. Complete onboarding using the same currency. Each account gets a random friend code.
2. In People, open Friends & requests, copy your code and give it privately to your friend. They paste it in People and send a request. Accept from People or the bell. You can decline or cancel pending requests.
3. Choose the new contact marked Friend. Existing private ledgers remain separate. Record money lent, repayments or a shared bill once. Both accounts see opposite entries automatically. This records an obligation and does not transfer funds. Acceptance enables automatic future entries without per-entry review.
4. For example, pay a Rs. 2,400 dinner bill split equally with one connected friend. They see their Rs. 1,200 share in the inbox and ledger. A friend sees the date, category, amount and description on their own entry. Other participants and private contact fields stay private. If another person paid, only your share with the payer is recorded. No entries are created between third parties.
5. The author edits or removes the original entry. Bill changes replace generated entries, so the recipient may see removal and addition notices. Repayments can originate on either account. Disconnect in People to archive both ledgers and stop future synchronization. Archiving a contact alone does not disconnect friends.

The database trigger writes the matching entry and inbox record in the same transaction. The bell checks for new records every 12 seconds while visible and on focus. Notifications persist until read and remain in the inbox thereafter. No push, email or operating-system notifications are sent. For deployment, run tests/friends.sql on a disposable project and verify delivery with two browser sessions. The friend migration and live notification path have not been executed in this workspace.

## Architecture and behavior

- app/[[...path]] routes the landing page, login, register, recover, reset, onboarding, overview, people, people/:id, transactions, expenses, profile and settings, plus the /demo prefix. The route shell is public. The client verifies the Supabase user before loading account data. PostgreSQL enforces access independently using RLS, column grants, composite foreign keys and authenticated RPC checks. The Supabase browser client maintains sessions and handles confirmation and recovery redirects.
- components contains the workspace, auth forms, shared editor and a locally adapted shadcn button. Tailwind and CSS variables provide responsive light and dark themes. The manifest and service worker support installation and a connection-loss message. Ledger reads and writes require connectivity. The worker caches only public icons and an offline help page.
- lib/data.ts separates browser demo storage and Supabase access. The app reads all pages of the current ledger, derives balances and refreshes after saving. Request guards and stable UUIDs prevent repeated submissions of a new entry within an editor session. If connectivity fails during a save, refresh and inspect the ledger before retrying.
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
```

The domain tests use Node's built-in TypeScript stripping and run without npm dependencies. For integration coverage apply the migration to a disposable local Supabase instance, then use a database administrator connection capable of switching roles.

```sh
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/integration.sql
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/friends.sql
```

The SQL script creates temporary test users inside a rolled-back transaction, switches JWT subjects, and checks persistence, audit history, dashboard totals, invalid split rollback and owner isolation. Never run test fixtures on production.

Before release, verify two separate accounts, email confirmation and recovery, logout and browser back navigation, contact archiving, shared bill edits and deletions, currency locking, mobile keyboard usability and PWA installation. Check a Rs. 2,400 bill shared by you and three contacts. When you pay, each contact should owe Rs. 600 and receivables should increase by Rs. 1,800.

## Deployment and remaining work

Import the project root into Vercel using the Next.js preset. Set the two public variables for each environment before building, apply migrations to the corresponding database and configure exact auth redirects. Use HTTPS. Keep preview data separate from production.

This implementation has passed the local domain suite and a limited render and demo-storage smoke check with temporary dependency substitutes. Registry DNS failure prevented installing the requested stack. Full framework type checking, lint, production build, browser verification, SQL execution and live authentication remain release gates.

Future milestones include consistent paged snapshots for large ledgers, optimistic concurrency checks, groups, trip scoping and real-time updates. Later work can add attachments, statement exports, reminders, receipt and note import, debt simplification and currency-specific summaries. 
