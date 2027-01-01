#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/local/lib/postgresql18/bin:$PATH"
while IFS='=' read -r key value; do
  case "$key" in
    PGHOST|PGPORT|PGDATABASE|PGUSER) export "$key=$value" ;;
  esac
done < .env.migration
: "${PGHOST:?}" "${PGUSER:?}" "${PGPORT:?}" "${PGDATABASE:?}"
export PGCONNECT_TIMEOUT=10 PGSSLMODE=verify-full PGSSLROOTCERT="${PGSSLROOTCERT:-system}"
echo "Apply pending Hisab migrations for $PGUSER on $PGHOST"
echo "Enter your current database password at the PostgreSQL prompt."
psql -X -W -v ON_ERROR_STOP=1 --single-transaction -f - <<'SQL'
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
 if to_regclass('public.profiles') is null then
   raise exception 'Base schema missing. Run Migrate-Hisab.command on a fresh project first.';
 end if;
end $$;

select (
  exists(select 1 from information_schema.columns
    where table_schema='public' and table_name='profiles' and column_name='font')
  and to_regclass('public.qr_invites') is not null
  and to_regprocedure('public.qr_friend(text,uuid)') is not null
) as qr_applied \gset
\if :qr_applied
\echo '20270105000000_qr_preferences already applied'
\else
\echo 'Applying 20270105000000_qr_preferences.sql'
\i supabase/migrations/20270105000000_qr_preferences.sql
\endif

\echo 'Applying 20270106000000_push_subscriptions.sql'
\i supabase/migrations/20270106000000_push_subscriptions.sql

do $$
begin
 if to_regprocedure('public.qr_friend(text,uuid)') is null
 or to_regprocedure('public.register_push(text,text,text,text)') is null
 or to_regclass('public.push_subscriptions') is null then
   raise exception 'Hisab update verification failed';
 end if;
end $$;
SQL
echo "Pending migrations applied and verified."
echo "Next: deploy the app with SUPABASE_SERVICE_ROLE_KEY, VAPID keys and PUSH_WEBHOOK_SECRET,"
echo "then add a Supabase Database Webhook on notifications INSERT pointing to /api/push/notify."
