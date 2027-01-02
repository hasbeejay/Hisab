-- contact_write already scopes all changes to auth.uid(). Also prohibit
-- disconnecting by deletion. Existing foreign keys protect ledger and bill rows.
create policy delete_private_only on public.contacts as restrictive
for delete to authenticated using (owner_id = (select auth.uid()) and linked_user_id is null);
grant delete on public.contacts to authenticated;
