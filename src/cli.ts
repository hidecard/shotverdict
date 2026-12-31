#!/usr/bin/env node
import * as path from 'path';
import { CLI_NAME, CONFIG_FILE, PRODUCT_NAME, VERSION } from './branding';
import { applyBaseline, loadBaselineFile, writeBaselineFile } from './baseline';
import { loadConfigFile, parseExpandPercent, parseFailOn, parseViewportFlag, resolveOptions } from './config';
import { runMcpServer } from './mcp';
import { runChecks } from './runner';
import { terminalSummary, writeReport } from './report';
import { writeSarifFile } from './sarif';
import type { Theme, Viewport } from './types';

function help(): string {
  return `${PRODUCT_NAME} v${VERSION} — visual QA for AI-built apps.
Phone + desktop, light + dark. Evidence, not opinions.

Usage:
  ${CLI_NAME} check <url> [options]
  ${CLI_NAME} check [options]          (URL/routes from ${CONFIG_FILE})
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
  --no-screenshots    Skip annotated screenshot crops (faster)
  --help              Show this help
  --version           Show version

Checks: horizontal overflow, clipped text, text overflowing button/card,
WCAG AA contrast per theme, tap targets <44x44 on phone, overlapping
interactive elements, broken/stretched images, tofu/missing glyphs and
line-height clipping for complex scripts (Myanmar, Thai, Khmer, Lao,
Arabic, Devanagari, Ethiopic), console errors.

Outputs: terminal summary, <out>/report.html, <out>/evidence.json,
<out>/screenshots/*.png (annotated crops).

Exit codes: 0 = no findings at/above --fail-on level, 1 = findings found,
2 = usage or runtime error, including a render marked INCOMPLETE because
the loaded page looked like a block/error/intercept page, not the app
(no title, very few elements, tiny text) — never reported as clean.

Config (${CONFIG_FILE}):
  {
    "baseUrl": "http://localhost:3000",
    "routes": ["/", "/pricing"],
    "viewports": [{ "name": "phone", "width": 390, "height": 844 }],
    "themes": ["light", "dark"],
    "ignoreSelectors": [".marquee"],
    "severityOverrides": { "tap-target": "error", "console-error": "off" },
    "expandPercent": 40,
    "failOn": "error",
    "baseline": "shotverdict-baseline.json",
    "sarif": "shotverdict.sarif",
    "proxy": "http://host:3128",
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
  ignoreSelectors: string[];
  expandPercent?: number;
  failOn?: 'error' | 'warn' | 'never';
  baseline?: string;
  writeBaseline?: string;
  sarif?: string;
  proxy?: string;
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
  if (command !== 'check') {
    console.error(`Unknown command: ${command}\n\n${help()}`);
    return 2;
  }
  if (rest.includes('--help') || rest.includes('-h')) {
    console.log(help());
    return 0;
  }

  const args = parseArgs(rest);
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
  });
  const outputDir = path.resolve(options.outputDir);

  const result = await runChecks({
    targets: options.targets,
    viewports: options.viewports,
    themes: options.themes,
    ignoreSelectors: options.ignoreSelectors,
    severityOverrides: options.severityOverrides,
    expandPercent: options.expandPercent,
    proxy: options.proxy,
    screenshotDir: args.screenshots ? path.join(outputDir, 'screenshots') : undefined,
  });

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

  writeReport(result, outputDir, {
    baselineFile: options.baseline && !options.writeBaseline ? path.resolve(options.baseline) : undefined,
    wroteBaselineFile:
      options.writeBaseline && !cannotBaseline ? path.resolve(options.writeBaseline) : undefined,
    staleBaselineCount,
    sarifFile,
  });
  console.log(
    terminalSummary(result, outputDir, {
      baselineFile: options.baseline && !options.writeBaseline ? path.resolve(options.baseline) : undefined,
      wroteBaselineFile:
        options.writeBaseline && !cannotBaseline ? path.resolve(options.writeBaseline) : undefined,
      staleBaselineCount,
      sarifFile,
    })
  );

  if (incompleteRenders.length > 0) {
    console.error(
      `${incompleteRenders.length} render(s) INCOMPLETE: the loaded page looked like a ` +
        'block/error/intercept page, not the app, so it was not checked and is not clean. ' +
        'Check the URL, network/proxy (--proxy / HTTPS_PROXY) or access restrictions, then re-run.'
    );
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

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: Error) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 2;
  });
