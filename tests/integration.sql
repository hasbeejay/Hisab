-- Run against a disposable Supabase database with the migration applied.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into public.profiles(name) values('Owner');
insert into public.contacts(id,name) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A');
update public.profiles set avatar='data:image/jpeg;base64,/9j/2Q==';
update public.contacts set avatar='data:image/jpeg;base64,/9j/2Q==';
update public.contacts set avatar='https://'||repeat('x',500);
do $$ begin
 begin
 update public.profiles set avatar='https://'||repeat('x',501);
 raise exception 'Long URL accepted';
 exception when check_violation then null; end;
end $$;
insert into public.transactions(id,contact_id,kind,currency,amount,category,day)
values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','lent','PKR',500,'Loan',current_date);
update public.transactions set amount=600 where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
do $$
declare bill jsonb:='{"id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","currency":"PKR","day":"2026-01-01","description":"Lunch","amount":100,"category":"Food and drinks"}';
begin
 insert into public.contacts(name) values('Empty');
 delete from public.contacts where name='Empty';
 if not found then raise exception 'Owner cannot delete empty contact'; end if;
 begin
 delete from public.contacts where name='A';
 raise exception 'Deleted a ledger with history';
 exception when foreign_key_violation then null; end;
 if (select due from public.dashboard) is distinct from 600::numeric then raise exception 'Persistence failed'; end if;
 perform public.write_expense('insert',bill,'[{"amount":50},{"contact_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","amount":50}]');
 begin
 perform public.write_expense('update',bill,'[{"amount":50},{"contact_id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","amount":49}]');
 raise exception 'Accepted bad split';
 exception when raise_exception then if sqlerrm<>'Invalid allocations' then raise; end if; end;
 if (select net from public.dashboard) is distinct from 650::numeric then raise exception 'Atomic rollback failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
insert into public.profiles(name) values('Stranger');
do $$
begin
 delete from public.contacts where name='A';
 if found then raise exception 'Deleted another owner contact'; end if;
 if exists(select from public.contacts) or exists(select from public.transactions) or exists(select from public.expenses)
 or exists(select from public.transaction_audit_logs) or exists(select from public.dashboard) then raise exception 'Read isolation failed'; end if;
 delete from public.transactions where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 if found then raise exception 'Delete isolation failed'; end if;
 begin
 insert into public.transactions(contact_id,kind,currency,amount,category,day)
 values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','lent','PKR',500,'Loan',current_date);
 raise exception 'Cross-owner insert allowed';
 exception when foreign_key_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
delete from public.transactions where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
do $$ begin
 if (select count(*) from public.transaction_audit_logs where transaction_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')<>3
 or (select due from public.dashboard) is distinct from 50::numeric then raise exception 'Audit or recalculation failed'; end if;
end $$;
rollback;
