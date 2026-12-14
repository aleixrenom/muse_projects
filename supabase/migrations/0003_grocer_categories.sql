-- Grocer categories: plain-English names, no frozen category.
--
-- Agreed 2026-12-14: product categories only (no purpose tag), and
-- frozen food is categorised by what it is, not its temperature
-- (frozen peas -> Fruit & veg, frozen pizza -> Ready meals, ice
-- cream -> Sweets & snacks). Store-cupboard staples were partly
-- split out (canned tuna -> Meat & fish, oat drinks -> Dairy, eggs
-- & alternatives, coffee/tea -> Drinks); what remains is renamed
-- "Dry goods & cooking basics".
--
-- Category slugs stay as they were (produce, dairy-and-eggs, pantry,
-- snacks-and-sweets) so existing products keep pointing at the same
-- rows; only display names and sort order change. The one row
-- removed is 'frozen': products still categorised as frozen are
-- moved to 'other' first, because this migration cannot know what
-- each frozen product actually is — re-categorise them in review
-- next time they appear (the learned alias will then update).
--
-- Safe to re-run: upserts by primary key, the remap matches nothing
-- once done, and deleting an absent row is a no-op.

insert into public.categories (id, display_name, is_food, sort_order) values
  ('produce',          'Fruit & veg',                true,  10),
  ('meat-and-fish',    'Meat & fish',                true,  20),
  ('dairy-and-eggs',   'Dairy, eggs & alternatives', true,  30),
  ('bakery',           'Bakery',                     true,  40),
  ('pantry',           'Dry goods & cooking basics', true,  50),
  ('drinks',           'Drinks',                     true,  60),
  ('snacks-and-sweets','Sweets & snacks',            true,  70),
  ('ready-meals',      'Ready meals',                true,  80),
  ('household',        'Household',                  false, 90),
  ('pet',              'Pet',                        false, 100),
  ('other',            'Other',                      false, 110)
on conflict (id) do update
  set display_name = excluded.display_name,
      is_food = excluded.is_food,
      sort_order = excluded.sort_order;

-- products.category_id is the only foreign key into categories.
update public.products
   set category_id = 'other'
 where category_id = 'frozen';

delete from public.categories
 where id = 'frozen';
