# Good-first-issue seeds

Maintainers: copy a seed into a labelled issue (`good first issue`)
when ready. Contributors: if no issue exists yet, claim the seed in
a Discussion so two people do not duplicate work. Each seed should
land with a test or a docs/example change the suite can verify.

1. **Myanmar docs review** (already issue #12) — native-speaker pass
   over the Myanmar pages under `docs/mm/`.
2. **Fixture: clean Hebrew page** — like the Punjabi/Odia
   fixtures, embedded subset font, proving no false
   tofu/clipping/bidi findings on correct Hebrew RTL text
   (needs Hebrew added to the probe script ranges first, like
   Gurmukhi and Odia were in v3.3.0).
   (Punjabi/Odia fixtures and the Angular/Ember form recipes
   landed in v3.3.0; Kannada/Gujarati fixtures and the
   SolidStart/Qwik form recipes landed in v3.2.0;
   Malayalam/Telugu fixtures and the Astro/Remix form recipes
   landed in v3.1.0; multi-page docs, Tamil/Sinhala fixtures
   and the SvelteKit/Nuxt form recipes landed in v3.0.0;
   monorepo changed-only docs, Ethiopic/Bengali fixtures and
   the Laravel/Next.js form recipes landed in v2.9.0.)
3. **Fixture: clean Armenian page** — embedded subset font,
   zero findings.
4. **Recipe: Storybook interaction states** — scenario example
   (click + assertVisible) for a Storybook story with an open
   menu/dialog state, matching the form-state recipes.
5. **Recipe: Flutter semantics export** — a worked
   golden + semantics example from a real Flutter project,
   with the Dart exporter snippet verified end to end.
6. **Flutter exporter on a real SDK** — run the README Dart snippet
   against a real Flutter project and report/fix what differs.
7. **Windows path audit** — grep tests/docs for POSIX-only path
   assumptions; fix one, with a Windows-safe assertion.
8. **Showcase first entry** — add your own real project to
   `SHOWCASE.md` (maintainer merges after a quick link check).
