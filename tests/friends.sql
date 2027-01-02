-- Disposable Supabase instance only. Run after both migrations.
begin;
insert into auth.users(id) values
('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
update auth.users set email='bilal@accounts.hisab.invalid' where id='22222222-2222-4222-8222-222222222222';
set local role authenticated;
do $$
declare
 a uuid:='11111111-1111-4111-8111-111111111111';
 b uuid:='22222222-2222-4222-8222-222222222222';
 code uuid; request_id uuid; friend uuid; loan uuid; bill uuid:=gen_random_uuid();
begin
 perform set_config('request.jwt.claim.sub',b::text,true);
 insert into public.profiles(name) values('Bilal') returning friend_code into code;
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.profiles(name) values('Amina');
 perform public.request_by_handle('Bilal@yarapay');
 select id into strict request_id from public.friendships;
 begin
  perform public.friend_action('accept',request_id);
  raise exception 'Sender accepted own request';
 exception when raise_exception then if sqlerrm<>'Invalid friend action' then raise; end if; end;
 if exists(select from public.contacts) or exists(select from public.notifications) then raise exception 'Premature share or leaked notification'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.friend_action('accept',request_id);
 perform set_config('request.jwt.claim.sub',a::text,true);
 select id into strict friend from public.contacts where linked_user_id=b;
 delete from public.contacts where id=friend;
 if found then raise exception 'Deleted connected contact'; end if;
 insert into public.transactions(contact_id,kind,currency,amount,category,day)
 values(friend,'lent','PKR',10000,'Loan',current_date) returning id into loan;
 update public.transactions set amount=12000 where id=loan;
 perform public.write_expense('insert',
 jsonb_build_object('id',bill,'amount',240000,'currency','PKR','day',current_date,'category','Food and drinks','description','Dinner'),
 jsonb_build_array(jsonb_build_object('amount',120000),jsonb_build_object('amount',120000,'contact_id',friend)));
 if (select net from public.dashboard) is distinct from 132000::numeric then raise exception 'Incorrect sender balance'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 if (select net from public.dashboard) is distinct from -132000::numeric or
 not exists(select from public.notifications where amount=120000 and kind='share' and event='split a bill with you' and delta=-120000 and not seen) or
 not exists(select from public.notifications where amount=12000 and event='updated a transaction' and details->>'type'='transaction' and kind='borrowed')
 then raise exception 'Recipient mirror or notification missing'; end if;
 delete from public.transactions where origin is not null;
 if found then raise exception 'Recipient could delete mirrors'; end if;
 update public.transactions set amount=1 where origin is not null;
 if found then raise exception 'Recipient could edit mirrors'; end if;
 insert into public.transactions(contact_id,kind,currency,amount,category,day)
 select id,'repaid','PKR',12000,'Repayment',current_date from public.contacts where linked_user_id=a;
 perform set_config('request.jwt.claim.sub',a::text,true);
 if (select net from public.dashboard) is distinct from 120000::numeric then raise exception 'Reverse repayment failed'; end if;
 perform public.write_expense('delete',jsonb_build_object('id',bill),'[]');
 perform set_config('request.jwt.claim.sub',b::text,true);
 if (select net from public.dashboard) is distinct from 0::numeric then raise exception 'Split deletion failed'; end if;
 perform public.friend_action('remove',request_id);
 perform set_config('request.jwt.claim.sub',a::text,true);
 delete from public.transactions where id=loan;
 perform set_config('request.jwt.claim.sub',b::text,true);
 if (select net from public.dashboard) is distinct from 0::numeric or exists(select from public.contacts where linked_user_id=a)
 then raise exception 'Disconnect failed'; end if;
end $$;
rollback;
