# Good-first-issue seeds

Maintainers: copy a seed into a labelled issue (`good first issue`)
when ready. Contributors: if no issue exists yet, claim the seed in
a Discussion so two people do not duplicate work. Each seed should
land with a test or a docs/example change the suite can verify.

1. **Myanmar docs review** (already issue #12) — native-speaker pass
   over the Myanmar pages under `docs/mm/`.
2. **Fixture: clean Georgian page** — like the Hebrew/Armenian
   fixtures, embedded subset font, proving no false
   tofu/clipping findings on correct Georgian text (needs
   Georgian added to the probe script ranges first, like
   Hebrew and Armenian were in v3.4.0).
   (Hebrew/Armenian fixtures and the Storybook/Flutter
   recipes landed in v3.4.0; Punjabi/Odia fixtures and the
   Angular/Ember form recipes landed in v3.3.0;
   Kannada/Gujarati fixtures and the SolidStart/Qwik form
   recipes landed in v3.2.0; Malayalam/Telugu fixtures and
   the Astro/Remix form recipes landed in v3.1.0; multi-page
   docs, Tamil/Sinhala fixtures and the SvelteKit/Nuxt form
   recipes landed in v3.0.0; monorepo changed-only docs,
   Ethiopic/Bengali fixtures and the Laravel/Next.js form
   recipes landed in v2.9.0.)
3. **Fixture: clean Greek page** — embedded subset font,
   zero findings.
4. **Recipe: Phoenix LiveView interaction states** — scenario
   example beyond the form recipe (modal open + assertVisible).
5. **Flutter exporter on a real SDK** — run the README Dart snippet
   against a real Flutter project and report/fix what differs.
6. **Windows path audit** — grep tests/docs for POSIX-only path
   assumptions; fix one, with a Windows-safe assertion.
7. **Showcase first entry** — add your own real project to
   `SHOWCASE.md` (maintainer merges after a quick link check).
