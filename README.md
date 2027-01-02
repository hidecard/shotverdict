# ShotVerdict

**Visual QA for AI-built apps. One command. Phone + desktop, light + dark. Evidence, not opinions.**

📖 Documentation: https://hidecard.github.io/shotverdict/ · 🧩 VS Code extension: https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict

[![npm](https://img.shields.io/npm/v/shotverdict)](https://www.npmjs.com/package/shotverdict)
[![CI](https://github.com/hidecard/shotverdict/actions/workflows/ci.yml/badge.svg)](https://github.com/hidecard/shotverdict/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

AI coding agents ship UI that looks right in one screenshot and breaks on a real phone:
text overflow, clipped labels, white-on-white in dark mode, 28px tap targets,
horizontal scroll, broken images — and, for Myanmar, Thai, Arabic and other
complex scripts, tofu boxes (□) where no font has the glyph and stacked marks
clipped by tight line-height. Visual-regression tools only tell you *something
changed* against a baseline — and a broken first version becomes the baseline.
Accessibility auditors check contrast and labels, not layout geometry.

ShotVerdict needs no baseline to start (an optional baseline mode exists for
adopting it on an app that already has known findings — see below). It renders each route at **390×844 (phone)** and
**1280×800 (desktop)**, in **light and dark** (4 renders per route), runs
deterministic DOM-geometry and computed-style checks, and reports every finding
with the route, viewport, theme, CSS selector, measured values, a fix hint, and
an **annotated screenshot crop** with the offending element boxed and labelled.

No cloud, no API key, no account. Screenshots never leave your machine.

**New in v3.8.0:** **Thaana/Syriac coverage + Livewire
interaction recipe** — `tofu-glyph` / `line-clipping` now
cover **Thaana** (U+0780–U+07BF, Dhivehi vowel marks) and
**Syriac** (U+0700–U+074F plus supplement, vowel points) —
twenty-six complex scripts — with clean Thaana-only and
Syriac-only RTL fixtures (embedded Noto subset fonts, zero
findings across phone/desktop × light/dark), and a Laravel
Livewire interaction recipe
(`examples/laravel/livewire-interaction.config.json` — modal
open and live-search results states, form never submitted).
28 built-in checks (unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v3.7.0:** **Mongolian/Tibetan coverage + Livewire
file-upload recipe** — `tofu-glyph` / `line-clipping` now
cover **Mongolian** (U+1800–U+18AF) and **Tibetan**
(U+0F00–U+0FFF, incl. stacked subjoined consonants) —
twenty-four complex scripts — with clean Mongolian-only and
Tibetan-only fixtures (embedded Noto subset fonts, zero
findings across phone/desktop × light/dark; the Mongolian
fixture renders horizontally with generous line-height —
traditional Mongolian is vertical, see the fixture note), and
a Laravel Livewire file-upload recipe
(`examples/laravel/livewire-upload.config.json` — upload
selected and progress states, form never submitted). 28
built-in checks (unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v3.6.0:** **Cyrillic/Cherokee coverage + LiveView
file-upload recipe** — `tofu-glyph` / `line-clipping` now
cover **Cyrillic** (U+0400–U+04FF) and **Cherokee**
(U+13A0–U+13FF) — twenty-two complex scripts — with clean
Cyrillic-only and Cherokee-only fixtures (embedded Noto
subset fonts, zero findings across phone/desktop ×
light/dark), a new scenario `upload` action (sets a local
test file on a file input), and a Phoenix LiveView
file-upload recipe
(`examples/phoenix/liveview-upload.config.json` — upload
selected and progress states). 28 built-in checks
(unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v3.5.0:** **Georgian/Greek coverage + Phoenix
LiveView interaction recipe** — `tofu-glyph` / `line-clipping`
now cover **Georgian** (U+10A0–U+10FF) and **Greek**
(U+0370–U+03FF, incl. tonos marks) — twenty complex scripts —
with clean Georgian-only and Greek-only fixtures (embedded
Noto subset fonts, zero findings across phone/desktop ×
light/dark), and a Phoenix LiveView interaction-state recipe
(`examples/phoenix/liveview-interaction.config.json` — modal
open and live-search results states). 28 built-in checks
(unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v3.4.0:** **Hebrew/Armenian coverage +
Storybook/Flutter recipes** — `tofu-glyph` / `line-clipping`
now cover **Hebrew** (U+0590–U+05FF, incl. niqqud) and
**Armenian** (U+0530–U+058F) — eighteen complex scripts —
with clean Hebrew-only RTL and Armenian-only fixtures
(embedded Noto subset fonts, zero findings across
phone/desktop × light/dark), a Storybook interaction-state
recipe (`examples/storybook/interaction-states.config.json`
— menu/dialog open states) and a Flutter semantics export
example (`examples/flutter/home.semantics.json`). 28
built-in checks (unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v3.3.0:** **Punjabi (Gurmukhi)/Odia coverage +
Angular/Ember recipes** — `tofu-glyph` / `line-clipping` now
cover **Gurmukhi** (U+0A00–U+0A7F) and **Odia**
(U+0B00–U+0B7F) — sixteen complex scripts — with clean
Punjabi-only and Odia-only fixtures (embedded Noto subset
fonts, zero findings across phone/desktop × light/dark), an
Angular reactive form-state recipe
(`examples/angular/form-states.config.json`) and an Ember
form-state recipe (`examples/ember/form-states.config.json`),
each waiting for the `[role=alert]` error summary. 28
built-in checks (unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v3.2.0:** **Kannada/Gujarati coverage + SolidStart/Qwik
recipes** — `tofu-glyph` / `line-clipping` now cover **Kannada**
(U+0C80–U+0CFF) and **Gujarati** (U+0A80–U+0AFF) — fourteen
complex scripts — with clean Kannada-only and Gujarati-only
fixtures (embedded Noto subset fonts, zero findings across
phone/desktop × light/dark), a SolidStart action form-state
recipe (`examples/solidstart/form-states.config.json`) and a
Qwik City `routeAction$` form-state recipe
(`examples/qwik/form-states.config.json`). 28 built-in checks
(unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v3.1.0:** **Malayalam/Telugu coverage + Astro/Remix
recipes** — `tofu-glyph` / `line-clipping` now cover **Telugu**
(U+0C00–U+0C7F) and **Malayalam** (U+0D00–U+0D7F) — twelve
complex scripts — with clean Telugu-only and Malayalam-only
fixtures (embedded Noto subset fonts, zero findings across
phone/desktop × light/dark), an Astro Actions / endpoint
form-state recipe (`examples/astro/form-states.config.json`) and
a Remix / React Router action form-state recipe
(`examples/remix/form-states.config.json`). 28 built-in checks
(unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v3.0.0:** **multi-page docs + Tamil/Sinhala coverage +
SvelteKit/Nuxt recipes** — the docs site is now separate pages
with their own navigation (English at
https://hidecard.github.io/shotverdict/, Myanmar under `mm/`; old
`?lang=mm` and `#section` links redirect, no longer one mixed
single page), `tofu-glyph` / `line-clipping` now cover **Tamil**
(U+0B80–U+0BFF) and **Sinhala** (U+0D80–U+0DFF) — ten complex
scripts — with clean Tamil-only and Sinhala-only fixtures
(embedded Noto subset fonts, zero findings across
phone/desktop × light/dark), a SvelteKit form-action recipe
(`examples/sveltekit/form-actions.config.json`) and a Nuxt
server-route form-state recipe
(`examples/nuxt/form-states.config.json`). 28 built-in checks
(unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v2.9.0:** **Ethiopic/Bengali fixtures + Laravel/Next.js
recipes + monorepo changed-only** — clean Ethiopic-only (Amharic)
and Bengali-only fixtures (embedded Noto subset fonts, zero
findings across phone/desktop × light/dark), and `tofu-glyph` /
`line-clipping` now cover **Bengali** (U+0980–U+09FF), a Laravel
form-state recipe (`examples/laravel/form-states.config.json`:
fill, submit, wait for `.invalid-feedback` from `@error`), a
Next.js server-action form-state recipe
(`examples/nextjs/server-action-form.config.json`: wait for the
`[role=alert]` error summary), and changed-only now strips
monorepo package prefixes (`apps/<name>/`, `packages/<name>/`, …)
before mapping page files to routes — one job per app, see
`examples/github-action/monorepo-changed-only.yml`. 28 built-in
checks (unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v2.8.0:** **Arabic/Devanagari fixtures + Django/Rails
recipes** — clean Arabic-only RTL and Devanagari-only fixtures
(embedded Noto subset fonts, so they render real glyphs on any
machine; zero findings across phone/desktop × light/dark, proving
no false tofu/clipping/bidi on correct RTL and conjunct text), a
Django form-state scenario recipe
(`examples/django/form-states.config.json`: fill, submit, wait for
`.errorlist`) and a Rails Turbo form-state recipe
(`examples/rails/turbo-form.config.json`: wait for the turbo-frame
error swap). 28 built-in checks (unchanged). See
[CHANGELOG.md](CHANGELOG.md).

**New in v2.7.0:** **community fixtures + recipes, VS Code 0.3.0**
— clean Vue/Nuxt-content, Svelte, Khmer-only and Lao fixtures
(embedded Noto subset fonts for Khmer/Lao, so they render real
glyphs on any machine; zero findings across phone/desktop ×
light/dark, proving no false tofu/clipping on correct text), a
Phoenix LiveView form-state scenario recipe
(`examples/phoenix/liveview-form.config.json`: fill, submit, wait
for validation feedback) and a baseline-in-CI Action recipe
(`examples/github-action/baseline.yml`). VS Code extension 0.3.0
pins CLI 2.7.0. 28 built-in checks (unchanged). See
[CHANGELOG.md](CHANGELOG.md).

**New in v2.6.0:** **Angular + Ember + Phoenix adapters**
(`--framework angular`: `@angular/core` detection, safe routes
parsed from the Routes array in `app.routes.ts` /
`app-routing.module.ts` — children nested, `loadChildren` followed
when it resolves, `:param`/`**`/redirect/`canActivate`-guarded
skipped with reasons, dev plan port 4200; `--framework ember`:
`ember-source`, `app/router.ts|js` `this.route()` nesting, custom
`path:` honoured, `:param`/`*wildcard`/engine mounts skipped, dev
plan port 4200; `--framework phoenix`, alias `liveview`:
`:phoenix` in `mix.exs`, `lib/*_web/router.ex` source-only —
`scope` prefixes, `pipe_through`/`live_session` auth,
`get`/`live`/`resources` index+new, `:id`/authenticated/forward/
LiveDashboard skipped, `mix phx.server` plan port 4000).
Source-only discovery (no framework code executed),
confirm-before-start, changed-only widens on their route tables.
Examples in `examples/angular/` + `examples/ember/` +
`examples/phoenix/`. 28 built-in checks (unchanged). See
[CHANGELOG.md](CHANGELOG.md).

**New in v2.5.0:** **font-scale sweep + 100%-vs-200% compare +
long-unbroken-string check** (from community feedback): `--font-scale
130,150,200` (repeatable; config `"fontScale": [130, 150, 200]`, MCP
array, Action comma list) or the `--font-scale-sweep` shortcut
(config `"fontScaleSweep": true`) renders every route at each size,
and the terminal, HTML report, `evidence.json`
(`fontScaleCompare`) and MCP result compare the same screen at 100%
vs 200%, listing findings that are **new at 200%**. New
`unbroken-overflow` check (warn): a long token with no spaces — URL,
email, unspaced phrase — clipped by or spilling out of its container
(scrollable/ellipsized/`overflow-wrap: anywhere` respected).
28 built-in checks. See [CHANGELOG.md](CHANGELOG.md).

**New in v2.4.0:** **Remix + SolidStart + Qwik adapters**
(`--framework remix`, alias `react-router`: `@remix-run/dev` /
`@react-router/dev` detection, safe routes from `app/routes/`
flat files, dev plan port 5173; `--framework solidstart`, alias
`solid`: `@solidjs/start`, `src/routes/*.tsx`, port 3000;
`--framework qwik`, alias `qwik-city`: `@builder.io/qwik-city`,
`src/routes/**/index.tsx`, port 5173). Optional segments check
the bare path, dynamic/destructive routes skipped with reasons,
API/resource/layout files never listed, confirm-before-start,
changed-only maps their page files to routes. Examples in
`examples/remix/` + `examples/solidstart/` + `examples/qwik/`.
27 built-in checks (unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v2.3.0:** **SvelteKit + Nuxt + Astro adapters**
(`--framework sveltekit`, alias `svelte`: `@sveltejs/kit` /
`svelte.config.*` detection, safe routes from
`src/routes/**/+page.svelte`, dev plan port 5173;
`--framework nuxt`: `nuxt` dependency / `nuxt.config.*`,
`pages/*.vue` + `app/pages/*.vue`, port 3000;
`--framework astro`: `astro` dependency / `astro.config.*`,
`src/pages/*.{astro,md,mdx,html}`, port 4321). Route groups
stripped, optional `[[param]]` checks the bare path, dynamic
`[param]`/destructive routes skipped with reasons, endpoints and
private `_` files never listed, confirm-before-start, changed-only
maps their page files to routes. Examples in
`examples/sveltekit/` + `examples/nuxt/` + `examples/astro/`.
27 built-in checks (unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v2.2.0:** **live dogfood workflow** —
[`.github/workflows/dogfood.yml`](.github/workflows/dogfood.yml)
runs ShotVerdict against its own live sites (the docs site and
[atuthin.com](https://www.atuthin.com/)) on GitHub Actions weekly
and on demand, uploads the report + evidence as an artifact, and
fails only when a run is INCOMPLETE (findings are reported, not
hidden). Plus a refreshed
[Product Hunt copy draft](community/PRODUCT-HUNT.md). 27 built-in
checks (unchanged), no behaviour changes. See
[CHANGELOG.md](CHANGELOG.md).

**New in v2.0.0:** **performance** — **parallel renders within a
route** (`--render-workers <n>`, config `"renderWorkers"`: the
viewport × theme × pass matrix runs concurrently, on top of
`--workers` route parallelism; output order, finding ids and
once-per-route security/network capture are deterministic at any
count), **browser-context reuse** (`--reuse-contexts`: pooled
contexts keyed by viewport/theme; cookies reset between renders,
localStorage/IndexedDB/service workers/HTTP cache persist — weaker
isolation, opt-in), an **in-memory static-asset cache** (`--cache`:
GET script/stylesheet/font/image served from memory on later
renders; documents and Cookie/Authorization requests never cached),
and a **timing budget** (`--timing-budget <ms>`: exceeding the
whole-run budget fails the run, exit 1, even when checks pass;
`timing.budget` + cache/context stats in terminal, report, evidence
and the Action summary). All opt-in; defaults are unchanged.
27 built-in checks (unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v1.9.0:** **Django + Rails adapters** (`--framework
django`: manage.py/urls.py source-only discovery, `include()`
followed, params/admin/login/regex skipped with reasons, runserver
plan; `--framework rails`: Gemfile/`config/routes.rb` source-only,
root/get/resources, `:id`/auth/destructive skipped, `bin/rails
server` plan) with `examples/django/` + `examples/rails/`, and
**VS Code 0.1.2** Problems-panel diagnostics (deduped across
renders, INCOMPLETE = error). 27 built-in checks (unchanged).

**New in v1.8.0:** **changed-only mode** (`--changed-only
[--changed-base origin/main] [--changed-files a,b]`, config
`"changedOnly"`): check only routes the changed files can affect —
Next.js page files map to their route, shared components/styles/
config or unrecognised files widen to **all** routes, docs/test-only
changes check nothing (reported, exit 0, not an app pass); a
**Next.js adapter** (`--framework nextjs`, alias `next`: detects the
`next` dependency + app/pages, discovers page routes from the file
system, dynamic/API/private routes skipped with reasons, dev-script
start plan); and **SARIF diagnostics polish** (rule helpUri +
markdown help, GitHub `security-severity`/`precision`, result
ruleIndex/rank/markdown, INCOMPLETE renders as invocation
notifications with `executionSuccessful: false`, `validateSarif()`).
27 built-in checks (unchanged). See [CHANGELOG.md](CHANGELOG.md).

**New in v1.7.0:** **framework adapters** — `--framework laravel`
detects `artisan`/`composer.json`, discovers **safe GET routes from
`routes/web.php`** (parameter/auth/destructive routes skipped with
reasons), and knows the `php artisan serve` start plan; `--framework
generic` reads package.json dev/start scripts. A start plan is
**never auto-run**: it executes only with the explicit `--start`
confirm flag (then ShotVerdict waits, checks, and stops the app).
Plus: **evidence `schemaVersion: "1.0"` contract**
(`shotverdict.evidence.schema.json`, `validateEvidence()`),
**secret URL redaction** in every output (userinfo and
token/secret/password query parameters become `***`), a **timing
summary** (total, per-render average/slowest, slowest route),
**`--workers`** route parallelism, **`--route`** flags,
authenticated checks via Playwright **`auth.storageState`**, new
scenario actions (`waitForSelector`, `waitForText`, `pressKey`,
`assertVisible`), and VS Code extension **0.1.1** (local-binary
preference, pinned npx, status bar, workspace-trust confirm). See
[CHANGELOG.md](CHANGELOG.md).

**New in v1.6.0:** a **custom-check plugin API** (`plugins: [{ name,
check }]` in a JavaScript config, the JS API, or the Vite plugin —
your findings flow through severity overrides, ignore rules,
baseline, SARIF and the report, and a throwing plugin marks the
render INCOMPLETE, never clean); a **Vite plugin**
(`shotverdict/vite`: checks the production build via Vite preview
after `vite build` and fails the build on findings); and a
**VS Code extension** on the Marketplace
([https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict](https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict)): Run on URL, a findings tree from
`evidence.json`, and Open Report. 27 built-in checks in total, plus
your own. See [CHANGELOG.md](CHANGELOG.md).

**New in v1.5.0:** a **reduced-motion check** (`--reduced-motion`:
renders with `prefers-reduced-motion: reduce` emulated, flagging
animations, transitions and smooth scrolling that still run —
27 checks in total); a **network inventory summary** on every web
run (request counts by type and domain, first- vs third-party,
status classes and failed requests, in terminal, report, evidence
and the Action job summary); and a **Next.js example**
([`examples/nextjs/`](examples/nextjs/README.md): runnable config,
CI workflow, security-headers snippet). See
[CHANGELOG.md](CHANGELOG.md).

**New in v1.4.0:** every finding carries an **auto-fix suggestion**
(`suggestedFix {css?, diff?, note?}` from the measured values);
**interactive scenarios** (config `scenarios`: click/hover/fill actions
applied per route/story in extra labelled renders — menus, modals,
hover and filled states); **script-stress renders**
(`--stress-scripts`: Arabic-RTL + Devanagari sample text) and a new
`bidi-overflow` check (26 checks in total); three new MCP tools
(`shotverdict_suggest_fix`, `shotverdict_security_summary`,
`shotverdict_diff_baseline`); a **third-party risk score** in the
security summary; and a GitHub Action job summary with result +
security tables. The agent rule is now a hard gate: run before
claiming UI done, error count 0, report the counts. See
[CHANGELOG.md](CHANGELOG.md).

> **Security scope, up front:** ShotVerdict's security checks are
> **passive** — main-document response headers, cookie flags and the
> rendered DOM of pages you tell it to load. It is **not a penetration
> test**: it does not probe other endpoints, test
> authentication/authorization, or test for SQL injection / XSS
> execution. A clean run means "none of these passive problems", not
> "this app is secure".

**Security checks too (v1.1.0, extended v1.3.0):** every web route also
gets eleven passive security checks — missing/weak response headers,
Permissions-Policy, COOP, CORP, SRI, sensitive-route Cache-Control,
mixed content, insecure forms, `target="_blank"` without `noopener`,
inline handlers / `javascript:` URLs, and cookie flags — once per
route, in the same report. See [Security checks](#security-checks).

**Flutter apps too:** `shotverdict flutter <dir>` checks golden-test
screenshots plus a semantics-tree export — tap targets, tappable overlap,
missing labels, estimated text overflow, blank goldens — with the same
report, evidence and exit codes. No browser and no Flutter SDK needed to
run the check. See [Flutter mode](#flutter-mode-goldens--semantics).

## Install

Requires Node.js 18+.

```bash
npm install -D shotverdict
npx playwright install chromium   # one-time browser download
# Optional extra engines: npx playwright install firefox webkit
# (on Linux add --with-deps so the OS libraries come too)
```

Or run it without installing:

```bash
npx shotverdict check http://localhost:3000
```

## Usage

```bash
# Check one page (4 renders: phone/desktop x light/dark)
shotverdict check http://localhost:3000

# Check several routes from a config file
shotverdict check

# Options
shotverdict check https://example.com --out ./qa-report
shotverdict check http://localhost:3000 --viewport phone:390x844 --theme dark
shotverdict check http://localhost:3000 --ignore ".marquee" --ignore "#cookie-banner"
shotverdict check http://localhost:3000 --expand 40        # +40% text length (longer translations)
shotverdict check http://localhost:3000 --font-scale 130   # also render at 130% root font size
shotverdict check http://localhost:3000 --stress-scripts   # + Arabic-RTL & Devanagari sample-text renders
shotverdict check http://localhost:3000 --reduced-motion   # + prefers-reduced-motion: reduce renders
shotverdict check http://localhost:3000 --fail-on warn     # warnings fail too (error|warn|never)
shotverdict check http://localhost:3000 --no-screenshots   # faster, no crops
shotverdict check http://localhost:3000 --write-baseline shotverdict-baseline.json  # record known findings, exit 0
shotverdict check http://localhost:3000 --baseline shotverdict-baseline.json        # only NEW findings fail
shotverdict check http://localhost:3000 --sarif shotverdict.sarif                   # SARIF 2.1.0 for code scanning
shotverdict check https://staging.example.com --proxy http://proxy:3128            # via a proxy (see below)
shotverdict check http://localhost:3000 --browser firefox                          # chromium (default) | firefox | webkit
shotverdict check --storybook http://localhost:6006                                # check every Storybook story (see below)
shotverdict check --storybook http://localhost:6006 --max-stories 20               # cap stories (default 50)
shotverdict flutter ./shotverdict-goldens                                          # Flutter goldens + semantics (see below)
shotverdict check https://example.com --security-only                             # passive security checks only, 1 render/route
shotverdict check https://example.com --security-profile strict                   # relaxed|balanced|strict|owasp-baseline
shotverdict check https://staging.example.com --network-policy public-only        # SSRF guard: refuse private targets
shotverdict init http://localhost:3000                                            # scaffold config + workflow + .gitignore
shotverdict check http://localhost:3000 --workers 4 --route /pricing               # routes in parallel + extra route
shotverdict check http://localhost:3000 --render-workers 4 --cache                 # renders in parallel + asset cache
shotverdict check http://localhost:3000 --reuse-contexts --timing-budget 60000     # pooled contexts + 60s budget gate
shotverdict routes --framework laravel                                             # discovered safe GET routes (read-only)
shotverdict check --framework laravel                                              # check discovered routes (app must be running)
shotverdict check --framework laravel --start                                      # confirm: start app, wait, check, stop it
shotverdict init --framework laravel                                               # scaffold config seeded with safe routes
shotverdict doctor --framework laravel                                             # engines + framework detection/plan
shotverdict doctor                                                                 # which engines are installed and launch?
shotverdict mcp                                            # MCP server (stdio) for coding agents
```

Exit codes: **0** = no error-severity findings, **1** = errors found (gate your
merge on this) or the `--timing-budget` was exceeded, **2** = usage/runtime error (for example the page never loaded,
or a render marked **INCOMPLETE** by the false-clean guard below — a loaded
block/error page is never reported as clean).

Outputs, written to `shotverdict-report/` by default:

| File | What it is |
|------|------------|
| terminal summary | Counts by severity/check, first findings, PASS/FAIL |
| `report.html` | Contact sheet: every finding with its annotated crop, measured values, fix hint |
| `evidence.json` | Machine-readable findings for agents and CI (`schemaVersion: "1.0"` contract, secret-redacted, timing summary) |
| `screenshots/*.png` | Annotated crops (red/amber box + label around the element) |

### Example output

Real output from checking this repo's deliberately broken demo fixture
(`fixtures/broken-all.html`, trimmed):

```text
$ shotverdict check http://localhost:3000/broken-all.html
ShotVerdict checked 1 route(s) x 4 render(s) (phone/desktop x light/dark by default).
  20 error(s), 22 warning(s), 0 info.
  By check: console-error: 8, horizontal-overflow: 4, text-clipped: 4, text-overflow: 4, contrast: 4, overlap: 4, broken-image: 4, stretched-image: 4, security-header: 4, tap-target: 2
  [error] horizontal-overflow http://localhost:3000/broken-all.html (phone 390x844, light) #culprit
      Element extends 172px beyond the 390px viewport, causing horizontal page scroll (page is 562px wide).
  [error] text-clipped http://localhost:3000/broken-all.html (phone 390x844, light) #clipped
      Text "This paragraph has several lines of important text but the f" is clipped: content is 120px tall but the container shows 24px with overflow hidden.
  [error] contrast http://localhost:3000/broken-all.html (phone 390x844, light) #low-contrast
      Text "This faint text fails WCAG AA contrast." has contrast 2:1 (#b6b6b6 on #ffffff), below WCAG AA 4.5:1 for normal text.
  [warn] tap-target http://localhost:3000/broken-all.html (phone 390x844, light) #tiny-button
      Tap target is 28x28px on a 390px-wide viewport; minimum recommended is 44x44px.
  ... and 22 more (see report).
Report: /path/to/shotverdict-report/report.html
Evidence: /path/to/shotverdict-report/evidence.json
Result: FAIL (error-severity findings present)
```

A clean page prints `No findings. Clean.` and exits 0.

**Next.js?** [`examples/nextjs/`](examples/nextjs/README.md) has a
runnable config (routes, expansion + reduced-motion renders,
sensitive routes, SARIF), a copy-ready GitHub Actions workflow
(build → start → wait → check) and security-header snippets for
`next.config.js`.

## Checks

| Check | What it catches | Default severity |
|-------|-----------------|------------------|
| `horizontal-overflow` | Page scrolls sideways, naming the element that sticks out and by how many px | error |
| `text-clipped` | Text cut off by a fixed-height `overflow: hidden` container (ellipsis/line-clamp respected) | error |
| `text-overflow` | Text that does not fit its button, link, or card | error |
| `contrast` | Text below WCAG AA (4.5:1 normal, 3:1 large), computed per theme | error |
| `tap-target` | Interactive elements under 44×44px at phone width (inline-in-sentence links exempt) | warn |
| `overlap` | Interactive elements overlapping enough to steal each other's taps | error |
| `broken-image` | `<img>` that failed to load | warn |
| `stretched-image` | Image rendered out of its natural aspect ratio (object-fit cover/contain respected) | warn |
| `tofu-glyph` | Complex-script characters rendering as tofu boxes (□) because no font in the stack has the glyph | error |
| `line-clipping` | Stacked marks (Myanmar kinzi, Thai tone marks…) taller than the line box, clipped or colliding | warn |
| `bidi-overflow` | RTL text overflowing its container (spills on the left, missed in LTR testing) | error |
| `console-error` | Console errors and uncaught exceptions during load | warn |
| `focus-visible` | Focusable element with no visible outline/box-shadow change when tabbed to (first 50 focusable elements, real Tab presses) | warn |
| `reduced-motion` | Animation, transition or smooth scrolling still runs under `prefers-reduced-motion: reduce` (`--reduced-motion` renders only) | warn |
| `unbroken-overflow` | Long unbroken string (URL, email, unspaced phrase) clipped by or spilling out of its container (scrollable/ellipsized respected) | warn |
| `security-header` | Main document missing CSP / `nosniff` / Referrer-Policy / framing protection (HSTS on https), or sending a value that does not protect | warn |
| `mixed-content` | HTTPS page loading an http subresource (`img`, `script`, stylesheet/icon `link`, `iframe`) | error |
| `insecure-form` | Form posting over http from https, password sent to a non-https action, or password submitted with `method=get` | error |
| `unsafe-target-blank` | `target="_blank"` link without `rel="noopener"` (noreferrer accepted) | warn |
| `inline-script` | Inline `on*` event handler or `javascript:` URL | warn |
| `insecure-cookie` | Cookie set over https without `Secure` / `HttpOnly` / `SameSite` | warn |
| `permissions-policy` | No Permissions-Policy, or `camera`/`microphone`/`geolocation`/`payment`/`usb` granted to every origin (`*`) | warn |
| `coop` | No Cross-Origin-Opener-Policy, or `unsafe-none` | warn |
| `corp` | No Cross-Origin-Resource-Policy, or `cross-origin` | warn |
| `sri` | External (cross-origin) script/stylesheet without a valid `integrity` hash | warn |
| `cache-control` | Configured sensitive route without `Cache-Control: no-store` | warn |
| `missing-label` | Flutter: tappable semantics node with no label/text/hint/tooltip | error |
| `blank-image` | Flutter: golden is blank (error) or near-blank (warn) | error/warn |

28 checks in total. The first 14 run on every web render (`focus-visible`
tabs on the normal render only — the indicator does not depend on text
length or root font size, so the `--expand`/`--font-scale`/scenario/
script-stress renders do not duplicate it); `reduced-motion` runs only
in its own `--reduced-motion` renders; the 11 passive security
checks run **once per route** (they do not depend on viewport or theme, so
they are not repeated across the 4 renders). `tap-target`, `overlap` and
`text-overflow` also run in Flutter mode, joined by `missing-label` and
`blank-image`.

Every check ships with fixture pages: an intentionally broken page it must catch,
and clean pages it must stay silent on across all 4 renders. False positives kill
QA tools, so the clean-fixture gate is part of the test suite, not a promise.

## Auto-fix suggestions

Every finding (web and Flutter) carries `suggestedFix: { css?, diff?,
note? }` in `evidence.json`, the MCP result, SARIF properties and the
HTML report (terminal shows the first lines) — a deterministic starting
fix generated from the measured values, never applied by ShotVerdict
itself:

| Check | Suggestion |
|-------|------------|
| `tap-target` | `min-width/min-height: 44px` + padding computed from the measured size |
| `text-overflow` | `white-space: normal; overflow-wrap: anywhere; height: auto` |
| `text-clipped` | `height: auto` (+ `min-height` from measured scroll height), `line-height: 1.6` |
| `line-clipping` | `line-height: 1.70` (or more when the measured ink needs it) |
| `horizontal-overflow` / `bidi-overflow` | `max-width: 100%; min-width: 0` (+ logical properties for RTL) |
| `contrast` | a computed foreground colour that reaches WCAG AA on the measured background, smallest move from the current colour |
| security headers / COOP / CORP / Permissions-Policy / Cache-Control | the exact response-header line as a diff |
| `sri`, `unsafe-target-blank`, `insecure-form`, `mixed-content`, `insecure-cookie`, `inline-script` | HTML/header diff snippets |

Review before applying: the selector is the **rendered element's**
selector, which may not be the source rule that styles it — adapt the
declarations to your stylesheet/component, then re-run and require
error count 0. Agents can fetch one fix on demand with the MCP
`shotverdict_suggest_fix` tool (below).

## Complex-script checks

Your AI built it in English. ShotVerdict checks it in every script.

- **`tofu-glyph`** covers Myanmar, Thai, Khmer, Lao, Arabic, Devanagari,
  Bengali, Tamil, Telugu, Malayalam, Kannada, Gujarati, Gurmukhi, Odia, Sinhala and Ethiopic. For each distinct character it renders the glyph on a canvas in
  the element's own font stack and compares the pixels with U+FFFF (which no
  font has, so it draws the `.notdef` box). Pixel-identical means no font in
  the fallback chain has that character and users see □. If any fallback font
  supplies the glyph, the pixels differ and the character passes — exactly as
  it renders on the page. Latin, digits and emoji are never tested.
- **`line-clipping`** measures the real glyph ink height of stacked-mark text
  (canvas `actualBoundingBoxAscent/Descent`) against the computed
  line-height. Myanmar at `line-height: 1.0` needs ~1.35× the font size just
  for the marks; the check flags the shortfall in px and suggests 1.6–1.8.
- **`bidi-overflow`** (v1.4.0) flags RTL text (computed `direction: rtl`
  or Arabic/Hebrew characters) whose content is wider than its box and
  not intentionally scrollable/ellipsized. In RTL layout the overflow
  spills on the **left**, exactly where LTR-only testing never looks.
  An RTL button/card is reported once, as `bidi-overflow`, not also as
  generic `text-overflow`. Fix with wrapping, `max-width: 100%` /
  `min-width: 0`, and logical CSS properties (`margin-inline-start`,
  `text-align: start`) instead of left/right.

### Script-stress renders (`--stress-scripts`)

`--stress-scripts` (config `"stressScripts": true`, MCP
`stressScripts`, Action `stress-scripts: 'true'`) adds two renders per
route/viewport/theme with visible text **replaced** by Arabic sample
words (`dir=rtl`, `lang=ar`) and Devanagari/Hindi sample words
(`lang=hi`) at roughly the original length — pseudo-localization with
real complex scripts, labelled `stressScript: "arabic-rtl" |
"devanagari"` in report/evidence. It catches tofu (no font coverage),
line-clipping, bidi-overflow and fixed-box overflow in those scripts
before a translation exists. Honest limits: the sample is a stress
fixture, not a translation (word lengths/shaping differ from real
copy), length is held near the original (run `--expand` separately for
longer text), and stress renders do not combine with
expand/font-scale/scenario passes; security/console/focus run on the
base render only. Clean/broken fixtures:
`fixtures/clean-arabic-hindi.html`, `fixtures/broken-bidi.html`.

## Security checks

Visual QA that ignores security ships a pretty page with no CSP. Since
v1.1.0 every web route also gets passive security checks (eleven since
v1.3.0), in the same finding format (route, selector, measured values,
fix hint, **confidence** and **source** — `response-header`,
`set-cookie` or `rendered-dom`), the same `severityOverrides` config,
baseline and SARIF output:

> **Scope: passive web security QA, not a pentest.** ShotVerdict reads
> the main document's response headers, its `Set-Cookie` flags and the
> rendered DOM of the pages it was told to load. It does **not** probe
> other endpoints, test authentication or authorization, fuzz inputs,
> or test for SQL injection / XSS execution / SSRF in your app. A clean
> security section means "none of these eleven passive problems", not
> "this app is secure". Pair it with a real scanner/pentest for that.

- **`security-header`** (warn) reads the **main document's** response
  headers: missing `Content-Security-Policy` (report-only does not count),
  `X-Content-Type-Options` other than `nosniff`, missing `Referrer-Policy`,
  no framing protection (neither `X-Frame-Options: DENY/SAMEORIGIN` nor a
  CSP `frame-ancestors`), and — on https only — missing/zero-max-age
  `Strict-Transport-Security`.
- **`permissions-policy`** (warn): no `Permissions-Policy` header, or a
  powerful feature (`camera`, `microphone`, `geolocation`, `payment`,
  `usb`) granted to every origin (`camera=*`, including embedded
  third-party frames). A broad grant stays `warn` even in the `relaxed`
  profile — it is a live exposure, not hygiene.
- **`coop`** (warn): no `Cross-Origin-Opener-Policy`, or `unsafe-none`
  (`same-origin-allow-popups` passes except under `owasp-baseline`).
- **`corp`** (warn): no `Cross-Origin-Resource-Policy`, or
  `cross-origin` (`same-origin`/`same-site` pass).
- **`sri`** (warn): an external (cross-origin) `<script src>` or
  stylesheet `<link>` without a valid `integrity="sha256/384/512-…"`
  hash — a compromised CDN file would run unchecked. Same-origin files
  are not flagged.
- **`cache-control`** (warn, opt-in): a route matching
  `security.sensitiveRoutes` (substring, or glob with `*`:
  `"/account"`, `"/admin/*"`, `"*checkout*"`) whose response does not
  send `Cache-Control: no-store`, so private responses may be cached.
- **`mixed-content`** (error): an https page loading an http subresource —
  `img` (including `srcset`), `script`, stylesheet/icon/preload `link`, or
  `iframe`. Protocol-relative `//` URLs inherit https and pass;
  `rel=canonical` http URLs are metadata, not mixed content.
- **`insecure-form`** (error): a form posting over http from an https page
  (including a submit button's `formaction`), a password field submitted
  to a non-https action, or a password submitted with `method=get` (it
  lands in the URL, history and server logs). A password form on your
  local http dev server errors too — that is the point: the same markup
  ships to production.
- **`unsafe-target-blank`** (warn): `target="_blank"` without
  `rel="noopener"` (`noreferrer` is accepted — it implies noopener).
- **`inline-script`** (warn): inline `on*` event handlers and
  `javascript:` URLs, which force a weaker CSP (`'unsafe-inline'`).
- **`insecure-cookie`** (warn, https only): a `Set-Cookie` missing
  `Secure`, `HttpOnly` and/or `SameSite` — one finding per cookie naming
  the missing flags. The cookie value is never read into a finding.

**Once per route, not once per render.** None of these depend on viewport,
theme or text expansion, so they run on the route's first successful
normal render and attach to it. Header/cookie findings are additionally
deduplicated across routes sharing the same document path, so 50
Storybook story iframes report the same missing headers once, not 50
times. Header/cookie findings have no element to box, so they carry no
screenshot crop — their evidence is the measured header/cookie name.

### Security profiles

`--security-profile <profile>` (config `security.profile`, MCP
`securityProfile`, Action `security-profile`) maps security severities.
Explicit `severityOverrides` always win over the profile.

| Profile | Effect |
|---------|--------|
| `relaxed` | Header/cookie/SRI/cache findings become `info`; HSTS is off; a broad Permissions-Policy grant stays `warn`. `mixed-content`/`insecure-form` stay `error` (live defects, not hygiene). For local dev. |
| `balanced` (default) | The severities in the checks table: headers `warn`, mixed content/insecure forms `error`. |
| `strict` | `security-header`, `permissions-policy`, `coop`, `corp`, `cache-control`, `insecure-cookie` and `sri` become `error` — gate CI on headers. |
| `owasp-baseline` | Strict, plus weak-value rules: CSP script sources allowing `'unsafe-inline'`/`'unsafe-eval'`/`*`, HSTS `max-age` under one year or missing `includeSubDomains`, weak `Referrer-Policy` (`unsafe-url`, `no-referrer-when-downgrade`), COOP `same-origin-allow-popups`, `SameSite=None` cookies; `inline-script`/`unsafe-target-blank` become `error`. |

### `--security-only`, summary and external inventory

`shotverdict check <url> --security-only` (config `"securityOnly": true`)
runs only the eleven passive security checks — one render per route, no
layout/focus/console checks. Every web run (security-only or not) prints
a **security summary** (profile, network policy, security finding counts)
and an **external resource inventory**: every cross-origin subresource
the page loads (script/link/img/iframe/media), its origin, and whether
it carries SRI — in the terminal, `report.html` and `evidence.json`
(`externalResources`, plus `securitySummary`). It answers "which third
parties does this page depend on?" without a network tab.

The security summary includes a **third-party risk score** (0–100), a
simple documented triage signal — not a security rating:

```
score = min(100,
  15 per external script without SRI     (cap 45)
+  8 per external stylesheet without SRI (cap 24)
+ 10 per external iframe                 (cap 20)
+ 10 per http:// external resource       (cap 20)
+  2 per distinct external origin        (cap 10))
levels: 0 none · 1–19 low · 20–49 medium · 50–79 high · 80+ critical
```

The factors behind the score are listed wherever it is shown
(terminal, `report.html`, `evidence.json` `securitySummary`, Action
job summary + `third-party-risk` output, MCP
`shotverdict_security_summary`). A low score means little unpinned
third-party surface — it does not mean the page is secure.

### Network inventory summary

Every web run also records a **network inventory**: what each route
actually fetched during its first successful normal render
(navigation, load, auto-scroll and checks — scenario/stress/expansion
renders are not re-counted, so counts are per page load). Request
counts **by resource type** (document/script/stylesheet/image/font/
xhr/fetch/…) and **by domain**, the **first- vs third-party** split
(third-party = cross-origin, with its domains and types), response
**status classes**, **failed requests**, and browser-reported
response bytes. It is printed in the terminal, tabulated in
`report.html` (by type, by domain, per route, failed), stored in
`evidence.json` (`networkInventory` per route + `summary.network`),
returned by the MCP check tool, and summarized in the GitHub Action
job summary (`network-requests` / `third-party-requests` outputs).
Aggregates only: individual request URLs are not stored (query
strings can carry tokens); failed requests show origin + path with
the query stripped. Requests blocked by the SSRF network policy
appear as failed (`blockedbyclient`). `data:`/`blob:` subresources
may not surface as request events at all (Chromium does not emit
them), so they can be absent from the counts. This is an inventory, not a
performance budget — no thresholds and no findings; it answers "what
did this page load, and from where?" next to the external-resource
inventory and third-party risk score above.

### Per-finding ignore (reason required)

Suppress one accepted finding without disabling a whole check:

```json
"ignore": [
  { "check": "sri", "selector": "#cdn-script",
    "reason": "Vendor pins this file and rotates the hash weekly (ticket 123)" }
]
```

`check` is a check id (or `*`), `selector` must match the finding
selector exactly (or `*`), optional `route` is a substring/glob.
**`reason` is required** — a rule without a written reason is a config
error (exit 2), so suppressions stay auditable. Ignored findings are
counted and reported (`Ignored: N finding(s) suppressed…`,
`summary.ignored` in evidence), never silently dropped.

### Network policy (SSRF guard)

ShotVerdict renders whatever URL it is given, so pointing it at an
internal address would make the scanner itself the SSRF client.
`--network-policy` (config `network` / `networkPolicy`, MCP
`networkPolicy`, Action `network-policy`) guards that:

- **`allow-private` (default)** — localhost/private/link-local targets
  are allowed, because checking `http://localhost:3000` is the main use.
- **`public-only`** — localhost, private (RFC 1918), link-local, CGNAT,
  documentation/reserved, `.local`/`.internal` target URLs are refused
  before the browser launches (clear message, exit 2), and the browser
  is stopped from fetching such subresources/redirects too. Use it when
  scanning public/staging URLs, especially untrusted ones.
- **Cloud metadata is always blocked**, in both policies:
  `169.254.169.254` and `metadata.google.internal` (targets and
  subresource fetches), unless explicitly listed in
  `network.allowedHosts`.
- Config: `"network": { "allowPrivateAddresses": false,
  "allowedHosts": ["staging.example.com", "*.internal.example.com"],
  "blockedHosts": [] }` — exact hosts or `*.suffix` wildcards;
  `blockedHosts` always wins, `allowedHosts` exempts a host from the
  metadata block and from `public-only`.

**Honest limit — DNS rebinding:** host checks are lexical (the hostname
or IP written in the URL; decimal/hex IP spellings are normalized by
the URL parser and caught). A public hostname whose DNS resolves or
rebinds to a private address is **not** detected — the browser resolves
DNS itself and ShotVerdict does not pin resolved addresses.
`public-only` stops direct internal URLs, not a hostile DNS record;
scan truly untrusted targets in a network sandbox.

### `shotverdict init` and the config schema

```bash
shotverdict init http://localhost:3000   # --force to overwrite
```

scaffolds `shotverdict.config.json` (with `$schema`, security profile,
sensitive routes, network policy and an ignore example),
`.github/workflows/shotverdict.yml`, and a `.gitignore` entry for the
report directory. Existing files are kept (and reported) unless
`--force`. The config JSON schema ships as
`shotverdict.config.schema.json` in the package/repo root; point
`"$schema"` at it (relative path or the raw GitHub URL) for editor
completion and validation. See `examples/shotverdict.config.example.json`.

## Text-expansion mode

`--expand 40` (or `"expandPercent": 40` in config) renders every route a
second time with all visible text lengthened by ~40% — each text node padded
deterministically with its own words — and runs the same checks. Findings
from those renders are tagged `+40% text expansion` in the terminal, the
HTML report and `evidence.json` (`expansionPercent`). It catches the nav
that fits in English and pushes the page sideways in German or Myanmar,
before the translation exists. Code blocks are not expanded.

## Font-scale mode

`--font-scale 130` (or `"fontScale": 130` in config, `fontScale` in MCP,
`font-scale` in the GitHub Action) renders every route **again** with the
root font-size scaled to 130% — an injected `html { font-size: 130%
!important }` before any check runs. That simulates a user who raised
their browser font size: `rem`/`em` layout grows, fixed-px boxes and
px-sized text do not, and the mismatch is exactly where labels spill out
of buttons and nav bars wrap into each other. Valid range is 100–300;
100 is the normal size and adds no renders. Findings from these renders
are tagged `font scale 130%` in the terminal and HTML report and carry
`"fontScale": 130` in `evidence.json` (renders carry it too), and the
baseline fingerprint includes the font scale, so a font-scale finding is
never confused with the same finding at normal size. Combined with
`--expand 40`, both stresses render as well as each alone (normal,
expanded, font-scaled, expanded+font-scaled at the largest scale).

**Sweep (v2.5.0):** checking one size can miss the size where the
layout actually breaks, so `--font-scale` also takes a comma list —
`--font-scale 130,150,200`, repeatable — config `"fontScale":
[130, 150, 200]`, an MCP array, or a comma list in the Action
`font-scale` input. `--font-scale-sweep` (config
`"fontScaleSweep": true`, MCP `fontScaleSweep`) is the 130/150/200
shortcut. Each scale is its own labelled render, and the run ends
with a **100%-vs-200% comparison** (200% when rendered, else the
largest scale): per route/viewport/theme, how many layout findings
at each size and which are **new at 200%** — in the terminal
summary, a `Font scale: 100% vs 200%` section in `report.html`,
`fontScaleCompare` in `evidence.json`, and the MCP result.
Once-per-route checks (security, console, focus) are excluded from
both sides so the comparison is about layout, not about which
render they ran on.

**Long unbroken strings (v2.5.0):** the `unbroken-overflow` check
(warn, every web render) flags a token of 24+ characters with no
spaces — a URL, an email address, a hash, an unspaced phrase —
whose content is wider than its box and is clipped by it (or an
ancestor) or spills past the viewport edge. Wrapped text fitting
proves nothing about these: they cannot break at a space.
Deliberately scrollable (`overflow: auto/scroll`), ellipsized, and
`overflow-wrap: anywhere` elements are respected. Fix with
`overflow-wrap: anywhere` (the suggestedFix) or deliberate
scroll/ellipsis. Fixtures: `fixtures/broken-unbroken.html`,
`fixtures/clean-unbroken.html`.

Honest limit: this scales the root font-size only. Text sized in `px`
does not grow — which is also true for a real user font-size setting in
most browsers — so a clean font-scale render proves your `rem`/`em`
layout has headroom, not that every pixel-sized label fits at 200% zoom.
Browser zoom is a different stress (it shrinks the effective viewport;
check that with a narrower `--viewport`).

## Focus-visible check

Since v1.2.0 every normal web render also tabs through the page: real
Tab key presses (so `:focus-visible` matches the way it does for a
keyboard user, not programmatic `.focus()`), up to the first 50
focusable elements. An element whose computed `outline` and
`box-shadow` do not visibly change when it receives focus is flagged
`focus-visible` (warn), with the focused and unfocused values measured.
`outline: none` with no replacement is the classic AI-built-app bug:
the page looks fine with a mouse and is unusable with a keyboard.
Screen-reader-only skip links, disabled controls, `aria-hidden`
subtrees and `ignoreSelectors` are excluded. A background-colour-only
focus change is still flagged — give keyboard focus an outline or a
box-shadow ring, e.g. `:focus-visible { outline: 3px solid currentColor;
outline-offset: 2px; }`. Promote it with
`"severityOverrides": { "focus-visible": "error" }` to gate CI on it.

## Reduced-motion check

`--reduced-motion` (config `"reducedMotion": true`, MCP
`reducedMotion`, Action `reduced-motion: 'true'`) adds one labelled
render per viewport/theme with `prefers-reduced-motion: reduce`
emulated **before navigation** — at the browser-context level, so CSS
media queries and load-time `matchMedia()` checks in page script both
see the preference (emulating after load would false-flag JS that
correctly gates on load). Only the `reduced-motion` check runs in
these renders; findings/renders are labelled `reducedMotion` in the
terminal, report and `evidence.json`, and the baseline fingerprint
includes it (pre-1.5 baselines still match base renders). If the
emulation does not apply in the browser, the render is INCOMPLETE
(exit 2), never a silent pass. Like `--font-scale`, this simulates a
user preference, so it is opt-in.

Flagged (warn; promote with
`"severityOverrides": { "reduced-motion": "error" }`):

- CSS animations and Web Animations (`element.animate()`) still
  running or pending, with name, duration and iterations measured;
- transitions still defined over 50ms on visible elements — idle at
  load, but they animate on hover/focus/state change;
- `scroll-behavior: smooth` on the root element.

Durations at or under 50ms count as effectively instant, so the
common reset passes:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

Better still, define motion only under
`@media (prefers-reduced-motion: no-preference)` (Tailwind:
`motion-safe:` variants), and check
`matchMedia('(prefers-reduced-motion: reduce)')` before starting JS
animation. Fixtures: `fixtures/broken-reduced-motion.html` (spinner,
pulse, hover transition, smooth scroll, ungated `element.animate`)
and `fixtures/clean-reduced-motion.html` (same motion, gated).
Honest limits: `requestAnimationFrame`-driven motion (canvas,
GSAP-style tickers), SMIL, animated images (GIF/WebP) and video
autoplay are not visible to `getAnimations()`/computed style and are
not judged; animations inside iframes/shadow DOM are not reached.

## Browser engines: Chromium, Firefox, WebKit

`--browser chromium|firefox|webkit` (or `"browser"` in config, the
action's `browser` input, or the MCP `browser` argument) renders every
route in that Playwright engine instead of Chromium. The default is
Chromium. Each engine is a separate one-time download:

```bash
npx playwright install firefox webkit        # macOS / Windows
npx playwright install --with-deps firefox webkit   # Linux (OS libraries too)
```

If the chosen engine cannot launch — not downloaded, or downloaded
without its OS libraries (the usual WebKit-on-Linux case) — ShotVerdict
exits 2 and names the exact install command for that engine; it never
silently falls back to Chromium and reports a Firefox run that never
happened. `shotverdict doctor` (and the MCP `shotverdict_doctor` tool)
reports every engine: installed or not, actually launched or not, its
version, and the install command when it cannot run. The engine used is
recorded in the terminal summary, `report.html` and `evidence.json`
(`"browser"`). One run uses one engine — run it once per engine in CI
(a matrix job per engine works well) to compare rendering.

## Interactive scenarios (click / hover / fill / wait / assert)

Load-time checks cannot see an open menu, a hover card, or a filled
form. Config `scenarios` (or MCP `scenarios`) adds **extra labelled
renders** per route/story — viewport × theme, normal text — with
actions applied after load, before checks:

```json
"scenarios": [
  { "name": "menu open", "routes": ["/"],
    "actions": [{ "type": "click", "selector": "#menu-button" }] },
  { "name": "search filled",
    "actions": [{ "type": "fill", "selector": "#search", "value": "shoes" },
                { "type": "hover", "selector": ".card" }] }
]
```

- Action types: `click`, `hover`, `fill` (fill requires a string
  `value`), `waitForSelector` (selector becomes visible),
  `waitForText` (`text` becomes visible, optional `selector` scope),
  `pressKey` (`key` in Playwright syntax — `Enter`, `Escape`, `Tab`,
  `Control+k` — optionally on a `selector`), `assertVisible`
  (`selector` and/or `text` must be visible, else the render is
  INCOMPLETE), and `upload` (sets the local test file at `value`
  on the file-input `selector` — the file is sent to the app, so
  use throwaway content against dev/test only). Every action takes an optional `timeoutMs`
  (100–30000, default 5000). Selectors are Playwright locators; the
  first match is used.
  Caps: 20 scenarios, 20 actions each; names must be unique (they
  label renders/findings and are part of the baseline fingerprint).
- `routes` limits a scenario (substring/glob matched against the route
  URL **or the Storybook story name**, e.g. `"Button / Primary"`);
  without it the scenario applies to every route/story.
- Renders/findings carry `scenario: "<name>"` in the terminal, HTML
  report, `evidence.json`, SARIF and MCP results; screenshots are
  named with the scenario.
- **A failed action is INCOMPLETE (exit 2)**, with the reason — the
  un-interacted base state is never silently reported as the scenario
  state. Fix the selector or limit the scenario with `routes`.
- Scenario renders do not combine with `--expand` / `--font-scale` /
  `--stress-scripts` passes (each is its own labelled pass), and
  security/console/focus-visible run on the base render only, so they
  are not duplicated per scenario.
- Fixture: `fixtures/interactive-scenario.html` (clean base; click
  reveals a tiny tap target, hover reveals overflowing text).

## Framework adapters, start/wait, auth, workers

A **framework adapter** knows how to detect a project, what its
start command would be (a *plan*), and which routes can be
discovered safely from source:

```bash
shotverdict routes --framework laravel     # list discovered routes (read-only)
shotverdict check --framework laravel      # check safe routes; app must be running
shotverdict check --framework laravel --start   # confirm start -> wait -> check -> stop
shotverdict init --framework laravel       # config seeded with safe routes
shotverdict doctor --framework laravel     # detection, PHP, routes, plan
```

- **Laravel** (`--framework laravel`, config `"framework":
  "laravel"`): detected from the `artisan` file + `composer.json`
  requiring `laravel/framework`. Routes are parsed from
  `routes/web.php` **source only** — no PHP is executed for
  discovery. `Route::get`/`Route::view` routes are *safe* unless
  they have required `{parameters}`, `auth` middleware, or a
  destructive-looking segment (`logout`, `delete`, `destroy`, …);
  skipped routes are listed with reasons by `shotverdict routes`
  and never auto-checked. Optional parameters (`{slug?}`) check
  the bare path. Start plan: `php artisan serve
  --host=127.0.0.1 --port=8000`.
- **Next.js** (`--framework nextjs`, alias `next`, config
  `"framework": "nextjs"`): detected from the `next` dependency +
  `next.config.*` / `app`|`pages` directory (incl. `src/` variants).
  Page routes are discovered from the file system — app-router
  `page.*` (route groups stripped, private `_folder`/parallel
  `@slot`/intercepting routes skipped) and pages-router files
  (`_app`/`_document`/`api/` skipped); dynamic `[param]` and
  destructive-segment routes are listed with reasons and never
  auto-checked. Start plan: the package.json `dev` (else `start`)
  script, port from `-p` or 3000. Rewrites/middleware auth/i18n
  prefixes are not applied — verify with `shotverdict routes`.
- **Django** (`--framework django`): detected from `manage.py` /
  Django dependency / settings.py. Routes parsed from `urls.py`
  **source only** (`include()` followed, ROOT_URLCONF honoured, no
  Python executed); `<converter:param>`, `admin/`, login/permission
  decorators and non-literal `re_path` patterns are skipped with
  reasons. Plan: `python manage.py runserver 127.0.0.1:8000`.
  Middleware auth + `i18n_patterns` prefixes not applied.
- **Rails** (`--framework rails`): detected from Gemfile `rails` /
  `config/application.rb`. Routes parsed from `config/routes.rb`
  **source only** (no Ruby executed): `root`, `get`, `resources`
  (index/new safe; show/edit `:id` skipped), `namespace` prefixes;
  `authenticate`/`constraints` blocks and destructive segments
  skipped with reasons; non-GET never listed. Plan:
  `bin/rails server -b 127.0.0.1 -p 3000`. Engine mounts/Devise
  routes not expanded.
- **SvelteKit** (`--framework sveltekit`, alias `svelte`, v2.3.0):
  detected from `@sveltejs/kit` / `svelte.config.*` + `src/routes`.
  Routes from `src/routes/**/+page.{svelte,md,svx}` (route groups
  stripped, `[[optional]]` checks the bare path; `[param]` and
  destructive segments skipped with reasons; `+layout`/`+server`
  endpoints never listed). Plan: `dev` script, port 5173.
  Hooks auth / load redirects / adapter base path not applied.
- **Nuxt** (`--framework nuxt`, v2.3.0): detected from the `nuxt`
  dependency / `nuxt.config.*`. Routes from `pages/*.vue` (Nuxt 4:
  `app/pages/*.vue`), `index` stripped, same dynamic/destructive
  skipping. Plan: `dev` script, port 3000. routeRules, middleware
  auth and i18n prefixes not applied.
- **Astro** (`--framework astro`, v2.3.0): detected from the
  `astro` dependency / `astro.config.*`. Routes from
  `src/pages/*.{astro,md,mdx,html}` (`_`-private and `.ts`/`.js`
  endpoints never listed), same skipping. Plan: `dev` script,
  port 4321. Redirects/middleware/base+i18n config not applied;
  `getStaticPaths` routes stay dynamic-skipped.
- **Remix** (`--framework remix`, alias `react-router`, v2.4.0):
  detected from `@remix-run/dev` / `@react-router/dev` (or
  `remix.config.*` / `react-router.config.*` + `app/routes`).
  Routes from `app/routes/` flat files (`_index`, dot segments,
  `($lang)` optional, `_layout` pathless stripped; `$param`/`$`
  splat and destructive segments skipped with reasons; `api.*`
  never listed). Plan: `dev` script, port 5173. Loader
  redirects/auth, code-defined routes and data-only resource
  routes not applied.
- **SolidStart** (`--framework solidstart`, alias `solid`,
  v2.4.0): detected from `@solidjs/start` / `solid-start`.
  Routes from `src/routes/*.{tsx,jsx,md,mdx}` (`[[optional]]`
  bare path; `[param]`/`[...404]` skipped; `api/`/`.ts` never
  listed). Plan: `dev` script, port 3000.
- **Qwik** (`--framework qwik`, alias `qwik-city`, v2.4.0):
  detected from `@builder.io/qwik-city`. Routes from
  `src/routes/**/index.{tsx,jsx,md,mdx}` (`layout`/`plugin@`
  never listed, same skipping). Plan: `dev` script, port 5173
  (preview 4173).
- **Angular** (`--framework angular`, v2.6.0): detected from
  `@angular/core` (or `angular.json` + a routes file). Routes
  parsed from the Routes array literal in `app.routes.ts` /
  `app-routing.module.ts` / `*.routes.ts` (children nested,
  `loadChildren` followed when it resolves inside the project;
  `:param`, `**`, redirect and guard routes skipped with
  reasons). Plan: `dev` script, port 4200. No TypeScript executed.
- **Ember** (`--framework ember`, v2.6.0): detected from
  `ember-source` (or `ember-cli-build.js` + `app/router.*`).
  Routes from `app/router.ts|js` `this.route()` nesting (custom
  `path:` honoured; `:param`/`*wildcard`/engine mounts skipped).
  Plan: `dev` script, port 4200.
- **Phoenix** (`--framework phoenix`, alias `liveview`, v2.6.0):
  detected from `:phoenix` in `mix.exs`. Routes from
  `lib/*_web/router.ex` source only (`scope` prefixes,
  `pipe_through`/`live_session` auth applied; `get`/`live`/
  `resources` index+new; `:id`, authenticated, `forward` and
  LiveDashboard skipped). Plan: `mix phx.server`, port 4000.
  No Elixir executed; `mix phx.routes` never run.
- **Generic** (`--framework generic`): detected from package.json
  `dev`/`start`/`preview` scripts (plan: `npm run <script>`, port
  from the script or the tool default — Vite 5173, Next 3000…);
  routes come from the config.
- **Confirm-before-start:** a start plan is data, never auto-run.
  Without `--start`, a local app that does not answer fails with
  the plan printed (exit 2, nothing checked — not clean). With
  `--start`, ShotVerdict runs the plan (or config
  `start.command` / `--start-command`), polls the wait URL,
  checks, then stops the process group.
- **Generic start/wait config:** `"start": { "command": "npm run
  dev", "waitUrl": "http://localhost:3000", "timeoutMs": 60000 }`
  (shell string or argv array; still needs `--start`) and
  `"wait": { "url": "...", "timeoutMs": 60000 }` /
  `--wait-url` to poll an already-running app before checking.
- **Authenticated checks:** `"auth": { "storageState":
  "shotverdict-auth.json" }` or `--storage-state <path>` loads a
  Playwright storageState (cookies/localStorage from a logged-in
  session) into every browser context. The file contents never
  enter evidence/report — evidence records only
  `auth: { storageState: true }`. Treat the file as a secret; do
  not commit it.
- **Workers:** `--workers <n>` / config `"workers"` (1–16) checks
  routes concurrently.
- **Render workers (v2.0.0):** `--render-workers <n>` / config
  `"renderWorkers"` (1–16, default 1) renders one route's
  viewport × theme × pass matrix concurrently. Peak concurrent
  pages is workers × render-workers — mind your dev server and CI
  CPU. Output order, finding ids and once-per-route security/
  network capture are identical at any count: every normal render
  collects a security/network candidate and the first successful
  one in render order is kept, exactly as the sequential run chose
  it. Custom-check plugins may run concurrently — keep plugin
  state concurrency-safe.
- **Context reuse (v2.0.0):** `--reuse-contexts` / config
  `"reuseContexts"` pools browser contexts keyed by viewport/theme/
  reduced-motion instead of creating one per render (warm HTTP
  cache, no context-creation cost). Isolation is weaker, so it is
  opt-in: cookies reset to the `storageState` (or cleared) and
  permissions cleared between renders, but localStorage, IndexedDB,
  service workers and the HTTP cache persist in the pooled context.
  `--no-reuse-contexts` overrides a config `true`.
- **Asset cache (v2.0.0):** `--cache` / config `"cache"` keeps GET
  script/stylesheet/font/image responses in memory (5 MB per entry,
  64 MB total, oldest evicted) and serves later renders from it —
  parallel renders asking for the same asset share one fetch.
  Documents are never cached (headers/cookies judged fresh every
  render); requests carrying Cookie/Authorization/Range and
  responses with Set-Cookie or `Cache-Control: no-store/private/
  no-cache` are never cached. `--no-cache` overrides config.
  `timing.cache` reports hits/misses/entries/bytes.
- **Timing budget (v2.0.0):** `--timing-budget <ms>` / config
  `"timingBudgetMs"` gates the check run's wall-clock (browser launch through checks, as in `timing.totalMs`; report writing and app start/stop are outside it): exceeding it
  exits 1 (MCP verdict `fail`, Vite build fails, Action job fails)
  even when every check passes and even with `--fail-on never`;
  INCOMPLETE/load failures still exit 2. `timing.budget`
  (`limitMs`/`totalMs`/`exceeded`/`overByMs`) is in terminal,
  report and evidence.
- **`--route <path>`** (repeatable) adds routes on top of config
  routes / framework discovery; **`--no-screenshots`** skips crops
  (config `"screenshots": false`; `--screenshots` re-enables).

### Changed-only mode

`--changed-only` checks only the routes your change can affect, so
PR CI stays fast: changed files come from git (working tree +
staged + untracked, plus `--changed-base <ref>` for a `base...HEAD`
PR diff — fetch the ref first, e.g. `actions/checkout` with
`fetch-depth: 0`), or an explicit `--changed-files a,b` list.
Next.js app/pages page files map to their route; shared
components/styles/config, Laravel routes/views, dynamic-segment
pages and anything unrecognised widen to **all** routes (never a
silent skip); docs/test/CI-only changes check nothing and exit 0
with that stated — not an app pass. No git repo and no file list is
an error (exit 2). Config: `"changedOnly": true | { "base":
"origin/main" } | { "files": [...] }`. Evidence/report carry the
selection (`changedOnly`: files, reasons, checked/skipped routes).
GitHub Action inputs: `changed-only`, `changed-base`.

**Monorepos:** package prefixes (`apps/<name>/`, `packages/<name>/`,
`services/<name>/`, `sites/<name>/`, `projects/<name>/`) are stripped
before mapping, so `apps/web/app/pricing/page.tsx` maps to
`/pricing`, `apps/web/docs/guide.md` checks nothing, and a shared
`packages/ui/src/...` change widens to all routes. Route names are
per-app, so run **one job/config per app** (each with its own
`baseUrl` and routes) rather than merging apps into one run —
copy `examples/github-action/monorepo-changed-only.yml`. A change
in another app still maps by its own page files, so filter with
path-based job conditions if you only want an app's job to run
when its own (or a shared package's) files change; when in doubt
the widening rules check more, never less.

### Evidence contract, redaction, timing

`evidence.json` carries **`schemaVersion: "1.0"`**, described by
[`shotverdict.evidence.schema.json`](shotverdict.evidence.schema.json)
(shipped in the npm package). Within 1.x, fields are only added —
never removed or re-typed; consumers check `schemaVersion` and
ignore unknown fields. `validateEvidence(doc)` (JS API) checks a
document against the contract. SARIF output carries rule
helpUri/markdown help, GitHub `security-severity`/`precision`,
result ruleIndex/rank/markdown messages, and INCOMPLETE renders as
invocation notifications (`executionSuccessful: false`);
`validateSarif(doc)` checks the emitted shape.

**Secret redaction:** every output surface — terminal, report.html,
evidence.json, SARIF, baseline, MCP results — replaces URL
userinfo and sensitive query/fragment parameters (`token`,
`api_key`, `secret`, `password`, `signature`, `session`, …) with
`***`, keeping parameter names so URLs stay readable. A secret in
a URL *path* segment cannot be recognised generically — do not
put secrets in paths.

**Timing summary:** terminal, report and evidence
(`timing` + `summary.timing`) report total wall-clock, per-render
average/slowest, per-route totals, worker/render-worker counts,
context created/reused stats, asset-cache hits/misses and the
timing-budget verdict; each render carries `durationMs`.

## Storybook mode

Point ShotVerdict at a running (or built-and-served) Storybook and it
checks every story, not just routes:

```bash
shotverdict check --storybook http://localhost:6006
shotverdict check --storybook http://localhost:6006 --max-stories 20
```

Stories are discovered from the index Storybook itself serves:
`index.json` on Storybook 7+ (only `type: "story"` entries — docs pages
are skipped), falling back to `stories.json` on Storybook 6. Each story
is rendered at its preview iframe URL
(`iframe.html?id=<story-id>&viewMode=story`, without the manager
chrome) at phone + desktop, light + dark, with the same checks (security headers deduplicated across stories) —
including `--expand`, `--stress-scripts`, config `scenarios`
(actions applied per story; limit with `routes: ["Button / Primary"]`),
`--browser`, baselines and SARIF. Findings carry
the story's route name (`Components/Button / Primary`) alongside the
iframe URL in the terminal, report and `evidence.json`
(`routeName`, plus a `storybook` block with the discovery source and
counts). `--max-stories` caps how many stories are checked (default
50); when the cap cuts the list, the output says so and names how many
stories were **not** checked — truncation is never silent. The same
options exist in config (`"storybook"`, `"maxStories"`), the GitHub
Action (`storybook`, `max-stories` inputs) and MCP (`storybook`,
`maxStories` arguments). Storybook mode cannot be combined with a
positional URL — it discovers its own URLs. Small stories are checked,
not blocked: a story iframe is legitimately a near-empty page (one
button, no title), so story renders skip the false-clean guard below —
discovery already proved the Storybook index is reachable. If neither
index file yields stories, the run fails loudly (exit 2) naming both
failures instead of checking nothing and calling it clean. ShotVerdict
does not start Storybook for you; serve it first (dev server or a
static build).

## Flutter mode (goldens + semantics)

```bash
shotverdict flutter ./shotverdict-goldens
shotverdict flutter ./shotverdict-goldens --fail-on warn --sarif shotverdict.sarif
shotverdict flutter ./shotverdict-goldens --write-baseline shotverdict-baseline.json
```

Point it at a directory of golden-test screenshots. It is scanned
recursively; each `<name>.png` is one render, with an optional sibling
`<name>.semantics.json` carrying the semantics tree for that screen.
`<name>.dark.png` / `<name>.light.png` set the theme from the file name
(the semantics file is then `<name>.dark.semantics.json`). No browser is
launched and no Flutter SDK is needed to run the check — the PNGs are
decoded by a small built-in reader (non-interlaced PNGs, which is what
Flutter goldens are; interlaced files are INCOMPLETE, exit 2, never
silently misread).

Semantics format — rects in **logical pixels**, origin top-left, flags
using Flutter `SemanticsFlag` names:

```json
{
  "name": "Home",
  "theme": "light",
  "width": 390,
  "height": 844,
  "devicePixelRatio": 3,
  "nodes": [
    { "label": "Welcome back", "text": "Welcome back",
      "rect": { "x": 16, "y": 180, "width": 300, "height": 24 },
      "flags": [] },
    { "label": "Save", "text": "Save",
      "rect": { "x": 16, "y": 700, "width": 358, "height": 48 },
      "flags": ["isButton", "hasTapAction"] },
    { "label": "Settings",
      "rect": { "x": 330, "y": 16, "width": 44, "height": 44 },
      "flags": ["isButton", "hasTapAction"] }
  ]
}
```

`name`, `theme`, `width`, `height`, `devicePixelRatio` are optional
(theme also comes from the file name; size from the PNG). Per node,
`label` and `rect` are required; `text` (visible text), `hint`,
`tooltip`, `id` (stable selector), `fontSize` and `maxLines` (text-fit
inputs) are optional. A bare array of nodes is accepted instead of the
object, `flags` may be an object (`{ "isButton": true }`), flag booleans
may sit on the node, and an `actions` array (`["tap", "longPress"]`) is
understood — hand-written exporters do not have to match one exact shape.

Checks, in the same finding/report/`evidence.json` format and exit codes
as web mode (annotated evidence is a copy of the golden with the finding
boxed; `--baseline`, `--write-baseline`, `--sarif`, `--fail-on`,
`--out`, `--no-screenshots` and config `severityOverrides` all work):

| Check | Rule | Severity |
|-------|------|----------|
| `tap-target` | Tappable node (`hasTapAction`/`hasLongPressAction`/`isButton`/`isLink`) under 44×44 logical px; disabled nodes exempt | warn |
| `overlap` | Tappable nodes overlapping >8px both ways and ≥15% of the smaller; full containment (parent/child, badge-in-button) is not flagged | error |
| `missing-label` | Tappable node with no label, text, hint or tooltip | error |
| `text-overflow` | Estimated text width vs rect width (heuristic below) | warn, error at ≥2× |
| `blank-image` | One colour covers ≥99.95% of pixels (blank) or ≥99.5% (near-blank) | error / warn |

A golden **without** a semantics file still gets the blank-image check
and is counted and reported as semantics-less — never silently treated
as fully checked. A semantics file with no PNG, a malformed semantics
file, or an undecodable PNG makes that render **INCOMPLETE** (exit 2),
the same false-clean rule as web mode. An empty/missing directory is a
usage error (exit 2), not a clean pass.

**Text-overflow heuristic, exactly.** Estimated width = sum of per-glyph
advances × font size (node `fontSize`, else 14). Advances as a fraction
of font size: combining marks 0 (they stack on their base), spaces and
narrow glyphs (`i l j . , : ; ' | ! ( ) [ ]`) 0.3, wide Latin
(`M W @ %`) 0.8, CJK/fullwidth 1.0, Myanmar/Thai/Lao/Khmer/Arabic/
Devanagari/Bengali/Tamil/Telugu/Malayalam/Kannada/Gujarati/Gurmukhi/Odia/Sinhala/Ethiopic base glyphs 0.65, everything else 0.5. Available
width = rect width (minus 16px padding for tappables wider than 32px),
times the assumed lines: tappables 1 line unless `maxLines` says more;
plain text wraps into the lines its rect height allows at 1.4×
line-height. The widest explicit line (`\n` in merged labels) must fit.
Visible `text` is preferred; the `label` is used as text only for
non-tappable nodes and wide tappables — a square icon button's label is
an accessibility name, not visible text, and is never estimated.
Flagged when estimated/available > 1.15 (warn) or ≥ 2 (error). It is an
estimate, not a text layout: verify against the golden, and export
`text`/`fontSize`/`maxLines` to sharpen it.

### Exporting from `flutter test`

Drop this helper into your test folder, wrap the app in a
`RepaintBoundary`, and export each screen you want checked. It writes
the PNG and semantics JSON side by side; existing `matchesGoldenFile`
goldens also work if you place a matching `.semantics.json` beside each
PNG. (Honest limit: this snippet has not been run against a real
Flutter SDK by this project — the format it writes is what ShotVerdict's
tests cover. On newer Flutter versions `data.hasFlag(...)` is deprecated
in favour of `data.flags.…`; adapt those lines if your analyzer says so.
`dart:io` file writes need a non-web test target.)

```dart
// test/shotverdict_export_test.dart
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';

final _boundaryKey = GlobalKey();

Future<void> exportShotVerdict(
  WidgetTester tester,
  String name, {
  String dir = 'shotverdict-goldens',
  String theme = 'light',
}) async {
  final semantics = tester.ensureSemantics();
  await tester.pumpAndSettle();

  // 1. Golden PNG from the RepaintBoundary wrapping the app.
  final boundary = _boundaryKey.currentContext!.findRenderObject()!
      as RenderRepaintBoundary;
  final image = await boundary.toImage(pixelRatio: tester.view.devicePixelRatio);
  final png = await image.toByteData(format: ui.ImageByteFormat.png);

  // 2. Semantics tree -> nodes with global logical-pixel rects.
  final nodes = <Map<String, Object?>>[];
  void walk(SemanticsNode node, Matrix4 parentTransform) {
    final transform = parentTransform * (node.transform ?? Matrix4.identity());
    final rect = MatrixUtils.transformRect(transform, node.rect);
    final data = node.getSemanticsData();
    final flags = <String>[
      if (data.hasFlag(SemanticsFlag.hasTapAction)) 'hasTapAction',
      if (data.hasFlag(SemanticsFlag.hasLongPressAction)) 'hasLongPressAction',
      if (data.hasFlag(SemanticsFlag.isButton)) 'isButton',
      if (data.hasFlag(SemanticsFlag.isLink)) 'isLink',
      if (data.hasFlag(SemanticsFlag.isTextField)) 'isTextField',
      if (data.hasFlag(SemanticsFlag.isImage)) 'isImage',
      if (data.hasFlag(SemanticsFlag.isHidden)) 'isHidden',
      if (data.hasFlag(SemanticsFlag.hasEnabledState)) 'hasEnabledState',
      if (data.hasFlag(SemanticsFlag.isEnabled)) 'isEnabled',
    ];
    if (!rect.isEmpty || data.label.isNotEmpty || flags.isNotEmpty) {
      nodes.add({
        'label': data.label,
        if (data.hint.isNotEmpty) 'hint': data.hint,
        if (data.tooltip.isNotEmpty) 'tooltip': data.tooltip,
        'rect': {
          'x': rect.left, 'y': rect.top,
          'width': rect.width, 'height': rect.height,
        },
        'flags': flags,
      });
    }
    node.visitChildren((child) {
      walk(child, transform);
      return true;
    });
  }

  final root = tester.binding.pipelineOwner.semanticsOwner?.rootSemanticsNode;
  if (root != null) walk(root, Matrix4.identity());

  final size = tester.view.physicalSize / tester.view.devicePixelRatio;
  final out = Directory(dir)..createSync(recursive: true);
  File('${out.path}/$name.png').writeAsBytesSync(png!.buffer.asUint8List());
  File('${out.path}/$name.semantics.json').writeAsStringSync(jsonEncode({
    'name': name,
    'theme': theme,
    'width': size.width,
    'height': size.height,
    'devicePixelRatio': tester.view.devicePixelRatio,
    'nodes': nodes,
  }));
  semantics.dispose();
}

void main() {
  testWidgets('export home for ShotVerdict', (tester) async {
    tester.view.physicalSize = const Size(1170, 2532); // 390x844 @3x
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      RepaintBoundary(key: _boundaryKey, child: const MyApp()),
    );
    await exportShotVerdict(tester, 'home');
    // Export dark too: pump with ThemeMode.dark, then
    // await exportShotVerdict(tester, 'home.dark', theme: 'dark');
  });
}
```

```bash
flutter test test/shotverdict_export_test.dart
npx shotverdict flutter ./shotverdict-goldens
```

## Proxy and the false-clean guard

Behind a corporate proxy, or checking a staging site that is only reachable
through one? Pass `--proxy`:

```bash
shotverdict check https://staging.example.com --proxy http://proxy:3128
shotverdict check https://staging.example.com --proxy socks5://127.0.0.1:1080
```

Precedence: **`--proxy` flag > `"proxy"` in config > `HTTPS_PROXY` >
`HTTP_PROXY`** (lowercase `https_proxy`/`http_proxy` are honoured too).
Credentials may be embedded in the URL (`http://user:pass@proxy:3128`); they
are handed to the browser and never printed or written to a report. In config,
an object form `{ "server": "http://proxy:3128", "username": "…",
"password": "…", "bypass": "…" }` also works. **`localhost`, `127.0.0.1` and
hosts in `NO_PROXY`/`no_proxy` always bypass the proxy**, so an ambient
CI/corporate proxy never intercepts checks against your local dev server.
An invalid proxy value is a usage error (exit 2) naming its source — never a
silent direct connection. The GitHub Action has a `proxy` input, the MCP
`shotverdict_check` tool a `proxy` argument, and `runChecks({ proxy })` works
programmatically.

**False-clean guard.** A page can load "successfully" yet not be your app: a
proxy block page, a captive-portal/intercept notice, a plain-text gateway
error. Its near-empty DOM would pass every layout check and report a false
"Clean". So when a loaded page has **all three** of: no `<title>`, very few
elements (≤6 in the whole document), and tiny visible text (≤60 characters),
the render is marked **INCOMPLETE**, the checks are skipped for it, and the
CLI exits **2** with a message naming the likely cause (URL, proxy, access
restriction). `evidence.json` carries `summary.incomplete` and a per-render
`incomplete` reason; the MCP verdict is `"incomplete"`; `--write-baseline`
refuses to record a baseline from such a run. The guard is deliberately
conservative — a normal small page (title, heading, a paragraph, a button)
fails at least one of the three conditions and is checked normally, which the
`fixtures/clean-small.html` / `fixtures/block-page.html` tests prove.

## MCP server (coding agents)

`shotverdict mcp` runs a Model Context Protocol server over stdio
(newline-delimited JSON-RPC, implemented directly — no extra dependency),
so an agent can call the checks as a tool instead of shelling out and
parsing terminal output:

- **`shotverdict_check`** — `{ url, routes?, viewports?, themes?, expand?,
  fontScale?, scenarios?, stressScripts?, reducedMotion?, ignoreSelectors?, configPath?,
  baseline?, sarif?, proxy?, browser?, storybook?, maxStories?,
  securityProfile?, securityOnly?, networkPolicy?, outDir?, screenshots? }`.
  Returns a verdict (`pass` / `fail` / `incomplete` / `error` — `incomplete`
  includes a render that loaded a block/error page instead of the app, or a
  scenario action that could not be applied), the summary counts, a
  `securitySummary` (with third-party risk score), `networkInventory` +
  `network` summary, findings with
  selector/measured values/fix hint/`suggestedFix`, and evidence
  paths (`report.html`, `evidence.json`, annotated crops). `routes` are
  paths resolved against `url`; `viewports` items are `"phone:390x844"`
  strings or `{name,width,height}` objects.
- **`shotverdict_doctor`** — Node and Playwright versions, every browser
  engine (chromium/firefox/webkit: installed, actually launched to prove
  it runs, version, and the exact install command when it cannot), and
  whether a `shotverdict.config.json` was found. Call it first if checks
  cannot run. The same report is available as `shotverdict doctor`.
- **`shotverdict_suggest_fix`** — `{ finding }` or
  `{ check, selector, measured }` → the `suggestedFix {css?, diff?,
  note?}` for that one finding, without loading a page.
- **`shotverdict_security_summary`** — `{ evidencePath }` or
  `{ findings, externalResources }` → passive-security counts by
  severity/check, external inventory, and the third-party risk score
  with its factors/formula (plus the network inventory when the
  evidence carries one). No page is loaded.
- **`shotverdict_diff_baseline`** — `{ baselinePath, evidencePath }`
  (or `findings`) → new / baselined / stale counts and lists against a
  baseline file, plus a pass/fail verdict on new errors. No page is
  loaded; findings must carry route/viewport/theme/selector
  (evidence.json findings do).

Claude Code (`.mcp.json` in your project, or `claude mcp add shotverdict -- npx shotverdict mcp`):

```json
{
  "mcpServers": {
    "shotverdict": {
      "command": "npx",
      "args": ["shotverdict", "mcp"]
    }
  }
}
```

Cursor (`.cursor/mcp.json`) uses the same shape. The server reads
`./shotverdict.config.json` from its working directory when present
(routes, ignore selectors, baseline, …); pass `--config <path>` to
`shotverdict mcp` to point it elsewhere. Requests are handled one at a
time in arrival order, so a long check delays later requests until it
finishes. The app under test must already be running — the MCP server
checks URLs, it does not start your dev server.

## Baseline mode (adopt on an existing app)

A mature app may already have findings you cannot fix today. Record them
once, then gate on *new* findings only:

```bash
# 1. Record today's findings as the baseline (exits 0). Commit this file.
shotverdict check http://localhost:3000 --write-baseline shotverdict-baseline.json

# 2. From now on, only findings NOT in the baseline fail the run.
shotverdict check http://localhost:3000 --baseline shotverdict-baseline.json
```

A finding's fingerprint is check + route path + viewport + theme +
expansion percent + font scale + scenario + script-stress kind +
reduced-motion flag + selector — deliberately **not** the measured
values (baselines written before v1.4.0 have no scenario/stress
fields, and pre-1.5 baselines no reduced-motion field; both still
match base renders),
so a known overflow growing from 172px to 201px stays baselined, while a
new element breaking (or the same check on a new route/viewport/theme)
is new and fails. The route origin is ignored, so a baseline written
against `localhost:3000` matches CI serving on another port. Matching is
count-aware: if the baseline holds 2 occurrences of a fingerprint and a
run produces 3, the third is new. Baselined findings are still reported
(tagged `(baselined)` in the terminal, `"baselined": true` in
`evidence.json`), and baseline entries that no longer occur are reported
as stale so you can refresh the file after fixing things. `--baseline`,
`--write-baseline` and `--sarif` also work from config (`"baseline"`,
`"writeBaseline"`, `"sarif"`).

Baseline mode is an adoption ramp, not a hiding place: a finding in the
baseline is still a real defect on a real phone. Shrink the file over time.

### Baseline in CI (example)

The full loop, end to end — record the baseline once on your machine,
commit it, then let CI fail only on new findings:

```bash
# 1. Locally, against your running app: record today's findings.
#    Review the file before committing it — it is a list of known
#    defects you are accepting for now, not a rubber stamp.
shotverdict check http://localhost:3000 --write-baseline shotverdict-baseline.json
git add shotverdict-baseline.json
git commit -m "chore: record ShotVerdict baseline"
```

```yaml
# 2. In CI (.github/workflows/visual-qa.yml): the committed baseline
#    is checked out with the repo, and only NEW findings fail the job.
name: Visual QA
on: [pull_request]

jobs:
  shotverdict:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      # Start your app however you normally do, e.g.:
      - run: npm ci && npm run build && (npm start &)
      - uses: hidecard/shotverdict@v3.8.0
        with:
          url: http://localhost:3000
          baseline: shotverdict-baseline.json  # only new findings fail
          expand: '40'        # optional: also check +40% text length
          font-scale: '130'   # optional: also check 130% root font size
          fail-on: error      # error (default) | warn | never
```

What happens then:

- A pull request that introduces a **new** finding (a new element
  breaking, or a known check on a new route/viewport/theme/font scale)
  fails the job; the job summary and the `shotverdict-report` artifact
  name it, tagged as new. Baselined findings are still listed, tagged
  `(baselined)`, and do not fail the job.
- A pull request that **fixes** a baselined finding passes, and the run
  reports the baseline entry as stale. Refresh the file so it keeps
  shrinking: re-run `--write-baseline` locally (or in a manually
  triggered workflow) and commit the smaller file.
- The baseline is matched by route **path**, not origin, so a baseline
  recorded against `localhost:3000` still matches CI serving the app on
  another port. Keep the same `--expand` / `--font-scale` / viewport /
  theme settings in CI as when you recorded it, or those renders'
  findings will (correctly) look new.
- Never record a baseline from a run you did not read, and never add
  your own new breakage to it to make a job pass — that is the one way
  baseline mode can hide a real regression. Review baseline diffs in
  pull requests like code.

## SARIF output (GitHub code scanning)

`--sarif shotverdict.sarif` (or `"sarif"` in config, or the action's
`sarif` input) writes SARIF 2.1.0: one rule per check type, one result
per finding with level (`error`/`warning`/`note`), the route as the
location, viewport/theme/selector/measured values in `properties`, and a
stable `partialFingerprints` hash for deduplication across runs.
Baselined findings are included with an external suppression rather than
dropped. Upload it with GitHub's SARIF action:

```yaml
      - uses: hidecard/shotverdict@v3.8.0
        with:
          url: http://localhost:3000
          sarif: shotverdict.sarif
      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: shotverdict.sarif
          category: shotverdict
```

Honest limit: locations identify the checked **route** (e.g. `pricing`),
not a source file — ShotVerdict measures a rendered page and does not
know which source line produced an element. Alerts appear in the
Security tab, but PR diff annotations may not attach to a file.

## GitHub Action

```yaml
name: Visual QA
on: [pull_request]

jobs:
  shotverdict:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      # Start your app however you normally do, e.g.:
      - run: npm ci && npm run build && (npm start &)
      - uses: hidecard/shotverdict@v3.8.0
        with:
          url: http://localhost:3000
          expand: '40'        # optional: also check +40% text length
          # font-scale: '130' # optional: also check 130% root font size
          fail-on: error      # error (default) | warn | never
          # baseline: shotverdict-baseline.json   # optional: only new findings fail
          # sarif: shotverdict.sarif              # optional: SARIF for code scanning
          # proxy: http://proxy:3128              # optional: browser proxy (use a secret if it has credentials)
          # browser: firefox                      # optional: chromium (default) | firefox | webkit
          # storybook: http://localhost:6006      # optional: check stories instead of url
          # max-stories: '20'                     # optional: Storybook story cap (default 50)
          # flutter-dir: shotverdict-goldens      # optional: check Flutter goldens instead of url (no browser installed)
          # security-profile: strict              # optional: relaxed|balanced|strict|owasp-baseline
          # security-only: 'true'                 # optional: passive security checks only
          # network-policy: public-only           # optional: SSRF guard for public URLs
          # stress-scripts: 'true'                # optional: Arabic-RTL + Devanagari renders (scenarios come from config)
          # reduced-motion: 'true'                # optional: flag motion still running under prefers-reduced-motion: reduce
```

Inputs: `url`, `config` (path to `shotverdict.config.json` with routes),
`expand`, `font-scale`, `fail-on`, `baseline`, `sarif`, `proxy`, `browser` (default
`chromium`), `storybook`, `max-stories`, `security-profile`,
`security-only`, `network-policy`, `stress-scripts`, `reduced-motion`, `flutter-dir` (Flutter goldens
directory; skips the browser install and the web-only inputs),
`workers`, `render-workers`, `reuse-contexts`, `cache`,
`timing-budget` (whole-run budget ms; exceeding it fails the job),
`report-dir` (default
`shotverdict-report`), `node-version` (default 22). Interactive
scenarios come from the config file (`scenarios`). The action installs
the Playwright engine named by `browser`. With `baseline` set,
the `errors`/`warnings` outputs and the job summary count only new
findings. The action installs ShotVerdict from its own
checkout, installs the chosen Playwright engine, runs the check, writes
job-summary tables (result counts, findings by check, top findings,
a **security summary**: profile, security counts, external
inventory, third-party risk score with factors, and a **network
inventory** table: requests by type, first- vs third-party, top
domains, failed), and uploads
`report.html` + `evidence.json` + annotated crops as the
`shotverdict-report` artifact — even when the check fails. Outputs:
`report-dir`, `errors`, `warnings`, `third-party-risk`,
`network-requests`, `third-party-requests`.

## Configuration

Optional `shotverdict.config.json` in the working directory
(or `shotverdict.config.cjs` / `.js` exporting the same object —
required for custom-check `plugins`, which are functions; the JSON
config wins when both exist):

```json
{
  "baseUrl": "http://localhost:3000",
  "routes": ["/", "/pricing", "/docs"],
  "viewports": [
    { "name": "phone", "width": 390, "height": 844 },
    { "name": "desktop", "width": 1280, "height": 800 }
  ],
  "themes": ["light", "dark"],
  "ignoreSelectors": [".marquee", "#cookie-banner"],
  "severityOverrides": { "tap-target": "error", "security-header": "error" },
  "expandPercent": 40,
  "fontScale": 130,
  "failOn": "error",
  "baseline": "shotverdict-baseline.json",
  "sarif": "shotverdict.sarif",
  "proxy": "http://proxy:3128",
  "browser": "chromium",
  "storybook": "http://localhost:6006",
  "maxStories": 50,
  "security": { "profile": "balanced", "sensitiveRoutes": ["/account", "/admin/*", "*checkout*"] },
  "securityOnly": false,
  "network": { "allowPrivateAddresses": true, "allowedHosts": [], "blockedHosts": [] },
  "ignore": [{ "check": "sri", "selector": "#cdn-script", "reason": "Vendor rotates the hash weekly (ticket 123)" }],
  "scenarios": [{ "name": "menu open", "routes": ["/"], "actions": [{ "type": "click", "selector": "#menu-button" }] }],
  "stressScripts": false,
  "reducedMotion": false,
  "framework": "laravel",
  "start": { "command": "php artisan serve --host=127.0.0.1 --port=8000", "waitUrl": "http://127.0.0.1:8000", "timeoutMs": 60000 },
  "wait": { "url": "http://127.0.0.1:8000", "timeoutMs": 60000 },
  "auth": { "storageState": "shotverdict-auth.json" },
  "workers": 2,
  "renderWorkers": 2,
  "reuseContexts": false,
  "cache": false,
  "timingBudgetMs": 60000,
  "screenshots": true,
  "outputDir": "shotverdict-report"
}
```

- `routes` may be paths (resolved against the CLI URL or `baseUrl`) or absolute URLs.
- `ignoreSelectors` excludes whole subtrees — use it for intentional design
  (marquees, clipped hero art, floating action buttons).
- `severityOverrides` promotes/demotes a check, or turns it `"off"` — for
  example `"security-header": "error"` gates CI on response headers, and
  `"security-header": "off"` silences them on a header-less dev server.
- `expandPercent` adds text-expansion renders and `fontScale` (100–300)
  adds font-scale renders (see above); `failOn` is
  `"error"` (default), `"warn"` or `"never"`. CLI flags win over config.
- `baseline` / `writeBaseline` / `sarif` are the config equivalents of
  `--baseline` / `--write-baseline` / `--sarif`.
- `proxy` is the config equivalent of `--proxy` (see Proxy above for
  precedence, bypass hosts, and the object form).
- `browser` is `"chromium"` (default), `"firefox"` or `"webkit"`.
- `storybook` + `maxStories` are the config equivalents of `--storybook`
  and `--max-stories`; with `storybook` set, stories are checked instead
  of `baseUrl`/`routes`.
- `security.profile` / `security.sensitiveRoutes`, `securityOnly`,
  `network` (SSRF guard) and `ignore` (per-finding, reason required)
  are documented under Security checks.
- `framework` / `start` / `wait` / `auth` / `workers` /
  `renderWorkers` / `reuseContexts` / `cache` / `timingBudgetMs` /
  `screenshots` are documented under Framework adapters above
  (`start` runs only with the explicit `--start` confirm flag).
- `scenarios` adds interactive click/hover/fill/wait/assert renders,
  `stressScripts` adds Arabic-RTL/Devanagari renders and
  `reducedMotion` adds prefers-reduced-motion renders (see above).
  `shotverdict init` scaffolds
  this file with a `$schema` pointing at
  `shotverdict.config.schema.json` for editor validation.
- `shotverdict flutter` reads the mode-neutral keys from the same config
  (`severityOverrides`, `failOn`, `outputDir`, `baseline`, `sarif`) and
  ignores the web keys.

## Agent workflow

The rule for coding agents (and humans) shipping UI:

1. **Run ShotVerdict before claiming UI work is done** — every page,
   component, layout, theme or responsive change, Storybook story, or
   Flutter screen. A screenshot at one size in one theme is not proof.
2. **Error count must be 0** (CLI exit 0, MCP verdict `pass`). Fix
   every error — each finding's `suggestedFix` is the starting point,
   reviewed and adapted to the source — and re-run until clean. Never
   edit the report/evidence, loosen a threshold, or blanket-ignore to
   pass the gate.
3. **Report the counts** when you report completion: routes/stories/
   goldens checked, renders, error/warning counts before → after.
   Name any remaining warnings. INCOMPLETE or could-not-run means
   **not verified**, not done — say so plainly.
4. Cover interaction states with config `scenarios`, complex
   scripts with `--stress-scripts` / `--expand` when the UI will be
   translated or contains Myanmar/Thai/Arabic/Devanagari text, and
   motion with `--reduced-motion` when the UI animates.

`skills/shotverdict/SKILL.md` ships in this repo: an agent skill that
encodes exactly this hard gate for Claude Code / Codex / Cursor-style
agents — reading `evidence.json` (incl. `suggestedFix`) instead of
guessing from a screenshot. Agents with MCP support call
`shotverdict_check` (plus `shotverdict_suggest_fix` /
`shotverdict_security_summary` / `shotverdict_diff_baseline`) instead
of shelling out (see MCP server above).

## Programmatic use

```js
const { runChecks } = require('shotverdict');

const result = await runChecks({
  targets: ['http://localhost:3000'],
  viewports: [{ name: 'phone', width: 390, height: 844 }],
  themes: ['light', 'dark'],
  expandPercent: 40, // optional text-expansion renders
  fontScale: 130, // optional font-scale renders (100-300)
  browser: 'firefox', // optional engine: 'chromium' (default) | 'firefox' | 'webkit'
  scenarios: [{ name: 'menu open', actions: [{ type: 'click', selector: '#menu-button' }] }], // optional
  stressScripts: true, // optional: Arabic-RTL + Devanagari renders
  reducedMotion: true, // optional: prefers-reduced-motion: reduce renders
  securityProfile: 'strict', // optional: relaxed|balanced|strict|owasp-baseline
  // securityOnly: true, // optional: passive security checks only
  // sensitiveRoutes: ['/account'], // optional: must send Cache-Control: no-store
  // ignoreRules: [{ check: 'sri', selector: '#cdn', reason: 'vendor-pinned' }],
  // networkPolicy: 'public-only', // optional SSRF guard (default allow-private)
  // proxy: 'http://proxy:3128', // optional; else HTTPS_PROXY/HTTP_PROXY
  // workers: 2, renderWorkers: 2, // optional parallelism (v2.0.0)
  // reuseContexts: true, cache: true, // optional; see Performance above
  // timingBudgetMs: 60000, // optional whole-run budget (timing.budget)
});

// Storybook: discover stories, then check their iframe targets.
const { discoverStories } = require('shotverdict');
const { targets, info } = await discoverStories('http://localhost:6006', { maxStories: 50 });
const storyResult = await runChecks({ targets, storybook: info, viewports: [...], themes: ['light', 'dark'] });
console.log(result.summary, result.findings);
console.log(result.summary.network, result.networkInventory); // requests by type/domain/third-party

// Flutter: goldens + semantics from a directory, same RunResult shape.
const { runFlutterChecks } = require('shotverdict');
const flutterResult = await runFlutterChecks('./shotverdict-goldens', {
  screenshotDir: 'shotverdict-report/screenshots', // annotated golden copies
});
console.log(flutterResult.flutter, flutterResult.findings);
```

## Custom checks (plugins)

Your own checks, next to the built-ins. A plugin is
`{ name, check }`: `name` becomes the check id everywhere (findings,
`severityOverrides`, `ignore` rules, baseline, SARIF, report), and
`check(ctx)` runs once per render with the loaded Playwright page.
Plugins are functions, so they live in a **JavaScript config**
(`shotverdict.config.cjs` — picked up by the CLI and MCP server when
no `shotverdict.config.json` exists; the JSON config wins when both
are present), in the JS API (`runChecks({ plugins })`), or in the
Vite plugin options. Putting `plugins` in the JSON config is a
config error that says exactly that.

```js
// shotverdict.config.cjs
module.exports = {
  baseUrl: 'http://localhost:3000',
  routes: ['/', '/pricing'],
  plugins: [
    {
      name: 'no-lorem-ipsum',        // check id; must not collide with a built-in
      label: 'Placeholder copy',     // optional, shown in report/SARIF
      description: 'Placeholder lorem ipsum copy must not ship.',
      severity: 'error',             // optional default severity (else "warn")
      async check(ctx) {
        // ctx: { page (Playwright), route, url, routeName?, viewport,
        //        theme, expansionPercent?, fontScale?, scenario?,
        //        stressScript?, ignoreSelectors }
        const hits = await ctx.page.evaluate(() =>
          [...document.querySelectorAll('p, h1, h2')]
            .filter((el) => /lorem ipsum/i.test(el.textContent || ''))
            .map((el) => el.tagName.toLowerCase())
        );
        return hits.map((selector) => ({
          selector,
          message: 'Placeholder lorem ipsum copy is still on the page.',
          measured: { viewport: ctx.viewport.name },
          fixHint: 'Replace it with real copy before shipping.',
          // severity?, confidence?, suggestedFix?, bbox? also accepted
        }));
      },
    },
  ],
};
```

Rules of the road:

- Return nothing, one finding, or an array. `message` is required;
  `selector` defaults to `document`, severity to the plugin default.
  At most 100 findings per plugin per render (the excess is reported
  as one truncation finding, never silently dropped).
- Plugins run on every render (route × viewport × theme, plus
  scenario / expansion / font-scale / script-stress renders;
  reduced-motion renders are the exception). Gate on `ctx.viewport`,
  `ctx.theme`, `ctx.scenario`… when a check should run less often.
- Plugin findings are first-class: `severityOverrides:
  { "no-lorem-ipsum": "off" }`, per-finding `ignore` rules with a
  reason, baseline fingerprints, SARIF rules (tagged `custom-check`),
  annotated screenshot crops when the selector matches, and
  `plugin: "no-lorem-ipsum"` + `source: "plugin:no-lorem-ipsum"` in
  evidence.json (the run's `plugins` list carries name/label too).
- A plugin that throws, or returns a malformed finding, marks that
  render **INCOMPLETE** (exit 2): the check did not run, so the page
  is not reported clean. Built-in findings from that render are
  still reported.
- A JavaScript config is executed, like `vite.config.js` — only load
  configs you trust. `shotverdict flutter` ignores `plugins` (web
  checks only).

## Vite plugin

Run ShotVerdict after every production build:

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import shotverdict from 'shotverdict/vite';

export default defineConfig({
  plugins: [
    shotverdict({
      routes: ['/', '/pricing'],
      failOn: 'error', // default; 'warn', or 'never' = report only
    }),
  ],
});
```

After the bundle is written (`closeBundle`, build only — never in
`vite dev`), the plugin serves the build output with Vite's own
preview server, checks it (phone + desktop, light + dark by
default), writes `shotverdict-report/` (report.html, evidence.json,
screenshots), prints the summary, and **fails the build** on
findings at/above `failOn` — or on any INCOMPLETE / failed-to-load
render, even with `failOn: 'never'`, because a check that did not
run must not pass. Options mirror `runChecks`: `viewports`,
`themes`, `expandPercent`, `fontScale`, `scenarios`,
`stressScripts`, `reducedMotion`, `securityProfile`, `plugins`
(custom checks), `outputDir`, `screenshots`, `enabled` (e.g. gate
by env), `onResult`. Pass `url` to check an already-running server
instead of starting preview; `port`/`host` override the preview
server (defaults from your Vite `preview` config). Vite is an
optional peer dependency — the main entry point never loads it.

## VS Code extension

Install it from the VS Code Marketplace:
[https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict](https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict)
(publisher `ArkarYan`, extension `ArkarYan.shotverdict`). It adds
**ShotVerdict: Run
on URL**, a Findings tree grouped by route from `evidence.json`
(auto-refreshing when the file changes, INCOMPLETE renders first),
finding details with measured values and suggested fixes, and
**Open Report** for the annotated `report.html`. It shells out to
the CLI — preferring the workspace-local
`node_modules/.bin/shotverdict`, else **pinned** `npx
shotverdict@2.7.0` (extension 0.3.0's pin; never `@latest`; `shotverdict.command` /
`cliVersion` / `preferLocalBinary` settings) — so config files,
scenarios and custom-check plugins in your workspace apply exactly
as on the command line. A **status bar** item shows PASS / error
count / INCOMPLETE (click opens Findings), secret URL parameters
are redacted in every surface and stored state, and in
**Restricted Mode** (untrusted workspace) Run on URL asks for
explicit confirmation before executing workspace code (as does
`--start` in `extraArgs`).

## Honest limits

- **Web mode needs a live page.** Screenshot-only input has no DOM to measure;
  web checks run against URLs (localhost or live). Flutter mode is the
  exception: it measures golden PNGs + semantics exports, not a running app.
- **Canvas/WebGL apps** have no DOM geometry to check. Elements drawn on canvas
  are invisible to these checks — a clean report there means "nothing checkable
  was wrong", not "the UI is correct".
- **Contrast over images/gradients is skipped**, not guessed: when the effective
  background cannot be determined from solid colors, the element is not flagged.
  Text shadows and blend modes are not modelled.
- **Intentional design can look like a bug**: off-canvas drawers, floating action
  buttons over content, badges on avatars, open dropdowns. That is what
  `ignoreSelectors` and severity overrides are for.
- **A 404 asset is reported twice by design**: once as `broken-image` (if it is an
  image) and once as `console-error`, because the browser logs it. Turn
  `console-error` off in config if that is noise for you.
- **Security checks are passive, not a pentest.** They read the main
  document's response headers, cookie flags and the rendered DOM (see
  Security checks): no probing other endpoints, no
  authentication/authorization testing, no SQL-injection/XSS execution
  testing, no subresource headers; CSP strictness is judged only under
  `owasp-baseline`. Some hosts cannot set headers at all (GitHub Pages
  is the common one) — expect header warnings there; baseline them, use
  the `relaxed` profile, or turn the check off for that target, knowingly.
- **Network policy host checks are lexical (DNS rebinding).**
  `--network-policy public-only` refuses localhost/private/link-local
  URLs and always blocks cloud metadata hosts, but a public hostname
  resolving/rebinding to a private IP is not detected (the browser
  resolves DNS; addresses are not pinned). Scan untrusted targets in a
  network sandbox.
- **State is load-time plus configured scenarios.** Menus, modals, hover
  and filled states are exercised only when a config `scenarios` entry
  drives them (click/hover/fill/waitForSelector/waitForText/pressKey/
  assertVisible/upload, first selector match, 5s per action by default);
  drag and multi-step auth flows are not covered (use
  `auth.storageState` for a logged-in session). Otherwise
  the page is auto-scrolled once to trigger lazy loading, then checked
  at the top.
- **Auto-fix suggestions are starting points.** The selector is the
  rendered element's, which may not be the source rule; declarations
  are deterministic from measured values, not a design review. Apply,
  adapt, re-run.
- **Script stress is pseudo-localization with real scripts**, not
  translation: sample words at near-original length prove font
  coverage, line-height and bidi layout headroom, not that real
  Arabic/Hindi copy fits.
- **Tofu detection measures this machine's font fallback.** If the check
  runs somewhere with full system fonts, a missing webfont is silently
  covered by fallback and passes — but a user device without those fonts
  still sees □. Ship a real complex-script webfont; don't rely on fallback.
  Combining marks are tested via their base character, and at most 300
  distinct glyphs are tested per render.
- **Line-clipping is a measurement, not a screenshot diff**: ink height vs
  line box, flagged only when the excess is ≥3px and >8% of the line
  height, and only for stacked-mark complex-script text. `line-height:
  normal` is trusted (the browser derived it from the font).
- **Font-scale scales the root font-size only.** `rem`/`em` layout
  grows; `px`-sized text does not (true for a real browser font-size
  setting too). It is not browser zoom — zoom shrinks the effective
  viewport, which a narrower `--viewport` simulates.
- **Focus-visible judges outline/box-shadow only**, on the first 50
  focusable elements of each normal render, reached by real Tab
  presses. A background-only focus change is flagged; elements inside
  iframes or shadow DOM, and focus styles that only appear after
  interaction (menus opening on focus), are not judged.
- **Reduced-motion judges CSS/WAAPI motion only.** Animations and
  transitions via `getAnimations()`/computed style and smooth
  scrolling are flagged under emulated `prefers-reduced-motion:
  reduce`; `requestAnimationFrame`/canvas motion, SMIL, animated
  images and video autoplay are not judged.
- **Network inventory is one page load per route** (first normal
  render: navigation, load, auto-scroll, checks). Later interaction
  traffic, scenario/stress renders and service-worker cache hits are
  not separately counted, and response bytes are only summed where
  the browser reported a size. Counts, not a budget.
- **Expansion is pseudo-localization**, not translation: text is padded
  with its own words to the target length. It proves layout headroom, not
  that real translated strings fit.
- **One engine per run.** `--browser` picks Chromium (default), Firefox
  or WebKit for the whole run; comparing engines means running once per
  engine. WebKit via Playwright is not Safari itself — it catches most
  WebKit rendering differences, not iOS Safari's exact behaviour, fonts
  or device quirks.
- **Storybook mode checks story iframes as they load** (plus any
  config `scenarios` you point at stories). Story args and play
  functions are not exercised, docs pages are skipped, and stories
  beyond `--max-stories` are not checked (the run says how many).
- **Baseline fingerprints are identity, not severity.** A baselined finding
  that gets worse (bigger overflow, lower contrast) still passes, and a
  selector change (renamed id/class) makes a known finding look new.
  Review baseline diffs like code.
- **SARIF locations are routes, not source files** (see SARIF section):
  code-scanning alerts list in the Security tab but may not annotate PR
  diffs.
- **The false-clean guard is conservative on purpose.** It only catches the
  near-empty, untitled, tiny-text shape of block/intercept pages. A styled
  block page with a title and real markup (some WAF/challenge pages) still
  gets checked as if it were the app — read the report's route/title evidence
  when a "clean" result on a staging URL looks too good.
- **Flutter text-overflow is a length heuristic**, not text layout (see
  Flutter mode for the exact formula): proportional fonts, weight, letter
  spacing and shaping move the true width. It warns at >1.15x the
  available width and only errors at >=2x; export `fontSize`/`maxLines`
  (or the true visible `text`) to sharpen it. Semantics quality bounds
  every Flutter check — merged/container nodes, a label that is not the
  visible text, or a stale export all limit what can be seen. Contrast,
  tofu-glyph and line-clipping do not run in Flutter mode (no colours or
  fonts in the semantics export). Fully-contained tappables (parent/child,
  badge-in-button) are not flagged as overlap. Interlaced PNGs are
  INCOMPLETE, not decoded. The Dart exporter snippet has not been run
  against a real Flutter SDK by this project; the PNG/JSON format it
  writes is what the test suite covers, with generated fixtures.
- **The MCP server handles one request at a time** and checks an already
  running app; it does not start your dev server, and a long check delays
  later requests (including ping) until it finishes.

## Showcase

Real screenshots from a real v2.1.0 run on the intentionally broken
[`examples/showcase/demo.html`](examples/showcase/README.md) (12 errors,
17 warnings, 4 renders) — not a user project, no fake metrics. Full
set with captions in the
[docs showcase](https://hidecard.github.io/shotverdict/community.html#showcase).

**1 · Tool report — desktop (1280px):** 12 errors, 17 warnings, 4 renders.

![ShotVerdict tool report on desktop: 12 errors, 17 warnings, 4 renders](docs/showcase/report-desktop.png)

**2 · Tool report — phone (390px):** the same run on a phone screen.

![ShotVerdict tool report on phone](docs/showcase/report-phone.png)

**3 · Annotated evidence — horizontal overflow (phone, light):** the boxed
element is the exact bug the tool measured.

![Annotated evidence crop highlighting the horizontal-overflow element](docs/showcase/annotated-overflow-phone.png)

## Community & examples

Copy-paste starting points live in [`examples/`](examples/README.md)
(Next.js, Laravel, Django, Rails, SvelteKit, Nuxt, Astro, Remix,
SolidStart, Qwik, Angular, Ember, Phoenix, GitHub Action recipes
incl. baseline, MCP, plugin,
Storybook, Flutter). Ways to help, share templates and the showcase
live in [`community/`](community/README.md) — real projects and real
evidence only.

## Roadmap

- **V3.8** ✅ — Thaana/Syriac tofu/line-clipping
  coverage and clean fixtures + Laravel Livewire
  interaction recipe.
- **V3.7** ✅ — Mongolian/Tibetan tofu/line-clipping
  coverage and clean fixtures + Laravel Livewire
  file-upload recipe.
- **V3.6** ✅ — Cyrillic/Cherokee tofu/line-clipping
  coverage and clean fixtures + scenario `upload` action +
  Phoenix LiveView file-upload recipe.
- **V3.5** ✅ — Georgian/Greek tofu/line-clipping
  coverage and clean fixtures + Phoenix LiveView
  interaction-state recipe.
- **V3.4** ✅ — Hebrew/Armenian tofu/line-clipping
  coverage and clean fixtures + Storybook interaction-state
  and Flutter semantics recipes.
- **V3.3** ✅ — Punjabi (Gurmukhi)/Odia tofu/line-clipping
  coverage and clean fixtures + Angular/Ember form-state recipes.
- **V3.2** ✅ — Kannada/Gujarati tofu/line-clipping coverage
  and clean fixtures + SolidStart/Qwik form-state recipes.
- **V3.1** ✅ — Malayalam/Telugu tofu/line-clipping coverage
  and clean fixtures + Astro/Remix form-state recipes.
- **V3.0** ✅ — Multi-page docs (EN pages + MM under `mm/`, own
  navigation per language; legacy `?lang=mm`/`#section` redirects)
  + Tamil/Sinhala tofu/line-clipping coverage and clean fixtures
  + SvelteKit/Nuxt form-state recipes.
- **V2.9** ✅ — Ethiopic/Bengali clean fixtures (embedded Noto
  subsets; Bengali tofu/line-clipping coverage added) + Laravel
  and Next.js server-action form-state recipes + monorepo
  changed-only prefix stripping.
- **V2.8** ✅ — Arabic/Devanagari clean fixtures (embedded Noto
  subsets) + Django form-state and Rails Turbo form-state recipes.
- **V2.7** ✅ — Community fixtures (Vue/Svelte/Khmer/Lao clean
  pages) + LiveView form-state and baseline-in-CI recipes,
  VS Code 0.3.0 (CLI pin 2.7.0).
- **V2.6** ✅ — Angular + Ember + Phoenix adapters (source-only
  route discovery, confirm-before-start), examples.
- **V2.5** ✅ — Font-scale sweep + 100%-vs-200% compare +
  long-unbroken-string check (community feedback).
- **V2.4** ✅ — Remix + SolidStart + Qwik City adapters (file-system
  route discovery, confirm-before-start), examples, changed-only
  page-file mapping.
- **V2.3** ✅ — SvelteKit + Nuxt + Astro adapters (file-system
  route discovery, confirm-before-start), examples, changed-only
  page-file mapping.
- **V2.1** ✅ — Community + examples: examples index, Laravel/Action/
  MCP/plugin/Storybook/Flutter examples, community showcase +
  good-first-issue seeds, docs EN/MM community section.
- **V2.0** ✅ — Performance: parallel renders, context reuse, asset
  cache, timing budget (all opt-in).
- **V1.9** ✅ — Django + Rails adapters (source-only route
  discovery, confirm-before-start), examples, VS Code 0.1.2
  Problems diagnostics.
- **V1.8** ✅ — Changed-only mode, Next.js adapter, SARIF polish.
- **V1.7** ✅ — Framework adapters (generic + Laravel: artisan/composer
  detection, safe GET route discovery from `routes/web.php`,
  confirm-before-start plans, `routes`/`init`/`doctor --framework`),
  evidence `schemaVersion: "1.0"` contract + schema file, secret URL
  redaction in every output, timing summary, `--workers` /
  `--route` / `--no-screenshots`, generic start/wait config,
  `auth.storageState`, scenario wait/assert actions, VS Code 0.1.1
  (local-binary preference, pinned npx, status bar, workspace-trust
  confirm).
- **V1.6** ✅ —
  custom-check plugin API (`plugins: [{ name, check }]` in a
  JavaScript config / JS API / Vite options; findings flow through
  severity overrides, ignore rules, baseline, SARIF and report;
  a throwing plugin marks the render INCOMPLETE), Vite plugin
  (`shotverdict/vite`: checks the production build via Vite
  preview after `vite build`, fails the build on findings),
  VS Code extension (Run on URL, findings tree from
  evidence.json, open report — on the Marketplace:
  https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict).
- **V1.5** ✅ — Reduced-motion check (`--reduced-motion`
  prefers-reduced-motion renders, animations/transitions/smooth
  scrolling still running), network inventory summary (requests by
  type/domain, first- vs third-party, status classes, failed — in
  terminal/report/evidence/Action summary), Next.js example
  (`examples/nextjs/` config + workflow + README). 27 checks in total.
- **V1.4** ✅ — Auto-fix suggestions (`suggestedFix` css/diff on every
  finding), interactive scenarios (config click/hover/fill, labelled
  renders per route/story), script-stress renders (`--stress-scripts`
  Arabic-RTL + Devanagari) + `bidi-overflow` check, MCP
  `shotverdict_suggest_fix` / `shotverdict_security_summary` /
  `shotverdict_diff_baseline`, third-party risk score, Action
  job-summary result + security tables. 26 checks in total.
- **V1.3** ✅ — Passive security QA: profiles
  (relaxed/balanced/strict/owasp-baseline), `permissions-policy`,
  `coop`, `corp`, `sri`, sensitive-route `cache-control`,
  `--security-only` + security summary + external resource inventory,
  per-finding `ignore` with required reason, confidence/source on
  findings, SSRF network policy (`--network-policy public-only`, cloud
  metadata always blocked), `shotverdict init`, config JSON schema.
  25 checks in total.
- **V0.2** ✅ — Complex-script checks: tofu/missing-glyph detection,
  line-height clipping of stacked marks (Myanmar, Thai, Khmer, Lao, Arabic,
  Devanagari, Ethiopic), text-expansion mode, GitHub Action with step
  summary + report artifact.
- **V0.3** ✅ — MCP server (`shotverdict mcp`: `shotverdict_check` +
  `shotverdict_doctor` for agents), baseline mode (only new findings fail),
  SARIF 2.1.0 output for GitHub code scanning.
- **V0.3.1** ✅ — Proxy support (`--proxy` / config `proxy` /
  `HTTPS_PROXY`/`HTTP_PROXY`, localhost + `NO_PROXY` bypass) and the
  false-clean guard: block/error/intercept pages are INCOMPLETE (exit 2),
  never clean.
- **V0.4** ✅ — Firefox/WebKit renders (`--browser`, doctor reports every
  engine) and Storybook mode (`--storybook`, index.json/stories.json
  discovery, `--max-stories` cap).
- **V1.2** ✅ — `focus-visible` check (real Tab presses, first 50
  focusable elements), `--font-scale` renders (100–300% root font
  size, combined with `--expand`), baseline-in-CI example, and a clean
  Thai/Khmer fixture contributed by @itshussainsprojects (PR #5).
- **V1.1** ✅ — Web security checks: response headers, mixed content,
  insecure forms, `target="_blank"` without noopener, inline handlers /
  `javascript:` URLs, cookie flags — once per route, same report,
  baseline and SARIF.
- **V1.0** ✅ — Flutter support via golden-test screenshots + semantics tree
  (`shotverdict flutter <dir>`: tap targets, tappable overlap, missing
  labels, estimated text overflow, blank/near-blank goldens; same report,
  evidence, baseline, SARIF and exit codes; GitHub Action `flutter-dir`).

## Development

```bash
npm install
npx playwright install chromium   # add firefox webkit to run those engine tests for real
npm run build
npm test        # builds, serves fixtures locally, runs the full suite
```

Fixtures live in `fixtures/` (`broken-*.html`, `clean*.html`,
`thai-khmer-clean.html`, `clean-arabic-hindi.html`, `broken-bidi.html`,
`interactive-scenario.html`, `broken-reduced-motion.html`,
`clean-reduced-motion.html`, plus fake
Storybooks in `fixtures/storybook/` and `fixtures/storybook-v6/`; Flutter
goldens/semantics are generated in `test/flutter.test.mjs`, clean and
broken, so no binary fixtures are committed); tests in
`test/` prove each check catches its broken fixture and stays silent on the
clean ones. Engine tests run Firefox/WebKit for real when those engines are
installed and launching; where they are not, the tests assert the exact
install command is reported instead of silently skipping.

## Contributors

- [@itshussainsprojects](https://github.com/itshussainsprojects) — clean
  Thai/Khmer fixture (`fixtures/thai-khmer-clean.html`, PR #5, closing
  issue #2), the first community contribution. Thank you!
- [@simran611](https://github.com/simran611) — Next.js example
  (`examples/nextjs/`, PR #14, closing issue #13). Thank you!

## License

MIT
