-- ── Supabase schema for LorryLedger ──
-- HOW TO USE:
-- 1. Open your own Supabase project (https://YOUR-PROJECT.supabase.co)
-- 2. Go to SQL Editor → New query → paste this whole file → Run.
-- 3. Done. Then set VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY in .env
--
-- Design: offline-first. Dexie (IndexedDB) is the source of truth on the office phone.
-- Each local row carries a client-generated `uuid` (crypto.randomUUID()).
-- Supabase stores the same rows keyed by `uuid` so any device can upsert safely,
-- even when two phones create bookings offline and sync later.
-- Local auto-increment `id` is NOT sent to the cloud.
--
-- Column names are snake_case, exactly what src/lib/sync.ts → toCloud() sends
-- (the app is camelCase locally and converts on the way up and down).
-- `create table if not exists` leaves an existing table alone, so a backup made from
-- an older camelCase version of this file has to have its tables dropped and re-run.

-- Bookings (parcels / LRs) ─────────────────────────────────────────────
create table if not exists public.bookings (
  uuid text primary key,
  date text not null,
  serial_no integer not null default 0,
  destination text not null,
  receiver_shop text not null default '',
  sender_shop text,
  item_type text not null default '',
  quantity numeric not null default 0,
  rate_per_unit numeric not null default 0,
  is_lump_sum boolean not null default false,
  amount numeric not null default 0,
  payment_status text not null default 'TO_PAY',
  is_collected boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bookings_date_idx on public.bookings (date);

-- Expenses (loadmen wages, diesel, etc.) ───────────────────────────────
create table if not exists public.expenses (
  uuid text primary key,
  date text not null,
  category text not null,
  amount numeric not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists expenses_date_idx on public.expenses (date);

-- Receiver masters ────────────────────────────────────────────────────
create table if not exists public.receivers (
  uuid text primary key,
  shop_name text not null,
  town text not null,
  phone text,
  default_goods text,
  updated_at timestamptz not null default now()
);

-- Goods masters ───────────────────────────────────────────────────────
create table if not exists public.goods (
  uuid text primary key,
  name text not null,
  default_unit text,
  default_rate numeric,
  updated_at timestamptz not null default now()
);

-- Staff masters ───────────────────────────────────────────────────────
create table if not exists public.staff (
  uuid text primary key,
  name text not null,
  role text not null,
  phone text,
  default_wage numeric,
  notes text,
  updated_at timestamptz not null default now()
);

-- Night settlements: one row per business day ───────────────────────────
-- unpaid: uuids of that day's To-Pay bookings the shop did not pay.
-- old_collected: earlier days' unpaid To-Pay collected that night
--   ([{ "uuid", "date", "receiverShop", "amount" }]).
create table if not exists public.settlements (
  uuid text primary key,
  date text not null,
  driver_cash numeric,
  unpaid jsonb not null default '[]',
  old_collected jsonb not null default '[]',
  closed boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists settlements_date_idx on public.settlements (date);
-- closed: the day's accounts are done and its entries locked in the app.
-- Added later; this line brings an existing settlements table up to date.
alter table public.settlements add column if not exists closed boolean not null default false;

-- Who each row belongs to: whoever is signed in when it is saved (the app never sends it).
-- For a new, empty project. A backup that already has rows from before the login is
-- moved over with supabase/add-login.sql instead.
alter table public.bookings    add column if not exists user_id uuid not null default auth.uid() references auth.users (id) on delete cascade;
alter table public.expenses    add column if not exists user_id uuid not null default auth.uid() references auth.users (id) on delete cascade;
alter table public.receivers   add column if not exists user_id uuid not null default auth.uid() references auth.users (id) on delete cascade;
alter table public.goods       add column if not exists user_id uuid not null default auth.uid() references auth.users (id) on delete cascade;
alter table public.staff       add column if not exists user_id uuid not null default auth.uid() references auth.users (id) on delete cascade;
alter table public.settlements add column if not exists user_id uuid not null default auth.uid() references auth.users (id) on delete cascade;
create index if not exists bookings_user_idx    on public.bookings (user_id);
create index if not exists expenses_user_idx    on public.expenses (user_id);
create index if not exists receivers_user_idx   on public.receivers (user_id);
create index if not exists goods_user_idx       on public.goods (user_id);
create index if not exists staff_user_idx       on public.staff (user_id);
create index if not exists settlements_user_idx on public.settlements (user_id);

-- Row Level Security: the app signs in with Google, and each account reads and writes
-- only its own rows. The publishable key alone (the "anon" role) gets nothing.
-- NOTE: policies alone are NOT enough — authenticated also needs GRANTs,
-- otherwise INSERT fails with 401 / 42501 "row-level security policy" error.
grant usage on schema public to authenticated;
grant all on public.bookings, public.expenses, public.receivers, public.goods, public.staff, public.settlements to authenticated;
revoke all on public.bookings, public.expenses, public.receivers, public.goods, public.staff, public.settlements from anon;
alter default privileges in schema public revoke all on tables from anon;

alter table public.bookings enable row level security;
alter table public.expenses enable row level security;
alter table public.receivers enable row level security;
alter table public.goods enable row level security;
alter table public.staff enable row level security;
alter table public.settlements enable row level security;

-- Drop old policies if re-running this file, then recreate.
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
