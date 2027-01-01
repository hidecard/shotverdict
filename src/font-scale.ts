import { isSecurityCheck } from './security';
import type { FontScaleCompare, FontScaleCompareEntry, RenderResult } from './types';

/**
 * Font-scale sweep + 100%-vs-scaled comparison (v2.5.0, from
 * community feedback: checking at 130-200% text size alongside
 * width catches line-height breakage viewport checks miss, and
 * comparing the same screen at 100% and 200% makes regressions
 * obvious).
 *
 * `--font-scale` still takes one percent; it now also takes a
 * comma list (`--font-scale 130,150,200`), config `"fontScale"`
 * takes a number or an array, and `--font-scale-sweep` is the
 * 130/150/200 shortcut. Every scale is its own labelled render;
 * findings carry their `fontScale` as before, so baselines keep
 * distinguishing them.
 */
export const FONT_SCALE_SWEEP: number[] = [130, 150, 200];

function parseOne(value: unknown, source: string): number {
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 100 || n > 300) {
    throw new Error(
      `Invalid ${source} "${String(value)}": expected a percent between 100 and 300 ` +
        '(e.g. 130, or a sweep like 130,150,200; 100 = normal size, no extra renders).'
    );
  }
  return Math.round(n);
}

/**
 * Parse a font-scale setting into the sorted, de-duplicated list of
 * extra scales to render (>100 only; 100 is the normal render and
 * adds nothing). Accepts a number, a comma-separated string, or an
 * array of numbers/strings. Throws on anything out of range.
 */
export function parseFontScales(value: unknown, source: string): number[] {
  const parts: unknown[] = Array.isArray(value)
    ? value
    : typeof value === 'string' && value.includes(',')
      ? value.split(',')
      : [value];
  if (parts.length === 0) {
    throw new Error(
      `Invalid ${source} "[]": expected a percent between 100 and 300 (e.g. 130 or [130, 150, 200]).`
    );
  }
  const scales = [...new Set(parts.map((part) => parseOne(part, source)))].sort(
    (a, b) => a - b
  );
  return scales.filter((scale) => scale > 100);
}

/** Checks that only run on the normal render; excluding them keeps
 * the 100%-vs-scaled comparison about layout, not about which
 * render the once-per-route checks happened to run on. */
function comparable(check: string): boolean {
  return !isSecurityCheck(check) && check !== 'console-error' && check !== 'focus-visible';
}

/**
 * Compare each route/viewport/theme at 100% against the same screen
 * at 200% (or the largest scale rendered when 200 was not in the
 * sweep): which findings are new at the larger text size. Returns
 * undefined when no font-scale renders ran. Pure: derived from the
 * renders, so report.html, evidence.json and the terminal summary
 * all show the same comparison.
 */
export function compareFontScale(renders: RenderResult[]): FontScaleCompare | undefined {
  const scales = [
    ...new Set(renders.map((r) => r.fontScale).filter((s): s is number => Boolean(s))),
  ].sort((a, b) => a - b);
  if (scales.length === 0) return undefined;
  const scaledScale = scales.includes(200) ? 200 : scales[scales.length - 1];
  const plain = (r: RenderResult) =>
    !r.expansionPercent && !r.scenario && !r.stressScript && !r.reducedMotion;
  const entries: FontScaleCompareEntry[] = [];
  for (const base of renders.filter((r) => plain(r) && !r.fontScale)) {
    const scaled = renders.find(
      (r) =>
        plain(r) &&
        r.fontScale === scaledScale &&
        r.route === base.route &&
        r.routeName === base.routeName &&
        r.viewport.name === base.viewport.name &&
        r.theme === base.theme
    );
    if (!scaled) continue;
    const baseFindings = base.findings.filter((f) => comparable(f.check));
    const scaledFindings = scaled.findings.filter((f) => comparable(f.check));
    const baseKeys = new Set(baseFindings.map((f) => `${f.check}\n${f.selector}`));
    const scaledKeys = new Set(scaledFindings.map((f) => `${f.check}\n${f.selector}`));
    entries.push({
      route: base.route,
      routeName: base.routeName,
      viewport: base.viewport,
      theme: base.theme,
      baseScale: 100,
      scaledScale,
      baseFindings: baseFindings.length,
      scaledFindings: scaledFindings.length,
      newAtScaled: scaledFindings
        .filter((f) => !baseKeys.has(`${f.check}\n${f.selector}`))
        .map((f) => ({ check: f.check, selector: f.selector, severity: f.severity })),
      onlyAtBase: baseFindings.filter((f) => !scaledKeys.has(`${f.check}\n${f.selector}`))
        .length,
    });
  }
  if (entries.length === 0) return undefined;
  return {
    scales,
    baseScale: 100,
    scaledScale,
    entries,
    newAtScaledTotal: entries.reduce((n, e) => n + e.newAtScaled.length, 0),
  };
}
