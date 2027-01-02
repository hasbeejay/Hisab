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
 perform public.change_account('tour');
 perform public.change_account('delete');
 if exists(select from public.transactions) or exists(select from public.profiles) then raise exception 'Archived data visible'; end if;
 begin perform public.friend_action('request',code); raise exception 'RPC bypass';
 exception when raise_exception then if sqlerrm<>'Account unavailable' then raise; end if; end;
 begin perform public.change_account('suspend',b,a); raise exception 'Admin bypass';
 exception when raise_exception then if sqlerrm<>'Forbidden' then raise; end if; end;
 perform public.change_account('restore');
 if (select count(*) from public.transactions)<>2 then raise exception 'Restore failed'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role service_role;
select public.change_account('suspend','22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
select public.change_account('resume','22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111');
select public.change_account('delete','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
reset role;
select public.purge_expired_accounts();
do $$ begin
 if (select count(*) from auth.users)<>2 then raise exception 'Early purge'; end if;
 update public.account_states set purge_after=now()-interval '1 minute' where status='pending';
 begin
   perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
   perform public.change_account('restore');
   raise exception 'Expired account restored';
 exception when raise_exception then if sqlerrm<>'This action is no longer available' then raise; end if; end;
 perform public.purge_expired_accounts();
 if (select count(*) from auth.users)<>1 or (select count(*) from public.transactions)<>2 or exists(select from public.contacts where linked_user_id is not null) then raise exception 'Purge failed'; end if;
 perform public.admin_report();
end $$;
rollback;
