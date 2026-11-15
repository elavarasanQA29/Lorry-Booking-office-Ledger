-- ── Lock the backup to signed-in accounts ──
-- Before this, anyone holding the publishable key (it is inside every APK) could read,
-- change and delete every row. After it, each Google account sees only its own rows,
-- and the key on its own opens nothing.
--
-- RUN THIS ONLY AFTER every phone has the app version with Google sign-in, and you have
-- signed in on it once (that creates your account). Phones on an older version stop
-- syncing the moment this runs.
--
-- HOW TO USE:
-- 1. Change YOUR-GMAIL@gmail.com below (one place) to the Google account you sign in with.
--    Every row already in the backup becomes that account's.
-- 2. Supabase → SQL Editor → New query → paste this whole file → Run.
-- If the email is wrong it stops with an error and changes nothing.

begin;

-- Who each row belongs to. New rows get it from whoever is signed in, so the app never
-- sends it.
alter table public.bookings    add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete cascade;
alter table public.expenses    add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete cascade;
alter table public.receivers   add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete cascade;
alter table public.goods       add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete cascade;
alter table public.staff       add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete cascade;
alter table public.settlements add column if not exists user_id uuid default auth.uid() references auth.users (id) on delete cascade;

-- The rows from before the login go to the owner's account
do $$
declare
  owner uuid := (select id from auth.users where email = 'YOUR-GMAIL@gmail.com');
begin
  if owner is null then
    raise exception 'No account for that email yet. Sign in once in the new app with it, then run this again.';
  end if;
  update public.bookings    set user_id = owner where user_id is null;
  update public.expenses    set user_id = owner where user_id is null;
  update public.receivers   set user_id = owner where user_id is null;
  update public.goods       set user_id = owner where user_id is null;
  update public.staff       set user_id = owner where user_id is null;
  update public.settlements set user_id = owner where user_id is null;
end $$;

alter table public.bookings    alter column user_id set not null;
alter table public.expenses    alter column user_id set not null;
alter table public.receivers   alter column user_id set not null;
alter table public.goods       alter column user_id set not null;
alter table public.staff       alter column user_id set not null;
alter table public.settlements alter column user_id set not null;

create index if not exists bookings_user_idx    on public.bookings (user_id);
create index if not exists expenses_user_idx    on public.expenses (user_id);
create index if not exists receivers_user_idx   on public.receivers (user_id);
create index if not exists goods_user_idx       on public.goods (user_id);
create index if not exists staff_user_idx       on public.staff (user_id);
create index if not exists settlements_user_idx on public.settlements (user_id);

-- The publishable key alone (the "anon" role) gets nothing
revoke all on public.bookings, public.expenses, public.receivers, public.goods, public.staff, public.settlements from anon;
alter default privileges in schema public revoke all on tables from anon;

-- A signed-in account reads and writes only its own rows
drop policy if exists "anon full access" on public.bookings;
drop policy if exists "anon full access" on public.expenses;
drop policy if exists "anon full access" on public.receivers;
drop policy if exists "anon full access" on public.goods;
drop policy if exists "anon full access" on public.staff;
drop policy if exists "anon full access" on public.settlements;
drop policy if exists "own rows" on public.bookings;
drop policy if exists "own rows" on public.expenses;
drop policy if exists "own rows" on public.receivers;
drop policy if exists "own rows" on public.goods;
drop policy if exists "own rows" on public.staff;
drop policy if exists "own rows" on public.settlements;

create policy "own rows" on public.bookings    for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.expenses    for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.receivers   for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.goods       for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.staff       for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.settlements for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

commit;
