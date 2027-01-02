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
 if has_function_privilege('authenticated','public.admin_control(uuid,uuid,text,text)','execute')
 or has_function_privilege('service_role','public.remove_ledger_owner(uuid,uuid,text)','execute') then raise exception 'Unsafe grants';end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
do $$
declare a uuid:='11111111-1111-4111-8111-111111111111'; b uuid:='22222222-2222-4222-8222-222222222222';
begin
 begin perform public.admin_control(a,b,'remove','incorrect');raise exception 'Confirmation bypass';
 exception when raise_exception then if sqlerrm<>'Confirmation mismatch' then raise;end if;end;
 perform public.admin_control(a,b,'clear_push');
 perform public.admin_control(a,b,'restart_tour');
 perform public.admin_control(a,b,'revoke_qr');
 perform public.admin_control(a,b,'remove','bilal@yarapay');
end $$;
reset role;
do $$ begin
 if exists(select from auth.users where email='bilal@accounts.hisab.invalid') or
 (select count(*) from public.transactions)<>1 or exists(select from public.contacts where linked_user_id is not null)
 or (select count(*) from public.account_events where actor<>subject)<>4 then raise exception 'Incorrect removal';end if;
end $$;
rollback;
