import * as fs from 'fs';
import * as path from 'path';
import { CONFIG_FILE, DEFAULT_REPORT_DIR } from './branding';
import type { ShotVerdictConfig, Theme, Viewport } from './types';
import { DEFAULT_THEMES, DEFAULT_VIEWPORTS } from './types';

export interface ResolvedOptions {
  targets: string[];
  viewports: Viewport[];
  themes: Theme[];
  ignoreSelectors: string[];
  severityOverrides: NonNullable<ShotVerdictConfig['severityOverrides']>;
  outputDir: string;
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
  cliOverrides: Partial<ResolvedOptions> = {}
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
    outputDir: cliOverrides.outputDir || config.outputDir || DEFAULT_REPORT_DIR,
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
