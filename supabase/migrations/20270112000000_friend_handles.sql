-- Resolve an exact ID without exposing account emails or a public directory.
create function public.request_by_handle(handle text) returns void
language plpgsql security definer set search_path='' as $$
declare code uuid; normalized text:=lower(trim(handle));
begin
 if auth.uid() is null or normalized is null or normalized !~ '^[a-z0-9][a-z0-9_]{2,29}@yarapay$'
 then raise exception 'Enter a valid YaraPay ID'; end if;
 select p.friend_code into code from public.profiles p
 join auth.users u on u.id=p.owner_id
 where u.email=split_part(normalized,'@',1)||'@accounts.hisab.invalid'
 and p.owner_id<>auth.uid();
 if code is null then raise exception 'Check your friend’s YaraPay ID'; end if;
 perform public.friend_action('request',code);
end $$;
revoke all on function public.request_by_handle(text) from public,anon;
grant execute on function public.request_by_handle(text) to authenticated;
