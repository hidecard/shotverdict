import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { chromium } from 'playwright';
import type { Browser, Page } from 'playwright';
import { expandText } from './expand';
import { assessPageShape } from './guard';
import type { PageShape } from './guard';
import { probe } from './probe';
import { parseProxy, resolveProxy } from './proxy';
import type { ProxyInput, ProxySettings } from './proxy';
import type {
  CheckId,
  Finding,
  RawFinding,
  RenderResult,
  RunResult,
  Severity,
  Theme,
  Viewport,
} from './types';
import { CHECK_LABELS } from './types';

export interface RunOptions {
  targets: string[];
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

/**
 * Launch Chromium. Falls back to a previously downloaded Playwright
 * Chromium (or a system Chrome via env var) when the exact browser
 * build for this Playwright version has not been downloaded, so the
 * tool still works offline after any earlier `playwright install`.
 */
export async function launchBrowser(
  proxy?: ProxyInput | ProxySettings,
  env: Record<string, string | undefined> = process.env
): Promise<Browser> {
  // Explicit proxy wins; otherwise fall back to HTTPS_PROXY/HTTP_PROXY.
  // (CLI/config precedence is resolved earlier, in resolveOptions.)
  const proxySettings =
    proxy !== undefined ? parseProxy(proxy, 'proxy option', env) : resolveProxy(undefined, undefined, env);
  const launchOptions = proxySettings ? { proxy: proxySettings } : {};
  try {
    return await chromium.launch(launchOptions);
  } catch (firstError) {
    const candidates: string[] = [];
    if (process.env.SHOTVERDICT_CHROMIUM_PATH) candidates.push(process.env.SHOTVERDICT_CHROMIUM_PATH);
    if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
    const cacheRoots = [
      path.join(os.homedir(), '.cache', 'ms-playwright'),
      path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
      process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : '',
    ].filter(Boolean);
    for (const root of cacheRoots) {
      if (!fs.existsSync(root)) continue;
      for (const entry of fs.readdirSync(root).sort().reverse()) {
        if (!entry.startsWith('chromium')) continue;
        for (const rel of [
          path.join('chrome-linux', 'chrome'),
          path.join('chrome-linux', 'headless_shell'),
          path.join('chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
          path.join('chrome-win', 'chrome.exe'),
        ]) {
          candidates.push(path.join(root, entry, rel));
        }
      }
    }
    for (const executablePath of candidates) {
      if (executablePath && fs.existsSync(executablePath)) {
        try {
          return await chromium.launch({ executablePath, ...launchOptions });
        } catch {
          /* try next candidate */
        }
      }
    }
    throw new Error(
      'Could not launch Chromium. Run: npx playwright install chromium\n' +
        'Original error: ' + (firstError as Error).message.split('\n')[0]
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
  const browser = await launchBrowser(proxySettings);
  const renders: RenderResult[] = [];
  let findingSeq = 0;
  const expandPercent =
    options.expandPercent && options.expandPercent > 0 ? options.expandPercent : undefined;
  // Normal render first, then (opt-in) the same render with text
  // lengthened, so findings can be compared side by side.
  const passes: Array<number | undefined> = expandPercent ? [undefined, expandPercent] : [undefined];
  try {
    for (const target of options.targets) {
      for (const viewport of options.viewports) {
        for (const theme of options.themes) {
          for (const passExpand of passes) {
            options.onProgress?.(
              `Checking ${target} (${viewport.name} ${viewport.width}x${viewport.height}, ${theme}` +
                (passExpand ? `, +${passExpand}% text expansion` : '') + ')'
            );
            const context = await browser.newContext({
              viewport: { width: viewport.width, height: viewport.height },
              colorScheme: theme,
              deviceScaleFactor: viewport.width <= 600 ? 2 : 1,
              // Proxy at context level as well as launch: Chromium
              // applies the bypass list (localhost / NO_PROXY) here;
              // launch-level bypass alone is ignored by some
              // Playwright/Chromium combinations, which would send
              // local dev-server checks through the proxy.
              ...(proxySettings ? { proxy: proxySettings } : {}),
            });
            const page = await context.newPage();
            const consoleErrors: string[] = [];
            page.on('console', (msg) => {
              if (msg.type() === 'error') consoleErrors.push(msg.text());
            });
            page.on('pageerror', (err) => {
              consoleErrors.push(err.message);
            });
            const render: RenderResult = {
              route: target,
              viewport,
              theme,
              expansionPercent: passExpand,
              findings: [],
            };
            try {
              await page.goto(target, { waitUntil: 'load', timeout: timeoutMs });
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
              render.incomplete = assessPageShape(shape);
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

                for (const rawFinding of raw) {
                  const override = overrides[rawFinding.check];
                  if (override === 'off') continue;
                  const finding: Finding = {
                    ...rawFinding,
                    severity: override || rawFinding.severity,
                    id: 'f' + ++findingSeq,
                    route: target,
                    viewport,
                    theme,
                    expansionPercent: passExpand,
                  };
                  render.findings.push(finding);
                }

                if (options.screenshotDir) {
                  const toShoot = render.findings.slice(0, MAX_SCREENSHOTS_PER_RENDER);
                  for (let i = 0; i < toShoot.length; i++) {
                    const fileName = await annotatedScreenshot(page, toShoot[i], options.screenshotDir, i + 1);
                    if (fileName) toShoot[i].screenshot = 'screenshots/' + fileName;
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
    target: options.targets.join(', '),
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
