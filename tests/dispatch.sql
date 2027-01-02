-- Disposable PostgreSQL only. Stub pg_net and Vault to verify the outbound contract.
begin;
create schema vault;
create schema net;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create table vault.decrypted_secrets(name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('yarapay_push_webhook','test-token');
create table net.calls(headers jsonb, body jsonb);
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer)
returns bigint language plpgsql as $$
begin
 if url <> 'https://example.org/api/push/notify' then raise exception 'Wrong origin'; end if;
 insert into net.calls values(headers,body);
 return 1;
end $$;
do $$
declare person uuid:=gen_random_uuid(); entry uuid:=gen_random_uuid(); payload text; signature text;
begin
 insert into auth.users values(person);
 insert into public.profiles(owner_id,name) values(person,'Test');
 insert into public.notifications(owner_id,actor_name,event) values(person,'Friend','no origin');
 insert into vault.decrypted_secrets values ('yarapay_push_origin','https://example.org');
 insert into public.notifications(id,owner_id,actor_name,event) values(entry,person,'Friend','lent you money');
 update public.notifications set seen=true where id=entry;
 insert into public.notifications(owner_id,actor_name,event,seen) values(person,'Friend','seen',true);
 insert into public.notifications(owner_id,actor_name,event,details) values(person,'Friend','sent','{"sent":true}');
 select body->>'payload',headers->>'X-YaraPay-Signature' into strict payload, signature from net.calls;
 if split_part(payload,':',1) is distinct from entry::text or
    signature is distinct from encode(extensions.hmac(payload,'test-token','sha256'),'hex') or
    exists(select from net.calls where headers ? 'Authorization' or body ? 'record') then
   raise exception 'Invalid signed notification';
 end if;
end $$;
rollback;
