-- Grocer chat context: one persistent lifestyle/routine note per user.
--
-- Phase 3 chatbot (agreed 2026-12-15): the note is loaded into every
-- chat prompt so purpose questions ("what do our breakfasts cost?")
-- can be answered against the household's actual routine. The user
-- views and edits it through a Context button; the chatbot may only
-- propose a new version, and nothing is written until the user taps
-- Save. Conversations themselves are not stored.
--
-- One row per user, owner-only under RLS like every other Grocer
-- table. The length cap keeps it a note, not a diary, and bounds
-- what is sent to the model on every question.
--
-- Grants are included here from the start: 0001's tables initially
-- lacked them and the signed-in role got "permission denied" before
-- RLS was even consulted (fixed for the old tables by 0002). `anon`
-- deliberately gets nothing.
--
-- Safe to re-run: table/policy/trigger creation is idempotent and
-- granting an existing privilege is a no-op. The set_updated_at()
-- function comes from 0001, so run migrations in order.

create table if not exists public.grocer_user_context (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  context text not null default '' check (char_length(context) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists grocer_user_context_set_updated_at
  on public.grocer_user_context;
create trigger grocer_user_context_set_updated_at
  before update on public.grocer_user_context
  for each row execute function public.set_updated_at();

alter table public.grocer_user_context enable row level security;

drop policy if exists "grocer user context owner only"
  on public.grocer_user_context;
create policy "grocer user context owner only"
  on public.grocer_user_context for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

grant select, insert, update, delete
  on public.grocer_user_context
  to authenticated;
