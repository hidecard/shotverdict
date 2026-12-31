#!/usr/bin/env node
import * as path from 'path';
import { CLI_NAME, CONFIG_FILE, PRODUCT_NAME, VERSION } from './branding';
import { applyBaseline, loadBaselineFile, writeBaselineFile } from './baseline';
import { loadConfigFile, parseBrowserEngine, parseExpandPercent, parseFontScale, parseFailOn, parseMaxStories, parseNetworkPolicyName, parseReducedMotion, parseSecurityProfile, parseViewportFlag, resolveOptions } from './config';
import { runInit } from './init';
import { assertUrlAllowed } from './network';
import { runFlutterChecks } from './flutter';
import { runMcpServer } from './mcp';
import { runChecks } from './runner';
import { discoverStories } from './storybook';
import { terminalSummary, writeReport } from './report';
import { writeSarifFile } from './sarif';
import type { BrowserEngine, CheckTarget, NetworkPolicyName, RunResult, SecurityProfile, StorybookInfo, Theme, Viewport } from './types';

function help(): string {
  return `${PRODUCT_NAME} v${VERSION} — visual QA for AI-built apps.
Phone + desktop, light + dark. Evidence, not opinions.

Usage:
  ${CLI_NAME} check <url> [options]
  ${CLI_NAME} check [options]          (URL/routes from ${CONFIG_FILE})
  ${CLI_NAME} flutter <dir> [options]  Check Flutter golden screenshots +
                                       semantics exports in a directory
                                       (no browser, no Flutter SDK needed)
  ${CLI_NAME} doctor [--config <path>] Report Node/Playwright version and
                                       which browser engines (chromium,
                                       firefox, webkit) are installed and
                                       actually launch, with install fixes
  ${CLI_NAME} init [url] [--force]     Scaffold ${CONFIG_FILE} (with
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
                      100 = normal size, no extra renders. Findings
                      are tagged with the font scale. Combines with
                      --expand (both stresses render too)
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
  --no-screenshots    Skip annotated screenshot crops (faster)

Interactive scenarios (config only): "scenarios": [{ "name": "menu
open", "actions": [{ "type": "click", "selector": "#menu-button" },
{ "type": "hover", "selector": ".card" }, { "type": "fill",
"selector": "#search", "value": "shoes" }], "routes": ["/"] }] adds
labelled renders per route/story (viewport x theme, normal text)
with the actions applied before checks — open menus/modals, hover
and filled states. "routes" (substring/glob vs route URL or story
name) limits a scenario; without it, it applies everywhere and a
missing selector marks that render INCOMPLETE (exit 2), never a
silent base-state pass. Scenarios do not combine with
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

Checks (27): horizontal overflow, clipped text, text overflowing
button/card, WCAG AA contrast per theme, tap targets <44x44 on phone,
overlapping interactive elements, broken/stretched images, no visible
focus indicator when tabbing (focus-visible, warn), motion still
running under prefers-reduced-motion: reduce (--reduced-motion
renders, warn), tofu/missing
glyphs, line-height clipping and bidi-overflow (RTL text overflowing
its container, error) for complex scripts (Myanmar, Thai, Khmer, Lao,
Arabic, Devanagari, Ethiopic), console errors. Every finding carries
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

Outputs: terminal summary (incl. network inventory: request counts
by type/domain, first- vs third-party, status classes, failed
requests, captured on the first normal render per route),
<out>/report.html, <out>/evidence.json,
<out>/screenshots/*.png (annotated crops).

Exit codes: 0 = no findings at/above --fail-on level, 1 = findings found,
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
    "outputDir": "shotverdict-report"
  }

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
  fontScale?: number;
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
  screenshots: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { viewports: [], themes: [], ignoreSelectors: [], screenshots: true };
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
        args.fontScale = parseFontScale(next(), '--font-scale');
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
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--config' && rest[i + 1]) doctorConfig = rest[++i];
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
    return engines.chromium && engines.chromium.ok ? 0 : 2;
  }
  if (command === 'init') {
    let initUrl: string | undefined;
    let force = false;
    for (const arg of rest) {
      if (arg === '--force') force = true;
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
    const result = runInit(process.cwd(), { url: initUrl, force });
    for (const file of result.written) console.log(`Wrote ${file}`);
    for (const file of result.skipped) {
      console.log(`Kept existing ${file} (use --force to overwrite)`);
    }
    console.log(
      `Next: start your app, then run: ${CLI_NAME} check` +
        (initUrl ? ` ${initUrl}` : '') +
        `  (config: ${CONFIG_FILE})`
    );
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
  const options = resolveOptions(args.url, config, {
    viewports: args.viewports,
    themes: args.themes,
    ignoreSelectors: args.ignoreSelectors,
    expandPercent: args.expandPercent,
    fontScale: args.fontScale,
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
        `${discovery.info.source} at ${discovery.info.url}; checking ${discovery.info.storiesChecked}` +
        (discovery.info.truncated
          ? ` (capped by --max-stories ${options.maxStories}; the rest are NOT checked).`
          : '.')
    );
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
    fontScale: options.fontScale,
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
    screenshotDir: args.screenshots ? path.join(outputDir, 'screenshots') : undefined,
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
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: Error) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 2;
  });
