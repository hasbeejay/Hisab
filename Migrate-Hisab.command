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
echo "Hisab initial setup for $PGUSER on $PGHOST"
echo "Enter the rotated database password at the PostgreSQL prompt."
psql -X -W -v ON_ERROR_STOP=1 --single-transaction -f - <<'SQL'
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$
begin
 if to_regclass('auth.users') is null then raise exception 'Supabase Auth missing'; end if;
 if exists(select from pg_class where relnamespace='public'::regnamespace
   and relname in ('profiles','contacts','categories','expenses','expense_participants','transactions','transaction_audit_logs','friendships','notifications','paid_entries','contact_balances','dashboard'))
 then raise exception 'Existing objects found. Review the schema before migrating.'; end if;
end $$;
\i supabase/migrations/20270101000000_hisab.sql
\i supabase/migrations/20270102000000_friends.sql
\i supabase/migrations/20270103000000_paid_archive.sql
\i supabase/migrations/20270104000000_settlement_details.sql
\i supabase/migrations/20270105000000_qr_preferences.sql
\i supabase/migrations/20270106000000_push_subscriptions.sql
do $$
begin
 if (select count(*) from pg_class where relnamespace='public'::regnamespace and relrowsecurity
   and relname in ('profiles','contacts','categories','expenses','expense_participants','transactions','transaction_audit_logs','friendships','notifications','paid_entries','qr_invites','push_subscriptions')) <> 12
 or to_regprocedure('public.qr_friend(text,uuid)') is null
 or to_regprocedure('public.register_push(text,text,text,text)') is null
 or to_regprocedure('public.ledger_action(uuid,uuid,text,bigint,bigint,text,text,date)') is null
 or to_regprocedure('public.friend_action(text,uuid)') is null
 or to_regprocedure('public.write_expense(text,jsonb,jsonb)') is null
 then raise exception 'Hisab verification failed'; end if;
end $$;
SQL
echo "All migrations committed. Set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local."
