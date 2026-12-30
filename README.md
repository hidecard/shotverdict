# ShotVerdict

**Visual QA for AI-built apps. One command. Phone + desktop, light + dark. Evidence, not opinions.**

AI coding agents ship UI that looks right in one screenshot and breaks on a real phone:
text overflow, clipped labels, white-on-white in dark mode, 28px tap targets,
horizontal scroll, broken images. Visual-regression tools only tell you *something
changed* against a baseline — and a broken first version becomes the baseline.
Accessibility auditors check contrast and labels, not layout geometry.

ShotVerdict needs no baseline. It renders each route at **390×844 (phone)** and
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
shotverdict check http://localhost:3000 --no-screenshots   # faster, no crops
```

Exit codes: **0** = no error-severity findings, **1** = errors found (gate your
merge on this), **2** = usage/runtime error (for example the page never loaded).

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
| `console-error` | Console errors and uncaught exceptions during load | warn |

Every check ships with fixture pages: an intentionally broken page it must catch,
and clean pages it must stay silent on across all 4 renders. False positives kill
QA tools, so the clean-fixture gate is part of the test suite, not a promise.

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
  "outputDir": "shotverdict-report"
}
```

- `routes` may be paths (resolved against the CLI URL or `baseUrl`) or absolute URLs.
- `ignoreSelectors` excludes whole subtrees — use it for intentional design
  (marquees, clipped hero art, floating action buttons).
- `severityOverrides` promotes/demotes a check, or turns it `"off"`.

## Use it with a coding agent

`skills/shotverdict/SKILL.md` ships in this repo: an agent skill that tells
Claude Code / Codex / Cursor-style agents to run ShotVerdict before claiming
UI work is done, fix every error, and re-run until clean — reading
`evidence.json` instead of guessing from a screenshot.

## Programmatic use

```js
const { runChecks } = require('shotverdict');

const result = await runChecks({
  targets: ['http://localhost:3000'],
  viewports: [{ name: 'phone', width: 390, height: 844 }],
  themes: ['light', 'dark'],
});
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
- Chromium only in V0.1. Firefox/WebKit rendering differences are not covered yet.

## Roadmap

- **V0.2** — Complex-script checks: tofu/missing-glyph detection, line-height
  clipping of stacked marks (Myanmar, Thai, Khmer, Arabic, Devanagari…),
  text-expansion mode (+40% string length), GitHub Action with PR comments.
- **V0.3** — MCP server (`shotverdict_check(url, routes)` for agents), baseline
  mode (only new findings fail), SARIF output, Firefox/WebKit.
- **V1.0** — Flutter support via golden-test screenshots + semantics tree,
  Storybook mode.

## Development

```bash
npm install
npx playwright install chromium
npm run build
npm test        # builds, serves fixtures locally, runs the full suite
```

Fixtures live in `fixtures/` (`broken-*.html`, `clean*.html`); tests in `test/`
prove each check catches its broken fixture and stays silent on the clean ones.

## License

MIT
