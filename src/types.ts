import type { ProxyInput } from './proxy';
import type { PluginInfo, ShotVerdictPlugin } from './plugin';

export type { PluginContext, PluginFinding, PluginInfo, ShotVerdictPlugin } from './plugin';

export type { ProxyInput, ProxySettings } from './proxy';

export type Severity = 'error' | 'warn' | 'info';
export type Theme = 'light' | 'dark';

/** How sure ShotVerdict is that a finding is a real defect (not noise). */
export type Confidence = 'high' | 'medium' | 'low';

/**
 * Passive-security severity profile (config `security.profile`, CLI
 * `--security-profile`). Maps the security checks' severities:
 * relaxed = headers info (HSTS off), balanced = defaults,
 * strict = headers/cookies/SRI error, owasp-baseline = strict plus
 * weak-value rules (CSP 'unsafe-inline', short HSTS, weak Referrer).
 * Explicit `severityOverrides` always win over the profile.
 */
export type SecurityProfile = 'relaxed' | 'balanced' | 'strict' | 'owasp-baseline';
export const SECURITY_PROFILES: SecurityProfile[] = [
  'relaxed',
  'balanced',
  'strict',
  'owasp-baseline',
];

/** SSRF guard for target URLs (CLI `--network-policy`). */
export type NetworkPolicyName = 'public-only' | 'allow-private';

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

export type BuiltInCheckId =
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
  | 'permissions-policy'
  | 'coop'
  | 'corp'
  | 'sri'
  | 'cache-control'
  | 'missing-label'
  | 'blank-image'
  | 'focus-visible'
  | 'bidi-overflow'
  | 'reduced-motion'
  | 'unbroken-overflow';

/**
 * A check id: a built-in check, or a custom-check plugin name
 * (config `plugins: [{ name, check }]`). The `string & {}` arm keeps
 * editor completion for the built-ins while allowing plugin names.
 */
export type CheckId = BuiltInCheckId | (string & {});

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

/**
 * Machine-applicable auto-fix suggestion attached to a finding
 * (v1.4.0). `css` is a ready rule for the finding selector when the
 * fix is CSS; `diff` is a unified-diff-style snippet (CSS, HTML or a
 * response-header line) an agent can apply or adapt. Suggestions are
 * deterministic starting points from the measured values — review
 * before applying; they are never applied by ShotVerdict itself.
 */
export interface SuggestedFix {
  css?: string;
  diff?: string;
  /** Why this fix, and what to check after applying it. */
  note?: string;
}

/** One interaction step of a scenario (config `scenarios`). */
export type ScenarioActionType =
  | 'click'
  | 'hover'
  | 'fill'
  | 'waitForSelector'
  | 'waitForText'
  | 'pressKey'
  | 'assertVisible'
  | 'upload';

export interface ScenarioAction {
  type: ScenarioActionType;
  /**
   * CSS selector (Playwright locator; first match is used). Required
   * for click/hover/fill/waitForSelector/upload; optional scope for
   * waitForText/pressKey/assertVisible (assertVisible needs a
   * selector or a text).
   */
  selector?: string;
  /** Text to type for `fill`; local file path for `upload` (required there). */
  value?: string;
  /** Visible text for `waitForText` / `assertVisible` (substring). */
  text?: string;
  /** Key for `pressKey`, Playwright key syntax (e.g. "Enter", "Escape", "Tab", "Control+k"). */
  key?: string;
  /** Per-action timeout, ms (100-30000; default 5000). */
  timeoutMs?: number;
}

/**
 * Interactive-state scenario (v1.4.0; waitForSelector/waitForText/
 * pressKey/assertVisible added v1.7.0; upload added v3.6.0): actions applied after load,
 * before checks, in ADDITIONAL renders labelled with the scenario
 * name (base renders are unchanged). Applies to every route/story
 * unless `routes` limits it (substring/glob matched against the
 * route URL or story route name). A failed action marks that render
 * INCOMPLETE — the un-interacted state is never reported as the
 * scenario state.
 */
export interface Scenario {
  name: string;
  actions: ScenarioAction[];
  routes?: string[];
}

/** Script-stress render kinds (`--stress-scripts`, v1.4.0). */
export type StressScript = 'arabic-rtl' | 'devanagari';
export const STRESS_SCRIPTS: StressScript[] = ['arabic-rtl', 'devanagari'];

/** A finding as produced by the in-page probe (no route/viewport/theme yet). */
export interface RawFinding {
  check: CheckId;
  severity: Severity;
  selector: string;
  message: string;
  measured: Record<string, number | string>;
  fixHint: string;
  bbox?: BBox;
  /**
   * Confidence this is a real defect. Security findings always set it
   * (header/DOM facts are `high`); the runner fills a default for the
   * layout checks (`medium` for font-dependent tofu/line-clipping).
   */
  confidence?: Confidence;
  /** Auto-fix suggestion (css/diff/note), filled by the runner. */
  suggestedFix?: SuggestedFix;
  /**
   * Where the evidence came from: `response-header`, `set-cookie`,
   * `rendered-dom`, `console`, `flutter-semantics`, `golden-image`…
   */
  source?: string;
  /** Set on custom-check findings: the plugin name (= check id). */
  plugin?: string;
}

/** One cross-origin subresource a route loads (external inventory). */
export interface ExternalResource {
  /** Element that loads it: script, link, img, iframe, video… */
  element: string;
  url: string;
  origin: string;
  /** True when the element carries an SRI `integrity` attribute. */
  integrity: boolean;
}

/** External resources found on one route (once per route). */
export interface RouteExternalResources {
  route: string;
  routeName?: string;
  resources: ExternalResource[];
}

/**
 * Per-finding ignore rule (config `ignore`). `check` is a check id or
 * `*`; `selector` must match the finding selector exactly (or `*`);
 * optional `route` is a substring/glob matched against the route URL.
 * `reason` is required — an ignore without a written reason is a
 * config error, so suppressions stay auditable.
 */
export interface IgnoreRule {
  check: string;
  selector: string;
  reason: string;
  route?: string;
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
  /** Set when found in a font-scale render: root font-size percent (e.g. 130). */
  fontScale?: number;
  /** Set when found in a scenario render: the scenario name. */
  scenario?: string;
  /** Set when found in a script-stress render. */
  stressScript?: StressScript;
  /** Set when found in a reduced-motion render (prefers-reduced-motion: reduce emulated). */
  reducedMotion?: boolean;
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
  /** Set for font-scale renders: root font-size was scaled to this percent. */
  fontScale?: number;
  /** Set for scenario renders: actions were applied before checks. */
  scenario?: string;
  /** Set for script-stress renders (text replaced, dir/lang set). */
  stressScript?: StressScript;
  /** Set for reduced-motion renders (prefers-reduced-motion: reduce emulated). */
  reducedMotion?: boolean;
  /** Wall-clock duration of this render, ms (v1.7.0 timing summary). */
  durationMs?: number;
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

/** One observed request during a route's first normal render (v1.5.0). */
export interface NetworkRequestRecord {
  url: string;
  method: string;
  /** Playwright resource type: document, script, stylesheet, image, font, xhr, fetch… */
  resourceType: string;
  /** Hostname (with non-default port), or "(data:)"-style scheme label. */
  domain: string;
  origin: string;
  /** http(s)/ws(s) origin different from the document origin. */
  thirdParty: boolean;
  /** False for data:/blob:/about: etc. (counted, but not network traffic). */
  network: boolean;
  status?: number;
  failure?: string;
  /** Response body bytes when the browser reported a size. */
  responseBytes?: number;
}

export interface NetworkDomainCount {
  domain: string;
  requests: number;
  thirdParty: boolean;
  responseBytes?: number;
}

export interface NetworkFailedRequest {
  /** Origin + path only; query/fragment stripped (tokens stay out). */
  url: string;
  method: string;
  resourceType: string;
  domain: string;
  thirdParty: boolean;
  failure: string;
}

/**
 * Network inventory for one route (issue #11, v1.5.0): requests
 * observed during its first successful normal render (navigation,
 * load, auto-scroll, checks). Aggregates only — individual request
 * URLs are not stored. An inventory, not a budget: no findings.
 */
export interface RouteNetworkInventory {
  route: string;
  routeName?: string;
  totalRequests: number;
  networkRequests: number;
  /** data:/blob:/about: requests (not network traffic). */
  nonNetworkRequests: number;
  byType: Record<string, number>;
  byMethod: Record<string, number>;
  /** Sorted by request count desc, capped (see domainsTruncated). */
  byDomain: NetworkDomainCount[];
  domainsTruncated: number;
  firstParty: { requests: number; domains: number };
  thirdParty: {
    requests: number;
    domains: number;
    domainList: string[];
    byType: Record<string, number>;
  };
  responses: number;
  statusClasses: Record<string, number>;
  failedRequests: number;
  /** First failed requests (capped; failedRequests is complete). */
  failed: NetworkFailedRequest[];
  /** Sum of response body bytes the browser reported sizes for. */
  responseBytes: number;
  responsesWithSize: number;
}

/** Run-level network inventory aggregate (summary.network). */
export interface NetworkInventorySummary {
  routes: number;
  totalRequests: number;
  networkRequests: number;
  nonNetworkRequests: number;
  byType: Record<string, number>;
  byMethod: Record<string, number>;
  byDomain: NetworkDomainCount[];
  domainsTruncated: number;
  firstPartyRequests: number;
  thirdParty: {
    requests: number;
    domains: number;
    domainList: string[];
    byType: Record<string, number>;
  };
  responses: number;
  statusClasses: Record<string, number>;
  failedRequests: number;
  responseBytes: number;
  responsesWithSize: number;
}

export interface ThirdPartyRiskFactor {
  factor: string;
  count: number;
  points: number;
}

/**
 * Third-party risk score (v1.4.0): a simple, documented 0-100 score
 * from the external-resource inventory. It is a triage signal, not a
 * security rating: external script without SRI +15 each (cap 45),
 * external stylesheet without SRI +8 each (cap 24), external iframe
 * +10 each (cap 20), http:// external resource +10 each (cap 20),
 * each distinct external origin +2 (cap 10); total capped at 100.
 * Levels: 0 none, 1-19 low, 20-49 medium, 50-79 high, 80+ critical.
 */
export interface ThirdPartyRisk {
  score: number;
  level: 'none' | 'low' | 'medium' | 'high' | 'critical';
  factors: ThirdPartyRiskFactor[];
  formula: string;
}

export interface SecuritySummary {
  total: number;
  errors: number;
  warnings: number;
  infos: number;
  byCheck: Record<string, number>;
  external: {
    total: number;
    origins: number;
    originList: string[];
    scripts: number;
    scriptsWithoutSri: number;
    stylesheetsWithoutSri: number;
    iframes: number;
    httpResources: number;
  };
  thirdPartyRisk: ThirdPartyRisk;
}

/** Per-route timing rollup (v1.7.0 timing summary). */
export interface RouteTiming {
  route: string;
  routeName?: string;
  renders: number;
  totalMs: number;
  averageMs: number;
  slowestMs: number;
}

/**
 * Timing budget verdict (v2.0.0, `--timing-budget <ms>`): the whole
 * run's wall-clock against an explicit limit. Exceeding it fails the
 * run (CLI exit 1, MCP verdict "fail", Vite build fails) even when
 * every check passes — it is a gate the user asked for, not a finding.
 */
export interface TimingBudget {
  limitMs: number;
  totalMs: number;
  exceeded: boolean;
  /** Milliseconds over the limit (0 when within budget). */
  overByMs: number;
}

/** Browser-context pool stats (v2.0.0, `--reuse-contexts`). */
export interface ContextReuseStats {
  /** Contexts created during the run. */
  created: number;
  /** Renders that reused a pooled context instead of creating one. */
  reused: number;
}

/** Static-asset cache stats (v2.0.0, `--cache`). */
export interface AssetCacheStats {
  enabled: boolean;
  hits: number;
  misses: number;
  entries: number;
  /** Bytes held in the in-memory cache at end of run. */
  bytes: number;
}

/**
 * Timing summary (v1.7.0): wall-clock for the whole run plus
 * per-render and per-route durations. `workers` is the route-level
 * parallelism actually used (1 = sequential); `renderWorkers`
 * (v2.0.0) is the within-route render parallelism, so peak concurrent
 * pages is workers x renderWorkers. Durations include navigation,
 * checks and screenshots for that render.
 */
export interface TimingSummary {
  totalMs: number;
  workers: number;
  /** Within-route render parallelism (v2.0.0; 1 = sequential). */
  renderWorkers?: number;
  /** True when browser contexts were pooled/reused (v2.0.0). */
  reuseContexts?: boolean;
  contexts?: ContextReuseStats;
  cache?: AssetCacheStats;
  /** Present only when a timing budget was set (v2.0.0). */
  budget?: TimingBudget;
  renders: { count: number; totalMs: number; averageMs: number; slowestMs: number };
  routes: RouteTiming[];
}

/** Framework adapter names (v1.9.0 Django + Rails; v2.3.0 SvelteKit + Nuxt + Astro). */
export type FrameworkName = 'generic' | 'laravel' | 'nextjs' | 'django' | 'rails' | 'sveltekit' | 'nuxt' | 'astro' | 'remix' | 'solidstart' | 'qwik' | 'angular' | 'ember' | 'phoenix';

/** Changed-only facts carried into evidence (v1.8.0; never secrets). */
export interface ChangedOnlyInfo {
  /** Git base ref the diff was taken against, when given. */
  base?: string;
  changedFiles: string[];
  /** True when a shared/unknown change widened to all routes. */
  allRoutes: boolean;
  selectedRoutes: string[];
  checkedRoutes: string[];
  /** Config/discovered routes not checked because unchanged. */
  skippedRoutes: number;
  reasons: string[];
}

/** Framework facts carried into evidence (never secrets). */
export interface FrameworkInfo {
  name: FrameworkName;
  /** How the framework was detected (signals found in the project). */
  signals: string[];
  /** Routes discovered from the project (safe GET routes checked). */
  discoveredRoutes?: number;
  /** Discovered routes skipped as unsafe (params/auth/destructive). */
  skippedRoutes?: number;
  /** True when ShotVerdict started the app (--start confirmed). */
  startedByShotVerdict?: boolean;
}

/** One route/viewport/theme compared at 100% vs a scaled font size. */
export interface FontScaleCompareEntry {
  route: string;
  routeName?: string;
  viewport: Viewport;
  theme: Theme;
  baseScale: 100;
  scaledScale: number;
  /** Comparable layout findings at 100% (once-per-route checks excluded). */
  baseFindings: number;
  scaledFindings: number;
  /** Findings present at the scaled size but not at 100%. */
  newAtScaled: Array<{ check: CheckId; selector: string; severity: Severity }>;
  /** Findings only at 100% (count only; usually layout that reflows away). */
  onlyAtBase: number;
}

/** 100%-vs-200% comparison across the run (v2.5.0). */
export interface FontScaleCompare {
  /** Extra scales rendered (the sweep), ascending. */
  scales: number[];
  baseScale: 100;
  /** Scale compared against 100%: 200 when rendered, else the largest. */
  scaledScale: number;
  entries: FontScaleCompareEntry[];
  newAtScaledTotal: number;
}

export interface RunResult {
  target: string;
  /** Custom-check plugins that ran (name/label/description), if any. */
  plugins?: PluginInfo[];
  /** Security profile the security severities were mapped with. */
  securityProfile?: SecurityProfile;
  /** True when only the security checks ran (--security-only). */
  securityOnly?: boolean;
  /** Effective SSRF network policy for target/subresource URLs. */
  networkPolicy?: NetworkPolicyName;
  /** Cross-origin subresources per route (external inventory). */
  externalResources?: RouteExternalResources[];
  /** Observed requests per route (network inventory, v1.5.0). */
  networkInventory?: RouteNetworkInventory[];
  /**
   * Browser engine the renders ran in, or "flutter" when the renders
   * are Flutter golden screenshots + semantics (no browser involved).
   */
  browser: BrowserEngine | 'flutter';
  /** Set in Storybook mode: discovery source and story counts. */
  storybook?: StorybookInfo;
  /** Set in Flutter mode: golden/semantics counts. */
  flutter?: FlutterInfo;
  /** Timing summary: total + per-render/per-route durations (v1.7.0). */
  timing?: TimingSummary;
  /** Framework adapter facts when --framework/config framework was used. */
  framework?: FrameworkInfo;
  /** Changed-only selection facts when --changed-only was used (v1.8.0). */
  changedOnly?: ChangedOnlyInfo;
  /** True when a Playwright storageState (auth) was applied. Contents are never recorded. */
  authStorageState?: boolean;
  generatedAt: string;
  /**
   * 100%-vs-scaled comparison (v2.5.0), present when font-scale
   * renders ran: findings new at 200% (or the largest scale).
   */
  fontScaleCompare?: FontScaleCompare;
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
    /** Findings suppressed by config `ignore` rules (with reasons). */
    ignored?: number;
    /** Security-check findings only (subset of the totals above). */
    security?: { errors: number; warnings: number; infos: number; total: number };
    /** External (cross-origin) subresources inventoried across routes. */
    externalResources?: { total: number; origins: number };
    /** Passive-security summary incl. third-party risk score. */
    securitySummary?: SecuritySummary;
    /** Network inventory aggregate (requests by type/domain/third-party). */
    network?: NetworkInventorySummary;
    /** Timing summary (same object as RunResult.timing). */
    timing?: TimingSummary;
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
  /**
   * Also render every route with the root font-size scaled to this
   * percent (e.g. 130 simulates a user who raised their browser font
   * size; rem/em layouts grow, px-sized text does not). 100 or omitted
   * disables the extra renders. Valid range 100-300.
   */
  fontScale?: number | number[];
  /**
   * Font-scale sweep (v2.5.0): render at 130%, 150% and 200% root
   * font size, each labelled, with a 100%-vs-200% comparison in the
   * report/evidence. Same as `fontScale: [130, 150, 200]` /
   * `--font-scale-sweep`.
   */
  fontScaleSweep?: boolean;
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
  /**
   * Passive web-security settings. `profile` maps security severities
   * (default "balanced"); `sensitiveRoutes` lists route patterns
   * (substring, or glob with `*`, matched against the URL path) whose
   * responses must send `Cache-Control: no-store`.
   */
  security?: {
    profile?: SecurityProfile;
    sensitiveRoutes?: string[];
  };
  /** Run only the security checks, one render per route. */
  securityOnly?: boolean;
  /**
   * SSRF guard. `allowPrivateAddresses: false` = public-only (block
   * localhost/private/link-local targets); default true so local dev
   * servers work. `allowedHosts`/`blockedHosts` take exact hosts or
   * `*.suffix` wildcards. Cloud metadata hosts (169.254.169.254,
   * metadata.google.internal) are always blocked unless listed in
   * `allowedHosts`.
   */
  network?: {
    allowPrivateAddresses?: boolean;
    allowedHosts?: string[];
    blockedHosts?: string[];
  };
  /** Same as network.allowPrivateAddresses, as a named policy. */
  networkPolicy?: NetworkPolicyName;
  /** Per-finding ignore rules; each needs a written `reason`. */
  ignore?: IgnoreRule[];
  /**
   * Interactive-state scenarios: extra renders per route/story with
   * click/hover/fill/waitForSelector/waitForText/pressKey/
   * assertVisible actions applied before checks, labelled by
   * scenario name. See Scenario.
   */
  scenarios?: Scenario[];
  /**
   * Also render every route with visible text replaced by Arabic
   * (dir=rtl) and Devanagari sample text at similar length
   * (script-stress renders, labelled stressScript). Sample text is a
   * stress fixture, not a translation.
   */
  stressScripts?: boolean;
  /**
   * Also render every route with `prefers-reduced-motion: reduce`
   * emulated (labelled reducedMotion renders) and flag animations,
   * transitions and smooth scrolling that still run
   * (`reduced-motion` check, warn). Like fontScale, this simulates a
   * user preference, so it is opt-in.
   */
  reducedMotion?: boolean;
  /**
   * Framework adapter (v1.7.0): "laravel" detects artisan/composer,
   * discovers safe GET routes from routes/web.php and knows the
   * `php artisan serve` start plan; "generic" reads package.json
   * dev/start scripts. The start plan is NEVER auto-run: starting
   * the app requires the explicit `--start` confirm flag.
   */
  framework?: FrameworkName;
  /**
   * Changed-only mode (v1.8.0): check only routes the changed
   * files can affect. `true`, or { base: "origin/main" } for a
   * CI PR diff, or { files: [...] } for an explicit list. Shared
   * or unrecognised changes widen to all routes; docs/test-only
   * changes check nothing (reported, exit 0). CLI: --changed-only
   * [--changed-base <ref>] [--changed-files <a,b>].
   */
  changedOnly?: boolean | { base?: string; files?: string[] };
  /**
   * How to start the app when `--start` confirms it. `command` is a
   * shell string or argv array. Without `--start` this is only a
   * printed plan — ShotVerdict does not run it.
   */
  start?: {
    command: string | string[];
    cwd?: string;
    /** URL polled until the app answers (default: baseUrl). */
    waitUrl?: string;
    timeoutMs?: number;
    env?: Record<string, string>;
  };
  /** Wait for an already-running app to answer before checking. */
  wait?: {
    url?: string;
    timeoutMs?: number;
    intervalMs?: number;
  };
  /**
   * Authenticated checks: path to a Playwright storageState JSON
   * (cookies/localStorage from a logged-in session). The file is
   * loaded into each browser context; its contents are never
   * copied into evidence/report. Treat the file as a secret.
   */
  auth?: {
    storageState?: string;
  };
  /** Route-level parallelism: routes checked concurrently (1-16, default 1). */
  workers?: number;
  /**
   * Within-route render parallelism (v2.0.0): renders of one route
   * (viewport x theme x pass) checked concurrently (1-16, default 1).
   * Peak concurrent pages is workers x renderWorkers. Output order,
   * finding ids and once-per-route security/network capture are
   * deterministic at any count. CLI: --render-workers.
   */
  renderWorkers?: number;
  /**
   * Reuse browser contexts from a pool keyed by viewport/theme/
   * reduced-motion (v2.0.0, default false). Faster (no context
   * creation, warm HTTP cache), but isolation is weaker: cookies are
   * reset to the storageState (or cleared) and permissions cleared
   * between renders, while localStorage/IndexedDB/service workers/
   * HTTP cache persist in the pooled context. CLI: --reuse-contexts.
   */
  reuseContexts?: boolean;
  /**
   * In-memory static-asset cache (v2.0.0, default false): GET
   * script/stylesheet/font/image responses are served from memory on
   * later renders instead of refetched. Documents are never cached;
   * requests carrying Cookie/Authorization and responses with
   * Set-Cookie or Cache-Control no-store/private/no-cache are never
   * cached. CLI: --cache.
   */
  cache?: boolean;
  /**
   * Whole-run wall-clock budget in ms (v2.0.0). Exceeding it fails
   * the run (exit 1) even when checks pass. CLI: --timing-budget.
   */
  timingBudgetMs?: number;
  /** Annotated screenshot crops. Default true; false = --no-screenshots. */
  screenshots?: boolean;
  /**
   * Custom checks: [{ name, check(ctx) }] — `name` becomes the check
   * id in findings/report/SARIF/baseline. Plugins are functions, so
   * this key only works in a JavaScript config
   * (shotverdict.config.cjs / .js) or via the JS API
   * (runChecks({ plugins })); putting it in shotverdict.config.json
   * is a config error with that explanation. See src/plugin.ts.
   */
  plugins?: ShotVerdictPlugin[];
}

export const DEFAULT_VIEWPORTS: Viewport[] = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
];

export const DEFAULT_THEMES: Theme[] = ['light', 'dark'];

export const CHECK_LABELS: Record<BuiltInCheckId, string> = {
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
  'permissions-policy': 'Permissions-Policy missing or grants a powerful feature to every origin',
  coop: 'Cross-Origin-Opener-Policy (COOP) missing or unsafe-none',
  corp: 'Cross-Origin-Resource-Policy (CORP) missing or cross-origin',
  sri: 'External script/stylesheet without Subresource Integrity (SRI)',
  'cache-control': 'Sensitive route without Cache-Control: no-store',
  'missing-label': 'Tappable element has no label',
  'blank-image': 'Golden image is blank or near-blank',
  'focus-visible': 'No visible focus indicator',
  'bidi-overflow': 'RTL (bidi) text overflowing its container',
  'reduced-motion': 'Animation/transition still runs under prefers-reduced-motion: reduce',
  'unbroken-overflow': 'Long unbroken string clipped or spilling out of its container',
};

/** Human label for a check id: built-in label, plugin label, else the id. */
export function checkLabel(check: string, plugins?: PluginInfo[]): string {
  const builtIn = (CHECK_LABELS as Record<string, string>)[check];
  if (builtIn) return builtIn;
  const plugin = plugins?.find((p) => p.name === check);
  return plugin?.label || check;
}
