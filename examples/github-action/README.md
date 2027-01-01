# ShotVerdict GitHub Action recipes

Marketplace: https://github.com/marketplace/actions/shotverdict
Copy one file to `.github/workflows/` in your repo and start your
app before the ShotVerdict step (the Action checks a running URL; it
does not start your server).

- [`basic.yml`](basic.yml) — gate every PR on error findings.
- [`changed-only.yml`](changed-only.yml) — check only routes the PR
  diff can affect (needs `fetch-depth: 0`); shared/unrecognised
  changes widen to all routes, docs-only changes check nothing and
  say so.
- [`sarif.yml`](sarif.yml) — also upload SARIF to GitHub code
  scanning (needs `security-events: write`).
- [`monorepo-changed-only.yml`](monorepo-changed-only.yml) —
  changed-only in a monorepo: one job per app, `apps/<name>/`
  prefixes stripped before route mapping, shared-package changes
  widen to all routes.
- [`baseline.yml`](baseline.yml) — adopt on an app with known
  findings: only NEW findings fail; shrink the committed baseline
  as you fix them.

Pin a version (`@v3.2.0`) so a new release never changes your gate
silently. Adopting on an app with known findings? Record a baseline
first: `shotverdict check <url> --write-baseline shotverdict-baseline.json`,
commit it, and pass `baseline: shotverdict-baseline.json`.
