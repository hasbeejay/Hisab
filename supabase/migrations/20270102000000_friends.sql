-- Codes are shared explicitly. No directory of email addresses or profiles.
alter table public.profiles add column friend_code uuid not null unique default gen_random_uuid();
create unique index one_friend on public.contacts(owner_id,linked_user_id) where linked_user_id is not null;
create table public.friendships(
 id uuid primary key default gen_random_uuid(),
 sender uuid not null references public.profiles on delete cascade,
 recipient uuid not null references public.profiles on delete cascade,
 sender_name text not null,recipient_name text not null,
 accepted boolean not null default false,
 created_at timestamptz not null default now(),check(sender<>recipient)
);
create unique index one_pair on public.friendships(least(sender,recipient),greatest(sender,recipient));
create index on public.friendships(recipient);
create index on public.friendships(sender);
create table public.notifications(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles on delete cascade,
 actor_name text not null, event text not null,
 contact_id uuid, kind text, amount bigint,currency text,delta bigint,
 seen boolean not null default false,created_at timestamptz not null default clock_timestamp(),
 foreign key(owner_id,contact_id) references public.contacts(owner_id,id) on delete cascade
);
create index on public.notifications(owner_id,created_at desc);
alter table public.notifications enable row level security;
alter table public.friendships enable row level security;
revoke all on public.friendships,public.notifications from public,anon,authenticated;
grant select on public.friendships,public.notifications to authenticated;
grant update(seen) on public.notifications to authenticated;
create policy members on public.friendships for select to authenticated using(auth.uid() in (sender,recipient));
create policy inbox on public.notifications for select to authenticated using(owner_id=auth.uid());
create policy mark_read on public.notifications for update to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());

create function public.friend_action(operation text, target uuid) returns void
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); peer uuid; mine public.profiles; theirs public.profiles;
 f public.friendships; link uuid; message text;
begin
 if me is null then raise exception 'Sign in first'; end if;
 if operation='request' then
   select owner_id into peer from public.profiles where friend_code=target;
   if peer is null or peer=me then raise exception 'Enter another user’s friend code'; end if;
 else
   select * into f from public.friendships where id=target and me in (sender,recipient) for update;
   if not found then raise exception 'Request unavailable'; end if;
   peer:=case when me=f.sender then f.recipient else f.sender end;
 end if;
 perform 1 from public.profiles where owner_id in (me,peer) order by owner_id for update;
 select * into strict mine from public.profiles where owner_id=me;
 select * into strict theirs from public.profiles where owner_id=peer;
 if operation in ('request','accept') and mine.currency<>theirs.currency then
   raise exception 'Friends must use the same ledger currency';
 end if;
 if operation='request' then
   insert into public.friendships(sender,recipient,sender_name,recipient_name)
   values(me,peer,mine.name,theirs.name) on conflict do nothing;
   if not found then raise exception 'Already connected or a request is pending'; end if;
   message:='sent a friend request';
 elsif operation='accept' and me=f.recipient and not f.accepted then
   update public.friendships set accepted=true where id=f.id;
   insert into public.contacts(owner_id,linked_user_id,name) values(me,peer,theirs.name);
   insert into public.contacts(owner_id,linked_user_id,name) values(peer,me,mine.name) returning id into link;
   message:='accepted your friend request';
 elsif operation='remove' then
   if f.accepted then
     update public.contacts set linked_user_id=null, archived=true
     where (owner_id=me and linked_user_id=peer) or (owner_id=peer and linked_user_id=me);
     message:='disconnected your shared ledger';
   else
     message:=case when me=f.sender then 'cancelled a request' else 'declined your request' end;
   end if;
   delete from public.friendships where id=f.id;
 else raise exception 'Invalid friend action';
 end if;
 insert into public.notifications(owner_id,actor_name,event,contact_id) values(peer,mine.name,message,link);
end $$;
revoke execute on function public.friend_action(text,uuid) from public,anon;
grant execute on function public.friend_action(text,uuid) to authenticated;
create function public.guard_currency() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.currency<>old.currency and exists(select from public.friendships where accepted and old.owner_id in(sender,recipient))
 then raise exception 'Disconnect friends before changing currency'; end if;
 return new;
end $$;
create trigger guard_currency before update on public.profiles for each row execute function public.guard_currency();

-- Only the server can assign origin. A separate generated key avoids reusing client IDs.
alter table public.transactions add column sync_key uuid unique not null default gen_random_uuid(),
 add column origin uuid, add unique(origin,contact_id);
alter table public.transactions drop constraint transactions_check,
 add constraint valid_share check(
 (kind='share' and (expense_id is not null or origin is not null) and direction is not null and direction in (-1,1))
 or (kind<>'share' and expense_id is null and direction is null));
alter policy manual_write on public.transactions
 using(owner_id=auth.uid() and expense_id is null and origin is null)
 with check(owner_id=auth.uid() and expense_id is null and origin is null);

create function public.sync_friend_entry() returns trigger language plpgsql security definer set search_path='' as $$
declare
 r public.transactions; mirrored public.transactions; peer uuid; destination uuid; actor text;
 opposite text; action text;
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
   insert into public.transactions(owner_id,contact_id,kind,direction,amount,currency,day,category,description,origin,created_at)
   values(peer,destination,opposite,-r.direction,r.amount,r.currency,r.day,r.category,r.description,r.sync_key,r.created_at)
   returning * into mirrored;
 end if;
 insert into public.notifications(owner_id,actor_name,event,contact_id,kind,amount,currency,delta)
 values(peer,actor,action,destination,opposite,r.amount,r.currency,mirrored.delta);
 return null;
end $$;
create trigger sync_friend after insert or update or delete on public.transactions
 for each row execute function public.sync_friend_entry();
