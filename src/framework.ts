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
// Django + Rails (v1.9.0) — source-only route discovery, same
// safety rules: no Python/Ruby executed, params/auth/destructive
// skipped with reasons, start plan confirm-before-run.
// ------------------------------------------------------------------

function safetyFor(routePath: string, parameters: string[], extra?: string): {safe:boolean;reason?:string} {
  const seg = routePath.split('/').filter(Boolean);
  const destructive = seg.find((s)=>DESTRUCTIVE_SEGMENTS.has(s.toLowerCase()));
  if (parameters.length) return {safe:false, reason:`required route parameter(s) ${parameters.join(', ')} — ShotVerdict cannot invent ids; add a concrete path to config "routes" to check it`};
  if (destructive) return {safe:false, reason:`path segment "${destructive}" looks destructive/state-changing; not GET-checked automatically`};
  if (extra) return {safe:false, reason:extra};
  return {safe:true};
}
function dedupeRoutes(routes: DiscoveredRoute[], notes: string[], empty: string): RouteDiscovery {
  const seen=new Set<string>(); const out=routes.filter(r=>{const k=`${r.path}|${r.safe}`; if(seen.has(k))return false; seen.add(k); return true;});
  if(!out.length) notes.push(empty);
  return {routes:out, notes};
}
function readText(file:string): string|undefined { try{return fs.readFileSync(file,'utf8');}catch{return undefined;} }

function djangoUrlFiles(root:string): string[] {
  const out:string[]=[];
  const walk=(dir:string,depth:number)=>{
    if(depth>3) return; let entries:fs.Dirent[]; try{entries=fs.readdirSync(dir,{withFileTypes:true});}catch{return;}
    for(const e of entries){ if(['node_modules','.venv','venv','__pycache__','.git'].includes(e.name))continue;
      const full=path.join(dir,e.name);
      if(e.isDirectory()) walk(full,depth+1);
      else if(e.name==='urls.py') out.push(path.relative(root,full).split(path.sep).join('/')); }
  }; walk(root,0); return out.sort();
}
function parseDjangoUrls(root:string, rel:string, prefix:string, visited:Set<string>, routes:DiscoveredRoute[], notes:string[]): void {
  const key=rel+'|'+prefix; if(visited.has(key))return; visited.add(key);
  const src=readText(path.join(root,rel)); if(src===undefined)return;
  const clean=src.split('\n').filter(l=>!/^\s*#/.test(l)).join('\n');
  // path('x/', view, name='y') / re_path(r'^x/$', ...) / path('x/', include('app.urls'))
  const re=/(path|re_path|url)\s*\(\s*(?:r)?(['"])((?:(?!\2).)*)\2([\s\S]*?)(?=(?:path|re_path|url)\s*\(|]\s*$|$)/g;
  let m:RegExpExecArray|null;
  while((m=re.exec(clean))!==null){
    const kind=m[1], raw=m[3], rest=m[4]||'';
    const inc=rest.match(/include\s*\(\s*(['"])([\w.]+)\1/);
    if(inc){
      const mod=inc[2].replace(/\./g,'/')+'.py';
      const candidates=[mod, path.posix.join(path.posix.dirname(rel), path.posix.basename(mod))];
      const found=candidates.find(c=>fs.existsSync(path.join(root,c)));
      if(found) parseDjangoUrls(root,found,prefix+raw.replace(/^\//,''),visited,routes,notes);
      else notes.push(`${rel}: include('${inc[2]}') target not found in project; its routes were not discovered.`);
      continue;
    }
    let route=raw;
    if(kind!=='path'){
      // re_path/url regex: only plain literal patterns are knowable
      const lit=raw.replace(/^\^/,'').replace(/\$$/,'');
      if(/[()[\]{}+*?|\\]/.test(lit)){
        routes.push({path:'/'+prefix+lit,method:'GET',source:rel,parameters:[],safe:false,reason:'regex URL pattern (re_path/url) is not a plain literal; add a concrete path to config "routes" to check it'});
        continue;
      }
      route=lit;
    }
    const params=[...route.matchAll(/<([^>:]+(?::[^>]+)?)>/g)].map(x=>x[1]);
    const nameM=rest.match(/name\s*=\s*(['"])((?:(?!\1).)*)\1/);
    const full='/'+(prefix+route).replace(/^\/+/,'');
    const extra=/login_required|LoginRequiredMixin|permission_required|staff_member_required/.test(rest.slice(0,300))
      ? 'behind login/permission decorator in urls.py; check it with config routes + auth.storageState instead'
      : /(^|\/)admin(\/|$)/.test(full) ? 'Django admin route; behind staff auth, not auto-checked' : undefined;
    const s=safetyFor(full,params,extra);
    routes.push({path:full,name:nameM?nameM[2]:undefined,method:'GET',source:rel,parameters:params,safe:s.safe,reason:s.reason});
  }
}
export const djangoAdapter: FrameworkAdapter = {
  name:'django',
  detect(root){
    const signals:string[]=[]; let version:string|undefined;
    if(fs.existsSync(path.join(root,'manage.py'))){ const t=readText(path.join(root,'manage.py'))||''; if(/django/i.test(t)) signals.push('manage.py (Django) present'); }
    for(const f of ['requirements.txt','pyproject.toml','Pipfile','setup.cfg']){
      const t=readText(path.join(root,f)); if(t && /(^|[^a-z])django([^a-z]|$)/im.test(t)){ signals.push(`${f} depends on Django`); const vm=t.match(/django\s*(?:==|~=|>=|\^)?\s*"?([\d][\w.]*)/i); if(vm)version=vm[1]; }
    }
    const urls=djangoUrlFiles(root); if(urls.length) signals.push(`${urls[0]} present`);
    // settings module
    const hasSettings=djangoUrlFiles(root).length>=0 && walkFiles(root,root).some(f=>/(^|\/)settings\.py$/.test(f) && /INSTALLED_APPS|ROOT_URLCONF/.test(readText(path.join(root,f))||''));
    if(hasSettings) signals.push('Django settings.py (INSTALLED_APPS/ROOT_URLCONF) present');
    if(!signals.some(s=>/manage\.py|depends on Django|settings\.py/.test(s))) return undefined;
    return {framework:'django',root,confidence:signals.length>=2?'high':'medium',signals,frameworkVersion:version};
  },
  startPlan(root,options={}){
    const port=options.port||8000; const url=options.url||`http://127.0.0.1:${port}`;
    const command=['python','manage.py','runserver',`127.0.0.1:${port}`];
    return {framework:'django',command,displayCommand:redactText(command.join(' ')),cwd:root,url,waitUrl:url,requiresConfirmation:true,notes:['Start plan only — ShotVerdict runs it solely with the explicit --start confirm flag.','Needs Python + Django installed in your environment (venv); ShotVerdict does not pip install. If `python` is not your interpreter, override with config "start.command".','runserver is the dev server; point the URL at a production-like server for release gating.']};
  },
  discoverRoutes(root){
    const files=djangoUrlFiles(root); const notes:string[]=[]; const routes:DiscoveredRoute[]=[];
    if(!files.length) return {routes:[],notes:['No urls.py found; no routes discovered.']};
    // Prefer ROOT_URLCONF target, else shallowest urls.py as root, follow include()
    let rootFile=files.slice().sort((a,b)=>a.split('/').length-b.split('/').length)[0];
    for(const f of walkFiles(root,root).filter(x=>/(^|\/)settings\.py$/.test(x))){
      const t=readText(path.join(root,f))||''; const mm=t.match(/ROOT_URLCONF\s*=\s*(['"])([\w.]+)\1/);
      if(mm){ const cand=mm[2].replace(/\./g,'/')+'.py'; if(files.includes(cand)) rootFile=cand; }
    }
    parseDjangoUrls(root,rootFile,'',new Set(),routes,notes);
    notes.push('Django route discovery parses urls.py source only (include() followed, no Python executed): middleware/login-required views not visible in urls.py, i18n_patterns prefixes and APPEND_SLASH redirects are not applied — verify with `shotverdict routes --framework django`.');
    return dedupeRoutes(routes,notes,'No path()/re_path() routes found in urls.py.');
  },
  doctor(root){
    const checks:DoctorCheck[]=[]; const d=this.detect(root);
    checks.push({label:'Django detection',ok:Boolean(d),detail:d?`${d.confidence} confidence — ${d.signals.join('; ')}`:'no Django manage.py / dependency / settings.py found'});
    const py=commandAvailable('python',['--version'])||commandAvailable('python3',['--version']);
    checks.push({label:'Python',ok:Boolean(py),detail:py||'python/python3 not found on PATH (needed for runserver)'});
    checks.push({label:'manage.py',ok:fs.existsSync(path.join(root,'manage.py')),detail:fs.existsSync(path.join(root,'manage.py'))?'manage.py present':'manage.py missing — run from the Django project root'});
    const disc=this.discoverRoutes(root); const safe=disc.routes.filter(r=>r.safe).length;
    checks.push({label:'Route discovery (urls.py)',ok:safe>0,detail:`${safe} safe GET route(s), ${disc.routes.length-safe} skipped (params/auth/admin/regex)`});
    const plan=this.startPlan(root);
    checks.push({label:'Start plan (not run)',ok:true,detail:`${plan.displayCommand}  →  ${plan.url} (runs only with --start)`});
    return checks;
  },
};

function parseRailsRoutes(src:string): RouteDiscovery {
  const routes:DiscoveredRoute[]=[]; const notes:string[]=[];
  const lines=src.split('\n');
  const stack:{prefix:string;auth:boolean}[]=[];
  const prefix=()=>stack.map(s=>s.prefix).filter(Boolean).join('/');
  const inAuth=()=>stack.some(s=>s.auth);
  const push=(rawPath:string,name:string|undefined,extra?:string)=>{
    const full='/'+[prefix(),rawPath.replace(/^\/+/,'')].filter(Boolean).join('/');
    const params=[...full.matchAll(/:([a-zA-Z_]\w*)/g)].map(x=>x[1]).concat([...full.matchAll(/\*([a-zA-Z_]\w*)/g)].map(x=>'*'+x[1]));
    const e=extra||(inAuth()?'inside authenticate/constraints block in config/routes.rb; check it with config routes + auth.storageState instead':undefined);
    const s=safetyFor(full,params,e);
    routes.push({path:full,name,method:'GET',source:'config/routes.rb',parameters:params,safe:s.safe,reason:s.reason});
  };
  for(const rawLine of lines){
    const line=rawLine.replace(/#.*$/,'').trim(); if(!line)continue;
    const ns=line.match(/^namespace\s+:(\w+)\s+do\b/);
    if(ns){stack.push({prefix:ns[1],auth:false});continue;}
    if(/^(scope|constraints|authenticate|devise_scope)\b.*\bdo\b/.test(line)){stack.push({prefix:'',auth:/authenticate|constraints/.test(line)}); if(/scope/.test(line))notes.push('config/routes.rb uses scope blocks: routes inside are discovered WITHOUT the scope prefix — verify with `shotverdict routes --framework rails`.'); continue;}
    if(line==='end'){stack.pop();continue;}
    let m:RegExpMatchArray|null;
    if((m=line.match(/^root\s+(?:to:\s*)?(['"])([^'"]+)\1/))){push('/', 'root');continue;}
    if((m=line.match(/^root\s+to:\s*:?['"]?([\w#\/]+)/))){push('/','root');continue;}
    if((m=line.match(/^get\s+(['"])((?:(?!\1).)*)\1(.*)$/))){
      const nameM=(m[3]||'').match(/as:\s*:(\w+)/); push(m[2],nameM?nameM[1]:undefined); continue;
    }
    if((m=line.match(/^resources\s+:(\w+)(.*)$/))){
      const res=m[1], rest=m[2]||'';
      const only=rest.match(/only:\s*\[([^\]]*)\]/); const except=rest.match(/except:\s*\[([^\]]*)\]/);
      const allowed=(action:string)=> only? new RegExp(`:${action}\\b`).test(only[1]) : except? !new RegExp(`:${action}\\b`).test(except[1]) : true;
      if(allowed('index')) push(res,res);
      if(allowed('new')) push(`${res}/new`,`new_${res.replace(/s$/,'')}`);
      if(allowed('show')) push(`${res}/:id`,res.replace(/s$/,''));
      if(allowed('edit')) push(`${res}/:id/edit`,`edit_${res.replace(/s$/,'')}`);
      continue;
    }
    if((m=line.match(/^resource\s+:(\w+)(.*)$/))){
      const res=m[1]; push(res,res); push(`${res}/new`,`new_${res}`); push(`${res}/edit`,`edit_${res}`); continue;
    }
    if(/^(post|put|patch|delete|match)\b/.test(line)) continue; // non-GET never checked/listed
    if(/^(member|collection)\s+do/.test(line)){stack.push({prefix:'',auth:false}); notes.push('config/routes.rb uses member/collection blocks: those routes are not expanded — add concrete paths to config "routes".'); continue;}
  }
  notes.push('Rails route discovery parses config/routes.rb source only (no Ruby executed, `rails routes` never run): engine mounts, constraints and Devise routes are not expanded — verify with `shotverdict routes --framework rails`.');
  return dedupeRoutes(routes,notes,'No root/get/resources routes found in config/routes.rb.');
}
export const railsAdapter: FrameworkAdapter = {
  name:'rails',
  detect(root){
    const signals:string[]=[]; let version:string|undefined;
    const gemfile=readText(path.join(root,'Gemfile'));
    if(gemfile && /gem\s+['"]rails['"]/.test(gemfile)){signals.push('Gemfile depends on rails'); const vm=gemfile.match(/gem\s+['"]rails['"]\s*,\s*['"][~>=< ]*([\d.]+)/); if(vm)version=vm[1];}
    if(fs.existsSync(path.join(root,'config','routes.rb')))signals.push('config/routes.rb present');
    if(fs.existsSync(path.join(root,'bin','rails')))signals.push('bin/rails present');
    if(fs.existsSync(path.join(root,'config','application.rb')) && /Rails::Application/.test(readText(path.join(root,'config','application.rb'))||''))signals.push('config/application.rb (Rails::Application) present');
    if(!signals.some(s=>/Gemfile|application\.rb/.test(s)))return undefined;
    return {framework:'rails',root,confidence:signals.length>=2?'high':'medium',signals,frameworkVersion:version};
  },
  startPlan(root,options={}){
    const port=options.port||3000; const url=options.url||`http://127.0.0.1:${port}`;
    const command=['bin/rails','server','-b','127.0.0.1','-p',String(port)];
    return {framework:'rails',command,displayCommand:redactText(command.join(' ')),cwd:root,url,waitUrl:url,requiresConfirmation:true,notes:['Start plan only — ShotVerdict runs it solely with the explicit --start confirm flag.','Needs Ruby + bundle install done by you; ShotVerdict does not run bundler. On Windows use config "start.command": "ruby bin/rails server -b 127.0.0.1 -p 3000" if bin/rails has no interpreter association.']};
  },
  discoverRoutes(root){
    const f=path.join(root,'config','routes.rb');
    if(!fs.existsSync(f))return{routes:[],notes:['config/routes.rb not found; no routes discovered.']};
    return parseRailsRoutes(fs.readFileSync(f,'utf8'));
  },
  doctor(root){
    const checks:DoctorCheck[]=[]; const d=this.detect(root);
    checks.push({label:'Rails detection',ok:Boolean(d),detail:d?`${d.confidence} confidence — ${d.signals.join('; ')}`:'no rails gem in Gemfile and no config/application.rb'});
    const ruby=commandAvailable('ruby',['--version']);
    checks.push({label:'Ruby',ok:Boolean(ruby),detail:ruby||'ruby not found on PATH (needed for bin/rails server)'});
    checks.push({label:'bin/rails',ok:fs.existsSync(path.join(root,'bin','rails')),detail:fs.existsSync(path.join(root,'bin','rails'))?'bin/rails present':'bin/rails missing — run from the Rails app root'});
    const disc=this.discoverRoutes(root); const safe=disc.routes.filter(r=>r.safe).length;
    checks.push({label:'Route discovery (config/routes.rb)',ok:safe>0,detail:`${safe} safe GET route(s), ${disc.routes.length-safe} skipped (params/auth/destructive)`});
    const plan=this.startPlan(root);
    checks.push({label:'Start plan (not run)',ok:true,detail:`${plan.displayCommand}  →  ${plan.url} (runs only with --start)`});
    return checks;
  },
};


// ------------------------------------------------------------------
// SvelteKit + Nuxt + Astro (v2.3.0) — file-system route discovery,
// same safety rules: source only, dynamic/destructive skipped with
// reasons, optional [[param]] segments check the bare path, start
// plan confirm-before-run. No framework code is executed.
// ------------------------------------------------------------------

function pkgDeps(root: string): { pkg?: Record<string, unknown>; deps: Record<string, unknown> } {
  const pkg = readJson(path.join(root, 'package.json'));
  const deps = {
    ...((pkg?.dependencies || {}) as Record<string, unknown>),
    ...((pkg?.devDependencies || {}) as Record<string, unknown>),
  };
  return { pkg, deps };
}
function configFile(root: string, names: string[]): string | undefined {
  return names.find((f) => fs.existsSync(path.join(root, f)));
}
/** Segments -> route, handling (group), [[optional]], [param]. */
function fileRouteSafety(segments: string[]): { path: string; safe: boolean; reason?: string; parameters: string[] } {
  const visible: string[] = []; const parameters: string[] = []; let dynamic: string[] = [];
  for (const seg of segments) {
    if (/^\(.*\)$/.test(seg)) continue; // route group: not in URL
    const opt = seg.match(/^\[\[(.+)\]\]$/);
    if (opt) { parameters.push(opt[1] + '?'); continue; } // optional: bare path is checkable
    const dyn = seg.match(/^\[(.+)\]$/);
    if (dyn) { parameters.push(dyn[1]); dynamic.push(seg); visible.push(seg); continue; }
    visible.push(seg);
  }
  const routePath = '/' + visible.join('/');
  if (dynamic.length) return { path: routePath, safe: false, parameters, reason: `dynamic segment(s) ${dynamic.join(', ')} — ShotVerdict cannot invent params; add a concrete path to config "routes" to check it` };
  const destructive = visible.find((s) => DESTRUCTIVE_SEGMENTS.has(s.toLowerCase()));
  if (destructive) return { path: routePath, safe: false, parameters, reason: `path segment "${destructive}" looks destructive/state-changing; not GET-checked automatically` };
  return { path: routePath, safe: true, parameters };
}
function jsStartPlan(framework: FrameworkName, root: string, options: { url?: string; port?: number }, defaultPort: number, fallback: string[], extraNotes: string[]): StartPlan {
  const { pkg } = pkgDeps(root);
  const scripts = (pkg?.scripts || {}) as Record<string, unknown>;
  const scriptName = ['dev', 'start', 'preview'].find((n) => typeof scripts[n] === 'string');
  const script = scriptName ? String(scripts[scriptName]) : '';
  const portMatch = script.match(/(?:--port[= ]|-p[= ])(\d{2,5})/);
  const port = options.port || (portMatch ? Number(portMatch[1]) : defaultPort);
  const url = options.url || `http://localhost:${port}`;
  const command = scriptName ? ['npm', 'run', scriptName] : fallback;
  return { framework, command, displayCommand: redactText(command.join(' ')), cwd: root, url, waitUrl: url, requiresConfirmation: true,
    notes: ['Start plan only — ShotVerdict runs it solely with the explicit --start confirm flag.',
      scriptName ? `Uses the package.json "${scriptName}" script; override with config "start.command".` : `No dev/start/preview script found; plan falls back to \`${fallback.join(' ')}\`.`,
      ...extraNotes] };
}
function jsDoctor(adapter: FrameworkAdapter, root: string, label: string, depPath: string, depLabel: string, routeLabel: string): DoctorCheck[] {
  const checks: DoctorCheck[] = []; const d = adapter.detect(root);
  checks.push({ label: `${label} detection`, ok: Boolean(d), detail: d ? `${d.confidence} confidence — ${d.signals.join('; ')}` : `no ${label} dependency/config found` });
  const node = commandAvailable('node');
  checks.push({ label: 'Node.js', ok: Boolean(node), detail: node || 'node not found on PATH' });
  const installed = fs.existsSync(path.join(root, 'node_modules', depPath, 'package.json'));
  checks.push({ label: `node_modules/${depLabel} (dependencies installed)`, ok: installed, detail: installed ? `node_modules/${depLabel} present` : `node_modules/${depLabel} missing — run npm install yourself; ShotVerdict never does` });
  const disc = adapter.discoverRoutes(root); const safe = disc.routes.filter((r) => r.safe).length;
  checks.push({ label: `Route discovery (${routeLabel})`, ok: safe > 0, detail: `${safe} safe GET route(s), ${disc.routes.length - safe} skipped (dynamic/destructive)` });
  const plan = adapter.startPlan(root);
  checks.push({ label: 'Start plan (not run)', ok: true, detail: `${plan.displayCommand}  →  ${plan.url} (runs only with --start)` });
  return checks;
}

export const sveltekitAdapter: FrameworkAdapter = {
  name: 'sveltekit',
  detect(root) {
    const { pkg, deps } = pkgDeps(root); const signals: string[] = []; let version: string | undefined;
    if (typeof deps['@sveltejs/kit'] === 'string') { version = deps['@sveltejs/kit'] as string; signals.push(`package.json depends on @sveltejs/kit ${version}`); }
    const cfg = configFile(root, ['svelte.config.js', 'svelte.config.mjs', 'svelte.config.ts', 'svelte.config.cjs']);
    if (cfg) signals.push(`${cfg} present`);
    if (fs.existsSync(path.join(root, 'src', 'routes'))) signals.push('src/routes/ directory present');
    if (!version && !(cfg && fs.existsSync(path.join(root, 'src', 'routes')))) return undefined;
    return { framework: 'sveltekit', root, confidence: version && cfg ? 'high' : 'medium', signals, packageName: typeof pkg?.name === 'string' ? pkg.name : undefined, frameworkVersion: version };
  },
  startPlan(root, options = {}) {
    return jsStartPlan('sveltekit', root, options, 5173, ['npx', 'vite', 'dev'], ['SvelteKit dev runs through Vite (default port 5173); a production build needs an adapter + preview/deploy — point the URL at that for release gating.']);
  },
  discoverRoutes(root) {
    const dir = 'src/routes';
    if (!fs.existsSync(path.join(root, dir))) return { routes: [], notes: ['src/routes/ not found; no routes discovered.'] };
    const routes: DiscoveredRoute[] = []; const notes: string[] = [];
    for (const file of walkFiles(path.join(root, dir), root)) {
      const base = path.posix.basename(file);
      if (!/^\+page\.(svelte|md|svx)$/.test(base)) continue; // +layout/+server/+page.server are not pages
      const rel = file.slice(dir.length + 1);
      const segDir = rel.slice(0, rel.length - base.length).replace(/\/$/, '');
      const segments = segDir ? segDir.split('/') : [];
      const s = fileRouteSafety(segments);
      routes.push({ path: s.path, method: 'GET', source: file, parameters: s.parameters, safe: s.safe, reason: s.reason });
    }
    notes.push('SvelteKit route discovery is file-system only (src/routes +page.*): hooks.server auth, load-function redirects and adapter base paths are not applied — verify with `shotverdict routes --framework sveltekit`.');
    return dedupeRoutes(routes.sort((a, b) => a.path.localeCompare(b.path)), notes, 'No +page.svelte routes found under src/routes/.');
  },
  doctor(root) { return jsDoctor(this, root, 'SvelteKit', '@sveltejs/kit', '@sveltejs/kit', 'src/routes +page.*'); },
};

export const nuxtAdapter: FrameworkAdapter = {
  name: 'nuxt',
  detect(root) {
    const { pkg, deps } = pkgDeps(root); const signals: string[] = []; let version: string | undefined;
    if (typeof deps.nuxt === 'string') { version = deps.nuxt; signals.push(`package.json depends on nuxt ${version}`); }
    const cfg = configFile(root, ['nuxt.config.ts', 'nuxt.config.js', 'nuxt.config.mjs', 'nuxt.config.cjs']);
    if (cfg) signals.push(`${cfg} present`);
    const pages = ['pages', 'app/pages'].find((d) => fs.existsSync(path.join(root, d)));
    if (pages) signals.push(`${pages}/ directory present`);
    if (!version && !cfg) return undefined;
    return { framework: 'nuxt', root, confidence: version && (cfg || pages) ? 'high' : 'medium', signals, packageName: typeof pkg?.name === 'string' ? pkg.name : undefined, frameworkVersion: version };
  },
  startPlan(root, options = {}) {
    return jsStartPlan('nuxt', root, options, 3000, ['npx', 'nuxt', 'dev'], ['Nuxt dev default port 3000; `nuxt build` + `nuxt preview`/node .output/server is the production shape — point the URL there for release gating.']);
  },
  discoverRoutes(root) {
    const dir = ['app/pages', 'pages'].find((d) => fs.existsSync(path.join(root, d)));
    if (!dir) return { routes: [], notes: ['No pages/ or app/pages/ directory found; no routes discovered.'] };
    const routes: DiscoveredRoute[] = []; const notes: string[] = [];
    for (const file of walkFiles(path.join(root, dir), root)) {
      if (!/\.(vue|md)$/.test(file)) continue;
      const rel = file.slice(dir.length + 1).replace(/\.(vue|md)$/, '');
      const segments = rel.split('/').filter((s) => s !== 'index');
      if (segments.some((s) => s.startsWith('_'))) continue;
      const s = fileRouteSafety(segments);
      routes.push({ path: s.path, method: 'GET', source: file, parameters: s.parameters, safe: s.safe, reason: s.reason });
    }
    notes.push('Nuxt route discovery is file-system only (pages/*.vue): routeRules/redirects, middleware auth and i18n locale prefixes are not applied — verify with `shotverdict routes --framework nuxt`.');
    return dedupeRoutes(routes.sort((a, b) => a.path.localeCompare(b.path)), notes, 'No page routes found under pages/.');
  },
  doctor(root) { return jsDoctor(this, root, 'Nuxt', 'nuxt', 'nuxt', 'pages file system'); },
};

export const astroAdapter: FrameworkAdapter = {
  name: 'astro',
  detect(root) {
    const { pkg, deps } = pkgDeps(root); const signals: string[] = []; let version: string | undefined;
    if (typeof deps.astro === 'string') { version = deps.astro; signals.push(`package.json depends on astro ${version}`); }
    const cfg = configFile(root, ['astro.config.mjs', 'astro.config.ts', 'astro.config.js', 'astro.config.cjs', 'astro.config.mts']);
    if (cfg) signals.push(`${cfg} present`);
    if (fs.existsSync(path.join(root, 'src', 'pages'))) signals.push('src/pages/ directory present');
    if (!version && !cfg) return undefined;
    return { framework: 'astro', root, confidence: version && (cfg || fs.existsSync(path.join(root, 'src', 'pages'))) ? 'high' : 'medium', signals, packageName: typeof pkg?.name === 'string' ? pkg.name : undefined, frameworkVersion: version };
  },
  startPlan(root, options = {}) {
    return jsStartPlan('astro', root, options, 4321, ['npx', 'astro', 'dev'], ['Astro dev default port 4321; `astro build` + `astro preview` (or your static host) is the production shape — point the URL there for release gating.']);
  },
  discoverRoutes(root) {
    const dir = 'src/pages';
    if (!fs.existsSync(path.join(root, dir))) return { routes: [], notes: ['src/pages/ not found; no routes discovered.'] };
    const routes: DiscoveredRoute[] = []; const notes: string[] = [];
    for (const file of walkFiles(path.join(root, dir), root)) {
      if (!/\.(astro|md|mdx|html)$/.test(file)) continue; // .ts/.js endpoints are not pages
      const rel = file.slice(dir.length + 1).replace(/\.(astro|md|mdx|html)$/, '');
      const segments = rel.split('/').filter((s) => s !== 'index');
      if (segments.some((s) => s.startsWith('_'))) continue; // Astro: _-prefixed = not a route
      const s = fileRouteSafety(segments);
      routes.push({ path: s.path, method: 'GET', source: file, parameters: s.parameters, safe: s.safe, reason: s.reason });
    }
    notes.push('Astro route discovery is file-system only (src/pages): redirects, middleware and base/i18n config are not applied; getStaticPaths routes stay dynamic-skipped — verify with `shotverdict routes --framework astro`.');
    return dedupeRoutes(routes.sort((a, b) => a.path.localeCompare(b.path)), notes, 'No page routes found under src/pages/.');
  },
  doctor(root) { return jsDoctor(this, root, 'Astro', 'astro', 'astro', 'src/pages file system'); },
};


// ------------------------------------------------------------------
// Remix/React Router + SolidStart + Qwik City (v2.4.0) — file-system
// route discovery, same safety rules: source only, dynamic /
// destructive skipped with reasons, optional segments check the
// bare path, start plan confirm-before-run. No framework code runs.
// ------------------------------------------------------------------

function remixSegments(name: string): string[] {
  // Flat-file convention: dots separate segments, ($lang) optional,
  // $slug dynamic, $ splat, _index index, _layout pathless.
  const out: string[] = [];
  for (const seg of name.split('.')) {
    if (!seg || seg === '_index' || seg === 'index') continue;
    if (/^\(\$[^)]+\)$/.test(seg)) continue; // optional param: bare path checkable
    if (seg.startsWith('_')) continue; // pathless layout segment
    if (seg === '$') { out.push('[...]'); continue; }
    if (seg.startsWith('$')) { out.push('[' + seg.slice(1) + ']'); continue; }
    out.push(seg.replace(/_$/, '')); // trailing _ escapes nesting
  }
  return out;
}
export const remixAdapter: FrameworkAdapter = {
  name: 'remix',
  detect(root) {
    const { pkg, deps } = pkgDeps(root); const signals: string[] = []; let version: string | undefined;
    for (const dep of ['@remix-run/dev', '@remix-run/node', '@remix-run/react', '@react-router/dev', '@react-router/node']) {
      if (typeof deps[dep] === 'string') { version = deps[dep] as string; signals.push(`package.json depends on ${dep} ${version}`); break; }
    }
    const cfg = configFile(root, ['remix.config.js', 'remix.config.mjs', 'remix.config.cjs', 'react-router.config.ts', 'react-router.config.js']);
    if (cfg) signals.push(`${cfg} present`);
    if (fs.existsSync(path.join(root, 'app', 'routes'))) signals.push('app/routes/ directory present');
    if (!version && !(cfg && fs.existsSync(path.join(root, 'app', 'routes')))) return undefined;
    return { framework: 'remix', root, confidence: version && signals.length > 1 ? 'high' : 'medium', signals, packageName: typeof pkg?.name === 'string' ? pkg.name : undefined, frameworkVersion: version };
  },
  startPlan(root, options = {}) {
    return jsStartPlan('remix', root, options, 5173, ['npx', 'remix', 'vite:dev'], ['Remix/React Router framework mode dev runs through Vite (default port 5173; older `remix dev` used 3000 — the dev script/port in package.json wins when present). Production is a build + your server adapter; point the URL there for release gating.']);
  },
  discoverRoutes(root) {
    const dir = 'app/routes';
    if (!fs.existsSync(path.join(root, dir))) return { routes: [], notes: ['app/routes/ not found; no routes discovered.'] };
    const routes: DiscoveredRoute[] = []; const notes: string[] = [];
    for (const file of walkFiles(path.join(root, dir), root)) {
      if (!/\.(tsx|jsx|ts|js|mdx)$/.test(file)) continue;
      const rel = file.slice(dir.length + 1).replace(/\.(tsx|jsx|ts|js|mdx)$/, '');
      const parts = rel.split('/');
      // Folder route: pricing/route.tsx ; flat file: pricing.tsx / blog.$slug.tsx
      const name = parts[parts.length - 1] === 'route' || parts[parts.length - 1] === '_index'
        ? parts.slice(0, -1).join('.') + (parts[parts.length - 1] === '_index' ? '._index' : '')
        : parts.join('.');
      const segments = remixSegments(name || '_index');
      if (segments[0] === 'api') continue; // resource/API route: not a page
      const s = fileRouteSafety(segments);
      routes.push({ path: s.path, method: 'GET', source: file, parameters: s.parameters, safe: s.safe, reason: s.reason });
    }
    notes.push('Remix route discovery is file-name only (app/routes flat convention): resource routes without a default export, loader redirects/auth and routes defined in code (routes.ts) are not applied — a listed route may be data-only; verify with `shotverdict routes --framework remix`.');
    return dedupeRoutes(routes.sort((a, b) => a.path.localeCompare(b.path)), notes, 'No route files found under app/routes/.');
  },
  doctor(root) {
    const { deps } = pkgDeps(root);
    const dep = ['@remix-run/dev', '@react-router/dev', '@remix-run/node', '@react-router/node'].find((d) => deps[d]) || '@remix-run/dev';
    return jsDoctor(this, root, 'Remix', dep, dep, 'app/routes flat files');
  },
};

export const solidstartAdapter: FrameworkAdapter = {
  name: 'solidstart',
  detect(root) {
    const { pkg, deps } = pkgDeps(root); const signals: string[] = []; let version: string | undefined;
    for (const dep of ['@solidjs/start', 'solid-start']) {
      if (typeof deps[dep] === 'string') { version = deps[dep] as string; signals.push(`package.json depends on ${dep} ${version}`); break; }
    }
    const cfg = configFile(root, ['app.config.ts', 'app.config.js', 'app.config.mjs']);
    if (cfg) signals.push(`${cfg} present`);
    if (fs.existsSync(path.join(root, 'src', 'routes'))) signals.push('src/routes/ directory present');
    if (!version && !(cfg && fs.existsSync(path.join(root, 'src', 'routes')))) return undefined;
    return { framework: 'solidstart', root, confidence: version && signals.length > 1 ? 'high' : 'medium', signals, packageName: typeof pkg?.name === 'string' ? pkg.name : undefined, frameworkVersion: version };
  },
  startPlan(root, options = {}) {
    return jsStartPlan('solidstart', root, options, 3000, ['npx', 'vinxi', 'dev'], ['SolidStart dev (Vinxi) default port 3000; production is `vinxi build` + `vinxi start` or your deploy preset — point the URL there for release gating.']);
  },
  discoverRoutes(root) {
    const dir = 'src/routes';
    if (!fs.existsSync(path.join(root, dir))) return { routes: [], notes: ['src/routes/ not found; no routes discovered.'] };
    const routes: DiscoveredRoute[] = []; const notes: string[] = [];
    for (const file of walkFiles(path.join(root, dir), root)) {
      if (!/\.(tsx|jsx|md|mdx)$/.test(file)) continue; // .ts API routes are not pages
      const rel = file.slice(dir.length + 1).replace(/\.(tsx|jsx|md|mdx)$/, '');
      const segments = rel.split('/').filter((s) => s !== 'index');
      if (segments[0] === 'api') continue;
      const s = fileRouteSafety(segments);
      routes.push({ path: s.path, method: 'GET', source: file, parameters: s.parameters, safe: s.safe, reason: s.reason });
    }
    notes.push('SolidStart route discovery is file-system only (src/routes): middleware auth, route preload redirects and base config are not applied; [...404] catch-alls stay dynamic-skipped — verify with `shotverdict routes --framework solidstart`.');
    return dedupeRoutes(routes.sort((a, b) => a.path.localeCompare(b.path)), notes, 'No page routes found under src/routes/.');
  },
  doctor(root) {
    const { deps } = pkgDeps(root);
    const dep = deps['@solidjs/start'] ? '@solidjs/start' : 'solid-start';
    return jsDoctor(this, root, 'SolidStart', dep, dep, 'src/routes file system');
  },
};

export const qwikAdapter: FrameworkAdapter = {
  name: 'qwik',
  detect(root) {
    const { pkg, deps } = pkgDeps(root); const signals: string[] = []; let version: string | undefined;
    if (typeof deps['@builder.io/qwik-city'] === 'string') { version = deps['@builder.io/qwik-city'] as string; signals.push(`package.json depends on @builder.io/qwik-city ${version}`); }
    if (typeof deps['@builder.io/qwik'] === 'string') signals.push(`package.json depends on @builder.io/qwik ${deps['@builder.io/qwik']}`);
    if (fs.existsSync(path.join(root, 'src', 'routes'))) signals.push('src/routes/ directory present');
    if (!version) return undefined;
    return { framework: 'qwik', root, confidence: signals.length > 1 ? 'high' : 'medium', signals, packageName: typeof pkg?.name === 'string' ? pkg.name : undefined, frameworkVersion: version };
  },
  startPlan(root, options = {}) {
    return jsStartPlan('qwik', root, options, 5173, ['npx', 'vite', '--mode', 'ssr'], ['Qwik City dev runs through Vite (default port 5173; `vite preview` defaults to 4173) — point the URL at a production preview/deploy for release gating.']);
  },
  discoverRoutes(root) {
    const dir = 'src/routes';
    if (!fs.existsSync(path.join(root, dir))) return { routes: [], notes: ['src/routes/ not found; no routes discovered.'] };
    const routes: DiscoveredRoute[] = []; const notes: string[] = [];
    for (const file of walkFiles(path.join(root, dir), root)) {
      const base = path.posix.basename(file);
      if (!/^index(@[^.]+)?\.(tsx|jsx|md|mdx)$/.test(base)) continue; // layout/plugin files are not pages
      const rel = file.slice(dir.length + 1);
      const segDir = rel.slice(0, rel.length - base.length).replace(/\/$/, '');
      const segments = segDir ? segDir.split('/') : [];
      if (segments[0] === 'api') continue;
      const s = fileRouteSafety(segments);
      routes.push({ path: s.path, method: 'GET', source: file, parameters: s.parameters, safe: s.safe, reason: s.reason });
    }
    notes.push('Qwik City route discovery is file-system only (src/routes/**/index.*): onRequest auth/redirects, rewrite rules and trailing-slash config are not applied — verify with `shotverdict routes --framework qwik`.');
    return dedupeRoutes(routes.sort((a, b) => a.path.localeCompare(b.path)), notes, 'No index routes found under src/routes/.');
  },
  doctor(root) { return jsDoctor(this, root, 'Qwik City', '@builder.io/qwik-city', '@builder.io/qwik-city', 'src/routes index files'); },
};

// ------------------------------------------------------------------
// Generic
// ------------------------------------------------------------------

const GENERIC_SCRIPT_PORTS: Record<string, number> = {
  vite: 5173, next: 3000, nuxt: 3000, 'react-scripts': 3000, astro: 4321, sveltekit: 5173,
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
  django: djangoAdapter,
  rails: railsAdapter,
  sveltekit: sveltekitAdapter,
  nuxt: nuxtAdapter,
  astro: astroAdapter,
  remix: remixAdapter,
  solidstart: solidstartAdapter,
  qwik: qwikAdapter,
};

export function parseFrameworkName(value: unknown, source: string): FrameworkName {
  if (value === 'generic' || value === 'laravel' || value === 'nextjs' || value === 'django' || value === 'rails' || value === 'sveltekit' || value === 'nuxt' || value === 'astro' || value === 'remix' || value === 'solidstart' || value === 'qwik') return value;
  if (value === 'next') return 'nextjs';
  if (value === 'svelte' || value === 'svelte-kit') return 'sveltekit';
  if (value === 'react-router' || value === 'reactrouter') return 'remix';
  if (value === 'solid' || value === 'solid-start') return 'solidstart';
  if (value === 'qwik-city' || value === 'qwikcity') return 'qwik';
  throw new Error(
    `Invalid ${source} "${String(value)}": expected "generic", "laravel", "nextjs", "django", "rails", "sveltekit", "nuxt", "astro", "remix", "solidstart" or "qwik".`
  );
}

/** Auto-detect: Laravel, Next.js, SvelteKit, Nuxt, Astro, Remix, SolidStart, Qwik, Django, Rails, then generic. */
export function detectFramework(root: string): FrameworkDetection | undefined {
  return laravelAdapter.detect(root) || nextjsAdapter.detect(root) || sveltekitAdapter.detect(root) || nuxtAdapter.detect(root) || astroAdapter.detect(root) || remixAdapter.detect(root) || solidstartAdapter.detect(root) || qwikAdapter.detect(root) || djangoAdapter.detect(root) || railsAdapter.detect(root) || genericAdapter.detect(root);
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
