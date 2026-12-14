-- Grocer grants fix.
--
-- 0001 created the tables and row-level security policies, but new
-- Supabase projects no longer auto-grant Data API (PostgREST) access
-- to tables created in the SQL editor. Without these grants the
-- signed-in (`authenticated`) role gets "permission denied for table
-- ..." before RLS is even consulted.
--
-- RLS still decides which rows each user can touch (owner-only);
-- these grants only let the role reach the tables at all.
-- `anon` deliberately gets nothing: Grocer data is signed-in only.
-- Storage needs no grants here: Supabase manages grants on
-- storage.objects itself, and 0001's policies scope access by owner.
--
-- Safe to re-run: granting an existing privilege is a no-op.

grant select, insert, update, delete
  on public.receipts,
     public.receipt_items,
     public.products,
     public.product_aliases
  to authenticated;

grant select
  on public.categories
  to authenticated;
