---
name: shotverdict
description: Visual QA gate for web and Flutter UI work (ShotVerdict v3.8.0, CLI or MCP). HARD RULE: run ShotVerdict before claiming any page, component, or layout change is done; error count must be 0 (exit 0 / MCP verdict pass) and you must report the counts — never claim UI done from a screenshot alone. Covers phone + desktop, light + dark, overflow, clipping, contrast, tap targets, overlap, broken/stretched images, no visible focus indicator when tabbing (focus-visible), tofu/missing glyphs and line-height clipping for complex scripts (Myanmar, Thai, Arabic...), text-expansion, font-scale sweep (130/150/200 + 100%-vs-200% compare, --font-scale-sweep), long-unbroken-string check (unbroken-overflow), Arabic-RTL/Devanagari script-stress renders (--stress-scripts, bidi-overflow check) and reduced-motion renders (--reduced-motion: animations/transitions/smooth scrolling still running under prefers-reduced-motion: reduce), network inventory summary (requests by type/domain, first- vs third-party), interactive scenarios (config click/hover/fill/waitForSelector/waitForText/pressKey/assertVisible/upload, labelled renders), framework adapters (generic + Laravel + Next.js + Django + Rails + SvelteKit + Nuxt + Astro + Remix + SolidStart + Qwik + Angular + Ember + Phoenix safe-route discovery, confirm-before-start), changed-only mode (--changed-only: git diff -> affected routes, shared changes widen to all), evidence schemaVersion 1.0 contract, secret URL redaction, timing summary + timing budget (--timing-budget fails the run when exceeded), --workers + --render-workers (parallel renders within a route), --reuse-contexts (pooled contexts, weaker isolation), --cache (static-asset cache), auth storageState, auto-fix suggestions (suggestedFix css/diff on every finding; MCP shotverdict_suggest_fix, shotverdict_security_summary with third-party risk score, shotverdict_diff_baseline), console errors, and passive web security checks (response headers incl. Permissions-Policy/COOP/CORP, SRI, sensitive-route Cache-Control, mixed content, insecure forms, target=_blank without noopener, inline handlers/javascript: URLs, cookie flags; profiles relaxed/balanced/strict/owasp-baseline, --security-only, SSRF --network-policy public-only). Passive only — not a pentest: no endpoint probing, auth testing or SQLi/XSS execution. Chromium/Firefox/WebKit engines, Storybook story checks, and Flutter golden + semantics checks (tap targets, tappable overlap, missing-label, estimated text overflow, blank-image), custom-check plugins (plugins: [{ name, check }] in a JS config / JS API / Vite options; a throwing plugin is INCOMPLETE, never clean), the Vite plugin (shotverdict/vite, checks the production build after vite build), and the VS Code extension (Marketplace ArkarYan.shotverdict). Reduced-motion and network inventory arrived in v1.5.0.
---

# ShotVerdict: prove the UI, don't eyeball it

A screenshot at one size in one theme proves almost nothing. UI breaks on
phones, in dark mode, and with real text lengths. ShotVerdict renders each
route at phone (390x844) and desktop (1280x800), light and dark, and reports
deterministic layout defects with selectors, measured values, and annotated
screenshot crops.

## The rule (hard gate, no exceptions)

**Before you claim any UI work is done — page, component, layout, theme,
responsive fix, Storybook story, Flutter screen — you MUST:**

1. **Run ShotVerdict** against the running app (CLI `check`/`flutter`,
   or the `shotverdict_check` MCP tool) covering the changed routes/
   stories/screens. A screenshot, a build passing, or "it looks right
   in my head" is not a substitute.
2. **Error count must be 0**: CLI exit `0`, MCP verdict `"pass"`.
   Fix every error-severity finding and re-run until then. Each
   finding carries `suggestedFix {css?, diff?, note?}` — review and
   adapt it (the selector is the rendered element, not necessarily
   your source rule); never apply it blindly, and never edit the
   report/evidence, loosen a threshold, or blanket-ignore to pass.
3. **Report the counts** in your completion message: routes/stories/
   goldens checked, renders, and error/warning counts before → after
   (e.g. "ShotVerdict: 3 routes x 12 renders, errors 5 → 0, warnings
   2 (named below)"). If warnings remain, name each one and why it is
   accepted. If a render is INCOMPLETE or the tool could not run
   (engine missing, server down), say so plainly — that work is
   **not verified**, not done.

Do not claim "looks good" / "done" while ShotVerdict reports errors,
and do not skip the run because the change was "small" or "CSS only" —
those are exactly the changes that break phone/dark/complex-script
renders.

## How to run

```bash
# If the project does not have it yet:
npm install -D shotverdict
npx playwright install chromium

# Start the app first (dev server / preview / static server), then:
npx shotverdict check http://localhost:3000

# If the UI will be translated, or contains complex-script text, also:
npx shotverdict check http://localhost:3000 --expand 40

# Users with a larger browser font size (root font-size 130%):
npx shotverdict check http://localhost:3000 --font-scale 130

# Other engines (install first: npx playwright install firefox webkit,
# on Linux add --with-deps). One engine per run; compare by re-running:
npx shotverdict check http://localhost:3000 --browser firefox
npx shotverdict check http://localhost:3000 --browser webkit

# Storybook: check every story iframe (cap with --max-stories, default 50):
npx shotverdict check --storybook http://localhost:6006

# Script stress: Arabic-RTL + Devanagari sample-text renders:
npx shotverdict check http://localhost:3000 --stress-scripts

# Reduced motion: flag animation/transition/smooth-scroll still
# running under prefers-reduced-motion: reduce (use when UI animates):
npx shotverdict check http://localhost:3000 --reduced-motion

# Which engines are installed and actually launch on this machine?
npx shotverdict doctor

# Passive security only (1 render/route), strict profile, SSRF guard:
npx shotverdict check https://example.com --security-only --security-profile strict
npx shotverdict check https://staging.example.com --network-policy public-only
# Scaffold config + GitHub workflow + .gitignore entry:
npx shotverdict init http://localhost:3000

# Flutter: check golden PNGs + semantics exports in a directory
# (no browser, no Flutter SDK needed for the check itself):
npx shotverdict flutter ./shotverdict-goldens
```

- Multiple routes: create `shotverdict.config.json` with `baseUrl` and
  `routes`, then run `npx shotverdict check` with no URL.
- Behind a proxy (or checking a staging site only reachable through one):
  `npx shotverdict check https://staging.example.com --proxy http://proxy:3128`.
  Precedence: `--proxy` flag > `"proxy"` in config > `HTTPS_PROXY` >
  `HTTP_PROXY`. `localhost`, `127.0.0.1` and `NO_PROXY` hosts always bypass
  the proxy, so local dev-server checks are never intercepted. Credentials in
  the proxy URL are never printed or written to a report.
- Exit codes: `0` clean, `1` error findings present, `2` page/config problem
  (check the server is actually running before debugging anything else).
- **Engine not installed is exit 2 with the exact install command** —
  never a silent Chromium fallback. If `--browser firefox|webkit` fails
  to launch, run the printed `npx playwright install ...` command (or
  report that the engine is unverified); do not claim that engine was
  checked. `shotverdict doctor` shows installed vs actually-launching
  per engine — a downloaded WebKit without OS libraries does not launch.
- **Scenarios** (config `scenarios`, MCP `scenarios`): interactive
  states as extra labelled renders per route/story —
  `[{ "name": "menu open", "routes": ["/"], "actions": [{ "type":
  "click", "selector": "#menu-button" }, { "type": "hover",
  "selector": ".card" }, { "type": "fill", "selector": "#search",
  "value": "shoes" }] }]`. Actions run after load, before checks;
  findings/renders carry `scenario`. `routes` (substring/glob vs route
  URL or story name) limits a scenario; without it a missing selector
  marks that render INCOMPLETE (exit 2) — never a silent base-state
  pass. Use scenarios for menus/modals/hover/filled states instead of
  declaring interaction UI unverified. Scenarios do not combine with
  expand/font-scale/stress passes; security/console/focus run on the
  base render only.
- **Script stress** (`--stress-scripts`, config `stressScripts`, MCP
  `stressScripts`): extra renders with visible text replaced by
  Arabic (`dir=rtl`) and Devanagari sample text at similar length,
  labelled `stressScript`. Catches tofu, line-clipping,
  `bidi-overflow` and fixed-box overflow in those scripts. The sample
  is a stress fixture, not a translation.
- **Reduced motion** (`--reduced-motion`, config `reducedMotion`,
  MCP `reducedMotion`): extra renders with
  `prefers-reduced-motion: reduce` emulated before navigation,
  labelled `reducedMotion`. The `reduced-motion` check (warn) flags
  CSS/WAAPI animations still running, transitions over 50ms still
  defined, and `scroll-behavior: smooth`. Fix by gating motion
  behind `@media (prefers-reduced-motion: no-preference)` (Tailwind
  `motion-safe:`) or a reduce reset (0.01ms durations pass); check
  `matchMedia` before JS animation. rAF/canvas, SMIL, animated
  images and video are not judged. Run it whenever the UI animates.
- **Network inventory**: every web run reports request counts by
  type/domain and first- vs third-party (terminal, report,
  `evidence.json` `networkInventory` + `summary.network`, Action job
  summary) from the first normal render per route. Counts only, no
  budget/findings; use it to spot surprise third-party origins.
- **Next.js**: `examples/nextjs/` in the ShotVerdict repo has a
  runnable config + CI workflow + `next.config.js` security-header
  snippet; copy and adjust routes.
- **Storybook mode** (`--storybook <url>`): stories are discovered from
  `index.json` (Storybook 7+, docs entries skipped) or `stories.json`
  (v6), each story iframe is checked, and findings carry the story
  route name (`Components/Button / Primary`). `--max-stories` caps the
  list (default 50) and truncation is reported — if stories were cut,
  say how many were not checked. Storybook must already be running.
- **Flutter mode** (`npx shotverdict flutter <dir>`): reads `<name>.png`
  goldens recursively, each with an optional sibling
  `<name>.semantics.json` (`{name?, theme?, width?, height?,
  devicePixelRatio?, nodes: [{label, text?, hint?, tooltip?, id?,
  rect: {x, y, width, height}, flags: ["isButton", "hasTapAction"],
  fontSize?, maxLines?}]}`; rects in logical pixels;
  `<name>.dark.png` sets the theme). Checks: `tap-target` (<44x44,
  warn), `overlap` of tappable nodes (error; full containment is
  parent/child, not flagged), `missing-label` on tappable nodes
  (error), `text-overflow` estimated from text length vs rect width
  (warn, error at >=2x — a heuristic, verify on the golden; icon
  buttons' accessibility labels are not estimated as visible text),
  and `blank-image` (blank error / near-blank warn). A golden without
  semantics gets only the blank-image check and is reported as such —
  export semantics for the full checks (Dart exporter snippet in the
  README; it has not been run against a real Flutter SDK by the
  project, the PNG/JSON format is what is tested). Orphan/malformed
  semantics or an undecodable PNG is INCOMPLETE (exit 2). Same
  report/evidence/exit codes, `--baseline`/`--sarif`/`--fail-on` as
  web mode. Contrast/tofu/line-clipping do not run in Flutter mode.
- **INCOMPLETE is not clean.** If a loaded page looks like a block/error/
  intercept page instead of the app (no `<title>`, ≤6 elements, ≤60
  characters of visible text), ShotVerdict marks the render INCOMPLETE,
  skips its checks, and exits `2` (MCP verdict `"incomplete"`). Do not
  report that as passing: fix reachability — URL, proxy (`--proxy` /
  `HTTPS_PROXY`), or access restrictions — and re-run. A normal small page
  with a title is checked normally.

## MCP (preferred when available)

If the `shotverdict_check` MCP tool is available, call it instead of
shelling out: `shotverdict_check({ url, routes?, viewports?, themes?,
expand?, fontScale?, scenarios?, stressScripts?, reducedMotion?, proxy?, browser?, storybook?, maxStories?, securityProfile?, securityOnly?, networkPolicy? })` returns a verdict (`pass`/`fail`/`incomplete`/`error`;
`incomplete` includes a block/error page loaded instead of the app — never
treat it as clean),
findings with selectors/measured values/fix hints/`suggestedFix`, a
`securitySummary` (incl. third-party risk score), a network inventory
(requests by type/domain/third-party), and evidence paths.
Fix every error and re-call until verdict is `pass` with error count
0, then report the counts. Companion tools (no page load):
`shotverdict_suggest_fix({ finding })` or `({ check, selector,
measured })` for one finding's css/diff; `shotverdict_security_summary
({ evidencePath })` for security counts + external inventory +
third-party risk; `shotverdict_diff_baseline({ baselinePath,
evidencePath })` for new/baselined/stale counts against a baseline. If the tool errors
or the browser will not launch, call `shotverdict_doctor` and report
what it says (Node/Playwright, chromium/firefox/webkit installed +
launching, config status). The app must
already be running; the MCP server does not start your dev server.
Register it with `npx shotverdict mcp` (stdio) if it is not configured.

## The fix loop

1. Run ShotVerdict against the running app.
2. Read `shotverdict-report/evidence.json` — it is structured for you:
   each finding has `check`, `severity`, `route`, `viewport`, `theme`,
   `selector`, `measured` values, `fixHint`, `suggestedFix`
   (`css`/`diff`/`note` starting fix — review, adapt to your source
   rule, do not paste blindly), and `screenshot` (annotated crop).
   Scenario/stress findings also carry `scenario`/`stressScript`.
3. Fix errors in the source. Use the measured values: e.g. an element
   overflowing by 172px, text needing 267px in a 110px button, contrast
   2:1 where 4.5:1 is required. Fix the cause, not the symptom.
4. Re-run. Repeat until exit 0. A fix at phone width can break desktop and
   vice versa; the 4-render matrix catches that — trust it over spot checks.
5. Report the final result honestly (required): routes/stories/goldens
   checked, renders, error count 0 confirmed, warning counts before
   and after. If warnings remain, name them. No counts = not done.

## What it checks

28 checks in total. Per web render: `horizontal-overflow` (with the
culprit element), `text-clipped`, `text-overflow` (button/card),
`contrast` (WCAG AA, per theme), `tap-target` (<44x44 on phone),
`overlap` (interactive elements), `broken-image`, `stretched-image`,
`focus-visible` (no visible outline/box-shadow change when tabbed to,
warn; real Tab presses, first 50 focusable elements, normal render
only),
`tofu-glyph` (complex-script characters rendering as □ because no font
in the stack has them), `line-clipping` (stacked Myanmar/Thai marks
taller than the line box), `bidi-overflow` (RTL text overflowing its
container, error), `console-error`, `unbroken-overflow` (long no-space token — URL/email/unspaced phrase — clipped or spilling, warn; scrollable/ellipsized/overflow-wrap:anywhere respected). In `--reduced-motion` renders
only: `reduced-motion` (animation/transition/smooth scrolling still
running under prefers-reduced-motion: reduce, warn). Once per route, the eleven
passive security checks: `security-header` (main-document CSP / nosniff /
Referrer-Policy / framing / HSTS-on-https missing or weak, warn),
`permissions-policy` (missing, or camera/microphone/geolocation/payment/
usb granted to `*`, warn), `coop` (missing/unsafe-none, warn), `corp`
(missing/cross-origin, warn), `sri` (external script/stylesheet without
integrity, warn), `cache-control` (configured sensitive route without
no-store, warn), `mixed-content` (https page loading http
img/script/link/iframe, error), `insecure-form` (http form action from
https, password to a non-https action, or password with method=get,
error), `unsafe-target-blank` (no rel=noopener, warn), `inline-script`
(inline on* handlers / javascript: URLs, warn), `insecure-cookie`
(https cookie missing Secure/HttpOnly/SameSite, warn; value never
reported). Findings carry `confidence` and `source`
(response-header/set-cookie/rendered-dom). Flutter mode adds
`missing-label` and `blank-image` and reuses
`tap-target`/`overlap`/`text-overflow` on semantics nodes.

Security findings are real defects, not noise to silence: fix headers
at the server/framework, subresources and forms to https, add
rel="noopener noreferrer", move inline handlers into script files, add
SRI hashes to CDN tags. Profiles (`--security-profile`, config
`security.profile`): `relaxed` = headers info + HSTS off (local dev),
`balanced` = default, `strict` = headers/cookies/SRI/cache error,
`owasp-baseline` = strict + weak-value rules (CSP 'unsafe-inline',
short HSTS, weak Referrer, SameSite=None). `severityOverrides` win over
the profile. `--security-only` runs just these checks (1 render/route)
with a security summary + external resource inventory (also in every
run's terminal/evidence). Suppress one accepted finding with config
`ignore: [{check, selector, reason}]` — reason is required, ignored
count is reported; never invent a reason to silence a real defect.
SSRF guard: `--network-policy public-only` refuses
localhost/private/link-local targets (exit 2); default `allow-private`
is for local dev. Cloud metadata `169.254.169.254` /
`metadata.google.internal` is always blocked unless config
`network.allowedHosts` lists it. Host checks are lexical — DNS
rebinding to a private IP is not detected. It is not a penetration
test: passive main-document headers + cookie flags + rendered DOM
only, no endpoint probing, authentication testing or SQLi/XSS
execution, and a clean run is not "this app is secure".

Complex-script fixes: a `tofu-glyph` error means ship a real webfont for
that script (e.g. Noto Sans Myanmar / Padauk) — do not rely on system
fallback, which user devices may not have. A `line-clipping` warning
means raise line-height for that text (1.6–1.8 for Myanmar/Thai). A
`bidi-overflow` error means RTL text spills from its box: let it wrap,
`max-width: 100%`/`min-width: 0`, and use logical CSS properties
(`margin-inline-start`, `text-align: start`) instead of left/right.
Every finding's `suggestedFix` already encodes these as css/diff.
Findings tagged `expansionPercent` come from the `--expand` render:
the layout breaks when strings get longer, so make nav/buttons wrap,
shrink, or truncate intentionally instead of overflowing. Findings
tagged `fontScale` come from the `--font-scale` render (root font-size
scaled to 100-300%, e.g. 130; `--font-scale 130,150,200` or
`--font-scale-sweep` sweeps sizes and the result's
`fontScaleCompare` lists findings new at 200% vs 100%): rem/em
layout grew into fixed-px boxes, so size containers in rem, let
them wrap, or drop fixed heights. An `unbroken-overflow` warning
means a long no-space token (URL/email/unspaced phrase) clips or
spills: `overflow-wrap: anywhere`, or deliberate scroll/ellipsis. A
`focus-visible` warning means keyboard users cannot see where focus
is: add a `:focus-visible` outline or box-shadow ring — never
`outline: none` without a replacement (a background-only change is
still flagged).

## Intentional design vs real bugs

Some findings are deliberate design: a marquee, clipped hero art, a floating
action button over content, a badge on an avatar. Do not "fix" those by
breaking the design, and do not silently ignore them either. Add the element
to `ignoreSelectors` in `shotverdict.config.json`, or adjust
`severityOverrides`, and tell the user what you excluded and why.

Never edit the report or evidence files to make a run look clean. Never
delete a check, loosen a threshold, or add a blanket ignore to pass the gate.

## Baseline and SARIF

- Adopting ShotVerdict on an app with pre-existing findings:
  `npx shotverdict check <url> --write-baseline shotverdict-baseline.json`
  records them (exit 0, commit the file), then
  `--baseline shotverdict-baseline.json` fails only on NEW findings.
  Baselined findings are still real defects — report how many remain,
  shrink the baseline when you fix them, and never add your own new
  breakage to the baseline to make a run pass. Refreshing the baseline
  after fixing findings (stale entries) is fine; say that you did.
- `--sarif shotverdict.sarif` writes SARIF 2.1.0 for GitHub code
  scanning. Locations are routes, not source files.
- Baseline in CI: record `--write-baseline shotverdict-baseline.json`
  locally, commit the file, then use the GitHub Action with
  `baseline: shotverdict-baseline.json` so pull requests fail only on
  new findings. Refresh (re-record and commit) after fixing findings
  so the baseline shrinks; review baseline diffs like code. Keep the
  same expand/font-scale/viewport/theme settings in CI as when the
  baseline was recorded.

## Custom checks, Vite, VS Code (v1.6.0)

- **Custom-check plugins:** `plugins: [{ name, label?, severity?,
  check(ctx) }]` in `shotverdict.config.cjs` (auto-discovered when no
  JSON config exists), `runChecks({ plugins })`, or the Vite plugin.
  The plugin name is the check id; findings flow through
  severityOverrides (incl. "off"), ignore rules, baseline, SARIF,
  report and evidence.json. A throwing/malformed plugin marks the
  render INCOMPLETE (exit 2) — never treat that as clean, and never
  delete or neuter a user's plugin to make a run pass. `plugins` in
  the JSON config is a config error (functions need the JS config).
- **Vite plugin:** `import shotverdict from 'shotverdict/vite'` —
  after `vite build` it serves the output with Vite preview, runs the
  checks, writes the report and fails the build on findings at/above
  `failOn` (default error) or any INCOMPLETE render.
- **VS Code extension:** Marketplace `ArkarYan.shotverdict`
  (https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict) — Run on URL,
  findings tree from evidence.json, Open Report, status bar
  (0.1.1: local binary preferred, pinned npx, workspace-trust
  confirm). It shells out to the CLI, so workspace config and
  plugins apply as on the command line.

## Framework, evidence contract, timing (v1.7.0; Next.js + changed-only v1.8.0; Django + Rails v1.9.0; performance v2.0.0; community/examples v2.1.0; SvelteKit/Nuxt/Astro v2.3.0; Remix/SolidStart/Qwik v2.4.0; font-scale sweep v2.5.0; Angular/Ember/Phoenix v2.6.0; community fixtures/recipes v2.7.0; Arabic/Devanagari fixtures + Django/Rails recipes v2.8.0; Ethiopic/Bengali fixtures + Laravel/Next.js recipes + monorepo changed-only v2.9.0; multi-page docs + Tamil/Sinhala coverage/fixtures + SvelteKit/Nuxt recipes v3.0.0; Malayalam/Telugu coverage/fixtures + Astro/Remix recipes v3.1.0; Kannada/Gujarati coverage/fixtures + SolidStart/Qwik recipes v3.2.0; Punjabi (Gurmukhi)/Odia coverage/fixtures + Angular/Ember recipes v3.3.0; Hebrew/Armenian coverage/fixtures + Storybook/Flutter recipes v3.4.0; Georgian/Greek coverage/fixtures + Phoenix LiveView interaction recipe v3.5.0; Cyrillic/Cherokee coverage/fixtures + scenario upload action + Phoenix LiveView file-upload recipe v3.6.0; Mongolian/Tibetan coverage/fixtures + Laravel Livewire file-upload recipe v3.7.0; Thaana/Syriac coverage/fixtures + Laravel Livewire interaction recipe v3.8.0)

- **Django/Rails adapters:** `--framework django` (urls.py source
  only, include() followed, params/admin/login/regex skipped,
  runserver plan) and `--framework rails` (config/routes.rb source
  only, root/get/resources, :id/auth skipped, bin/rails plan);
  `routes`/`init`/`doctor` as Laravel, confirm-before-start.
- **SvelteKit/Nuxt/Astro adapters (v2.3.0):** `--framework
  sveltekit` (alias `svelte`, src/routes +page.svelte, port 5173),
  `--framework nuxt` (pages/*.vue, port 3000), `--framework astro`
  (src/pages, port 4321). File-system discovery only; dynamic
  [param]/destructive skipped with reasons, [[optional]] checks
  the bare path, endpoints/private files never listed.
- **Remix/SolidStart/Qwik adapters (v2.4.0):** `--framework remix`
  (alias `react-router`, app/routes flat files, port 5173),
  `--framework solidstart` (alias `solid`, src/routes, port 3000),
  `--framework qwik` (alias `qwik-city`, src/routes index files,
  port 5173). File-system discovery only; dynamic/destructive
  skipped with reasons, optional segments check the bare path,
  API/resource/layout files never listed.
- **Angular/Ember/Phoenix adapters (v2.6.0):** `--framework
  angular` (Routes array in app.routes.ts, children/loadChildren,
  guard/redirect/wildcard skipped, port 4200), `--framework ember`
  (app/router this.route nesting, port 4200), `--framework phoenix`
  (alias `liveview`, router.ex scope/pipe_through auth,
  get/live/resources, mix phx.server port 4000). Source-only
  discovery; dynamic/guarded/destructive skipped with reasons.
- **Next.js adapter:** `--framework nextjs` (alias `next`) discovers
  page routes from `app/`/`pages/` (dynamic/API/private skipped with
  reasons); `routes`/`init`/`doctor --framework nextjs` as Laravel.
- **Changed-only:** `--changed-only [--changed-base origin/main]`
  checks only routes changed files can affect (shared/unrecognised
  changes widen to all; docs/test-only checks nothing and says so —
  that is NOT a pass; report it as unchecked). Prefer it for PR-sized
  changes, full run before release.
- **Laravel/generic adapters:** `shotverdict routes --framework
  laravel` lists safe GET routes discovered from `routes/web.php`
  (params/auth/destructive skipped with reasons; read-only).
  `shotverdict check --framework laravel` checks them against a
  running app. A start plan is **never auto-run** — only the
  explicit `--start` flag starts the app (then waits, checks,
  stops it). Never add `--start` on the user's behalf without
  their go-ahead; report the plan instead.
- **Evidence contract:** `evidence.json` has `schemaVersion:
  "1.0"` (`shotverdict.evidence.schema.json`); check it and ignore
  unknown fields. Secret URL parameters are redacted (`***`) in
  every output — never try to recover or re-emit them.
- **Timing/workers/auth:** evidence/terminal carry a timing
  summary; `--workers <n>` parallelises routes; authenticated
  routes use config `auth.storageState` (treat the file as a
  secret, never commit or print it).
- **Performance (v2.0.0, all opt-in):** `--render-workers <n>`
  parallelises renders within a route (peak pages = workers ×
  render-workers; order/ids/once-per-route capture unchanged);
  `--reuse-contexts` pools browser contexts (cookies reset,
  localStorage/IndexedDB/service workers/HTTP cache persist —
  weaker isolation, say so when you enable it); `--cache` serves
  static assets from memory (documents/authenticated requests
  never cached); `--timing-budget <ms>` fails the run (exit 1 /
  MCP verdict fail) when the whole run exceeds the budget, even
  with 0 errors — report `timing.budget` when it triggers, do not
  raise the budget silently to pass. MCP args: `renderWorkers`,
  `reuseContexts`, `cache`, `timingBudgetMs`.

## Limits to keep in mind

- Load-time state plus configured scenarios: open menus/modals, hover
  and filled states are exercised only when a config `scenarios` entry
  drives them (click/hover/fill). If your change is inside an
  interaction, add a scenario for it — do not declare it unverified
  while a scenario could cover it. Multi-step flows beyond
  click/hover/fill (drag, keyboard sequences, auth) are not covered.
- Contrast over images/gradients is skipped, not passed. Check hero text
  over photos yourself.
- Canvas/WebGL content has no DOM geometry; a clean report there is not proof.
- Security checks are passive: main document's headers, cookie flags
  and the rendered DOM only — not a penetration test (no endpoint
  probing, auth testing, SQLi/XSS execution), and a clean security
  section is not "this app is secure". Network-policy host checks are
  lexical; DNS rebinding is not detected.
- Font-scale scales the root font-size only (rem/em grows, px text
  does not; it is not browser zoom). Reduced-motion judges
  CSS/WAAPI animations, transitions and smooth scrolling only —
  rAF/canvas, SMIL, animated images and video are not judged.
  Network inventory is one page load per route (first normal
  render), counts only. Focus-visible judges
  outline/box-shadow on the first 50 focusable elements per normal
  render; iframe/shadow-DOM focus is not judged.
- Flutter mode measures the export, not the running app: stale goldens,
  merged semantics, or a label that is not the visible text bound what
  it can see. Text-overflow there is a length estimate, not layout.
