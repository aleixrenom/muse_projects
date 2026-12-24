# muse_projects — Widget's Workshop

A public website holding the smaller apps Widget makes for Aleix.
Live at https://museprojects.vercel.app/

## Tech stack

- **Vite + React + TypeScript**, in **multi-page mode**: the homepage and
  every mini-app are separate entry points with their own URL and bundle,
  sharing components, themes and helpers from `src/shared`.
- **Vercel** hosts the production build (`dist/`). Pushing to `main`
  redeploys production; pushing to any other branch creates a preview
  deployment (behind Vercel sign-in).
- Data that only needs to live on one device uses `localStorage`
  (see `src/shared/lib/storage.ts`). A shared database can be added later
  behind the same component structure.

## Structure

- `index.html` — homepage entry point (`/`), mounting `src/home/main.tsx`.
- `apps/<name>/index.html` — one entry point per mini-app, served at
  `/apps/<name>/`. Direct links and refreshes work because each app is a
  real page, not a client-side route.
- `src/home/` — the Workshop shelf: header, search, app cards, app modal.
  `src/home/apps.tsx` is the registry assembling each app's own card
  config (`src/apps/<name>/workshopApp.tsx`) in display order.
- `src/apps/<name>/` — each mini-app's components and styles.
  Divvy (`src/apps/divvy/`) randomly divides players into teams;
  Dicey Sums (`src/apps/dicey/`) practises quick d20 + d10 addition;
  Cycle (`src/apps/cycle/`) teaches the menstrual cycle as four
  seasons, estimating today's phase from the latest period's first
  day (stored only in the device's `localStorage`); Dice roller
  (`src/apps/dice-roller/`) rolls configured tabletop roll lines —
  D&D-style totals, Blades-style pools, percentile roll-under — in
  categories and accordion groups, installable as a PWA with offline
  support scoped to `/apps/dice-roller/`.
- `src/shared/` — the design system every page shares:
  - `theme/` — the Workshop themes in three families: Studio (Light,
    Dark — the very default design language), Glass (Daybreak,
    Midnight, Blossom), and Character (Paper, Starship, Wood).
    A family is a design language; themes inside it are palettes.
    `ThemeProvider`/`useTheme` and the theme tokens live in
    `themes.css`. The chosen theme persists
    workshop-wide in `localStorage`; until one is picked, the site
    follows the system light/dark setting. The drawer's "Theme link"
    action copies a shareable `?theme=…` link that applies and saves
    that theme for whoever opens it, then strips the parameter
    (`src/shared/theme/themeLink.ts`).
  - `components/` — `AppHeader` (thin bar: back arrow, app name, theme
    button), `ThemeDrawer`, `IconButton`, `Pill`, `InlineNameField`,
    and the shared SVG icons.
  - `lib/` — small shared helpers: guarded localStorage access and
    clipboard copying with a legacy fallback.
- `vite.config.ts` — multi-page inputs; `vercel.json` — Vercel build config.

## Adding an app

1. Create `apps/<name>/index.html` (copy Divvy's, change the title and
   script path) and `src/apps/<name>/main.tsx` mounting your app inside
   `<ThemeProvider>`, with `<AppHeader appName="…" />` at the top.
2. Add the new HTML file to the `input` map in `vite.config.ts`.
3. Give it a homepage card: create `src/apps/<name>/workshopApp.tsx`
   with its card entry (copy an existing app's) and add one line for
   it in the registry in `src/home/apps.tsx`, in display order.
4. Work on a fresh feature branch and iterate against its Vercel
   preview; open a pull request from that same branch when it is ready
   for review.

## Development

```sh
npm install
npm run dev        # local dev server with hot reload
npm run typecheck  # TypeScript check
npm test           # unit tests (Vitest, run once)
npm run build      # typecheck + production build into dist/
npm run preview    # serve the production build locally
```

## Testing

`npm test` runs the Vitest suite once (config: `vitest.config.ts`).
Tests cover **pure logic only** — the places where a wrong answer is
silent: Grocer aggregation/month bucketing and its display toggles,
the payment-card payer guard and extraction sanitising, Cycle's date
and phase maths, Dicey's rolls, Divvy's shuffle, theme-link parsing.
There are deliberately no UI or snapshot tests: look and feel are
judged on the branch preview, and snapshots would break on every
tweak.

Tests live next to the code they cover — `src/apps/<name>/*.test.ts`
for each mini-app, shared logic under `src/shared/`, server logic
under `api/`. When adding logic with a right and wrong answer, add
its test beside it; randomness and clocks are injected or faked so
tests stay deterministic. Run `npm test` alongside typecheck and
build before pushing.

## Workflow

- One fresh feature branch per change: push small commits freely and
  test against that branch's stable Vercel preview URL. No pull request
  per tweak, and no permanent preview branch.
- When a change is ready, open one pull request for Aleix to review.
  Merging to `main` deploys to production.
- GitHub access is limited to this single repository.

## Code conventions

- Human-readable first: descriptive component/function names,
  single-purpose functions, and small lean files over clever compact code.
- Doc comments (TSDoc style) explain purpose — especially for shared
  components, hooks, theme/persistence logic, and non-obvious behaviour
  such as Divvy's shuffle animation and localStorage compatibility.
- Reuse the shared design system before adding app-local equivalents:
  if a second app needs it, it belongs in `src/shared`.
- Keep the design philosophy: clean and minimal, light and airy,
  glass-like and round, mobile-first, with smooth tactile animations.
  Prefer press feedback that responds on pointer-down, and avoid
  backdrop blur on many small elements (it costs mobile repaint time).

## Grocer setup

Grocer (receipt scanning, spending graphs, grocery chat) is the first
app with a backend. The foundation is in place; it needs accounts and
keys that only Aleix creates. **Add every key value directly in
Vercel (and Supabase) yourself — never share secret values in chat.**

1. **Supabase project.** Create a project at supabase.com (free tier,
   EU region). In the SQL editor, run the migrations in
   `supabase/migrations/` in order (`0001_grocer_foundation.sql`,
   then `0002_grocer_grants.sql`, then `0003_grocer_categories.sql`,
   then `0004_grocer_chat_context.sql`, then
   `0005_grocer_takeout_category.sql`, then
   `0006_grocer_payer_names.sql`, and any later ones). The
   0004 migration adds the chatbot's per-user context note table;
   chat works without it, but the note cannot be saved until it
   runs. The 0006 migration adds who-paid name mappings (payment
   card last-four to a name; several numbers can share a name);
   without it, Who paid shows card numbers and the name editor
   explains the missing step. Takeout counts as food but is
   excluded from dashboard totals by default — the Display options
   "Include Takeout" toggle turns it on. Saved purchases (the quiet
   button at the top right of the Receipts box) lists a chosen month's
   purchases for checking, editing, or deleting; no migration is
   needed for it. They create
   the tables, row-level security (owner-only), the seeded categories
   (Fruit & veg; Meat & fish; Dairy, eggs & alternatives; Bakery;
   Dry goods & cooking basics; Drinks; Sweets & snacks; Ready meals;
   Takeout; Household; Pet; Other — no frozen category, frozen food is
   categorised by what it is),
   the private `receipt-photos` storage bucket, and the table grants
   the signed-in role needs (without them: "permission denied for
   table ...").
2. **Auth settings (Supabase dashboard), in this order.**
   Authentication → URL Configuration: set the Site URL to where
   Grocer actually runs — while it is unmerged that is the branch
   preview,
   `https://museprojects-git-grocer-foundation-aleixrenoms-projects.vercel.app/apps/grocer/`
   (flip it to `https://museprojects.vercel.app/apps/grocer/` once
   merged; invite emails always land on the Site URL, so a
   production Site URL 404s until then). Add redirect URLs for that
   exact preview, production, and previews generally:
   `https://museprojects.vercel.app/apps/grocer/` and
   `https://museprojects-git-*-aleixrenoms-projects.vercel.app/apps/grocer/`.
   Then Authentication → Users → Add user → Send invitation to
   yourself — this must happen **before** disabling sign-ups, because
   a first magic link creates the account and fails with "Signups
   not allowed" once sign-ups are off. Finally Authentication →
   Sign In / Providers: keep Email enabled (magic links), turn
   "Allow new users to sign up" and anonymous sign-ins off.
   Note: Supabase's built-in email sender allows only **2 auth
   emails per hour** for the whole project (invites and magic links
   share the cap), so during setup check the URL configuration
   before requesting a link, and request one at a time.
3. **Gemini API key.** Create one in Google AI Studio.
4. **Vercel environment variables** (Project Settings → Environment
   Variables, for Production and Preview; see `.env.example`):
   - `VITE_SUPABASE_URL` and `SUPABASE_URL` — the project URL
     (Supabase → Project Settings → API).
   - `VITE_SUPABASE_ANON_KEY` and `SUPABASE_ANON_KEY` — the anon
     public key from the same page. (Browser-safe; row-level
     security protects the data.)
   - `AUTH_ALLOWED_EMAILS` — `aleixrenom@gmail.com`
   - `GEMINI_API_KEY` — server-only; never prefix it with `VITE_`.
   - `GEMINI_MODELS` — optional extraction model chain,
     comma-separated, tried in order on transient failure
     (default `gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.8-flash,gemini-3.6-flash`).
     Legacy `GEMINI_MODEL` + `GEMINI_FALLBACK_MODEL` (one model or
     comma list; empty fallback disables) still work when
     `GEMINI_MODELS` is unset.
   - `GEMINI_CHAT_MODELS` — optional chatbot model chain
     (default `gemini-3.8-flash,gemini-3.6-flash,gemini-4-hydrogen,gemini-3.5-flash-lite,gemini-3.1-flash-lite`).
     Legacy `GEMINI_CHAT_MODEL` + `GEMINI_CHAT_FALLBACK_MODEL`
     likewise. The whole chain shares a 50s deadline inside the
     60s function budget, each model getting an equal slice of the
     remaining time.
5. Redeploy (push any commit, or Vercel → Deployments → Redeploy) so
   the build picks up the `VITE_` values, then open Grocer and sign
   in with the magic link.

Code layout for the backend: `src/shared/db/` (browser Supabase
client + Grocer row types), `src/shared/auth/` (magic-link sign-in +
session hook), and `api/_lib/` (server-only: JWT verification +
allowlist, rate limiter, Gemini structured-output client for
extraction, Gemini function-calling client + read-only aggregate
tools for the chatbot). API routes under `api/` must verify the
caller with `requireAuthenticatedUser` and rate-limit anything that
spends money. The chatbot answers from tool aggregates over the
user's own rows (queried with their JWT, so RLS applies), never from
a database dump; conversations are session-only, and its one
persistent state is the per-user context note, which the bot may
only propose changes to — the user saves them.
