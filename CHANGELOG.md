# Changelog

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
