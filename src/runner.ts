import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { chromium, firefox, webkit } from 'playwright';
import type { Browser, BrowserType, Page } from 'playwright';
import { expandText } from './expand';
import { assessPageShape } from './guard';
import type { PageShape } from './guard';
import { probe } from './probe';
import { checkCookies, checkResponseHeaders, isResponseFinding, securityProbe } from './security';
import { parseProxy, resolveProxy } from './proxy';
import type { ProxyInput, ProxySettings } from './proxy';
import { decodePng } from './png';
import { compareImages, isRegression } from './visual-diff';
import type {
  BrowserEngine,
  CheckId,
  CheckTarget,
  StorybookInfo,
  Finding,
  RawFinding,
  RenderResult,
  RunResult,
  Severity,
  Theme,
  Viewport,
} from './types';
import { BROWSER_ENGINES, CHECK_LABELS } from './types';

export interface RunOptions {
  /** URLs to check, or { url, name } targets (Storybook stories). */
  targets: Array<string | CheckTarget>;
  /** Interaction scenarios to run before probing (click/wait/screenshot). */
  scenarios?: import('./types').Scenario[];
  /** Directory of baseline screenshots for visual regression comparison. */
  visualBaseline?: string;
  /** Write current full-page screenshots as visual baseline to this dir (exits 0). */
  writeVisualBaseline?: string;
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
  onProgress?: (message: string) => void;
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
    (finding.expansionPercent ? '-expand' + finding.expansionPercent : '') + '-' +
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
        label: CHECK_LABELS[finding.check] + ' (' + finding.severity + ')',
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

export async function runChecks(options: RunOptions): Promise<RunResult> {
  const ignoreSelectors = options.ignoreSelectors || [];
  const overrides = options.severityOverrides || {};
  const timeoutMs = options.timeoutMs || 30000;
  if (options.screenshotDir) fs.mkdirSync(options.screenshotDir, { recursive: true });

  // Resolve once: explicit option, else HTTPS_PROXY/HTTP_PROXY.
  const proxySettings =
    options.proxy !== undefined
      ? parseProxy(options.proxy, 'proxy option')
      : resolveProxy(undefined, undefined);
  const engine: BrowserEngine = options.browser || 'chromium';
  const browser = await launchBrowser(proxySettings, process.env, engine);
  const renders: RenderResult[] = [];
  // Header/cookie findings already emitted, keyed by document
  // origin+path + check + selector + measured values. Routes that
  // share a document path (Storybook story iframes differ only by
  // query) would otherwise repeat identical header warnings per story.
  const seenResponseFindings = new Set<string>();
  let findingSeq = 0;
  const expandPercent =
    options.expandPercent && options.expandPercent > 0 ? options.expandPercent : undefined;
  // Normal render first, then (opt-in) the same render with text
  // lengthened, so findings can be compared side by side.
  const passes: Array<number | undefined> = expandPercent ? [undefined, expandPercent] : [undefined];
  try {
    for (const rawTarget of options.targets) {
      const target = typeof rawTarget === 'string' ? rawTarget : rawTarget.url;
      const routeName = typeof rawTarget === 'string' ? undefined : rawTarget.name;
      const isStory = typeof rawTarget !== 'string' && Boolean(rawTarget.story);
      // Security checks do not depend on viewport/theme/expansion, so
      // they run once per route — on its first successful normal
      // render — instead of duplicating across the 4-render matrix.
      let securityEmitted = false;
      for (const viewport of options.viewports) {
        for (const theme of options.themes) {
          for (const passExpand of passes) {
            options.onProgress?.(
              `Checking ${routeName || target} (${viewport.name} ${viewport.width}x${viewport.height}, ${theme}` +
                (passExpand ? `, +${passExpand}% text expansion` : '') + ')'
            );
            // Honor orientation: if requested landscape but width < height, swap.
            let vpWidth = viewport.width;
            let vpHeight = viewport.height;
            if (viewport.orientation === 'landscape' && vpWidth < vpHeight) {
              [vpWidth, vpHeight] = [vpHeight, vpWidth];
            } else if (viewport.orientation === 'portrait' && vpWidth > vpHeight) {
              [vpWidth, vpHeight] = [vpHeight, vpWidth];
            }
            const context = await browser.newContext({
              viewport: { width: vpWidth, height: vpHeight },
              colorScheme: theme,
              deviceScaleFactor: viewport.width <= 600 ? 2 : 1,
              // Proxy at context level as well as launch: Chromium
              // applies the bypass list (localhost / NO_PROXY) here;
              // launch-level bypass alone is ignored by some
              // Playwright/Chromium combinations, which would send
              // local dev-server checks through the proxy.
              ...(proxySettings ? { proxy: proxySettings } : {}),
            });            const page = await context.newPage();
            const consoleErrors: string[] = [];
            page.on('console', (msg) => {
              if (msg.type() === 'error') consoleErrors.push(msg.text());
            });
            page.on('pageerror', (err) => {
              consoleErrors.push(err.message);
            });
            const render: RenderResult = {
              route: target,
              routeName,
              viewport,
              theme,
              expansionPercent: passExpand,
              findings: [],
            };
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
               // Execute interaction scenario steps before probing.
               if (options.scenarios && options.scenarios.length > 0) {
                 for (const scenario of options.scenarios) {
                   for (const step of scenario.steps) {
                     try {
                       if (step.action === 'click' && step.selector) {
                         await page.click(step.selector, { timeout: step.timeout || 5000 });
                       } else if (step.action === 'wait' && step.selector) {
                         await page.waitForSelector(step.selector, { timeout: step.timeout || 5000 });
                       } else if (step.action === 'type' && step.selector) {
                         await page.fill(step.selector, step.value || '');
                       } else if (step.action === 'scroll') {
                         await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
                       } else if (step.action === 'screenshot') {
                         // captured later with findings
                       }
                       await page.waitForTimeout(100);
                     } catch {
                       /* surface via probe findings */
                     }
                   }
                 }
               }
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
                if (passExpand) {
                  await page.evaluate(expandText, passExpand);
                  await page.waitForTimeout(100);
                }
                await autoScroll(page);

                const raw: RawFinding[] = await page.evaluate(probe, { ignoreSelectors });
                // Console errors (plan check 12), de-duplicated. Only in
                // the normal render: the expansion render reloads the
                // same page and would report them twice.
                if (!passExpand) {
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
                    });
                  }
                }

                if (!passExpand && !securityEmitted) {
                  securityEmitted = true;
                  // DOM security checks (mixed content, insecure forms,
                  // target=_blank, inline script) on the rendered DOM.
                  const domSecurity: RawFinding[] = await page.evaluate(securityProbe, {
                    ignoreSelectors,
                  });
                  raw.push(...domSecurity);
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
                      ...checkResponseHeaders(finalUrl, headerMap),
                      ...checkCookies(finalUrl, setCookies),
                    ];
                    for (const finding of responseFindings) {
                      const key = JSON.stringify([
                        documentKey,
                        finding.check,
                        finding.selector,
                        finding.measured,
                      ]);
                      if (seenResponseFindings.has(key)) continue;
                      seenResponseFindings.add(key);
                      raw.push(finding);
                    }
                  }
                }

                for (const rawFinding of raw) {
                  const override = overrides[rawFinding.check];
                  if (override === 'off') continue;
                  const finding: Finding = {
                    ...rawFinding,
                    severity: override || rawFinding.severity,
                    id: 'f' + ++findingSeq,
                    route: target,
                    routeName,
                    viewport,
                    theme,
                    expansionPercent: passExpand,
                  };
                  render.findings.push(finding);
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

                // Visual regression: capture a full-page screenshot and compare
                // against a baseline screenshot for the same route/viewport/theme.
                const visualDir = options.writeVisualBaseline || options.visualBaseline;
                if (visualDir && (options.visualBaseline || options.writeVisualBaseline)) {
                  const fullPng = await page.screenshot({ fullPage: true, type: 'png' });
                  const routeSlug = slugify(target);
                  const baseName = `${routeSlug}-${viewport.name}-${theme}.png`;
                  const baselinePath = path.join(visualDir, baseName);
                  if (options.writeVisualBaseline) {
                    fs.mkdirSync(visualDir, { recursive: true });
                    fs.writeFileSync(baselinePath, fullPng);
                  }
                  if (options.visualBaseline && fs.existsSync(baselinePath)) {
                    try {
                      const baseline = decodePng(fs.readFileSync(baselinePath));
                      const current = decodePng(fullPng);
                      const diff = compareImages(baseline, current);
                      if (isRegression(diff)) {
                        render.findings.push({
                          check: 'visual-diff',
                          severity: 'warn',
                          selector: 'body',
                          message: `Visual regression: ${diff.pixelDiffPercent.toFixed(1)}% of pixels differ, SSIM ${(diff.ssim * 100).toFixed(1)}% (baseline screenshot changed).`,
                          measured: {
                            pixelDiffPercent: Math.round(diff.pixelDiffPercent * 10) / 10,
                            ssim: Math.round(diff.ssim * 1000) / 1000,
                            differingPixels: diff.differingPixels,
                            totalPixels: diff.totalPixels,
                            width: diff.width,
                            height: diff.height,
                          },
                          fixHint: 'Review the baseline vs current screenshot. If the change is intentional, refresh the baseline with --write-visual-baseline.',
                          id: 'f' + ++findingSeq,
                          route: target,
                          routeName,
                          viewport,
                          theme,
                          expansionPercent: passExpand,
                        });
                      }
                    } catch {
                      /* baseline unreadable; skip visual-diff for this render */
                    }
                  }
                }
              }
            } catch (err) {
              render.loadError = (err as Error).message.split('\n')[0];
            } finally {
              await context.close().catch(() => undefined);
            }
            renders.push(render);
          }
        }
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
  }

  const findings = renders.flatMap((r) => r.findings);
  const byCheck: Record<string, number> = {};
  for (const f of findings) byCheck[f.check] = (byCheck[f.check] || 0) + 1;
  return {
    target: options.targets
      .map((t) => (typeof t === 'string' ? t : t.name || t.url))
      .join(', '),
    browser: engine,
    storybook: options.storybook,
    generatedAt: new Date().toISOString(),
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
    },
  };
}
