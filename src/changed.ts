import { spawnSync } from 'child_process';
import * as path from 'path';
import type { ChangedOnlyInfo } from './types';

/**
 * Changed-only mode (v1.8.0): check only the routes a change can
 * affect, instead of every route, so PR CI stays fast.
 *
 * Changed files come from git (working tree + staged, plus
 * `--changed-base <ref>` for `base...HEAD` in CI) or an explicit
 * `--changed-files a,b` list (CI systems that already computed the
 * diff). Files map to routes by convention:
 *
 * - Next.js app router `app/**\/page.*` / `src/app/**\/page.*` and
 *   pages router `pages/**` / `src/pages/**` map to their route
 *   (route groups stripped; dynamic segments cannot be invented,
 *   so they widen to all routes).
 * - A layout/template/error/loading file, shared component,
 *   stylesheet, public asset, config, dependency manifest or
 *   ShotVerdict config can affect every route -> all routes.
 * - Laravel `routes/web.php`, Blade views and `public/` assets
 *   widen to all routes (view->route mapping is not knowable from
 *   the file name alone).
 * - Monorepo package prefixes (`apps/<name>/`, `packages/<name>/`,
 *   `services/<name>/`, `sites/<name>/`, `projects/<name>/`) are
 *   stripped before mapping, so `apps/web/app/pricing/page.tsx`
 *   maps to `/pricing` and a shared `packages/ui/src/...` change
 *   widens to all routes. Run one job per app (see the monorepo
 *   recipe in docs) — route names are per-app, not global.
 * - Docs/tests/CI-only files map to no route.
 * - Anything unrecognised widens to all routes. Changed-only must
 *   never silently skip a route it cannot prove unaffected.
 *
 * If no changed file maps to any route, the CLI reports that and
 * exits 0 without checking (nothing to check is not a pass of the
 * app — the message says so). If git is unavailable / not a repo
 * and no explicit file list was given, it is an error (exit 2),
 * never a silent full or empty run.
 */

export interface ChangedSelection {
  /** Route paths to check (empty when allRoutes or none). */
  routes: string[];
  /** True when a shared/unknown change widens to every route. */
  allRoutes: boolean;
  /** Changed files considered (repo-relative, forward slashes). */
  changedFiles: string[];
  /** Human reasons, e.g. "app/pricing/page.tsx -> /pricing". */
  reasons: string[];
  notes: string[];
}

const PAGE_EXT = /\.(tsx|jsx|ts|js|mdx)$/;
const SHARED_BASENAMES = new Set([
  'layout.tsx', 'layout.jsx', 'layout.ts', 'layout.js',
  'template.tsx', 'template.jsx', 'template.ts', 'template.js',
  'globals.css', 'global.css',
]);
const NO_ROUTE_PATTERNS: RegExp[] = [
  /\.md$/i,
  /^docs\//,
  /^\.github\//,
  /(^|\/)(test|tests|__tests__|spec|e2e)\//,
  /\.(test|spec)\.[tj]sx?$/,
  /^LICENSE/i,
  /^\.gitignore$/,
  /^\.editorconfig$/,
];

function normalize(file: string): string {
  return file.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/** Map one changed file to routes, 'all', or 'none'. */
const MONOREPO_PREFIX = /^(apps|packages|services|sites|projects)\/[^/]+\//;

export function routesForChangedFile(
  rawFile: string
): { kind: 'routes'; routes: string[] } | { kind: 'all' | 'none'; reason: string } {
  const normalized = normalize(rawFile);
  // Monorepo: strip package prefixes (possibly nested, e.g.
  // apps/group/web/...) and map the app-relative remainder. The
  // reason keeps the original path so evidence stays readable.
  let file = normalized;
  let stripped = false;
  while (MONOREPO_PREFIX.test(file)) {
    file = file.replace(MONOREPO_PREFIX, '');
    stripped = true;
  }
  if (stripped && file !== normalized) {
    const inner = routesForChangedFile(file);
    if (inner.kind === 'routes') return inner;
    return { kind: inner.kind, reason: `${normalized} (monorepo prefix stripped): ${inner.reason}` };
  }
  const base = path.posix.basename(file);


  // Angular/Ember/Phoenix route tables + source (v2.6.0): a route
  // table or component/template change can affect any route, and
  // Ember app/routes/*.js must not be read as Remix flat routes.
  if (/^(angular\.json|ember-cli-build\.js|mix\.(exs|lock))$/.test(file) ||
      /(^|\/)([\w-]+\.routes|app-routing\.module)\.ts$/.test(file) ||
      /^app\/router\.[tj]s$/.test(file) ||
      /\.(ex|heex|eex)$/.test(file) ||
      /^app\/routes\/.+\.js$/.test(file) ||
      /^app\/(templates|components)\//.test(file)) {
    return { kind: 'all', reason: `${file}: Angular/Ember/Phoenix route table or source, all routes` };
  }

  // Remix/React Router flat routes + SolidStart/Qwik src/routes (v2.4.0).
  const remix = file.match(/^app\/routes\/(.+)\.(tsx|jsx|ts|js|mdx)$/);
  if (remix) {
    const parts = remix[1].split('/');
    const name = parts[parts.length - 1] === 'route' ? parts.slice(0, -1).join('.') : parts.join('.');
    const segs: string[] = [];
    for (const seg of name.split('.')) {
      if (!seg || seg === '_index' || seg === 'index' || /^\(\$[^)]+\)$/.test(seg) || seg.startsWith('_')) continue;
      segs.push(seg);
    }
    if (segs[0] === 'api') return { kind: 'none', reason: `${file}: Remix resource/API route, no page to render` };
    if (segs.some((s) => s.startsWith('$'))) return { kind: 'all', reason: `${file}: dynamic route segment, cannot invent params, all routes` };
    return { kind: 'routes', routes: ['/' + segs.join('/')] };
  }
  if (/^app\/(root|entry\.client|entry\.server)\.[tj]sx?$/.test(file) || /^(remix|react-router|app)\.config\.[a-z]+$/.test(file)) {
    return { kind: 'all', reason: `${file}: framework shell/config, all routes` };
  }
  const solidQwik = file.match(/^src\/routes\/(.+)$/);
  if (solidQwik && !base.startsWith('+')) {
    if (/^layout(@[^.]*)?\.[tj]sx?$/.test(base) || /^plugin@/.test(base)) return { kind: 'all', reason: `${file}: Qwik layout/plugin, all routes` };
    const qwik = solidQwik[1].match(/^(.*\/)?index(@[^.]+)?\.(tsx|jsx|md|mdx)$/);
    if (qwik) {
      const segs = (qwik[1] || '').replace(/\/$/, '').split('/').filter((s) => s && !/^\(.*\)$/.test(s) && !/^\[\[.*\]\]$/.test(s));
      if (segs.some((s) => s.startsWith('['))) return { kind: 'all', reason: `${file}: dynamic route segment, cannot invent params, all routes` };
      return { kind: 'routes', routes: ['/' + segs.join('/')] };
    }
    const solid = solidQwik[1].match(/^(.+)\.(tsx|jsx|md|mdx)$/);
    if (solid) {
      const segs = solid[1].split('/').filter((s) => s !== 'index' && !/^\(.*\)$/.test(s) && !/^\[\[.*\]\]$/.test(s));
      if (segs[0] === 'api') return { kind: 'none', reason: `${file}: API route, no page to render` };
      if (segs.some((s) => s.startsWith('['))) return { kind: 'all', reason: `${file}: dynamic route segment, cannot invent params, all routes` };
      return { kind: 'routes', routes: ['/' + segs.join('/')] };
    }
    if (/\.[tj]s$/.test(base)) return { kind: 'none', reason: `${file}: API/endpoint route, no page to render` };
  }

  // SvelteKit / Nuxt / Astro page files map to their route (before the
  // docs-.md rule: src/pages/*.md and pages/*.md are real pages).
  const sk = file.match(/^src\/routes\/(.*)$/);
  if (sk) {
    if (/^\+(layout|error)(\.|$)/.test(base)) return { kind: 'all', reason: `${file}: SvelteKit layout/error, all routes` };
    if (/^\+page\.(svelte|md|svx)$/.test(base)) {
      const dir = sk[1].slice(0, sk[1].length - base.length).replace(/\/$/, '');
      const segs = (dir ? dir.split('/') : []).filter((s) => !/^\(.*\)$/.test(s) && !/^\[\[.*\]\]$/.test(s));
      if (segs.some((s) => s.startsWith('['))) return { kind: 'all', reason: `${file}: dynamic route segment, cannot invent params, all routes` };
      return { kind: 'routes', routes: ['/' + segs.join('/')] };
    }
    if (/^\+server\.[tj]s$/.test(base)) return { kind: 'none', reason: `${file}: SvelteKit endpoint, no page to render` };
    return { kind: 'all', reason: `${file}: colocated SvelteKit route file, all routes` };
  }
  const astro = file.match(/^src\/pages\/(.+)\.(astro|md|mdx|html)$/);
  if (astro) {
    const segs = astro[1].split('/').filter((s) => s !== 'index' && !/^\[\[.*\]\]$/.test(s));
    if (segs.some((s) => s.startsWith('_'))) return { kind: 'all', reason: `${file}: Astro private (_) file, all routes` };
    if (segs.some((s) => s.startsWith('['))) return { kind: 'all', reason: `${file}: dynamic route segment, cannot invent params, all routes` };
    return { kind: 'routes', routes: ['/' + segs.join('/')] };
  }
  const nuxt = file.match(/^(?:app\/)?pages\/(.+)\.(vue|md)$/);
  if (nuxt) {
    const segs = nuxt[1].split('/').filter((s) => s !== 'index' && !/^\(.*\)$/.test(s) && !/^\[\[.*\]\]$/.test(s));
    if (segs.some((s) => s.startsWith('['))) return { kind: 'all', reason: `${file}: dynamic route segment, cannot invent params, all routes` };
    return { kind: 'routes', routes: ['/' + segs.join('/')] };
  }
  if (/^(svelte|nuxt|astro)\.config\.[a-z]+$/.test(file) || /^(src\/)?(app\.html|app\.vue|error\.vue)$/.test(file) || /^src\/layouts\//.test(file) || /^layouts\//.test(file)) {
    return { kind: 'all', reason: `${file}: framework shell/config/layout, all routes` };
  }

  if (NO_ROUTE_PATTERNS.some((re) => re.test(file))) {
    return { kind: 'none', reason: `${file}: docs/tests/CI only, no route affected` };
  }
  // Dependency / build / tool config can change every render.
  if (
    /^(package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|composer\.(json|lock)|next\.config\.[tj]s|svelte\.config\.[a-z]+|nuxt\.config\.[a-z]+|astro\.config\.[a-z]+|vite\.config\.[tj]s|tailwind\.config\.[tj]s|postcss\.config\.[tj]s|tsconfig\.json|shotverdict\.config\.(json|cjs|js))$/.test(file) ||
    /^(public|static|assets)\//.test(file) ||
    /\.(css|scss|sass|less)$/.test(file)
  ) {
    return { kind: 'all', reason: `${file}: shared config/style/asset, all routes` };
  }
  // Django/Rails: urls/routes, views, templates widen (view->route not knowable).
  if (/(^|\/)urls\.py$/.test(file) || file === 'config/routes.rb' || /\.(py|rb|erb|haml|slim)$/.test(file) || /(^|\/)(templates|app\/views)\//.test(file) || /^(requirements\.txt|pyproject\.toml|Gemfile|Gemfile\.lock)$/.test(file)) {
    return { kind: 'all', reason: `${file}: Django/Rails source/template, all routes` };
  }
  // Laravel: route table, Blade views, public assets widen.
  if (/^routes\//.test(file) || /\.blade\.php$/.test(file) || /^resources\/views\//.test(file)) {
    return { kind: 'all', reason: `${file}: Laravel routes/view, all routes` };
  }

  // Next.js app router: [src/]app/**/page.*
  const appMatch = file.match(/^(?:src\/)?app\/(.*)$/);
  if (appMatch) {
    const rest = appMatch[1];
    if (SHARED_BASENAMES.has(base) || /^(error|global-error|loading|not-found)\.[tj]sx?$/.test(base)) {
      return { kind: 'all', reason: `${file}: app-router shared file, all routes` };
    }
    if (/^page\./.test(base) && PAGE_EXT.test(base)) {
      const dir = rest.slice(0, rest.length - base.length).replace(/\/$/, '');
      const segments = dir ? dir.split('/') : [];
      if (segments.some((s) => s.startsWith('_') || s.startsWith('@') || s.startsWith('(') && s.includes('..'))) {
        return { kind: 'all', reason: `${file}: private/parallel/intercepting segment, all routes` };
      }
      const visible = segments.filter((s) => !/^\(.*\)$/.test(s));
      if (visible.some((s) => s.startsWith('['))) {
        return { kind: 'all', reason: `${file}: dynamic route segment, cannot invent params, all routes` };
      }
      if (visible[0] === 'api') return { kind: 'none', reason: `${file}: API route, no page to render` };
      return { kind: 'routes', routes: ['/' + visible.join('/')] };
    }
    if (/^route\.[tj]s$/.test(base)) return { kind: 'none', reason: `${file}: API route handler, no page to render` };
    // Component/colocated file inside app/: could be imported anywhere under app.
    return { kind: 'all', reason: `${file}: colocated app file, all routes` };
  }

  // Next.js pages router: [src/]pages/**
  const pagesMatch = file.match(/^(?:src\/)?pages\/(.+)$/);
  if (pagesMatch && PAGE_EXT.test(file)) {
    const rest = pagesMatch[1].replace(PAGE_EXT, '');
    if (/^(_app|_document|_error)$/.test(rest)) {
      return { kind: 'all', reason: `${file}: pages-router shell, all routes` };
    }
    if (rest === 'api' || rest.startsWith('api/')) {
      return { kind: 'none', reason: `${file}: API route, no page to render` };
    }
    const segments = rest.split('/').filter((s) => s !== 'index');
    if (segments.some((s) => s.startsWith('['))) {
      return { kind: 'all', reason: `${file}: dynamic route segment, cannot invent params, all routes` };
    }
    return { kind: 'routes', routes: ['/' + segments.join('/')] };
  }

  // Shared source trees.
  if (/^(?:src\/)?(components|lib|hooks|utils|styles|theme|i18n|locales)\//.test(file) || /^src\//.test(file)) {
    return { kind: 'all', reason: `${file}: shared source, all routes` };
  }
  if (/^components\//.test(file)) return { kind: 'all', reason: `${file}: shared component, all routes` };

  return { kind: 'all', reason: `${file}: unrecognised, cannot prove unaffected, all routes` };
}

export function selectChangedRoutes(changedFiles: string[]): ChangedSelection {
  const files = [...new Set(changedFiles.map(normalize).filter(Boolean))].sort();
  const routes = new Set<string>();
  const reasons: string[] = [];
  let allRoutes = false;
  for (const file of files) {
    const mapped = routesForChangedFile(file);
    if (mapped.kind === 'routes') {
      for (const route of mapped.routes) {
        routes.add(route === '/' ? '/' : route.replace(/\/$/, ''));
        reasons.push(`${file} -> ${route}`);
      }
    } else {
      reasons.push(mapped.reason);
      if (mapped.kind === 'all') allRoutes = true;
    }
  }
  return {
    routes: allRoutes ? [] : [...routes].sort(),
    allRoutes,
    changedFiles: files,
    reasons,
    notes: allRoutes
      ? ['A shared or unrecognised change widened changed-only to all routes.']
      : routes.size === 0
        ? ['No changed file maps to a route; nothing was checked (this is not an app pass).']
        : [],
  };
}

function gitFiles(root: string, args: string[]): string[] | undefined {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', timeout: 30000 });
  if (result.error || result.status !== 0) return undefined;
  return (result.stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/**
 * Changed files from git: `base...HEAD` when a base ref is given
 * (CI PR diff), plus staged, unstaged and untracked working-tree
 * files (local use). Throws when git/the repo is unavailable so
 * the caller exits 2 instead of guessing.
 */
export function gitChangedFiles(root: string, base?: string): string[] {
  const inside = gitFiles(root, ['rev-parse', '--is-inside-work-tree']);
  if (!inside || inside[0] !== 'true') {
    throw new Error(
      'Changed-only mode needs a git repository (none found here) or an explicit ' +
        '--changed-files <a,b> list. Nothing was checked.'
    );
  }
  const files = new Set<string>();
  if (base) {
    const diff = gitFiles(root, ['diff', '--name-only', `${base}...HEAD`]);
    if (diff === undefined) {
      throw new Error(
        `Changed-only: git diff ${base}...HEAD failed (unknown base ref?). ` +
          'Pass a fetched ref via --changed-base, or --changed-files. Nothing was checked.'
      );
    }
    diff.forEach((f) => files.add(f));
  }
  for (const args of [
    ['diff', '--name-only'],
    ['diff', '--name-only', '--cached'],
    ['ls-files', '--others', '--exclude-standard'],
  ]) {
    (gitFiles(root, args) || []).forEach((f) => files.add(f));
  }
  return [...files].sort();
}

export function changedOnlyInfo(
  selection: ChangedSelection,
  options: { base?: string; checkedRoutes: string[]; skippedRoutes: number }
): ChangedOnlyInfo {
  return {
    base: options.base,
    changedFiles: selection.changedFiles,
    allRoutes: selection.allRoutes,
    selectedRoutes: selection.allRoutes ? options.checkedRoutes : selection.routes,
    checkedRoutes: options.checkedRoutes,
    skippedRoutes: options.skippedRoutes,
    reasons: selection.reasons,
  };
}
