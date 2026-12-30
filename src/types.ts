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
  /** Path of the annotated screenshot crop, relative to the report dir. */
  screenshot?: string;
}

export interface RenderResult {
  route: string;
  viewport: Viewport;
  theme: Theme;
  findings: Finding[];
  /** Set when the page itself could not be loaded/rendered. */
  loadError?: string;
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
  /** Where report.html / evidence.json / screenshots are written. */
  outputDir?: string;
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
  'console-error': 'Console error during load',
};
