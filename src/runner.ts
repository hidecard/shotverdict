import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { chromium, firefox, webkit } from 'playwright';
import type { Browser, BrowserContext, BrowserType, Page, Request, Route } from 'playwright';
import { expandText } from './expand';
import { attachSuggestedFix } from './fixes';
import { parseBooleanOption, parseRenderWorkers, parseScenarios, parseTimingBudgetMs, parseWorkers } from './config';
import { AssetCache, assetCacheKey, isCacheableAssetRequest, isCacheableAssetResponse, replayHeaders } from './asset-cache';
import type { CachedAsset } from './asset-cache';
import { stressScriptText } from './stress';
import { FOCUS_MAX_ELEMENTS, focusCheckActive, focusSetup, focusTeardown } from './focus';
import type { FocusActiveResult, FocusSetupResult } from './focus';
import { assessPageShape } from './guard';
import type { PageShape } from './guard';
import { assertUrlAllowed, networkBlockReason, resolveNetworkPolicy } from './network';
import type { ResolvedNetworkPolicy } from './network';
import { probe } from './probe';
import { unbrokenProbe } from './unbroken';
import { compareFontScale, parseFontScales } from './font-scale';
import { reducedMotionProbe } from './motion';
import { classifyRequest, summarizeNetworkInventory, summarizeRouteNetwork } from './network-inventory';
import {
  checkCookies,
  checkResponseHeaders,
  computeSecuritySummary,
  externalResourcesProbe,
  isResponseFinding,
  isSecurityCheck,
  matchesSensitiveRoute,
  profileSeverity,
  securityProbe,
} from './security';
import { parseProxy, resolveProxy } from './proxy';
import { parsePlugins, pluginInfos, runPlugin } from './plugin';
import type { ShotVerdictPlugin } from './plugin';
import type { ProxyInput, ProxySettings } from './proxy';
import type {
  BrowserEngine,
  CheckId,
  FrameworkInfo,
  TimingSummary,
  CheckTarget,
  ExternalResource,
  IgnoreRule,
  ChangedOnlyInfo,
  NetworkPolicyName,
  NetworkRequestRecord,
  RouteExternalResources,
  RouteNetworkInventory,
  Scenario,
  SecurityProfile,
  StressScript,
  StorybookInfo,
  Finding,
  RawFinding,
  RenderResult,
  RunResult,
  Severity,
  Theme,
  Viewport,
} from './types';
import { BROWSER_ENGINES, STRESS_SCRIPTS, checkLabel } from './types';

export interface RunOptions {
  /** URLs to check, or { url, name } targets (Storybook stories). */
  targets: Array<string | CheckTarget>;
  /** Browser engine to render with. Default "chromium". */
  browser?: BrowserEngine;
  /** Storybook discovery info, carried into the result/report. */
  storybook?: StorybookInfo;
  viewports: Viewport[];
  themes: Theme[];
  ignoreSelectors?: string[];
  severityOverrides?: Partial<Record<CheckId, Severity | 'off'>>;
  /**
   * When > 0, every route/viewport/theme is rendered a second time with
   * visible text lengthened by this percent (pseudo-localization), and
   * the same checks run on the expanded render. Findings from those
   * renders carry `expansionPercent`.
   */
  expandPercent?: number;
  /**
   * When > 100, every route/viewport/theme is also rendered with the
   * root font-size scaled to this percent (injected
   * `html { font-size: X% !important }`), simulating a user who
   * raised their browser font size. rem/em layouts grow; px-sized
   * text does not. Combined with expandPercent, both stresses apply
   * (normal, expanded, font-scaled, expanded+font-scaled renders).
   * Findings from those renders carry `fontScale`.
   */
  fontScale?: number | number[];
  /** Font-scale sweep shortcut: render at 130/150/200% (v2.5.0). */
  fontScaleSweep?: boolean;
  /** Directory annotated screenshots are written to. Omit to skip screenshots. */
  screenshotDir?: string;
  /** Navigation timeout per page, ms. Default 30000. */
  timeoutMs?: number;
  /**
   * Browser proxy: a URL string ("http://host:3128",
   * "socks5://host:1080", credentials may be embedded) or resolved
   * ProxySettings. When omitted, HTTPS_PROXY / HTTP_PROXY from the
   * environment are honoured; localhost/127.0.0.1 and NO_PROXY hosts
   * always bypass it.
   */
  proxy?: ProxyInput | ProxySettings;
  /** Passive-security severity profile. Default "balanced". */
  securityProfile?: SecurityProfile;
  /** Only security checks, one render per route (no layout/focus/console). */
  securityOnly?: boolean;
  /** Route patterns that must send Cache-Control: no-store. */
  sensitiveRoutes?: string[];
  /** Per-finding ignore rules (reason required; validated in config). */
  ignoreRules?: IgnoreRule[];
  /**
   * SSRF network policy: a name, or a resolved policy with
   * allowed/blocked hosts. Default allow-private (local dev), but
   * cloud metadata hosts are always blocked unless explicitly allowed.
   */
  networkPolicy?: NetworkPolicyName | ResolvedNetworkPolicy;
  /**
   * Interactive-state scenarios: each adds renders (per viewport/theme,
   * normal text/font) with click/hover/fill actions applied before
   * checks, labelled `scenario`. A failed action marks the render
   * INCOMPLETE. Not combined with expand/font-scale/stress passes;
   * ignored in security-only mode.
   */
  scenarios?: Scenario[];
  /**
   * Add Arabic-RTL + Devanagari script-stress renders per
   * viewport/theme (labelled `stressScript`). Ignored in
   * security-only mode.
   */
  stressScripts?: boolean;
  /**
   * Add prefers-reduced-motion: reduce renders per viewport/theme
   * (labelled reducedMotion) running only the reduced-motion check:
   * animations/transitions/smooth scrolling that still run under the
   * preference. Emulated at context level, before navigation, so
   * load-time matchMedia checks see it. Ignored in security-only mode.
   */
  reducedMotion?: boolean;
  /**
   * Custom-check plugins: [{ name, check(ctx) }]. `name` becomes the
   * check id; check runs once per render (except reduced-motion
   * renders) with the loaded Playwright page. Findings flow through
   * severityOverrides / ignore rules / baseline / SARIF / report
   * like built-ins. A throwing plugin marks the render INCOMPLETE.
   * See src/plugin.ts for the full contract.
   */
  plugins?: ShotVerdictPlugin[];
  /**
   * Route-level parallelism (v1.7.0, --workers): routes checked
   * concurrently, 1-16, default 1.
   */
  workers?: number;
  /**
   * Within-route render parallelism (v2.0.0, --render-workers):
   * renders of one route (viewport x theme x pass) checked
   * concurrently, 1-16, default 1. Peak concurrent pages is
   * workers x renderWorkers. Render order, finding ids and
   * once-per-route security/network capture stay deterministic at
   * any count: every normal render collects a security/network
   * candidate and the first successful one in render order wins,
   * exactly as the sequential run chose it.
   */
  renderWorkers?: number;
  /**
   * Pool and reuse browser contexts keyed by viewport/theme/
   * reduced-motion (v2.0.0, --reuse-contexts, default false).
   * Cookies reset to the storageState (or cleared) and permissions
   * cleared between renders; localStorage/IndexedDB/service
   * workers/HTTP cache persist in the pooled context, so isolation
   * is weaker than a fresh context per render. Opt-in.
   */
  reuseContexts?: boolean;
  /**
   * In-memory static-asset cache (v2.0.0, --cache, default false):
   * GET script/stylesheet/font/image responses served from memory
   * on later renders. Documents, Cookie/Authorization requests and
   * Set-Cookie / no-store / private / no-cache responses are never
   * cached. See src/asset-cache.ts.
   */
  cache?: boolean;
  /**
   * Whole-run wall-clock budget in ms (v2.0.0, --timing-budget).
   * Recorded as timing.budget; exceeding it fails CLI/MCP/Vite
   * gates even when every check passes.
   */
  timingBudgetMs?: number;
  /**
   * Playwright storageState JSON path for authenticated checks
   * (v1.7.0). Loaded into every browser context; contents are
   * never recorded in the result/evidence.
   */
  storageState?: string;
  /** Framework adapter facts carried into the result/evidence. */
  framework?: FrameworkInfo;
  /** Changed-only selection facts carried into the result/evidence (v1.8.0). */
  changedOnly?: ChangedOnlyInfo;
  onProgress?: (message: string) => void;
}

/** True when an ignore rule suppresses this finding on this route. */
export function ignoreRuleMatches(
  rule: IgnoreRule,
  finding: { check: string; selector: string },
  route: string
): boolean {
  if (rule.check !== '*' && rule.check !== finding.check) return false;
  if (rule.selector !== '*' && rule.selector !== finding.selector) return false;
  if (rule.route && !matchesSensitiveRoute(route, [rule.route]) && !route.includes(rule.route)) {
    return false;
  }
  return true;
}

/** True when a scenario applies to this route/story (no routes = all). */
export function scenarioApplies(
  scenario: Scenario,
  route: string,
  routeName?: string
): boolean {
  if (!scenario.routes || scenario.routes.length === 0) return true;
  return scenario.routes.some(
    (pattern) =>
      matchesSensitiveRoute(route, [pattern]) !== undefined ||
      route.includes(pattern) ||
      (routeName !== undefined &&
        (matchesSensitiveRoute(routeName, [pattern]) !== undefined ||
          routeName.includes(pattern)))
  );
}

const MAX_SCREENSHOTS_PER_RENDER = 40;

const ENGINE_TYPES: Record<BrowserEngine, BrowserType> = { chromium, firefox, webkit };

const ENGINE_LABELS: Record<BrowserEngine, string> = {
  chromium: 'Chromium',
  firefox: 'Firefox',
  webkit: 'WebKit',
};

/** Exact command that installs an engine (plus OS deps on Linux). */
export function engineInstallCommand(engine: BrowserEngine): string {
  return process.platform === 'linux'
    ? `npx playwright install --with-deps ${engine}`
    : `npx playwright install ${engine}`;
}

function engineExecutableCandidates(engine: BrowserEngine): string[] {
  const candidates: string[] = [];
  const envVar = `SHOTVERDICT_${engine.toUpperCase()}_PATH`;
  if (process.env[envVar]) candidates.push(process.env[envVar] as string);
  if (engine === 'chromium' && process.env.CHROME_PATH) {
    candidates.push(process.env.CHROME_PATH);
  }
  // Executable layouts inside a Playwright browser cache entry.
  const layouts: Record<BrowserEngine, string[]> = {
    chromium: [
      path.join('chrome-linux', 'chrome'),
      path.join('chrome-linux', 'headless_shell'),
      path.join('chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
      path.join('chrome-win', 'chrome.exe'),
    ],
    firefox: [
      path.join('firefox', 'firefox'),
      path.join('firefox', 'Nightly.app', 'Contents', 'MacOS', 'firefox'),
      path.join('firefox', 'firefox.exe'),
    ],
    webkit: [
      'pw_run.sh',
      path.join('Playwright.app', 'Contents', 'MacOS', 'Playwright'),
      'Playwright.exe',
    ],
  };
  const cacheRoots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH || '',
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : '',
  ].filter(Boolean);
  for (const root of cacheRoots) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root).sort().reverse()) {
      if (!entry.startsWith(engine)) continue;
      for (const rel of layouts[engine]) candidates.push(path.join(root, entry, rel));
    }
  }
  return candidates;
}

/** True when an executable for the engine exists in the Playwright cache. */
export function engineInstalled(engine: BrowserEngine): boolean {
  try {
    if (fs.existsSync(ENGINE_TYPES[engine].executablePath())) return true;
  } catch {
    /* fall through to the cache scan */
  }
  return engineExecutableCandidates(engine).some((c) => fs.existsSync(c));
}

export interface EngineStatus {
  engine: BrowserEngine;
  /** An executable for this engine exists on this machine. */
  installed: boolean;
  /** The engine actually launched (installed is not proof it runs). */
  ok: boolean;
  version?: string;
  executablePath?: string;
  error?: string;
  /** Exact command to install/fix this engine. */
  installCommand: string;
}

/**
 * Doctor probe for every engine: installed? launches? version?
 * Launching is the only honest proof — a downloaded WebKit without its
 * OS libraries is "installed" but cannot run.
 */
export async function engineStatuses(): Promise<EngineStatus[]> {
  const statuses: EngineStatus[] = [];
  for (const engine of BROWSER_ENGINES) {
    const status: EngineStatus = {
      engine,
      installed: engineInstalled(engine),
      ok: false,
      installCommand: engineInstallCommand(engine),
    };
    try {
      status.executablePath = ENGINE_TYPES[engine].executablePath();
    } catch {
      /* no executable path known */
    }
    try {
      const browser = await launchBrowser(undefined, process.env, engine);
      try {
        status.ok = true;
        status.installed = true;
        status.version = browser.version();
      } finally {
        await browser.close().catch(() => undefined);
      }
    } catch (err) {
      status.error = (err as Error).message.split('\n')[0];
    }
    statuses.push(status);
  }
  return statuses;
}

/**
 * Launch a browser engine (Chromium by default). Falls back to a
 * previously downloaded Playwright build of the same engine (or a
 * system executable via SHOTVERDICT_<ENGINE>_PATH) when the exact
 * build for this Playwright version has not been downloaded, so the
 * tool still works offline after any earlier `playwright install`.
 * When the engine cannot launch, the error names the exact install
 * command for that engine.
 */
export async function launchBrowser(
  proxy?: ProxyInput | ProxySettings,
  env: Record<string, string | undefined> = process.env,
  engine: BrowserEngine = 'chromium'
): Promise<Browser> {
  // Explicit proxy wins; otherwise fall back to HTTPS_PROXY/HTTP_PROXY.
  // (CLI/config precedence is resolved earlier, in resolveOptions.)
  const proxySettings =
    proxy !== undefined ? parseProxy(proxy, 'proxy option', env) : resolveProxy(undefined, undefined, env);
  const launchOptions = proxySettings ? { proxy: proxySettings } : {};
  const browserType = ENGINE_TYPES[engine];
  try {
    return await browserType.launch(launchOptions);
  } catch (firstError) {
    for (const executablePath of engineExecutableCandidates(engine)) {
      if (executablePath && fs.existsSync(executablePath)) {
        try {
          return await browserType.launch({ executablePath, ...launchOptions });
        } catch {
          /* try next candidate */
        }
      }
    }
    const detail = (firstError as Error).message;
    const missingDeps = /missing dependencies|Host system is missing/i.test(detail);
    throw new Error(
      `Could not launch ${ENGINE_LABELS[engine]} (--browser ${engine}). ` +
        (missingDeps
          ? 'The browser is downloaded but OS libraries it needs are missing. '
          : 'It is probably not installed yet. ') +
        `Run: ${engineInstallCommand(engine)}\n` +
        'Original error: ' + detail.split('\n').filter(Boolean)[0]
    );
  }
}

function slugify(value: string): string {
  return value.replace(/^https?:\/\//, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'page';
}

async function autoScroll(page: Page): Promise<void> {
  // Trigger lazy-loaded images/content, then return to the top.
  try {
    await page.evaluate(async () => {
      const step = Math.max(200, Math.floor(window.innerHeight / 2));
      let y = 0;
      for (let i = 0; i < 24; i++) {
        y += step;
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 40));
        if (y >= document.documentElement.scrollHeight) break;
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(150);
  } catch {
    /* page may have navigated; checks will surface real problems */
  }
}

/**
 * Draw a labelled box around the finding's element and screenshot a
 * crop around it. Returns the screenshot file name, or undefined.
 */
async function annotatedScreenshot(
  page: Page,
  finding: Finding,
  screenshotDir: string,
  index: number
): Promise<string | undefined> {
  const fileName =
    slugify(finding.route) + '-' + finding.viewport.name + '-' + finding.theme +
    (finding.expansionPercent ? '-expand' + finding.expansionPercent : '') +
    (finding.fontScale ? '-font' + finding.fontScale : '') +
    (finding.scenario ? '-scenario-' + slugify(finding.scenario) : '') +
    (finding.stressScript ? '-stress-' + finding.stressScript : '') +
    (finding.reducedMotion ? '-reduced-motion' : '') + '-' +
    finding.check + '-' + index + '.png';
  const filePath = path.join(screenshotDir, fileName);
  try {
    const box = await page.evaluate(
      (args: { selector: string; label: string; severity: string }) => {
        document.querySelectorAll('[data-shotverdict-overlay]').forEach((n) => n.remove());
        let el: Element | null = null;
        try {
          el = document.querySelector(args.selector);
        } catch {
          el = null;
        }
        if (el) el.scrollIntoView({ block: 'center', inline: 'center' });
        const rect = el
          ? el.getBoundingClientRect()
          : { x: 8, y: 8, width: Math.min(360, window.innerWidth - 16), height: 44 };
        const color = args.severity === 'error' ? '#e11d48' : args.severity === 'warn' ? '#d97706' : '#2563eb';
        const overlay = document.createElement('div');
        overlay.setAttribute('data-shotverdict-overlay', '1');
        overlay.style.cssText =
          'position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;' +
          'left:' + rect.x + 'px;top:' + rect.y + 'px;width:' + Math.max(rect.width, 24) +
          'px;height:' + Math.max(rect.height, 24) + 'px;border:3px solid ' + color + ';' +
          'background:rgba(225,29,72,0.08);border-radius:4px;';
        const chip = document.createElement('div');
        chip.textContent = args.label;
        chip.style.cssText =
          'position:absolute;left:-3px;top:-26px;background:' + color + ';color:#fff;' +
          'font:600 12px/1.4 system-ui,sans-serif;padding:2px 8px;border-radius:4px;white-space:nowrap;';
        overlay.appendChild(chip);
        document.body.appendChild(overlay);
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      },
      {
        selector: finding.selector,
        label: checkLabel(finding.check) + ' (' + finding.severity + ')',
        severity: finding.severity,
      }
    );
    await page.waitForTimeout(60);
    const viewport = page.viewportSize() || { width: 1280, height: 800 };
    const pad = 36;
    const clipX = Math.max(0, Math.floor(box.x - pad));
    const clipY = Math.max(0, Math.floor(box.y - pad - 14));
    const clipWidth = Math.max(80, Math.min(viewport.width - clipX, Math.ceil(box.width + pad * 2)));
    const clipHeight = Math.max(80, Math.min(viewport.height - clipY, Math.ceil(box.height + pad * 2 + 14)));
    await page.screenshot({
      path: filePath,
      clip: { x: clipX, y: clipY, width: clipWidth, height: clipHeight },
    });
    await page.evaluate(() => {
      document.querySelectorAll('[data-shotverdict-overlay]').forEach((n) => n.remove());
    });
    return fileName;
  } catch {
    return undefined;
  }
}

/**
 * Tab through the page's focusable elements (cap FOCUS_MAX_ELEMENTS)
 * with real Tab presses and collect focus-visible findings. Real
 * keys matter: `:focus-visible` only matches for keyboard focus, so
 * programmatic .focus() would judge a different style than a
 * keyboard user sees.
 */
async function focusVisibleFindings(
  page: Page,
  ignoreSelectors: string[]
): Promise<RawFinding[]> {
  const findings: RawFinding[] = [];
  let setup: FocusSetupResult;
  try {
    setup = await page.evaluate(focusSetup, {
      ignoreSelectors,
      maxElements: FOCUS_MAX_ELEMENTS,
    });
  } catch {
    return findings;
  }
  if (setup.candidates === 0) {
    await page.evaluate(focusTeardown).catch(() => undefined);
    return findings;
  }
  // Extra presses cover tab stops that are not candidates (iframes,
  // elements past the cap, widgets); stop early when every candidate
  // was checked, focus cycles back to the start, or focus leaves the
  // page (body) after having landed somewhere.
  const maxPresses = setup.candidates + 15;
  let seenFocused = false;
  let emptyStreak = 0;
  const seenActive = new Set<string>();
  try {
    for (let press = 0; press < maxPresses; press++) {
      await page.keyboard.press('Tab');
      // Let focus styles/transitions settle one frame before judging.
      await page
        .evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => resolve(undefined))
            )
        )
        .catch(() => undefined);
      const active: FocusActiveResult = await page
        .evaluate(focusCheckActive)
        .catch(() => ({ focusedCandidate: false, checked: 0, activeSelector: '' }));
      if (active.finding && findings.length < 25) findings.push(active.finding);
      if (active.checked >= setup.candidates) break;
      if (active.activeSelector) {
        seenFocused = true;
        emptyStreak = 0;
        if (seenActive.has(active.activeSelector) && !active.focusedCandidate) break;
        seenActive.add(active.activeSelector);
      } else if (seenFocused) {
        // Focus left the document (browser chrome / end of tab order).
        emptyStreak += 1;
        if (emptyStreak >= 2) break;
      }
    }
  } finally {
    await page.evaluate(focusTeardown).catch(() => undefined);
  }
  return findings;
}

export async function runChecks(options: RunOptions): Promise<RunResult> {
  const ignoreSelectors = options.ignoreSelectors || [];
  const overrides = options.severityOverrides || {};
  const timeoutMs = options.timeoutMs || 30000;
  const securityProfile: SecurityProfile = options.securityProfile || 'balanced';
  const securityOnly = Boolean(options.securityOnly);
  const sensitiveRoutes = options.sensitiveRoutes || [];
  const ignoreRules = options.ignoreRules || [];
  // Validate plugins before any browser work: a malformed plugin is
  // a usage error, never a render that silently skips the check.
  const plugins = parsePlugins(options.plugins, '"plugins" option');
  for (const rule of ignoreRules) {
    if (!rule.reason || !rule.reason.trim()) {
      throw new Error(
        `Ignore rule for check "${rule.check}" selector "${rule.selector}" has no reason: ` +
          'every ignored finding needs a written reason (config "ignore").'
      );
    }
  }
  const networkPolicy: ResolvedNetworkPolicy =
    options.networkPolicy && typeof options.networkPolicy === 'object'
      ? options.networkPolicy
      : resolveNetworkPolicy({}, options.networkPolicy);
  // SSRF guard first, before any browser/network work: a blocked
  // target is a usage error (CLI exit 2), never a load error finding.
  for (const rawTarget of options.targets) {
    assertUrlAllowed(typeof rawTarget === 'string' ? rawTarget : rawTarget.url, networkPolicy);
  }
  const workers = options.workers !== undefined ? parseWorkers(options.workers, '"workers" option') : 1;
  const renderWorkers =
    options.renderWorkers !== undefined
      ? parseRenderWorkers(options.renderWorkers, '"renderWorkers" option')
      : 1;
  const reuseContexts =
    options.reuseContexts !== undefined
      ? parseBooleanOption(options.reuseContexts, '"reuseContexts" option')
      : false;
  const cacheEnabled =
    options.cache !== undefined ? parseBooleanOption(options.cache, '"cache" option') : false;
  const timingBudgetMs =
    options.timingBudgetMs !== undefined
      ? parseTimingBudgetMs(options.timingBudgetMs, '"timingBudgetMs" option')
      : undefined;
  let storageStatePath: string | undefined;
  // Initial cookies from the storageState, re-applied when a pooled
  // context is reset between renders (--reuse-contexts). Contents
  // never enter the result/evidence.
  let storageCookies: unknown[] | undefined;
  if (options.storageState) {
    storageStatePath = path.resolve(options.storageState);
    if (!fs.existsSync(storageStatePath)) {
      throw new Error(
        `storageState file not found: ${storageStatePath}. ` +
          'Create one from a logged-in Playwright session (context.storageState({ path })) ' +
          'and point --storage-state / config "auth.storageState" at it. Treat the file as a secret.'
      );
    }
    let parsedState: unknown;
    try {
      parsedState = JSON.parse(fs.readFileSync(storageStatePath, 'utf8'));
    } catch (err) {
      throw new Error(`storageState file is not valid JSON: ${storageStatePath} (${(err as Error).message})`);
    }
    const state = parsedState as Record<string, unknown>;
    if (
      !state || typeof state !== 'object' ||
      (state.cookies !== undefined && !Array.isArray(state.cookies)) ||
      (state.origins !== undefined && !Array.isArray(state.origins)) ||
      (state.cookies === undefined && state.origins === undefined)
    ) {
      throw new Error(
        `storageState file does not look like Playwright storage state (needs "cookies" and/or "origins" arrays): ${storageStatePath}`
      );
    }
    if (Array.isArray(state.cookies)) storageCookies = state.cookies;
  }
  const runStartedAt = Date.now();
  if (options.screenshotDir) fs.mkdirSync(options.screenshotDir, { recursive: true });

  // Resolve once: explicit option, else HTTPS_PROXY/HTTP_PROXY.
  const proxySettings =
    options.proxy !== undefined
      ? parseProxy(options.proxy, 'proxy option')
      : resolveProxy(undefined, undefined);
  const engine: BrowserEngine = options.browser || 'chromium';
  const browser = await launchBrowser(proxySettings, process.env, engine);
  let renders: RenderResult[] = [];
  // Header/cookie findings already emitted, keyed by document
  // origin+path + check + selector + measured values. Routes that
  // share a document path (Storybook story iframes differ only by
  // query) would otherwise repeat identical header warnings per story.
  const seenResponseFindings = new Set<string>();
  const externalResources: RouteExternalResources[] = [];
  const networkInventory: RouteNetworkInventory[] = [];
  let ignoredCount = 0;

  // ---- Performance (v2.0.0): asset cache + context pool ----
  const assetCache = new AssetCache();
  const assetCachePending = new Map<string, Promise<CachedAsset | undefined>>();
  const contextStats = { created: 0, reused: 0 };
  const idleContexts = new Map<string, BrowserContext[]>();
  const contextKeyFor = (viewport: Viewport, theme: Theme, reduced: boolean): string =>
    `${viewport.width}x${viewport.height}|${theme}|${reduced ? 'reduce' : 'normal'}`;

  // SSRF guard + optional asset cache, installed once per context
  // (a pooled context keeps its handler across renders). The guard
  // covers subresources/redirects too: a page must not make the
  // scanner fetch cloud metadata (always) or, under public-only,
  // private/link-local addresses.
  const installRouteHandler = async (context: BrowserContext): Promise<void> => {
    await context.route('**/*', async (route: Route) => {
      const request = route.request();
      const requestUrl = request.url();
      if (networkBlockReason(requestUrl, networkPolicy)) {
        await route.abort('blockedbyclient').catch(() => undefined);
        return;
      }
      if (
        !cacheEnabled ||
        !isCacheableAssetRequest({
          method: request.method(),
          resourceType: request.resourceType(),
          url: requestUrl,
          headers: request.headers(),
        })
      ) {
        await route.continue().catch(() => undefined);
        return;
      }
      const key = assetCacheKey(requestUrl, request.headers());
      const fulfillFrom = async (entry: CachedAsset): Promise<void> => {
        await route
          .fulfill({ status: entry.status, headers: entry.headers, body: entry.body })
          .catch(() => route.abort('failed').catch(() => undefined));
      };
      const hit = assetCache.get(key);
      if (hit) {
        await fulfillFrom(hit);
        return;
      }
      // In-flight dedupe: parallel renders asking for the same asset
      // wait for the first fetch instead of refetching it.
      const pending = assetCachePending.get(key);
      if (pending) {
        const entry = await pending.catch(() => undefined);
        if (entry) {
          assetCache.hits += 1;
          await fulfillFrom(entry);
          return;
        }
        // First fetch was not cacheable/failed: fall through and
        // fetch this request normally below.
      }
      assetCache.misses += 1;
      let resolvePending: (entry: CachedAsset | undefined) => void = () => undefined;
      const pendingPromise = new Promise<CachedAsset | undefined>((resolve) => {
        resolvePending = resolve;
      });
      assetCachePending.set(key, pendingPromise);
      try {
        const response = await route.fetch();
        const responseHeaders = response.headers();
        const cacheable =
          response.url() === requestUrl &&
          isCacheableAssetResponse({ status: response.status(), headers: responseHeaders });
        if (!cacheable) {
          resolvePending(undefined);
          await route.fulfill({ response }).catch(() => route.abort('failed').catch(() => undefined));
          return;
        }
        const body = await response.body();
        const entry: CachedAsset = {
          status: response.status(),
          headers: replayHeaders(responseHeaders),
          body,
        };
        assetCache.set(key, entry);
        resolvePending(entry);
        await fulfillFrom(entry);
      } catch {
        resolvePending(undefined);
        await route.abort('failed').catch(() => undefined);
      } finally {
        if (assetCachePending.get(key) === pendingPromise) assetCachePending.delete(key);
      }
    });
  };

  const createContext = async (
    viewport: Viewport,
    theme: Theme,
    reduced: boolean
  ): Promise<BrowserContext> => {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      colorScheme: theme,
      // Emulate before navigation: CSS media queries and
      // load-time matchMedia() checks must both see reduce.
      ...(reduced ? { reducedMotion: 'reduce' as const } : {}),
      deviceScaleFactor: viewport.width <= 600 ? 2 : 1,
      // Proxy at context level as well as launch: Chromium applies
      // the bypass list (localhost / NO_PROXY) here; launch-level
      // bypass alone is ignored by some Playwright/Chromium
      // combinations, which would send local dev-server checks
      // through the proxy.
      ...(proxySettings ? { proxy: proxySettings } : {}),
      // Authenticated session (cookies/localStorage). The file
      // contents never enter the result/evidence.
      ...(storageStatePath ? { storageState: storageStatePath } : {}),
    });
    contextStats.created += 1;
    await installRouteHandler(context);
    return context;
  };

  const acquireContext = async (
    viewport: Viewport,
    theme: Theme,
    reduced: boolean
  ): Promise<{ context: BrowserContext; key: string }> => {
    const key = contextKeyFor(viewport, theme, reduced);
    if (reuseContexts) {
      const idle = idleContexts.get(key);
      while (idle && idle.length > 0) {
        const context = idle.pop() as BrowserContext;
        try {
          // Reset what can be reset: pages, cookies (back to the
          // storageState, or cleared), permissions. localStorage/
          // IndexedDB/service workers/HTTP cache persist — that is
          // the documented --reuse-contexts trade-off.
          for (const page of context.pages()) await page.close().catch(() => undefined);
          await context.clearCookies();
          await context.clearPermissions().catch(() => undefined);
          if (storageCookies && storageCookies.length > 0) {
            await context.addCookies(storageCookies as never[]);
          }
          contextStats.reused += 1;
          return { context, key };
        } catch {
          await context.close().catch(() => undefined);
        }
      }
    }
    return { context: await createContext(viewport, theme, reduced), key };
  };

  const releaseContext = async (
    context: BrowserContext,
    key: string,
    healthy: boolean,
    page?: Page
  ): Promise<void> => {
    if (page) await page.close().catch(() => undefined);
    if (!reuseContexts || !healthy) {
      await context.close().catch(() => undefined);
      return;
    }
    const idleTotal = [...idleContexts.values()].reduce((n, list) => n + list.length, 0);
    if (idleTotal >= workers * renderWorkers) {
      await context.close().catch(() => undefined);
      return;
    }
    const idle = idleContexts.get(key) || [];
    idle.push(context);
    idleContexts.set(key, idle);
  };

  const closeIdleContexts = async (): Promise<void> => {
    const all = [...idleContexts.values()].flat();
    idleContexts.clear();
    await Promise.all(all.map((context) => context.close().catch(() => undefined)));
  };
  // Security-only: one render per route is enough (security findings
  // do not depend on viewport/theme/text stress).
  const viewports = securityOnly ? options.viewports.slice(0, 1) : options.viewports;
  const themes = securityOnly ? options.themes.slice(0, 1) : options.themes;
  const expandPercent =
    !securityOnly && options.expandPercent && options.expandPercent > 0
      ? options.expandPercent
      : undefined;
  const fontScales = securityOnly
    ? []
    : options.fontScaleSweep
      ? [130, 150, 200]
      : options.fontScale !== undefined &&
          !(Array.isArray(options.fontScale) && options.fontScale.length === 0)
        ? parseFontScales(options.fontScale, 'fontScale')
        : [];
  // Normal render first, then (opt-in) the same render under each
  // stress, so findings can be compared side by side. With both
  // --expand and --font-scale, the combined stress renders too:
  // normal, expanded, font-scaled, expanded+font-scaled.
  const scenarios = securityOnly ? [] : parseScenarios(options.scenarios);
  const stressScripts = !securityOnly && Boolean(options.stressScripts);
  const reducedMotion = !securityOnly && Boolean(options.reducedMotion);
  interface Pass {
    expand?: number;
    fontScale?: number;
    scenario?: Scenario;
    stressScript?: StressScript;
    reducedMotion?: boolean;
  }
  const basePasses: Pass[] = [{ expand: undefined, fontScale: undefined }];
  if (expandPercent) basePasses.push({ expand: expandPercent, fontScale: undefined });
  // Font-scale sweep (v2.5.0): one labelled pass per scale. With
  // --expand too, the combined stress runs at the largest scale
  // only, so the matrix stays bounded.
  for (const scale of fontScales) basePasses.push({ expand: undefined, fontScale: scale });
  if (expandPercent && fontScales.length) {
    basePasses.push({ expand: expandPercent, fontScale: fontScales[fontScales.length - 1] });
  }
  // One route's full render matrix. Workers run several routes
  // concurrently (--workers) and renders inside a route run
  // concurrently up to --render-workers (v2.0.0). Security/network
  // capture stays once-per-route and output order is identical at
  // any worker count: every normal render collects a candidate and
  // the first successful candidate in render order is kept, which
  // is exactly the render the sequential run would have used.
  interface SecurityCandidate {
    /** Index in render.findings where the security segment starts. */
    insertIndex: number;
    findings: Finding[];
    ignored: number;
    /** Response findings in order, for cross-route dedupe at assembly. */
    responseItems: Array<{ key: string; finding?: Finding; ignored: boolean }>;
    external: RouteExternalResources;
  }
  interface RenderOutcome {
    render: RenderResult;
    /** Ignored findings outside the security segment. */
    ignored: number;
    security?: SecurityCandidate;
    network?: RouteNetworkInventory;
  }
  interface TargetOutcome {
    renders: RenderResult[];
    external?: RouteExternalResources;
    network?: RouteNetworkInventory;
    ignored: number;
    /** Outcome whose security candidate was kept (dedupe at assembly). */
    securityOutcome?: RenderOutcome;
  }
  const processTarget = async (
    rawTarget: string | CheckTarget
  ): Promise<TargetOutcome> => {
    {
      const target = typeof rawTarget === 'string' ? rawTarget : rawTarget.url;
      const routeName = typeof rawTarget === 'string' ? undefined : rawTarget.name;
      const isStory = typeof rawTarget !== 'string' && Boolean(rawTarget.story);
      // Scenario/stress passes are additional normal-text renders,
      // labelled, after the base passes (never combined with them).
      const passes: Pass[] = [
        ...basePasses,
        ...scenarios
          .filter((scenario) => scenarioApplies(scenario, target, routeName))
          .map((scenario) => ({ scenario })),
        ...(stressScripts ? STRESS_SCRIPTS.map((stressScript) => ({ stressScript })) : []),
        ...(reducedMotion ? [{ reducedMotion: true }] : []),
      ];
      interface RenderJob {
        viewport: Viewport;
        theme: Theme;
        pass: Pass;
      }
      const jobs: RenderJob[] = [];
      for (const viewport of viewports) {
        for (const theme of themes) {
          for (const pass of passes) jobs.push({ viewport, theme, pass });
        }
      }
      const outcomes: RenderOutcome[] = jobs.map(() => undefined as unknown as RenderOutcome);
      let nextJobIndex = 0;
      const runRenderJob = async (job: RenderJob): Promise<RenderOutcome> => {
            const { viewport, theme, pass } = job;
            const passExpand = pass.expand;
            const passFontScale = pass.fontScale;
            const passScenario = pass.scenario;
            const passStress = pass.stressScript;
            const passReducedMotion = Boolean(pass.reducedMotion);
            // Console/security/focus run once, on the plain base
            // render — scenario/stress renders would duplicate them.
            const isNormalPass =
              !passExpand && !passFontScale && !passScenario && !passStress && !passReducedMotion;
            options.onProgress?.(
              `Checking ${routeName || target} (${viewport.name} ${viewport.width}x${viewport.height}, ${theme}` +
                (passExpand ? `, +${passExpand}% text expansion` : '') +
                (passFontScale ? `, font scale ${passFontScale}%` : '') +
                (passScenario ? `, scenario "${passScenario.name}"` : '') +
                (passStress ? `, script stress ${passStress}` : '') +
                (passReducedMotion ? ', reduced motion' : '') + ')'
            );
            const renderStartedAt = Date.now();
            const { context, key: contextKey } = await acquireContext(
              viewport,
              theme,
              passReducedMotion
            );
            const page = await context.newPage();
            const consoleErrors: string[] = [];
            page.on('console', (msg) => {
              if (msg.type() === 'error') consoleErrors.push(msg.text());
            });
            page.on('pageerror', (err) => {
              consoleErrors.push(err.message);
            });
            // Network inventory capture (first successful normal
            // render per route only). Raw records are classified at
            // commit time against the final document URL, so a
            // redirect to another origin re-bases first/third-party.
            const captureNetwork = isNormalPass;
            interface RawRequest {
              url: string;
              method: string;
              resourceType: string;
              status?: number;
              failure?: string;
              responseBytes?: number;
            }
            const rawRequests = new Map<Request, RawRequest>();
            const sizePromises: Array<Promise<void>> = [];
            if (captureNetwork) {
              page.on('request', (request) => {
                rawRequests.set(request, {
                  url: request.url(),
                  method: request.method(),
                  resourceType: request.resourceType(),
                });
              });
              page.on('response', (response) => {
                const record = rawRequests.get(response.request());
                if (record) record.status = response.status();
              });
              page.on('requestfailed', (request) => {
                const record = rawRequests.get(request);
                if (record) {
                  record.failure = request.failure()?.errorText || 'request failed';
                }
              });
              page.on('requestfinished', (request) => {
                const record = rawRequests.get(request);
                if (!record) return;
                sizePromises.push(
                  request
                    .sizes()
                    .then((sizes) => {
                      if (sizes.responseBodySize > 0) {
                        record.responseBytes = sizes.responseBodySize;
                      }
                    })
                    .catch(() => undefined)
                );
              });
            }
            const render: RenderResult = {
              route: target,
              routeName,
              viewport,
              theme,
              expansionPercent: passExpand,
              fontScale: passFontScale,
              scenario: passScenario?.name,
              stressScript: passStress,
              reducedMotion: passReducedMotion || undefined,
              findings: [],
            };
            let outcomeIgnored = 0;
            let securityCandidate: SecurityCandidate | undefined;
            let networkCandidate: RouteNetworkInventory | undefined;
            try {
              const mainResponse = await page.goto(target, { waitUntil: 'load', timeout: timeoutMs });
              await page.waitForTimeout(300);
              // Webfonts change glyph coverage and metrics; wait for
              // them (bounded) so tofu/line-clipping measure the real
              // rendered fonts, not a fallback flash.
              await page
                .evaluate(async () => {
                  await Promise.race([
                    document.fonts.ready,
                    new Promise((resolve) => setTimeout(resolve, 3000)),
                  ]);
                })
                .catch(() => undefined);
              // False-clean guard: a block/error/intercept page loads
              // "successfully" but is not the app, and its near-empty
              // DOM would pass every check. Mark it INCOMPLETE and
              // skip the checks instead of reporting it clean.
              const shape: PageShape = await page.evaluate(() => ({
                title: document.title.trim(),
                elementCount: document.getElementsByTagName('*').length,
                textLength: (document.body ? document.body.innerText : '')
                  .replace(/\s+/g, ' ')
                  .trim().length,
              }));
              // Story iframes are legitimately near-empty (one button,
              // no title): the guard would mark every small story
              // INCOMPLETE, so stories skip it — discovery already
              // proved the Storybook index is reachable.
              render.incomplete = isStory ? undefined : assessPageShape(shape);
              if (!render.incomplete) {
                if (passScenario) {
                  // Interactive state first, then checks measure the
                  // state the user actually reached. A failed action
                  // is INCOMPLETE, never a silent base-state check
                  // labelled as the scenario.
                  try {
                    for (const action of passScenario.actions) {
                      const timeout = action.timeoutMs ?? 5000;
                      const locator = action.selector
                        ? page.locator(action.selector).first()
                        : undefined;
                      if (action.type === 'click') {
                        await locator!.click({ timeout });
                      } else if (action.type === 'hover') {
                        await locator!.hover({ timeout });
                      } else if (action.type === 'fill') {
                        await locator!.fill(action.value ?? '', { timeout });
                      } else if (action.type === 'waitForSelector') {
                        await locator!.waitFor({ state: 'visible', timeout });
                      } else if (action.type === 'waitForText') {
                        const textLocator = action.selector
                          ? page.locator(action.selector).filter({ hasText: action.text }).first()
                          : page.getByText(action.text as string).first();
                        await textLocator.waitFor({ state: 'visible', timeout });
                      } else if (action.type === 'pressKey') {
                        if (locator) await locator.press(action.key as string, { timeout });
                        else await page.keyboard.press(action.key as string);
                      } else if (action.type === 'upload') {
                        // Set a local test file on the file input
                        // (LiveView live_file_input etc.). The file
                        // is sent to the target app by the browser,
                        // exactly as a user picking it would — use a
                        // throwaway test file against dev/test only.
                        await locator!.setInputFiles(action.value as string, { timeout });
                      } else if (action.type === 'assertVisible') {
                        const assertLocator =
                          action.selector && action.text
                            ? page.locator(action.selector).filter({ hasText: action.text }).first()
                            : action.selector
                              ? locator!
                              : page.getByText(action.text as string).first();
                        try {
                          await assertLocator.waitFor({ state: 'visible', timeout });
                        } catch {
                          throw new Error(
                            `assertVisible failed: ${action.selector ? `selector "${action.selector}"` : ''}` +
                              `${action.selector && action.text ? ' with ' : ''}` +
                              `${action.text ? `text "${action.text}"` : ''} is not visible`
                          );
                        }
                      }
                      await page.waitForTimeout(150);
                    }
                    await page.waitForTimeout(150);
                  } catch (err) {
                    render.incomplete =
                      `Scenario "${passScenario.name}" could not be applied on this route: ` +
                      `${(err as Error).message.split('\n')[0]} ` +
                      'The scenario state was not checked and is not clean. ' +
                      'Fix the selector, or limit the scenario with "routes" to routes/stories where it exists.';
                  }
                }
                if (!render.incomplete) {
                  if (passFontScale) {
                    // Scale the root font-size before any check runs, so
                    // rem/em layout is measured at the larger size a
                    // user with a raised browser font setting sees.
                    await page.evaluate((scale: number) => {
                      const style = document.createElement('style');
                      style.setAttribute('data-shotverdict-font-scale', String(scale));
                      style.textContent = 'html { font-size: ' + scale + '% !important; }';
                      document.head.appendChild(style);
                    }, passFontScale);
                    await page.waitForTimeout(100);
                  }
                  if (passExpand) {
                    await page.evaluate(expandText, passExpand);
                    await page.waitForTimeout(100);
                  }
                  if (passStress) {
                    await page.evaluate(stressScriptText, passStress);
                    await page.waitForTimeout(100);
                  }
                  await autoScroll(page);

                  // Findings are collected in three segments so the
                  // once-per-route security segment (middle) can be
                  // kept or discarded at merge time without
                  // disturbing the order of the rest.
                  const rawBefore: RawFinding[] = [];
                  const rawSecurity: Array<{ raw: RawFinding; responseKey?: string }> = [];
                  const rawAfter: RawFinding[] = [];
                  let raw: RawFinding[] = rawBefore;
                  let securityExternal: RouteExternalResources | undefined;
                  if (passReducedMotion) {
                    // Only the reduced-motion check runs in this
                    // render; the layout checks already ran on the
                    // base render and would only duplicate. Verify
                    // the emulation applied — a clean result from a
                    // render where reduce never took effect would be
                    // a false pass.
                    const emulated = await page
                      .evaluate(
                        () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
                      )
                      .catch(() => false);
                    if (!emulated) {
                      render.incomplete =
                        'Reduced-motion emulation did not apply in this browser render ' +
                        '(matchMedia("(prefers-reduced-motion: reduce)") is false), so the ' +
                        'reduced-motion check was not run and this render is not clean.';
                    } else if (overrides['reduced-motion'] !== 'off') {
                      rawBefore.push(...(await page.evaluate(reducedMotionProbe, { ignoreSelectors })));
                    }
                  } else if (!securityOnly) {
                    rawBefore.push(...(await page.evaluate(probe, { ignoreSelectors })));
                    // Long unbroken strings (v2.5.0): URLs/emails/
                    // unspaced phrases clip differently from wrapped
                    // text, especially at scaled font sizes.
                    if (overrides['unbroken-overflow'] !== 'off') {
                      rawBefore.push(
                        ...(await page.evaluate(unbrokenProbe, { ignoreSelectors }))
                      );
                    }
                  }
                  // Console errors (plan check 12), de-duplicated. Only in
                  // the normal render: the stress renders reload the
                  // same page and would report them again.
                  if (isNormalPass && !securityOnly) {
                    const seenConsole = new Set<string>();
                    for (const message of consoleErrors) {
                      const trimmed = message.trim().slice(0, 300);
                      if (!trimmed || seenConsole.has(trimmed)) continue;
                      seenConsole.add(trimmed);
                      if (seenConsole.size > 10) break;
                      raw.push({
                        check: 'console-error',
                        severity: 'warn',
                        selector: 'console',
                        message: 'Console error during load: ' + trimmed,
                        measured: { consoleMessage: trimmed },
                        fixHint: 'Open the browser console on this page and fix the error; it often means a broken script or missing asset.',
                        confidence: 'high',
                        source: 'console',
                      });
                    }
                  }

                  if (isNormalPass) {
                    // DOM security checks (mixed content, insecure forms,
                    // target=_blank, inline script) on the rendered DOM.
                    const domSecurity: RawFinding[] = await page.evaluate(securityProbe, {
                      ignoreSelectors,
                    });
                    for (const finding of domSecurity) rawSecurity.push({ raw: finding });
                    // External-resource inventory (once per route):
                    // which third-party origins this page loads from.
                    const inventory: ExternalResource[] = await page
                      .evaluate(externalResourcesProbe, { ignoreSelectors })
                      .catch(() => []);
                    securityExternal = { route: target, routeName, resources: inventory };
                    // Response security checks (headers + cookies) from
                    // the main document response only — subresource
                    // headers are not judged. Final URL after redirects
                    // decides the scheme (e.g. http -> https upgrade).
                    if (mainResponse) {
                      const finalUrl = mainResponse.url();
                      const headerMap: Record<string, string> = {};
                      const setCookies: string[] = [];
                      for (const header of await mainResponse.headersArray()) {
                        const name = header.name.toLowerCase();
                        if (name === 'set-cookie') {
                          setCookies.push(header.value);
                        } else {
                          headerMap[name] = headerMap[name]
                            ? headerMap[name] + ', ' + header.value
                            : header.value;
                        }
                      }
                      let documentKey = finalUrl;
                      try {
                        const parsed = new URL(finalUrl);
                        documentKey = parsed.origin + parsed.pathname;
                      } catch {
                        /* keep the raw URL as the dedupe key */
                      }
                      const responseFindings = [
                        ...checkResponseHeaders(finalUrl, headerMap, {
                          profile: securityProfile,
                          sensitiveRoutes,
                        }),
                        ...checkCookies(finalUrl, setCookies, { profile: securityProfile }),
                      ];
                      for (const finding of responseFindings) {
                        const key = JSON.stringify([
                          documentKey,
                          finding.check,
                          finding.selector,
                          finding.measured,
                        ]);
                        // Cross-route dedupe happens at assembly in
                        // target order; the candidate carries its key.
                        rawSecurity.push({ raw: finding, responseKey: key });
                      }
                    }
                  }

                  raw = rawAfter;
                  // Focus-visible: tab through focusable elements on
                  // the normal render only — the indicator does not
                  // depend on text length or root font size, and the
                  // stress renders would only duplicate the warnings.
                  if (isNormalPass && !securityOnly && overrides['focus-visible'] !== 'off') {
                    raw.push(...(await focusVisibleFindings(page, ignoreSelectors)));
                  }

                  // Custom-check plugins run on every render except
                  // reduced-motion renders (only that check runs
                  // there, like the layout checks). A throwing or
                  // malformed plugin marks the render INCOMPLETE —
                  // the custom check did not run, so it is not clean —
                  // while built-in findings already collected are
                  // still reported as evidence.
                  if (!passReducedMotion && plugins.length > 0) {
                    for (const plugin of plugins) {
                      if (overrides[plugin.name] === 'off') continue;
                      try {
                        raw.push(
                          ...(await runPlugin(plugin, {
                            page,
                            route: target,
                            url: target,
                            routeName,
                            viewport,
                            theme,
                            expansionPercent: passExpand,
                            fontScale: passFontScale,
                            scenario: passScenario?.name,
                            stressScript: passStress,
                            ignoreSelectors,
                          }))
                        );
                      } catch (err) {
                        const reason =
                          `Custom-check plugin "${plugin.name}" failed on this render: ` +
                          `${(err as Error).message.split('\n')[0]} ` +
                          'That check did not run and this render is not clean. ' +
                          'Fix the plugin (or turn it off with severityOverrides) and re-run.';
                        render.incomplete = render.incomplete
                          ? render.incomplete + ' ' + reason
                          : reason;
                      }
                    }
                  }

                  // Convert one segment of raw findings. Ids are
                  // provisional ('') and reassigned in render order
                  // at assembly, so parallel completion order can
                  // never leak into finding ids.
                  const convertSegment = (
                    items: Array<{ raw: RawFinding; responseKey?: string }>
                  ): {
                    findings: Finding[];
                    ignored: number;
                    responseItems: SecurityCandidate['responseItems'];
                  } => {
                    const findings: Finding[] = [];
                    const responseItems: SecurityCandidate['responseItems'] = [];
                    let ignored = 0;
                    for (const item of items) {
                      const rawFinding = item.raw;
                      const override = overrides[rawFinding.check];
                      if (override === 'off') {
                        if (item.responseKey) {
                          responseItems.push({ key: item.responseKey, ignored: false });
                        }
                        continue;
                      }
                      // Profile maps security severities; explicit
                      // severityOverrides win over the profile.
                      const profiled = profileSeverity(rawFinding, securityProfile);
                      if (profiled === 'off' && !override) {
                        if (item.responseKey) {
                          responseItems.push({ key: item.responseKey, ignored: false });
                        }
                        continue;
                      }
                      // Per-finding ignore rules (reason required in
                      // config): suppressed, but counted and reported.
                      if (ignoreRules.some((rule) => ignoreRuleMatches(rule, rawFinding, target))) {
                        ignored += 1;
                        if (item.responseKey) {
                          responseItems.push({ key: item.responseKey, ignored: true });
                        }
                        continue;
                      }
                      const finding: Finding = {
                        ...rawFinding,
                        severity: override || (profiled === 'off' ? rawFinding.severity : profiled),
                        confidence:
                          rawFinding.confidence ||
                          (rawFinding.check === 'tofu-glyph' || rawFinding.check === 'line-clipping'
                            ? 'medium'
                            : 'high'),
                        source: rawFinding.source || 'rendered-dom',
                        id: '',
                        route: target,
                        routeName,
                        viewport,
                        theme,
                        expansionPercent: passExpand,
                        fontScale: passFontScale,
                        scenario: passScenario?.name,
                        stressScript: passStress,
                        reducedMotion: passReducedMotion || undefined,
                      };
                      attachSuggestedFix(finding);
                      findings.push(finding);
                      if (item.responseKey) {
                        responseItems.push({ key: item.responseKey, finding, ignored: false });
                      }
                    }
                    return { findings, ignored, responseItems };
                  };
                  const beforeSegment = convertSegment(rawBefore.map((rawFinding) => ({ raw: rawFinding })));
                  const securitySegment = convertSegment(rawSecurity);
                  const afterSegment = convertSegment(rawAfter.map((rawFinding) => ({ raw: rawFinding })));
                  render.findings.push(
                    ...beforeSegment.findings,
                    ...securitySegment.findings,
                    ...afterSegment.findings
                  );
                  outcomeIgnored = beforeSegment.ignored + afterSegment.ignored;
                  if (securityExternal) {
                    securityCandidate = {
                      insertIndex: beforeSegment.findings.length,
                      findings: securitySegment.findings,
                      ignored: securitySegment.ignored,
                      responseItems: securitySegment.responseItems,
                      external: securityExternal,
                    };
                  }

                  if (options.screenshotDir) {
                    // Header/cookie findings have no element on the page;
                    // a boxed crop would point at nothing. They carry
                    // their evidence in measured values instead.
                    const toShoot = render.findings
                      .filter((f) => !isResponseFinding(f.check))
                      .slice(0, MAX_SCREENSHOTS_PER_RENDER);
                    for (let i = 0; i < toShoot.length; i++) {
                      const fileName = await annotatedScreenshot(page, toShoot[i], options.screenshotDir, i + 1);
                      if (fileName) toShoot[i].screenshot = 'screenshots/' + fileName;
                    }
                  }

                  if (captureNetwork && !render.incomplete) {
                    // Sizes resolve asynchronously; bound the wait so
                    // a hung size lookup cannot stall the run (the
                    // counts are already complete without sizes).
                    await Promise.race([
                      Promise.allSettled(sizePromises),
                      new Promise((resolve) => setTimeout(resolve, 2000)),
                    ]);
                    const documentUrl = mainResponse ? mainResponse.url() : target;
                    const records: NetworkRequestRecord[] = [...rawRequests.values()].map(
                      (record) => classifyRequest(record, documentUrl)
                    );
                    networkCandidate = summarizeRouteNetwork(target, routeName, records);
                  }
                }
              }
            } catch (err) {
              render.loadError = (err as Error).message.split('\n')[0];
              // A failed render contributes no candidate: the next
              // successful normal render's candidate is kept instead.
              securityCandidate = undefined;
              networkCandidate = undefined;
              render.findings = [];
              outcomeIgnored = 0;
            } finally {
              await releaseContext(context, contextKey, !render.loadError, page);
            }
            render.durationMs = Date.now() - renderStartedAt;
            return {
              render,
              ignored: outcomeIgnored,
              security: securityCandidate,
              network: networkCandidate,
            };
      };
      await Promise.all(
        Array.from(
          { length: Math.min(renderWorkers, Math.max(1, jobs.length)) },
          async () => {
            while (nextJobIndex < jobs.length) {
              const index = nextJobIndex++;
              outcomes[index] = await runRenderJob(jobs[index]);
            }
          }
        )
      );
      // Merge in render order: first successful security/network
      // candidate wins; discarded security segments are spliced out
      // (and their orphan screenshot crops deleted).
      const deleteScreenshot = (finding: Finding): void => {
        if (!options.screenshotDir || !finding.screenshot) return;
        try {
          fs.unlinkSync(path.join(options.screenshotDir, path.basename(finding.screenshot)));
        } catch {
          /* already gone */
        }
      };
      const chosenSecurity = outcomes.find((outcome) => outcome.security);
      const chosenNetwork = outcomes.find((outcome) => outcome.network);
      let targetIgnored = 0;
      for (const outcome of outcomes) {
        targetIgnored += outcome.ignored;
        if (outcome.security && outcome !== chosenSecurity) {
          const removed = outcome.render.findings.splice(
            outcome.security.insertIndex,
            outcome.security.findings.length
          );
          for (const finding of removed) deleteScreenshot(finding);
        }
      }
      if (chosenSecurity?.security) targetIgnored += chosenSecurity.security.ignored;
      return {
        renders: outcomes.map((outcome) => outcome.render),
        external: chosenSecurity?.security?.external,
        network: chosenNetwork?.network,
        ignored: targetIgnored,
        securityOutcome: chosenSecurity,
      };
    }
  };
  try {
    const perTarget: TargetOutcome[] = options.targets.map(
      () => undefined as unknown as TargetOutcome
    );
    let nextTargetIndex = 0;
    const workerCount = Math.min(workers, Math.max(1, options.targets.length));
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (nextTargetIndex < options.targets.length) {
          const index = nextTargetIndex++;
          perTarget[index] = await processTarget(options.targets[index]);
        }
      })
    );
    // Assemble in target order (parallel workers finish out of
    // order): inventories, ignored counts, cross-route response
    // dedupe and finding ids are all deterministic at any
    // workers/renderWorkers count.
    renders = [];
    for (const outcome of perTarget) {
      if (!outcome) continue;
      renders.push(...outcome.renders);
      if (outcome.external) externalResources.push(outcome.external);
      if (outcome.network) networkInventory.push(outcome.network);
      ignoredCount += outcome.ignored;
      const security = outcome.securityOutcome?.security;
      if (security && outcome.securityOutcome) {
        // Header/cookie findings already emitted for this document
        // (Storybook story iframes differ only by query) are dropped
        // instead of repeating identical warnings per story/route.
        for (const item of security.responseItems) {
          if (seenResponseFindings.has(item.key)) {
            if (item.finding) {
              const list = outcome.securityOutcome.render.findings;
              const at = list.indexOf(item.finding);
              if (at >= 0) list.splice(at, 1);
            }
            if (item.ignored) ignoredCount -= 1;
          } else {
            seenResponseFindings.add(item.key);
          }
        }
      }
    }
    let findingSeq = 0;
    for (const render of renders) {
      for (const finding of render.findings) finding.id = 'f' + ++findingSeq;
    }
  } finally {
    await closeIdleContexts();
    await browser.close().catch(() => undefined);
  }

  const timing: TimingSummary = (() => {
    const durations = renders.map((r) => r.durationMs || 0);
    const routeMap = new Map<string, { route: string; routeName?: string; list: number[] }>();
    for (const render of renders) {
      const key = `${render.routeName || ''}\n${render.route}`;
      if (!routeMap.has(key)) {
        routeMap.set(key, { route: render.route, routeName: render.routeName, list: [] });
      }
      routeMap.get(key)!.list.push(render.durationMs || 0);
    }
    const rollup = (list: number[]) => ({
      totalMs: Math.round(list.reduce((a, b) => a + b, 0)),
      averageMs: list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 0,
      slowestMs: list.length ? Math.round(Math.max(...list)) : 0,
    });
    const totalMs = Math.round(Date.now() - runStartedAt);
    return {
      totalMs,
      workers,
      renderWorkers,
      reuseContexts,
      contexts: { created: contextStats.created, reused: contextStats.reused },
      cache: assetCache.stats(cacheEnabled),
      ...(timingBudgetMs !== undefined
        ? {
            budget: {
              limitMs: timingBudgetMs,
              totalMs,
              exceeded: totalMs > timingBudgetMs,
              overByMs: Math.max(0, totalMs - timingBudgetMs),
            },
          }
        : {}),
      renders: { count: renders.length, ...rollup(durations) },
      routes: [...routeMap.values()].map((entry) => ({
        route: entry.route,
        routeName: entry.routeName,
        renders: entry.list.length,
        ...rollup(entry.list),
      })),
    };
  })();
  const findings = renders.flatMap((r) => r.findings);
  const byCheck: Record<string, number> = {};
  for (const f of findings) byCheck[f.check] = (byCheck[f.check] || 0) + 1;
  const securityFindings = findings.filter((f) => isSecurityCheck(f.check));
  const externalOrigins = new Set(
    externalResources.flatMap((r) => r.resources.map((resource) => resource.origin))
  );
  return {
    target: options.targets
      .map((t) => (typeof t === 'string' ? t : t.name || t.url))
      .join(', '),
    ...(plugins.length > 0 ? { plugins: pluginInfos(plugins) } : {}),
    browser: engine,
    storybook: options.storybook,
    timing,
    framework: options.framework,
    changedOnly: options.changedOnly,
    authStorageState: Boolean(storageStatePath),
    securityProfile,
    securityOnly,
    networkPolicy: networkPolicy.name,
    externalResources,
    networkInventory,
    generatedAt: new Date().toISOString(),
    ...(compareFontScale(renders) ? { fontScaleCompare: compareFontScale(renders) } : {}),
    renders,
    findings,
    summary: {
      routes: options.targets.length,
      renders: renders.length,
      errors: findings.filter((f) => f.severity === 'error').length,
      warnings: findings.filter((f) => f.severity === 'warn').length,
      infos: findings.filter((f) => f.severity === 'info').length,
      incomplete: renders.filter((r) => r.incomplete).length,
      byCheck,
      ignored: ignoredCount,
      security: {
        errors: securityFindings.filter((f) => f.severity === 'error').length,
        warnings: securityFindings.filter((f) => f.severity === 'warn').length,
        infos: securityFindings.filter((f) => f.severity === 'info').length,
        total: securityFindings.length,
      },
      externalResources: {
        total: externalResources.reduce((n, r) => n + r.resources.length, 0),
        origins: externalOrigins.size,
      },
      securitySummary: computeSecuritySummary(findings, externalResources),
      network: summarizeNetworkInventory(networkInventory),
      timing,
    },
  };
}
