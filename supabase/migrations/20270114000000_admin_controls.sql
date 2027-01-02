-- Both scheduled and manual removal must detach the peer before sync triggers run.
create function public.remove_ledger_owner(subject_id uuid, actor_id uuid, event_name text)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.contacts set linked_user_id=null where linked_user_id=subject_id
   or (owner_id=subject_id and linked_user_id is not null);
 delete from public.transactions where owner_id=subject_id;
 delete from public.expenses where owner_id=subject_id;
 delete from auth.users where id=subject_id;
 if not found then raise exception 'Unknown account'; end if;
 insert into public.account_events(actor,subject,action) values(actor_id,subject_id,event_name);
end $$;
revoke all on function public.remove_ledger_owner(uuid,uuid,text) from public,anon,authenticated,service_role;

create or replace function public.purge_expired_accounts() returns void language plpgsql security definer set search_path='' as $$
declare uid uuid;
begin
 for uid in select owner_id from public.account_states where status='pending' and purge_after<=now() for update skip locked loop
 begin
   perform public.remove_ledger_owner(uid,uid,'purged');
 exception when others then raise warning 'Account purge failed for % (%)',uid,sqlstate;
 end;
 end loop;
end $$;

create function public.admin_control(administrator uuid,target uuid,operation text,confirmation text default null)
returns void language plpgsql security definer set search_path='' as $$
declare expected text;
begin
 if administrator=target or not exists(select from public.account_states where owner_id=administrator and status='active')
 then raise exception 'Forbidden'; end if;
 select coalesce(nullif(replace(u.email,'@accounts.hisab.invalid','@yarapay'),''),u.id::text)
 into strict expected from auth.users u join public.account_states s on s.owner_id=u.id
 where u.id=target for update of s,u;
 if operation='remove' then
   if confirmation is distinct from expected then raise exception 'Confirmation mismatch'; end if;
   perform public.remove_ledger_owner(target,administrator,'remove');
   return;
 elsif operation='clear_push' then delete from public.push_subscriptions where owner_id=target;
 elsif operation='revoke_qr' then delete from public.qr_invites where owner_id=target;
 elsif operation='restart_tour' then update public.account_states set tour_pending=true where owner_id=target;
 else raise exception 'Unknown operation'; end if;
 insert into public.account_events(actor,subject,action) values(administrator,target,operation);
end $$;
revoke all on function public.admin_control(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.admin_control(uuid,uuid,text,text) to service_role;
