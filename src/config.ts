import * as fs from 'fs';
import * as path from 'path';
import { CONFIG_FILE, DEFAULT_REPORT_DIR } from './branding';
import { resolveProxy } from './proxy';
import type { ProxyInput, ProxySettings } from './proxy';
import { parseNetworkPolicyName, resolveNetworkPolicy } from './network';
import type { ResolvedNetworkPolicy } from './network';
import { parseFrameworkName } from './framework';
import type {
  BrowserEngine,
  FrameworkName,
  IgnoreRule,
  NetworkPolicyName,
  Scenario,
  ScenarioAction,
  SecurityProfile,
  ShotVerdictConfig,
  Theme,
  Viewport,
} from './types';
import { BROWSER_ENGINES, SECURITY_PROFILES } from './types';

export { parseNetworkPolicyName };
import { DEFAULT_MAX_STORIES, storybookBaseUrl } from './storybook';
import { parsePlugins } from './plugin';
import type { ShotVerdictPlugin } from './plugin';

export { parsePlugins };
export type { ShotVerdictPlugin };
import { DEFAULT_THEMES, DEFAULT_VIEWPORTS } from './types';
import { FONT_SCALE_SWEEP, parseFontScales } from './font-scale';

export { FONT_SCALE_SWEEP, parseFontScales };

export interface ResolvedOptions {
  targets: string[];
  viewports: Viewport[];
  themes: Theme[];
  ignoreSelectors: string[];
  severityOverrides: NonNullable<ShotVerdictConfig['severityOverrides']>;
  /** 0 = no expansion renders. */
  expandPercent: number;
  /** Largest extra font scale, or 100 = none. Kept for compatibility. */
  fontScale: number;
  /** Extra font scales to render, ascending, >100 only (v2.5.0 sweep). */
  fontScales: number[];
  failOn: 'error' | 'warn' | 'never';
  outputDir: string;
  /** Baseline file to compare against; only new findings fail. */
  baseline?: string;
  /** Write current findings as a baseline to this path (exits 0). */
  writeBaseline?: string;
  /** Also write SARIF 2.1.0 results to this path. */
  sarif?: string;
  /**
   * Effective browser proxy, resolved --proxy > config "proxy" >
   * HTTPS_PROXY > HTTP_PROXY. Undefined = direct connection.
   */
  proxy?: ProxySettings;
  /** Browser engine to render with. Default "chromium". */
  browser: BrowserEngine;
  /**
   * Storybook base URL when Storybook mode is on. `targets` is then
   * empty until the caller discovers stories (discoverStories) and
   * replaces it with the story iframe targets.
   */
  storybook?: string;
  /** Cap on stories checked in Storybook mode. Default 50. */
  maxStories: number;
  /** Passive-security severity profile. Default "balanced". */
  securityProfile: SecurityProfile;
  /** Run only the security checks, one render per route. */
  securityOnly: boolean;
  /** Route patterns that must send Cache-Control: no-store. */
  sensitiveRoutes: string[];
  /** Per-finding ignore rules (each with a required reason). */
  ignoreRules: IgnoreRule[];
  /** Effective SSRF network policy (default allow-private). */
  networkPolicy: ResolvedNetworkPolicy;
  /** Interactive-state scenarios (extra labelled renders). */
  scenarios: Scenario[];
  /** Add Arabic-RTL + Devanagari script-stress renders. */
  stressScripts: boolean;
  /** Add prefers-reduced-motion: reduce renders (reduced-motion check). */
  reducedMotion: boolean;
  /** Custom-check plugins (config `plugins`, JS config / JS API only). */
  plugins: ShotVerdictPlugin[];
  /** Framework adapter (config `framework` / --framework). */
  framework?: FrameworkName;
  /** Changed-only mode (config `changedOnly` / --changed-only). */
  changedOnly?: { base?: string; files?: string[] };
  /** Start plan config; runs ONLY with the --start confirm flag. */
  start?: NonNullable<ShotVerdictConfig['start']>;
  /** Wait-for-app config (poll until the URL answers). */
  wait?: NonNullable<ShotVerdictConfig['wait']>;
  /** Playwright storageState path for authenticated checks. */
  storageState?: string;
  /** Route-level parallelism (1 = sequential). */
  workers: number;
  /** Within-route render parallelism (v2.0.0; 1 = sequential). */
  renderWorkers: number;
  /** Pool/reuse browser contexts (v2.0.0; weaker isolation, opt-in). */
  reuseContexts: boolean;
  /** In-memory static-asset cache (v2.0.0; opt-in). */
  cache: boolean;
  /** Whole-run timing budget ms (v2.0.0); exceeding it fails the run. */
  timingBudgetMs?: number;
  /** Annotated screenshot crops (false = --no-screenshots). */
  screenshots: boolean;
  /** Extra routes from --route flags (paths or absolute URLs). */
  extraRoutes: string[];
}

export function parseExpandPercent(value: unknown, source: string): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 200) {
    throw new Error(
      `Invalid ${source} "${String(value)}": expected a percent between 0 and 200 (e.g. 40).`
    );
  }
  return Math.round(n);
}

export function parseFontScale(value: unknown, source: string): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 100 || n > 300) {
    throw new Error(
      `Invalid ${source} "${String(value)}": expected a percent between 100 and 300 (e.g. 130; 100 = normal size, no extra renders).`
    );
  }
  return Math.round(n);
}

export function parseFailOn(value: unknown, source: string): 'error' | 'warn' | 'never' {
  if (value === 'error' || value === 'warn' || value === 'never') return value;
  throw new Error(`Invalid ${source} "${String(value)}": expected "error", "warn" or "never".`);
}

export function parseBrowserEngine(value: unknown, source: string): BrowserEngine {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if ((BROWSER_ENGINES as string[]).includes(normalized)) {
      return normalized as BrowserEngine;
    }
  }
  throw new Error(
    `Invalid ${source} "${String(value)}": expected "chromium", "firefox" or "webkit".`
  );
}

export function parseMaxStories(value: unknown, source: string): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 1 || n > 10000) {
    throw new Error(
      `Invalid ${source} "${String(value)}": expected a whole number of stories between 1 and 10000 (default 50).`
    );
  }
  return Math.floor(n);
}

export function parseSecurityProfile(value: unknown, source: string): SecurityProfile {
  if (typeof value === 'string' && (SECURITY_PROFILES as string[]).includes(value)) {
    return value as SecurityProfile;
  }
  throw new Error(
    `Invalid ${source} "${String(value)}": expected "relaxed", "balanced", "strict" or "owasp-baseline".`
  );
}

/**
 * Validate config `ignore` rules. A rule without a written `reason`
 * is a config error (exit 2): suppressions must stay auditable, so
 * "just hide it" is not expressible.
 */
export function parseIgnoreRules(value: unknown): IgnoreRule[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(
      'Invalid "ignore" in config: expected an array of { "check", "selector", "reason" } rules.'
    );
  }
  return value.map((rule, index) => {
    const where = `"ignore"[${index}] in config`;
    if (typeof rule !== 'object' || rule === null || Array.isArray(rule)) {
      throw new Error(`Invalid ${where}: expected an object { "check", "selector", "reason" }.`);
    }
    const record = rule as Record<string, unknown>;
    const check = record.check;
    const selector = record.selector;
    const reason = record.reason;
    const route = record.route;
    if (typeof check !== 'string' || !check.trim()) {
      throw new Error(`Invalid ${where}: "check" must be a check id (or "*").`);
    }
    if (typeof selector !== 'string' || !selector.trim()) {
      throw new Error(`Invalid ${where}: "selector" must be the finding selector (or "*").`);
    }
    if (typeof reason !== 'string' || !reason.trim()) {
      throw new Error(
        `Invalid ${where}: "reason" is required — every ignored finding needs a written reason ` +
          '(why this finding is accepted), so suppressions stay auditable.'
      );
    }
    if (route !== undefined && (typeof route !== 'string' || !route.trim())) {
      throw new Error(`Invalid ${where}: "route" must be a route substring/glob when present.`);
    }
    return {
      check: check.trim(),
      selector: selector.trim(),
      reason: reason.trim(),
      ...(route !== undefined ? { route: (route as string).trim() } : {}),
    };
  });
}

export function parseSensitiveRoutes(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !v.trim())) {
    throw new Error(
      'Invalid "security.sensitiveRoutes" in config: expected an array of route patterns, ' +
        'e.g. ["/account", "/admin/*", "*checkout*"].'
    );
  }
  return value.map((v) => (v as string).trim());
}

/**
 * Validate config `scenarios` (v1.4.0; wait/assert actions v1.7.0):
 * [{ name, actions: [{ type, selector?, value?, text?, key? }], routes? }].
 * Names must be unique (they label renders/findings/baseline entries);
 * `fill` requires a string `value`. Caps keep a typo from turning
 * into thousands of renders.
 */
export function parseScenarios(value: unknown): Scenario[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(
      'Invalid "scenarios" in config: expected an array of { "name", "actions": [{ "type": "click"|"hover"|"fill"|"waitForSelector"|"waitForText"|"pressKey"|"assertVisible"|"upload", "selector"?, "value"?, "text"?, "key"? }] }.'
    );
  }
  if (value.length > 20) {
    throw new Error(`Invalid "scenarios" in config: at most 20 scenarios (got ${value.length}).`);
  }
  const names = new Set<string>();
  return value.map((raw, index) => {
    const where = `"scenarios"[${index}] in config`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new Error(`Invalid ${where}: expected an object { "name", "actions" }.`);
    }
    const record = raw as Record<string, unknown>;
    const name = record.name;
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error(`Invalid ${where}: "name" must be a non-empty string (it labels the scenario renders).`);
    }
    if (names.has(name.trim())) {
      throw new Error(`Invalid ${where}: duplicate scenario name "${name.trim()}".`);
    }
    names.add(name.trim());
    if (!Array.isArray(record.actions) || record.actions.length === 0) {
      throw new Error(`Invalid ${where}: "actions" must be a non-empty array of { "type", "selector" }.`);
    }
    if (record.actions.length > 20) {
      throw new Error(`Invalid ${where}: at most 20 actions per scenario (got ${record.actions.length}).`);
    }
    const actions: ScenarioAction[] = record.actions.map((rawAction, actionIndex) => {
      const awhere = `${where} actions[${actionIndex}]`;
      if (typeof rawAction !== 'object' || rawAction === null || Array.isArray(rawAction)) {
        throw new Error(`Invalid ${awhere}: expected { "type", "selector" }.`);
      }
      const action = rawAction as Record<string, unknown>;
      const type = action.type;
      const ACTION_TYPES = [
        'click', 'hover', 'fill', 'waitForSelector', 'waitForText', 'pressKey', 'assertVisible', 'upload',
      ];
      if (typeof type !== 'string' || !ACTION_TYPES.includes(type)) {
        throw new Error(
          `Invalid ${awhere}: "type" must be "click", "hover", "fill", "waitForSelector", ` +
            `"waitForText", "pressKey", "assertVisible" or "upload" (got ${JSON.stringify(type)}).`
        );
      }
      const selector =
        typeof action.selector === 'string' && action.selector.trim()
          ? action.selector.trim()
          : undefined;
      const text =
        typeof action.text === 'string' && action.text.trim() ? action.text.trim() : undefined;
      const key =
        typeof action.key === 'string' && action.key.trim() ? action.key.trim() : undefined;
      if (
        (type === 'click' || type === 'hover' || type === 'fill' || type === 'waitForSelector' || type === 'upload') &&
        !selector
      ) {
        throw new Error(`Invalid ${awhere}: "${type}" actions need a non-empty CSS "selector".`);
      }
      if (type === 'fill' && typeof action.value !== 'string') {
        throw new Error(`Invalid ${awhere}: "fill" actions need a string "value" to type.`);
      }
      if (type === 'upload' && (typeof action.value !== 'string' || !action.value.trim())) {
        throw new Error(
          `Invalid ${awhere}: "upload" actions need a string "value" — the local test-file path to set on the file input.`
        );
      }
      if (type === 'waitForText' && !text) {
        throw new Error(`Invalid ${awhere}: "waitForText" actions need a non-empty "text" to wait for.`);
      }
      if (type === 'pressKey' && !key) {
        throw new Error(
          `Invalid ${awhere}: "pressKey" actions need a "key" (Playwright key syntax, e.g. "Enter", "Escape", "Tab").`
        );
      }
      if (type === 'assertVisible' && !selector && !text) {
        throw new Error(
          `Invalid ${awhere}: "assertVisible" actions need a "selector" and/or "text" that must be visible.`
        );
      }
      let timeoutMs: number | undefined;
      if (action.timeoutMs !== undefined) {
        const n = action.timeoutMs;
        if (typeof n !== 'number' || !Number.isFinite(n) || n < 100 || n > 30000) {
          throw new Error(`Invalid ${awhere}: "timeoutMs" must be between 100 and 30000.`);
        }
        timeoutMs = Math.round(n);
      }
      return {
        type: type as ScenarioAction['type'],
        ...(selector ? { selector } : {}),
        ...(type === 'fill' || type === 'upload' ? { value: action.value as string } : {}),
        ...(text ? { text } : {}),
        ...(key ? { key } : {}),
        ...(timeoutMs !== undefined ? { timeoutMs } : {}),
      };
    });
    let routes: string[] | undefined;
    if (record.routes !== undefined) {
      if (
        !Array.isArray(record.routes) ||
        record.routes.length === 0 ||
        record.routes.some((r) => typeof r !== 'string' || !(r as string).trim())
      ) {
        throw new Error(
          `Invalid ${where}: "routes" must be a non-empty array of route/story-name substrings or globs when present.`
        );
      }
      routes = (record.routes as string[]).map((r) => r.trim());
    }
    return { name: name.trim(), actions, ...(routes ? { routes } : {}) };
  });
}

export function parseStressScripts(value: unknown, source: string): boolean {
  if (typeof value === 'boolean') return value;
  throw new Error(`Invalid ${source} "${String(value)}": expected true or false.`);
}

export function parseReducedMotion(value: unknown, source: string): boolean {
  if (typeof value === 'boolean') return value;
  throw new Error(`Invalid ${source} "${String(value)}": expected true or false.`);
}

export function parseWorkers(value: unknown, source: string): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 16) {
    throw new Error(
      `Invalid ${source} "${String(value)}": expected a whole number of workers between 1 and 16 ` +
        '(1 = sequential; peak concurrent pages is workers x renderWorkers).'
    );
  }
  return n;
}

/** Within-route render parallelism (v2.0.0): same 1-16 range as workers. */
export function parseRenderWorkers(value: unknown, source: string): number {
  return parseWorkers(value, source);
}

/** Boolean performance toggles (v2.0.0): reuseContexts / cache. */
export function parseBooleanOption(value: unknown, source: string): boolean {
  if (typeof value === 'boolean') return value;
  throw new Error(`Invalid ${source} "${String(value)}": expected true or false.`);
}

/**
 * Whole-run timing budget (v2.0.0, `--timing-budget <ms>` / config
 * `"timingBudgetMs"`): a positive whole number of milliseconds.
 * Exceeding it fails the run even when every check passes.
 */
export function parseTimingBudgetMs(value: unknown, source: string): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 3600000) {
    throw new Error(
      `Invalid ${source} "${String(value)}": expected a whole number of milliseconds ` +
        'between 1 and 3600000 (e.g. 60000 for a 60s whole-run budget).'
    );
  }
  return n;
}

function parseTimeoutMs(value: unknown, source: string): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 100 || n > 600000) {
    throw new Error(`Invalid ${source} "${String(value)}": expected milliseconds between 100 and 600000.`);
  }
  return Math.round(n);
}

export function parseStartConfig(value: unknown): ShotVerdictConfig['start'] {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid "start" in config: expected { "command": "npm run dev", "waitUrl"?: "...", "timeoutMs"?: 60000 }.');
  }
  const record = value as Record<string, unknown>;
  const command = record.command;
  const validCommand =
    (typeof command === 'string' && command.trim()) ||
    (Array.isArray(command) && command.length > 0 && command.every((c) => typeof c === 'string' && c));
  if (!validCommand) {
    throw new Error(
      'Invalid "start.command" in config: expected a shell string ("npm run dev") or argv array (["php","artisan","serve"]). ' +
        'It runs only with the explicit --start confirm flag.'
    );
  }
  return {
    command: command as string | string[],
    ...(typeof record.cwd === 'string' ? { cwd: record.cwd } : {}),
    ...(typeof record.waitUrl === 'string' ? { waitUrl: record.waitUrl } : {}),
    ...(record.timeoutMs !== undefined
      ? { timeoutMs: parseTimeoutMs(record.timeoutMs, '"start.timeoutMs" in config') }
      : {}),
    ...(record.env && typeof record.env === 'object' && !Array.isArray(record.env)
      ? { env: record.env as Record<string, string> }
      : {}),
  };
}

export function parseWaitConfig(value: unknown): ShotVerdictConfig['wait'] {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid "wait" in config: expected { "url"?: "...", "timeoutMs"?: 60000, "intervalMs"?: 500 }.');
  }
  const record = value as Record<string, unknown>;
  return {
    ...(typeof record.url === 'string' ? { url: record.url } : {}),
    ...(record.timeoutMs !== undefined
      ? { timeoutMs: parseTimeoutMs(record.timeoutMs, '"wait.timeoutMs" in config') }
      : {}),
    ...(record.intervalMs !== undefined
      ? { intervalMs: parseTimeoutMs(record.intervalMs, '"wait.intervalMs" in config') }
      : {}),
  };
}

export function parseStorageState(value: unknown, source: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Invalid ${source}: expected a path to a Playwright storageState JSON file.`);
  }
  return value.trim();
}

/**
 * Config files looked for in the working directory, in order. The
 * JSON config wins when both exist (back-compat); a JavaScript
 * config (`.cjs`, or `.js`) is how custom-check `plugins` — which
 * are functions — are supplied to the CLI/MCP server. A JS config
 * is executed like vite.config.js: only load configs you trust.
 */
export const CONFIG_FILE_CANDIDATES = [CONFIG_FILE, 'shotverdict.config.cjs', 'shotverdict.config.js'];

function configPathFor(explicitPath: string | undefined, cwd: string): string | undefined {
  if (explicitPath) return path.resolve(cwd, explicitPath);
  for (const candidate of CONFIG_FILE_CANDIDATES) {
    const candidatePath = path.join(cwd, candidate);
    if (fs.existsSync(candidatePath)) return candidatePath;
  }
  return undefined;
}

export function loadConfigFile(explicitPath?: string, cwd: string = process.cwd()): ShotVerdictConfig {
  const configPath = configPathFor(explicitPath, cwd);
  if (!configPath || !fs.existsSync(configPath)) {
    if (explicitPath) throw new Error(`Config file not found: ${configPath}`);
    return {};
  }
  if (/\.(cjs|js)$/.test(configPath)) {
    let loaded: unknown;
    try {
      // Fresh read every load: the MCP server is long-lived and a
      // config edit (or a new plugin) must not need a restart.
      delete require.cache[require.resolve(configPath)];
      loaded = require(configPath);
    } catch (err) {
      throw new Error(`Could not load ${configPath}: ${(err as Error).message}`);
    }
    // module.exports = {...} | exports.default = {...} | () => ({...})
    let config = loaded as Record<string, unknown>;
    if (config && typeof config === 'object' && 'default' in config && config.default) {
      config = config.default as Record<string, unknown>;
    }
    if (typeof config === 'function') {
      config = (config as () => Record<string, unknown>)();
    }
    if (typeof config !== 'object' || config === null || Array.isArray(config)) {
      throw new Error(`${configPath} must export a config object (module.exports = { ... }).`);
    }
    return config as ShotVerdictConfig;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (err) {
    throw new Error(`Could not parse ${configPath}: ${(err as Error).message}`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${configPath} must contain a JSON object.`);
  }
  return parsed as ShotVerdictConfig;
}

export function findConfigFile(explicitPath?: string, cwd: string = process.cwd()): string | undefined {
  const configPath = configPathFor(explicitPath, cwd);
  return configPath && fs.existsSync(configPath) ? configPath : undefined;
}

function isAbsoluteUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

/**
 * Decide which URLs to check.
 * - CLI url + config routes: routes resolve against the CLI url.
 * - CLI url only: just that URL.
 * - No CLI url: config baseUrl + routes, or absolute routes as-is.
 */
export function resolveTargets(
  cliUrl: string | undefined,
  config: ShotVerdictConfig,
  extraRoutes: string[] = []
): string[] {
  const configRoutes = config.routes && config.routes.length > 0 ? config.routes : undefined;
  // --route adds to config routes; with a bare CLI URL and no config
  // routes, the CLI URL itself is checked plus the extra routes
  // resolved against it.
  const routes = configRoutes
    ? [...configRoutes, ...extraRoutes]
    : extraRoutes.length > 0
      ? cliUrl
        ? [cliUrl, ...extraRoutes]
        : extraRoutes
      : undefined;
  const base = cliUrl || config.baseUrl;
  if (routes) {
    return routes.map((route) => {
      if (isAbsoluteUrl(route)) return route;
      if (!base) {
        throw new Error(
          `Route "${route}" is relative but no URL was given. Pass a URL or set "baseUrl" in ${CONFIG_FILE}.`
        );
      }
      return new URL(route, base.endsWith('/') ? base : base + '/').toString();
    });
  }
  if (cliUrl) return [cliUrl];
  if (config.baseUrl) return [config.baseUrl];
  throw new Error(`No URL given. Usage: check <url>  (or set baseUrl/routes in ${CONFIG_FILE}).`);
}

/** Validate changedOnly (boolean | { base?, files? }); undefined = off. */
export function parseChangedOnly(
  value: unknown
): { base?: string; files?: string[] } | undefined {
  if (value === undefined || value === false) return undefined;
  if (value === true) return {};
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const base = record.base;
    const files = record.files;
    if (base !== undefined && (typeof base !== 'string' || !base.trim())) {
      throw new Error('Invalid "changedOnly.base" in config: expected a git ref string.');
    }
    if (
      files !== undefined &&
      (!Array.isArray(files) || files.some((f) => typeof f !== 'string' || !f.trim()))
    ) {
      throw new Error('Invalid "changedOnly.files" in config: expected an array of file paths.');
    }
    return {
      ...(base !== undefined ? { base: (base as string).trim() } : {}),
      ...(files !== undefined ? { files: (files as string[]).map((f) => f.trim()) } : {}),
    };
  }
  throw new Error(
    'Invalid "changedOnly" in config: expected true or { "base": "origin/main" } / { "files": [...] }.'
  );
}

/**
 * Font scales for the run (v2.5.0): CLI --font-scale (one percent or
 * a comma sweep) / --font-scale-sweep wins over config "fontScale"
 * (number or array) / "fontScaleSweep". Returns both the list and
 * the legacy single `fontScale` (largest scale, or 100).
 */
export function resolveFontScales(
  cliOverrides: { fontScale?: unknown; fontScales?: unknown },
  config: { fontScale?: unknown; fontScaleSweep?: boolean }
): { fontScale: number; fontScales: number[] } {
  let scales: number[];
  if (cliOverrides.fontScales !== undefined) {
    scales = parseFontScales(cliOverrides.fontScales, '--font-scale');
  } else if (cliOverrides.fontScale !== undefined) {
    scales = parseFontScales(cliOverrides.fontScale, '--font-scale');
  } else if (config.fontScale !== undefined) {
    scales = parseFontScales(config.fontScale, '"fontScale" in config');
  } else if (config.fontScaleSweep) {
    scales = [...FONT_SCALE_SWEEP];
  } else {
    scales = [];
  }
  return { fontScales: scales, fontScale: scales.length ? scales[scales.length - 1] : 100 };
}

export function resolveOptions(
  cliUrl: string | undefined,
  config: ShotVerdictConfig,
  cliOverrides: Partial<Omit<ResolvedOptions, 'proxy' | 'networkPolicy'>> & {
    proxy?: ProxyInput;
    networkPolicy?: NetworkPolicyName;
  } = {},
  env: Record<string, string | undefined> = process.env
): ResolvedOptions {
  const viewports =
    cliOverrides.viewports && cliOverrides.viewports.length > 0
      ? cliOverrides.viewports
      : config.viewports && config.viewports.length > 0
        ? config.viewports
        : DEFAULT_VIEWPORTS;
  for (const vp of viewports) {
    if (!vp.name || !(vp.width > 0) || !(vp.height > 0)) {
      throw new Error(`Invalid viewport in config: ${JSON.stringify(vp)} (need name, width, height).`);
    }
  }
  const themes =
    cliOverrides.themes && cliOverrides.themes.length > 0
      ? cliOverrides.themes
      : config.themes && config.themes.length > 0
        ? config.themes
        : DEFAULT_THEMES;
  for (const theme of themes) {
    if (theme !== 'light' && theme !== 'dark') {
      throw new Error(`Invalid theme "${theme}": expected "light" or "dark".`);
    }
  }
  const storybookRaw =
    cliOverrides.storybook !== undefined ? cliOverrides.storybook : config.storybook;
  const storybook = storybookRaw ? storybookBaseUrl(String(storybookRaw)) : undefined;
  return {
    // In Storybook mode the targets come from story discovery, which is
    // async; the caller fills them in. Never fall back to baseUrl/routes
    // silently — that would check the wrong thing and report it clean.
    targets: storybook ? [] : resolveTargets(cliUrl, config, cliOverrides.extraRoutes || []),
    viewports,
    themes,
    ignoreSelectors: [...(config.ignoreSelectors || []), ...(cliOverrides.ignoreSelectors || [])],
    severityOverrides: config.severityOverrides || {},
    expandPercent:
      cliOverrides.expandPercent !== undefined
        ? parseExpandPercent(cliOverrides.expandPercent, '--expand')
        : config.expandPercent !== undefined
          ? parseExpandPercent(config.expandPercent, '"expandPercent" in config')
          : 0,
    ...resolveFontScales(cliOverrides, config),
    failOn:
      cliOverrides.failOn !== undefined
        ? parseFailOn(cliOverrides.failOn, '--fail-on')
        : config.failOn !== undefined
          ? parseFailOn(config.failOn, '"failOn" in config')
          : 'error',
    outputDir: cliOverrides.outputDir || config.outputDir || DEFAULT_REPORT_DIR,
    baseline: cliOverrides.baseline !== undefined ? cliOverrides.baseline : config.baseline,
    writeBaseline:
      cliOverrides.writeBaseline !== undefined ? cliOverrides.writeBaseline : config.writeBaseline,
    sarif: cliOverrides.sarif !== undefined ? cliOverrides.sarif : config.sarif,
    proxy: resolveProxy(cliOverrides.proxy, config.proxy, env),
    browser:
      cliOverrides.browser !== undefined
        ? parseBrowserEngine(cliOverrides.browser, '--browser')
        : config.browser !== undefined
          ? parseBrowserEngine(config.browser, '"browser" in config')
          : 'chromium',
    storybook,
    maxStories:
      cliOverrides.maxStories !== undefined
        ? parseMaxStories(cliOverrides.maxStories, '--max-stories')
        : config.maxStories !== undefined
          ? parseMaxStories(config.maxStories, '"maxStories" in config')
          : DEFAULT_MAX_STORIES,
    securityProfile:
      cliOverrides.securityProfile !== undefined
        ? parseSecurityProfile(cliOverrides.securityProfile, '--security-profile')
        : config.security?.profile !== undefined
          ? parseSecurityProfile(config.security.profile, '"security.profile" in config')
          : 'balanced',
    securityOnly:
      cliOverrides.securityOnly !== undefined
        ? Boolean(cliOverrides.securityOnly)
        : Boolean(config.securityOnly),
    sensitiveRoutes: parseSensitiveRoutes(config.security?.sensitiveRoutes),
    ignoreRules: parseIgnoreRules(config.ignore),
    networkPolicy: resolveNetworkPolicy(config, cliOverrides.networkPolicy),
    scenarios:
      cliOverrides.scenarios !== undefined
        ? parseScenarios(cliOverrides.scenarios)
        : parseScenarios(config.scenarios),
    stressScripts:
      cliOverrides.stressScripts !== undefined
        ? parseStressScripts(cliOverrides.stressScripts, '--stress-scripts')
        : config.stressScripts !== undefined
          ? parseStressScripts(config.stressScripts, '"stressScripts" in config')
          : false,
    reducedMotion:
      cliOverrides.reducedMotion !== undefined
        ? parseReducedMotion(cliOverrides.reducedMotion, '--reduced-motion')
        : config.reducedMotion !== undefined
          ? parseReducedMotion(config.reducedMotion, '"reducedMotion" in config')
          : false,
    plugins: parsePlugins(
      cliOverrides.plugins !== undefined ? cliOverrides.plugins : config.plugins
    ),
    changedOnly: parseChangedOnly(
      cliOverrides.changedOnly !== undefined ? cliOverrides.changedOnly : config.changedOnly
    ),
    framework:
      cliOverrides.framework !== undefined
        ? parseFrameworkName(cliOverrides.framework, '--framework')
        : config.framework !== undefined
          ? parseFrameworkName(config.framework, '"framework" in config')
          : undefined,
    start: cliOverrides.start !== undefined ? cliOverrides.start : parseStartConfig(config.start),
    wait: cliOverrides.wait !== undefined ? cliOverrides.wait : parseWaitConfig(config.wait),
    storageState: parseStorageState(
      cliOverrides.storageState !== undefined ? cliOverrides.storageState : config.auth?.storageState,
      cliOverrides.storageState !== undefined ? '--storage-state' : '"auth.storageState" in config'
    ),
    workers:
      cliOverrides.workers !== undefined
        ? parseWorkers(cliOverrides.workers, '--workers')
        : config.workers !== undefined
          ? parseWorkers(config.workers, '"workers" in config')
          : 1,
    renderWorkers:
      cliOverrides.renderWorkers !== undefined
        ? parseRenderWorkers(cliOverrides.renderWorkers, '--render-workers')
        : config.renderWorkers !== undefined
          ? parseRenderWorkers(config.renderWorkers, '"renderWorkers" in config')
          : 1,
    reuseContexts:
      cliOverrides.reuseContexts !== undefined
        ? parseBooleanOption(cliOverrides.reuseContexts, '--reuse-contexts')
        : config.reuseContexts !== undefined
          ? parseBooleanOption(config.reuseContexts, '"reuseContexts" in config')
          : false,
    cache:
      cliOverrides.cache !== undefined
        ? parseBooleanOption(cliOverrides.cache, '--cache')
        : config.cache !== undefined
          ? parseBooleanOption(config.cache, '"cache" in config')
          : false,
    timingBudgetMs:
      cliOverrides.timingBudgetMs !== undefined
        ? parseTimingBudgetMs(cliOverrides.timingBudgetMs, '--timing-budget')
        : config.timingBudgetMs !== undefined
          ? parseTimingBudgetMs(config.timingBudgetMs, '"timingBudgetMs" in config')
          : undefined,
    screenshots:
      cliOverrides.screenshots !== undefined
        ? Boolean(cliOverrides.screenshots)
        : config.screenshots !== undefined
          ? Boolean(config.screenshots)
          : true,
    extraRoutes: cliOverrides.extraRoutes || [],
  };
}

export function parseViewportFlag(value: string): Viewport {
  // Accepts "390x844" or "phone:390x844".
  const match = value.match(/^(?:([A-Za-z0-9_-]+):)?(\d+)x(\d+)$/);
  if (!match) throw new Error(`Invalid --viewport "${value}". Use WxH or name:WxH, e.g. phone:390x844.`);
  const width = parseInt(match[2], 10);
  const height = parseInt(match[3], 10);
  return { name: match[1] || `${width}x${height}`, width, height };
}
