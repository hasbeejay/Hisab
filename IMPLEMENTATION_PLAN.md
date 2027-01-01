# Hisab implementation plan
1. Bootstrap strict Next App Router, Tailwind and shared controls. Use URL paths for every workspace view. (done)
2. Define the Postgres trust boundary with owner policies, composite keys, audit triggers, derived summaries and atomic split writes. (done)
3. Connect Supabase Auth, recovery and profile setup. Separate demo storage from authenticated data. (done)
4. Implement pure minor-unit ledger calculations, contacts, activity, split editor and settlement preview. (done)
5. Compose responsive dashboard, accessible dialogs, themes and installable manifest. (done)
6. Test domain invariants and database isolation, check types, lint and build. (done)
7. Add QR invites, friend connections, shared bills, in-app inbox and profile preferences (theme, font, about). (done)
8. Add Web Push: `push_subscriptions` RLS + `register_push` RPC, VAPID/webhook API routes, preferences toggle/test and service worker push/click handlers. (done in code and tests; live device delivery pending deployment credentials and database webhook)
9. Add offline support: service worker app-shell/static caching with a read-only cached ledger snapshot and offline write guards. (done)
10. Split `components/app.tsx` into navigation, avatar and workspace summary/directory/timeline modules. (done)
11. Add browser end-to-end tests (Playwright mobile/desktop demo + offline PWA) and CI with PostgreSQL 18 SQL suites. (done)
12. Remaining: apply pending migrations to the hosted Supabase project, configure publishable/service-role keys, VAPID keys and the notifications webhook, then verify on real phones (installation, offline launch, closed-app push, live auth/recovery/cross-device sync).
