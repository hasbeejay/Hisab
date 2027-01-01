begin;
insert into auth.users(id) values
('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111';b uuid:='22222222-2222-4222-8222-222222222222';
 code uuid; source uuid; mirror uuid;
begin
 perform set_config('request.jwt.claim.sub',b::text,true);
 insert into public.profiles(name) values('B') returning friend_code into code;
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.profiles(name) values('A');
 perform public.friend_action('request',code);
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.friend_action('accept',(select id from public.friendships));
 insert into public.transactions(contact_id,kind,currency,amount,category,day)
 select id,'lent','PKR',15000,'Loan',current_date from public.contacts returning id into source;
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin
 perform public.mark_paid(source,15000,current_date);
 raise exception 'foreign write allowed';
 exception when raise_exception then if sqlerrm<>'Entry unavailable' then raise; end if;end;
 select id into strict mirror from public.transactions;
 perform public.mark_paid(mirror,15000,current_date);
 perform public.mark_paid(mirror,15000,current_date);
 if (select count(*) from public.transactions)<>2 or (select net from public.dashboard)<>0 then raise exception 'incorrect repayment';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 if (select count(*) from public.paid_entries)<>1 or (select net from public.dashboard)<>0 then raise exception 'missing archive';end if;
end $$;
rollback;
