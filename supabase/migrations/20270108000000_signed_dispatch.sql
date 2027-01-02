-- Queue only a short-lived signed identifier. No ledger data or reusable token in pg_net.
grant select (id,owner_id,actor_name,event,amount,currency,details,seen) on public.notifications to service_role;
create or replace function public.dispatch_notification() returns trigger
language plpgsql security definer set search_path='' as $$
declare token text; payload text;
begin
 if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then return null; end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='yarapay_push_webhook';
 if nullif(token,'') is null then return null; end if;
 payload:=new.id::text||':'||floor(extract(epoch from clock_timestamp()))::bigint::text;
 perform net.http_post(
   url:='https://yarapay.netlify.app/api/push/notify',
   headers:=jsonb_build_object('Content-Type','application/json',
     'X-YaraPay-Signature',encode(extensions.hmac(payload,token,'sha256'),'hex')),
   body:=jsonb_build_object('payload',payload),
   timeout_milliseconds:=15000);
 return null;
exception when others then
 raise warning 'Push queue failed for % (%)',new.id,sqlstate;
 return null;
end $$;
revoke all on function public.dispatch_notification() from public, anon, authenticated;
drop trigger if exists yarapay_push on public.notifications;
create trigger yarapay_push after insert on public.notifications
for each row when (not new.seen and (new.details->>'sent') is distinct from 'true')
execute function public.dispatch_notification();
