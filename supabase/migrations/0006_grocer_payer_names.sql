-- Grocer who-paid names: a name for each loyalty member number.
--
-- The Who paid split originally showed "Member ••1234". This table
-- lets the user configure which name each 4-digit member number
-- belongs to; several numbers can share one name (their spend
-- aggregates under it), and a number maps to at most one name —
-- the (owner_id, member_last4) primary key enforces that, so
-- reassigning a number is an upsert that moves it.
--
-- One row per number, owner-only under RLS like every other Grocer
-- table. Only the last four digits are stored, matching what
-- receipts print and what receipts.member_last4 already holds.
--
-- Grants are included from the start (see 0002/0004: policies and
-- grants are separate checks, and the signed-in role needs both).
-- `anon` deliberately gets nothing.
--
-- Safe to re-run: table/policy/trigger creation is idempotent and
-- granting an existing privilege is a no-op. The set_updated_at()
-- function comes from 0001, so run migrations in order.

create table if not exists public.grocer_payer_names (
  owner_id uuid not null references auth.users (id) on delete cascade,
  member_last4 text not null check (member_last4 ~ '^[0-9]{4}$'),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, member_last4)
);

drop trigger if exists grocer_payer_names_set_updated_at
  on public.grocer_payer_names;
create trigger grocer_payer_names_set_updated_at
  before update on public.grocer_payer_names
  for each row execute function public.set_updated_at();

alter table public.grocer_payer_names enable row level security;

drop policy if exists "grocer payer names owner only"
  on public.grocer_payer_names;
create policy "grocer payer names owner only"
  on public.grocer_payer_names for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

grant select, insert, update, delete
  on public.grocer_payer_names
  to authenticated;
