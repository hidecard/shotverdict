import * as path from 'path';
import { applyBaseline, loadBaselineFile } from './baseline';
import { CLI_NAME, CONFIG_FILE, PRODUCT_NAME, VERSION } from './branding';
import { findConfigFile, loadConfigFile, parseBrowserEngine, parseFontScale, parseMaxStories, parseNetworkPolicyName, parseSecurityProfile, parseViewportFlag, resolveOptions } from './config';
import { assertUrlAllowed } from './network';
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
      'overlap, broken/stretched images, no visible focus indicator when tabbing (focus-visible), ' +
      'tofu glyphs, line-height clipping and console errors, plus ' +
      'once-per-route PASSIVE security checks (response headers incl. Permissions-Policy/COOP/CORP, ' +
      'mixed content, insecure forms, target=_blank without noopener, inline handlers/javascript: URLs, ' +
      'cookie flags, SRI on external script/stylesheet, Cache-Control on sensitive routes). ' +
      'Passive only — not a pentest: no endpoint probing, auth testing or SQLi/XSS execution. ' +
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
                properties: { name: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' } },
                required: ['name', 'width', 'height'],
              },
            ],
          },
        },
        themes: { type: 'array', items: { type: 'string', enum: ['light', 'dark'] }, description: 'Default ["light","dark"].' },
        expand: { type: 'number', description: 'Also render with visible text lengthened by this percent (e.g. 40 simulates longer translations). 0/omitted disables.' },
        fontScale: { type: 'number', description: 'Also render with the root font-size scaled to this percent (100-300, e.g. 130 simulates a user who raised their browser font size; rem/em layout grows, px text does not). 100/omitted disables the extra renders. Combines with expand.' },
        ignoreSelectors: { type: 'array', items: { type: 'string' }, description: 'CSS selectors whose subtrees are excluded (intentional design).' },
        configPath: { type: 'string', description: `Path to ${CONFIG_FILE}. Default: ./${CONFIG_FILE} if present.` },
        baseline: { type: 'string', description: 'Baseline file path. Known findings are reported as baselined; only new findings fail the verdict.' },
        sarif: { type: 'string', description: 'Also write SARIF 2.1.0 results to this path.' },
        proxy: { type: 'string', description: 'Browser proxy URL, e.g. http://host:3128 or socks5://host:1080. Precedence: this > config "proxy" > HTTPS_PROXY > HTTP_PROXY. localhost/127.0.0.1 and NO_PROXY hosts bypass it.' },
        browser: { type: 'string', enum: ['chromium', 'firefox', 'webkit'], description: 'Browser engine to render with. Default chromium. The engine must be installed (npx playwright install <engine>; on Linux --with-deps). shotverdict_doctor reports which engines launch.' },
        storybook: { type: 'string', description: 'Storybook base URL, e.g. http://localhost:6006. Discovers stories from index.json (Storybook 7+, stories.json fallback for v6) and checks each story iframe; route names are story title/name. Do not combine with url.' },
        maxStories: { type: 'number', description: 'Cap stories checked in Storybook mode. Default 50. Truncation is reported in the result, never silent.' },
        securityProfile: { type: 'string', enum: ['relaxed', 'balanced', 'strict', 'owasp-baseline'], description: 'Passive-security severity profile. relaxed=headers info/HSTS off, balanced=default, strict=headers/cookies/SRI/cache error, owasp-baseline=strict+weak-value rules. Default from config security.profile or balanced.' },
        securityOnly: { type: 'boolean', description: 'Only passive security checks, one render per route (no layout/focus/console).' },
        networkPolicy: { type: 'string', enum: ['public-only', 'allow-private'], description: 'SSRF guard: public-only refuses localhost/private/link-local targets; allow-private (default) allows local dev. Cloud metadata hosts are always blocked unless config network.allowedHosts lists them.' },
        outDir: { type: 'string', description: 'Report directory for report.html/evidence.json/screenshots. Default shotverdict-report.' },
        screenshots: { type: 'boolean', description: 'Write annotated screenshot crops (default true).' },
      },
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
      return { name: item.name, width: Number(item.width), height: Number(item.height) };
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
  const fontScale =
    args.fontScale === undefined ? undefined : parseFontScale(args.fontScale, '"fontScale"');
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
    fontScale,
    outputDir: stringArg(args, 'outDir'),
    baseline: stringArg(args, 'baseline'),
    sarif: stringArg(args, 'sarif'),
    proxy: stringArg(args, 'proxy'),
    browser: browserArg === undefined ? undefined : parseBrowserEngine(browserArg, '"browser"'),
    storybook: storybookArg,
    maxStories:
      args.maxStories === undefined ? undefined : parseMaxStories(args.maxStories, '"maxStories"'),
    securityProfile:
      args.securityProfile === undefined
        ? undefined
        : parseSecurityProfile(args.securityProfile, '"securityProfile"'),
    securityOnly: args.securityOnly === undefined ? undefined : Boolean(args.securityOnly),
    networkPolicy:
      args.networkPolicy === undefined
        ? undefined
        : parseNetworkPolicyName(args.networkPolicy, '"networkPolicy"'),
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
    securityProfile: result.securityProfile,
    securityOnly: result.securityOnly,
    networkPolicy: result.networkPolicy,
    externalResources: result.externalResources,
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
      ...(f.fontScale ? { fontScale: f.fontScale } : {}),
      selector: f.selector,
      ...(f.confidence ? { confidence: f.confidence } : {}),
      ...(f.source ? { source: f.source } : {}),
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
      if (name !== 'shotverdict_check' && name !== 'shotverdict_doctor') {
        return respond(toolResult({ error: `Unknown tool: ${String(name)}` }, true));
      }
      try {
        const payload =
          name === 'shotverdict_check'
            ? await mcpCheck(args, defaultConfigPath)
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

