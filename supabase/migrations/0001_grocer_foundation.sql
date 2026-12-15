-- Grocer foundation: receipts, items, products, learned aliases, categories.
--
-- Decisions baked in here (Aleix, 2026-12-12):
--   * Money is always integer cents; quantities are numeric (0.714 kg).
--   * Chain and location are separate ("S-market" vs "Kontula").
--   * Only the loyalty member number's last four digits may be stored
--     (member_last4, to tell who paid). Payment/card details are never
--     stored anywhere in this schema.
--   * Ambiguous lines stay uncategorised until review: receipt_items
--     .product_id is nullable and needs_category flags them. The user's
--     pick is remembered in product_aliases (per chain + raw name).
--   * Categories are a shared, read-only seed list (not per-user), with
--     is_food so non-food spend can be shown separately or toggled in.
--   * Receipt photos live in the private `receipt-photos` storage bucket
--     under `<owner_id>/...`; only the owner can read or write them.
--
-- Row-level security: every owner table is owner-only
-- (auth.uid() = owner_id) for select/insert/update/delete.
--
-- Safe to re-run: tables/indexes use IF NOT EXISTS, policies are
-- dropped and recreated, seeds use ON CONFLICT.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Categories: shared read-only seed list.
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id text primary key,               -- stable slug, e.g. 'produce'
  display_name text not null,
  is_food boolean not null default true,
  sort_order integer not null default 0
);

-- Category slugs are stable historical names; display names are the
-- plain-English labels agreed 2026-12-14 (e.g. slug 'pantry' shows
-- as 'Dry goods & cooking basics'). There is no frozen category:
-- frozen food is categorised by what it is. Existing databases get
-- these names via 0003_grocer_categories.sql.
insert into public.categories (id, display_name, is_food, sort_order) values
  ('produce',          'Fruit & veg',                true,  10),
  ('meat-and-fish',    'Meat & fish',                true,  20),
  ('dairy-and-eggs',   'Dairy, eggs & alternatives', true,  30),
  ('bakery',           'Bakery',                     true,  40),
  ('pantry',           'Dry goods & cooking basics', true,  50),
  ('drinks',           'Drinks',                     true,  60),
  ('snacks-and-sweets','Sweets & snacks',            true,  70),
  ('ready-meals',      'Ready meals',                true,  80),
  ('takeout',          'Takeout',                    true,  85),
  ('household',        'Household',                  false, 90),
  ('pet',              'Pet',                        false, 100),
  ('other',            'Other',                      false, 110)
on conflict (id) do update
  set display_name = excluded.display_name,
      is_food = excluded.is_food,
      sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------
-- Products: the canonical thing a receipt line refers to.
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  category_id text references public.categories (id),
  -- Typical pack size, e.g. 1 (l) or 400 (g); both nullable for loose items.
  typical_amount numeric(12, 3),
  typical_unit text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_owner_idx
  on public.products (owner_id);
create index if not exists products_owner_category_idx
  on public.products (owner_id, category_id);

-- ---------------------------------------------------------------------
-- Receipts: one row per photographed receipt.
-- ---------------------------------------------------------------------
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  chain text not null,               -- e.g. 'S-market', 'K-market', 'Lidl'
  location text,                     -- e.g. 'Kontula'
  purchased_at timestamptz not null,
  total_cents integer not null check (total_cents >= 0),
  currency text not null default 'EUR',
  -- Loyalty member number fragment only; never a full number, never a card.
  member_last4 text check (member_last4 is null or member_last4 ~ '^[0-9]{4}$'),
  payer_label text,                  -- optional human label, e.g. a name
  photo_path text,                   -- path inside the receipt-photos bucket
  -- Duplicate guard: hash of chain + purchased_at + total (+ member_last4).
  fingerprint text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, fingerprint)
);

create index if not exists receipts_owner_purchased_idx
  on public.receipts (owner_id, purchased_at desc);
create index if not exists receipts_owner_chain_idx
  on public.receipts (owner_id, chain);

-- ---------------------------------------------------------------------
-- Receipt items: one row per printed line.
-- ---------------------------------------------------------------------
create table if not exists public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  receipt_id uuid not null references public.receipts (id) on delete cascade,
  -- Null until review assigns a product (see needs_category).
  product_id uuid references public.products (id) on delete set null,
  raw_name text not null,            -- exactly as printed, e.g. 'TONNIKALA MOUSSE'
  quantity numeric(12, 3) not null default 1 check (quantity > 0),
  unit text not null default 'pcs',  -- 'pcs', 'kg', 'l', ...
  unit_price_cents integer check (unit_price_cents is null or unit_price_cents >= 0),
  line_total_cents integer not null, -- what was actually paid for the line
  discount_cents integer not null default 0 check (discount_cents >= 0),
  deposit_cents integer not null default 0 check (deposit_cents >= 0),
  vat_rate numeric(5, 2),            -- e.g. 13.50 food, 25.50 household
  needs_category boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists receipt_items_receipt_idx
  on public.receipt_items (receipt_id);
create index if not exists receipt_items_owner_product_idx
  on public.receipt_items (owner_id, product_id);
create index if not exists receipt_items_owner_needs_category_idx
  on public.receipt_items (owner_id) where needs_category;

-- ---------------------------------------------------------------------
-- Product aliases: learned mapping from a chain's raw receipt name to a
-- product. This is where "TONNIKALA MOUSSE at S-market = tuna cat mousse,
-- Pet" lives after the user teaches it once in review.
-- ---------------------------------------------------------------------
create table if not exists public.product_aliases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  chain text not null,
  raw_name text not null,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One mapping per owner + chain + raw name, case-insensitively.
create unique index if not exists product_aliases_owner_chain_raw_uidx
  on public.product_aliases (owner_id, lower(chain), lower(raw_name));
create index if not exists product_aliases_product_idx
  on public.product_aliases (product_id);

-- ---------------------------------------------------------------------
-- updated_at maintenance.
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists receipts_set_updated_at on public.receipts;
create trigger receipts_set_updated_at
  before update on public.receipts
  for each row execute function public.set_updated_at();

drop trigger if exists receipt_items_set_updated_at on public.receipt_items;
create trigger receipt_items_set_updated_at
  before update on public.receipt_items
  for each row execute function public.set_updated_at();

drop trigger if exists product_aliases_set_updated_at on public.product_aliases;
create trigger product_aliases_set_updated_at
  before update on public.product_aliases
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Row-level security: owner-only on every owner table.
-- Categories are readable by any signed-in user and writable by nobody
-- through the API (seeded here, changed by future migrations).
-- ---------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.product_aliases enable row level security;

drop policy if exists "categories readable by signed-in users" on public.categories;
create policy "categories readable by signed-in users"
  on public.categories for select
  to authenticated
  using (true);

drop policy if exists "products owner only" on public.products;
create policy "products owner only"
  on public.products for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "receipts owner only" on public.receipts;
create policy "receipts owner only"
  on public.receipts for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Items additionally must belong to a receipt the same user owns, so a
-- row can never be attached to somebody else's receipt.
drop policy if exists "receipt items owner only" on public.receipt_items;
create policy "receipt items owner only"
  on public.receipt_items for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (
    auth.uid() = owner_id
    and exists (
      select 1 from public.receipts r
      where r.id = receipt_id and r.owner_id = auth.uid()
    )
  );

drop policy if exists "product aliases owner only" on public.product_aliases;
create policy "product aliases owner only"
  on public.product_aliases for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (
    auth.uid() = owner_id
    and exists (
      select 1 from public.products p
      where p.id = product_id and p.owner_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------
-- Private storage bucket for receipt photos.
-- Path convention: `<owner_id>/<receipt_id>.jpg`. Policies below only
-- allow access inside the caller's own folder.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('receipt-photos', 'receipt-photos', false)
on conflict (id) do update set public = false;

drop policy if exists "receipt photos owner read" on storage.objects;
create policy "receipt photos owner read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'receipt-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "receipt photos owner insert" on storage.objects;
create policy "receipt photos owner insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'receipt-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "receipt photos owner update" on storage.objects;
create policy "receipt photos owner update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'receipt-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'receipt-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "receipt photos owner delete" on storage.objects;
create policy "receipt photos owner delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'receipt-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
