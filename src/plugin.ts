import type { Page } from 'playwright';
import type {
  BBox,
  Confidence,
  RawFinding,
  Severity,
  StressScript,
  SuggestedFix,
  Theme,
  Viewport,
} from './types';
import { CHECK_LABELS } from './types';

/**
 * Custom-check plugin API (v1.6.0).
 *
 * A plugin is plain JavaScript/TypeScript, supplied either through the
 * JS API — `runChecks({ plugins: [{ name, check }] })` — or through a
 * JavaScript config file (`shotverdict.config.cjs` / `.js`, loaded by
 * the CLI and MCP server):
 *
 * ```js
 * // shotverdict.config.cjs
 * module.exports = {
 *   baseUrl: 'http://localhost:3000',
 *   routes: ['/', '/pricing'],
 *   plugins: [
 *     {
 *       name: 'no-lorem-ipsum',          // becomes the check id
 *       label: 'Placeholder copy',       // optional, shown in reports
 *       severity: 'error',               // optional default severity
 *       async check(ctx) {
 *         const hits = await ctx.page.evaluate(() =>
 *           [...document.querySelectorAll('p')]
 *             .filter((p) => /lorem ipsum/i.test(p.textContent || ''))
 *             .map((p) => p.tagName.toLowerCase())
 *         );
 *         return hits.map((selector) => ({
 *           selector,
 *           message: 'Placeholder lorem ipsum copy is still on the page.',
 *           fixHint: 'Replace it with real copy before shipping.',
 *         }));
 *       },
 *     },
 *   ],
 * };
 * ```
 *
 * `check(ctx)` runs once per render (route x viewport x theme, plus
 * scenario / text-expansion / font-scale / script-stress renders;
 * reduced-motion renders are the one exception — only the
 * reduced-motion check runs there). Gate on `ctx.viewport`,
 * `ctx.theme`, `ctx.scenario` etc. when a check should only run in
 * some renders. Return nothing, one finding, or an array of findings.
 *
 * Plugin findings go through the same pipeline as built-in findings:
 * severityOverrides (by plugin name, incl. "off"), per-finding
 * `ignore` rules, baseline, SARIF, annotated screenshots (when a
 * selector matches an element), report.html and evidence.json
 * (`plugin: "<name>"`, `source: "plugin:<name>"` unless overridden).
 *
 * A plugin that throws — or returns a malformed finding — marks that
 * render INCOMPLETE (CLI exit 2): the custom check did not run, so
 * the render is never reported clean. Plugins are code you supply;
 * a JavaScript config file is executed, so only load configs you
 * trust (same rule as vite.config.js / eslint.config.js).
 */

/** One finding as returned by a plugin `check` (defaults filled in). */
export interface PluginFinding {
  /** Must match the plugin name when present; the name is the check id. */
  check?: string;
  /** Default: the plugin's `severity`, else "warn". */
  severity?: Severity;
  /** CSS selector of the offending element. Default "document". */
  selector?: string;
  /** What is wrong, with the measured values in words. Required. */
  message: string;
  /** Measured values shown in the report/evidence (numbers/strings). */
  measured?: Record<string, number | string>;
  /** How to fix it. Default: a generic plugin fix hint. */
  fixHint?: string;
  /** Element box for the annotated screenshot crop (usually omitted;
   *  the runner locates `selector` itself). */
  bbox?: BBox;
  confidence?: Confidence;
  suggestedFix?: SuggestedFix;
  /** Evidence source. Default `plugin:<name>`. */
  source?: string;
}

/** Render context handed to a plugin `check`. */
export interface PluginContext {
  /** Playwright page for this render, already loaded and auto-scrolled.
   *  Use `ctx.page.evaluate(...)` to measure the DOM. Mutating the
   *  page affects later checks in the same render — measure, don't
   *  modify, unless that is the point of the check. */
  page: Page;
  /** Route URL being checked (same value as `url`). */
  route: string;
  /** Route URL being checked. */
  url: string;
  /** Human route name (Storybook story title/name), when present. */
  routeName?: string;
  viewport: Viewport;
  theme: Theme;
  /** Set in text-expansion renders: expansion percent (e.g. 40). */
  expansionPercent?: number;
  /** Set in font-scale renders: root font-size percent (e.g. 130). */
  fontScale?: number;
  /** Set in scenario renders: the scenario name. */
  scenario?: string;
  /** Set in script-stress renders. */
  stressScript?: StressScript;
  /** CSS selectors excluded from built-in DOM checks (config
   *  `ignoreSelectors`); honour them in custom checks too. */
  ignoreSelectors: string[];
}

/** A custom check. `name` is the check id used everywhere. */
export interface ShotVerdictPlugin {
  /** Check id: lowercase letters, digits and hyphens, starting with a
   *  letter (e.g. "no-lorem-ipsum"). Must not collide with a built-in
   *  check id or another plugin. */
  name: string;
  /** Human label for report.html / SARIF. Default: the name. */
  label?: string;
  /** One-line description for SARIF rule help. */
  description?: string;
  /** Default severity for findings that don't set one. Default "warn". */
  severity?: Severity;
  check: (
    ctx: PluginContext
  ) => Promise<PluginFinding | PluginFinding[] | void | null | undefined> |
    PluginFinding |
    PluginFinding[] |
    void |
    null |
    undefined;
}

/** Plugin identity carried into RunResult / evidence.json. */
export interface PluginInfo {
  name: string;
  label?: string;
  description?: string;
}

/** Max findings one plugin may report per render (excess is reported
 *  as one truncation finding, never silently dropped). */
export const PLUGIN_MAX_FINDINGS_PER_RENDER = 100;

const PLUGIN_NAME_PATTERN = /^[a-z][a-z0-9-]*$/;
const SEVERITIES: Severity[] = ['error', 'warn', 'info'];
const CONFIDENCES: Confidence[] = ['high', 'medium', 'low'];

/**
 * Validate a `plugins` value from config or the JS API. Throws a
 * usage error (CLI exit 2) naming the exact problem — a plugin that
 * cannot run must never degrade into a silent pass.
 */
export function parsePlugins(value: unknown, source = '"plugins" in config'): ShotVerdictPlugin[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(
      `Invalid ${source}: expected an array of { name, check } plugins, ` +
        'e.g. [{ name: "no-lorem-ipsum", check: async (ctx) => [...] }]. ' +
        'Plugins are functions, so they need a JavaScript config ' +
        '(shotverdict.config.cjs) or the JS API (runChecks({ plugins })).'
    );
  }
  if (value.length > 50) {
    throw new Error(`Invalid ${source}: at most 50 plugins (got ${value.length}).`);
  }
  const names = new Set<string>();
  return value.map((raw, index) => {
    const where = `${source}[${index}]`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new Error(`Invalid ${where}: expected an object { name, check }.`);
    }
    const record = raw as Record<string, unknown>;
    const name = record.name;
    if (typeof name !== 'string' || !PLUGIN_NAME_PATTERN.test(name)) {
      throw new Error(
        `Invalid ${where}: "name" must be a check id of lowercase letters, digits and ` +
          `hyphens starting with a letter (e.g. "no-lorem-ipsum"), got ${JSON.stringify(name)}.`
      );
    }
    if (name in CHECK_LABELS) {
      throw new Error(
        `Invalid ${where}: plugin name "${name}" collides with the built-in check "${name}". ` +
          'Pick a different name (e.g. "my-' + name + '").'
      );
    }
    if (names.has(name)) {
      throw new Error(`Invalid ${where}: duplicate plugin name "${name}".`);
    }
    names.add(name);
    if (typeof record.check !== 'function') {
      throw new Error(
        `Invalid ${where} ("${name}"): "check" must be a function (ctx) => findings. ` +
          'Plugins cannot live in shotverdict.config.json (JSON has no functions) — ' +
          'use shotverdict.config.cjs or runChecks({ plugins }) from JavaScript.'
      );
    }
    if (record.label !== undefined && (typeof record.label !== 'string' || !record.label.trim())) {
      throw new Error(`Invalid ${where} ("${name}"): "label" must be a non-empty string when present.`);
    }
    if (
      record.description !== undefined &&
      (typeof record.description !== 'string' || !record.description.trim())
    ) {
      throw new Error(
        `Invalid ${where} ("${name}"): "description" must be a non-empty string when present.`
      );
    }
    if (record.severity !== undefined && !SEVERITIES.includes(record.severity as Severity)) {
      throw new Error(
        `Invalid ${where} ("${name}"): "severity" must be "error", "warn" or "info".`
      );
    }
    return {
      name,
      ...(record.label !== undefined ? { label: (record.label as string).trim() } : {}),
      ...(record.description !== undefined
        ? { description: (record.description as string).trim() }
        : {}),
      ...(record.severity !== undefined ? { severity: record.severity as Severity } : {}),
      check: record.check as ShotVerdictPlugin['check'],
    };
  });
}

/**
 * Normalise one plugin's return value into raw findings, validating
 * every field. Throws (render INCOMPLETE) on a malformed finding so a
 * broken plugin cannot look like a clean page.
 */
export function normalizePluginFindings(
  plugin: ShotVerdictPlugin,
  output: PluginFinding | PluginFinding[] | void | null | undefined
): RawFinding[] {
  if (output === undefined || output === null) return [];
  const list = Array.isArray(output) ? output : [output];
  const findings = list.map((raw, index) => {
    const where = `Plugin "${plugin.name}" finding[${index}]`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new Error(`${where}: expected an object { message, selector?, severity?, ... }.`);
    }
    const record = raw as unknown as Record<string, unknown>;
    if (record.check !== undefined && record.check !== plugin.name) {
      throw new Error(
        `${where}: "check" is ${JSON.stringify(record.check)} but the plugin name is ` +
          `"${plugin.name}" — the plugin name is the check id; remove "check" or match it.`
      );
    }
    if (typeof record.message !== 'string' || !record.message.trim()) {
      throw new Error(`${where}: "message" is required (what is wrong, in words).`);
    }
    if (record.severity !== undefined && !SEVERITIES.includes(record.severity as Severity)) {
      throw new Error(`${where}: "severity" must be "error", "warn" or "info".`);
    }
    if (
      record.selector !== undefined &&
      (typeof record.selector !== 'string' || !record.selector.trim())
    ) {
      throw new Error(`${where}: "selector" must be a non-empty CSS selector when present.`);
    }
    if (record.fixHint !== undefined && typeof record.fixHint !== 'string') {
      throw new Error(`${where}: "fixHint" must be a string when present.`);
    }
    if (record.confidence !== undefined && !CONFIDENCES.includes(record.confidence as Confidence)) {
      throw new Error(`${where}: "confidence" must be "high", "medium" or "low".`);
    }
    const measured: Record<string, number | string> = {};
    if (record.measured !== undefined) {
      if (typeof record.measured !== 'object' || record.measured === null || Array.isArray(record.measured)) {
        throw new Error(`${where}: "measured" must be an object of number/string values.`);
      }
      for (const [key, val] of Object.entries(record.measured as Record<string, unknown>)) {
        if (typeof val === 'number' && Number.isFinite(val)) measured[key] = val;
        else if (typeof val === 'string') measured[key] = val;
        else if (typeof val === 'boolean') measured[key] = String(val);
        else {
          throw new Error(
            `${where}: measured["${key}"] must be a number or string (got ${typeof val}).`
          );
        }
      }
    }
    let bbox: BBox | undefined;
    if (record.bbox !== undefined) {
      const b = record.bbox as Record<string, unknown>;
      if (
        typeof b !== 'object' ||
        b === null ||
        ![b.x, b.y, b.width, b.height].every((n) => typeof n === 'number' && Number.isFinite(n))
      ) {
        throw new Error(`${where}: "bbox" must be { x, y, width, height } numbers when present.`);
      }
      bbox = { x: b.x as number, y: b.y as number, width: b.width as number, height: b.height as number };
    }
    return {
      check: plugin.name,
      severity: (record.severity as Severity | undefined) || plugin.severity || 'warn',
      selector: typeof record.selector === 'string' ? record.selector.trim() : 'document',
      message: (record.message as string).trim(),
      measured,
      fixHint:
        typeof record.fixHint === 'string' && record.fixHint.trim()
          ? record.fixHint.trim()
          : `Fix the issue reported by the "${plugin.name}" custom check, then re-run ShotVerdict.`,
      ...(bbox ? { bbox } : {}),
      confidence: (record.confidence as Confidence | undefined) || 'high',
      ...(record.suggestedFix !== undefined
        ? { suggestedFix: record.suggestedFix as SuggestedFix }
        : {}),
      source:
        typeof record.source === 'string' && record.source.trim()
          ? record.source.trim()
          : `plugin:${plugin.name}`,
      plugin: plugin.name,
    } satisfies RawFinding;
  });
  if (findings.length > PLUGIN_MAX_FINDINGS_PER_RENDER) {
    const kept = findings.slice(0, PLUGIN_MAX_FINDINGS_PER_RENDER);
    kept.push({
      check: plugin.name,
      severity: 'info',
      selector: 'document',
      message:
        `Plugin "${plugin.name}" reported ${findings.length} findings in this render; ` +
        `only the first ${PLUGIN_MAX_FINDINGS_PER_RENDER} are listed.`,
      measured: { reported: findings.length, listed: PLUGIN_MAX_FINDINGS_PER_RENDER },
      fixHint: 'Fix the listed findings and re-run, or make the plugin report fewer, grouped findings.',
      confidence: 'high',
      source: `plugin:${plugin.name}`,
      plugin: plugin.name,
    });
    return kept;
  }
  return findings;
}

/** Run one plugin for one render; throws propagate to the runner. */
export async function runPlugin(
  plugin: ShotVerdictPlugin,
  ctx: PluginContext
): Promise<RawFinding[]> {
  return normalizePluginFindings(plugin, await plugin.check(ctx));
}

export function pluginInfos(plugins: ShotVerdictPlugin[]): PluginInfo[] {
  return plugins.map((plugin) => ({
    name: plugin.name,
    ...(plugin.label ? { label: plugin.label } : {}),
    ...(plugin.description ? { description: plugin.description } : {}),
  }));
}
