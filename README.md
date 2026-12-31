# ShotVerdict

**Visual QA for AI-built apps. One command. Phone + desktop, light + dark. Evidence, not opinions.**

📖 Documentation: https://hidecard.github.io/shotverdict/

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
shotverdict check http://localhost:3000 --fail-on warn     # warnings fail too (error|warn|never)
shotverdict check http://localhost:3000 --no-screenshots   # faster, no crops
shotverdict check http://localhost:3000 --write-baseline shotverdict-baseline.json  # record known findings, exit 0
shotverdict check http://localhost:3000 --baseline shotverdict-baseline.json        # only NEW findings fail
shotverdict check http://localhost:3000 --sarif shotverdict.sarif                   # SARIF 2.1.0 for code scanning
shotverdict check https://staging.example.com --proxy http://proxy:3128            # via a proxy (see below)
shotverdict check http://localhost:3000 --browser firefox                          # chromium (default) | firefox | webkit
shotverdict check --storybook http://localhost:6006                                # check every Storybook story (see below)
shotverdict check --storybook http://localhost:6006 --max-stories 20               # cap stories (default 50)
shotverdict doctor                                                                 # which engines are installed and launch?
shotverdict mcp                                            # MCP server (stdio) for coding agents
```

Exit codes: **0** = no error-severity findings, **1** = errors found (gate your
merge on this), **2** = usage/runtime error (for example the page never loaded,
or a render marked **INCOMPLETE** by the false-clean guard below — a loaded
block/error page is never reported as clean).

Outputs, written to `shotverdict-report/` by default:

| File | What it is |
|------|------------|
| terminal summary | Counts by severity/check, first findings, PASS/FAIL |
| `report.html` | Contact sheet: every finding with its annotated crop, measured values, fix hint |
| `evidence.json` | Machine-readable findings for agents and CI tooling |
| `screenshots/*.png` | Annotated crops (red/amber box + label around the element) |

### Example output

Real output from checking this repo's deliberately broken demo fixture
(`fixtures/broken-all.html`, trimmed):

```text
$ shotverdict check http://localhost:3000/broken-all.html
ShotVerdict checked 1 route(s) x 4 render(s) (phone/desktop x light/dark by default).
  20 error(s), 18 warning(s), 0 info.
  By check: console-error: 8, horizontal-overflow: 4, text-clipped: 4, text-overflow: 4, contrast: 4, overlap: 4, broken-image: 4, stretched-image: 4, tap-target: 2
  [error] horizontal-overflow http://localhost:3000/broken-all.html (phone 390x844, light) #culprit
      Element extends 172px beyond the 390px viewport, causing horizontal page scroll (page is 562px wide).
  [error] text-clipped http://localhost:3000/broken-all.html (phone 390x844, light) #clipped
      Text "This paragraph has several lines of important text but the f" is clipped: content is 120px tall but the container shows 24px with overflow hidden.
  [error] contrast http://localhost:3000/broken-all.html (phone 390x844, light) #low-contrast
      Text "This faint text fails WCAG AA contrast." has contrast 2:1 (#b6b6b6 on #ffffff), below WCAG AA 4.5:1 for normal text.
  [warn] tap-target http://localhost:3000/broken-all.html (phone 390x844, light) #tiny-button
      Tap target is 28x28px on a 390px-wide viewport; minimum recommended is 44x44px.
  ... and 18 more (see report).
Report: /path/to/shotverdict-report/report.html
Evidence: /path/to/shotverdict-report/evidence.json
Result: FAIL (error-severity findings present)
```

A clean page prints `No findings. Clean.` and exits 0.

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
| `console-error` | Console errors and uncaught exceptions during load | warn |

Every check ships with fixture pages: an intentionally broken page it must catch,
and clean pages it must stay silent on across all 4 renders. False positives kill
QA tools, so the clean-fixture gate is part of the test suite, not a promise.

## Complex-script checks

Your AI built it in English. ShotVerdict checks it in every script.

- **`tofu-glyph`** covers Myanmar, Thai, Khmer, Lao, Arabic, Devanagari and
  Ethiopic. For each distinct character it renders the glyph on a canvas in
  the element's own font stack and compares the pixels with U+FFFF (which no
  font has, so it draws the `.notdef` box). Pixel-identical means no font in
  the fallback chain has that character and users see □. If any fallback font
  supplies the glyph, the pixels differ and the character passes — exactly as
  it renders on the page. Latin, digits and emoji are never tested.
- **`line-clipping`** measures the real glyph ink height of stacked-mark text
  (canvas `actualBoundingBoxAscent/Descent`) against the computed
  line-height. Myanmar at `line-height: 1.0` needs ~1.35× the font size just
  for the marks; the check flags the shortfall in px and suggests 1.6–1.8.

## Text-expansion mode

`--expand 40` (or `"expandPercent": 40` in config) renders every route a
second time with all visible text lengthened by ~40% — each text node padded
deterministically with its own words — and runs the same checks. Findings
from those renders are tagged `+40% text expansion` in the terminal, the
HTML report and `evidence.json` (`expansionPercent`). It catches the nav
that fits in English and pushes the page sideways in German or Myanmar,
before the translation exists. Code blocks are not expanded.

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
chrome) at phone + desktop, light + dark, with the same 11 checks —
including `--expand`, `--browser`, baselines and SARIF. Findings carry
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
  ignoreSelectors?, configPath?, baseline?, sarif?, proxy?, browser?,
  storybook?, maxStories?, outDir?, screenshots? }`.
  Returns a verdict (`pass` / `fail` / `incomplete` / `error` — `incomplete`
  includes a render that loaded a block/error page instead of the app), the summary
  counts, findings with selector/measured values/fix hint, and evidence
  paths (`report.html`, `evidence.json`, annotated crops). `routes` are
  paths resolved against `url`; `viewports` items are `"phone:390x844"`
  strings or `{name,width,height}` objects.
- **`shotverdict_doctor`** — Node and Playwright versions, every browser
  engine (chromium/firefox/webkit: installed, actually launched to prove
  it runs, version, and the exact install command when it cannot), and
  whether a `shotverdict.config.json` was found. Call it first if checks
  cannot run. The same report is available as `shotverdict doctor`.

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
expansion percent + selector — deliberately **not** the measured values,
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

## SARIF output (GitHub code scanning)

`--sarif shotverdict.sarif` (or `"sarif"` in config, or the action's
`sarif` input) writes SARIF 2.1.0: one rule per check type, one result
per finding with level (`error`/`warning`/`note`), the route as the
location, viewport/theme/selector/measured values in `properties`, and a
stable `partialFingerprints` hash for deduplication across runs.
Baselined findings are included with an external suppression rather than
dropped. Upload it with GitHub's SARIF action:

```yaml
      - uses: hidecard/shotverdict@v0.4.0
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
      - uses: hidecard/shotverdict@v0.4.0
        with:
          url: http://localhost:3000
          expand: '40'        # optional: also check +40% text length
          fail-on: error      # error (default) | warn | never
          # baseline: shotverdict-baseline.json   # optional: only new findings fail
          # sarif: shotverdict.sarif              # optional: SARIF for code scanning
          # proxy: http://proxy:3128              # optional: browser proxy (use a secret if it has credentials)
          # browser: firefox                      # optional: chromium (default) | firefox | webkit
          # storybook: http://localhost:6006      # optional: check stories instead of url
          # max-stories: '20'                     # optional: Storybook story cap (default 50)
```

Inputs: `url`, `config` (path to `shotverdict.config.json` with routes),
`expand`, `fail-on`, `baseline`, `sarif`, `proxy`, `browser` (default
`chromium`), `storybook`, `max-stories`, `report-dir` (default
`shotverdict-report`), `node-version` (default 22). The action installs
the Playwright engine named by `browser`. With `baseline` set,
the `errors`/`warnings` outputs and the job summary count only new
findings. The action installs ShotVerdict from its own
checkout, installs the chosen Playwright engine, runs the check, writes a findings
table to the job summary, and uploads `report.html` + `evidence.json` +
annotated crops as the `shotverdict-report` artifact — even when the check
fails. Outputs: `report-dir`, `errors`, `warnings`.

## Configuration

Optional `shotverdict.config.json` in the working directory:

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
  "severityOverrides": { "tap-target": "error", "console-error": "off" },
  "expandPercent": 40,
  "failOn": "error",
  "baseline": "shotverdict-baseline.json",
  "sarif": "shotverdict.sarif",
  "proxy": "http://proxy:3128",
  "browser": "chromium",
  "storybook": "http://localhost:6006",
  "maxStories": 50,
  "outputDir": "shotverdict-report"
}
```

- `routes` may be paths (resolved against the CLI URL or `baseUrl`) or absolute URLs.
- `ignoreSelectors` excludes whole subtrees — use it for intentional design
  (marquees, clipped hero art, floating action buttons).
- `severityOverrides` promotes/demotes a check, or turns it `"off"`.
- `expandPercent` adds text-expansion renders (see above); `failOn` is
  `"error"` (default), `"warn"` or `"never"`. CLI flags win over config.
- `baseline` / `writeBaseline` / `sarif` are the config equivalents of
  `--baseline` / `--write-baseline` / `--sarif`.
- `proxy` is the config equivalent of `--proxy` (see Proxy above for
  precedence, bypass hosts, and the object form).
- `browser` is `"chromium"` (default), `"firefox"` or `"webkit"`.
- `storybook` + `maxStories` are the config equivalents of `--storybook`
  and `--max-stories`; with `storybook` set, stories are checked instead
  of `baseUrl`/`routes`.

## Use it with a coding agent

`skills/shotverdict/SKILL.md` ships in this repo: an agent skill that tells
Claude Code / Codex / Cursor-style agents to run ShotVerdict before claiming
UI work is done, fix every error, and re-run until clean — reading
`evidence.json` instead of guessing from a screenshot. Agents with MCP
support can call the `shotverdict_check` tool instead (see MCP server
above).

## Programmatic use

```js
const { runChecks } = require('shotverdict');

const result = await runChecks({
  targets: ['http://localhost:3000'],
  viewports: [{ name: 'phone', width: 390, height: 844 }],
  themes: ['light', 'dark'],
  expandPercent: 40, // optional text-expansion renders
  browser: 'firefox', // optional engine: 'chromium' (default) | 'firefox' | 'webkit'
  // proxy: 'http://proxy:3128', // optional; else HTTPS_PROXY/HTTP_PROXY
});

// Storybook: discover stories, then check their iframe targets.
const { discoverStories } = require('shotverdict');
const { targets, info } = await discoverStories('http://localhost:6006', { maxStories: 50 });
const storyResult = await runChecks({ targets, storybook: info, viewports: [...], themes: ['light', 'dark'] });
console.log(result.summary, result.findings);
```

## Honest limits

- **It needs a live page.** Screenshot-only input has no DOM to measure; ShotVerdict
  checks URLs (localhost or live), not image files.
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
- **State is load-time only.** Menus, modals, and hover states that appear after
  interaction are not exercised yet; the page is auto-scrolled once to trigger
  lazy loading, then checked at the top.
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
- **Expansion is pseudo-localization**, not translation: text is padded
  with its own words to the target length. It proves layout headroom, not
  that real translated strings fit.
- **One engine per run.** `--browser` picks Chromium (default), Firefox
  or WebKit for the whole run; comparing engines means running once per
  engine. WebKit via Playwright is not Safari itself — it catches most
  WebKit rendering differences, not iOS Safari's exact behaviour, fonts
  or device quirks.
- **Storybook mode checks story iframes as they load.** Story args,
  play functions and interactions are not exercised, docs pages are
  skipped, and stories beyond `--max-stories` are not checked (the run
  says how many). A story that only breaks after interaction still
  needs its own test.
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
- **The MCP server handles one request at a time** and checks an already
  running app; it does not start your dev server, and a long check delays
  later requests (including ping) until it finishes.

## Roadmap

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
- **V1.0** — Flutter support via golden-test screenshots + semantics tree.

## Development

```bash
npm install
npx playwright install chromium   # add firefox webkit to run those engine tests for real
npm run build
npm test        # builds, serves fixtures locally, runs the full suite
```

Fixtures live in `fixtures/` (`broken-*.html`, `clean*.html`, plus fake
Storybooks in `fixtures/storybook/` and `fixtures/storybook-v6/`); tests in
`test/` prove each check catches its broken fixture and stays silent on the
clean ones. Engine tests run Firefox/WebKit for real when those engines are
installed and launching; where they are not, the tests assert the exact
install command is reported instead of silently skipping.

## License

MIT
