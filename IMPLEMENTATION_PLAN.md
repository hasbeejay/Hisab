# Hisab implementation plan
1. Bootstrap strict Next App Router, Tailwind and shared controls. Use URL paths for every workspace view.
2. Define the Postgres trust boundary with owner policies, composite keys, audit triggers, derived summaries and atomic split writes.
3. Connect Supabase Auth, recovery and profile setup. Separate demo storage from authenticated data.
4. Implement pure minor-unit ledger calculations, contacts, activity, split editor and settlement preview.
5. Compose responsive dashboard, accessible dialogs, themes and installable manifest.
6. Test domain invariants and database isolation, check types, lint and build. Document deployment and verification gaps.
