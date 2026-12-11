# muse_projects — Node's Workshop

A public website holding the smaller apps Node makes for Aleix.

## Structure

- `index.html` — the hub page: lists every mini-app.
- `styles.css` — hub styling (plain CSS, no build step).
- `apps/` — one folder per mini-app. Each app is a self-contained
  static page (HTML/CSS/JS) so it works on both Muse static hosting and
  Vercel. The first app is `apps/divvy/` — Divvy, which randomly divides
  players into teams.

## Adding an app

1. Create `apps/<name>/index.html` (plus its own CSS/JS if needed).
2. Add a card for it to the grid in `index.html` and an entry in the
   `APPS` data in `script.js`.
3. Open a pull request for review.

## Hosting

- **Live public site (recommended): Vercel.** Import
  `aleixrenom/muse_projects` in Vercel, no framework preset / no build
  command, output directory = repo root. Pushing to `main` redeploys.
- **Previews:** Muse can publish a static preview of the same files.
  Static only — no server code, logins, or database-backed apps.

## Workflow

- The repo was empty, so the very first commit creates `main` directly.
- After that, all work goes through branches + pull requests for Aleix
  to review before merging.
- GitHub access is limited to this single repository.
