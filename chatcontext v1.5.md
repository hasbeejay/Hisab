# YaraPay v1.5.0 handoff

## Release

- Production is https://yarapay.vercel.app on Vercel. Netlify is disabled.
- [Deployment details](https://vercel.com/hasbeejayleo-7894s-projects/yarapay/7MSxjdt9jULuxhkZ2CEuM4eacXzg)
- Deployed from the local working tree based on commit `7d4639f`. The launch screen, profile-only contact controls, contact removal and About updates were included as local changes. The owner handles Git commits. Deploy only on explicit request.
- Settings → About YaraPay shows the package version and icon links for [hasbeejay on GitHub](https://github.com/hasbeejay) and [LinkedIn](https://www.linkedin.com/in/hasbeejay/).

## Product and conventions

YaraPay is an installable mobile-first personal ledger. It records payments without moving money. PKR is the default. Use integer minor units. Positive ledger balances mean receivables shown in green. Negative balances mean payables shown in red. Display unsigned amounts. Keep Home limited to the two totals and people balances. Preserve existing transaction options unless explicitly requested.

- Profile contains private contact creation, QR pairing, friend requests, profile edits and photo management. People contains searchable active and archived ledgers.
- At the bottom of a ledger, delete an empty private contact, archive or restore one with history, or disconnect a linked friend. Disconnecting preserves both histories. These actions do not delete an authentication account.
- Settings includes appearance, notifications, device-only privacy and motion preferences, installation and sign-out. The logo animates once per page load. The PWA supports cached reads and reviewable offline transaction drafts.

## Engineering

Next.js App Router with TypeScript, Supabase Auth and PostgreSQL RLS, deployed using Node 24. The root layout owns the splash and persistent client router. Internal links use the History API. See components/app.tsx, components/screen-link.tsx, components/contact-actions.tsx, lib/data.ts and lib/ledger.ts. The service worker uses cache hisab-v12.

The hosted database has migrations through `20270110000000_delete_private_contacts.sql`. Verified the restrictive owner-only, unlinked-contact delete policy and authenticated DELETE grant. Foreign keys preserve contacts referenced by transactions or bills.

Push uses a signed notification ID sent by pg_net to /api/push/notify. Supabase Vault holds yarapay_push_origin and yarapay_push_webhook. Avoid a duplicate dashboard webhook. The seven app environment variable names are in .env.example. Keep actual values out of Git and chat.

## Checks and follow-up

- Before the final About update, 49 browser tests, 20 unit tests and seven disposable PostgreSQL suites passed. The production launch animation was tested with regular and reduced motion. Browser ledger tests use simulated accounts.
- Run npm test, npm run typecheck, npm run lint, npm run test:e2e and npm run build. Run SQL suites only against a disposable database. See README.md for details.
- Verify installed-device push between two real accounts, especially after switching domains. Reinstall from Vercel and enable notifications on each phone. Confirm recovery redirects for legacy email accounts.
- Rotate the database password and Supabase secret key previously shared in chat. Update local and production settings securely, redeploy with approval and revoke the old key.
