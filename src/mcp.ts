import * as path from 'path';
import { applyBaseline, loadBaselineFile } from './baseline';
import { CLI_NAME, CONFIG_FILE, PRODUCT_NAME, VERSION } from './branding';
import { findConfigFile, loadConfigFile, parseBrowserEngine, parseMaxStories, parseViewportFlag, resolveOptions } from './config';
import { resolveProxy } from './proxy';
import { writeReport } from './report';
import { engineStatuses, runChecks } from './runner';
import { discoverStories } from './storybook';
import { writeSarifFile } from './sarif';
import type { CheckTarget, ShotVerdictConfig, StorybookInfo, Theme, Viewport } from './types';

/**
 * MCP server over stdio (`shotverdict mcp`), implemented directly on
 * newline-delimited JSON-RPC 2.0 — no extra dependency. stdout carries
 * protocol messages only; anything human-readable goes to stderr.
 *
 * Tools:
 * - shotverdict_check: run the visual QA checks, return findings +
 *   evidence paths (report.html / evidence.json / annotated crops).
 * - shotverdict_doctor: node / playwright / browser engines (chromium,
 *   firefox, webkit: installed + actually launches) / config status.
 *
 * Requests are handled one at a time, in arrival order, so a long check
 * delays later requests (including ping) until it finishes.
 */

const SUPPORTED_PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18'];
const DEFAULT_PROTOCOL = '2025-03-26';

export const MCP_TOOLS = [
  {
    name: 'shotverdict_check',
    description:
      'Run ShotVerdict visual QA on a running web app: renders phone (390x844) + desktop (1280x800) ' +
      'in light + dark, checks overflow, clipped/overflowing text, WCAG AA contrast, tap targets, ' +
      'overlap, broken/stretched images, tofu glyphs, line-height clipping and console errors, plus ' +
      'once-per-route security checks (response headers, mixed content, insecure forms, ' +
      'target=_blank without noopener, inline handlers/javascript: URLs, cookie flags). ' +
      'Returns a findings summary with selectors, measured values, fix hints and evidence file paths. ' +
      'Verdict "incomplete" means a render loaded a block/error/intercept page instead of the app ' +
      '(no title, very few elements, tiny text) and was not checked — never treat it as clean; ' +
      'fix reachability/proxy and re-call. ' +
      'Fix every error-severity finding, then call again until verdict is "pass".',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Base URL of the running app, e.g. http://localhost:3000. Optional if configPath/config provides baseUrl+routes.' },
        routes: { type: 'array', items: { type: 'string' }, description: 'Routes to check, paths like "/pricing" resolved against url (or absolute URLs). Overrides config routes.' },
        viewports: {
          type: 'array',
          description: 'Viewports to render. Each item is "phone:390x844" / "390x844" or {name,width,height}. Default phone+desktop.',
          items: {
            anyOf: [
              { type: 'string' },
              {
                type: 'object',
                properties: { name: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' }, orientation: { type: 'string', enum: ['portrait', 'landscape'] } },
                required: ['name', 'width', 'height'],
              },
            ],
          },
        },
        themes: { type: 'array', items: { type: 'string', enum: ['light', 'dark'] }, description: 'Default ["light","dark"].' },
        expand: { type: 'number', description: 'Also render with visible text lengthened by this percent (e.g. 40 simulates longer translations). 0/omitted disables.' },
        ignoreSelectors: { type: 'array', items: { type: 'string' }, description: 'CSS selectors whose subtrees are excluded (intentional design).' },
        configPath: { type: 'string', description: `Path to ${CONFIG_FILE}. Default: ./${CONFIG_FILE} if present.` },
        baseline: { type: 'string', description: 'Baseline file path. Known findings are reported as baselined; only new findings fail the verdict.' },
        sarif: { type: 'string', description: 'Also write SARIF 2.1.0 results to this path.' },
        proxy: { type: 'string', description: 'Browser proxy URL, e.g. http://host:3128 or socks5://host:1080. Precedence: this > config "proxy" > HTTPS_PROXY > HTTP_PROXY. localhost/127.0.0.1 and NO_PROXY hosts bypass it.' },
        browser: { type: 'string', enum: ['chromium', 'firefox', 'webkit'], description: 'Browser engine to render with. Default chromium. The engine must be installed (npx playwright install <engine>; on Linux --with-deps). shotverdict_doctor reports which engines launch.' },
        storybook: { type: 'string', description: 'Storybook base URL, e.g. http://localhost:6006. Discovers stories from index.json (Storybook 7+, stories.json fallback for v6) and checks each story iframe; route names are story title/name. Do not combine with url.' },
        maxStories: { type: 'number', description: 'Cap stories checked in Storybook mode. Default 50. Truncation is reported in the result, never silent.' },
        outDir: { type: 'string', description: 'Report directory for report.html/evidence.json/screenshots. Default shotverdict-report.' },
        screenshots: { type: 'boolean', description: 'Write annotated screenshot crops (default true).' },
      },
    },
  },
  {
    name: 'shotverdict_analyze',
    description:
      'AI-assisted error analysis for fix suggestions. Takes evidence.json findings (or a findings array) and ' +
      'returns structured analysis per finding: likely root cause, suggested code changes, affected files pattern, ' +
      'and verification steps. Designed for AI coding agents — pass findings, get fix recommendations, apply the ' +
      'code change, then re-run shotverdict_check to verify. Does NOT modify any source code itself.',
    inputSchema: {
      type: 'object',
      properties: {
        findings: {
          type: 'array',
          description: 'ShotVerdict findings array (from evidence.json). Each item needs check, selector, message, measured, fixHint, route, viewport, theme.',
          items: {
            type: 'object',
            properties: {
              check: { type: 'string' },
              severity: { type: 'string' },
              selector: { type: 'string' },
              message: { type: 'string' },
              measured: { type: 'object' },
              fixHint: { type: 'string' },
              route: { type: 'string' },
              viewport: { type: 'object' },
              theme: { type: 'string' },
              screenshot: { type: 'string' },
            },
            required: ['check', 'selector', 'message'],
          },
        },
        projectType: {
          type: 'string',
          enum: ['web', 'flutter', 'react', 'vue', 'svelte', 'angular', 'html'],
          description: 'Project type to tailor fix suggestions (CSS/HTML vs Flutter/Dart). Default web.',
        },
      },
      required: ['findings'],
    },
  },
  {
    name: 'shotverdict_doctor',
    description:
      'Check the ShotVerdict installation: Node and Playwright versions, every browser engine ' +
      '(chromium, firefox, webkit — installed, and actually launched to prove it runs, with the ' +
      'exact install command when one cannot), whether a config file is found, and the ShotVerdict version. ' +
      'Call this first if shotverdict_check fails to run.',
    inputSchema: {
      type: 'object',
      properties: {
        configPath: { type: 'string', description: `Path to ${CONFIG_FILE} to look for. Default: ./${CONFIG_FILE}.` },
      },
    },
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringArg(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new Error(`"${key}" must be a string.`);
  return value;
}

function stringArrayArg(args: Record<string, unknown>, key: string): string[] | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw new Error(`"${key}" must be an array of strings.`);
  }
  return value as string[];
}

function parseViewportsArg(args: Record<string, unknown>): Viewport[] | undefined {
  const value = args.viewports;
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error('"viewports" must be an array.');
  return value.map((item) => {
    if (typeof item === 'string') return parseViewportFlag(item);
    if (
      isRecord(item) &&
      typeof item.name === 'string' &&
      Number(item.width) > 0 &&
      Number(item.height) > 0
    ) {
      return {
        name: item.name,
        width: Number(item.width),
        height: Number(item.height),
        orientation: item.orientation === 'portrait' || item.orientation === 'landscape' ? item.orientation : undefined,
      };
    }
    throw new Error(`Invalid viewport ${JSON.stringify(item)}: use "name:WxH" or {name,width,height}.`);
  });
}

const MAX_FINDINGS_RETURNED = 100;

export async function mcpCheck(args: Record<string, unknown>, defaultConfigPath?: string): Promise<Record<string, unknown>> {
  const configPath = stringArg(args, 'configPath') || defaultConfigPath;
  const config: ShotVerdictConfig = { ...loadConfigFile(configPath) };
  const routes = stringArrayArg(args, 'routes');
  if (routes && routes.length > 0) config.routes = routes;

  let url = stringArg(args, 'url');
  if (url && !/^https?:\/\//i.test(url)) url = 'http://' + url;
  const themes = stringArrayArg(args, 'themes') as Theme[] | undefined;
  const expand = args.expand === undefined ? undefined : Number(args.expand);
  if (expand !== undefined && !Number.isFinite(expand)) throw new Error('"expand" must be a number (percent).');
  const screenshots = args.screenshots === undefined ? true : Boolean(args.screenshots);
  const storybookArg = stringArg(args, 'storybook');
  if (storybookArg && url) {
    throw new Error('Pass either "url" or "storybook", not both. Storybook mode discovers its own story URLs.');
  }
  const browserArg = stringArg(args, 'browser');

  const options = resolveOptions(url, config, {
    viewports: parseViewportsArg(args) || [],
    themes: themes || [],
    ignoreSelectors: stringArrayArg(args, 'ignoreSelectors') || [],
    expandPercent: expand,
    outputDir: stringArg(args, 'outDir'),
    baseline: stringArg(args, 'baseline'),
    sarif: stringArg(args, 'sarif'),
    proxy: stringArg(args, 'proxy'),
    browser: browserArg === undefined ? undefined : parseBrowserEngine(browserArg, '"browser"'),
    storybook: storybookArg,
    maxStories:
      args.maxStories === undefined ? undefined : parseMaxStories(args.maxStories, '"maxStories"'),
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
    screenshotDir: screenshots ? path.join(outputDir, 'screenshots') : undefined,
  });

  let baselineInfo: Record<string, unknown> | undefined;
  if (options.baseline) {
    const outcome = applyBaseline(result.findings, loadBaselineFile(options.baseline));
    baselineInfo = {
      file: path.resolve(options.baseline),
      newFindings: outcome.newFindings.length,
      baselinedFindings: outcome.baselinedFindings.length,
      staleEntries: outcome.staleCount,
    };
  }
  const sarifPath = options.sarif ? writeSarifFile(result, options.sarif) : undefined;
  const { htmlPath, jsonPath } = writeReport(result, outputDir, {
    baselineFile: options.baseline ? path.resolve(options.baseline) : undefined,
    staleBaselineCount: baselineInfo ? Number(baselineInfo.staleEntries) : undefined,
    sarifFile: sarifPath,
  });

  const loadErrors = result.renders
    .filter((r) => r.loadError)
    .map((r) => ({ route: r.route, viewport: r.viewport.name, theme: r.theme, error: r.loadError }));
  const incompleteRenders = result.renders
    .filter((r) => r.incomplete)
    .map((r) => ({ route: r.route, viewport: r.viewport.name, theme: r.theme, reason: r.incomplete }));
  const newFindings = result.findings.filter((f) => !f.baselined);
  const newErrors = newFindings.filter((f) => f.severity === 'error').length;
  const newWarnings = newFindings.filter((f) => f.severity === 'warn').length;
  const verdict =
    incompleteRenders.length > 0
      ? 'incomplete'
      : loadErrors.length === result.renders.length && result.renders.length > 0
        ? 'error'
        : newErrors > 0
          ? 'fail'
          : loadErrors.length > 0
            ? 'incomplete'
            : 'pass';

  const shown = [...newFindings, ...result.findings.filter((f) => f.baselined)].slice(0, MAX_FINDINGS_RETURNED);
  return {
    verdict,
    target: result.target,
    browser: result.browser,
    ...(storybookInfo ? { storybook: storybookInfo } : {}),
    summary: result.summary,
    newErrors,
    newWarnings,
    ...(baselineInfo ? { baseline: baselineInfo } : {}),
    loadErrors,
    incompleteRenders,
    findings: shown.map((f) => ({
      check: f.check,
      severity: f.severity,
      route: f.route,
      ...(f.routeName ? { routeName: f.routeName } : {}),
      viewport: f.viewport,
      theme: f.theme,
      ...(f.expansionPercent ? { expansionPercent: f.expansionPercent } : {}),
      selector: f.selector,
      message: f.message,
      measured: f.measured,
      fixHint: f.fixHint,
      ...(f.baselined !== undefined ? { baselined: f.baselined } : {}),
      ...(f.screenshot ? { screenshot: path.join(outputDir, f.screenshot) } : {}),
    })),
    ...(result.findings.length > shown.length
      ? { findingsTruncated: result.findings.length - shown.length, note: 'Full list in evidence.json.' }
      : {}),
    evidence: {
      reportHtml: htmlPath,
      evidenceJson: jsonPath,
      screenshotsDir: screenshots ? path.join(outputDir, 'screenshots') : null,
      ...(sarifPath ? { sarif: sarifPath } : {}),
    },
  };
}

/**
 * AI-assisted error analysis: given findings, returns per-finding root-cause
 * analysis and suggested code changes. Does NOT modify source code — the
 * AI coding agent applies changes and re-runs shotverdict_check to verify.
 */
export async function mcpAnalyze(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const findingsArg = args.findings;
  if (!Array.isArray(findingsArg)) {
    throw new Error('"findings" must be an array of ShotVerdict finding objects.');
  }
  const projectType = (args.projectType === 'flutter' ? 'flutter' : 'web');

  const analysis = findingsArg.map((f: Record<string, unknown>) => {
    const check = String(f.check || '');
    const selector = String(f.selector || '');
    const message = String(f.message || '');
    const fixHint = String(f.fixHint || '');
    const measured = (f.measured && typeof f.measured === 'object' ? f.measured : {}) as Record<string, unknown>;
    const route = String(f.route || '');
    const theme = String(f.theme || '');
    const viewport = f.viewport && typeof f.viewport === 'object' ? f.viewport : {};

    const rootCause = analyzeRootCause(check, selector, message, measured, projectType);
    const suggestedFix = suggestFix(check, selector, message, measured, fixHint, projectType);
    const files = suggestFiles(check, selector, route, projectType);
    const verify = `Re-run: shotverdict check ${route || '<url>'} --viewport ${(viewport as any).width || 390}x${(viewport as any).height || 844} --theme ${theme || 'light'}`;

    return {
      finding: { check, selector, message, route, theme, viewport, severity: f.severity },
      rootCause,
      suggestedFix,
      suggestedFiles: files,
      verification: verify,
      evidenceScreenshot: f.screenshot || null,
    };
  });

  const byCheck = analysis.reduce((acc: Record<string, number>, a: any) => {
    acc[a.finding.check] = (acc[a.finding.check] || 0) + 1;
    return acc;
  }, {});

  return {
    projectType,
    totalFindings: analysis.length,
    byCheck,
    analysis,
    summary: 'Apply suggestedFix per finding, then re-run shotverdict_check to verify all errors are resolved.',
  };
}

function analyzeRootCause(
  check: string,
  selector: string,
  message: string,
  measured: Record<string, unknown>,
  projectType: string
): string {
  switch (check) {
    case 'horizontal-overflow':
      return `Element ${selector} extends beyond the viewport (${measured.overflowPx}px overflow). Likely a fixed width, 100vw including scrollbar, negative margin, or un-wrapped long content.`;
    case 'text-clipped':
      return `Text in ${selector} is cut off by overflow:hidden with fixed height. Content needs ${measured.scrollHeight}px but container shows ${measured.clientHeight}px.`;
    case 'text-overflow':
      return `Text "${String(measured.text || '')}" does not fit its container ${selector}. Needs ${measured.scrollWidth}x${measured.scrollHeight}px, box is ${measured.clientWidth}x${measured.clientHeight}px.`;
    case 'contrast':
      return `Text in ${selector} has contrast ${measured.contrastRatio}:1, below WCAG AA ${measured.requiredRatio}:1. Foreground ${measured.foreground} on background ${measured.background}.`;
    case 'tap-target':
      return `Tap target ${selector} is ${measured.widthPx}x${measured.heightPx}px, below 44x44px minimum. Needs more padding.`;
    case 'overlap':
      return `Interactive elements ${selector} and ${measured.otherSelector} overlap by ${measured.overlapWidthPx}x${measured.overlapHeightPx}px.`;
    case 'broken-image':
      return `Image ${selector} failed to load: src may be wrong or file missing.`;
    case 'stretched-image':
      return `Image ${selector} is stretched by ${measured.distortionPercent}% (natural ${measured.naturalWidth}x${measured.naturalHeight}, rendered ${measured.renderedWidth}x${measured.renderedHeight}).`;
    case 'tofu-glyph':
      return `${measured.missingCount} complex-script character(s) in ${selector} render as tofu boxes — no font in the stack covers U+${(measured.missingChars as string || '').split(' ')[0] || 'unknown'}.`;
    case 'line-clipping':
      return `Stacked-mark text in ${selector} needs ${measured.inkHeightPx}px but line-height is ${measured.lineHeightPx}px. Marks above/below baseline get clipped.`;
    case 'console-error':
      return `Console error during page load: ${message}. Often a broken script or missing asset.`;
    case 'missing-label':
      return `Tappable element ${selector} has no accessible label for assistive technology.`;
    case 'blank-image':
      return `Flutter golden ${selector} is blank or near-blank — screen rendered nothing.`;
    case 'zawgyi-encoding':
      return `Text in ${selector} uses Zawgyi encoding (private-use area) instead of Unicode Myanmar. Convert to Unicode.`;
    case 'font-fallback':
      return `Complex-script text in ${selector} falls back to a different font — specified font may not cover Myanmar glyphs.`;
    case 'keyboard-navigation':
      return `Element ${selector} is not reachable via keyboard (tabindex=-1, disabled, or aria-hidden).`;
    case 'focus-visibility':
      return `Element ${selector} has no visible focus indicator for keyboard users.`;
    case 'heading-structure':
      return `Heading levels skip in the document outline (e.g. H1 → H4 without H2/H3 in between).`;
    case 'aria-attributes':
      return `Element ${selector} has invalid ARIA role or unresolvable aria-labelledby/aria-describedby references.`;
    case 'screen-reader':
      return `Element ${selector} lacks an accessible name (alt text, label, or aria-label) for screen readers.`;
    case 'visual-diff':
      return `Visual regression detected: ${measured.pixelDiffPercent}% of pixels differ from baseline (SSIM ${measured.ssim}). The rendered page changed structurally.`;
    case 'pixel-difference':
      return `Pixel-level difference detected vs baseline screenshot.`;
    default:
      return message;
  }
}

function suggestFix(
  check: string,
  selector: string,
  message: string,
  measured: Record<string, unknown>,
  fixHint: string,
  projectType: string
): string {
  const css = projectType === 'flutter'
    ? `Adjust the Flutter widget tree (padding, constraints, textStyle, Semantics) for ${selector}.`
    : `Edit the CSS/HTML for ${selector}.`;

  switch (check) {
    case 'horizontal-overflow':
      return `${css} Add max-width: 100% to ${selector}, or overflow-x: hidden on a container, or replace 100vw with 100%. ${fixHint}`;
    case 'text-clipped':
      return `${css} Remove fixed height from ${selector}, increase line-height, or allow text to wrap. ${fixHint}`;
    case 'text-overflow':
      return `${css} Let text wrap (remove white-space: nowrap / fixed width), shrink font, or shorten text. ${fixHint}`;
    case 'contrast':
      return `${css} Darken foreground or lighten background for ${selector} until contrast reaches ${measured.requiredRatio}:1. Check both light and dark themes. ${fixHint}`;
    case 'tap-target':
      return `${css} Add padding to ${selector} until hit area is at least 44x44px. ${fixHint}`;
    case 'overlap':
      return `${css} Add margin/gap between ${selector} and ${measured.otherSelector}, or mark intentional overlay in ignoreSelectors. ${fixHint}`;
    case 'broken-image':
      return `Fix the src path for image ${selector}, verify the file is deployed, or remove the img. ${fixHint}`;
    case 'stretched-image':
      return `${css} Set height: auto on ${selector} (or width: auto), or use object-fit: cover. ${fixHint}`;
    case 'tofu-glyph':
      return `Add a Myanmar-capable webfont (Padauk / Noto Sans Myanmar) to the font stack before system fallbacks. Verify it loads. ${fixHint}`;
    case 'line-clipping':
      return `${css} Set line-height: 1.6-1.8 on ${selector} for complex-script text. Avoid overflow: hidden on the text container. ${fixHint}`;
    case 'console-error':
      return `Open browser console, fix the JavaScript error or missing asset reported in: ${message}.`;
    case 'missing-label':
      return `Add aria-label, aria-labelledby, or associate a <label> with the tappable element ${selector}.`;
    case 'blank-image':
      return 'Check the Flutter golden export — ensure the screen renders content and the PNG is not blank.';
    case 'zawgyi-encoding':
      return 'Convert Zawgyi-encoded text to Unicode Myanmar (e.g. with zawgyi-to-unicode library). Use a Unicode font (Padauk, Noto Sans Myanmar).';
    case 'font-fallback':
      return `Add a Myanmar-capable font (Padauk / Noto Sans Myanmar) to the top of the font stack for ${selector}. Use font-display: swap.`;
    case 'keyboard-navigation':
      return `Remove tabindex="-1" from ${selector} or ensure it is keyboard-operable through another focusable element.`;
    case 'focus-visibility':
      return `Add :focus-visible styles with visible outline or box-shadow to ${selector}.`;
    case 'heading-structure':
      return 'Reorder headings to follow H1→H2→H3… without skipping levels. Ensure exactly one H1 per page.';
    case 'aria-attributes':
      return `Fix ARIA role value on ${selector} and ensure aria-labelledby/aria-describedby reference existing element IDs.`;
    case 'screen-reader':
      return `Add alt text to image ${selector}, or associate form input with <label>/aria-label/aria-labelledby.`;
    case 'visual-diff':
      return `Review baseline vs current screenshot. If intentional, refresh baseline: shotverdict check <url> --write-visual-baseline <dir>. Otherwise fix the CSS/HTML change causing ${measured.pixelDiffPercent}% pixel difference.`;
    case 'pixel-difference':
      return `Review the pixel diff vs baseline. Fix the CSS/layout change causing the difference.`;
    default:
      return fixHint || 'Review the finding and apply the appropriate fix.';
  }
}

function suggestFiles(
  check: string,
  selector: string,
  route: string,
  projectType: string
): string[] {
  const files: string[] = [];
  if (projectType === 'flutter') {
    files.push('lib/ (Dart widgets matching the selector)');
    files.push('pubspec.yaml (fonts)');
  } else {
    files.push('src/**.css or styles/ (component styles)');
    files.push('src/**.{jsx,tsx,html,vue,svelte} (component markup)');
  }
  if (check === 'tofu-glyph' || check === 'font-fallback') {
    files.push('public/fonts/ or assets/fonts/ (font files)');
    files.push('tailwind.config.js or css font-family declarations');
  }
  if (check === 'contrast' || check === 'tap-target' || check === 'text-overflow') {
    files.push('globals.css or theme.css (design tokens)');
  }
  return files;
}

function playwrightVersion(): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return (require('playwright/package.json') as { version: string }).version;
  } catch {
    return null;
  }
}

export async function mcpDoctor(args: Record<string, unknown>, defaultConfigPath?: string): Promise<Record<string, unknown>> {
  const configPath = stringArg(args, 'configPath') || defaultConfigPath;
  const found = findConfigFile(configPath);
  let configInfo: Record<string, unknown> = { found: false, path: found || null };
  if (found) {
    try {
      const config = loadConfigFile(configPath);
      configInfo = {
        found: true,
        path: found,
        valid: true,
        baseUrl: config.baseUrl || null,
        routes: config.routes || null,
        baseline: config.baseline || null,
        sarif: config.sarif || null,
        browser: config.browser || null,
        storybook: config.storybook || null,
      };
    } catch (err) {
      configInfo = { found: true, path: found, valid: false, error: (err as Error).message };
    }
  }

  // Every engine is actually launched: "downloaded" is not proof it
  // runs (WebKit without its OS libraries downloads fine and fails).
  const engines: Record<string, Record<string, unknown>> = {};
  for (const status of await engineStatuses()) {
    engines[status.engine] = {
      installed: status.installed,
      ok: status.ok,
      ...(status.version ? { version: status.version } : {}),
      ...(status.executablePath ? { executablePath: status.executablePath } : {}),
      ...(status.error ? { error: status.error } : {}),
      installCommand: status.installCommand,
      ...(status.ok ? {} : { fix: status.installCommand }),
    };
  }
  const chromiumInfo = engines.chromium;

  // Effective proxy server only — credentials are never reported.
  let proxyServer: string | null = null;
  try {
    const configProxy = found ? loadConfigFile(configPath).proxy : undefined;
    proxyServer = resolveProxy(undefined, configProxy)?.server ?? null;
  } catch {
    proxyServer = null;
  }

  return {
    tool: PRODUCT_NAME,
    version: VERSION,
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    playwright: playwrightVersion(),
    chromium: chromiumInfo,
    engines,
    proxy: proxyServer,
    config: configInfo,
    cwd: process.cwd(),
  };
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function toolResult(payload: Record<string, unknown>, isError = false): Record<string, unknown> {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    ...(isError ? { isError: true } : {}),
  };
}

/** Handle one parsed JSON-RPC message. Returns the response, or null for notifications. */
export async function handleMcpMessage(
  message: JsonRpcRequest,
  defaultConfigPath?: string
): Promise<Record<string, unknown> | null> {
  const isNotification = message.id === undefined;
  const respond = (result: Record<string, unknown>): Record<string, unknown> | null =>
    isNotification ? null : { jsonrpc: '2.0', id: message.id, result };
  const fail = (code: number, text: string): Record<string, unknown> | null =>
    isNotification ? null : { jsonrpc: '2.0', id: message.id, error: { code, message: text } };

  switch (message.method) {
    case 'initialize': {
      const requested = isRecord(message.params) ? message.params.protocolVersion : undefined;
      return respond({
        protocolVersion:
          typeof requested === 'string' && SUPPORTED_PROTOCOLS.includes(requested)
            ? requested
            : DEFAULT_PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: CLI_NAME, title: PRODUCT_NAME, version: VERSION },
        instructions:
          'Call shotverdict_check with the URL of the running app before claiming UI work is done. ' +
          'Fix every error-severity finding and re-check until verdict is "pass". ' +
          'Use shotverdict_doctor if checks cannot run.',
      });
    }
    case 'ping':
      return respond({});
    case 'tools/list':
      return respond({ tools: MCP_TOOLS });
    case 'tools/call': {
      const params = isRecord(message.params) ? message.params : {};
      const name = params.name;
      const args = isRecord(params.arguments) ? params.arguments : {};
      if (name !== 'shotverdict_check' && name !== 'shotverdict_analyze' && name !== 'shotverdict_doctor') {
        return respond(toolResult({ error: `Unknown tool: ${String(name)}` }, true));
      }
      try {
        const payload =
          name === 'shotverdict_check'
            ? await mcpCheck(args, defaultConfigPath)
            : name === 'shotverdict_analyze'
              ? await mcpAnalyze(args)
              : await mcpDoctor(args, defaultConfigPath);
        return respond(toolResult(payload));
      } catch (err) {
        return respond(toolResult({ error: (err as Error).message }, true));
      }
    }
    default:
      if (typeof message.method === 'string' && message.method.startsWith('notifications/')) {
        return null;
      }
      return fail(-32601, `Method not found: ${String(message.method)}`);
  }
}

/** Run the stdio MCP server until stdin closes. */
export function runMcpServer(defaultConfigPath?: string): Promise<void> {
  process.stderr.write(`${PRODUCT_NAME} MCP server v${VERSION} (stdio). Tools: shotverdict_check, shotverdict_doctor.\n`);
  return new Promise((resolve) => {
    let buffer = '';
    let queue: Promise<void> = Promise.resolve();
    const send = (payload: Record<string, unknown>): void => {
      process.stdout.write(JSON.stringify(payload) + '\n');
    };
    const enqueue = (line: string): void => {
      queue = queue.then(async () => {
        let message: JsonRpcRequest;
        try {
          message = JSON.parse(line) as JsonRpcRequest;
        } catch {
          send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: expected one JSON-RPC message per line.' } });
          return;
        }
        try {
          const response = await handleMcpMessage(message, defaultConfigPath);
          if (response) send(response);
        } catch (err) {
          if (message.id !== undefined) {
            send({ jsonrpc: '2.0', id: message.id, error: { code: -32603, message: (err as Error).message } });
          }
        }
      });
    };
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk: string) => {
      buffer += chunk;
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line) enqueue(line);
        newline = buffer.indexOf('\n');
      }
    });
    process.stdin.on('end', () => {
      const rest = buffer.trim();
      if (rest) enqueue(rest);
      void queue.then(resolve);
    });
  });
}

