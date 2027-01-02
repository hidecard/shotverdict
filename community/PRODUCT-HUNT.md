# Product Hunt copy — ShotVerdict v3.8.0 (draft)

Refresh draft for https://www.producthunt.com/products/shotverdict
(previous copy described v1.6.0). Honest numbers only: 28 checks,
real features, no user/metric claims. Paste-ready; the maker
approves before anything is posted.

## Tagline (60 chars max)

Visual QA for AI-built apps, incl. complex scripts

## Description (500 chars max)

ShotVerdict opens your web app at phone and desktop sizes, in
light and dark mode, and runs 28 checks per page: layout overflow,
clipped text, contrast, tap targets, tofu glyphs and line-clipping
for Myanmar/Thai/Arabic scripts, focus visibility, reduced motion,
plus passive security checks (headers, mixed content, insecure
forms). Every finding ships an annotated screenshot crop and a
suggested fix. One command, no cloud, no API key:
npx shotverdict@latest check http://localhost:3000

## Maker comment (pinned)

Hi Product Hunt — maker here. ShotVerdict v3.8.0 is live.

AI coding tools ship pages that look fine in one screenshot and
break on a real phone: horizontal overflow, Myanmar text clipped
by tight line-height, missing glyphs (tofu boxes), tap targets too
small, invisible keyboard focus. ShotVerdict renders every route at
phone + desktop, light + dark, and reports each problem with an
annotated screenshot crop and a suggested fix — deterministic
evidence, no baseline screenshots to maintain.

What's in it now:

- 28 checks: layout, contrast, focus-visible, reduced-motion,
  long-unbroken-string overflow,
  complex-script tofu/line-clipping/bidi, text-expansion and
  font-scale stress renders
- Passive web security QA (headers incl. Permissions-Policy/
  COOP/CORP, SRI, mixed content, insecure forms, cookie flags) —
  passive only, not a pentest
- Framework adapters: Laravel, Next.js, Django, Rails route
  discovery (source-only, confirm-before-start), changed-only
  mode from git diff
- GitHub Action (Marketplace), SARIF for code scanning, baseline
  mode, MCP server for coding agents, Vite plugin, custom-check
  plugin API, Storybook mode, Flutter golden + semantics checks
- VS Code extension with Problems-panel diagnostics and quick
  fixes: https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict
- New in v3.8.0: Thaana + Syriac
  tofu/line-clipping coverage with clean RTL fixtures
  (twenty-six complex scripts), Laravel Livewire
  interaction recipe
- Mongolian/Tibetan (v3.7.0): Mongolian + Tibetan
  tofu/line-clipping coverage with clean fixtures (twenty-four
  complex scripts), Laravel Livewire file-upload recipe
- Cyrillic/Cherokee (v3.6.0): Cyrillic + Cherokee
  tofu/line-clipping coverage with clean fixtures (twenty-two
  complex scripts), scenario upload action, Phoenix LiveView
  file-upload recipe
- Georgian/Greek (v3.5.0): Georgian + Greek
  tofu/line-clipping coverage with clean fixtures (twenty
  complex scripts), Phoenix LiveView interaction-state recipe
- Hebrew/Armenian (v3.4.0): Hebrew + Armenian
  tofu/line-clipping coverage with clean fixtures (eighteen
  complex scripts), Storybook interaction-state + Flutter
  semantics recipes
- Punjabi/Odia (v3.3.0): Punjabi (Gurmukhi) + Odia
  tofu/line-clipping coverage with clean fixtures (sixteen
  complex scripts), Angular + Ember form-state recipes
- Kannada/Gujarati (v3.2.0): Kannada + Gujarati
  tofu/line-clipping coverage with clean fixtures (fourteen
  complex scripts), SolidStart + Qwik City form-state recipes
- Malayalam/Telugu (v3.1.0): Telugu + Malayalam
  tofu/line-clipping coverage with clean fixtures (twelve
  complex scripts), Astro + Remix form-state recipes
- Multi-page docs + Tamil/Sinhala (v3.0.0): multi-page docs (English pages + Myanmar under
  mm/, own navigation per language), Tamil + Sinhala
  tofu/line-clipping coverage with clean fixtures (ten complex
  scripts), SvelteKit + Nuxt form-state recipes
- Clean Ethiopic-only + Bengali-only fixtures, Laravel + Next.js
  recipes, monorepo changed-only (v2.9.0) clean Ethiopic-only + Bengali-only fixtures
  (embedded subset fonts, zero false findings; Bengali
  tofu/line-clipping coverage added), Laravel + Next.js
  server-action form-state recipes, monorepo changed-only
- Clean Arabic-only RTL + Devanagari-only fixtures, Django
  form-state and Rails Turbo form-state recipes (v2.8.0)
- Clean Vue/Svelte/Khmer/Lao fixtures, LiveView form-state +
  baseline-in-CI recipes, VS Code 0.3.0 (v2.7.0)
- Angular, Ember and Phoenix framework adapters (v2.6.0)
  (source-only route discovery, confirm-before-start) — joining
  Laravel, Next.js, Django, Rails, SvelteKit, Nuxt, Astro, Remix,
  SolidStart and Qwik City
- Font-scale sweep (v2.5.0) (130/150/200% text size with a
  100%-vs-200% comparison) and a long-unbroken-string check,
  from community feedback
- Remix + SolidStart + Qwik City adapters (SvelteKit/Nuxt/Astro in
  v2.3.0), plus a live dogfood workflow — ShotVerdict checks its
  own live sites on GitHub Actions weekly and publishes the
  report as an artifact

Free and MIT. No cloud, no API key, no account — screenshots
never leave your machine.

Try it: `npx shotverdict@latest check http://localhost:3000`
Docs (EN + Myanmar): https://hidecard.github.io/shotverdict/
GitHub: https://github.com/hidecard/shotverdict

Feedback and issues very welcome — especially complex-script
fixtures from your language.
