-- ⚠️ OUTDATED: do NOT run this after supabase/add-login.sql. It opens every row to
-- anyone with the publishable key again, which is exactly what the login removed.
-- FIX for: 401 / 42501 "new row violates row-level security policy"
-- Run this in Supabase → SQL Editor → New query → Run. No data loss (no DROP TABLE).
-- Root cause: tables existed but anon/authenticated had no GRANT + no permissive policy,
-- so SELECT could return 200 empty while POST/INSERT failed.

grant usage on schema public to anon, authenticated;
grant all on public.bookings to anon, authenticated;
grant all on public.expenses to anon, authenticated;
grant all on public.receivers to anon, authenticated;
grant all on public.goods to anon, authenticated;
grant all on public.staff to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;

alter table public.bookings enable row level security;
alter table public.expenses enable row level security;
alter table public.receivers enable row level security;
alter table public.goods enable row level security;
alter table public.staff enable row level security;

drop policy if exists "anon full access" on public.bookings;
drop policy if exists "anon full access" on public.expenses;
drop policy if exists "anon full access" on public.receivers;
drop policy if exists "anon full access" on public.goods;
drop policy if exists "anon full access" on public.staff;

create policy "anon full access" on public.bookings
  for all to anon, authenticated using (true) with check (true);
create policy "anon full access" on public.expenses
  for all to anon, authenticated using (true) with check (true);
create policy "anon full access" on public.receivers
  for all to anon, authenticated using (true) with check (true);
create policy "anon full access" on public.goods
  for all to anon, authenticated using (true) with check (true);
create policy "anon full access" on public.staff
  for all to anon, authenticated using (true) with check (true);
