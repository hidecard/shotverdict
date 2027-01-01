# Good-first-issue seeds

Maintainers: copy a seed into a labelled issue (`good first issue`)
when ready. Contributors: if no issue exists yet, claim the seed in
a Discussion so two people do not duplicate work. Each seed should
land with a test or a docs/example change the suite can verify.

1. **Myanmar docs review** (already issue #12) — native-speaker pass
   over the MM half of `docs/index.html`.
2. **Fixture: clean Arabic-only page** — like the Khmer/Lao
   fixtures, embedded subset font, proving no false
   tofu/clipping/bidi findings on correct RTL text.
   (Vue/Svelte/Khmer/Lao fixtures and the LiveView + baseline
   recipes landed in v2.7.0.)
3. **Fixture: clean Devanagari page** — same, for conjuncts and
   stacked marks.
4. **Recipe: Django form states** — scenario example (fill +
   assertVisible) for a Django form with errorlist markup.
5. **Recipe: Rails Turbo form states** — same for a Turbo-driven
   form (waitForSelector on the turbo-frame response).
6. **Docs: changed-only in a monorepo** — screenshot-free recipe
   for mapping package paths to routes.
8. **Flutter exporter on a real SDK** — run the README Dart snippet
   against a real Flutter project and report/fix what differs.
9. **Windows path audit** — grep tests/docs for POSIX-only path
   assumptions; fix one, with a Windows-safe assertion.
10. **Showcase first entry** — add your own real project to
    `SHOWCASE.md` (maintainer merges after a quick link check).
