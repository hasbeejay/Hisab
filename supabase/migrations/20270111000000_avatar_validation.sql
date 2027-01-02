-- Bound URL length separately. PostgreSQL regex repetitions cannot exceed 255.
alter table public.profiles drop constraint profiles_avatar_check,
 add constraint profiles_avatar_check check (avatar is null
 or (length(avatar)<=508 and avatar ~ '^https://.+$')
 or (length(avatar)<=120000 and avatar ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'));
alter table public.contacts drop constraint contacts_avatar_check,
 add constraint contacts_avatar_check check (avatar is null
 or (length(avatar)<=508 and avatar ~ '^https://.+$')
 or (length(avatar)<=120000 and avatar ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$'));
