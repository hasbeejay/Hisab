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
     values(mirrored.owner_id,actor,'removed a transaction',mirrored.contact_id,mirrored.kind,mirrored.amount,mirrored.currency,-mirrored.delta);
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
 select * into snapshot from public.debt_sides(peer,destination,mirrored.id);
 if action='updated' then action:='updated a transaction'; end if;
 if opposite in ('received','repaid') then
   if action='added' then action:=case when opposite='received' then 'reported a payment' else 'recorded money received' end;end if;
   info:=jsonb_build_object('type','payment','you_owe',snapshot.you_owe,'they_owe',snapshot.they_owe,
    'remaining',snapshot.they_owe-snapshot.you_owe+mirrored.delta,'bank',r.bank,'note',r.description,'transaction_id',mirrored.id);
 else
   if action='added' then
     action:=case r.kind when 'lent' then 'lent you money' when 'borrowed' then 'borrowed from you'
       when 'paid' then 'paid for you' when 'covered' then 'recorded a payment you covered'
       else 'split a bill with you' end;
   end if;
   info:=jsonb_build_object('type','transaction','you_owe',snapshot.you_owe,'they_owe',snapshot.they_owe,
     'remaining',snapshot.they_owe-snapshot.you_owe+mirrored.delta,'note',r.description,'transaction_id',mirrored.id);
 end if;
 insert into public.notifications(owner_id,actor_name,event,contact_id,kind,amount,currency,delta,details)
 values(peer,actor,action,destination,opposite,r.amount,r.currency,mirrored.delta,info);
 return null;
end $$;

-- Supabase sends queued requests after commit. Plain PostgreSQL runs without push.
do $$
begin
 if exists(select from pg_available_extensions where name='pg_net') then
   create extension if not exists pg_net;
 end if;
end $$;

