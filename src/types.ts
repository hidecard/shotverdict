import type { ProxyInput } from './proxy';

export type { ProxyInput, ProxySettings } from './proxy';

export type Severity = 'error' | 'warn' | 'info';
export type Theme = 'light' | 'dark';

export type CheckId =
  | 'horizontal-overflow'
  | 'text-clipped'
  | 'text-overflow'
  | 'contrast'
  | 'tap-target'
  | 'overlap'
  | 'broken-image'
  | 'stretched-image'
  | 'tofu-glyph'
  | 'line-clipping'
  | 'console-error';

export interface Viewport {
  name: string;
  width: number;
  height: number;
}

export interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A finding as produced by the in-page probe (no route/viewport/theme yet). */
export interface RawFinding {
  check: CheckId;
  severity: Severity;
  selector: string;
  message: string;
  measured: Record<string, number | string>;
  fixHint: string;
  bbox?: BBox;
}

/** A finding enriched by the runner with render context and evidence. */
export interface Finding extends RawFinding {
  id: string;
  route: string;
  viewport: Viewport;
  theme: Theme;
  /** Set when found in a text-expansion render: the expansion percent (e.g. 40). */
  expansionPercent?: number;
  /** Path of the annotated screenshot crop, relative to the report dir. */
  screenshot?: string;
  /** Set when a baseline was applied: true = known/baselined, false = new. */
  baselined?: boolean;
}

export interface RenderResult {
  route: string;
  viewport: Viewport;
  theme: Theme;
  /** Set for text-expansion renders: visible text was lengthened by this percent. */
  expansionPercent?: number;
  findings: Finding[];
  /** Set when the page itself could not be loaded/rendered. */
  loadError?: string;
  /**
   * Set when the page loaded but does not look like the app (block /
   * error / intercept page: no title, very few elements, tiny text).
   * The render was NOT checked and must never read as clean.
   */
  incomplete?: string;
}

export interface RunResult {
  target: string;
  generatedAt: string;
  renders: RenderResult[];
  findings: Finding[];
  summary: {
    routes: number;
    renders: number;
    errors: number;
    warnings: number;
    infos: number;
    /** Renders marked INCOMPLETE by the false-clean guard (not checked). */
    incomplete: number;
    byCheck: Record<string, number>;
  };
}

export interface ShotVerdictConfig {
  /** Base URL that relative routes resolve against. */
  baseUrl?: string;
  /** Routes (paths like "/pricing" or absolute URLs) to check. */
  routes?: string[];
  viewports?: Viewport[];
  themes?: Theme[];
  /** CSS selectors whose subtrees are excluded from all DOM checks. */
  ignoreSelectors?: string[];
  /** Per-check severity override, or "off" to disable a check. */
  severityOverrides?: Partial<Record<CheckId, Severity | 'off'>>;
  /**
   * Also render every route with visible text lengthened by this percent
   * (e.g. 40 simulates longer translations) and run the same checks.
   * 0 or omitted disables expansion renders.
   */
  expandPercent?: number;
  /** Lowest severity that makes the CLI exit 1. Default "error"; "never" always exits 0. */
  failOn?: 'error' | 'warn' | 'never';
  /** Where report.html / evidence.json / screenshots are written. */
  outputDir?: string;
  /**
   * Path to a baseline file (see --write-baseline). When set, only
   * findings NOT in the baseline count toward the exit code.
   */
  baseline?: string;
  /** Write the current findings as a baseline to this path (exits 0). */
  writeBaseline?: string;
  /** Also write SARIF 2.1.0 results to this path. */
  sarif?: string;
  /**
   * Proxy for the browser, e.g. "http://host:3128" or
   * "socks5://host:1080" (credentials may be embedded in the URL), or
   * an object { server, username?, password?, bypass? }.
   * Precedence: --proxy flag > this > HTTPS_PROXY > HTTP_PROXY.
   */
  proxy?: ProxyInput;
}

export const DEFAULT_VIEWPORTS: Viewport[] = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
];

export const DEFAULT_THEMES: Theme[] = ['light', 'dark'];

export const CHECK_LABELS: Record<CheckId, string> = {
  'horizontal-overflow': 'Horizontal page overflow',
  'text-clipped': 'Text clipped by its container',
  'text-overflow': 'Text overflowing its button/card',
  contrast: 'Contrast below WCAG AA',
  'tap-target': 'Tap target under 44x44',
  overlap: 'Overlapping interactive elements',
  'broken-image': 'Broken image',
  'stretched-image': 'Image stretched out of aspect',
  'tofu-glyph': 'Missing glyph (tofu box)',
  'line-clipping': 'Stacked marks clipped by line-height',
  'console-error': 'Console error during load',
};
