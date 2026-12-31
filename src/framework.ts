import { spawn, spawnSync } from 'child_process';
import type { ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { redactText } from './redact';
import type { FrameworkName } from './types';

/**
 * Framework adapters (v1.7.0).
 *
 * An adapter knows three things about a project: how to detect it,
 * how it would be started (a *plan* — never auto-run), and which
 * routes can be discovered safely from source. Two adapters ship:
 *
 * - `nextjs`: detects the `next` dependency + next.config.* /
 *   app|pages directory, plans the dev script, and discovers page
 *   routes from the file system (app router `page.*`, pages router
 *   files; dynamic/API/private routes skipped with reasons).
 * - `generic`: any web app. Detects package.json dev/start/preview
 *   scripts; routes come from the ShotVerdict config.
 * - `laravel`: detects `artisan` + composer.json requiring
 *   laravel/framework, plans `php artisan serve`, and discovers
 *   safe GET routes by parsing routes/web.php (source only — no PHP
 *   is executed for discovery, and `php artisan route:list` is
 *   never run behind the user's back).
 *
 * SAFETY RULE: a start plan is data. ShotVerdict runs it only when
 * the user passes the explicit `--start` confirm flag. Without it,
 * the plan is printed and the check proceeds against an
 * already-running app (or fails with the plan in the message).
 */

export interface FrameworkDetection {
  framework: FrameworkName;
  root: string;
  confidence: 'high' | 'medium' | 'low';
  signals: string[];
  /** composer.json / package.json "name", when present. */
  packageName?: string;
  /** laravel/framework version constraint from composer.json. */
  frameworkVersion?: string;
}

export interface StartPlan {
  framework: FrameworkName;
  /** argv form (no shell). */
  command: string[];
  /** Human-readable command line, secret-redacted. */
  displayCommand: string;
  cwd: string;
  /** URL the app is expected to answer on once started. */
  url: string;
  waitUrl: string;
  /** Always true: running this needs the user's --start confirm flag. */
  requiresConfirmation: true;
  notes: string[];
}

export interface DiscoveredRoute {
  /** Path, e.g. "/pricing" (parameters kept as {id} when unsafe). */
  path: string;
  /** Route name from ->name('...'), when present. */
  name?: string;
  method: 'GET';
  source: string;
  /** Route parameters found in the path, e.g. ["id", "slug?"]. */
  parameters: string[];
  /**
   * Safe to GET without side effects or credentials: no required
   * parameters, no auth middleware, not a destructive-looking path
   * (logout/delete/destroy/…). Unsafe routes are listed with the
   * reason and are never checked by framework route discovery.
   */
  safe: boolean;
  reason?: string;
}

export interface RouteDiscovery {
  routes: DiscoveredRoute[];
  notes: string[];
}

export interface DoctorCheck {
  label: string;
  ok: boolean;
  detail: string;
}

export interface FrameworkAdapter {
  name: FrameworkName;
  detect(root: string): FrameworkDetection | undefined;
  startPlan(root: string, options?: { url?: string; port?: number }): StartPlan;
  discoverRoutes(root: string): RouteDiscovery;
  doctor(root: string): DoctorCheck[];
}

function readJson(file: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function commandAvailable(command: string, args: string[] = ['--version']): string | undefined {
  try {
    const result = spawnSync(command, args, { encoding: 'utf8', timeout: 5000 });
    if (result.status === 0) {
      return (result.stdout || result.stderr || '').split('\n')[0].trim() || 'available';
    }
  } catch {
    /* not available */
  }
  return undefined;
}

// ------------------------------------------------------------------
// Laravel
// ------------------------------------------------------------------

const DESTRUCTIVE_SEGMENTS = new Set([
  'logout', 'delete', 'destroy', 'remove', 'unsubscribe', 'impersonate',
]);

function parseLaravelRoutes(webPhp: string): RouteDiscovery {
  const routes: DiscoveredRoute[] = [];
  const notes: string[] = [];
  // Strip comments so commented-out routes are not discovered:
  // block comments, plus whole-line // and # comments.
  const source = webPhp
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*(\/\/|#)/.test(line))
    .join('\n');
  if (/Route::(?:prefix|domain|middleware)\s*\([^)]*\)\s*->\s*group/.test(source)) {
    notes.push(
      'routes/web.php uses Route::prefix/domain/middleware groups: routes inside a group are ' +
        'discovered WITHOUT the group prefix/middleware, so verify them with `shotverdict routes` ' +
        'before trusting the list.'
    );
  }
  // Split into statements on ';' at nesting depth 0, outside quotes
  // (a closure route body contains ';' and ->name() follows it).
  const statements: string[] = [];
  {
    let depth = 0;
    let quote: string | undefined;
    let current = '';
    for (const ch of source) {
      if (quote) {
        current += ch;
        if (ch === quote) quote = undefined;
        continue;
      }
      if (ch === "'" || ch === '"') quote = ch;
      else if (ch === '(' || ch === '{' || ch === '[') depth += 1;
      else if (ch === ')' || ch === '}' || ch === ']') depth = Math.max(0, depth - 1);
      if (ch === ';' && depth === 0) {
        statements.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim()) statements.push(current);
  }
  const routePattern =
    /Route::(get|view|redirect|any|match|post|put|patch|delete)\s*\(\s*(['"])((?:(?!\2).)*)\2/g;
  for (const statement of statements) {
    routePattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = routePattern.exec(statement)) !== null) {
      const verb = match[1];
      const rawPath = match[3];
      if (verb !== 'get' && verb !== 'view') {
        // Non-GET routes are never checked; they are not listed as
        // discovered GET routes either (routes command stays honest).
        continue;
      }
      const routePath = rawPath.startsWith('/') ? rawPath : '/' + rawPath;
      const nameMatch = statement.match(/->\s*name\s*\(\s*(['"])((?:(?!\1).)*)\1\s*\)/);
      const parameters = [...routePath.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
      const requiredParams = parameters.filter((p) => !p.endsWith('?'));
      const segments = routePath.split('/').filter(Boolean);
      const destructive = segments.find((s) => DESTRUCTIVE_SEGMENTS.has(s.toLowerCase()));
      const authMiddleware = /middleware\s*\(([^)]*)\)/.test(statement)
        ? /['"]auth(?::[^'"]*)?['"]/.test(statement)
        : false;
      let safe = true;
      let reason: string | undefined;
      if (requiredParams.length > 0) {
        safe = false;
        reason = `required route parameter(s) {${requiredParams.join('}, {')}} — ShotVerdict cannot invent ids; add a concrete path to config "routes" to check it`;
      } else if (destructive) {
        safe = false;
        reason = `path segment "${destructive}" looks destructive/state-changing; not GET-checked automatically`;
      } else if (authMiddleware) {
        safe = false;
        reason = 'behind auth middleware; check it with config routes + auth.storageState instead';
      }
      // Optional parameters ({slug?}) are dropped to the bare path.
      const checkPath =
        '/' +
        segments
          .filter((s) => !/^\{[^}]+\?\}$/.test(s))
          .join('/');
      routes.push({
        path: safe ? checkPath || '/' : routePath,
        name: nameMatch ? nameMatch[2] : undefined,
        method: 'GET',
        source: 'routes/web.php',
        parameters,
        safe,
        reason,
      });
    }
  }
  // De-duplicate identical safe paths (first name wins).
  const seen = new Set<string>();
  const deduped = routes.filter((route) => {
    const key = `${route.path}|${route.safe}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (deduped.length === 0) {
    notes.push('No Route::get/view routes found in routes/web.php.');
  }
  return { routes: deduped, notes };
}

export const laravelAdapter: FrameworkAdapter = {
  name: 'laravel',
  detect(root) {
    const signals: string[] = [];
    const hasArtisan = fs.existsSync(path.join(root, 'artisan'));
    if (hasArtisan) signals.push('artisan file present');
    const composer = readJson(path.join(root, 'composer.json'));
    let frameworkVersion: string | undefined;
    if (composer) {
      const require = (composer.require || {}) as Record<string, unknown>;
      if (typeof require['laravel/framework'] === 'string') {
        frameworkVersion = require['laravel/framework'] as string;
        signals.push(`composer.json requires laravel/framework ${frameworkVersion}`);
      }
      if (typeof composer.name === 'string' && /laravel/.test(composer.name)) {
        signals.push(`composer.json name "${composer.name}"`);
      }
    }
    if (fs.existsSync(path.join(root, 'routes', 'web.php'))) {
      signals.push('routes/web.php present');
    }
    if (!hasArtisan && !frameworkVersion) return undefined;
    return {
      framework: 'laravel',
      root,
      confidence: hasArtisan && frameworkVersion ? 'high' : 'medium',
      signals,
      packageName: typeof composer?.name === 'string' ? composer.name : undefined,
      frameworkVersion,
    };
  },
  startPlan(root, options = {}) {
    const port = options.port || 8000;
    const url = options.url || `http://127.0.0.1:${port}`;
    const command = ['php', 'artisan', 'serve', '--host=127.0.0.1', `--port=${port}`];
    return {
      framework: 'laravel',
      command,
      displayCommand: redactText(command.join(' ')),
      cwd: root,
      url,
      waitUrl: url,
      requiresConfirmation: true,
      notes: [
        'Start plan only — ShotVerdict runs it solely with the explicit --start confirm flag.',
        'Needs PHP + Composer dependencies installed (vendor/); ShotVerdict does not run composer install.',
      ],
    };
  },
  discoverRoutes(root) {
    const webPhpPath = path.join(root, 'routes', 'web.php');
    if (!fs.existsSync(webPhpPath)) {
      return { routes: [], notes: ['routes/web.php not found; no routes discovered.'] };
    }
    return parseLaravelRoutes(fs.readFileSync(webPhpPath, 'utf8'));
  },
  doctor(root) {
    const checks: DoctorCheck[] = [];
    const detection = this.detect(root);
    checks.push({
      label: 'Laravel detection',
      ok: Boolean(detection),
      detail: detection
        ? `${detection.confidence} confidence — ${detection.signals.join('; ')}`
        : 'no artisan file and no laravel/framework in composer.json',
    });
    const php = commandAvailable('php', ['-v']);
    checks.push({
      label: 'PHP',
      ok: Boolean(php),
      detail: php || 'php not found on PATH (needed for `php artisan serve`)',
    });
    checks.push({
      label: 'vendor/ (Composer dependencies)',
      ok: fs.existsSync(path.join(root, 'vendor', 'autoload.php')),
      detail: fs.existsSync(path.join(root, 'vendor', 'autoload.php'))
        ? 'vendor/autoload.php present'
        : 'vendor/autoload.php missing — run composer install yourself; ShotVerdict never does',
    });
    const discovery = this.discoverRoutes(root);
    const safe = discovery.routes.filter((r) => r.safe).length;
    checks.push({
      label: 'Route discovery (routes/web.php)',
      ok: safe > 0,
      detail: `${safe} safe GET route(s), ${discovery.routes.length - safe} skipped (params/auth/destructive)`,
    });
    const plan = this.startPlan(root);
    checks.push({
      label: 'Start plan (not run)',
      ok: true,
      detail: `${plan.displayCommand}  →  ${plan.url} (runs only with --start)`,
    });
    return checks;
  },
};


// ------------------------------------------------------------------
// Next.js
// ------------------------------------------------------------------

const NEXT_PAGE_EXT = /\.(tsx|jsx|ts|js|mdx)$/;

function walkFiles(dir: string, root: string, out: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.next') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, root, out);
    else if (entry.isFile()) out.push(path.relative(root, full).split(path.sep).join('/'));
  }
  return out;
}

function nextRouteSafety(routePath: string): { safe: boolean; reason?: string; parameters: string[] } {
  const segments = routePath.split('/').filter(Boolean);
  const parameters = segments.filter((s) => s.startsWith('[')).map((s) => s.replace(/^\[+|\]+$/g, ''));
  const destructive = segments.find((s) => DESTRUCTIVE_SEGMENTS.has(s.toLowerCase()));
  if (parameters.length > 0) {
    return {
      safe: false,
      parameters,
      reason: `dynamic segment(s) [${parameters.join('], [')}] — ShotVerdict cannot invent params; add a concrete path to config "routes" to check it`,
    };
  }
  if (destructive) {
    return {
      safe: false,
      parameters,
      reason: `path segment "${destructive}" looks destructive/state-changing; not GET-checked automatically`,
    };
  }
  return { safe: true, parameters };
}

function discoverNextRoutes(root: string): RouteDiscovery {
  const routes: DiscoveredRoute[] = [];
  const notes: string[] = [];
  const appDir = ['app', 'src/app'].find((d) => fs.existsSync(path.join(root, d)));
  const pagesDir = ['pages', 'src/pages'].find((d) => fs.existsSync(path.join(root, d)));
  if (!appDir && !pagesDir) {
    return { routes: [], notes: ['No app/ or pages/ directory (or src/ variants) found; no routes discovered.'] };
  }
  if (appDir) {
    for (const file of walkFiles(path.join(root, appDir), root)) {
      const base = path.posix.basename(file);
      if (!/^page\./.test(base) || !NEXT_PAGE_EXT.test(base)) continue;
      const rel = file.slice(appDir.length + 1);
      const dir = rel.slice(0, rel.length - base.length).replace(/\/$/, '');
      const segments = dir ? dir.split('/') : [];
      if (segments.some((s) => s.startsWith('_'))) continue; // private folder: not a route
      if (segments.some((s) => s.startsWith('@'))) {
        notes.push(`${file}: parallel-route slot (@…) skipped; its parent page covers the URL.`);
        continue;
      }
      if (segments.some((s) => /^\(\.+\)/.test(s))) {
        notes.push(`${file}: intercepting route skipped; check the canonical URL via config routes.`);
        continue;
      }
      const visible = segments.filter((s) => !/^\(.*\)$/.test(s)); // route groups
      const routePath = '/' + visible.join('/');
      if (visible[0] === 'api') continue;
      const safety = nextRouteSafety(routePath);
      routes.push({
        path: routePath === '/' ? '/' : routePath,
        method: 'GET',
        source: file,
        parameters: safety.parameters,
        safe: safety.safe,
        reason: safety.reason,
      });
    }
  }
  if (pagesDir) {
    for (const file of walkFiles(path.join(root, pagesDir), root)) {
      if (!NEXT_PAGE_EXT.test(file)) continue;
      const rel = file.slice(pagesDir.length + 1).replace(NEXT_PAGE_EXT, '');
      if (/^(_app|_document|_error|404|500)$/.test(rel)) continue;
      if (rel === 'api' || rel.startsWith('api/')) continue;
      const segments = rel.split('/').filter((s) => s !== 'index');
      const routePath = '/' + segments.join('/');
      const safety = nextRouteSafety(routePath);
      routes.push({
        path: routePath,
        method: 'GET',
        source: file,
        parameters: safety.parameters,
        safe: safety.safe,
        reason: safety.reason,
      });
    }
  }
  const seen = new Set<string>();
  const deduped = routes
    .sort((a, b) => a.path.localeCompare(b.path))
    .filter((route) => {
      const key = `${route.path}|${route.safe}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  if (deduped.length === 0) notes.push('No page routes found under app/ or pages/.');
  notes.push(
    'Next.js route discovery is file-system only: rewrites/redirects in next.config, ' +
      'middleware auth and i18n locale prefixes are not applied — verify with `shotverdict routes`.'
  );
  return { routes: deduped, notes };
}

export const nextjsAdapter: FrameworkAdapter = {
  name: 'nextjs',
  detect(root) {
    const pkg = readJson(path.join(root, 'package.json'));
    const deps = {
      ...((pkg?.dependencies || {}) as Record<string, unknown>),
      ...((pkg?.devDependencies || {}) as Record<string, unknown>),
    };
    const signals: string[] = [];
    let frameworkVersion: string | undefined;
    if (typeof deps.next === 'string') {
      frameworkVersion = deps.next;
      signals.push(`package.json depends on next ${frameworkVersion}`);
    }
    const configFile = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs'].find(
      (f) => fs.existsSync(path.join(root, f))
    );
    if (configFile) signals.push(`${configFile} present`);
    const routerDir = ['app', 'src/app', 'pages', 'src/pages'].find((d) =>
      fs.existsSync(path.join(root, d))
    );
    if (routerDir) signals.push(`${routerDir}/ directory present`);
    if (!frameworkVersion && !configFile) return undefined;
    return {
      framework: 'nextjs',
      root,
      confidence: frameworkVersion && (configFile || routerDir) ? 'high' : 'medium',
      signals,
      packageName: typeof pkg?.name === 'string' ? pkg.name : undefined,
      frameworkVersion,
    };
  },
  startPlan(root, options = {}) {
    const pkg = readJson(path.join(root, 'package.json'));
    const scripts = (pkg?.scripts || {}) as Record<string, unknown>;
    const scriptName = ['dev', 'start'].find((name) => typeof scripts[name] === 'string');
    const script = scriptName ? String(scripts[scriptName]) : '';
    const portMatch = script.match(/(?:--port[= ]|-p[= ])(\d{2,5})/);
    const port = options.port || (portMatch ? Number(portMatch[1]) : 3000);
    const url = options.url || `http://localhost:${port}`;
    const command = scriptName ? ['npm', 'run', scriptName] : ['npx', 'next', 'dev', '-p', String(port)];
    return {
      framework: 'nextjs',
      command,
      displayCommand: redactText(command.join(' ')),
      cwd: root,
      url,
      waitUrl: url,
      requiresConfirmation: true,
      notes: [
        'Start plan only — ShotVerdict runs it solely with the explicit --start confirm flag.',
        scriptName
          ? `Uses the package.json "${scriptName}" script; override with config "start.command".`
          : 'No dev/start script found; plan falls back to `npx next dev`.',
        'Dev server renders may differ from production (`next build && next start`); point the URL at a production build for release gating.',
      ],
    };
  },
  discoverRoutes(root) {
    return discoverNextRoutes(root);
  },
  doctor(root) {
    const checks: DoctorCheck[] = [];
    const detection = this.detect(root);
    checks.push({
      label: 'Next.js detection',
      ok: Boolean(detection),
      detail: detection
        ? `${detection.confidence} confidence — ${detection.signals.join('; ')}`
        : 'no next dependency in package.json and no next.config.*',
    });
    const node = commandAvailable('node');
    checks.push({ label: 'Node.js', ok: Boolean(node), detail: node || 'node not found on PATH' });
    checks.push({
      label: 'node_modules/next (dependencies installed)',
      ok: fs.existsSync(path.join(root, 'node_modules', 'next', 'package.json')),
      detail: fs.existsSync(path.join(root, 'node_modules', 'next', 'package.json'))
        ? 'node_modules/next present'
        : 'node_modules/next missing — run npm install yourself; ShotVerdict never does',
    });
    const discovery = this.discoverRoutes(root);
    const safe = discovery.routes.filter((r) => r.safe).length;
    checks.push({
      label: 'Route discovery (app/pages file system)',
      ok: safe > 0,
      detail: `${safe} safe GET route(s), ${discovery.routes.length - safe} skipped (dynamic/destructive)`,
    });
    const plan = this.startPlan(root);
    checks.push({
      label: 'Start plan (not run)',
      ok: true,
      detail: `${plan.displayCommand}  →  ${plan.url} (runs only with --start)`,
    });
    return checks;
  },
};

// ------------------------------------------------------------------
// Generic
// ------------------------------------------------------------------

const GENERIC_SCRIPT_PORTS: Record<string, number> = {
  vite: 5173, next: 3000, nuxt: 3000, 'react-scripts': 3000, astro: 4321,
};

export const genericAdapter: FrameworkAdapter = {
  name: 'generic',
  detect(root) {
    const pkg = readJson(path.join(root, 'package.json'));
    if (!pkg) return undefined;
    const scripts = (pkg.scripts || {}) as Record<string, unknown>;
    const signals: string[] = [];
    for (const name of ['dev', 'start', 'preview']) {
      if (typeof scripts[name] === 'string') signals.push(`package.json script "${name}"`);
    }
    if (signals.length === 0) return undefined;
    return {
      framework: 'generic',
      root,
      confidence: 'medium',
      signals,
      packageName: typeof pkg.name === 'string' ? pkg.name : undefined,
    };
  },
  startPlan(root, options = {}) {
    const pkg = readJson(path.join(root, 'package.json'));
    const scripts = (pkg?.scripts || {}) as Record<string, unknown>;
    const scriptName = ['dev', 'start', 'preview'].find(
      (name) => typeof scripts[name] === 'string'
    );
    const script = scriptName ? String(scripts[scriptName]) : '';
    const portMatch = script.match(/(?:--port[= ]|-p[= ]|--host[= ]\S+\s+--port[= ])(\d{2,5})/);
    const toolPort = Object.entries(GENERIC_SCRIPT_PORTS).find(([tool]) =>
      new RegExp(`\\b${tool}\\b`).test(script)
    )?.[1];
    const port = options.port || (portMatch ? Number(portMatch[1]) : toolPort || 3000);
    const url = options.url || `http://localhost:${port}`;
    const command = scriptName ? ['npm', 'run', scriptName] : ['npm', 'start'];
    return {
      framework: 'generic',
      command,
      displayCommand: redactText(command.join(' ')),
      cwd: root,
      url,
      waitUrl: url,
      requiresConfirmation: true,
      notes: [
        'Start plan only — ShotVerdict runs it solely with the explicit --start confirm flag.',
        scriptName
          ? `Uses the package.json "${scriptName}" script; override with config "start.command".`
          : 'No dev/start/preview script found; set config "start.command".',
      ],
    };
  },
  discoverRoutes(root) {
    // Generic route discovery reads the ShotVerdict config routes —
    // there is no framework route table to parse safely.
    for (const candidate of ['shotverdict.config.json']) {
      const config = readJson(path.join(root, candidate));
      const routes = Array.isArray(config?.routes) ? (config.routes as unknown[]) : [];
      if (routes.length > 0) {
        return {
          routes: routes
            .filter((r): r is string => typeof r === 'string')
            .map((r) => ({
              path: r.startsWith('http') ? new URL(r).pathname : r.startsWith('/') ? r : '/' + r,
              method: 'GET' as const,
              source: candidate,
              parameters: [],
              safe: true,
            })),
          notes: [],
        };
      }
    }
    return {
      routes: [],
      notes: ['No routes in shotverdict.config.json; generic discovery has no route table to parse.'],
    };
  },
  doctor(root) {
    const checks: DoctorCheck[] = [];
    const detection = this.detect(root);
    checks.push({
      label: 'Generic detection',
      ok: Boolean(detection),
      detail: detection ? detection.signals.join('; ') : 'no package.json dev/start/preview script',
    });
    const node = commandAvailable('node');
    checks.push({ label: 'Node.js', ok: Boolean(node), detail: node || 'node not found on PATH' });
    const discovery = this.discoverRoutes(root);
    checks.push({
      label: 'Routes (config)',
      ok: discovery.routes.length > 0,
      detail: discovery.routes.length
        ? `${discovery.routes.length} route(s) from shotverdict.config.json`
        : discovery.notes[0] || 'no routes configured',
    });
    const plan = this.startPlan(root);
    checks.push({
      label: 'Start plan (not run)',
      ok: true,
      detail: `${plan.displayCommand}  →  ${plan.url} (runs only with --start)`,
    });
    return checks;
  },
};

export const FRAMEWORK_ADAPTERS: Record<FrameworkName, FrameworkAdapter> = {
  generic: genericAdapter,
  laravel: laravelAdapter,
  nextjs: nextjsAdapter,
};

export function parseFrameworkName(value: unknown, source: string): FrameworkName {
  if (value === 'generic' || value === 'laravel' || value === 'nextjs') return value;
  if (value === 'next') return 'nextjs';
  throw new Error(
    `Invalid ${source} "${String(value)}": expected "generic", "laravel" or "nextjs".`
  );
}

/** Auto-detect: Laravel, then Next.js, then generic (both may also have generic scripts). */
export function detectFramework(root: string): FrameworkDetection | undefined {
  return laravelAdapter.detect(root) || nextjsAdapter.detect(root) || genericAdapter.detect(root);
}

// ------------------------------------------------------------------
// Start / wait execution (only ever called after --start confirms)
// ------------------------------------------------------------------

export interface StartedApp {
  plan: StartPlan;
  stop: () => Promise<void>;
}

/** Poll a URL until it answers (any status < 500 counts as up). */
export async function waitForUrl(
  url: string,
  options: { timeoutMs?: number; intervalMs?: number; signal?: AbortSignal } = {}
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 60000;
  const intervalMs = options.intervalMs ?? 500;
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no response';
  for (;;) {
    if (options.signal?.aborted) return;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(5000, intervalMs * 4));
      const response = await fetch(url, { signal: controller.signal, redirect: 'manual' });
      clearTimeout(timer);
      if (response.status < 500) return;
      lastError = `HTTP ${response.status}`;
    } catch (err) {
      lastError = (err as Error).message;
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `Timed out after ${timeoutMs}ms waiting for ${redactText(url)} to answer (${lastError}). ` +
          'Is the app starting? Increase --wait-timeout or start it yourself and re-run without --start.'
      );
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** True when the URL answers at all (used for the not-running plan message). */
export async function urlAnswers(url: string, timeoutMs = 2000): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    await fetch(url, { signal: controller.signal, redirect: 'manual' });
    clearTimeout(timer);
    return true;
  } catch {
    return false;
  }
}

/**
 * Run a confirmed start plan and wait for the app. The caller must
 * have the user's explicit --start confirmation; this function is
 * the only place a plan becomes a process. Output is forwarded
 * secret-redacted; stop() terminates the process group.
 */
export async function startApp(
  plan: StartPlan,
  options: {
    command?: string | string[];
    cwd?: string;
    env?: Record<string, string>;
    waitUrl?: string;
    timeoutMs?: number;
    onOutput?: (line: string) => void;
  } = {}
): Promise<StartedApp> {
  const command = options.command ?? plan.command;
  const cwd = options.cwd || plan.cwd;
  const waitUrl = options.waitUrl || plan.waitUrl;
  const child: ChildProcess =
    typeof command === 'string'
      ? spawn(command, { cwd, shell: true, detached: process.platform !== 'win32', env: { ...process.env, ...options.env } })
      : spawn(command[0], command.slice(1), {
          cwd,
          shell: false,
          detached: process.platform !== 'win32',
          env: { ...process.env, ...options.env },
        });
  let exited: number | null = null;
  child.on('exit', (code) => {
    exited = code ?? 0;
  });
  const forward = (data: Buffer) => {
    for (const line of data.toString().split(/\r?\n/)) {
      if (line.trim()) options.onOutput?.(`[start] ${redactText(line)}`);
    }
  };
  child.stdout?.on('data', forward);
  child.stderr?.on('data', forward);

  let stopped = false;
  const stop = async (): Promise<void> => {
    if (stopped || child.pid === undefined) return;
    stopped = true;
    // Windows: a shell start command (`node server.js`, `npm run
    // dev`) runs under cmd.exe, and child.kill() only terminates
    // cmd.exe — the real server (grandchild) keeps the port and
    // inherits our stdout/stderr pipes, so the CLI then hangs
    // until the caller's timeout (Windows CI v1.7.0). Kill the
    // whole process tree with taskkill /T, gracefully first,
    // then forced. Run it even if cmd.exe already exited: the
    // grandchild may still be alive (taskkill on a dead tree is
    // a harmless no-op failure).
    const killTree = (force: boolean): void => {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(child.pid), '/T', ...(force ? ['/F'] : [])], {
          stdio: 'ignore',
          timeout: 10000,
        });
      } else {
        try {
          process.kill(-(child.pid as number), force ? 'SIGKILL' : 'SIGTERM');
        } catch {
          try {
            child.kill(force ? 'SIGKILL' : 'SIGTERM');
          } catch {
            /* already gone */
          }
        }
      }
    };
    killTree(false);
    const deadline = Date.now() + 5000;
    while (exited === null && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // Force-kill the tree regardless of the shell's exit state:
    // on Windows the grandchild server can outlive cmd.exe.
    killTree(true);
    const forceDeadline = Date.now() + 5000;
    while (exited === null && Date.now() < forceDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // Release the pipes so a surviving grandchild holding them
    // cannot keep this process's event loop (and the CLI) alive.
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
  };

  try {
    // Race the wait against an early exit so a crashing start
    // command fails fast with its output already forwarded. The
    // settled flag stops the losing branch: without it the
    // exit-watcher kept polling and later threw an unhandled
    // rejection after a normal stop().
    let settled = false;
    const waitAbort = new AbortController();
    await Promise.race([
      waitForUrl(waitUrl, { timeoutMs: options.timeoutMs ?? 60000, signal: waitAbort.signal }).then(() => {
        settled = true;
      }),
      (async () => {
        while (exited === null && !settled) await new Promise((r) => setTimeout(r, 200));
        if (settled) return;
        waitAbort.abort();
        throw new Error(
          `Start command exited (code ${exited}) before ${redactText(waitUrl)} answered. ` +
            'See the [start] output above.'
        );
      })(),
    ]);
  } catch (err) {
    await stop();
    throw err;
  }
  return { plan, stop };
}
