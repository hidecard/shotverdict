import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { test } from 'node:test';
import { fileURLToPath } from 'url';
import { promisify } from 'node:util';
import {
  buildEvidence,
  buildSarif,
  detectFramework,
  gitChangedFiles,
  nextjsAdapter,
  parseChangedOnly,
  parseFrameworkName,
  resolveOptions,
  routesForChangedFile,
  selectChangedRoutes,
  terminalSummary,
  validateEvidence,
  validateSarif,
} from '../dist/index.js';

const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');

function tmpDir(prefix = 'shotverdict-v18-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}
async function runCli(args, cwd) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [cli, ...args], {
      cwd,
      timeout: 300000,
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return { code: err.code ?? 2, stdout: err.stdout || '', stderr: err.stderr || '' };
  }
}
function write(dir, rel, content = 'export default function Page(){return null}\n') {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
function nextFixture() {
  const dir = tmpDir('shotverdict-next-');
  write(dir, 'package.json', JSON.stringify({
    name: 'acme-web',
    scripts: { dev: 'next dev -p 3100', start: 'next start' },
    dependencies: { next: '^15.0.0', react: '^19.0.0' },
  }));
  write(dir, 'next.config.mjs', 'export default {};\n');
  write(dir, 'app/page.tsx');
  write(dir, 'app/pricing/page.tsx');
  write(dir, 'app/(marketing)/about/page.mdx');
  write(dir, 'app/blog/[slug]/page.tsx');
  write(dir, 'app/api/health/route.ts', 'export function GET(){}\n');
  write(dir, 'app/_private/page.tsx');
  write(dir, 'app/logout/page.tsx');
  write(dir, 'src/pages/legacy/index.tsx');
  write(dir, 'src/pages/_app.tsx');
  write(dir, 'src/pages/api/ping.ts', 'export default function h(){}\n');
  return dir;
}

test('nextjs adapter: detect, plan, route discovery', () => {
  const dir = nextFixture();
  const detection = nextjsAdapter.detect(dir);
  assert.equal(detection.framework, 'nextjs');
  assert.equal(detection.confidence, 'high');
  assert.equal(detectFramework(dir).framework, 'nextjs');
  assert.equal(parseFrameworkName('next', '--framework'), 'nextjs');
  assert.throws(() => parseFrameworkName('rails', '--framework'), /nextjs/);
  const plan = nextjsAdapter.startPlan(dir);
  assert.deepEqual(plan.command, ['npm', 'run', 'dev']);
  assert.equal(plan.url, 'http://localhost:3100');
  assert.equal(plan.requiresConfirmation, true);
  const discovery = nextjsAdapter.discoverRoutes(dir);
  const safe = discovery.routes.filter((r) => r.safe).map((r) => r.path).sort();
  assert.deepEqual(safe, ['/', '/about', '/legacy', '/pricing']);
  const skipped = discovery.routes.filter((r) => !r.safe);
  assert.ok(skipped.some((r) => r.path === '/blog/[slug]' && /dynamic/.test(r.reason)));
  assert.ok(skipped.some((r) => r.path === '/logout' && /destructive/.test(r.reason)));
  assert.ok(!discovery.routes.some((r) => r.path.includes('api') || r.path.includes('_private')));
  const doctor = nextjsAdapter.doctor(dir);
  assert.ok(doctor.some((c) => c.label.includes('Route discovery') && c.ok));
});

test('changed-only mapping: page, shared, docs, unknown', () => {
  assert.deepEqual(routesForChangedFile('app/pricing/page.tsx'), { kind: 'routes', routes: ['/pricing'] });
  assert.deepEqual(routesForChangedFile('src/app/(m)/about/page.tsx').routes, ['/about']);
  assert.deepEqual(routesForChangedFile('pages/index.tsx').routes, ['/']);
  assert.equal(routesForChangedFile('app/layout.tsx').kind, 'all');
  assert.equal(routesForChangedFile('components/Button.tsx').kind, 'all');
  assert.equal(routesForChangedFile('app/blog/[slug]/page.tsx').kind, 'all');
  assert.equal(routesForChangedFile('README.md').kind, 'none');
  assert.equal(routesForChangedFile('whatever.xyz').kind, 'all');
  const sel = selectChangedRoutes(['app/pricing/page.tsx', 'docs/guide.md']);
  assert.deepEqual(sel.routes, ['/pricing']);
  assert.equal(sel.allRoutes, false);
  assert.equal(selectChangedRoutes(['README.md']).routes.length, 0);
  assert.equal(selectChangedRoutes(['app/page.tsx', 'src/lib/x.ts']).allRoutes, true);
});

test('changedOnly config parsing + resolveOptions', () => {
  assert.equal(parseChangedOnly(undefined), undefined);
  assert.deepEqual(parseChangedOnly(true), {});
  assert.deepEqual(parseChangedOnly({ base: 'origin/main' }), { base: 'origin/main' });
  assert.throws(() => parseChangedOnly('yes'), /changedOnly/);
  const opts = resolveOptions('http://localhost:3000', { changedOnly: { base: 'origin/main' } }, {});
  assert.deepEqual(opts.changedOnly, { base: 'origin/main' });
});

test('gitChangedFiles: working tree + base diff; non-repo throws', () => {
  const dir = tmpDir('shotverdict-git-');
  assert.throws(() => gitChangedFiles(dir), /git repository/);
  const git = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  git(['init', '-q']);
  git(['config', 'user.email', 't@example.com']);
  git(['config', 'user.name', 'T']);
  write(dir, 'app/page.tsx');
  git(['add', '.']);
  git(['commit', '-qm', 'init']);
  write(dir, 'app/pricing/page.tsx');
  assert.ok(gitChangedFiles(dir).includes('app/pricing/page.tsx'));
  git(['add', '.']);
  git(['commit', '-qm', 'pricing']);
  assert.deepEqual(gitChangedFiles(dir, 'HEAD~1'), ['app/pricing/page.tsx']);
  assert.throws(() => gitChangedFiles(dir, 'no-such-ref'), /base ref/);
});

function fakeResult() {
  return {
    target: 'http://localhost:3000/',
    browser: 'chromium',
    generatedAt: new Date().toISOString(),
    framework: { name: 'nextjs', signals: ['next dep'], discoveredRoutes: 2, skippedRoutes: 1 },
    changedOnly: {
      base: 'origin/main', changedFiles: ['app/pricing/page.tsx'], allRoutes: false,
      selectedRoutes: ['/pricing'], checkedRoutes: ['/pricing'], skippedRoutes: 1,
      reasons: ['app/pricing/page.tsx -> /pricing'],
    },
    renders: [
      { route: 'http://localhost:3000/pricing', viewport: { name: 'phone', width: 390, height: 844 }, theme: 'light', findings: [], incomplete: 'block page shape' },
    ],
    findings: [{
      id: 'f1', check: 'insecure-form', severity: 'error', selector: 'form#login',
      message: 'Password form posts over http.', fixHint: 'Use https.',
      route: 'http://localhost:3000/pricing', viewport: { name: 'phone', width: 390, height: 844 },
      theme: 'light', measured: {}, suggestedFix: { note: 'Change action to https.' },
    }],
    summary: { routes: 1, renders: 1, errors: 1, warnings: 0, infos: 0, incomplete: 1, byCheck: { 'insecure-form': 1 } },
  };
}

test('SARIF diagnostics: rule metadata, notifications, validateSarif', () => {
  const sarif = buildSarif(fakeResult());
  assert.deepEqual(validateSarif(sarif), []);
  const run = sarif.runs[0];
  const rule = run.tool.driver.rules[0];
  assert.equal(rule.helpUri, 'https://hidecard.github.io/shotverdict/');
  assert.ok(rule.help.markdown.includes('suggestedFix'));
  assert.equal(rule.properties['security-severity'], '8.0');
  assert.equal(rule.properties.precision, 'high');
  const result = run.results[0];
  assert.equal(result.ruleIndex, 0);
  assert.equal(result.rank, 90);
  assert.ok(result.message.markdown.includes('/pricing'));
  assert.ok(result.fingerprints['shotverdict/v1']);
  const invocation = run.invocations[0];
  assert.equal(invocation.executionSuccessful, false);
  assert.equal(invocation.toolExecutionNotifications.length, 1);
  assert.match(invocation.toolExecutionNotifications[0].message.text, /not clean/);
  assert.equal(invocation.properties.changedOnly.checkedRoutes[0], '/pricing');
  assert.ok(validateSarif({ version: '1.0', runs: [] }).length >= 2);
  const broken = JSON.parse(JSON.stringify(sarif));
  broken.runs[0].results[0].ruleId = 'nope';
  assert.ok(validateSarif(broken).some((e) => /no matching rule/.test(e)));
});

test('evidence + terminal carry changedOnly/framework nextjs', () => {
  const evidence = buildEvidence(fakeResult());
  assert.equal(evidence.changedOnly.checkedRoutes[0], '/pricing');
  assert.equal(evidence.framework.name, 'nextjs');
  assert.deepEqual(validateEvidence(evidence), []);
  assert.match(terminalSummary(fakeResult(), '/tmp/out'), /Changed-only: 1 changed file/);
});

test('CLI routes/init/doctor --framework nextjs', async () => {
  const dir = nextFixture();
  const routes = await runCli(['routes', '--framework', 'nextjs', '--json'], dir);
  assert.equal(routes.code, 0, routes.stderr);
  const parsed = JSON.parse(routes.stdout);
  assert.equal(parsed.framework, 'nextjs');
  assert.ok(parsed.routes.some((r) => r.path === '/pricing' && r.safe));
  const init = await runCli(['init', '--framework', 'nextjs'], dir);
  assert.equal(init.code, 0, init.stderr);
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'shotverdict.config.json'), 'utf8'));
  assert.equal(config.framework, 'nextjs');
  assert.ok(config.routes.includes('/pricing'));
});

test('CLI check --changed-only filters routes; docs-only exits 0 unchecked', async () => {
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><html><head><title>Page ${req.url}</title></head><body style="background:#ffffff;color:#111111"><h1 style="font-size:32px">Hello ${req.url}</h1><p>${'Real content here. '.repeat(20)}</p><button style="width:120px;height:48px">Go</button></body></html>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const dir = tmpDir('shotverdict-changed-cli-');
  try {
    const run = await runCli([
      'check', `http://127.0.0.1:${port}`, '--route', '/pricing', '--route', '/about',
      '--changed-only', '--changed-files', 'app/pricing/page.tsx',
      '--out', path.join(dir, 'report'), '--no-screenshots',
    ], dir);
    assert.equal(run.code, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /Changed-only: checking 1 affected route/);
    assert.ok(hits.length > 0 && hits.every((h) => h === '/pricing'), JSON.stringify(hits));
    const evidence = JSON.parse(fs.readFileSync(path.join(dir, 'report', 'evidence.json'), 'utf8'));
    assert.deepEqual(evidence.changedOnly.checkedRoutes, ['/pricing']);
    assert.equal(evidence.changedOnly.skippedRoutes, 2);

    const docsOnly = await runCli([
      'check', `http://127.0.0.1:${port}`, '--changed-files', 'README.md',
    ], dir);
    assert.equal(docsOnly.code, 0);
    assert.match(docsOnly.stdout, /nothing was checked/);
    assert.match(docsOnly.stdout, /not an app pass/);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
