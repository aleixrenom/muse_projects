-- Grocer: add the Takeout category (12th).
--
-- Agreed 2026-12-15: takeout counts as groceries and Aleix wants
-- the data separate from grocery-store Ready meals — a EUR 4 ready
-- meal is "didn't cook, cheap", an EUR 18 pizza delivery is
-- "didn't cook, treat". Takeout = food from a restaurant, cafe or
-- fast-food place, eaten as-is (pizza delivery, burgers, sushi
-- takeaway, cafe lunch); the same dish bought in a grocery store
-- stays Ready meals. is_food = true, so the dashboard's non-food
-- toggle never excludes it. Sort order 85 sits it after Ready
-- meals (80) and before Household (90) without renumbering.
--
-- Safe to re-run: upsert by primary key. Until this runs, the
-- category dropdown (read from the database) will not offer
-- Takeout, and saving a product as Takeout would fail the
-- products.category_id foreign key — run this before entering
-- takeout purchases.

insert into public.categories (id, display_name, is_food, sort_order) values
  ('takeout', 'Takeout', true, 85)
on conflict (id) do update
  set display_name = excluded.display_name,
      is_food = excluded.is_food,
      sort_order = excluded.sort_order;
