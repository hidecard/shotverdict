# Good-first-issue seeds

Maintainers: copy a seed into a labelled issue (`good first issue`)
when ready. Contributors: if no issue exists yet, claim the seed in
a Discussion so two people do not duplicate work. Each seed should
land with a test or a docs/example change the suite can verify.

1. **Myanmar docs review** (already issue #12) — native-speaker pass
   over the Myanmar pages under `docs/mm/`.
2. **Fixture: clean Kannada page** — like the Malayalam/Telugu
   fixtures, embedded subset font, proving no false
   tofu/clipping findings on correct Kannada text (needs
   Kannada added to the probe script ranges first, like Telugu
   and Malayalam were in v3.1.0).
   (Malayalam/Telugu fixtures and the Astro/Remix form recipes
   landed in v3.1.0; multi-page docs, Tamil/Sinhala fixtures and
   the SvelteKit/Nuxt form recipes landed in v3.0.0; monorepo
   changed-only docs, Ethiopic/Bengali fixtures and the
   Laravel/Next.js form recipes landed in v2.9.0.)
3. **Recipe: SolidStart form states** — scenario example (fill +
   assertVisible) for a SolidStart action form with an error
   summary, matching the Astro/Remix recipes.
4. **Recipe: Qwik City form states** — same for a Qwik City
   `routeAction$` form (error summary).
5. **Fixture: clean Gujarati page** — embedded subset font,
   conjuncts and stacked marks, zero findings.
6. **Flutter exporter on a real SDK** — run the README Dart snippet
   against a real Flutter project and report/fix what differs.
7. **Windows path audit** — grep tests/docs for POSIX-only path
   assumptions; fix one, with a Windows-safe assertion.
8. **Showcase first entry** — add your own real project to
   `SHOWCASE.md` (maintainer merges after a quick link check).
