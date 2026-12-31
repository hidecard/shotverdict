import * as fs from 'fs';
import * as path from 'path';
import { PRODUCT_NAME, VERSION } from './branding';
import { redactUrl } from './redact';
import type { CheckId, Finding, Theme, Viewport } from './types';

/**
 * Baseline mode: accept today's findings so only NEW findings fail.
 *
 * A finding's fingerprint is deliberately built only from stable
 * identity — check, route path, viewport, theme, expansion percent,
 * font scale, scenario, script-stress kind and selector. Baselines
 * written before scenario/stress renders existed have no such
 * fields; they describe base renders and still match them. Measured values (overflow px, contrast ratio, message text,
 * severity) drift between runs and are NOT part of the fingerprint, so
 * a known finding that gets slightly worse stays baselined, while a
 * finding on a new element / route / viewport / theme is new.
 *
 * The route is reduced to its path (+ query): the origin is ignored so
 * a baseline written against http://localhost:3000 still matches CI
 * serving the same app on another port.
 *
 * Matching is count-aware: if the baseline holds 2 occurrences of a
 * fingerprint and a run produces 3, the third is new.
 */

export interface BaselineEntry {
  fingerprint: string;
  check: CheckId;
  /** Route path (+ query), origin stripped. */
  route: string;
  viewport: Viewport;
  theme: Theme;
  expansionPercent: number;
  /** Root font-size percent of the render (100 = normal render). */
  fontScale: number;
  /** Scenario name ('' = base render). */
  scenario: string;
  /** Script-stress kind ('' = normal text). */
  stressScript: string;
  /** Reduced-motion render (false = base render; pre-1.5 baselines). */
  reducedMotion: boolean;
  selector: string;
  count: number;
}

export interface BaselineFile {
  tool: string;
  version: string;
  generatedAt: string;
  entries: BaselineEntry[];
}

export interface BaselineOutcome {
  /** Findings not covered by the baseline (these decide the exit code). */
  newFindings: Finding[];
  /** Findings covered by the baseline. */
  baselinedFindings: Finding[];
  /** Baseline occurrences no longer produced (fixed since the baseline). */
  staleCount: number;
}

/** Reduce a route URL to path + query so origin/port changes don't break baselines. */
export function routePath(route: string): string {
  try {
    // Secret-redacted first (v1.7.0): a signed URL's token must not
    // land in the baseline file or fingerprint.
    const url = new URL(redactUrl(route));
    return url.pathname + url.search;
  } catch {
    return route;
  }
}

export function fingerprintFinding(finding: Finding): string {
  return JSON.stringify([
    finding.check,
    routePath(finding.route),
    finding.viewport.name,
    finding.viewport.width,
    finding.viewport.height,
    finding.theme,
    finding.expansionPercent || 0,
    finding.fontScale || 100,
    finding.scenario || '',
    finding.stressScript || '',
    finding.reducedMotion || false,
    finding.selector,
  ]);
}

function entryFor(finding: Finding): BaselineEntry {
  return {
    fingerprint: fingerprintFinding(finding),
    check: finding.check,
    route: routePath(finding.route),
    viewport: { ...finding.viewport },
    theme: finding.theme,
    expansionPercent: finding.expansionPercent || 0,
    fontScale: finding.fontScale || 100,
    scenario: finding.scenario || '',
    stressScript: finding.stressScript || '',
    reducedMotion: Boolean(finding.reducedMotion),
    selector: finding.selector,
    count: 0,
  };
}

/** Build a baseline document from a run's findings (sorted, count-aware). */
export function buildBaseline(findings: Finding[]): BaselineFile {
  const byFingerprint = new Map<string, BaselineEntry>();
  for (const finding of findings) {
    const entry = byFingerprint.get(fingerprintFinding(finding)) || entryFor(finding);
    entry.count += 1;
    byFingerprint.set(entry.fingerprint, entry);
  }
  const entries = [...byFingerprint.values()].sort((a, b) =>
    a.fingerprint < b.fingerprint ? -1 : a.fingerprint > b.fingerprint ? 1 : 0
  );
  return {
    tool: PRODUCT_NAME,
    version: VERSION,
    generatedAt: new Date().toISOString(),
    entries,
  };
}

export function writeBaselineFile(findings: Finding[], filePath: string): BaselineFile {
  const baseline = buildBaseline(findings);
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, JSON.stringify(baseline, null, 2) + '\n');
  return baseline;
}

/** Parse + validate a baseline document. Throws with a readable message. */
export function parseBaseline(text: string, source: string): BaselineFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Could not parse baseline ${source}: ${(err as Error).message}`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Baseline ${source} must contain a JSON object with an "entries" array.`);
  }
  const doc = parsed as Partial<BaselineFile>;
  if (!Array.isArray(doc.entries)) {
    throw new Error(`Baseline ${source} has no "entries" array. Re-create it with --write-baseline.`);
  }
  const entries: BaselineEntry[] = doc.entries.map((raw, i) => {
    const e = raw as Partial<BaselineEntry>;
    if (
      !e ||
      typeof e.check !== 'string' ||
      typeof e.route !== 'string' ||
      typeof e.selector !== 'string' ||
      (e.theme !== 'light' && e.theme !== 'dark') ||
      !e.viewport ||
      typeof e.viewport.name !== 'string' ||
      !(Number(e.viewport.width) > 0) ||
      !(Number(e.viewport.height) > 0)
    ) {
      throw new Error(
        `Baseline ${source} entry ${i} is malformed (need check, route, viewport{name,width,height}, theme, selector).`
      );
    }
    const count = e.count === undefined ? 1 : Number(e.count);
    if (!Number.isInteger(count) || count < 1) {
      throw new Error(`Baseline ${source} entry ${i} has invalid count "${String(e.count)}".`);
    }
    const entry: BaselineEntry = {
      fingerprint: '',
      check: e.check as CheckId,
      route: e.route,
      viewport: { name: e.viewport.name, width: Number(e.viewport.width), height: Number(e.viewport.height) },
      theme: e.theme,
      expansionPercent: Number(e.expansionPercent) || 0,
      // Baselines written before font-scale renders existed have no
      // fontScale field; they describe normal (100%) renders.
      fontScale: Number(e.fontScale) || 100,
      scenario: typeof e.scenario === 'string' ? e.scenario : '',
      stressScript: typeof e.stressScript === 'string' ? e.stressScript : '',
      // Baselines written before reduced-motion renders existed
      // describe base renders.
      reducedMotion: e.reducedMotion === true,
      selector: e.selector,
      count,
    };
    // Recompute from the fields so a hand-edited entry stays consistent
    // even if its stored fingerprint string is stale or missing.
    entry.fingerprint = JSON.stringify([
      entry.check,
      entry.route,
      entry.viewport.name,
      entry.viewport.width,
      entry.viewport.height,
      entry.theme,
      entry.expansionPercent,
      entry.fontScale,
      entry.scenario,
      entry.stressScript,
      entry.reducedMotion,
      entry.selector,
    ]);
    return entry;
  });
  return {
    tool: typeof doc.tool === 'string' ? doc.tool : PRODUCT_NAME,
    version: typeof doc.version === 'string' ? doc.version : VERSION,
    generatedAt: typeof doc.generatedAt === 'string' ? doc.generatedAt : '',
    entries,
  };
}

export function loadBaselineFile(filePath: string): BaselineFile {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(
      `Baseline file not found: ${resolved}\n` +
        `Create it from the current findings first:  shotverdict check <url> --write-baseline ${filePath}`
    );
  }
  return parseBaseline(fs.readFileSync(resolved, 'utf8'), resolved);
}

/**
 * Partition findings into new vs baselined (count-aware) and tag each
 * finding with `baselined` so reports/evidence/SARIF can show it.
 */
export function applyBaseline(findings: Finding[], baseline: BaselineFile): BaselineOutcome {
  const remaining = new Map<string, number>();
  for (const entry of baseline.entries) {
    remaining.set(entry.fingerprint, (remaining.get(entry.fingerprint) || 0) + entry.count);
  }
  const newFindings: Finding[] = [];
  const baselinedFindings: Finding[] = [];
  for (const finding of findings) {
    const fingerprint = fingerprintFinding(finding);
    const left = remaining.get(fingerprint) || 0;
    if (left > 0) {
      remaining.set(fingerprint, left - 1);
      finding.baselined = true;
      baselinedFindings.push(finding);
    } else {
      finding.baselined = false;
      newFindings.push(finding);
    }
  }
  let staleCount = 0;
  for (const left of remaining.values()) staleCount += left;
  return { newFindings, baselinedFindings, staleCount };
}
