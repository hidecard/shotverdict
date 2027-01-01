# Good-first-issue seeds

Maintainers: copy a seed into a labelled issue (`good first issue`)
when ready. Contributors: if no issue exists yet, claim the seed in
a Discussion so two people do not duplicate work. Each seed should
land with a test or a docs/example change the suite can verify.

1. **Myanmar docs review** (already issue #12) — native-speaker pass
   over the MM half of `docs/index.html`.
2. **Docs: changed-only in a monorepo** — screenshot-free recipe
   for mapping package paths to routes.
   (Arabic/Devanagari fixtures and the Django/Rails form recipes
   landed in v2.8.0; Vue/Svelte/Khmer/Lao fixtures and the
   LiveView + baseline recipes landed in v2.7.0.)
3. **Fixture: clean Ethiopic page** — like the Khmer/Lao/Arabic/
   Devanagari fixtures, embedded subset font, proving no false
   tofu/clipping findings on correct Amharic text.
4. **Recipe: Laravel form states** — scenario example (fill +
   assertVisible) for a Laravel form with `@error` markup,
   matching the Django/Rails/Phoenix recipes.
5. **Recipe: Next.js server-action form states** — same for a
   server-action form (waitForSelector on the error summary).
6. **Fixture: clean Bengali page** — embedded subset font,
   conjuncts and stacked marks, zero findings.
7. **Flutter exporter on a real SDK** — run the README Dart snippet
   against a real Flutter project and report/fix what differs.
8. **Windows path audit** — grep tests/docs for POSIX-only path
   assumptions; fix one, with a Windows-safe assertion.
9. **Showcase first entry** — add your own real project to
    `SHOWCASE.md` (maintainer merges after a quick link check).
