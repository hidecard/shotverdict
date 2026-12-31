import type { ProxyInput } from './proxy';

export type { ProxyInput, ProxySettings } from './proxy';

export type Severity = 'error' | 'warn' | 'info';
export type Theme = 'light' | 'dark';

/** Browser engine used to render pages (Playwright). Default "chromium". */
export type BrowserEngine = 'chromium' | 'firefox' | 'webkit';
export const BROWSER_ENGINES: BrowserEngine[] = ['chromium', 'firefox', 'webkit'];

/** One URL to check, optionally with a human route name (Storybook stories). */
export interface CheckTarget {
  url: string;
  /** Human-readable route name, e.g. "Components/Button / Primary". */
  name?: string;
  /**
   * Storybook story iframe: the false-clean guard is skipped because a
   * story is legitimately a near-empty page (one button, tiny text, no
   * title) — the shape the guard would otherwise mark INCOMPLETE.
   */
  story?: boolean;
}

export interface FlutterInfo {
  /** Directory the goldens were read from, as given by the user. */
  dir: string;
  /** Golden PNGs found (each becomes one render). */
  goldens: number;
  /** Goldens with a sibling <name>.semantics.json (full semantics checks). */
  withSemantics: number;
  /** Goldens without one (only the blank-image check ran for them). */
  withoutSemantics: number;
  /** <name>.semantics.json files with no sibling <name>.png (INCOMPLETE). */
  orphanSemantics: number;
}

export interface StorybookInfo {
  /** Storybook base URL the stories were discovered from. */
  url: string;
  /** Index file the stories came from: "index.json" (v7+) or "stories.json" (v6). */
  source: string;
  storiesDiscovered: number;
  storiesChecked: number;
  /** True when --max-stories cut the list (more stories exist than were checked). */
  truncated: boolean;
}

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
  | 'console-error'
  | 'security-header'
  | 'mixed-content'
  | 'insecure-form'
  | 'unsafe-target-blank'
  | 'inline-script'
  | 'insecure-cookie'
  | 'missing-label'
  | 'blank-image'
  | 'zawgyi-encoding'
  | 'font-fallback'
  | 'keyboard-navigation'
  | 'focus-visibility'
  | 'heading-structure'
  | 'aria-attributes'
  | 'screen-reader'
  | 'visual-diff'
  | 'pixel-difference';

export interface Viewport {
  name: string;
  width: number;
  height: number;
  /** "portrait" | "landscape" — passed to the browser context. Defaults to portrait when width < height. */
  orientation?: 'portrait' | 'landscape';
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
  /** Human route name when the target had one (Storybook story title/name). */
  routeName?: string;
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
  /** Human route name when the target had one (Storybook story title/name). */
  routeName?: string;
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
  /**
   * Browser engine the renders ran in, or "flutter" when the renders
   * are Flutter golden screenshots + semantics (no browser involved).
   */
  browser: BrowserEngine | 'flutter';
  /** Set in Storybook mode: discovery source and story counts. */
  storybook?: StorybookInfo;
  /** Set in Flutter mode: golden/semantics counts. */
  flutter?: FlutterInfo;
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

export interface ScenarioStep {
  action: 'click' | 'wait' | 'type' | 'screenshot' | 'scroll';
  selector?: string;
  value?: string;
  timeout?: number;
}

export interface Scenario {
  name: string;
  steps: ScenarioStep[];
}

export interface ShotVerdictConfig {
  /** Interaction scenarios run per route before probing (click/wait/screenshot). */
  scenarios?: Scenario[];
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
  /** Directory of baseline screenshots for visual regression comparison. */
  visualBaseline?: string;
  /** Write current full-page screenshots as visual baseline to this dir (exits 0). */
  writeVisualBaseline?: string;
  /**
   * Proxy for the browser, e.g. "http://host:3128" or
   * "socks5://host:1080" (credentials may be embedded in the URL), or
   * an object { server, username?, password?, bypass? }.
   * Precedence: --proxy flag > this > HTTPS_PROXY > HTTP_PROXY.
   */
  proxy?: ProxyInput;
  /** Browser engine: "chromium" (default), "firefox" or "webkit". */
  browser?: BrowserEngine;
  /**
   * Storybook base URL (e.g. "http://localhost:6006"). When set, stories
   * are discovered from its index.json/stories.json and each story iframe
   * is checked instead of baseUrl/routes.
   */
  storybook?: string;
  /** Cap on stories checked in Storybook mode. Default 50. */
  maxStories?: number;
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
  'security-header': 'Missing or weak security response header',
  'mixed-content': 'HTTPS page loading http subresource',
  'insecure-form': 'Form submits insecurely (http / password in GET)',
  'unsafe-target-blank': 'target=_blank without rel=noopener',
  'inline-script': 'Inline event handler or javascript: URL',
  'insecure-cookie': 'Cookie missing Secure/HttpOnly/SameSite',
  'missing-label': 'Tappable element has no label',
  'blank-image': 'Golden image is blank or near-blank',
  'zawgyi-encoding': 'Zawgyi encoding detected',
  'font-fallback': 'Missing font fallback',
  'keyboard-navigation': 'Keyboard navigation issue',
  'focus-visibility': 'Focus not visible',
  'heading-structure': 'Heading structure issue',
  'aria-attributes': 'ARIA attribute issue',
  'screen-reader': 'Screen reader issue',
  'visual-diff': 'Visual difference detected',
  'pixel-difference': 'Pixel difference detected',
};
