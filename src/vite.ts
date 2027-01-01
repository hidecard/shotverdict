import * as path from 'path';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { DEFAULT_REPORT_DIR } from './branding';
import { terminalSummary, writeReport } from './report';
import { runChecks } from './runner';
import type { RunOptions } from './runner';
import type {
  BrowserEngine,
  IgnoreRule,
  NetworkPolicyName,
  RunResult,
  Scenario,
  SecurityProfile,
  Severity,
  CheckId,
  Theme,
  Viewport,
} from './types';
import { DEFAULT_THEMES, DEFAULT_VIEWPORTS } from './types';
import type { ShotVerdictPlugin } from './plugin';

/**
 * Vite plugin (v1.6.0): run ShotVerdict after `vite build`.
 *
 * ```ts
 * // vite.config.ts
 * import { defineConfig } from 'vite';
 * import shotverdict from 'shotverdict/vite';
 *
 * export default defineConfig({
 *   plugins: [
 *     shotverdict({
 *       routes: ['/', '/pricing'],
 *       failOn: 'error', // default; 'warn' | 'never' (report only)
 *     }),
 *   ],
 * });
 * ```
 *
 * After the bundle is written (`closeBundle`, build only — never in
 * `vite dev`), the plugin serves the built output with Vite's own
 * preview server, runs the normal checks against it (phone + desktop,
 * light + dark by default), writes report.html / evidence.json /
 * screenshots, prints the terminal summary, and fails the build when
 * findings at/above `failOn` exist or a render is INCOMPLETE / fails
 * to load (a check that did not run must not pass the build).
 *
 * Pass `url` to check an already-running server instead of starting
 * the preview server (e.g. a staging deploy, or `vite preview`
 * started by CI). Custom-check `plugins` work here too.
 *
 * Vite is an optional peer dependency: this entry point is only
 * loaded from a Vite config, and the preview server is imported
 * dynamically so `shotverdict` itself never depends on Vite.
 */

export interface ShotVerdictViteOptions {
  /** Run after build. Default true. Set false to disable (e.g. by env). */
  enabled?: boolean;
  /** Check this already-running URL instead of starting `vite preview`
   *  on the build output. `routes` resolve against it. */
  url?: string;
  /** Routes to check, as paths ("/pricing") or absolute URLs.
   *  Default ["/"]. */
  routes?: string[];
  /** Preview-server port when `url` is not given. Default: Vite's
   *  preview.port, else 4173. A free port is used if it is taken. */
  port?: number;
  /** Preview-server host. Default: Vite's preview.host, else 127.0.0.1. */
  host?: string;
  /** Report directory (report.html/evidence.json/screenshots).
   *  Default "<root>/shotverdict-report". */
  outputDir?: string;
  /** Fail the build on findings at/above this severity. Default
   *  "error"; "never" reports only (INCOMPLETE/load failures still
   *  fail the build — the check did not run). */
  failOn?: 'error' | 'warn' | 'never';
  viewports?: Viewport[];
  themes?: Theme[];
  ignoreSelectors?: string[];
  severityOverrides?: Partial<Record<CheckId, Severity | 'off'>>;
  expandPercent?: number;
  fontScale?: number | number[];
  /** Font-scale sweep shortcut: 130/150/200% renders (v2.5.0). */
  fontScaleSweep?: boolean;
  browser?: BrowserEngine;
  securityProfile?: SecurityProfile;
  securityOnly?: boolean;
  sensitiveRoutes?: string[];
  ignoreRules?: IgnoreRule[];
  networkPolicy?: NetworkPolicyName;
  scenarios?: Scenario[];
  stressScripts?: boolean;
  reducedMotion?: boolean;
  /** Routes checked concurrently (1-16, default 1). */
  workers?: number;
  /** Renders within one route concurrently (1-16, default 1; v2.0.0). */
  renderWorkers?: number;
  /** Pool/reuse browser contexts (v2.0.0; weaker isolation, opt-in). */
  reuseContexts?: boolean;
  /** In-memory static-asset cache (v2.0.0; opt-in). */
  cache?: boolean;
  /** Whole-run budget ms (v2.0.0); exceeding it fails the build. */
  timingBudgetMs?: number;
  /** Custom-check plugins, same API as runChecks({ plugins }). */
  plugins?: ShotVerdictPlugin[];
  /** Annotated screenshot crops. Default true. */
  screenshots?: boolean;
  /** Called with the result after the report is written, before the
   *  build is failed on findings. */
  onResult?: (result: RunResult) => void | Promise<void>;
  /** @internal Test seam: replace runChecks. */
  _runChecks?: (options: RunOptions) => Promise<RunResult>;
  /** @internal Test seam: replace the Vite preview server. Must
   *  resolve to the base URL and a close function. */
  _preview?: (options: {
    root: string;
    outDir: string;
    port: number;
    host: string;
  }) => Promise<{ url: string; close: () => Promise<void> }>;
}

/** Structural subset of Vite's Plugin type (no Vite dependency). */
export interface ShotVerdictVitePlugin {
  name: 'shotverdict';
  apply: 'build';
  enforce: 'post';
  configResolved: (config: {
    root: string;
    build?: { outDir?: string };
    preview?: { port?: number; host?: string | boolean };
  }) => void;
  closeBundle: () => Promise<void>;
}

function resolveTargets(baseUrl: string, routes: string[] | undefined): string[] {
  const list = routes && routes.length > 0 ? routes : ['/'];
  return list.map((route) =>
    /^https?:\/\//i.test(route)
      ? route
      : new URL(route, baseUrl.endsWith('/') ? baseUrl : baseUrl + '/').toString()
  );
}

async function startVitePreview(options: {
  root: string;
  outDir: string;
  port: number;
  host: string;
}): Promise<{ url: string; close: () => Promise<void> }> {
  // Dynamic, variable specifier: Vite is an optional peer, resolved
  // from the user's project at runtime, never bundled or required
  // by the main entry point.
  let vite: {
    preview: (config: Record<string, unknown>) => Promise<{
      resolvedUrls?: { local?: string[] } | null;
      httpServer?: { address: () => { port: number } | string | null } | null;
      close: () => Promise<void>;
    }>;
  };
  try {
    // Resolve Vite from the user's project root first: when
    // shotverdict itself is symlinked (npm link, pnpm/workspace,
    // file: dependency) its realpath is outside the project, so a
    // bare import from here would miss the project's Vite.
    let specifier = 'vite';
    try {
      specifier = pathToFileURL(
        createRequire(path.join(options.root, 'package.json')).resolve('vite')
      ).href;
    } catch {
      /* fall back to resolving from shotverdict's own location */
    }
    // True dynamic import (not TS's CJS require transform, which
    // cannot load a file: URL): Vite ships ESM.
    const importModule = new Function(
      'specifier',
      'return import(specifier)'
    ) as (specifier: string) => Promise<Record<string, unknown>>;
    const loaded = await importModule(specifier);
    vite = (loaded.preview ? loaded : loaded.default) as typeof vite;
  } catch (err) {
    throw new Error(
      'shotverdict/vite could not load Vite to serve the build output ' +
        `(${(err as Error).message}). Install vite in this project, or pass ` +
        'shotverdict({ url: "http://localhost:4173" }) to check a server you start yourself.'
    );
  }
  const server = await vite.preview({
    root: options.root,
    configFile: false,
    logLevel: 'warn',
    build: { outDir: options.outDir },
    preview: { port: options.port, host: options.host, strictPort: false },
  });
  const local = server.resolvedUrls?.local?.[0];
  const address = server.httpServer?.address();
  const url =
    local ||
    (address && typeof address === 'object'
      ? `http://${options.host}:${address.port}/`
      : undefined);
  if (!url) {
    await server.close().catch(() => undefined);
    throw new Error('shotverdict/vite: Vite preview server started but reported no local URL.');
  }
  return { url, close: () => server.close() };
}

export function shotverdict(options: ShotVerdictViteOptions = {}): ShotVerdictVitePlugin {
  let root = process.cwd();
  let outDir = 'dist';
  let previewPort: number | undefined;
  let previewHost: string | undefined;
  let running = false;

  return {
    name: 'shotverdict',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      root = config.root || root;
      outDir = config.build?.outDir || outDir;
      previewPort = config.preview?.port;
      previewHost = typeof config.preview?.host === 'string' ? config.preview.host : undefined;
    },
    async closeBundle() {
      if (options.enabled === false) return;
      if (running) return; // watch rebuilds: never overlap two runs
      running = true;
      let preview: { url: string; close: () => Promise<void> } | undefined;
      try {
        let baseUrl = options.url;
        if (!baseUrl) {
          const start = options._preview || startVitePreview;
          preview = await start({
            root,
            outDir: path.isAbsolute(outDir) ? outDir : path.join(root, outDir),
            port: options.port || previewPort || 4173,
            host: options.host || previewHost || '127.0.0.1',
          });
          baseUrl = preview.url;
        }
        const outputDir = options.outputDir
          ? path.resolve(root, options.outputDir)
          : path.join(root, DEFAULT_REPORT_DIR);
        const run = options._runChecks || runChecks;
        const result = await run({
          targets: resolveTargets(baseUrl, options.routes),
          viewports: options.viewports || DEFAULT_VIEWPORTS,
          themes: options.themes || DEFAULT_THEMES,
          ignoreSelectors: options.ignoreSelectors,
          severityOverrides: options.severityOverrides,
          expandPercent: options.expandPercent,
          fontScale: options.fontScale,
          fontScaleSweep: options.fontScaleSweep,
          browser: options.browser,
          securityProfile: options.securityProfile,
          securityOnly: options.securityOnly,
          sensitiveRoutes: options.sensitiveRoutes,
          ignoreRules: options.ignoreRules,
          networkPolicy: options.networkPolicy,
          scenarios: options.scenarios,
          stressScripts: options.stressScripts,
          reducedMotion: options.reducedMotion,
          workers: options.workers,
          renderWorkers: options.renderWorkers,
          reuseContexts: options.reuseContexts,
          cache: options.cache,
          timingBudgetMs: options.timingBudgetMs,
          plugins: options.plugins,
          screenshotDir:
            options.screenshots === false ? undefined : path.join(outputDir, 'screenshots'),
        });
        writeReport(result, outputDir);
        console.log(terminalSummary(result, outputDir));
        await options.onResult?.(result);

        const incomplete = result.renders.filter((r) => r.incomplete);
        const loadFailures = result.renders.filter((r) => r.loadError);
        if (incomplete.length > 0) {
          throw new Error(
            `ShotVerdict: ${incomplete.length} render(s) INCOMPLETE (page did not look like ` +
              'the app, a scenario/plugin failed, or emulation did not apply) — not checked, ' +
              `not clean. See ${path.join(outputDir, 'report.html')}.`
          );
        }
        if (loadFailures.length === result.renders.length && result.renders.length > 0) {
          throw new Error(
            'ShotVerdict: every render failed to load. Is the built app serving correctly? ' +
              `See ${path.join(outputDir, 'report.html')}.`
          );
        }
        if (result.timing?.budget?.exceeded) {
          const budget = result.timing.budget;
          throw new Error(
            `ShotVerdict: timing budget exceeded — run took ${budget.totalMs}ms, ` +
              `budget is ${budget.limitMs}ms (${budget.overByMs}ms over). ` +
              `See ${path.join(outputDir, 'report.html')} and ${path.join(outputDir, 'evidence.json')}.`
          );
        }
        const failOn = options.failOn || 'error';
        const failing =
          failOn === 'never'
            ? []
            : result.findings.filter(
                (f) => f.severity === 'error' || (failOn === 'warn' && f.severity === 'warn')
              );
        if (failing.length > 0) {
          throw new Error(
            `ShotVerdict: ${failing.length} finding(s) at/above "${failOn}" ` +
              `(${result.summary.errors} error(s), ${result.summary.warnings} warning(s) total). ` +
              `See ${path.join(outputDir, 'report.html')} and ${path.join(outputDir, 'evidence.json')}.`
          );
        }
      } finally {
        running = false;
        if (preview) await preview.close().catch(() => undefined);
      }
    },
  };
}

export const shotverdictPlugin = shotverdict;
export default shotverdict;

// CJS/ESM interop: `import shotverdict from 'shotverdict/vite'`
// (Vite config, esbuild or native ESM), `const shotverdict =
// require('shotverdict/vite')` and the named imports must all yield
// the factory function, not a { default } wrapper object.
const interop = shotverdict as typeof shotverdict & {
  default: typeof shotverdict;
  shotverdict: typeof shotverdict;
  shotverdictPlugin: typeof shotverdict;
};
interop.default = shotverdict;
interop.shotverdict = shotverdict;
interop.shotverdictPlugin = shotverdict;
module.exports = interop;
