# Changelog

## v3.8.0

Thaana/Syriac coverage + Laravel Livewire interaction
recipe. 28 checks (unchanged).

- **Thaana + Syriac coverage**: `tofu-glyph` and
  `line-clipping` now cover Thaana (U+0780–U+07BF, Dhivehi
  vowel marks) and Syriac (U+0700–U+074F plus supplement
  U+0860–U+086F, vowel points) alongside Myanmar, Thai,
  Khmer, Lao, Arabic, Devanagari, Bengali, Tamil, Telugu,
  Malayalam, Kannada, Gujarati, Gurmukhi, Odia, Sinhala,
  Hebrew, Armenian, Georgian, Greek, Cyrillic, Cherokee,
  Mongolian, Tibetan and Ethiopic — twenty-six complex
  scripts; the Flutter text-width estimate counts
  Thaana/Syriac base glyphs at 0.65.
- **Clean fixtures** (good-first seeds landed):
  `clean-thaana.html` (Thaana only, RTL, Dhivehi vowel
  marks) and `clean-syriac.html` (Syriac only, RTL, vowel
  points) — both embed Noto subset fonts (OFL;
  `scripts/make-fixture-fonts.py` now also injects
  `thaana-subset` and `syriac-subset`, and the tofu-box
  font maps Thaana/Syriac codepoints too). Both: zero
  findings across phone/desktop x light/dark.
- **Recipe**: Laravel Livewire interaction states
  (`examples/laravel/livewire-interaction.config.json` —
  modal open and live-search results states as labelled
  renders; the form is never submitted, but live search is
  a real server round-trip — dev/test only).
- Community good-first seeds refreshed (Thaana/Syriac
  fixtures and Livewire interaction recipe landed; new
  Nko/Samaritan fixture and Inertia interaction seeds).
  Dev.to/Reddit update drafts refreshed under `community/`
  (drafts only, nothing posted). Docs EN+MM (all pages:
  version badge, footer, script lists, index callout),
  README, skill and Product Hunt draft updated;
  version/Action/MCP pins swept to 3.8.0. Showcase
  screenshots remain the labelled v2.1.0 run; VS Code 0.4.0
  pins CLI 3.0.0.

## v3.7.0

Mongolian/Tibetan coverage + Laravel Livewire file-upload
recipe. 28 checks (unchanged).

- **Mongolian + Tibetan coverage**: `tofu-glyph` and
  `line-clipping` now cover Mongolian (U+1800–U+18AF) and
  Tibetan (U+0F00–U+0FFF, incl. stacked subjoined
  consonants) alongside Myanmar, Thai, Khmer, Lao, Arabic,
  Devanagari, Bengali, Tamil, Telugu, Malayalam, Kannada,
  Gujarati, Gurmukhi, Odia, Sinhala, Hebrew, Armenian,
  Georgian, Greek, Cyrillic, Cherokee and Ethiopic —
  twenty-four complex scripts; the Flutter text-width
  estimate counts Mongolian/Tibetan base glyphs at 0.65.
- **Clean fixtures** (good-first seeds landed):
  `clean-mongolian.html` (Mongolian only, incl. Mongolian
  digits; rendered horizontally with generous line-height —
  traditional Mongolian is vertical, noted in the fixture)
  and `clean-tibetan.html` (Tibetan only, stacked subjoined
  consonants, Tibetan digits) — both embed Noto subset
  fonts (OFL; `scripts/make-fixture-fonts.py` now also
  injects `mongolian-subset` and `tibetan-subset`, and the
  tofu-box font maps Mongolian/Tibetan codepoints too).
  Both: zero findings across phone/desktop x light/dark.
- **Recipe**: Laravel Livewire file-upload states
  (`examples/laravel/livewire-upload.config.json` — upload
  selected and progress states as labelled renders, with a
  bundled throwaway `upload-sample.txt`; the form is never
  submitted, but the file is really sent as a temporary
  upload — dev/test only).
- Community good-first seeds refreshed (Mongolian/Tibetan
  fixtures and Livewire file-upload recipe landed; new
  Thaana/Syriac fixture and Livewire interaction seeds).
  Dev.to/Reddit update drafts added under `community/`
  (drafts only, nothing posted). Docs EN+MM (all pages:
  version badge, footer, script lists, index callout),
  README, skill and Product Hunt draft updated;
  version/Action/MCP pins swept to 3.7.0. Showcase
  screenshots remain the labelled v2.1.0 run; VS Code 0.4.0
  pins CLI 3.0.0.

## v3.6.0

Cyrillic/Cherokee coverage + scenario upload action + Phoenix
LiveView file-upload recipe. 28 checks (unchanged).

- **Cyrillic + Cherokee coverage**: `tofu-glyph` and
  `line-clipping` now cover Cyrillic (U+0400–U+04FF plus
  supplement and extensions) and Cherokee (U+13A0–U+13FF
  plus supplement) alongside Myanmar, Thai, Khmer, Lao,
  Arabic, Devanagari, Bengali, Tamil, Telugu, Malayalam,
  Kannada, Gujarati, Gurmukhi, Odia, Sinhala, Hebrew,
  Armenian, Georgian, Greek and Ethiopic — twenty-two
  complex scripts; the Flutter text-width estimate counts
  Cyrillic/Cherokee base glyphs at 0.65.
- **Clean fixtures** (good-first seeds landed):
  `clean-cyrillic.html` (Cyrillic only) and
  `clean-cherokee.html` (Cherokee only) — both embed Noto
  subset fonts (OFL; `scripts/make-fixture-fonts.py` now
  also injects `cyrillic-subset` and `cherokee-subset`, and
  the tofu-box font maps Cyrillic/Cherokee codepoints too).
  Both: zero findings across phone/desktop x light/dark.
- **Scenario `upload` action**: `{ "type": "upload",
  "selector": "input[type=file]", "value": "<local path>" }`
  sets a local test file on a file input before checks
  (config, MCP and schema updated). The file is sent to the
  target app exactly as a user picking it would — use a
  throwaway test file against dev/test only.
- **Recipe**: Phoenix LiveView file-upload states
  (`examples/phoenix/liveview-upload.config.json` — upload
  selected and progress states as labelled renders, with a
  bundled throwaway `upload-sample.txt`; never submits the
  form).
- Community good-first seeds refreshed (Cyrillic/Cherokee
  fixtures and LiveView file-upload recipe landed). Docs
  EN+MM (all pages: version badge, footer, script lists,
  index callout), README, skill and Product Hunt draft
  updated; version/Action/MCP pins swept to 3.6.0.
  Showcase screenshots remain the labelled v2.1.0 run;
  VS Code 0.4.0 pins CLI 3.0.0.

## v3.5.0

Georgian/Greek coverage + Phoenix LiveView interaction recipe.
28 checks (unchanged).

- **Georgian + Greek coverage**: `tofu-glyph` and
  `line-clipping` now cover Georgian (U+10A0–U+10FF plus
  Mtavruli and Nuskhuri) and Greek (U+0370–U+03FF plus
  Greek Extended, incl. tonos stacked marks) alongside
  Myanmar, Thai, Khmer, Lao, Arabic, Devanagari, Bengali,
  Tamil, Telugu, Malayalam, Kannada, Gujarati, Gurmukhi,
  Odia, Sinhala, Hebrew, Armenian and Ethiopic — twenty
  complex scripts; the Flutter text-width estimate counts
  Georgian/Greek base glyphs at 0.65.
- **Clean fixtures** (good-first seeds landed):
  `clean-georgian.html` (Georgian only) and
  `clean-greek.html` (Greek only, tonos marks) — both embed
  Noto subset fonts (OFL; `scripts/make-fixture-fonts.py`
  now also injects `georgian-subset` and `greek-subset`,
  and the tofu-box font maps Georgian/Greek codepoints
  too). Both: zero findings across phone/desktop x
  light/dark.
- **Recipe**: Phoenix LiveView interaction states
  (`examples/phoenix/liveview-interaction.config.json` —
  modal open and live-search results states as labelled
  renders, wait + assertVisible, Escape closes the modal;
  never submits a form).
- Community good-first seeds refreshed (Georgian/Greek
  fixtures and Phoenix LiveView interaction recipe landed).
  Docs EN+MM (all pages: version badge, footer, script
  lists, index callout), README, skill and Product Hunt
  draft updated; version/Action/MCP pins swept to 3.5.0.
  Showcase screenshots remain the labelled v2.1.0 run;
  VS Code 0.4.0 pins CLI 3.0.0.

## v3.4.0

Hebrew/Armenian coverage + Storybook/Flutter recipes. 28
checks (unchanged).

- **Hebrew + Armenian coverage**: `tofu-glyph` and
  `line-clipping` now cover Hebrew (U+0590–U+05FF plus
  presentation forms, incl. niqqud stacked marks) and
  Armenian (U+0530–U+058F plus ligatures) alongside Myanmar,
  Thai, Khmer, Lao, Arabic, Devanagari, Bengali, Tamil,
  Telugu, Malayalam, Kannada, Gujarati, Gurmukhi, Odia,
  Sinhala and Ethiopic — eighteen complex scripts; the
  Flutter text-width estimate counts Hebrew/Armenian base
  glyphs at 0.65.
- **Clean fixtures** (good-first seeds landed):
  `clean-hebrew.html` (Hebrew only, RTL, niqqud) and
  `clean-armenian.html` (Armenian only, ligature forms) —
  both embed Noto subset fonts (OFL;
  `scripts/make-fixture-fonts.py` now also injects
  `hebrew-subset` and `armenian-subset`, and the tofu-box
  font maps Hebrew/Armenian codepoints too). Both: zero
  findings across phone/desktop x light/dark.
- **Recipes**: Storybook interaction states
  (`examples/storybook/interaction-states.config.json` —
  menu and dialog open states as labelled renders, wait +
  assertVisible, Escape closes the dialog; never submits a
  form) and a Flutter semantics export example
  (`examples/flutter/home.semantics.json` — worked export
  shape; a format example, not a real-SDK capture).
- Community good-first seeds refreshed (Hebrew/Armenian
  fixtures and Storybook/Flutter recipes landed). Docs
  EN+MM, README, skill and Product Hunt draft updated;
  version/Action/MCP pins swept to 3.4.0. Showcase
  screenshots remain the labelled v2.1.0 run; VS Code 0.4.0
  pins CLI 3.0.0.

## v3.3.0

Punjabi (Gurmukhi)/Odia coverage + Angular/Ember recipes. 28
checks (unchanged).

- **Gurmukhi + Odia coverage**: `tofu-glyph` and
  `line-clipping` now cover Gurmukhi (U+0A00–U+0A7F) and Odia
  (U+0B00–U+0B7F) alongside Myanmar, Thai, Khmer, Lao, Arabic,
  Devanagari, Bengali, Tamil, Telugu, Malayalam, Kannada,
  Gujarati, Sinhala and Ethiopic — sixteen complex scripts;
  the Flutter text-width estimate counts Gurmukhi/Odia base
  glyphs at 0.65.
- **Clean fixtures** (good-first seeds landed):
  `clean-punjabi.html` (Punjabi/Gurmukhi only, conjuncts,
  Gurmukhi digits) and `clean-odia.html` (Odia only,
  conjuncts, Odia digits) — both embed Noto subset fonts
  (OFL; `scripts/make-fixture-fonts.py` now also injects
  `punjabi-subset` and `odia-subset`, and the tofu-box font
  maps Gurmukhi/Odia codepoints too). Both: zero findings
  across phone/desktop x light/dark.
- **Recipes**: Angular reactive form-state scenarios
  (`examples/angular/form-states.config.json` — fill, submit
  an invalid email, wait for the `[role=alert]` error summary,
  assert visible; never submits a valid form) and Ember
  form-state scenarios (`examples/ember/form-states.config.json`
  — wait for the `[role=alert]` error summary). Every
  framework adapter example now has a form-state recipe.
- Community good-first seeds refreshed (Punjabi/Odia fixtures
  and Angular/Ember recipes landed). Docs EN+MM, README, skill
  and Product Hunt draft updated; version/Action/MCP pins
  swept to 3.3.0. Showcase screenshots remain the labelled
  v2.1.0 run; VS Code 0.4.0 pins CLI 3.0.0.

## v3.2.0

Kannada/Gujarati coverage + SolidStart/Qwik recipes. 28 checks
(unchanged).

- **Kannada + Gujarati coverage**: `tofu-glyph` and
  `line-clipping` now cover Kannada (U+0C80–U+0CFF) and
  Gujarati (U+0A80–U+0AFF) alongside Myanmar, Thai, Khmer,
  Lao, Arabic, Devanagari, Bengali, Tamil, Telugu, Malayalam,
  Sinhala and Ethiopic — fourteen complex scripts; the Flutter
  text-width estimate counts Kannada/Gujarati base glyphs at
  0.65.
- **Clean fixtures** (good-first seeds landed):
  `clean-kannada.html` (Kannada only, conjuncts, Kannada
  digits) and `clean-gujarati.html` (Gujarati only, conjuncts,
  Gujarati digits) — both embed Noto subset fonts (OFL;
  `scripts/make-fixture-fonts.py` now also injects
  `kannada-subset` and `gujarati-subset`, and the tofu-box
  font maps Kannada/Gujarati codepoints too). Both: zero
  findings across phone/desktop x light/dark.
- **Recipes**: SolidStart action form-state scenarios
  (`examples/solidstart/form-states.config.json` — fill, submit
  an invalid email, wait for the `[role=alert]` error summary,
  assert visible; never submits a valid form) and Qwik City
  `routeAction$` form-state scenarios
  (`examples/qwik/form-states.config.json` — wait for the
  `[role=alert]` error summary).
- Community good-first seeds refreshed (Kannada/Gujarati
  fixtures and SolidStart/Qwik recipes landed). Docs EN+MM,
  README, skill and Product Hunt draft updated;
  version/Action/MCP pins swept to 3.2.0. Showcase screenshots
  remain the labelled v2.1.0 run; VS Code 0.4.0 pins CLI 3.0.0.

## v3.1.0

Malayalam/Telugu coverage + Astro/Remix recipes. 28 checks
(unchanged).

- **Telugu + Malayalam coverage**: `tofu-glyph` and
  `line-clipping` now cover Telugu (U+0C00–U+0C7F) and
  Malayalam (U+0D00–U+0D7F) alongside Myanmar, Thai, Khmer,
  Lao, Arabic, Devanagari, Bengali, Tamil, Sinhala and
  Ethiopic — twelve complex scripts; the Flutter text-width
  estimate counts Telugu/Malayalam base glyphs at 0.65.
- **Clean fixtures** (good-first seeds landed):
  `clean-telugu.html` (Telugu only, conjuncts, Telugu digits)
  and `clean-malayalam.html` (Malayalam only, conjuncts and
  chillu letters, Malayalam digits) — both embed Noto subset
  fonts (OFL; `scripts/make-fixture-fonts.py` now also injects
  `telugu-subset` and `malayalam-subset`, and the tofu-box font
  maps Telugu/Malayalam codepoints too). Both: zero findings
  across phone/desktop x light/dark.
- **Recipes**: Astro Actions / endpoint form-state scenarios
  (`examples/astro/form-states.config.json` — fill, submit an
  invalid email, wait for the `[data-form-error]` summary,
  assert visible; never submits a valid form) and Remix /
  React Router action form-state scenarios
  (`examples/remix/form-states.config.json` — wait for the
  `[role=alert]` error summary from `useActionData`).
- Community good-first seeds refreshed (Malayalam/Telugu
  fixtures and Astro/Remix recipes landed). Docs EN+MM,
  README, skill and Product Hunt draft updated;
  version/Action/MCP pins swept to 3.1.0. Showcase screenshots
  remain the labelled v2.1.0 run; VS Code 0.4.0 pins CLI 3.0.0.

## v3.0.0

Multi-page docs + Tamil/Sinhala coverage + SvelteKit/Nuxt recipes.
28 checks (unchanged).

- **Docs split into pages**: the single mixed EN+MM page is now
  nine English pages (`index`, `getting-started`, `checks`,
  `usage`, `complex-scripts`, `flutter`, `ci`, `integrations`,
  `community`) and the same nine Myanmar pages under `docs/mm/`,
  each with its own sidebar/mobile navigation, prev/next pager
  and a language link to the same page in the other language.
  Responsive phone/tablet/desktop, light/dark follows the
  system, zero CDN/fonts as before. Legacy links keep working:
  `?lang=mm` redirects to `mm/`, old `#section` hashes redirect
  to the page that now holds the section. The Myanmar checks
  page also gains the missing `bidi-overflow` article (28/28).
- **Tamil + Sinhala coverage**: `tofu-glyph` and `line-clipping`
  now cover Tamil (U+0B80–U+0BFF) and Sinhala (U+0D80–U+0DFF)
  alongside Myanmar, Thai, Khmer, Lao, Arabic, Devanagari,
  Bengali and Ethiopic — ten complex scripts; the Flutter
  text-width estimate counts Tamil/Sinhala base glyphs at 0.65.
- **Clean fixtures** (good-first seeds landed):
  `clean-tamil.html` (Tamil only, pulli/conjuncts, Tamil digits)
  and `clean-sinhala.html` (Sinhala only, conjuncts) — both
  embed Noto subset fonts (OFL; `scripts/make-fixture-fonts.py`
  now also injects `tamil-subset` and `sinhala-subset`, and the
  tofu-box font maps Tamil/Sinhala codepoints too). Both: zero
  findings across phone/desktop x light/dark.
- **Recipes**: SvelteKit form-action scenarios
  (`examples/sveltekit/form-actions.config.json` — fill, submit
  an invalid email, wait for the `[data-form-error]` summary
  from `form?.error`, assert visible; never submits a valid
  form) and Nuxt server-route form-state scenarios
  (`examples/nuxt/form-states.config.json` — wait for the
  `[role=alert]` error summary).
- Community good-first seeds refreshed (Tamil/Sinhala fixtures
  and SvelteKit/Nuxt recipes landed). Docs EN+MM, README, skill
  and Product Hunt draft updated; version/Action/MCP pins swept
  to 3.0.0. Showcase screenshots remain the labelled v2.1.0 run;
  VS Code 0.3.0 still pins CLI 2.7.0.

## v2.9.0

Ethiopic/Bengali fixtures + Laravel/Next.js recipes + monorepo
changed-only. 28 checks (unchanged).

- **Bengali coverage**: `tofu-glyph` and `line-clipping` now cover
  Bengali (U+0980–U+09FF) alongside Myanmar, Thai, Khmer, Lao,
  Arabic, Devanagari and Ethiopic; the Flutter text-width estimate
  counts Bengali base glyphs at 0.65 like the other complex
  scripts.
- **Clean fixtures** (good-first seeds landed):
  `clean-ethiopic.html` (Amharic only) and `clean-bengali.html`
  (Bengali only, conjuncts and stacked marks) — both embed Noto
  subset fonts (OFL; `scripts/make-fixture-fonts.py` now also
  injects `ethiopic-subset` and `bengali-subset`, and the tofu-box
  font maps Bengali codepoints too) so they render real glyphs on
  machines with no Ethiopic/Bengali system font. Both: zero
  findings across phone/desktop x light/dark.
- **Recipes**: Laravel form-state scenarios
  (`examples/laravel/form-states.config.json` — fill, submit an
  invalid email, wait for `.invalid-feedback` from `@error`,
  assert visible; never submits a valid form) and Next.js
  server-action form-state scenarios
  (`examples/nextjs/server-action-form.config.json` — wait for
  the `[role=alert]` error summary from `useActionState`).
- **Monorepo changed-only**: package prefixes (`apps/<name>/`,
  `packages/<name>/`, `services/<name>/`, `sites/<name>/`,
  `projects/<name>/`, possibly nested) are stripped before
  mapping changed files to routes, so
  `apps/web/app/pricing/page.tsx` maps to `/pricing` and a shared
  `packages/ui/src/...` change widens to all routes. Docs EN+MM
  and README gain a monorepo recipe (one job per app);
  `examples/github-action/monorepo-changed-only.yml` is the
  copy-paste starting point.
- Community good-first seeds refreshed (monorepo docs,
  Ethiopic/Bengali fixtures and Laravel/Next.js recipes landed).
  Docs EN+MM, README, skill and Product Hunt draft updated;
  version/Action/MCP pins swept to 2.9.0. Showcase screenshots
  remain the labelled v2.1.0 run.

## v2.8.0

Arabic/Devanagari fixtures + Django/Rails recipes. 28 checks
(unchanged), no CLI behaviour changes.

- **Clean fixtures** (good-first seeds landed):
  `clean-arabic.html` (Arabic only, `dir="rtl"`) and
  `clean-devanagari.html` (Devanagari only, conjuncts and stacked
  marks) — both embed Noto subset fonts (OFL;
  `scripts/make-fixture-fonts.py` now also injects
  `arabic-subset` and `devanagari-subset`, with Arabic
  init/medi/fina shaping features) so they render real glyphs on
  machines with no Arabic/Devanagari system font. Both: zero
  findings across phone/desktop x light/dark — no false
  tofu/clipping/bidi on correct RTL and conjunct text.
- **Recipes**: Django form-state scenarios
  (`examples/django/form-states.config.json` — fill, submit an
  invalid email, wait for `.errorlist`, assert visible; never
  submits a valid form) and Rails Turbo form-state scenarios
  (`examples/rails/turbo-form.config.json` — wait for the
  turbo-frame response to swap in `.field_with_errors` /
  `#error_explanation`).
- Community good-first seeds refreshed (Arabic/Devanagari
  fixtures + Django/Rails recipes landed; monorepo changed-only
  docs, Ethiopic fixture and Laravel form-state seeds added).
  Docs EN+MM, README, skill and Product Hunt draft updated;
  version/Action/MCP pins swept to 2.8.0. Showcase screenshots
  remain the labelled v2.1.0 run.

## v2.7.0

Community fixtures + recipes; VS Code 0.3.0. 28 checks (unchanged),
no CLI behaviour changes.

- **Clean fixtures** (good-first seeds landed): `clean-vue.html`
  (Nuxt-content shaped, scoped `data-v-` attributes),
  `clean-svelte.html` (Svelte scoped hash classes),
  `clean-khmer.html` (Khmer only) and `clean-lao.html` (Lao stacked
  marks) — Khmer/Lao embed Noto subset fonts (OFL;
  `scripts/make-fixture-fonts.py` now also injects `lao-subset`) so
  they render real glyphs on machines with no Khmer/Lao system
  font. All four: zero findings across phone/desktop x light/dark.
- **Recipes**: Phoenix LiveView form-state scenarios
  (`examples/phoenix/liveview-form.config.json` — fill, submit,
  wait for `.invalid-feedback`, assert visible; never submits a
  valid form) and baseline-in-CI
  (`examples/github-action/baseline.yml` — only NEW findings fail,
  shrink the committed baseline as findings are fixed).
- **VS Code 0.3.0**: pinned CLI fallback bumped to
  `shotverdict@2.7.0` (was 2.0.0; gains font-scale sweep,
  unbroken-overflow and the SvelteKit/Nuxt/Astro/Remix/SolidStart/
  Qwik/Angular/Ember/Phoenix adapters in the npx fallback).
- Community good-first seeds refreshed (Vue/Svelte/Khmer/Lao
  fixtures + LiveView/baseline recipes landed). Docs EN+MM, README,
  skill and Product Hunt draft updated; version/Action/MCP pins
  swept to 2.7.0. Showcase screenshots remain the labelled v2.1.0
  run.

## v2.6.0

Angular + Ember + Phoenix adapters. 28 checks (unchanged).

- **`--framework angular`**: detects `@angular/core` (or
  `angular.json` + a routes file), discovers safe GET routes by
  parsing the Routes array literal in `app.routes.ts` /
  `app-routing.module.ts` / `*.routes.ts` (children nested,
  `loadChildren` followed when it resolves inside the project;
  `:param`, `**` wildcard, redirect and
  `canActivate`/`canMatch`-guarded routes skipped with reasons),
  dev-script start plan (port 4200). No TypeScript executed.
- **`--framework ember`**: detects `ember-source` (or
  `ember-cli-build.js` + `app/router.*`), discovers from
  `app/router.ts|js` `this.route()` nesting (custom `path:`
  honoured; `:param`/`*wildcard`/engine `this.mount` skipped with
  reasons), dev-script plan (port 4200).
- **`--framework phoenix`** (alias `liveview`): detects
  `:phoenix` in `mix.exs`, discovers from `lib/*_web/router.ex`
  source only (`scope` prefixes and `pipe_through`/`live_session`
  auth applied; `get`/`live`/`resources` index+new; `:id`,
  authenticated pipelines, `forward` and LiveDashboard skipped
  with reasons), `mix phx.server` plan (port 4000). No Elixir
  executed; `mix phx.routes` never run.
- All three: confirm-before-start (`--start`),
  `routes`/`init`/`doctor` support, auto-detect order … Qwik →
  Angular → Ember → Phoenix → Django → Rails → generic,
  changed-only widens to all routes on their route tables/source
  (Ember `app/routes/*.js` is never read as Remix flat routes),
  examples in `examples/angular|ember|phoenix/`, community
  good-first seeds refreshed (Angular/Ember/Phoenix examples
  landed; next seeds: Vue/Nuxt-content fixture, Svelte fixture,
  LiveView form-state recipe).
- Docs EN+MM, README, skill, config schema (framework enum),
  Product Hunt draft updated; version/Action/MCP pins swept to
  2.6.0. Showcase screenshots remain the labelled v2.1.0 run.

## v2.5.0

Font-scale sweep + 100%-vs-200% compare + long-unbroken-string
check (community feedback). 28 checks (one new).

- **Font-scale sweep**: `--font-scale` takes a comma list
  (`--font-scale 130,150,200`, repeatable), config `"fontScale"`
  takes a number or an array, MCP `fontScale` takes a number or an
  array, and the Action `font-scale` input takes a comma list.
  `--font-scale-sweep` (config `"fontScaleSweep": true`, MCP
  `fontScaleSweep`, JS/Vite `fontScaleSweep`) is the 130/150/200
  shortcut. Each scale is its own labelled render; with `--expand`
  the combined stress renders at the largest scale. Single-percent
  behaviour is unchanged.
- **100%-vs-200% compare**: terminal summary, a
  `Font scale: 100% vs 200%` section in `report.html`,
  `fontScaleCompare` in `evidence.json` (additive within
  schemaVersion 1.0) and the MCP result list, per
  route/viewport/theme, the layout findings new at 200% (or the
  largest scale rendered). Once-per-route checks (security,
  console, focus) are excluded from both sides.
- **`unbroken-overflow`** (warn, every web render): a token of 24+
  characters with no spaces (URL, email, hash, unspaced phrase)
  wider than its box and clipped by it/an ancestor or spilling
  past the viewport. Scrollable, ellipsized and
  `overflow-wrap: anywhere` elements are respected. suggestedFix:
  `overflow-wrap: anywhere`. Fixtures
  `fixtures/broken-unbroken.html` / `clean-unbroken.html`.
- Docs EN+MM, README, skill, config schema (`fontScale` array +
  `fontScaleSweep`), evidence schema (`fontScaleCompare`), Action
  description and Product Hunt draft updated; version/Action/MCP
  pins swept to 2.5.0. Showcase screenshots remain the labelled
  v2.1.0 run.

## v2.4.0

Remix + SolidStart + Qwik City adapters. 27 checks (unchanged).

- **`--framework remix`** (alias `react-router`): detects
  `@remix-run/dev` / `@react-router/dev` (or config +
  `app/routes`), discovers safe GET routes from `app/routes/`
  flat files (`_index`, dot segments, `($lang)` optional checks
  the bare path, `_layout` pathless stripped; `$param`/`$` splat
  and destructive skipped with reasons, `api.*` never listed),
  dev-script start plan (port 5173).
- **`--framework solidstart`** (alias `solid`): detects
  `@solidjs/start` / `solid-start`, discovers from
  `src/routes/*.{tsx,jsx,md,mdx}` (`[[optional]]` bare path,
  `[param]`/`[...404]` skipped, `api/`/`.ts` never listed),
  dev-script plan (port 3000).
- **`--framework qwik`** (alias `qwik-city`): detects
  `@builder.io/qwik-city`, discovers from
  `src/routes/**/index.{tsx,jsx,md,mdx}` (`layout`/`plugin@`
  never listed), dev-script plan (port 5173, preview 4173).
- All three: source/file-system only (no framework code executed),
  confirm-before-start (`--start`), `routes`/`init`/`doctor`
  support, auto-detect order Laravel → Next.js → SvelteKit →
  Nuxt → Astro → Remix → SolidStart → Qwik → Django → Rails →
  generic, changed-only maps their page files to routes
  (layouts/shells/config widen to all).
- **Examples:** `examples/remix/`, `examples/solidstart/`,
  `examples/qwik/` (config + README each).
- **Docs:** v2.4.0 callouts + adapter sections EN + MM, README,
  skill, schema enum and version/Action pins swept (showcase
  screenshots remain the real v2.1.0 run).

## v2.3.0

SvelteKit + Nuxt + Astro adapters. 27 checks (unchanged).

- **`--framework sveltekit`** (alias `svelte`): detects
  `@sveltejs/kit` / `svelte.config.*` + `src/routes`, discovers
  safe GET routes from `src/routes/**/+page.{svelte,md,svx}`
  (route groups stripped, `[[optional]]` checks the bare path,
  `[param]`/destructive skipped with reasons, `+server` endpoints
  never listed), dev-script start plan (port 5173).
- **`--framework nuxt`**: detects `nuxt` / `nuxt.config.*`,
  discovers from `pages/*.vue` and Nuxt 4 `app/pages/*.vue`,
  dev-script plan (port 3000).
- **`--framework astro`**: detects `astro` / `astro.config.*`,
  discovers from `src/pages/*.{astro,md,mdx,html}` (`_`-private
  and endpoint files never listed), dev-script plan (port 4321).
- All three: source/file-system only (no framework code executed),
  confirm-before-start (`--start`), `routes`/`init`/`doctor`
  support, auto-detect order Laravel → Next.js → SvelteKit →
  Nuxt → Astro → Django → Rails → generic, changed-only maps
  their page files to routes (layouts/shells/config widen to all).
- **Examples:** `examples/sveltekit/`, `examples/nuxt/`,
  `examples/astro/` (config + README each).
- **Docs:** v2.3.0 callouts + adapter sections EN + MM, README,
  skill, schema enum and version/Action pins swept (showcase
  screenshots remain the real v2.1.0 run).

## v2.2.0

Live dogfood + launch-copy refresh. 27 checks (unchanged); no
behaviour changes, defaults untouched.

- **Live dogfood workflow:** `.github/workflows/dogfood.yml` runs
  ShotVerdict against its own live sites (docs site + atuthin.com)
  on GitHub Actions — weekly schedule + manual dispatch with an
  optional single-URL input, `ubuntu-24.04` pinned, report +
  evidence uploaded as a 30-day artifact, step summary with the
  exit code. The job fails only on an INCOMPLETE run (exit 2);
  findings (exit 1) are reported, not hidden and not a gate.
- **Product Hunt copy draft:** `community/PRODUCT-HUNT.md` —
  paste-ready tagline/description/maker comment at v2.2.0 with
  honest numbers only (27 checks, no user/metric claims).
- **Docs:** v2.2.0 callouts EN + MM, README callout, version and
  Action pins swept everywhere (showcase screenshots remain the
  real v2.1.0 run they were captured from).

## v2.1.0

Community + examples release. 27 checks (unchanged); no behaviour
changes, defaults untouched.

- **Examples index + new examples:** `examples/README.md` indexes
  every example; new `examples/laravel/` (config + CI workflow),
  `examples/github-action/` (basic / changed-only / SARIF recipes),
  `examples/mcp/` (agent MCP config, pinned), `examples/plugin/`
  (runnable custom-check config), `examples/storybook/` and
  `examples/flutter/`. Example configs and workflow pins are
  validated by the test suite.
- **Community assets:** `community/README.md` (ways to help, honest
  share templates, badge snippet), `community/SHOWCASE.md` (real
  projects only) and `community/GOOD-FIRST-ISSUES.md` (seeded
  starter tasks). Shipped in the npm package.
- **Docs:** Community & examples section in EN + MM, nav links,
  v2.1.0 callouts; README badges, community section and contributor
  list updated (Next.js example contributor credited).

## v2.0.0

Performance release. 27 checks (unchanged); all new behaviour is
opt-in and defaults are unchanged (sequential renders, fresh
context per render, no cache, no budget).

- **Parallel renders within a route:** `--render-workers <n>`
  (config `"renderWorkers"`, JS `renderWorkers`, MCP
  `renderWorkers`, Vite `renderWorkers`, Action `render-workers`;
  1–16, default 1) renders one route's viewport × theme × pass
  matrix concurrently, on top of `--workers` route parallelism
  (peak concurrent pages = workers × render-workers). Output
  order, finding ids and once-per-route security/network capture
  are deterministic at any count: every normal render collects a
  security/network candidate and the first successful one in
  render order is kept — the same render the sequential run used.
  Discarded candidates' screenshot crops are deleted, not orphaned.
  Finding ids are now assigned in render order at assembly (they
  could previously follow route completion order under `--workers`).
  Plugins may run concurrently; keep plugin state concurrency-safe.
- **Browser-context reuse:** `--reuse-contexts` (config
  `"reuseContexts"`, `--no-reuse-contexts` overrides) pools
  contexts keyed by viewport/theme/reduced-motion. Cookies reset
  to the storageState (or cleared) and permissions cleared between
  renders; localStorage/IndexedDB/service workers/HTTP cache
  persist in the pooled context — weaker isolation, hence opt-in.
  `timing.contexts` reports created/reused.
- **Static-asset cache:** `--cache` (config `"cache"`, `--no-cache`
  overrides) serves GET script/stylesheet/font/image responses
  from an in-memory cache (5 MB/entry, 64 MB total, oldest
  evicted; parallel renders share one in-flight fetch) on later
  renders. Documents are never cached; Cookie/Authorization/Range
  requests and Set-Cookie / `Cache-Control: no-store|private|
  no-cache` / `Vary: Cookie|Authorization|*` responses are never
  cached. `timing.cache` reports hits/misses/entries/bytes.
  JS API: `AssetCache`, `isCacheableAssetRequest/Response`.
- **Timing budget:** `--timing-budget <ms>` (config
  `"timingBudgetMs"`, MCP/Vite `timingBudgetMs`, Action
  `timing-budget`) gates the check run's wall-clock (`timing.totalMs`: browser launch through checks; report writing/app start-stop excluded). Exceeding it fails
  the run (CLI exit 1, MCP verdict `fail`, Vite build fails) even
  when checks pass or `--fail-on never` is set; INCOMPLETE/load
  failures still exit 2, and `--write-baseline` still writes the
  baseline before failing on budget. `timing.budget`
  (`limitMs`/`totalMs`/`exceeded`/`overByMs`) in terminal, report,
  evidence and the Action job summary.
- **Evidence contract:** `timing` gains `renderWorkers`,
  `reuseContexts`, `contexts`, `cache`, `budget` (additive within
  schemaVersion 1.0; `shotverdict.evidence.schema.json` updated,
  `validateEvidence()` checks the new fields). Config schema gains
  `renderWorkers`/`reuseContexts`/`cache`/`timingBudgetMs`;
  `shotverdict init` scaffolds them (off) with commented workflow
  inputs. Vite plugin also accepts `workers`.

## v1.9.0

Django + Rails adapters, VS Code diagnostics. 27 checks (unchanged).

- **Django adapter:** `--framework django` (config `"framework":
  "django"`): detects manage.py / Django dependency / settings.py,
  discovers safe GET routes from `urls.py` source only (`include()`
  followed, ROOT_URLCONF honoured; converter params, admin,
  login/permission decorators, non-literal re_path skipped with
  reasons), plan `python manage.py runserver 127.0.0.1:8000`
  (confirm-before-start). `routes`/`init`/`doctor --framework django`.
- **Rails adapter:** `--framework rails`: detects Gemfile rails /
  config/application.rb, discovers from `config/routes.rb` source
  only (root/get/resources index+new, namespace prefixes; :id,
  authenticate/constraints, destructive skipped; non-GET never
  listed), plan `bin/rails server -b 127.0.0.1 -p 3000`.
- **Changed-only:** Django/Rails source/template/manifest changes
  widen to all routes.
- **Examples:** `examples/django/`, `examples/rails/`.
- **VS Code 0.1.2:** Problems-panel diagnostics deduped across
  renders (occurrences + render labels, baselined skipped,
  INCOMPLETE = error, cleared when clean), pinned CLI 1.9.0.

## v1.8.0

Changed-only mode, Next.js adapter, SARIF diagnostics polish.
27 built-in checks (unchanged).

- **Changed-only mode:** `--changed-only [--changed-base <ref>]
  [--changed-files <a,b>]` (config `"changedOnly": true |
  {"base": "origin/main"} | {"files": [...]}`; Action inputs
  `changed-only` / `changed-base`). Changed files from git
  (working tree + staged + untracked, plus `base...HEAD`) or an
  explicit list map to routes: Next.js app/pages page files ->
  their route (route groups stripped); shared components/styles/
  config, Laravel routes/views, dynamic-segment pages and
  unrecognised files widen to **all** routes; docs/test/CI-only
  changes check nothing (reported, exit 0, explicitly not an app
  pass). No git repo + no file list = exit 2, never a guess.
  Evidence/report/terminal carry the selection with per-file
  reasons. JS API: `selectChangedRoutes`, `routesForChangedFile`,
  `gitChangedFiles`.
- **Next.js adapter:** `--framework nextjs` (alias `next`, config
  `"framework": "nextjs"`; auto-detected after Laravel, before
  generic). Detects the `next` dependency + `next.config.*` /
  `app`|`pages` (incl. `src/`), discovers page routes from the
  file system (app-router `page.*`, pages-router files; route
  groups stripped; dynamic/API/private/parallel/intercepting and
  destructive-segment routes skipped with reasons), plans the
  `dev`/`start` script (port from `-p`, default 3000).
  `routes`/`init`/`doctor --framework nextjs` work like Laravel.
  Limits: rewrites, middleware auth and i18n prefixes not applied.
- **SARIF diagnostics polish:** rules carry `helpUri`, markdown
  help, GitHub `security-severity` + `precision: high` and
  accessibility/security tags; results carry `ruleIndex`, `rank`,
  markdown message and `fingerprints`; INCOMPLETE/load-failed
  renders become invocation `toolExecutionNotifications` (error)
  with `executionSuccessful: false`, so code scanning shows
  "not checked" instead of a silent clean run; framework/
  changedOnly facts ride in invocation properties.
  `validateSarif()` exported.

## v1.7.1

Windows robustness patch (Windows CI was 194/196 on v1.7.0 while
Linux/local passed 196/196). No check changes; 27 built-in checks.

- **`--start` stop on Windows kills the whole process tree**
  (`taskkill /PID <pid> /T`, then `/T /F`). Previously
  `child.kill()` terminated only the `cmd.exe` shell, leaving the
  real server (e.g. `node server.js`, `npm run dev`) holding the
  port and the inherited stdout/stderr pipes — the CLI then hung
  until the caller's timeout and the app kept running after
  "Stopped". Stop now also releases the pipes/unrefs the child,
  and the start wait/exit race cleans up its losing branch (no
  polling left behind, no unhandled rejection after a normal
  stop).
- **Test suite Windows-robust:** CLI/MCP subprocess timeouts
  raised to 300s (was 60–180s; several had none), test files run
  with `--test-concurrency=2` so parallel Playwright browsers do
  not starve each other on smaller Windows runners,
  `--test-timeout=600000`, and the `--start` test uses an
  ephemeral port with a brief port-closed retry instead of a
  fixed port.

## v1.7.0

Master-plan release: framework adapters, evidence contract,
redaction, timing, parallelism, auth. 27 built-in checks (unchanged).

- **Framework adapters (generic + Laravel):** `--framework laravel`
  (config `"framework"`) detects `artisan` + `composer.json`
  requiring `laravel/framework`, discovers **safe GET routes by
  parsing `routes/web.php` source** (no PHP executed;
  required-parameter / `auth`-middleware / destructive-segment
  routes skipped with reasons, optional `{slug?}` checks the bare
  path), and plans `php artisan serve --host=127.0.0.1
  --port=8000`. `--framework generic` detects package.json
  dev/start/preview scripts and uses config routes. New
  `shotverdict routes [--framework] [--dir] [--json]` (read-only),
  `init --framework laravel` (config seeded with safe routes),
  `doctor --framework` (detection, PHP, vendor/, route counts,
  plan). **Start plans are never auto-run:** they execute only
  with the explicit `--start` confirm flag (start → wait → check →
  stop process group); without it, a non-answering local app fails
  exit 2 with the plan printed. Generic config: `start: {command,
  waitUrl, timeoutMs, cwd, env}` (`--start-command`), `wait:
  {url, timeoutMs, intervalMs}` (`--wait-url`/`--wait-timeout`).
  JS API: `FRAMEWORK_ADAPTERS`, `detectFramework`, `startApp`,
  `waitForUrl`.
- **Evidence contract:** `evidence.json` now carries
  `schemaVersion: "1.0"` + `$schema`, described by the shipped
  `shotverdict.evidence.schema.json`. Within 1.x fields are only
  added. `buildEvidence()` / `validateEvidence()` in the JS API;
  the validator also rejects unredacted secret URL parameters.
- **Secret URL redaction:** terminal, report.html, evidence.json,
  SARIF, baseline (route path + fingerprint) and MCP results
  replace URL userinfo and sensitive query/fragment parameters
  (token/api_key/secret/password/signature/session/…) with `***`.
  `redactUrl`/`redactText`/`redactDeep` exported. Limit: secrets
  in URL path segments cannot be recognised generically.
- **Timing summary:** total wall-clock, per-render
  average/slowest, per-route totals, worker count — terminal,
  report.html Timing section, evidence `timing`/`summary.timing`,
  MCP result; per-render `durationMs`.
- **Workers / routes / screenshots:** `--workers <n>` (config
  `workers`, 1–16) checks routes concurrently (renders within a
  route sequential; output order unchanged); `--route <path>`
  repeatable adds routes; config `"screenshots": false` with
  `--screenshots` to re-enable. GitHub Action inputs `workers`,
  `framework`, `start`, `wait-url`, `no-screenshots`.
- **Authenticated checks:** `--storage-state <path>` / config
  `auth.storageState` loads a Playwright storageState into every
  context; validated before launch; contents never recorded
  (evidence: `auth: {storageState: true}`).
- **Scenario actions:** `waitForSelector`, `waitForText`,
  `pressKey`, `assertVisible` join click/hover/fill, with
  per-action `timeoutMs`. A failed wait/assert is INCOMPLETE
  (exit 2), never a silent base-state pass. MCP schema updated;
  MCP `workers`/`storageState` args added.
- **VS Code extension 0.1.1** (`shotverdict-vscode/`): prefers the
  workspace-local `node_modules/.bin/shotverdict`, else **pinned**
  `npx shotverdict@1.7.0` (`cliVersion`/`preferLocalBinary`
  settings, never `@latest`); secret redaction in output channel,
  tree, finding detail and stored last URL; **workspace-trust
  confirm** in Restricted Mode (plus a confirm when `extraArgs`
  contains `--start`; `command`/`argsPrefix`/`extraArgs` are
  restricted configurations); **status bar** PASS / error count /
  INCOMPLETE / running with timing tooltip.

## v1.6.0

Extensibility + editor release. 27 built-in checks, plus your own.

- **Custom-check plugin API:** `plugins: [{ name, label?, description?,
  severity?, check(ctx) }]` in a JavaScript config
  (`shotverdict.config.cjs` / `.js`, auto-discovered by CLI + MCP when
  no JSON config exists), the JS API (`runChecks({ plugins })`), or
  the Vite plugin. The plugin name is the check id; `check(ctx)` runs
  per render with the Playwright page and returns findings that flow
  through severityOverrides (incl. "off"), ignore rules, baseline,
  SARIF (custom-check rules), annotated screenshots, report.html and
  evidence.json (`plugin`/`source: "plugin:<name>"`, run-level
  `plugins` list). A throwing/malformed plugin marks the render
  INCOMPLETE (exit 2), never clean. `plugins` in the JSON config is a
  config error explaining the JS-config route. MCP
  `shotverdict_suggest_fix` returns a custom finding's own fix.
- **Vite plugin (`shotverdict/vite`):** after `vite build`
  (closeBundle, build only), serves the output with Vite preview,
  runs the checks, writes the report, and fails the build on
  findings at/above `failOn` (default error; `never` = report only)
  or any INCOMPLETE/load-failed render. `url` checks a running
  server instead; options mirror runChecks incl. custom `plugins`.
  Package `exports` map added (`.` / `./vite` / `./dist/*` /
  `./package.json`); Vite is an optional peer dependency.
- **VS Code extension** (`shotverdict-vscode/`, separate package,
  publisher ArkarYan, v0.1.0): Run on URL command, findings tree
  grouped by route from evidence.json (auto-refresh, INCOMPLETE
  first), finding detail documents, Open Report / Open
  evidence.json, settings for command/args/output/fail-on. Compiles
  against @types/vscode, unit tests for the evidence logic, vsce
  packaging verified. Published on the VS Code Marketplace:
  https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict

## v1.5.0

Accessibility preference + network visibility release. 27 checks in
total (was 26).

- **Reduced-motion check (issue #10):** `--reduced-motion` (config
  `"reducedMotion": true`, MCP `reducedMotion`, Action
  `reduced-motion: 'true'`) adds labelled renders per viewport/theme
  with `prefers-reduced-motion: reduce` emulated at the browser
  context level, before navigation, so CSS media queries and
  load-time `matchMedia` checks both see the preference. The new
  `reduced-motion` check (warn; promote with `severityOverrides`)
  flags CSS animations and Web Animations (`element.animate`) still
  running, transitions still defined over 50ms (they animate on
  hover/focus/state change), and `scroll-behavior: smooth`.
  Durations at or under 50ms count as effectively instant, so the
  common `0.01ms` reduced-motion reset passes. Findings carry
  `reducedMotion: true`, a media-query `suggestedFix`, and are part
  of the baseline fingerprint (pre-1.5 baselines still match base
  renders). If emulation does not apply, the render is INCOMPLETE,
  never a silent pass. Limits: requestAnimationFrame/canvas motion,
  SMIL, animated images and video are not judged.
- **Network inventory summary (issue #11):** every web run records
  what each route actually fetched during its first successful
  normal render (navigation, load, auto-scroll, checks): request
  counts by resource type and domain, first- vs third-party split
  (with third-party domains and types), response status classes,
  failed requests and browser-reported response bytes. Shown in the
  terminal, `report.html` (by-type/by-domain/per-route/failed
  tables), `evidence.json` (`networkInventory` + `summary.network`),
  the MCP check result and the GitHub Action job summary
  (`network-requests` / `third-party-requests` outputs). Aggregates
  only — individual request URLs are not stored (query strings can
  carry tokens); failed requests show origin + path. An inventory,
  not a performance budget: no thresholds, no findings.
- **Next.js example (issue #13):** `examples/nextjs/` — a runnable
  `shotverdict.config.json` (routes, expansion + reduced-motion
  renders, focus-visible/reduced-motion as errors, sensitive routes,
  SARIF), a copy-ready GitHub Actions workflow (build, start, wait,
  check) and a README covering local/CI runs, baseline adoption and
  security headers via `next.config.js`. Examples now ship in the
  npm package.

## v1.4.0

Agent workflow release. 26 checks in total (was 25).

- **Auto-fix suggestions:** every finding (web + Flutter) carries
  `suggestedFix { css?, diff?, note? }` in evidence/MCP/SARIF/report —
  tap-target min-height/padding from measured size, text-overflow
  `overflow-wrap: anywhere`, line-clipping `line-height: 1.70`+,
  horizontal/bidi-overflow `max-width: 100%` + `min-width: 0`,
  contrast colour computed to reach WCAG AA, security response-header
  snippet, SRI/rel/form/cookie diffs. Deterministic starting points,
  reviewed before applying; never auto-applied.
- **Interactive scenarios:** config `scenarios: [{ name, actions:
  [{ type: click|hover|fill, selector, value? }], routes? }]` (MCP
  `scenarios` too) adds labelled renders per route/story with actions
  applied before checks. `routes` limits by route URL or story name;
  a failed action marks the render INCOMPLETE (exit 2), never a silent
  base-state pass. Baseline fingerprint includes the scenario.
- **i18n stress:** `--stress-scripts` (config `stressScripts`, MCP,
  Action input) adds Arabic-RTL + Devanagari sample-text renders at
  near-original length, labelled `stressScript`. New `bidi-overflow`
  check (error): RTL text overflowing its container. Fixtures
  `clean-arabic-hindi.html`, `broken-bidi.html`,
  `interactive-scenario.html`.
- **MCP tools:** `shotverdict_suggest_fix` (one finding → css/diff),
  `shotverdict_security_summary` (evidence.json → security counts,
  external inventory, third-party risk), `shotverdict_diff_baseline`
  (new/baselined/stale vs a baseline file) — none loads a page.
- **Third-party risk score** in the security summary (terminal,
  report, evidence `securitySummary`, Action job summary +
  `third-party-risk` output): 15/script without SRI (cap 45) +
  8/stylesheet without SRI (cap 24) + 10/iframe (cap 20) + 10/http
  resource (cap 20) + 2/origin (cap 10), capped at 100, with factors
  and formula shown. A triage signal, not a security rating.
- **GitHub Action job summary:** result table + security summary
  table (profile, counts, inventory, risk factors) alongside the
  by-check and top-findings tables; `stress-scripts` input.
- **Agent rule (SKILL.md + README Agent workflow + docs EN/MM):**
  run ShotVerdict before claiming UI done, error count must be 0,
  report routes/renders and error/warning counts.
- Pre-1.4 baselines still match base renders (scenario/stress fields
  default to base).

## v1.3.0

Passive web security QA (not a pentest — no endpoint probing, auth
testing, or SQLi/XSS execution). 25 checks in total (was 20).

- **SSRF / scanner self-security:** `--network-policy
  public-only|allow-private` (default `allow-private` for local dev,
  documented), config `network: { allowPrivateAddresses, allowedHosts,
  blockedHosts }`. Cloud metadata hosts `169.254.169.254` and
  `metadata.google.internal` are always blocked (targets and
  subresource fetches) unless explicitly in `allowedHosts`;
  `public-only` refuses localhost/private/link-local targets with a
  clear exit 2. Host checks are lexical — DNS rebinding to a private
  IP is not detected (documented limit).
- **Security profiles:** config `security.profile` / CLI
  `--security-profile` / MCP / Action: `relaxed` (headers info, HSTS
  off), `balanced` (default), `strict` (headers/cookies/SRI/cache
  error), `owasp-baseline` (strict + weak-value rules: CSP
  'unsafe-inline'/'unsafe-eval', HSTS < 1 year / no includeSubDomains,
  weak Referrer-Policy, COOP allow-popups, SameSite=None).
  `severityOverrides` win over the profile.
- **Five new checks:** `permissions-policy` (missing, or
  camera/microphone/geolocation/payment/usb granted to `*`), `coop`,
  `corp`, `sri` (external script/stylesheet without integrity),
  `cache-control` (configured `security.sensitiveRoutes` without
  `Cache-Control: no-store`).
- **`--security-only` mode** (one render per route) plus a security
  summary and external resource inventory in terminal, `report.html`
  and `evidence.json` on every web run.
- **Confidence + source** on findings (security findings always;
  evidence/report/SARIF properties carry them).
- **Per-finding ignore:** config `ignore: [{ check, selector, reason }]`
  — `reason` is required (missing = config error); ignored count is
  reported in terminal/evidence/SARIF.
- **`shotverdict init [url] [--force]`** scaffolds
  `shotverdict.config.json` (with `$schema`), a GitHub Actions
  workflow and a `.gitignore` entry; existing files are kept unless
  `--force`. Config JSON schema ships as
  `shotverdict.config.schema.json`; the example config references it.

## v1.2.0

- **`focus-visible` check (issue #4, warn):** every normal web render
  tabs through the page with real Tab key presses (first 50 focusable
  elements) and flags controls whose computed `outline`/`box-shadow`
  does not visibly change on focus — the `outline: none` bug that makes
  a page unusable with a keyboard. Measured focused/unfocused values
  ride along in the finding; promote it with
  `"severityOverrides": { "focus-visible": "error" }` to gate CI on it.
- **`--font-scale <pct>` renders:** also render every route with the
  root font-size scaled to 100–300% (e.g. `--font-scale 130`),
  simulating a user who raised their browser font size. Available as
  `--font-scale`, `"fontScale"` in config, `fontScale` in the MCP
  `shotverdict_check` tool, and the `font-scale` GitHub Action input.
  Findings/renders are labelled with the font scale in the terminal,
  HTML report and `evidence.json`, and the baseline fingerprint
  includes it. Combines with `--expand` (both stresses render too).
  Honest limit: only `rem`/`em` layout grows; `px`-sized text does
  not, and it is not browser zoom.
- **Baseline in CI example (issue #3):** the README and the docs site
  (English + Myanmar) now walk through the full loop — record
  `--write-baseline` locally, commit the file, gate pull requests with
  the Action's `baseline` input, refresh it as findings get fixed.
- **Clean Thai/Khmer fixture:** `fixtures/thai-khmer-clean.html` with a
  zero-findings test across phone/desktop × light/dark, contributed by
  [@itshussainsprojects](https://github.com/itshussainsprojects) in
  PR #5 (closing issue #2) — ShotVerdict's first community
  contribution. Thank you!
- 20 checks in total (was 19).

## v1.1.0

- Six web security checks, once per route: `security-header`,
  `mixed-content`, `insecure-form`, `unsafe-target-blank`,
  `inline-script`, `insecure-cookie` — same report, baseline and SARIF
  as the layout checks. 19 checks in total.

## v1.0.0

- Flutter mode: `shotverdict flutter <dir>` checks golden PNGs plus a
  semantics-tree export (tap targets, tappable overlap, missing
  labels, estimated text overflow, blank/near-blank goldens) with the
  same report, evidence, baseline, SARIF and exit codes as web mode.

Earlier releases (v0.4.0 Firefox/WebKit + Storybook, v0.3.1 proxy +
false-clean guard, v0.3.0 MCP + baseline + SARIF, v0.2.0
complex-script checks + text expansion + GitHub Action) are described
in the README roadmap.
