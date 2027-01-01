begin;
insert into auth.users(id) values
('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111';b uuid:='22222222-2222-4222-8222-222222222222';
 code uuid; x uuid; y uuid; k uuid:=gen_random_uuid(); info jsonb;
begin
 perform set_config('request.jwt.claim.sub',b::text,true);
 insert into public.profiles(name) values('B') returning friend_code into code;
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.profiles(name) values('A');
 perform public.friend_action('request',code);
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.friend_action('accept',(select id from public.friendships));
 select id into strict y from public.contacts;
 insert into public.transactions(contact_id,kind,currency,amount,category,day)
 values(y,'lent','PKR',500000,'Loan',current_date-2),(y,'borrowed','PKR',100000,'Loan',current_date-1);
 perform public.ledger_action(k,y,'request',400000,400000,'Urgent','',current_date);
 perform public.ledger_action(k,y,'request',400000,400000,'Urgent','',current_date);
 perform set_config('request.jwt.claim.sub',a::text,true);
 select id into strict x from public.contacts;
 select details into strict info from public.notifications where id=k;
 if not(info @> '{"you_owe":500000,"they_owe":100000,"remaining":-400000,"note":"Urgent"}') or (select count(*) from public.transactions)<>2 then raise exception 'Request snapshot mismatch %',info; end if;
 perform public.ledger_action(gen_random_uuid(),x,'repaid',200000,-400000,'First instalment','HBL',current_date);
 begin
 perform public.ledger_action(gen_random_uuid(),x,'repaid',400000,-400000,'stale','HBL',current_date);
 raise exception 'stale payment accepted';
 exception when raise_exception then if sqlerrm not like 'Balance changed%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 select details into strict info from public.notifications where event='reported a payment';
 if not(info @> '{"you_owe":100000,"they_owe":500000,"remaining":200000,"bank":"HBL","note":"First instalment"}') or (select net from public.dashboard)<>200000 then raise exception 'Payment snapshot mismatch %',info;end if;
 perform public.ledger_action(gen_random_uuid(),y,'received',200000,200000,'Cash received','',current_date);
 perform set_config('request.jwt.claim.sub',a::text,true);
 if not exists(select from public.notifications where details @> '{"remaining":0,"type":"payment"}') or (select net from public.dashboard)<>0 then raise exception 'Incorrect final settlement';end if;
end $$;
rollback;
