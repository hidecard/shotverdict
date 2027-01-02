#!/usr/bin/env node
import * as path from 'path';
import { CLI_NAME, CONFIG_FILE, PRODUCT_NAME, VERSION } from './branding';
import { applyBaseline, loadBaselineFile, writeBaselineFile } from './baseline';
import { loadConfigFile, parseBrowserEngine, parseExpandPercent, parseFontScales, parseFailOn, parseMaxStories, parseNetworkPolicyName, parseReducedMotion, parseRenderWorkers, parseSecurityProfile, parseTimingBudgetMs, parseViewportFlag, parseWorkers, resolveOptions } from './config';
import { FRAMEWORK_ADAPTERS, detectFramework, parseFrameworkName, startApp, urlAnswers, waitForUrl } from './framework';
import type { StartedApp } from './framework';
import { redactText } from './redact';
import { changedOnlyInfo, gitChangedFiles, selectChangedRoutes } from './changed';
import { runInit } from './init';
import { assertUrlAllowed } from './network';
import { runFlutterChecks } from './flutter';
import { runMcpServer } from './mcp';
import { runChecks } from './runner';
import { discoverStories } from './storybook';
import { terminalSummary, writeReport } from './report';
import { writeSarifFile } from './sarif';
import type { BrowserEngine, CheckTarget, FrameworkInfo, FrameworkName, NetworkPolicyName, RunResult, SecurityProfile, StorybookInfo, Theme, Viewport } from './types';

function help(): string {
  return `${PRODUCT_NAME} v${VERSION} — visual QA for AI-built apps.
Phone + desktop, light + dark. Evidence, not opinions.

Usage:
  ${CLI_NAME} check <url> [options]
  ${CLI_NAME} check [options]          (URL/routes from ${CONFIG_FILE})
  ${CLI_NAME} flutter <dir> [options]  Check Flutter golden screenshots +
                                       semantics exports in a directory
                                       (no browser, no Flutter SDK needed)
  ${CLI_NAME} doctor [--config <path>] [--framework <name>] [--dir <path>]
                                       Report Node/Playwright version and
                                       which browser engines (chromium,
                                       firefox, webkit) are installed and
                                       actually launch, with install fixes
  ${CLI_NAME} routes [--framework <name>] [--dir <path>] [--json]
                                       List routes discovered from the
                                       project (Laravel: safe GET routes
                                       from routes/web.php; Next.js: page
                                       routes from app/pages file system;
                                       skipped dynamic/auth/destructive
                                       routes with reasons; generic:
                                       config routes).
                                       Read-only: nothing is started or
                                       fetched
  ${CLI_NAME} init [url] [--force] [--framework <name>]
                                       Scaffold ${CONFIG_FILE} (with
                                       $schema, security profile,
                                       sensitive routes, network policy,
                                       ignore example), a GitHub Actions
                                       workflow, and a .gitignore entry
                                       for the report directory. Existing
                                       files are kept unless --force
  ${CLI_NAME} mcp [--config <path>]    MCP server over stdio for coding
                                       agents (tools: shotverdict_check,
                                       shotverdict_doctor,
                                       shotverdict_suggest_fix,
                                       shotverdict_security_summary,
                                       shotverdict_diff_baseline)

Options:
  --config <path>     Config file (default: ./${CONFIG_FILE}, else
                      ./shotverdict.config.cjs / .js, if present)
  --out <dir>         Report directory (default: from config, else ./shotverdict-report)
  --viewport <spec>   Viewport WxH or name:WxH, repeatable (replaces defaults)
  --theme <theme>     light or dark, repeatable (replaces defaults)
  --ignore <selector> CSS selector subtree to exclude, repeatable
  --expand <percent>  Also render with visible text lengthened by this
                      percent (e.g. --expand 40 simulates longer
                      translations); findings are tagged as expansion
  --font-scale <pct>  Also render with the root font-size scaled to
                      this percent (100-300, e.g. --font-scale 130
                      simulates a user who raised their browser font
                      size; rem/em layout grows, px text does not).
                      100 = normal size, no extra renders. A comma
                      list sweeps several sizes (--font-scale
                      130,150,200), and the flag is repeatable.
                      Findings are tagged with the font scale, and
                      the report compares 100% vs 200%. Combines
                      with --expand (combined stress at the
                      largest scale)
  --font-scale-sweep  Shortcut for --font-scale 130,150,200
  --fail-on <level>   Exit 1 on findings at or above: error (default),
                      warn, or never
  --baseline <file>   Only findings NOT in this baseline file count
                      toward the exit code; known findings are
                      reported as baselined
  --write-baseline <file>
                      Record the current findings as a baseline file
                      and exit 0 (adopt on an existing app, then gate
                      on --baseline)
  --sarif <file>      Also write SARIF 2.1.0 results (GitHub code
                      scanning) to this file
  --proxy <url>       Proxy for the browser, e.g. http://host:3128 or
                      socks5://host:1080 (credentials may be embedded).
                      Precedence: --proxy > "proxy" in config >
                      HTTPS_PROXY > HTTP_PROXY. localhost/127.0.0.1
                      and NO_PROXY hosts always bypass it
  --browser <engine>  Browser engine to render with: chromium
                      (default), firefox, or webkit. The engine must
                      be installed: npx playwright install <engine>
                      (on Linux: npx playwright install --with-deps
                      <engine>). Run ${CLI_NAME} doctor to see which
                      engines are installed and launch
  --storybook <url>   Storybook mode: discover stories from a running
                      Storybook (index.json, Storybook 7+; stories.json
                      fallback for Storybook 6) and check each story
                      iframe with the normal checks. Route names are
                      the story title/name. Do not combine with a
                      positional URL
  --max-stories <n>   Cap stories checked in Storybook mode
                      (default 50); truncation is reported, never silent
  --security-profile <profile>
                      Passive-security severity profile: relaxed
                      (headers info, HSTS off), balanced (default),
                      strict (headers/cookies/SRI/cache error), or
                      owasp-baseline (strict + weak-value rules: CSP
                      'unsafe-inline', short HSTS, weak Referrer).
                      Config: "security": { "profile": "...",
                      "sensitiveRoutes": ["/account", "/admin/*"] }
                      (sensitive routes must send Cache-Control:
                      no-store). severityOverrides win over profile
  --security-only     Only the passive security checks, one render
                      per route (no layout/focus/console checks).
                      Prints a security summary + external resource
                      inventory. Config: "securityOnly": true
  --network-policy <policy>
                      SSRF guard for target URLs: allow-private
                      (default; localhost/private targets allowed
                      for local dev) or public-only (localhost,
                      private and link-local targets refused, exit
                      2; subresource fetches to them blocked too).
                      Cloud metadata hosts 169.254.169.254 and
                      metadata.google.internal are ALWAYS blocked
                      unless listed in config network.allowedHosts.
                      Config: "network": { "allowPrivateAddresses":
                      false, "allowedHosts": [], "blockedHosts": [] }.
                      Limit: host checks are lexical; a public
                      hostname resolving/rebinding to a private IP
                      (DNS rebinding) is not detected
  --stress-scripts    Also render every route with visible text
                      replaced by Arabic (dir=rtl) and Devanagari
                      sample text at similar length (script-stress
                      renders, labelled in report/evidence). Catches
                      tofu, line-clipping, bidi-overflow and fixed-box
                      overflow in those scripts. The sample is a
                      stress fixture, not a translation; length is
                      held near the original. Config:
                      "stressScripts": true
  --reduced-motion    Also render every route with
                      prefers-reduced-motion: reduce emulated
                      (before navigation, so load-time matchMedia
                      checks see it) and flag animations,
                      transitions and smooth scrolling that still
                      run (reduced-motion check, warn; promote with
                      severityOverrides). Renders/findings are
                      labelled reducedMotion. Durations <=50ms
                      count as instant, so the usual 0.01ms reset
                      passes. rAF/canvas, SMIL, animated images
                      and video are not judged. Config:
                      "reducedMotion": true
  --no-screenshots    Skip annotated screenshot crops (faster).
                      --screenshots re-enables when config sets
                      "screenshots": false
  --workers <n>       Check routes concurrently (1-16, default 1;
                      config "workers"). Output order is unchanged
  --render-workers <n>
                      Render one route's viewport x theme x pass
                      matrix concurrently (1-16, default 1; config
                      "renderWorkers"). Peak concurrent pages is
                      workers x render-workers. Output order,
                      finding ids and once-per-route security/
                      network capture are unchanged
  --reuse-contexts    Pool and reuse browser contexts keyed by
                      viewport/theme (config "reuseContexts").
                      Faster, weaker isolation: cookies reset to
                      the storageState (or cleared) between
                      renders, but localStorage/IndexedDB/service
                      workers/HTTP cache persist in the pooled
                      context. --no-reuse-contexts overrides config
  --cache             In-memory static-asset cache (config "cache"):
                      GET script/stylesheet/font/image responses
                      are served from memory on later renders.
                      Documents, Cookie/Authorization requests and
                      Set-Cookie/no-store/private/no-cache
                      responses are never cached. --no-cache
                      overrides config
  --timing-budget <ms>
                      Whole-run wall-clock budget (config
                      "timingBudgetMs"). Exceeding it fails the run
                      (exit 1) even when every check passes;
                      timing.budget in evidence/report records
                      limit, total and overage
  --route <path>      Add a route to check (path like /pricing or
                      absolute URL), repeatable; combined with
                      config routes / framework discovery
  --framework <name>  Framework adapter: laravel (detect
                      artisan/composer.json, discover safe GET
                      routes from routes/web.php, start plan
                      "php artisan serve"), nextjs (detect next
                      dependency + app/pages, discover page routes
                      from the file system, dev-script start plan;
                      alias "next"), django (manage.py/urls.py,
                      runserver plan), rails (Gemfile/config/
                      routes.rb, bin/rails server plan),
                      sveltekit (src/routes +page.svelte,
                      dev plan port 5173; alias "svelte"),
                      nuxt (pages/*.vue, dev plan port 3000),
                      astro (src/pages, dev plan port 4321),
                      remix (app/routes flat files, dev plan
                      port 5173; alias "react-router"),
                      solidstart (src/routes, dev plan port
                      3000; alias "solid"), qwik (src/routes
                      index files, dev plan port 5173; alias
                      "qwik-city"), angular (Routes array in
                      app.routes.ts, dev plan port 4200),
                      ember (app/router this.route, dev plan
                      port 4200), phoenix (lib router.ex
                      get/live/resources, mix phx.server plan
                      port 4000; alias "liveview"), or generic (package.json
                      dev/start script plan, config routes).
                      Config: "framework": "nextjs". With no URL
                      and no config routes, discovered safe routes
                      are checked against the plan URL
  --changed-only      Check only routes the changed files can
                      affect (git working tree + staged +
                      untracked; Next.js app/pages page files map
                      to their route). Shared components/styles/
                      config or unrecognised files widen to ALL
                      routes; docs/test-only changes check nothing
                      (reported, exit 0, not an app pass). Config:
                      "changedOnly": true | { "base": "origin/main" }
  --changed-base <ref>
                      With --changed-only: also diff <ref>...HEAD
                      (CI PR diff; fetch the ref first)
  --changed-files <a,b>
                      With --changed-only: explicit changed-file
                      list (comma-separated, repeatable) instead of
                      git; for CI systems that computed the diff
  --start             CONFIRM starting the app with the framework /
                      config "start.command" plan, wait for it to
                      answer, check, then stop it. Without --start
                      the plan is only printed — ShotVerdict never
                      auto-runs a start command
  --start-command <cmd>
                      Start command for the plan (shell string).
                      Still requires --start to actually run
  --wait-url <url>    Poll this URL until it answers before
                      checking (already-running app). Config:
                      "wait": { "url": "...", "timeoutMs": 60000 }
  --wait-timeout <ms> Wait/start timeout (default 60000)
  --storage-state <path>
                      Playwright storageState JSON for
                      authenticated checks (cookies/localStorage).
                      Config: "auth": { "storageState": "..." }.
                      Contents never enter evidence/report; treat
                      the file as a secret

Interactive scenarios (config only): "scenarios": [{ "name": "menu
open", "actions": [{ "type": "click", "selector": "#menu-button" },
{ "type": "hover", "selector": ".card" }, { "type": "fill",
"selector": "#search", "value": "shoes" },
{ "type": "waitForSelector", "selector": "#menu" },
{ "type": "waitForText", "text": "Welcome" },
{ "type": "pressKey", "key": "Escape" },
{ "type": "assertVisible", "selector": "#menu" },
{ "type": "upload", "selector": "input[type=file]", "value": "test-file.txt" }], "routes": ["/"] }]
adds
labelled renders per route/story (viewport x theme, normal text)
with the actions applied before checks — open menus/modals, hover
and filled states. "routes" (substring/glob vs route URL or story
name) limits a scenario; without it, it applies everywhere and a
failed action (missing selector, wait timeout, assertVisible
false) marks that render INCOMPLETE (exit 2), never a silent
base-state pass. Actions take optional timeoutMs (default 5000). Scenarios do not combine with
--expand/--font-scale/--stress-scripts passes.
  --help              Show this help

Flutter mode (${CLI_NAME} flutter <dir>):
  Reads <name>.png goldens recursively from <dir>, each with an
  optional sibling <name>.semantics.json:
    { "name": "Home", "theme": "light", "width": 390, "height": 844,
      "devicePixelRatio": 3,
      "nodes": [{ "label": "Save", "text": "Save",
                  "rect": { "x": 16, "y": 700, "width": 358, "height": 48 },
                  "flags": ["isButton", "hasTapAction"] }] }
  Rects are logical pixels. <name>.dark.png / <name>.light.png set the
  theme from the file name. Checks: tap targets <44x44, overlapping
  tappable nodes, missing labels on tappable nodes, estimated text
  overflow (length heuristic), blank/near-blank goldens. A golden
  without semantics gets the blank-image check only and is reported
  as such. Options: --out, --config (severityOverrides/failOn/
  outputDir/baseline/sarif), --fail-on, --baseline, --write-baseline,
  --sarif, --no-screenshots. Same report/evidence/exit codes as check.
  --version           Show version

Checks (28): horizontal overflow, clipped text, text overflowing
button/card, WCAG AA contrast per theme, tap targets <44x44 on phone,
overlapping interactive elements, broken/stretched images, no visible
focus indicator when tabbing (focus-visible, warn), motion still
running under prefers-reduced-motion: reduce (--reduced-motion
renders, warn), tofu/missing
glyphs, line-height clipping and bidi-overflow (RTL text overflowing
its container, error) for complex scripts (Myanmar, Thai, Khmer, Lao,
Arabic, Devanagari, Bengali, Tamil, Telugu, Malayalam, Kannada, Gujarati, Gurmukhi, Odia, Sinhala, Hebrew, Armenian, Georgian, Greek, Cyrillic, Cherokee, Mongolian, Tibetan, Thaana, Syriac, Ethiopic), console errors, long unbroken strings (URL/email/unspaced phrase)
clipped or spilling out of their container (unbroken-overflow, warn).
Every finding carries
suggestedFix {css?, diff?, note?}: a deterministic starting fix from
the measured values (review before applying; ShotVerdict never
applies it). The security summary includes a third-party risk score
(0-100: scripts/stylesheets without SRI, iframes, http resources,
distinct origins; a triage signal, not a security rating). Passive security checks
(once per route): missing/weak response headers (CSP, nosniff, Referrer-
Policy, framing, HSTS on https; warn), Permissions-Policy (missing or
camera/mic/geolocation/payment/usb granted to *), COOP, CORP, SRI on
external script/stylesheet, Cache-Control: no-store on configured
sensitive routes, mixed content and insecure forms (error),
target=_blank without noopener, inline handlers / javascript: URLs,
cookie flags on https (warn). SECURITY SCOPE: passive only — main-
document headers, cookie flags and the rendered DOM. NOT a penetration
test: no endpoint probing, no authentication/authorization testing, no
SQL-injection or XSS execution testing. Flutter mode: tap targets,
tappable overlap, missing labels, estimated text overflow,
blank/near-blank goldens.

Outputs: terminal summary (incl. timing summary — total, per-render
average/slowest, slowest route, workers/render-workers, context
reuse and asset-cache stats, timing-budget verdict — and the
network inventory: request counts by type/domain, first- vs
third-party, status classes,
failed requests, captured on the first normal render per route),
<out>/report.html, <out>/evidence.json (schemaVersion "1.0"
contract, shotverdict.evidence.schema.json; secret URL parameters
and userinfo redacted to *** in every output),
<out>/screenshots/*.png (annotated crops).

Exit codes: 0 = no findings at/above --fail-on level, 1 = findings found
(or the --timing-budget was exceeded),
2 = usage or runtime error, including a render marked INCOMPLETE because
the loaded page looked like a block/error/intercept page, not the app
(no title, very few elements, tiny text), or a Flutter golden that could
not be decoded / whose semantics file is malformed or has no PNG —
never reported as clean.

Config (${CONFIG_FILE}):
  {
    "baseUrl": "http://localhost:3000",
    "routes": ["/", "/pricing"],
    "viewports": [{ "name": "phone", "width": 390, "height": 844 }],
    "themes": ["light", "dark"],
    "ignoreSelectors": [".marquee"],
    "severityOverrides": { "tap-target": "error", "security-header": "error" },
    "expandPercent": 40,
    "fontScale": 130,
    "fontScaleSweep": false,
    "failOn": "error",
    "baseline": "shotverdict-baseline.json",
    "sarif": "shotverdict.sarif",
    "proxy": "http://host:3128",
    "browser": "chromium",
    "storybook": "http://localhost:6006",
    "maxStories": 50,
    "security": { "profile": "balanced", "sensitiveRoutes": ["/account", "/admin/*"] },
    "securityOnly": false,
    "network": { "allowPrivateAddresses": true, "allowedHosts": [], "blockedHosts": [] },
    "ignore": [{ "check": "sri", "selector": "#cdn-script", "reason": "Vendor pins this file; hash rotates weekly (ticket 123)" }],
    "scenarios": [{ "name": "menu open", "actions": [{ "type": "click", "selector": "#menu-button" }], "routes": ["/"] }],
    "stressScripts": false,
    "reducedMotion": false,
    "framework": "laravel",
    "changedOnly": { "base": "origin/main" },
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
  ("start" runs only with the explicit --start confirm flag.)

Custom checks (plugins): a JavaScript config
(shotverdict.config.cjs, module.exports = { ... }) may also carry
"plugins": [{ "name": "no-lorem-ipsum", "label": "Placeholder copy",
"severity": "error", "check": async (ctx) => [...] }]. The plugin
name becomes the check id; check(ctx) runs per render with
ctx.page (Playwright), ctx.route/viewport/theme/scenario and returns
findings [{ selector, message, severity?, measured?, fixHint? }].
Plugin findings honour severityOverrides/ignore/baseline/SARIF; a
throwing plugin marks the render INCOMPLETE (exit 2). Plugins are
functions, so they cannot live in the JSON config; the JS API
(runChecks({ plugins })) and the Vite plugin (shotverdict/vite)
accept them too. A JS config is executed — only load configs you
trust, same as vite.config.js.
`;
}

interface CliArgs {
  url?: string;
  configPath?: string;
  out?: string;
  viewports: Viewport[];
  themes: Theme[];
  ignoreSelectors: string[];
  expandPercent?: number;
  fontScales?: number[];
  failOn?: 'error' | 'warn' | 'never';
  baseline?: string;
  writeBaseline?: string;
  sarif?: string;
  proxy?: string;
  browser?: BrowserEngine;
  storybook?: string;
  maxStories?: number;
  securityProfile?: SecurityProfile;
  securityOnly?: boolean;
  networkPolicy?: NetworkPolicyName;
  stressScripts?: boolean;
  reducedMotion?: boolean;
  screenshots?: boolean;
  workers?: number;
  renderWorkers?: number;
  reuseContexts?: boolean;
  cache?: boolean;
  timingBudgetMs?: number;
  routes: string[];
  framework?: FrameworkName;
  changedOnly?: boolean;
  changedBase?: string;
  changedFiles: string[];
  start?: boolean;
  startCommand?: string;
  waitUrl?: string;
  waitTimeout?: number;
  storageState?: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { viewports: [], themes: [], ignoreSelectors: [], routes: [], changedFiles: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = (): string => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for ${arg}.`);
      return value;
    };
    switch (arg) {
      case '--config':
        args.configPath = next();
        break;
      case '--out':
        args.out = next();
        break;
      case '--viewport':
        args.viewports.push(parseViewportFlag(next()));
        break;
      case '--theme': {
        const theme = next();
        if (theme !== 'light' && theme !== 'dark') throw new Error(`Invalid --theme "${theme}".`);
        args.themes.push(theme);
        break;
      }
      case '--ignore':
        args.ignoreSelectors.push(next());
        break;
      case '--expand':
        args.expandPercent = parseExpandPercent(next(), '--expand');
        break;
      case '--font-scale':
        args.fontScales = [
          ...new Set([...(args.fontScales || []), ...parseFontScales(next(), '--font-scale')]),
        ].sort((a, b) => a - b);
        break;
      case '--font-scale-sweep':
        args.fontScales = [130, 150, 200];
        break;
      case '--fail-on':
        args.failOn = parseFailOn(next(), '--fail-on');
        break;
      case '--baseline':
        args.baseline = next();
        break;
      case '--write-baseline':
        args.writeBaseline = next();
        break;
      case '--sarif':
        args.sarif = next();
        break;
      case '--proxy':
        args.proxy = next();
        break;
      case '--browser':
        args.browser = parseBrowserEngine(next(), '--browser');
        break;
      case '--storybook':
        args.storybook = next();
        break;
      case '--max-stories':
        args.maxStories = parseMaxStories(next(), '--max-stories');
        break;
      case '--security-profile':
        args.securityProfile = parseSecurityProfile(next(), '--security-profile');
        break;
      case '--security-only':
        args.securityOnly = true;
        break;
      case '--network-policy':
        args.networkPolicy = parseNetworkPolicyName(next(), '--network-policy');
        break;
      case '--stress-scripts':
        args.stressScripts = true;
        break;
      case '--reduced-motion':
        args.reducedMotion = true;
        break;
      case '--no-screenshots':
        args.screenshots = false;
        break;
      case '--screenshots':
        args.screenshots = true;
        break;
      case '--workers':
        args.workers = parseWorkers(next(), '--workers');
        break;
      case '--render-workers':
        args.renderWorkers = parseRenderWorkers(next(), '--render-workers');
        break;
      case '--reuse-contexts':
        args.reuseContexts = true;
        break;
      case '--no-reuse-contexts':
        args.reuseContexts = false;
        break;
      case '--cache':
        args.cache = true;
        break;
      case '--no-cache':
        args.cache = false;
        break;
      case '--timing-budget':
        args.timingBudgetMs = parseTimingBudgetMs(next(), '--timing-budget');
        break;
      case '--route':
        args.routes.push(next());
        break;
      case '--framework':
        args.framework = parseFrameworkName(next(), '--framework');
        break;
      case '--changed-only':
        args.changedOnly = true;
        break;
      case '--changed-base':
        args.changedOnly = true;
        args.changedBase = next();
        break;
      case '--changed-files':
        args.changedOnly = true;
        args.changedFiles.push(...next().split(',').map((f) => f.trim()).filter(Boolean));
        break;
      case '--start':
        args.start = true;
        break;
      case '--start-command':
        args.startCommand = next();
        break;
      case '--wait-url':
        args.waitUrl = next();
        break;
      case '--wait-timeout': {
        const value = Number(next());
        if (!Number.isFinite(value) || value < 100 || value > 600000) {
          throw new Error('Invalid --wait-timeout: expected milliseconds between 100 and 600000.');
        }
        args.waitTimeout = Math.round(value);
        break;
      }
      case '--storage-state':
        args.storageState = next();
        break;
      default:
        if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}. Run with --help.`);
        if (args.url) throw new Error(`Unexpected extra argument: ${arg}.`);
        args.url = arg;
    }
  }
  if (args.url && !/^https?:\/\//i.test(args.url)) {
    // Be forgiving: localhost:3000 -> http://localhost:3000
    args.url = 'http://' + args.url;
  }
  return args;
}

interface FinishOptions {
  outputDir: string;
  baseline?: string;
  writeBaseline?: string;
  sarif?: string;
  failOn: 'error' | 'warn' | 'never';
  /** Advice printed when renders are INCOMPLETE (exit 2). */
  incompleteAdvice: (count: number) => string;
}

/**
 * Shared tail of `check` and `flutter`: baseline handling, SARIF,
 * report + terminal summary, and the exit-code rules (0 pass,
 * 1 findings at/above --fail-on, 2 INCOMPLETE / nothing loaded).
 */
function finishRun(result: RunResult, options: FinishOptions): number {
  const loadFailures = result.renders.filter((r) => r.loadError);
  const allLoadFailed = loadFailures.length === result.renders.length && result.renders.length > 0;
  const incompleteRenders = result.renders.filter((r) => r.incomplete);
  // A baseline recorded from a block page (or a partially checked run)
  // would hide real findings later; never write one from such a run.
  const cannotBaseline = allLoadFailed || incompleteRenders.length > 0;

  // Baseline: write mode records the current findings and passes;
  // compare mode partitions findings into new vs baselined, and only
  // new findings decide the exit code below.
  let staleBaselineCount = 0;
  if (options.writeBaseline && !cannotBaseline) {
    writeBaselineFile(result.findings, options.writeBaseline);
    for (const finding of result.findings) finding.baselined = true;
  } else if (options.baseline) {
    staleBaselineCount = applyBaseline(result.findings, loadBaselineFile(options.baseline)).staleCount;
  }
  const sarifFile = options.sarif ? writeSarifFile(result, options.sarif) : undefined;

  const summaryOptions = {
    baselineFile: options.baseline && !options.writeBaseline ? path.resolve(options.baseline) : undefined,
    wroteBaselineFile:
      options.writeBaseline && !cannotBaseline ? path.resolve(options.writeBaseline) : undefined,
    staleBaselineCount,
    sarifFile,
  };
  writeReport(result, options.outputDir, summaryOptions);
  console.log(terminalSummary(result, options.outputDir, summaryOptions));

  if (incompleteRenders.length > 0) {
    console.error(options.incompleteAdvice(incompleteRenders.length));
    return 2;
  }
  if (allLoadFailed) {
    console.error('Every render failed to load. Is the server running and the URL reachable?');
    return 2;
  }
  // Timing budget (v2.0.0): an explicit whole-run gate. Exceeding it
  // fails even with --fail-on never / --write-baseline (the baseline
  // is still written above); INCOMPLETE/load failures (exit 2) win.
  if (result.timing?.budget?.exceeded) {
    const budget = result.timing.budget;
    console.error(
      `Timing budget exceeded: run took ${budget.totalMs}ms, budget is ${budget.limitMs}ms ` +
        `(${budget.overByMs}ms over). Raise --timing-budget, or speed the run up ` +
        '(--workers / --render-workers / --reuse-contexts / --cache / --no-screenshots).'
    );
    return 1;
  }
  if (options.writeBaseline) return 0;
  if (options.failOn === 'never') return 0;
  const counted = options.baseline ? result.findings.filter((f) => !f.baselined) : result.findings;
  if (counted.some((f) => f.severity === 'error')) return 1;
  if (options.failOn === 'warn' && counted.some((f) => f.severity === 'warn')) return 1;
  return 0;
}

interface FlutterCliArgs {
  dir?: string;
  configPath?: string;
  out?: string;
  failOn?: 'error' | 'warn' | 'never';
  baseline?: string;
  writeBaseline?: string;
  sarif?: string;
  screenshots: boolean;
}

function parseFlutterArgs(argv: string[]): FlutterCliArgs {
  const args: FlutterCliArgs = { screenshots: true };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = (): string => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`Missing value for ${arg}.`);
      return value;
    };
    switch (arg) {
      case '--config':
        args.configPath = next();
        break;
      case '--out':
        args.out = next();
        break;
      case '--fail-on':
        args.failOn = parseFailOn(next(), '--fail-on');
        break;
      case '--baseline':
        args.baseline = next();
        break;
      case '--write-baseline':
        args.writeBaseline = next();
        break;
      case '--sarif':
        args.sarif = next();
        break;
      case '--no-screenshots':
        args.screenshots = false;
        break;
      case '--screenshots':
        args.screenshots = true;
        break;
      default:
        if (arg.startsWith('-')) {
          throw new Error(
            `Unknown option for flutter: ${arg}. Flutter mode takes a goldens directory plus ` +
              '--out/--config/--fail-on/--baseline/--write-baseline/--sarif/--no-screenshots. Run with --help.'
          );
        }
        if (args.dir) throw new Error(`Unexpected extra argument: ${arg}.`);
        args.dir = arg;
    }
  }
  if (!args.dir) {
    throw new Error(
      `Missing goldens directory. Usage: ${CLI_NAME} flutter <dir> ` +
        '(the folder holding <name>.png goldens and optional <name>.semantics.json files).'
    );
  }
  return args;
}

async function runFlutterCommand(rest: string[]): Promise<number> {
  if (rest.includes('--help') || rest.includes('-h')) {
    console.log(help());
    return 0;
  }
  const args = parseFlutterArgs(rest);
  const dir = args.dir as string;
  // Config contributes the mode-neutral keys only (severityOverrides,
  // failOn, outputDir, baseline, sarif); web keys are ignored here.
  const config = loadConfigFile(args.configPath);
  const outputDir = path.resolve(args.out || config.outputDir || 'shotverdict-report');
  const result = await runFlutterChecks(dir, {
    severityOverrides: config.severityOverrides || {},
    screenshotDir: args.screenshots ? path.join(outputDir, 'screenshots') : undefined,
    excludeDir: outputDir,
  });
  return finishRun(result, {
    outputDir,
    baseline: args.baseline !== undefined ? args.baseline : config.baseline,
    writeBaseline: args.writeBaseline !== undefined ? args.writeBaseline : config.writeBaseline,
    sarif: args.sarif !== undefined ? args.sarif : config.sarif,
    failOn:
      args.failOn !== undefined
        ? args.failOn
        : config.failOn !== undefined
          ? parseFailOn(config.failOn, '"failOn" in config')
          : 'error',
    incompleteAdvice: (count) =>
      `${count} golden(s) INCOMPLETE: a PNG could not be decoded, a semantics file is ` +
      'malformed, or a semantics file has no sibling PNG, so those screens were not ' +
      'checked and are not clean. Fix the export and re-run.',
  });
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    console.log(help());
    return command ? 0 : 2;
  }
  if (command === '--version' || command === '-v' || command === 'version') {
    console.log(`${CLI_NAME} ${VERSION}`);
    return 0;
  }
  if (command === 'mcp') {
    let mcpConfig: string | undefined;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--config' && rest[i + 1]) mcpConfig = rest[++i];
      else if (rest[i] === '--help' || rest[i] === '-h') {
        console.log(help());
        return 0;
      } else {
        console.error(`Unknown option for mcp: ${rest[i]}\n\n${help()}`);
        return 2;
      }
    }
    await runMcpServer(mcpConfig);
    return 0;
  }
  if (command === 'doctor') {
    let doctorConfig: string | undefined;
    let doctorFramework: FrameworkName | undefined;
    let doctorDir = process.cwd();
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--config' && rest[i + 1]) doctorConfig = rest[++i];
      else if (rest[i] === '--framework' && rest[i + 1]) {
        doctorFramework = parseFrameworkName(rest[++i], '--framework');
      } else if (rest[i] === '--dir' && rest[i + 1]) doctorDir = path.resolve(rest[++i]);
      else if (rest[i] === '--help' || rest[i] === '-h') {
        console.log(help());
        return 0;
      } else {
        console.error(`Unknown option for doctor: ${rest[i]}\n\n${help()}`);
        return 2;
      }
    }
    const { mcpDoctor } = await import('./mcp');
    const doctor = await mcpDoctor({}, doctorConfig);
    console.log(`${PRODUCT_NAME} v${VERSION} doctor`);
    console.log(`  Node: ${doctor.node} (${doctor.platform})`);
    console.log(`  Playwright: ${doctor.playwright || 'not found'}`);
    const engines = doctor.engines as Record<string, Record<string, unknown>>;
    for (const [name, info] of Object.entries(engines)) {
      console.log(
        info.ok
          ? `  ${name}: OK, version ${info.version} (installed, launches)`
          : `  ${name}: NOT usable — ${info.installed ? 'downloaded but does not launch' : 'not installed'}. Fix: ${info.installCommand}`
      );
    }
    const configInfo = doctor.config as Record<string, unknown>;
    console.log(
      configInfo.found
        ? `  Config: ${configInfo.path}${configInfo.valid ? '' : ` (INVALID: ${configInfo.error})`}`
        : `  Config: none found (./${CONFIG_FILE})`
    );
    console.log(`  Proxy: ${doctor.proxy || 'none (direct)'}`);
    // Framework doctor (v1.7.0): explicit --framework, config
    // "framework", or auto-detection. Read-only — the start plan is
    // printed, never run.
    let frameworkName = doctorFramework;
    if (!frameworkName) {
      try {
        frameworkName = loadConfigFile(doctorConfig, doctorDir).framework;
      } catch {
        /* invalid config already reported above */
      }
    }
    const detection = frameworkName
      ? FRAMEWORK_ADAPTERS[frameworkName].detect(doctorDir)
      : detectFramework(doctorDir);
    frameworkName = frameworkName || detection?.framework;
    if (frameworkName) {
      console.log(`  Framework: ${frameworkName}${detection ? ` (${detection.signals.join('; ')})` : ' (not detected in this directory)'}`);
      for (const check of FRAMEWORK_ADAPTERS[frameworkName].doctor(doctorDir)) {
        console.log(`    ${check.ok ? 'OK' : '!!'} ${check.label}: ${redactText(check.detail)}`);
      }
    } else {
      console.log('  Framework: none detected (no Laravel/Next.js/SvelteKit/Nuxt/Astro/Remix/SolidStart/Qwik/Angular/Ember/Phoenix/Django/Rails signals, no package.json dev/start script). Use --framework generic|laravel|nextjs|django|rails|sveltekit|nuxt|astro|remix|solidstart|qwik|angular|ember|phoenix to force.');
    }
    return engines.chromium && engines.chromium.ok ? 0 : 2;
  }
  if (command === 'init') {
    let initUrl: string | undefined;
    let force = false;
    let initFramework: FrameworkName | undefined;
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === '--force') force = true;
      else if (arg === '--framework' && rest[i + 1]) {
        initFramework = parseFrameworkName(rest[++i], '--framework');
      }
      else if (arg === '--help' || arg === '-h') {
        console.log(help());
        return 0;
      } else if (arg.startsWith('-')) {
        console.error(`Unknown option for init: ${arg}\n\n${help()}`);
        return 2;
      } else if (!initUrl) {
        initUrl = /^https?:\/\//i.test(arg) ? arg : 'http://' + arg;
      } else {
        console.error(`Unexpected extra argument for init: ${arg}\n\n${help()}`);
        return 2;
      }
    }
    const result = runInit(process.cwd(), { url: initUrl, force, framework: initFramework });
    for (const file of result.written) console.log(`Wrote ${file}`);
    for (const file of result.skipped) {
      console.log(`Kept existing ${file} (use --force to overwrite)`);
    }
    if (initFramework) {
      const adapter = FRAMEWORK_ADAPTERS[initFramework];
      const plan = adapter.startPlan(process.cwd(), initUrl ? { url: initUrl } : {});
      const discovery = adapter.discoverRoutes(process.cwd());
      const safe = discovery.routes.filter((r) => r.safe);
      console.log(
        `Framework ${initFramework}: start plan "${plan.displayCommand}" -> ${plan.url} ` +
          `(runs only with ${CLI_NAME} check --start); ${safe.length} safe discovered route(s) seeded into config` +
          (discovery.routes.length > safe.length
            ? `, ${discovery.routes.length - safe.length} skipped (see ${CLI_NAME} routes --framework ${initFramework})`
            : '') +
          '.'
      );
    }
    console.log(
      `Next: start your app (or confirm with --start), then run: ${CLI_NAME} check` +
        (initFramework ? ` --framework ${initFramework}` : initUrl ? ` ${redactText(initUrl)}` : '') +
        `  (config: ${CONFIG_FILE})`
    );
    return 0;
  }
  if (command === 'routes') {
    let routesFramework: FrameworkName | undefined;
    let routesDir = process.cwd();
    let routesJson = false;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--framework' && rest[i + 1]) {
        routesFramework = parseFrameworkName(rest[++i], '--framework');
      } else if (rest[i] === '--dir' && rest[i + 1]) routesDir = path.resolve(rest[++i]);
      else if (rest[i] === '--json') routesJson = true;
      else if (rest[i] === '--help' || rest[i] === '-h') {
        console.log(help());
        return 0;
      } else {
        console.error(`Unknown option for routes: ${rest[i]}\n\n${help()}`);
        return 2;
      }
    }
    const detection = routesFramework
      ? FRAMEWORK_ADAPTERS[routesFramework].detect(routesDir)
      : detectFramework(routesDir);
    const frameworkName = routesFramework || detection?.framework;
    if (!frameworkName) {
      console.error(
        'No framework detected in this directory (no Laravel/Next.js/SvelteKit/Nuxt/Astro/Remix/SolidStart/Qwik/Angular/Ember/Phoenix/Django/Rails signals, no package.json dev/start script). ' +
          'Pass --framework laravel|nextjs|django|rails|sveltekit|nuxt|astro|remix|solidstart|qwik|angular|ember|phoenix|generic (and --dir <path> for another project).'
      );
      return 2;
    }
    const adapter = FRAMEWORK_ADAPTERS[frameworkName];
    const discovery = adapter.discoverRoutes(routesDir);
    const plan = adapter.startPlan(routesDir);
    if (routesJson) {
      console.log(
        JSON.stringify(
          {
            framework: frameworkName,
            detected: Boolean(detection),
            signals: detection?.signals || [],
            startPlan: {
              command: plan.command,
              displayCommand: plan.displayCommand,
              url: plan.url,
              requiresConfirmation: true,
            },
            routes: discovery.routes,
            notes: discovery.notes,
          },
          null,
          2
        )
      );
      return 0;
    }
    console.log(
      `${PRODUCT_NAME} routes — framework ${frameworkName}` +
        (detection ? ` (${detection.signals.join('; ')})` : ' (forced, not detected)') +
        ` in ${routesDir}`
    );
    console.log(`Start plan (not run; confirm with check --start): ${plan.displayCommand} -> ${plan.url}`);
    const safe = discovery.routes.filter((r) => r.safe);
    const skipped = discovery.routes.filter((r) => !r.safe);
    console.log(`Safe GET routes (${safe.length}):`);
    for (const route of safe) {
      console.log(`  GET ${route.path}${route.name ? `  (${route.name})` : ''}  [${route.source}]`);
    }
    if (skipped.length) {
      console.log(`Skipped (${skipped.length}) — not auto-checked:`);
      for (const route of skipped) {
        console.log(`  GET ${route.path}${route.name ? `  (${route.name})` : ''} — ${route.reason || 'unsafe'}`);
      }
    }
    for (const note of discovery.notes) console.log(`Note: ${note}`);
    return 0;
  }
  if (command === 'flutter') {
    return runFlutterCommand(rest);
  }
  if (command !== 'check') {
    console.error(`Unknown command: ${command}\n\n${help()}`);
    return 2;
  }
  if (rest.includes('--help') || rest.includes('-h')) {
    console.log(help());
    return 0;
  }

  const args = parseArgs(rest);
  if (args.storybook && args.url) {
    throw new Error(
      'Pass either a URL or --storybook <url>, not both. ' +
        'Storybook mode discovers its own story URLs from the Storybook index.'
    );
  }
  const config = loadConfigFile(args.configPath);

  // ---- Framework adapter (v1.7.0) ----
  // Explicit --framework wins, then config "framework". The adapter
  // supplies the start plan + discovered safe routes; the plan is
  // NEVER auto-run — only the explicit --start flag confirms it.
  const frameworkName: FrameworkName | undefined =
    args.framework || (config.framework ? parseFrameworkName(config.framework, '"framework" in config') : undefined);
  let frameworkInfo: FrameworkInfo | undefined;
  let startPlan: ReturnType<(typeof FRAMEWORK_ADAPTERS)[FrameworkName]['startPlan']> | undefined;
  if (frameworkName && !args.storybook && !config.storybook) {
    const adapter = FRAMEWORK_ADAPTERS[frameworkName];
    const detection = adapter.detect(process.cwd());
    startPlan = adapter.startPlan(process.cwd(), {
      url: args.url || config.baseUrl,
    });
    const discovery = adapter.discoverRoutes(process.cwd());
    const safeRoutes = discovery.routes.filter((r) => r.safe);
    frameworkInfo = {
      name: frameworkName,
      signals: detection?.signals || [`--framework ${frameworkName} (not auto-detected)`],
      discoveredRoutes: safeRoutes.length,
      skippedRoutes: discovery.routes.length - safeRoutes.length,
    };
    if (!config.baseUrl && !args.url) config.baseUrl = startPlan.url;
    if ((!config.routes || config.routes.length === 0) && args.routes.length === 0 && safeRoutes.length > 0) {
      config.routes = safeRoutes.map((r) => r.path);
      console.log(
        `Framework ${frameworkName}: checking ${safeRoutes.length} discovered safe GET route(s) at ${redactText(config.baseUrl || '')}` +
          (frameworkInfo.skippedRoutes
            ? ` (${frameworkInfo.skippedRoutes} skipped: params/auth/destructive — see ${CLI_NAME} routes --framework ${frameworkName})`
            : '') +
          '.'
      );
    }
    for (const note of discovery.notes) console.log(`Note: ${note}`);
  } else if (args.start || args.startCommand) {
    // Generic start without a named framework.
    startPlan = FRAMEWORK_ADAPTERS.generic.startPlan(process.cwd(), {
      url: args.url || config.baseUrl,
    });
  }

  const options = resolveOptions(args.url, config, {
    viewports: args.viewports,
    themes: args.themes,
    ignoreSelectors: args.ignoreSelectors,
    expandPercent: args.expandPercent,
    fontScales: args.fontScales,
    failOn: args.failOn,
    outputDir: args.out,
    baseline: args.baseline,
    writeBaseline: args.writeBaseline,
    sarif: args.sarif,
    proxy: args.proxy,
    browser: args.browser,
    storybook: args.storybook,
    maxStories: args.maxStories,
    securityProfile: args.securityProfile,
    securityOnly: args.securityOnly,
    networkPolicy: args.networkPolicy,
    stressScripts: args.stressScripts,
    reducedMotion: args.reducedMotion,
    framework: frameworkName,
    changedOnly: args.changedOnly
      ? {
          ...(args.changedBase ? { base: args.changedBase } : {}),
          ...(args.changedFiles.length ? { files: args.changedFiles } : {}),
        }
      : undefined,
    start: args.startCommand
      ? { command: args.startCommand, waitUrl: args.waitUrl, timeoutMs: args.waitTimeout }
      : undefined,
    wait:
      args.waitUrl || args.waitTimeout
        ? { url: args.waitUrl, timeoutMs: args.waitTimeout }
        : undefined,
    storageState: args.storageState,
    workers: args.workers,
    renderWorkers: args.renderWorkers,
    reuseContexts: args.reuseContexts,
    cache: args.cache,
    timingBudgetMs: args.timingBudgetMs,
    screenshots: args.screenshots,
    extraRoutes: args.routes,
  });
  const outputDir = path.resolve(options.outputDir);

  let targets: Array<string | CheckTarget> = options.targets;
  let storybookInfo: StorybookInfo | undefined;
  if (options.storybook) {
    assertUrlAllowed(options.storybook, options.networkPolicy);
    const discovery = await discoverStories(options.storybook, {
      maxStories: options.maxStories,
      proxy: options.proxy,
    });
    targets = discovery.targets;
    storybookInfo = discovery.info;
    console.log(
      `Storybook: discovered ${discovery.info.storiesDiscovered} stories from ` +
        `${discovery.info.source} at ${redactText(discovery.info.url)}; checking ${discovery.info.storiesChecked}` +
        (discovery.info.truncated
          ? ` (capped by --max-stories ${options.maxStories}; the rest are NOT checked).`
          : '.')
    );
  }

  // ---- Changed-only (v1.8.0) ----
  let changedInfo: ReturnType<typeof changedOnlyInfo> | undefined;
  if (options.changedOnly) {
    if (options.storybook) {
      throw new Error('--changed-only does not combine with Storybook mode; check stories with --max-stories or config routes instead.');
    }
    const files = options.changedOnly.files?.length
      ? options.changedOnly.files
      : gitChangedFiles(process.cwd(), options.changedOnly.base);
    const selection = selectChangedRoutes(files);
    for (const reason of selection.reasons) console.log(`Changed-only: ${reason}`);
    if (!selection.allRoutes && selection.routes.length === 0) {
      console.log(
        'Changed-only: no changed file maps to a route, so nothing was checked. ' +
          'This is not an app pass — unchanged routes were not verified.'
      );
      return 0;
    }
    const targetPath = (target: string | CheckTarget): string => {
      const url = typeof target === 'string' ? target : target.url;
      try { return new URL(url).pathname.replace(/\/$/, '') || '/'; } catch { return url; }
    };
    const before = targets.length;
    if (selection.allRoutes) {
      changedInfo = changedOnlyInfo(selection, {
        base: options.changedOnly.base,
        checkedRoutes: targets.map(targetPath),
        skippedRoutes: 0,
      });
      console.log(`Changed-only: shared/unrecognised change — checking all ${before} route(s).`);
    } else {
      const wanted = new Set(selection.routes);
      const kept = targets.filter((target) => wanted.has(targetPath(target)));
      const originalKept = kept.length;
      const keptPaths = new Set(kept.map(targetPath));
      const baseUrl = config.baseUrl || args.url ||
        (targets.length && typeof targets[0] === 'string' ? new URL(targets[0]).origin : undefined);
      for (const route of selection.routes) {
        if (!keptPaths.has(route) && baseUrl) {
          kept.push(new URL(route, baseUrl.endsWith('/') ? baseUrl : baseUrl + '/').toString());
          keptPaths.add(route);
        }
      }
      if (kept.length === 0) {
        throw new Error(
          `Changed-only selected ${selection.routes.join(', ')} but no base URL is known to check them against. Pass a URL or set "baseUrl". Nothing was checked.`
        );
      }
      targets = kept;
      changedInfo = changedOnlyInfo(selection, {
        base: options.changedOnly.base,
        checkedRoutes: targets.map(targetPath),
        skippedRoutes: Math.max(0, before - originalKept),
      });
      console.log(
        `Changed-only: checking ${targets.length} affected route(s) (${selection.routes.join(', ')}); ` +
          'unchanged routes skipped.'
      );
    }
  }

  // ---- Start / wait (v1.7.0) ----
  // A start plan runs ONLY with the explicit --start confirm flag.
  // Without it, a local target that does not answer fails with the
  // plan printed — never a silent auto-start, never a false clean.
  let startedApp: StartedApp | undefined;
  const waitUrl =
    options.wait?.url ||
    options.start?.waitUrl ||
    startPlan?.waitUrl ||
    (targets.length && typeof targets[0] === 'string' ? targets[0] : undefined);
  const waitTimeout = options.wait?.timeoutMs || options.start?.timeoutMs || 60000;
  try {
    if (args.start) {
      if (!startPlan && !options.start) {
        throw new Error(
          '--start needs a start plan: pass --framework laravel|nextjs|django|rails|sveltekit|nuxt|astro|remix|solidstart|qwik|angular|ember|phoenix|generic, --start-command "<cmd>", ' +
            'or set config "start": { "command": "..." }.'
        );
      }
      const plan =
        startPlan ||
        FRAMEWORK_ADAPTERS.generic.startPlan(process.cwd(), { url: waitUrl });
      const command = options.start?.command || plan.command;
      console.log(
        `Starting app (--start confirmed): ${redactText(typeof command === 'string' ? command : command.join(' '))} ` +
          `(cwd: ${options.start?.cwd || plan.cwd}); waiting for ${redactText(waitUrl || plan.waitUrl)}…`
      );
      startedApp = await startApp(plan, {
        command,
        cwd: options.start?.cwd ? path.resolve(options.start.cwd) : undefined,
        env: options.start?.env,
        waitUrl,
        timeoutMs: waitTimeout,
        onOutput: (line) => console.log(line),
      });
      if (frameworkInfo) frameworkInfo.startedByShotVerdict = true;
      console.log('App is answering; checking…');
    } else if (options.wait?.url || args.waitUrl) {
      console.log(`Waiting for ${redactText(waitUrl as string)} to answer…`);
      await waitForUrl(waitUrl as string, {
        timeoutMs: waitTimeout,
        intervalMs: options.wait?.intervalMs,
      });
    } else if (frameworkName && waitUrl && /^https?:\/\/(localhost|127\.0\.0\.1)([:/]|$)/i.test(waitUrl)) {
      if (!(await urlAnswers(waitUrl))) {
        const planText = startPlan
          ? `Start plan (not run): ${startPlan.displayCommand}  ->  ${startPlan.url}\n` +
            `Re-run with --start to confirm starting it, or start the app yourself first.`
          : 'Start the app yourself first, or configure config "start" and re-run with --start.';
        throw new Error(
          `App at ${redactText(waitUrl)} is not answering, so nothing was checked (not clean).\n${planText}`
        );
      }
    }

    const result = await runChecks({
      targets,
      browser: options.browser,
      storybook: storybookInfo,
      viewports: options.viewports,
      themes: options.themes,
      ignoreSelectors: options.ignoreSelectors,
      severityOverrides: options.severityOverrides,
      expandPercent: options.expandPercent,
      fontScale: options.fontScales,
      proxy: options.proxy,
      securityProfile: options.securityProfile,
      securityOnly: options.securityOnly,
      sensitiveRoutes: options.sensitiveRoutes,
      ignoreRules: options.ignoreRules,
      networkPolicy: options.networkPolicy,
      scenarios: options.scenarios,
      stressScripts: options.stressScripts,
      reducedMotion: options.reducedMotion,
      plugins: options.plugins,
      workers: options.workers,
      renderWorkers: options.renderWorkers,
      reuseContexts: options.reuseContexts,
      cache: options.cache,
      timingBudgetMs: options.timingBudgetMs,
      storageState: options.storageState,
      framework: frameworkInfo,
      changedOnly: changedInfo,
      screenshotDir: options.screenshots ? path.join(outputDir, 'screenshots') : undefined,
    });

    return finishRun(result, {
      outputDir,
      baseline: options.baseline,
      writeBaseline: options.writeBaseline,
      sarif: options.sarif,
      failOn: options.failOn,
      incompleteAdvice: (count) =>
        `${count} render(s) INCOMPLETE: the loaded page looked like a ` +
        'block/error/intercept page, not the app, so it was not checked and is not clean. ' +
        'Check the URL, network/proxy (--proxy / HTTPS_PROXY) or access restrictions, then re-run.',
    });
  } finally {
    if (startedApp) {
      await startedApp.stop();
      console.log('Stopped the app started with --start.');
    }
  }
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: Error) => {
    console.error(`Error: ${redactText(err.message)}`);
    process.exitCode = 2;
  });
