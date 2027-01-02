import * as fs from 'fs';
import * as path from 'path';
import { annotatePng, decodePng, pngStats } from './png';
import { attachSuggestedFix } from './fixes';
import { computeSecuritySummary } from './security';
import type { DecodedPng, PngStats } from './png';
import type {
  BBox,
  CheckId,
  Finding,
  FlutterInfo,
  RawFinding,
  RenderResult,
  RunResult,
  Severity,
  Theme,
} from './types';

/**
 * Flutter mode: visual QA from golden-test screenshots + semantics.
 *
 * Input is a directory (scanned recursively) of pairs:
 *
 *   <name>.png               golden screenshot (required)
 *   <name>.semantics.json    semantics tree export (optional)
 *
 * `<name>.dark.png` / `<name>.light.png` set the theme from the file
 * name (the semantics file is then `<name>.dark.semantics.json`).
 *
 * Semantics file format (canonical object form; a bare array of nodes
 * is also accepted):
 *
 *   {
 *     "name": "Home",                  // optional route name
 *     "theme": "light" | "dark",       // optional, beats the file name
 *     "width": 390, "height": 844,     // optional logical size
 *     "devicePixelRatio": 3,           // optional PNG scale
 *     "nodes": [
 *       {
 *         "label": "Save",             // semantics label (may be "")
 *         "text": "Save",              // optional visible text
 *         "hint": "...",               // optional
 *         "tooltip": "...",            // optional
 *         "id": "save-button",         // optional stable id
 *         "rect": { "x": 16, "y": 700, "width": 358, "height": 48 },
 *         "flags": ["isButton", "hasTapAction"],
 *         "fontSize": 16,              // optional, text-fit heuristic
 *         "maxLines": 1                // optional, text-fit heuristic
 *       }
 *     ]
 *   }
 *
 * Rects are in logical pixels, origin at the top-left of the surface,
 * exactly as Flutter semantics reports them. `flags` uses Flutter
 * SemanticsFlag names; an object form ({ "isButton": true }) and
 * top-level booleans ("isButton": true) and an "actions" array
 * (["tap", "longPress"]) are also accepted so hand-written exporters
 * do not have to match one exact shape.
 *
 * Checks (same finding/report/exit-code shape as web mode):
 *   tap-target    tappable node under 44x44 logical px (warn)
 *   overlap       tappable nodes overlapping >8px both ways and
 *                 >=15% of the smaller (error; full containment —
 *                 parent/child, badge-in-button — is not flagged)
 *   text-overflow estimated text width vs rect width (warn, error
 *                 at >=2x) — a documented heuristic, see below
 *   missing-label tappable node with no label/text/hint/tooltip (error)
 *   blank-image   golden is blank (error) or near-blank (warn)
 *
 * A golden without a semantics file still gets the blank-image check
 * and is counted/reported as semantics-less — never silently treated
 * as fully checked. A semantics file with no PNG, an undecodable PNG,
 * or a malformed semantics file makes that render INCOMPLETE (exit 2),
 * the same false-clean rule as web mode.
 */

export interface SemanticsNode {
  label: string;
  text?: string;
  hint?: string;
  tooltip?: string;
  id?: string;
  rect: BBox;
  flags: Set<string>;
  fontSize?: number;
  maxLines?: number;
  /** Position in the exported nodes array (stable selector fallback). */
  index: number;
}

export interface SemanticsFile {
  name?: string;
  theme?: Theme;
  width?: number;
  height?: number;
  devicePixelRatio?: number;
  nodes: SemanticsNode[];
}

export interface FlutterOptions {
  severityOverrides?: Partial<Record<CheckId, Severity | 'off'>>;
  /** Directory annotated golden copies are written to. Omit to skip. */
  screenshotDir?: string;
  /**
   * Absolute directory to exclude from the scan (the report output
   * dir, when it lives inside the goldens dir, so annotated copies
   * are not re-scanned as goldens on the next run).
   */
  excludeDir?: string;
  onProgress?: (message: string) => void;
}

/** Minimum tappable size, logical px (same 44 as web tap-target). */
export const FLUTTER_MIN_TAP_TARGET = 44;
/** Dominant-colour share at/above which a golden counts as blank. */
export const BLANK_DOMINANT_PERCENT = 99.95;
/** Dominant-colour share at/above which a golden counts as near-blank. */
export const NEAR_BLANK_DOMINANT_PERCENT = 99.5;
/** Assumed font size (logical px) when a node does not declare one. */
export const TEXT_FIT_DEFAULT_FONT_SIZE = 14;
/** Estimated/available width ratio above which text-fit is flagged. */
export const TEXT_FIT_WARN_RATIO = 1.15;
/** Ratio at/above which the estimate is so far over it is an error. */
export const TEXT_FIT_ERROR_RATIO = 2;

const TAPPABLE_FLAGS = ['hasTapAction', 'hasLongPressAction', 'isButton', 'isLink', 'tappable'];
const BOOLEAN_FLAG_FIELDS = [
  'tappable', 'isButton', 'isLink', 'isTextField', 'isImage', 'isHidden',
  'isDisabled', 'hasTapAction', 'hasLongPressAction', 'hasEnabledState', 'isEnabled',
];

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function parseNode(raw: unknown, index: number, source: string): SemanticsNode {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${source} node ${index} is not an object.`);
  }
  const node = raw as Record<string, unknown>;
  const rectRaw = node.rect as Record<string, unknown> | undefined;
  if (!rectRaw || typeof rectRaw !== 'object') {
    throw new Error(`${source} node ${index} has no "rect" object {x, y, width, height}.`);
  }
  const rect: BBox = {
    x: Number(rectRaw.x),
    y: Number(rectRaw.y),
    width: Number(rectRaw.width),
    height: Number(rectRaw.height),
  };
  if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) || rect.width < 0 || rect.height < 0) {
    throw new Error(
      `${source} node ${index} has an invalid rect ${JSON.stringify(rectRaw)} ` +
        '(need finite x/y and width/height >= 0, in logical pixels).'
    );
  }
  const flags = new Set<string>();
  if (Array.isArray(node.flags)) {
    for (const flag of node.flags) if (typeof flag === 'string') flags.add(flag);
  } else if (node.flags && typeof node.flags === 'object') {
    for (const [flag, on] of Object.entries(node.flags as Record<string, unknown>)) {
      if (on) flags.add(flag);
      if (flag === 'isEnabled' && on === false) flags.add('isDisabled');
    }
  }
  for (const field of BOOLEAN_FLAG_FIELDS) {
    if (node[field] === true) flags.add(field);
    if (field === 'isEnabled' && node[field] === false) flags.add('isDisabled');
  }
  if (Array.isArray(node.actions)) {
    for (const action of node.actions) {
      if (action === 'tap') flags.add('hasTapAction');
      if (action === 'longPress') flags.add('hasLongPressAction');
    }
  }
  // Flutter reports hasEnabledState + isEnabled; disabled = state
  // present but not enabled.
  if (flags.has('hasEnabledState') && !flags.has('isEnabled')) flags.add('isDisabled');
  const fontSize = Number(node.fontSize);
  const maxLines = Number(node.maxLines);
  return {
    label: asString(node.label) || '',
    text: asString(node.text),
    hint: asString(node.hint),
    tooltip: asString(node.tooltip),
    id: node.id === undefined ? undefined : String(node.id),
    rect,
    flags,
    fontSize: Number.isFinite(fontSize) && fontSize > 0 ? fontSize : undefined,
    maxLines: Number.isFinite(maxLines) && maxLines >= 1 ? Math.floor(maxLines) : undefined,
    index,
  };
}

/** Parse + validate a semantics JSON document. Throws readably. */
export function parseSemantics(text: string, source: string): SemanticsFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Could not parse semantics file ${source}: ${(err as Error).message}`);
  }
  const doc = Array.isArray(parsed) ? { nodes: parsed } : (parsed as Record<string, unknown>);
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.nodes)) {
    throw new Error(
      `Semantics file ${source} must be {"nodes": [...]} (or a bare array of nodes). ` +
        'Each node needs label and rect {x, y, width, height}.'
    );
  }
  const theme = doc.theme === 'dark' || doc.theme === 'light' ? doc.theme : undefined;
  if (doc.theme !== undefined && !theme) {
    throw new Error(`Semantics file ${source} has invalid "theme" ${JSON.stringify(doc.theme)} (expected "light" or "dark").`);
  }
  const positive = (value: unknown): number | undefined => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  return {
    name: asString(doc.name),
    theme,
    width: positive(doc.width),
    height: positive(doc.height),
    devicePixelRatio: positive(doc.devicePixelRatio),
    nodes: doc.nodes.map((node, i) => parseNode(node, i, source)),
  };
}

export function isTappable(node: SemanticsNode): boolean {
  return TAPPABLE_FLAGS.some((flag) => node.flags.has(flag));
}

function selectorFor(node: SemanticsNode): string {
  if (node.id) return `semantics#${node.id}`;
  const name = (node.label || node.text || '').trim();
  if (name) return `semantics:"${name.slice(0, 60)}"`;
  return `semantics[${node.index}]`;
}

function displayName(node: SemanticsNode): string {
  const name = (node.label || node.text || node.hint || node.tooltip || '').trim();
  return name ? `"${name.slice(0, 60)}"` : `node ${node.index}`;
}

/**
 * Estimated rendered width of `text` at `fontSize`, logical px.
 *
 * Heuristic, documented so findings can be judged: average glyph
 * advance as a fraction of font size — combining marks 0 (they stack
 * on their base), spaces and narrow glyphs (i l j . , : ; ' | !) 0.3,
 * wide Latin (M W @ %) 0.8, CJK/fullwidth 1.0, Myanmar/Thai/Khmer/
 * Lao/Arabic/Devanagari/Bengali/Tamil/Telugu/Malayalam/Kannada/Gujarati/Gurmukhi/Odia/Sinhala/Hebrew/Armenian/Georgian/Greek/Cyrillic/Cherokee/Mongolian/Tibetan/Thaana/Syriac/Ethiopic base glyphs 0.65, everything else 0.5.
 * It is an estimate, not a text layout: proportional fonts, letter
 * spacing, bold weight and real shaping all move the true width,
 * which is why the check allows 15% slack before warning and only
 * errors at 2x over.
 */
export function estimateTextWidthPx(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) || 0;
    if (/\p{M}/u.test(ch) || cp === 0x200d || cp === 0x200c || cp === 0xfe0f) continue;
    if (ch === ' ' || "ilj.,:;'|!()[]".includes(ch)) em += 0.3;
    else if ('MW@%'.includes(ch)) em += 0.8;
    else if (
      (cp >= 0x1100 && cp <= 0x11ff) || (cp >= 0x2e80 && cp <= 0x9fff) ||
      (cp >= 0xa000 && cp <= 0xa4ff) || (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) ||
      (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0x20000 && cp <= 0x2fa1f)
    ) em += 1.0;
    else if (
      (cp >= 0x0900 && cp <= 0x097f) || // Devanagari
      (cp >= 0x0980 && cp <= 0x09ff) || // Bengali
      (cp >= 0x0b80 && cp <= 0x0bff) || // Tamil
      (cp >= 0x0c00 && cp <= 0x0c7f) || // Telugu
      (cp >= 0x0d00 && cp <= 0x0d7f) || // Malayalam
      (cp >= 0x0c80 && cp <= 0x0cff) || // Kannada
      (cp >= 0x0a80 && cp <= 0x0aff) || // Gujarati
      (cp >= 0x0a00 && cp <= 0x0a7f) || // Gurmukhi
      (cp >= 0x0b00 && cp <= 0x0b7f) || // Odia
      (cp >= 0x0d80 && cp <= 0x0dff) || // Sinhala
      (cp >= 0x0e00 && cp <= 0x0e7f) || // Thai
      (cp >= 0x0e80 && cp <= 0x0eff) || // Lao
      (cp >= 0x1000 && cp <= 0x109f) || // Myanmar
      (cp >= 0x1780 && cp <= 0x17ff) || // Khmer
      (cp >= 0x0600 && cp <= 0x06ff) || // Arabic
      (cp >= 0x0590 && cp <= 0x05ff) || // Hebrew
      (cp >= 0x0530 && cp <= 0x058f) || // Armenian
      (cp >= 0x10a0 && cp <= 0x10ff) || // Georgian
      (cp >= 0x0370 && cp <= 0x03ff) || // Greek
      (cp >= 0x0400 && cp <= 0x04ff) || // Cyrillic
      (cp >= 0x13a0 && cp <= 0x13ff) || // Cherokee
      (cp >= 0x1800 && cp <= 0x18af) || // Mongolian
      (cp >= 0x0f00 && cp <= 0x0fff) || // Tibetan
      (cp >= 0x0780 && cp <= 0x07bf) || // Thaana
      (cp >= 0x0700 && cp <= 0x074f) || // Syriac
      (cp >= 0x1200 && cp <= 0x137f)    // Ethiopic
    ) em += 0.65;
    else em += 0.5;
  }
  return em * fontSize;
}

/** Semantics-only checks for one golden. Exported for unit tests. */
export function checkSemantics(nodes: SemanticsNode[]): RawFinding[] {
  const findings: RawFinding[] = [];
  const visible = nodes.filter((n) => !n.flags.has('isHidden'));
  const tappable = visible.filter(isTappable);
  const enabledTappable = tappable.filter((n) => !n.flags.has('isDisabled'));

  for (const node of tappable) {
    const name = (node.label || node.text || node.hint || node.tooltip || '').trim();
    if (!name) {
      findings.push({
        check: 'missing-label',
        severity: 'error',
        selector: selectorFor(node),
        message:
          `Tappable element at (${round(node.rect.x)}, ${round(node.rect.y)}) ` +
          `${round(node.rect.width)}x${round(node.rect.height)} has no semantics label, ` +
          'text, hint or tooltip — a screen reader announces it as an unnamed button.',
        measured: {
          xPx: round(node.rect.x),
          yPx: round(node.rect.y),
          widthPx: round(node.rect.width),
          heightPx: round(node.rect.height),
          flags: [...node.flags].sort().join(','),
        },
        fixHint:
          'Wrap it in Semantics(label: "...", button: true) or give the IconButton a tooltip, ' +
          'so assistive technology can name it.',
        bbox: { ...node.rect },
      });
    }
  }

  for (const node of enabledTappable) {
    if (node.rect.width < FLUTTER_MIN_TAP_TARGET - 0.5 || node.rect.height < FLUTTER_MIN_TAP_TARGET - 0.5) {
      findings.push({
        check: 'tap-target',
        severity: 'warn',
        selector: selectorFor(node),
        message:
          `Tap target ${displayName(node)} is ${round(node.rect.width)}x${round(node.rect.height)} ` +
          `logical px; minimum recommended is ${FLUTTER_MIN_TAP_TARGET}x${FLUTTER_MIN_TAP_TARGET}.`,
        measured: {
          widthPx: round(node.rect.width),
          heightPx: round(node.rect.height),
          minPx: FLUTTER_MIN_TAP_TARGET,
          label: (node.label || node.text || '').slice(0, 60),
        },
        fixHint:
          'Grow the hit area (padding, SizedBox, or MaterialTapTargetSize.padded) until it is ' +
          'at least 44x44 logical px, or space targets further apart.',
        bbox: { ...node.rect },
      });
    }
  }

  const candidates = enabledTappable.slice(0, 300);
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];
      const overlapW = Math.min(a.rect.x + a.rect.width, b.rect.x + b.rect.width) - Math.max(a.rect.x, b.rect.x);
      const overlapH = Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height) - Math.max(a.rect.y, b.rect.y);
      if (overlapW <= 8 || overlapH <= 8) continue;
      // Full containment is parent/child semantics (or a badge inside
      // its button), not two targets stealing each other's taps.
      const contains = (outer: BBox, inner: BBox): boolean =>
        inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 &&
        inner.x + inner.width <= outer.x + outer.width + 0.5 &&
        inner.y + inner.height <= outer.y + outer.height + 0.5;
      if (contains(a.rect, b.rect) || contains(b.rect, a.rect)) continue;
      const overlapArea = overlapW * overlapH;
      const smallerArea = Math.min(a.rect.width * a.rect.height, b.rect.width * b.rect.height);
      if (smallerArea <= 0 || overlapArea / smallerArea < 0.15) continue;
      findings.push({
        check: 'overlap',
        severity: 'error',
        selector: selectorFor(a),
        message:
          `Tappable elements overlap by ${round(overlapW)}x${round(overlapH)} logical px ` +
          `(${Math.round((overlapArea / smallerArea) * 100)}% of the smaller one): ` +
          `${selectorFor(a)} and ${selectorFor(b)}. One of them will steal taps from the other.`,
        measured: {
          overlapWidthPx: round(overlapW),
          overlapHeightPx: round(overlapH),
          overlapPercentOfSmaller: Math.round((overlapArea / smallerArea) * 100),
          otherSelector: selectorFor(b),
        },
        fixHint:
          'Separate them with margin/gap in the layout, or if the overlay is intentional, ' +
          'record it in the baseline with --write-baseline.',
        bbox: {
          x: round(Math.max(a.rect.x, b.rect.x)),
          y: round(Math.max(a.rect.y, b.rect.y)),
          width: round(overlapW),
          height: round(overlapH),
        },
      });
    }
  }

  for (const node of visible) {
    if (node.flags.has('isTextField')) continue; // fields scroll/clip by design
    // Visible text wins. The label is only a fallback: for plain
    // text nodes the semantics label IS the visible text, and for
    // wide tappables (text buttons, tiles) the merged label usually
    // contains it. A square-ish tappable is an icon button whose
    // label is an accessibility name ("Settings" on a 44x44 gear) —
    // estimating that as visible text would flag every icon button.
    const labelAsText =
      !isTappable(node) || node.rect.width > node.rect.height * 1.5;
    const text = (node.text !== undefined ? node.text : labelAsText ? node.label : '').trim();
    if (!text) continue;
    const fontSize = node.fontSize || TEXT_FIT_DEFAULT_FONT_SIZE;
    // Merged semantics join lines with \n (ListTile title + subtitle);
    // the widest line is what must fit, and each line gets a row.
    const textLines = text.split('\n').map((line) => line.trim()).filter(Boolean);
    const estimated = Math.max(...textLines.map((line) => estimateTextWidthPx(line, fontSize)));
    // Tappable labels (buttons, tiles) are single-line unless the
    // exporter says otherwise; plain text may wrap into the lines
    // its rect height allows at 1.4x line-height.
    const heightLines = Math.max(1, Math.floor(node.rect.height / (fontSize * 1.4)));
    const lines =
      node.maxLines ||
      Math.max(isTappable(node) ? 1 : heightLines, textLines.length);
    // Buttons carry horizontal padding the text cannot use.
    const usableWidth =
      isTappable(node) && node.rect.width > 32 ? node.rect.width - 16 : node.rect.width;
    // `estimated` is the widest single line, so capacity is one
    // line's usable width — extra lines only help wrapping text,
    // which the height/maxLines line count already accounts for by
    // letting a long single string spread over `lines` rows. When
    // the text already has explicit lines, no spreading is assumed.
    const capacity =
      textLines.length > 1 ? usableWidth : usableWidth * lines;
    const ratio = capacity > 0 ? estimated / capacity : Infinity;
    if (ratio <= TEXT_FIT_WARN_RATIO) continue;
    findings.push({
      check: 'text-overflow',
      severity: ratio >= TEXT_FIT_ERROR_RATIO ? 'error' : 'warn',
      selector: selectorFor(node),
      message:
        `Text "${text.slice(0, 60)}" is estimated at ${round(estimated)} logical px wide ` +
        `at ${fontSize}px font, but its rect offers ${round(capacity)}px ` +
        `(${round(node.rect.width)}px wide x ${lines} line${lines === 1 ? '' : 's'}): ` +
        `${round(ratio)}x the available width, so it likely ellipsizes or overflows. ` +
        'This is a length heuristic, not a text layout — verify on the golden.',
      measured: {
        text: text.slice(0, 80),
        textLength: [...text].length,
        estimatedWidthPx: round(estimated),
        availableWidthPx: round(capacity),
        rectWidthPx: round(node.rect.width),
        rectHeightPx: round(node.rect.height),
        linesAssumed: lines,
        fontSizePx: fontSize,
        overflowRatio: round(ratio),
      },
      fixHint:
        'Shorten the string, let it wrap (more lines / taller rect), shrink the font, ' +
        'or widen the element. If the real text fits, export its true fontSize/maxLines ' +
        'in the semantics JSON so the estimate uses them.',
      bbox: { ...node.rect },
    });
  }
  return findings;
}

/** Blank / near-blank finding for one golden, or undefined. */
export function checkGoldenImage(stats: PngStats, route: string): RawFinding | undefined {
  const dominant = round(stats.dominantPercent * 100) / 100;
  if (stats.dominantPercent >= BLANK_DOMINANT_PERCENT) {
    return {
      check: 'blank-image',
      severity: 'error',
      selector: route,
      message:
        `Golden image is blank: ${dominant}% of pixels are the single colour ` +
        `${stats.dominantColor} (${stats.width}x${stats.height}). The screen rendered ` +
        'nothing — or the capture happened before the first frame.',
      measured: {
        widthPx: stats.width,
        heightPx: stats.height,
        dominantPercent: dominant,
        dominantColor: stats.dominantColor,
        transparentPercent: round(stats.transparentPercent * 100) / 100,
        distinctColors: stats.distinctColors,
      },
      fixHint:
        'Check the widget actually builds (exceptions in the test log?), pump/settle ' +
        'before capturing, and confirm the golden is not an empty placeholder.',
    };
  }
  if (stats.dominantPercent >= NEAR_BLANK_DOMINANT_PERCENT) {
    return {
      check: 'blank-image',
      severity: 'warn',
      selector: route,
      message:
        `Golden image is near-blank: ${dominant}% of pixels are the single colour ` +
        `${stats.dominantColor} (${stats.width}x${stats.height}). A mostly-empty screen ` +
        '(splash, loading) can look like this legitimately — verify it is intended.',
      measured: {
        widthPx: stats.width,
        heightPx: stats.height,
        dominantPercent: dominant,
        dominantColor: stats.dominantColor,
        transparentPercent: round(stats.transparentPercent * 100) / 100,
        distinctColors: stats.distinctColors,
      },
      fixHint:
        'If this screen should have content, check for a build exception or a capture ' +
        'taken before data loaded. If it is an intended splash/empty state, baseline it.',
    };
  }
  return undefined;
}

interface GoldenFile {
  /** Absolute path of the PNG. */
  pngPath: string;
  /** Path relative to the scanned dir, posix separators (the route). */
  route: string;
  /** Absolute semantics path when the sibling file exists. */
  semanticsPath?: string;
}

function scanDir(dir: string, excludeDir?: string): { goldens: GoldenFile[]; orphans: string[] } {
  const goldens: GoldenFile[] = [];
  const semanticsFiles = new Set<string>();
  const pngBases = new Set<string>();
  const walk = (current: string): void => {
    if (excludeDir && path.resolve(current) === excludeDir) return;
    const entries = fs.readdirSync(current, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.semantics\.json$/i.test(entry.name)) {
        semanticsFiles.add(full);
      } else if (/\.png$/i.test(entry.name)) {
        pngBases.add(full.replace(/\.png$/i, ''));
        goldens.push({
          pngPath: full,
          route: path.relative(dir, full).split(path.sep).join('/'),
        });
      }
    }
  };
  walk(dir);
  for (const golden of goldens) {
    const sibling = golden.pngPath.replace(/\.png$/i, '.semantics.json');
    // Case-insensitive filesystems may store the sibling with the
    // exact name we probe; the set covers the scanned spelling.
    if (semanticsFiles.has(sibling) || fs.existsSync(sibling)) {
      golden.semanticsPath = sibling;
    }
  }
  const orphans = [...semanticsFiles]
    .filter((file) => !pngBases.has(file.replace(/\.semantics\.json$/i, '')))
    .sort();
  goldens.sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0));
  return { goldens, orphans };
}

function nameAndTheme(route: string): { name: string; theme: Theme } {
  const base = route.replace(/\.png$/i, '');
  const leaf = base.split('/').pop() || base;
  if (/\.dark$/i.test(leaf)) return { name: leaf.replace(/\.dark$/i, ''), theme: 'dark' };
  if (/\.light$/i.test(leaf)) return { name: leaf.replace(/\.light$/i, ''), theme: 'light' };
  return { name: leaf, theme: 'light' };
}

const MAX_SCREENSHOTS_PER_RENDER = 40;

/**
 * Check a directory of Flutter goldens + semantics. Synchronous work
 * wrapped in a Promise to mirror runChecks. Throws (usage error)
 * when the directory does not exist or holds no goldens/semantics.
 */
export async function runFlutterChecks(dir: string, options: FlutterOptions = {}): Promise<RunResult> {
  const runStartedAt = Date.now();
  const resolvedDir = path.resolve(dir);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    throw new Error(
      `Flutter goldens directory not found: ${resolvedDir}\n` +
        'Point shotverdict flutter at the folder holding <name>.png goldens ' +
        '(and optional <name>.semantics.json files).'
    );
  }
  const excludeDir = options.excludeDir ? path.resolve(options.excludeDir) : undefined;
  const { goldens, orphans } = scanDir(resolvedDir, excludeDir);
  if (goldens.length === 0 && orphans.length === 0) {
    throw new Error(
      `No golden PNGs found under ${resolvedDir}. ` +
        'Expected <name>.png files (optionally with <name>.semantics.json beside each). ' +
        'Nothing was checked, so this is not a clean result.'
    );
  }
  if (options.screenshotDir) fs.mkdirSync(options.screenshotDir, { recursive: true });
  const overrides = options.severityOverrides || {};
  const renders: RenderResult[] = [];
  let findingSeq = 0;
  let withSemantics = 0;

  const addFindings = (
    render: RenderResult,
    raw: RawFinding[],
    png: DecodedPng | undefined,
    scaleX: number,
    scaleY: number
  ): void => {
    for (const rawFinding of raw) {
      const override = overrides[rawFinding.check];
      if (override === 'off') continue;
      const finding: Finding = {
        ...rawFinding,
        severity: override || rawFinding.severity,
        confidence: rawFinding.confidence || (rawFinding.check === 'text-overflow' ? 'medium' : 'high'),
        source: rawFinding.source || (rawFinding.check === 'blank-image' ? 'golden-image' : 'flutter-semantics'),
        id: 'f' + ++findingSeq,
        route: render.route,
        routeName: render.routeName,
        viewport: render.viewport,
        theme: render.theme,
      };
      attachSuggestedFix(finding);
      render.findings.push(finding);
    }
    if (options.screenshotDir && png) {
      const slug = render.route.replace(/\.png$/i, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'golden';
      render.findings.slice(0, MAX_SCREENSHOTS_PER_RENDER).forEach((finding, i) => {
        const fileName = `${slug}-${finding.check}-${i + 1}.png`;
        const box = finding.bbox
          ? {
              x: finding.bbox.x * scaleX,
              y: finding.bbox.y * scaleY,
              width: finding.bbox.width * scaleX,
              height: finding.bbox.height * scaleY,
            }
          : undefined;
        try {
          fs.writeFileSync(path.join(options.screenshotDir as string, fileName), annotatePng(png, box, finding.severity));
          finding.screenshot = 'screenshots/' + fileName;
        } catch {
          /* evidence copy is best-effort; the finding stands */
        }
      });
    }
  };

  for (const golden of goldens) {
    const { name, theme: fileTheme } = nameAndTheme(golden.route);
    options.onProgress?.(`Checking Flutter golden ${golden.route}`);
    let png: DecodedPng | undefined;
    let decodeError: string | undefined;
    try {
      png = decodePng(fs.readFileSync(golden.pngPath), golden.route);
    } catch (err) {
      decodeError = (err as Error).message;
    }
    let semantics: SemanticsFile | undefined;
    let semanticsError: string | undefined;
    if (golden.semanticsPath) {
      try {
        semantics = parseSemantics(
          fs.readFileSync(golden.semanticsPath, 'utf8'),
          path.relative(resolvedDir, golden.semanticsPath).split(path.sep).join('/')
        );
        withSemantics++;
      } catch (err) {
        semanticsError = (err as Error).message;
      }
    }
    const dpr =
      semantics?.devicePixelRatio ||
      (semantics?.width && png ? png.width / semantics.width : 1);
    const logicalWidth = semantics?.width || (png ? Math.round(png.width / dpr) : 0);
    const logicalHeight = semantics?.height || (png ? Math.round(png.height / dpr) : 0);
    const render: RenderResult = {
      route: golden.route,
      routeName: semantics?.name || name,
      viewport: { name: 'flutter', width: logicalWidth, height: logicalHeight },
      theme: semantics?.theme || fileTheme,
      findings: [],
    };
    const incompleteReasons: string[] = [];
    if (decodeError) incompleteReasons.push(decodeError);
    if (semanticsError) incompleteReasons.push(semanticsError);
    if (incompleteReasons.length > 0) {
      render.incomplete =
        incompleteReasons.join(' ') + ' This golden was not checked and is not clean.';
    } else if (png) {
      const raw: RawFinding[] = [];
      const blank = checkGoldenImage(pngStats(png), golden.route);
      if (blank) raw.push(blank);
      if (semantics) raw.push(...checkSemantics(semantics.nodes));
      addFindings(
        render,
        raw,
        png,
        logicalWidth > 0 ? png.width / logicalWidth : 1,
        logicalHeight > 0 ? png.height / logicalHeight : 1
      );
    }
    renders.push(render);
  }

  for (const orphan of orphans) {
    const route = path.relative(resolvedDir, orphan).split(path.sep).join('/');
    let semantics: SemanticsFile | undefined;
    try {
      semantics = parseSemantics(fs.readFileSync(orphan, 'utf8'), route);
    } catch {
      /* the missing PNG is the headline; parse detail adds nothing */
    }
    const { name, theme } = nameAndTheme(route.replace(/\.semantics\.json$/i, '.png'));
    renders.push({
      route,
      routeName: semantics?.name || name,
      viewport: {
        name: 'flutter',
        width: semantics?.width || 0,
        height: semantics?.height || 0,
      },
      theme: semantics?.theme || theme,
      findings: [],
      incomplete:
        `Semantics file ${route} has no sibling golden PNG ` +
        `(${route.replace(/\.semantics\.json$/i, '.png')} is missing), so this screen ` +
        'was not checked and is not clean. Export the golden beside it or remove the file.',
    });
  }

  const findings = renders.flatMap((r) => r.findings);
  const byCheck: Record<string, number> = {};
  for (const f of findings) byCheck[f.check] = (byCheck[f.check] || 0) + 1;
  const flutter: FlutterInfo = {
    dir,
    goldens: goldens.length,
    withSemantics,
    withoutSemantics: goldens.length - goldens.filter((g) => g.semanticsPath).length,
    orphanSemantics: orphans.length,
  };
  const flutterTiming = {
    totalMs: Math.round(Date.now() - runStartedAt),
    workers: 1,
    renders: {
      count: renders.length,
      totalMs: Math.round(Date.now() - runStartedAt),
      averageMs: renders.length ? Math.round((Date.now() - runStartedAt) / renders.length) : 0,
      slowestMs: 0,
    },
    routes: renders.map((r) => ({
      route: r.route,
      routeName: r.routeName,
      renders: 1,
      totalMs: 0,
      averageMs: 0,
      slowestMs: 0,
    })),
  };
  return {
    target: dir,
    browser: 'flutter',
    flutter,
    timing: flutterTiming,
    generatedAt: new Date().toISOString(),
    renders,
    findings,
    summary: {
      routes: renders.length,
      renders: renders.length,
      errors: findings.filter((f) => f.severity === 'error').length,
      warnings: findings.filter((f) => f.severity === 'warn').length,
      infos: findings.filter((f) => f.severity === 'info').length,
      incomplete: renders.filter((r) => r.incomplete).length,
      byCheck,
      ignored: 0,
      security: { errors: 0, warnings: 0, infos: 0, total: 0 },
      externalResources: { total: 0, origins: 0 },
      securitySummary: computeSecuritySummary([], []),
      timing: flutterTiming,
    },
  };
}
