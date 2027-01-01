-- Disposable database only. Verifies push subscription RLS and device handoff.
begin;
insert into auth.users(id) values
('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
do $$
declare
 a uuid:='11111111-1111-4111-8111-111111111111';
 b uuid:='22222222-2222-4222-8222-222222222222';
 device text:='https://push.example/sub/device-1';
 other text:='https://push.example/sub/device-2';
begin
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.profiles(name) values('A');
 perform public.register_push(device,'p256dh-key-value-1','auth-secret-1','Test Agent');
 perform public.register_push(device,'p256dh-key-value-2','auth-secret-2','Test Agent');
 if (select count(*) from public.push_subscriptions)<>1
 or (select p256dh from public.push_subscriptions)<>'p256dh-key-value-2'
 then raise exception 'Register upsert failed'; end if;

 perform set_config('request.jwt.claim.sub',b::text,true);
 insert into public.profiles(name) values('B');
 if exists(select from public.push_subscriptions) then
   raise exception 'Subscription leaked to another account';
 end if;
 -- Registering the same browser for a second account moves the device.
 perform public.register_push(device,'p256dh-b-value','auth-b-value','Test Agent');
 if (select count(*) from public.push_subscriptions)<>1 then
   raise exception 'Device was not moved to the new account';
 end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 if exists(select from public.push_subscriptions) then
   raise exception 'Previous account still sees the moved device';
 end if;
 perform public.register_push(other,'p256dh-a-2','auth-a-2','Test Agent');
 if (select count(*) from public.push_subscriptions)<>1 then
   raise exception 'Second device not stored for owner A';
 end if;

 begin
   insert into public.push_subscriptions(owner_id,endpoint,p256dh,auth)
   values(b,'https://push.example/sub/evil','p256dh-x-value','auth-x-value');
   raise exception 'Cross-owner subscription insert allowed';
 exception when insufficient_privilege then null; end;

 update public.push_subscriptions set p256dh='tampered-value' where endpoint=other;
 if (select p256dh from public.push_subscriptions)<>'tampered-value' then
   raise exception 'Owner update failed';
 end if;

 delete from public.push_subscriptions where endpoint=other;
 if exists(select from public.push_subscriptions) then
   raise exception 'Owner delete failed';
 end if;

 begin
   insert into public.push_subscriptions(owner_id,endpoint,p256dh,auth)
   values(a,'x','short','auth');
   raise exception 'Invalid subscription accepted';
 exception when check_violation then null; end;
end $$;

-- The server push sender reads/deletes subscriptions as service_role.
set local role service_role;
do $$
begin
 if (select count(*) from public.push_subscriptions)<>1 then
   raise exception 'service_role cannot read subscriptions';
 end if;
 delete from public.push_subscriptions;
 if exists(select from public.push_subscriptions) then
   raise exception 'service_role cannot delete subscriptions';
 end if;
end $$;
rollback;
