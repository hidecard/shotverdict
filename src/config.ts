import * as fs from 'fs';
import * as path from 'path';
import { CONFIG_FILE, DEFAULT_REPORT_DIR } from './branding';
import { resolveProxy } from './proxy';
import type { ProxyInput, ProxySettings } from './proxy';
import type { ShotVerdictConfig, Theme, Viewport } from './types';
import { DEFAULT_THEMES, DEFAULT_VIEWPORTS } from './types';

export interface ResolvedOptions {
  targets: string[];
  viewports: Viewport[];
  themes: Theme[];
  ignoreSelectors: string[];
  severityOverrides: NonNullable<ShotVerdictConfig['severityOverrides']>;
  /** 0 = no expansion renders. */
  expandPercent: number;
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

export function parseFailOn(value: unknown, source: string): 'error' | 'warn' | 'never' {
  if (value === 'error' || value === 'warn' || value === 'never') return value;
  throw new Error(`Invalid ${source} "${String(value)}": expected "error", "warn" or "never".`);
}

export function loadConfigFile(explicitPath?: string, cwd: string = process.cwd()): ShotVerdictConfig {
  const configPath = explicitPath ? path.resolve(cwd, explicitPath) : path.join(cwd, CONFIG_FILE);
  if (!fs.existsSync(configPath)) {
    if (explicitPath) throw new Error(`Config file not found: ${configPath}`);
    return {};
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
  const configPath = explicitPath ? path.resolve(cwd, explicitPath) : path.join(cwd, CONFIG_FILE);
  return fs.existsSync(configPath) ? configPath : undefined;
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
export function resolveTargets(cliUrl: string | undefined, config: ShotVerdictConfig): string[] {
  const routes = config.routes && config.routes.length > 0 ? config.routes : undefined;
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

export function resolveOptions(
  cliUrl: string | undefined,
  config: ShotVerdictConfig,
  cliOverrides: Partial<Omit<ResolvedOptions, 'proxy'>> & { proxy?: ProxyInput } = {},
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
  return {
    targets: resolveTargets(cliUrl, config),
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
