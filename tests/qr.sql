begin;
insert into auth.users(id) values
('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111'; b uuid:='22222222-2222-4222-8222-222222222222';
 token uuid; obsolete uuid; local_id uuid; friend uuid; permanent uuid;
begin
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.profiles(name) values('A') returning friend_code into permanent;
 update public.profiles set font='serif' where owner_id=a;
 insert into public.contacts(name) values('Private B') returning id into local_id;
 insert into public.transactions(contact_id,kind,amount,day,category,currency) values(local_id,'lent',100,current_date,'Loan','PKR');
 obsolete:=(public.qr_friend('show')->>'code')::uuid;
 token:=(public.qr_friend('show')->>'code')::uuid;
 perform set_config('request.jwt.claim.sub',b::text,true);
 insert into public.profiles(name) values('B');
 begin
 perform public.qr_friend('connect',obsolete);
 raise exception 'Replaced token accepted';
 exception when raise_exception then if sqlerrm not like 'Code expired%' then raise; end if;end;
 begin
 perform public.qr_friend('connect',permanent);
 raise exception 'Static code accepted';
 exception when raise_exception then if sqlerrm not like 'Code expired%' then raise; end if;end;
 if public.qr_friend('preview',token)->>'name'<>'A' or exists(select from public.contacts)
 then raise exception 'Preview failed';end if;
 perform public.friend_action('request',permanent);
 friend:=(public.qr_friend('connect',token)->>'contact')::uuid;
 if not exists(select from public.contacts where id=friend and linked_user_id=a) or exists(select from public.transactions)
 then raise exception 'Contact missing or private history exposed';end if;
 begin
 perform public.qr_friend('connect',token);
 raise exception 'Reused token accepted';
 exception when raise_exception then if sqlerrm not like 'Code expired%' then raise; end if;end;
 insert into public.transactions(contact_id,kind,amount,day,category,currency) values(friend,'lent',500,current_date,'Loan','PKR');
 perform set_config('request.jwt.claim.sub',a::text,true);
 if not exists(select from public.transactions where kind='borrowed' and amount=500) or
 not exists(select from public.contacts where id=local_id and linked_user_id is null) then raise exception 'Sync failed';end if;
 insert into public.transactions(contact_id,kind,amount,day,category,currency)
 select id,'repaid',200,current_date,'Repayment','PKR' from public.contacts where linked_user_id=b;
 perform set_config('request.jwt.claim.sub',b::text,true);
 if (select net from public.dashboard) is distinct from 300::numeric then raise exception 'Reverse sync failed';end if;
end $$;
rollback;
