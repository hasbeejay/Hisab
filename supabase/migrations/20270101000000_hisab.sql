create table public.profiles(
 owner_id uuid primary key default auth.uid() references auth.users on delete cascade,
 name text not null check(length(trim(name)) between 1 and 80),
 avatar text check(avatar is null or avatar ~ '^https://.{1,500}$'),
 currency text not null default 'PKR' check(currency in ('PKR','USD','EUR','GBP','INR','AED')),
 theme text not null default 'light' check(theme in ('light','dark')),
 created_at timestamptz default now() not null, updated_at timestamptz default now() not null,
 unique(owner_id,currency));
create table public.contacts(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null default auth.uid() references profiles on delete cascade,
 name text not null check(length(trim(name)) between 1 and 80),
 phone varchar(32),email varchar(254) check(email is null or email ~ '^[^ @]+@[^ @]+[.][^ @]+$'),
 avatar text check(avatar is null or avatar ~ '^https://.{1,500}$'), notes varchar(1000),
 linked_user_id uuid references auth.users on delete set null, archived boolean not null default false,
 created_at timestamptz default now() not null,updated_at timestamptz default now() not null,unique(owner_id,id));
create table public.categories(name text primary key, created_at timestamptz default now());
insert into categories(name) values ('Food and drinks'),('Transport'),('Shopping'),('Travel'),('Entertainment'),('Loan'),('Repayment'),('Other');
create table public.expenses(
 id uuid primary key,owner_id uuid not null,currency text not null,
 payer uuid,amount bigint not null check(amount between 1 and 999999999999),
 day date not null,description varchar(500) not null default '',category text not null references categories,
 created_at timestamptz default now() not null,updated_at timestamptz default now() not null,
 unique(owner_id,id),foreign key(owner_id,currency) references profiles(owner_id,currency) on delete cascade,
 foreign key(owner_id,payer) references contacts(owner_id,id));
create table public.expense_participants(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null,expense_id uuid not null,contact_id uuid,
 amount bigint not null check(amount between 0 and 999999999999),created_at timestamptz default now(),
 unique nulls not distinct(expense_id,contact_id),
 foreign key(owner_id,expense_id) references expenses(owner_id,id) on delete cascade,
 foreign key(owner_id,contact_id) references contacts(owner_id,id));
create table public.transactions(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null default auth.uid(),currency text not null,
 contact_id uuid not null,expense_id uuid,
 kind text not null check(kind in ('lent','borrowed','paid','covered','received','repaid','share')),
 direction smallint,amount bigint not null check(amount between 1 and 999999999999),
 delta bigint generated always as (case when kind='share' then direction*amount when kind in ('lent','paid','repaid') then amount else -amount end) stored,
 day date not null,description varchar(500) not null default '',category text not null references categories,
 created_at timestamptz default now() not null,updated_at timestamptz default now() not null,
 check((kind='share' and expense_id is not null and direction is not null and direction in (-1,1)) or (kind<>'share' and expense_id is null and direction is null)),
 foreign key(owner_id,currency) references profiles(owner_id,currency) on delete cascade,
 foreign key(owner_id,contact_id) references contacts(owner_id,id),
 foreign key(owner_id,expense_id) references expenses(owner_id,id) on delete cascade);
create index on transactions(owner_id,contact_id,day,created_at,id);
create index on transactions(owner_id,expense_id);
create index on expense_participants(owner_id,expense_id);
create table public.transaction_audit_logs(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users on delete cascade,
 transaction_id uuid not null,action text not null,before_row jsonb,after_row jsonb,created_at timestamptz default clock_timestamp());
create index on transaction_audit_logs(owner_id,transaction_id,created_at);
do $$
declare t text;
begin
 foreach t in array array['profiles','contacts','expenses','expense_participants','transactions','transaction_audit_logs','categories'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated,public',t);
 execute format('grant select on public.%I to authenticated',t);
 if t <> 'categories' then
 execute format('create policy own_read on public.%I for select to authenticated using(owner_id=(select auth.uid()))',t);
 end if;
 end loop;
end $$;
create policy category_read on categories for select to authenticated using(true);
grant insert(name,avatar,currency,theme),update(name,avatar,currency,theme) on profiles to authenticated;
grant insert(id,name,phone,email,avatar,notes,archived),update(name,phone,email,avatar,notes,archived) on contacts to authenticated;
grant insert(id,contact_id,amount,currency,kind,description,category,day),update(contact_id,amount,kind,description,category,day),delete on transactions to authenticated;
create policy profile_write on profiles for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create policy contact_write on contacts for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create policy manual_write on transactions for all to authenticated using(owner_id=auth.uid() and expense_id is null) with check(owner_id=auth.uid() and expense_id is null);
create function public.touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end $$;
create trigger touch before update on profiles for each row execute function touch();
create trigger touch before update on contacts for each row execute function touch();
create trigger touch before update on transactions for each row execute function touch();
create function public.audit_entry() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid:=coalesce(new.owner_id,old.owner_id);
begin
 if exists(select 1 from auth.users where id=u) then
 insert into public.transaction_audit_logs(owner_id,transaction_id,action,before_row,after_row)
 values(u,coalesce(new.id,old.id),tg_op,to_jsonb(old),to_jsonb(new));
 end if;
 return null;
end $$;
create trigger audit after insert or update or delete on transactions for each row execute function audit_entry();
create view public.contact_balances with(security_invoker=true) as
 select c.owner_id,c.id,c.archived,coalesce(sum(t.delta),0) balance from contacts c left join transactions t on t.contact_id=c.id and c.owner_id=t.owner_id group by c.id;
create view public.dashboard with(security_invoker=true) as
 select owner_id,sum(greatest(balance,0)) due,sum(greatest(-balance,0)) owe,sum(balance) net,count(*) filter(where not archived) active from contact_balances group by owner_id;
grant select on contact_balances,dashboard to authenticated;

-- NULL payer/contact represents the account holder.
create function public.write_expense(op text,b jsonb,parts jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); k uuid:=(b->>'id')::uuid; p uuid:=(b->>'payer')::uuid;
 a bigint:=(b->>'amount')::bigint; mine bigint; original timestamptz:=now();
begin
 if u is null or op is null or op not in ('insert','update','delete') then raise exception 'Invalid operation'; end if;
 if op <> 'insert' then
 delete from public.expenses where owner_id=u and id=k returning created_at into original;
 if not found then raise exception 'Expense unavailable'; end if;
 if op='delete' then return; end if;
 end if;
 insert into public.expenses(id,owner_id,payer,currency,amount,day,category,description,created_at)
 values(k,u,p,b->>'currency',a,(b->>'day')::date,b->>'category',b->>'description',original);
 insert into public.expense_participants(owner_id,expense_id,contact_id,amount)
 select u,k,x.contact_id,x.amount from jsonb_to_recordset(parts) x(contact_id uuid,amount bigint);
 select amount into mine from public.expense_participants where expense_id=k and contact_id is null;
 if mine is null or (select count(*) from public.expense_participants where expense_id=k)<2
 or (select sum(amount) from public.expense_participants where expense_id=k)<>a
 or (p is not null and not exists(select from public.expense_participants where expense_id=k and contact_id=p))
 then raise exception 'Invalid allocations'; end if;
 insert into public.transactions(owner_id,contact_id,expense_id,currency,kind,direction,amount,day,category,description,created_at)
 select u,x.contact_id,k,b->>'currency','share',case when p is null then 1 else -1 end,
 case when p is null then x.amount else mine end,(b->>'day')::date,b->>'category',b->>'description',original
 from public.expense_participants x where x.expense_id=k and x.contact_id is not null
 and ((p is null and x.amount>0) or (x.contact_id=p and mine>0));
end $$;
revoke execute on function public.write_expense(text,jsonb,jsonb) from public,anon;
grant execute on function public.write_expense(text,jsonb,jsonb) to authenticated;
