#!/usr/bin/env node
import * as path from 'path';
import { CLI_NAME, CONFIG_FILE, PRODUCT_NAME, VERSION } from './branding';
import { applyBaseline, loadBaselineFile, writeBaselineFile } from './baseline';
import { loadConfigFile, parseBrowserEngine, parseExpandPercent, parseFailOn, parseMaxStories, parseViewportFlag, resolveOptions } from './config';
import { runFlutterChecks } from './flutter';
import { runMcpServer } from './mcp';
import { runChecks } from './runner';
import { discoverStories } from './storybook';
import { terminalSummary, writeReport } from './report';
import { writeSarifFile } from './sarif';
import type { BrowserEngine, CheckTarget, RunResult, Scenario, StorybookInfo, Theme, Viewport } from './types';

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
  ${CLI_NAME} mcp [--config <path>]    MCP server over stdio for coding
                                       agents (tools: shotverdict_check,
                                       shotverdict_doctor)

Options:
  --config <path>     Config file (default: ./${CONFIG_FILE} if present)
  --out <dir>         Report directory (default: from config, else ./shotverdict-report)
  --viewport <spec>   Viewport WxH or name:WxH, repeatable (replaces defaults)
  --theme <theme>     light or dark, repeatable (replaces defaults)
  --ignore <selector> CSS selector subtree to exclude, repeatable
  --expand <percent>  Also render with visible text lengthened by this
                      percent (e.g. --expand 40 simulates longer
                      translations); findings are tagged as expansion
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
  --no-screenshots    Skip annotated screenshot crops (faster)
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

Checks: horizontal overflow, clipped text, text overflowing button/card,
WCAG AA contrast per theme, tap targets <44x44 on phone, overlapping
interactive elements, broken/stretched images, tofu/missing glyphs and
line-height clipping for complex scripts (Myanmar, Thai, Khmer, Lao,
Arabic, Devanagari, Ethiopic), console errors. Security checks (once
per route): missing/weak response headers (CSP, nosniff, Referrer-
Policy, framing, HSTS on https; warn), mixed content and insecure
forms (error), target=_blank without noopener, inline handlers /
javascript: URLs, cookie flags on https (warn). Flutter mode: tap
targets, tappable overlap, missing labels, estimated text overflow,
blank/near-blank goldens.

Outputs: terminal summary, <out>/report.html, <out>/evidence.json,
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
    "failOn": "error",
    "baseline": "shotverdict-baseline.json",
    "sarif": "shotverdict.sarif",
    "proxy": "http://host:3128",
    "browser": "chromium",
    "storybook": "http://localhost:6006",
    "maxStories": 50,
    "outputDir": "shotverdict-report"
  }
`;
}

interface CliArgs {
  url?: string;
  configPath?: string;
  out?: string;
  viewports: Viewport[];
  themes: Theme[];
  scenarios?: Scenario[];
  visualBaseline?: string;
  writeVisualBaseline?: string;
  ignoreSelectors: string[];
  expandPercent?: number;
  failOn?: 'error' | 'warn' | 'never';
  baseline?: string;
  writeBaseline?: string;
  sarif?: string;
  proxy?: string;
  browser?: BrowserEngine;
  storybook?: string;
  maxStories?: number;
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
      case '--no-screenshots':
        args.screenshots = false;
        break;
      case '--scenario': {
        const value = next();
        let parsed: Scenario[];
        try {
          parsed = JSON.parse(value);
        } catch {
          throw new Error(`Invalid --scenario "${value}": expected JSON array of scenarios.`);
        }
        if (!Array.isArray(parsed)) throw new Error(`--scenario must be a JSON array of scenario objects.`);
        args.scenarios = parsed;
        break;
      }
      case '--visual-baseline':
        args.visualBaseline = next();
        break;
      case '--write-visual-baseline':
        args.writeVisualBaseline = next();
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
    failOn: args.failOn,
    outputDir: args.out,
    baseline: args.baseline,
    writeBaseline: args.writeBaseline,
    sarif: args.sarif,
    proxy: args.proxy,
    browser: args.browser,
    storybook: args.storybook,
    maxStories: args.maxStories,
    scenarios: args.scenarios,
    visualBaseline: args.visualBaseline,
    writeVisualBaseline: args.writeVisualBaseline,
  });
  const outputDir = path.resolve(options.outputDir);

  let targets: Array<string | CheckTarget> = options.targets;
  let storybookInfo: StorybookInfo | undefined;
  if (options.storybook) {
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
    proxy: options.proxy,
    scenarios: options.scenarios,
    visualBaseline: options.visualBaseline,
    writeVisualBaseline: options.writeVisualBaseline,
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
