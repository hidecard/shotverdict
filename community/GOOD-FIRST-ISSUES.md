# Good-first-issue seeds

Maintainers: copy a seed into a labelled issue (`good first issue`)
when ready. Contributors: if no issue exists yet, claim the seed in
a Discussion so two people do not duplicate work. Each seed should
land with a test or a docs/example change the suite can verify.

1. **Myanmar docs review** (already issue #12) — native-speaker pass
   over the MM half of `docs/index.html`.
2. **Fixture: clean Vue/Nuxt-content page** — like the Thai/Khmer
   fixture, proving no false positives on a typical Nuxt page.
   (Angular/Ember/Phoenix examples landed in v2.6.0.)
3. **Fixture: clean Svelte page** — same, SvelteKit-shaped markup.
4. **Recipe: Phoenix LiveView form states** — scenario example
   (fill + assertVisible) for a LiveView form, screenshot-free.
5. **Fixture: clean Khmer-only page** — like the Thai/Khmer fixture,
   proving no false tofu/clipping on correct Khmer text.
6. **Fixture: clean Lao page** — same, for Lao stacked marks.
7. **Docs: baseline-in-CI walkthrough screenshot-free recipe** —
   expand the Action recipes with a baseline example.
8. **Flutter exporter on a real SDK** — run the README Dart snippet
   against a real Flutter project and report/fix what differs.
9. **Windows path audit** — grep tests/docs for POSIX-only path
   assumptions; fix one, with a Windows-safe assertion.
10. **Showcase first entry** — add your own real project to
    `SHOWCASE.md` (maintainer merges after a quick link check).
