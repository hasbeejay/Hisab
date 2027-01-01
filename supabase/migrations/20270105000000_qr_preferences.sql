alter table public.profiles add column font text not null default 'system'
 check (font in ('system','rounded','serif'));
grant update(font) on public.profiles to authenticated;

-- Showing a short-lived QR explicitly invites one other account. Static codes
-- still require a friend request and cannot be redeemed by this function.
create table public.qr_invites (
 owner_id uuid primary key references public.profiles on delete cascade,
 token uuid not null unique default gen_random_uuid(),
 expires_at timestamptz not null
);
alter table public.qr_invites enable row level security;
revoke all on public.qr_invites from public,anon,authenticated;

create function public.qr_friend(operation text, code uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); peer uuid; mine public.profiles; theirs public.profiles;
 invitation public.qr_invites; existing public.friendships;
 my_contact uuid; their_contact uuid;
begin
 if me is null or not exists(select from public.profiles where owner_id=me)
 then raise exception 'Create your profile first'; end if;
 if operation='show' then
  insert into public.qr_invites(owner_id,expires_at) values(me,clock_timestamp()+interval '2 minutes')
  on conflict(owner_id) do update set token=gen_random_uuid(), expires_at=excluded.expires_at
  returning * into invitation;
  return jsonb_build_object('code',invitation.token);
 elsif operation='cancel' then
  delete from public.qr_invites where owner_id=me and token=code;
  return '{}'::jsonb;
 elsif operation is null or operation not in ('preview','connect') then
  raise exception 'Unknown QR action';
 end if;
 select owner_id into peer from public.qr_invites where token=code and expires_at>clock_timestamp();
 if peer is null then raise exception 'Code expired or already used. Ask for a new QR.';end if;
 if peer=me then raise exception 'Scan someone else’s QR.';end if;

 -- Use the same lock order as friend_action when a request already exists.
 select * into existing from public.friendships
 where (sender=me and recipient=peer) or (sender=peer and recipient=me) for update;
 perform 1 from public.profiles where owner_id in(me,peer) order by owner_id for update;
 select * into strict mine from public.profiles where owner_id=me;
 select * into strict theirs from public.profiles where owner_id=peer;
 if mine.currency<>theirs.currency then raise exception 'Shared ledgers require the same currency.';end if;
 if existing.accepted then raise exception 'Already connected. Open this friend in People.';end if;
 if operation='preview' then return jsonb_build_object('name',theirs.name,'currency',theirs.currency);end if;
 delete from public.qr_invites where owner_id=peer and token=code and expires_at>clock_timestamp();
 if not found then raise exception 'Code expired or already used. Ask for a new QR.';end if;
 if existing.id is null then
  insert into public.friendships(sender,recipient,sender_name,recipient_name,accepted)
    values(peer,me,theirs.name,mine.name,true);
 else
  update public.friendships set accepted=true where id=existing.id;
 end if;
 insert into public.contacts(owner_id,linked_user_id,name) values(me,peer,theirs.name) returning id into my_contact;
 insert into public.contacts(owner_id,linked_user_id,name) values(peer,me,mine.name) returning id into their_contact;
 insert into public.notifications(owner_id,actor_name,event,contact_id)
 values(me,theirs.name,'connected with you',my_contact),(peer,mine.name,'connected with you',their_contact);
 return jsonb_build_object('contact',my_contact);
end $$;
revoke execute on function public.qr_friend(text,uuid) from public,anon;
grant execute on function public.qr_friend(text,uuid) to authenticated;
