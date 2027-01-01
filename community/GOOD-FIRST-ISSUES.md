# Good-first-issue seeds

Maintainers: copy a seed into a labelled issue (`good first issue`)
when ready. Contributors: if no issue exists yet, claim the seed in
a Discussion so two people do not duplicate work. Each seed should
land with a test or a docs/example change the suite can verify.

1. **Myanmar docs review** (already issue #12) — native-speaker pass
   over the MM half of `docs/index.html`.
2. **Fixture: clean Tamil page** — like the Khmer/Lao/Arabic/
   Devanagari/Bengali fixtures, embedded subset font, proving no
   false tofu/clipping findings on correct Tamil text (needs
   Tamil added to the probe script ranges first, like Bengali
   was in v2.9.0).
   (Monorepo changed-only docs, Ethiopic/Bengali fixtures and the
   Laravel/Next.js form recipes landed in v2.9.0;
   Arabic/Devanagari fixtures and the Django/Rails form recipes
   landed in v2.8.0.)
3. **Recipe: SvelteKit form actions** — scenario example (fill +
   assertVisible) for a SvelteKit `use:enhance` form with
   `form?.error` markup, matching the Laravel/Next.js recipes.
4. **Recipe: Nuxt server-route form states** — same for a Nuxt
   form posting to a server route (waitForSelector on the error
   summary).
5. **Fixture: clean Sinhala page** — embedded subset font,
   conjuncts and stacked marks, zero findings.
6. **Flutter exporter on a real SDK** — run the README Dart snippet
   against a real Flutter project and report/fix what differs.
7. **Windows path audit** — grep tests/docs for POSIX-only path
   assumptions; fix one, with a Windows-safe assertion.
8. **Showcase first entry** — add your own real project to
   `SHOWCASE.md` (maintainer merges after a quick link check).
