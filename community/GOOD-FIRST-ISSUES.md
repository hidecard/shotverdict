# Good-first-issue seeds

Maintainers: copy a seed into a labelled issue (`good first issue`)
when ready. Contributors: if no issue exists yet, claim the seed in
a Discussion so two people do not duplicate work. Each seed should
land with a test or a docs/example change the suite can verify.

1. **Myanmar docs review** (already issue #12) — native-speaker pass
   over the Myanmar pages under `docs/mm/`.
2. **Fixture: clean Nko page** — like the Thaana/Syriac
   fixtures, embedded subset font, proving no false
   tofu/clipping findings on correct Nko text (needs
   Nko added to the probe script ranges first, like
   Thaana and Syriac were in v3.8.0).
   (Thaana/Syriac fixtures and the Laravel Livewire
   interaction recipe landed in v3.8.0; Mongolian/Tibetan
   fixtures and the Laravel Livewire
   file-upload recipe landed in v3.7.0; Cyrillic/Cherokee
   fixtures, the scenario upload action
   and the Phoenix LiveView file-upload recipe
   landed in v3.6.0; Georgian/Greek fixtures and the Phoenix LiveView
   interaction recipe landed in v3.5.0; Hebrew/Armenian
   fixtures and Storybook/Flutter recipes landed in v3.4.0;
   Punjabi/Odia fixtures and Angular/Ember recipes
   landed in v3.3.0; Kannada/Gujarati fixtures and
   SolidStart/Qwik recipes landed in v3.2.0;
   Malayalam/Telugu fixtures and Astro/Remix recipes
   landed in v3.1.0; multi-page docs, Tamil/Sinhala
   fixtures and SvelteKit/Nuxt recipes landed in v3.0.0;
   monorepo changed-only docs, Ethiopic/Bengali fixtures
   and Laravel/Next.js recipes landed in v2.9.0.)
3. **Fixture: clean Samaritan page** — embedded subset font,
   zero findings.
4. **Recipe: Laravel Inertia interaction states** — scenario
   example (modal open and live-search results states, wait +
   assertVisible, never submits a form).
5. **Flutter exporter on a real SDK** — run the README Dart snippet
   against a real Flutter project and report/fix what differs.
6. **Windows path audit** — grep tests/docs for POSIX-only path
   assumptions; fix one, with a Windows-safe assertion.
7. **Showcase first entry** — add your own real project to
   `SHOWCASE.md` (maintainer merges after a quick link check).
