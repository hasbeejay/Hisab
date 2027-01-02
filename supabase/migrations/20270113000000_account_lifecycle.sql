create table public.account_states(
 owner_id uuid primary key references auth.users on delete cascade,
 status text not null default 'active' check(status in ('active','pending','suspended')),
 purge_after timestamptz, tour_pending boolean not null default true,
 check((status='pending')=(purge_after is not null)));
create index account_due on public.account_states(purge_after) where status='pending';
create table public.account_events(
 id bigint generated always as identity primary key,actor uuid not null, subject uuid not null,
 action text not null, created_at timestamptz not null default now());
alter table public.account_states enable row level security;
alter table public.account_events enable row level security;
revoke all on public.account_states,public.account_events from public,anon,authenticated;
grant select on public.account_states to authenticated,service_role;
create policy personal_state on public.account_states for select to authenticated using(owner_id=auth.uid());
insert into public.account_states(owner_id,tour_pending) select id,false from auth.users;
create function public.init_account() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.account_states(owner_id) values(new.id); return new; end $$;
create trigger init_account after insert on auth.users for each row execute function public.init_account();

create function public.account_active() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.account_states where owner_id=auth.uid() and status='active')
$$;
revoke all on function public.account_active() from public,anon;
grant execute on function public.account_active() to authenticated;
do $$
declare t text; f record; guarded text;
begin
 foreach t in array array['profiles','contacts','transactions','transaction_audit_logs','expenses','expense_participants','friendships','notifications','qr_invites','push_subscriptions','paid_entries'] loop
 execute format('create policy active_only on public.%I as restrictive for all to authenticated using ((select public.account_active())) with check ((select public.account_active()))',t);
 end loop;
 -- Keep existing RPC signatures, grants and bodies, including named PostgREST arguments.
 for f in select pg_get_functiondef(oid) as src from pg_proc where pronamespace='public'::regnamespace
 and proname in ('write_expense','friend_action','mark_paid','ledger_action','qr_friend','register_push','request_by_handle') loop
 guarded:=regexp_replace(f.src,'\mbegin\M','begin if not public.account_active() then raise exception ''Account unavailable''; end if;', 'i');
 if guarded=f.src then raise exception 'Missing RPC guard'; end if;
 execute guarded;
 end loop;
end $$;

create function public.change_account(operation text, target uuid default null, administrator uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); s public.account_states;
begin
 if who is not null then
   if target is not null or administrator is not null then raise exception 'Forbidden'; end if;
   target:=who;
 elsif current_setting('role') <> 'service_role' or administrator is null or not exists(select from public.account_states where owner_id=administrator and status='active')
 or administrator=target then raise exception 'Forbidden';
 end if;
 select * into strict s from public.account_states where owner_id=target for update;
 if operation='tour' and who is not null and s.status='active' then
   update public.account_states set tour_pending=false where owner_id=target; return;
 elsif operation='delete' and s.status='active' then
   update public.account_states set status='pending',purge_after=clock_timestamp()+interval '168 hours' where owner_id=target;
 elsif operation='restore' and s.status='pending' and s.purge_after>clock_timestamp() then
   update public.account_states set status='active',purge_after=null where owner_id=target;
 elsif administrator is not null and operation='suspend' and s.status='active' then
   update public.account_states set status='suspended' where owner_id=target;
 elsif administrator is not null and operation='resume' and s.status='suspended' then
   update public.account_states set status='active' where owner_id=target;
 else raise exception 'This action is no longer available'; end if;
 delete from public.push_subscriptions where owner_id=target;
 delete from public.qr_invites where owner_id=target;
 insert into public.account_events(actor,subject,action) values(coalesce(who,administrator),target,operation);
end $$;
revoke all on function public.change_account(text,uuid,uuid) from public,anon;
grant execute on function public.change_account(text,uuid,uuid) to authenticated,service_role;

create function public.purge_expired_accounts() returns void language plpgsql security definer set search_path='' as $$
declare uid uuid;
begin
 for uid in select owner_id from public.account_states where status='pending' and purge_after<=now() for update skip locked loop
 begin
   update public.contacts set linked_user_id=null where linked_user_id=uid or (owner_id=uid and linked_user_id is not null);
   delete from public.transactions where owner_id=uid;
   delete from public.expenses where owner_id=uid;
   delete from auth.users where id=uid;
   insert into public.account_events(actor,subject,action) values(uid,uid,'purged');
 exception when others then raise warning 'Account purge failed for % (%)',uid,sqlstate;
 end;
 end loop;
end $$;
revoke all on function public.purge_expired_accounts() from public,anon,authenticated,service_role;
do $$ begin
 if exists(select from pg_available_extensions where name='pg_cron') then
 create extension if not exists pg_cron;
 perform cron.schedule('yarapay-account-purge','*/15 * * * *','select public.purge_expired_accounts()');
 end if;
end $$;

-- No financial amounts, contact names, subscription endpoints or Auth secrets leave the database.
create function public.admin_report() returns jsonb stable language sql security definer set search_path='' as $$
select jsonb_build_object(
 'users',coalesce((select jsonb_agg(jsonb_build_object(
 'id',u.id,'name',p.name,'login',replace(u.email,'@accounts.hisab.invalid','@yarapay'),
 'joined',to_jsonb(u)->>'created_at','last',to_jsonb(u)->>'last_sign_in_at',
 'currency',p.currency,'status',s.status,'deadline',s.purge_after,
 'contacts',(select count(*) from public.contacts where owner_id=u.id),
 'entries',(select count(*) from public.transactions where owner_id=u.id),
 'bills',(select count(*) from public.expenses where owner_id=u.id),
 'devices',(select count(*) from public.push_subscriptions where owner_id=u.id),
 'friends',(select count(*) from public.contacts where owner_id=u.id and linked_user_id is not null)
 ) order by to_jsonb(u)->>'created_at' desc) from auth.users u join public.account_states s on s.owner_id=u.id left join public.profiles p on p.owner_id=u.id),'[]'),
 'events',coalesce((select jsonb_agg(e) from (select * from public.account_events order by id desc limit 200)e),'[]'))
$$;
revoke all on function public.admin_report() from public,anon,authenticated;
grant execute on function public.admin_report() to service_role;
