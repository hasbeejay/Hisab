-- Archive membership is separate from accounting. Removing a repayment reopens its entry.
create table public.paid_entries(
 id uuid primary key references public.transactions on delete cascade,
 owner_id uuid not null references public.profiles on delete cascade,
 repayment_id uuid unique references public.transactions on delete cascade,
 created_at timestamptz not null default now()
);
create index on public.paid_entries(owner_id);
alter table public.paid_entries enable row level security;
revoke all on public.paid_entries from public,anon,authenticated;
grant select on public.paid_entries to authenticated;
create policy own_paid on public.paid_entries for select to authenticated using(owner_id=auth.uid());

create function public.mark_paid(entry_id uuid, expected_amount bigint, paid_day date)
returns void language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); e public.transactions; peer public.transactions;
 payment public.transactions; peer_payment uuid; outstanding numeric; remaining bigint;
begin
 select * into e from public.transactions where id=entry_id and owner_id=u;
 if not found then raise exception 'Entry unavailable'; end if;
 -- Serialize both sides of a shared entry before testing membership.
 perform pg_advisory_xact_lock(hashtextextended(coalesce(e.origin,e.sync_key)::text,0));
 select * into strict e from public.transactions where id=entry_id and owner_id=u for update;
 if expected_amount is distinct from e.amount then raise exception 'Amount changed. Refresh and try again.'; end if;
 if exists(select from public.paid_entries where id=e.id or repayment_id=e.id) then return; end if;
 perform 1 from public.contacts where id=e.contact_id for update;
 select t.* into peer from public.transactions t
 join public.contacts c on c.id=e.contact_id and c.linked_user_id=t.owner_id
 join public.contacts other on other.id=t.contact_id and other.linked_user_id=u
 where t.origin=e.sync_key or t.sync_key=e.origin;
 if e.kind not in ('received','repaid') then
  select sum(delta) into outstanding from public.transactions where contact_id=e.contact_id and owner_id=u;
  remaining:=least(e.amount,greatest(0,sign(e.delta)*outstanding))::bigint;
  if remaining>0 then
    insert into public.transactions(owner_id,contact_id,kind,amount,currency,category,description,day)
    values(u,e.contact_id,case when e.delta>0 then 'received' else 'repaid' end,remaining,e.currency,
     'Repayment',left('Paid · '||coalesce(nullif(e.description,''),e.category),500),paid_day)
    returning * into payment;
    if peer.id is not null then
      select id into strict peer_payment from public.transactions where origin=payment.sync_key and contact_id=peer.contact_id;
    end if;
  end if;
 end if;
 insert into public.paid_entries(id,owner_id,repayment_id) values(e.id,u,payment.id);
 if peer.id is not null then
   insert into public.paid_entries(id,owner_id,repayment_id) values(peer.id,peer.owner_id,peer_payment);
 end if;
end $$;
revoke execute on function public.mark_paid(uuid,bigint,date) from public,anon;
grant execute on function public.mark_paid(uuid,bigint,date) to authenticated;
