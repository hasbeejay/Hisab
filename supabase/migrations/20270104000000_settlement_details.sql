-- Small private thumbnails are stored with their owner. Preserve existing HTTPS avatars.
alter table public.profiles drop constraint profiles_avatar_check, add constraint profiles_avatar_check
 check(avatar is null or avatar ~ '^https://.{1,500}$' or (length(avatar)<=120000 and avatar ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'));
alter table public.contacts drop constraint contacts_avatar_check, add constraint contacts_avatar_check
 check(avatar is null or avatar ~ '^https://.{1,500}$' or (length(avatar)<=120000 and avatar ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'));

alter table public.notifications add column details jsonb;
alter table public.transactions add column bank varchar(80);

-- Same ordering and offset rules as lib/ledger.ts. Recipient's perspective.
create function public.debt_sides(account uuid, person uuid, skip_id uuid default null)
returns table(you_owe bigint,they_owe bigint)
language plpgsql stable security invoker set search_path='' as $$
declare e record; net bigint;
begin
 you_owe:=0;they_owe:=0;
 for e in select kind,amount,delta from public.transactions where owner_id=account
   and contact_id=person and id is distinct from skip_id order by day,created_at,id loop
  if e.kind='received' then they_owe:=they_owe-e.amount;
  elsif e.kind='repaid' then you_owe:=you_owe-e.amount;
  elsif e.delta>0 then they_owe:=they_owe+e.amount;
  else you_owe:=you_owe+e.amount;
  end if;
  net:=they_owe-you_owe;
  if you_owe<0 or they_owe<0 or (net=0 and e.kind in ('received','repaid')) then
   they_owe:=greatest(0,net);you_owe:=greatest(0,-net);
  end if;
 end loop;
 return next;
end $$;
revoke all on function public.debt_sides(uuid,uuid,uuid) from public,anon,authenticated;

-- One idempotent action. A request only writes to the recipient inbox.
create function public.ledger_action(action_id uuid, person uuid, operation text,
 value_minor bigint, expected_net bigint, note text, bank_name text, entry_day date)
returns void language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); peer uuid; dest uuid; actor text; cur text; s record; net bigint;
begin
 if me is null or action_id is null or operation is null or operation not in ('request','received','repaid')
 or value_minor is null or value_minor<=0 or length(note)>350 or length(bank_name)>80 then raise exception 'Invalid action';end if;
 select linked_user_id into peer from public.contacts where id=person and owner_id=me;
 if not found then raise exception 'Contact unavailable';end if;
 select name,currency into strict actor,cur from public.profiles where owner_id=me;
 select id into dest from public.contacts where owner_id=peer and linked_user_id=me;
 perform 1 from public.contacts where id in(person,dest) order by id for update;
 if not exists(select from public.contacts where id=person and owner_id=me and linked_user_id is not distinct from peer)
 then raise exception 'Connection changed. Refresh the ledger.'; end if;
 if exists(select from public.transactions where id=action_id and owner_id=me) or
 exists(select from public.notifications where id=action_id and contact_id=dest) then return;end if;
 select * into s from public.debt_sides(me,person);
 net:=s.they_owe-s.you_owe;
 if net is distinct from expected_net or value_minor>abs(net) or (operation='repaid')<>(net<0)
 then raise exception 'Balance changed or amount exceeds the balance. Refresh the ledger.';end if;
 if operation='request' then
  if dest is null then raise exception 'Connect as friends to send a request.';end if;
  insert into public.notifications(id,owner_id,actor_name,event,contact_id,amount,currency,details)
  values(action_id,peer,actor,'requested payment',dest,value_minor,cur,
    jsonb_build_object('type','request','you_owe',s.they_owe,'they_owe',s.you_owe,'remaining',-net,'note',note));
 else
  insert into public.transactions(id,owner_id,contact_id,kind,currency,amount,category,day,description,bank)
  values(action_id,me,person,operation,cur,value_minor,'Repayment',entry_day,coalesce(note,''),nullif(trim(bank_name),''));
 end if;
end $$;
revoke all on function public.ledger_action(uuid,uuid,text,bigint,bigint,text,text,date) from public,anon;
grant execute on function public.ledger_action(uuid,uuid,text,bigint,bigint,text,text,date) to authenticated;

create or replace function public.sync_friend_entry() returns trigger language plpgsql security definer set search_path='' as $$
declare
 r public.transactions; mirrored public.transactions; peer uuid; destination uuid; actor text;
 opposite text; action text; snapshot record; info jsonb;
begin
 if tg_op='DELETE' then r:=old; else r:=new; end if;
 if r.origin is not null then return null; end if;
 select name into actor from public.profiles where owner_id=r.owner_id;
 if not found then return null; end if;
 if tg_op='DELETE' or (tg_op='UPDATE' and old.contact_id<>new.contact_id) then
   delete from public.transactions t using public.contacts c
   where t.origin=old.sync_key and c.id=t.contact_id and c.linked_user_id=old.owner_id
   returning t.* into mirrored;
   if found then
     insert into public.notifications(owner_id,actor_name,event,contact_id,kind,amount,currency,delta)
     values(mirrored.owner_id,actor,'removed',mirrored.contact_id,mirrored.kind,mirrored.amount,mirrored.currency,-mirrored.delta);
   end if;
   if tg_op='DELETE' then return null; end if;
 end if;
 select linked_user_id into peer from public.contacts where id=r.contact_id and owner_id=r.owner_id for share;
 if peer is null then return null; end if;
 select id into strict destination from public.contacts where owner_id=peer and linked_user_id=r.owner_id for share;
 opposite:=case r.kind when 'lent' then 'borrowed' when 'borrowed' then 'lent'
   when 'paid' then 'covered' when 'covered' then 'paid' when 'received' then 'repaid'
   when 'repaid' then 'received' else 'share' end;
 action:='added';
 if tg_op='UPDATE' and old.contact_id=new.contact_id then
   update public.transactions set kind=opposite,direction=-r.direction,day=r.day,category=r.category,
   description=r.description,amount=r.amount where origin=r.sync_key and owner_id=peer and contact_id=destination returning * into strict mirrored;
   action:='updated';
 else
   insert into public.transactions(owner_id,contact_id,kind,direction,amount,currency,day,category,description,origin,created_at,bank)
   values(peer,destination,opposite,-r.direction,r.amount,r.currency,r.day,r.category,r.description,r.sync_key,r.created_at,r.bank)
   returning * into mirrored;
 end if;
 if opposite in ('received','repaid') then
   select * into snapshot from public.debt_sides(peer,destination,mirrored.id);
   if action='added' then action:=case when opposite='received' then 'reported a payment' else 'recorded money received' end;end if;
   info:=jsonb_build_object('type','payment','you_owe',snapshot.you_owe,'they_owe',snapshot.they_owe,
    'remaining',snapshot.they_owe-snapshot.you_owe+mirrored.delta,'bank',r.bank,'note',r.description,'transaction_id',mirrored.id);
 end if;
 insert into public.notifications(owner_id,actor_name,event,contact_id,kind,amount,currency,delta,details)
 values(peer,actor,action,destination,opposite,r.amount,r.currency,mirrored.delta,info);
 return null;
end $$;
