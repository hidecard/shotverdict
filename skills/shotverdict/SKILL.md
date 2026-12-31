---
name: shotverdict
description: Visual QA gate for web and Flutter UI work (ShotVerdict v1.3.0, CLI or MCP). Run ShotVerdict before claiming any page, component, or layout change is done; fix every error-severity finding and re-run until clean. Covers phone + desktop, light + dark, overflow, clipping, contrast, tap targets, overlap, broken/stretched images, no visible focus indicator when tabbing (focus-visible), tofu/missing glyphs and line-height clipping for complex scripts (Myanmar, Thai, Arabic...), text-expansion and font-scale renders, console errors, and passive web security checks (response headers incl. Permissions-Policy/COOP/CORP, SRI, sensitive-route Cache-Control, mixed content, insecure forms, target=_blank without noopener, inline handlers/javascript: URLs, cookie flags; profiles relaxed/balanced/strict/owasp-baseline, --security-only, SSRF --network-policy public-only). Passive only — not a pentest: no endpoint probing, auth testing or SQLi/XSS execution. Chromium/Firefox/WebKit engines, Storybook story checks, and Flutter golden + semantics checks (tap targets, tappable overlap, missing-label, estimated text overflow, blank-image).
---

# ShotVerdict: prove the UI, don't eyeball it

A screenshot at one size in one theme proves almost nothing. UI breaks on
phones, in dark mode, and with real text lengths. ShotVerdict renders each
route at phone (390x844) and desktop (1280x800), light and dark, and reports
deterministic layout defects with selectors, measured values, and annotated
screenshot crops.

## The rule

**Before you say UI work is done, run ShotVerdict, fix every error, and
re-run until it exits 0.** Do not claim "looks good" from a single screenshot
while ShotVerdict reports errors. Warnings should be fixed or explicitly
reported to the user with a reason.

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
expand?, fontScale?, proxy?, browser?, storybook?, maxStories?, securityProfile?, securityOnly?, networkPolicy? })` returns a verdict (`pass`/`fail`/`incomplete`/`error`;
`incomplete` includes a block/error page loaded instead of the app — never
treat it as clean),
findings with selectors/measured values/fix hints, and evidence paths.
Fix every error and re-call until verdict is `pass`. If the tool errors
or the browser will not launch, call `shotverdict_doctor` and report
what it says (Node/Playwright, chromium/firefox/webkit installed +
launching, config status). The app must
already be running; the MCP server does not start your dev server.
Register it with `npx shotverdict mcp` (stdio) if it is not configured.

## The fix loop

1. Run ShotVerdict against the running app.
2. Read `shotverdict-report/evidence.json` — it is structured for you:
   each finding has `check`, `severity`, `route`, `viewport`, `theme`,
   `selector`, `measured` values, `fixHint`, and `screenshot` (annotated crop).
3. Fix errors in the source. Use the measured values: e.g. an element
   overflowing by 172px, text needing 267px in a 110px button, contrast
   2:1 where 4.5:1 is required. Fix the cause, not the symptom.
4. Re-run. Repeat until exit 0. A fix at phone width can break desktop and
   vice versa; the 4-render matrix catches that — trust it over spot checks.
5. Report the final result honestly: routes checked, renders, error/warning
   counts before and after. If warnings remain, name them.

## What it checks

25 checks in total. Per web render: `horizontal-overflow` (with the
culprit element), `text-clipped`, `text-overflow` (button/card),
`contrast` (WCAG AA, per theme), `tap-target` (<44x44 on phone),
`overlap` (interactive elements), `broken-image`, `stretched-image`,
`focus-visible` (no visible outline/box-shadow change when tabbed to,
warn; real Tab presses, first 50 focusable elements, normal render
only),
`tofu-glyph` (complex-script characters rendering as □ because no font
in the stack has them), `line-clipping` (stacked Myanmar/Thai marks
taller than the line box), `console-error`. Once per route, the eleven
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
means raise line-height for that text (1.6–1.8 for Myanmar/Thai).
Findings tagged `expansionPercent` come from the `--expand` render:
the layout breaks when strings get longer, so make nav/buttons wrap,
shrink, or truncate intentionally instead of overflowing. Findings
tagged `fontScale` come from the `--font-scale` render (root font-size
scaled to 100-300%, e.g. 130): rem/em layout grew into fixed-px boxes,
so size containers in rem, let them wrap, or drop fixed heights. A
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

## Limits to keep in mind

- Load-time state only: open menus/modals and hover states are not exercised.
  If your change is inside an interaction, still run ShotVerdict for the base
  page, and verify the interaction separately.
- Contrast over images/gradients is skipped, not passed. Check hero text
  over photos yourself.
- Canvas/WebGL content has no DOM geometry; a clean report there is not proof.
- Security checks are passive: main document's headers, cookie flags
  and the rendered DOM only — not a penetration test (no endpoint
  probing, auth testing, SQLi/XSS execution), and a clean security
  section is not "this app is secure". Network-policy host checks are
  lexical; DNS rebinding is not detected.
- Font-scale scales the root font-size only (rem/em grows, px text
  does not; it is not browser zoom). Focus-visible judges
  outline/box-shadow on the first 50 focusable elements per normal
  render; iframe/shadow-DOM focus is not judged.
- Flutter mode measures the export, not the running app: stale goldens,
  merged semantics, or a label that is not the visible text bound what
  it can see. Text-overflow there is a length estimate, not layout.
