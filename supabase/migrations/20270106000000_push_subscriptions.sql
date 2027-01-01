-- Web Push subscriptions for installed PWA notifications.
-- A device endpoint belongs to exactly one account at a time. Registering a
-- device for a new account moves it instead of leaking the old account's alerts.
create table if not exists public.push_subscriptions(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references public.profiles(owner_id) on delete cascade,
 endpoint text not null unique check(length(endpoint) between 10 and 2048),
 p256dh text not null check(length(p256dh) between 10 and 500),
 auth text not null check(length(auth) between 4 and 200),
 user_agent varchar(300),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_owner on public.push_subscriptions(owner_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public,anon,authenticated;
grant select,insert,update,delete on public.push_subscriptions to authenticated;
-- The server push routes use the hosted service-role key (bypasses RLS). The
-- hosted project does not grant it public table privileges by default.
grant select,insert,update,delete on public.push_subscriptions to service_role;

drop policy if exists own_push on public.push_subscriptions;
create policy own_push on public.push_subscriptions for all to authenticated
 using(owner_id=(select auth.uid()))
 with check(owner_id=(select auth.uid()));

drop trigger if exists touch on public.push_subscriptions;
create trigger touch before update on public.push_subscriptions
 for each row execute function public.touch();

create or replace function public.register_push(
 p_endpoint text, p_p256dh text, p_auth text, p_agent text default null
) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null or not exists(select from public.profiles where owner_id=me) then
  raise exception 'Create your profile first';
 end if;
 if p_endpoint is null or length(p_endpoint) not between 10 and 2048
 or p_p256dh is null or length(p_p256dh) not between 10 and 500
 or p_auth is null or length(p_auth) not between 4 and 200 then
  raise exception 'Invalid push subscription';
 end if;
 delete from public.push_subscriptions where endpoint=p_endpoint and owner_id<>me;
 insert into public.push_subscriptions(owner_id,endpoint,p256dh,auth,user_agent)
 values(me,p_endpoint,p_p256dh,p_auth,left(coalesce(p_agent,''),300))
 on conflict(endpoint) do update
 set owner_id=excluded.owner_id,p256dh=excluded.p256dh,auth=excluded.auth,
   user_agent=excluded.user_agent,updated_at=now();
end $$;
revoke all on function public.register_push(text,text,text,text) from public,anon;
grant execute on function public.register_push(text,text,text,text) to authenticated;

-- The push sender uses the service role, which bypasses RLS. Clients can never
-- read another account's subscription and never receive the service key.
