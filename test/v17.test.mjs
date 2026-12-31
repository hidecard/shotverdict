import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import { promisify } from 'node:util';
import {
  EVIDENCE_SCHEMA_VERSION,
  buildEvidence,
  buildSarif,
  detectFramework,
  genericAdapter,
  htmlReport,
  laravelAdapter,
  parseScenarios,
  parseWorkers,
  redactDeep,
  redactText,
  redactUrl,
  resolveOptions,
  routePath,
  runChecks,
  terminalSummary,
  validateEvidence,
  writeReport,
} from '../dist/index.js';
import { PHONE, startFixtureServer } from './helpers.mjs';

const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');

let server;
before(async () => {
  server = await startFixtureServer();
});
after(async () => {
  await server.close();
});

function tmpDir(prefix = 'shotverdict-v17-') {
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

function laravelFixture() {
  const dir = tmpDir('shotverdict-laravel-');
  fs.writeFileSync(path.join(dir, 'artisan'), '#!/usr/bin/env php\n');
  fs.writeFileSync(
    path.join(dir, 'composer.json'),
    JSON.stringify({
      name: 'acme/shop',
      require: { php: '^8.2', 'laravel/framework': '^11.0' },
    })
  );
  fs.mkdirSync(path.join(dir, 'routes'));
  fs.writeFileSync(
    path.join(dir, 'routes', 'web.php'),
    `<?php
use Illuminate\\Support\\Facades\\Route;
Route::get('/', function () { return view('welcome'); })->name('home');
Route::get('/pricing', [PricingController::class, 'index'])->name('pricing');
Route::view('/about', 'about');
Route::get('/blog/{slug?}', [BlogController::class, 'index']);
Route::get('/users/{id}', [UserController::class, 'show'])->name('users.show');
Route::get('/dashboard', [DashboardController::class, 'index'])->middleware('auth')->name('dashboard');
Route::get('/logout', [AuthController::class, 'logout']);
Route::post('/checkout', [CheckoutController::class, 'store']);
Route::delete('/posts/{id}', [PostController::class, 'destroy']);
// Route::get('/commented-out', fn () => 'no');
`
  );
  return dir;
}

// ---------- secret redaction ----------

test('redactUrl: userinfo and sensitive params become ***, ordinary params kept', () => {
  assert.equal(
    redactUrl('https://user:hunter2@example.com/account?token=abc123&page=2&api_key=xyz'),
    'https://***:***@example.com/account?token=***&page=2&api_key=***'
  );
  assert.equal(
    redactUrl('https://example.com/cb#access_token=secret&token_type=bearer'),
    'https://example.com/cb#access_token=***&token_type=bearer'
  );
  assert.equal(redactUrl('http://localhost:3000/pricing?lang=my'), 'http://localhost:3000/pricing?lang=my');
  assert.match(redactUrl('https://s3.example.com/f?X-Amz-Signature=deadbeef'), /X-Amz-Signature=\*\*\*/);
});

test('redactText/redactDeep: URLs in prose, bearer headers, sensitive keys', () => {
  const text = redactText('failed https://u:p@h.test/x?session=abc (retry) Authorization: Bearer tok123');
  assert.ok(!text.includes('abc') && !text.includes('tok123') && !text.includes(':p@'), text);
  const deep = redactDeep({ password: 'hunter2', nested: { url: 'https://h.test/?token=abc' }, count: 3 });
  assert.equal(deep.password, '***');
  assert.equal(deep.nested.url, 'https://h.test/?token=***');
  assert.equal(deep.count, 3);
  assert.equal(routePath('https://h.test/account?token=abc&page=1'), '/account?token=***&page=1');
});

// ---------- evidence contract ----------

test('evidence schemaVersion 1.0: buildEvidence + validateEvidence + schema file agree', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean.html?token=supersecret`],
    viewports: [PHONE],
    themes: ['light'],
  });
  const evidence = buildEvidence(result);
  assert.equal(evidence.schemaVersion, '1.0');
  assert.equal(EVIDENCE_SCHEMA_VERSION, '1.0');
  assert.deepEqual(validateEvidence(evidence), []);
  assert.ok(!JSON.stringify(evidence).includes('supersecret'), 'secret must not survive');
  assert.match(String(evidence.target), /token=\*\*\*/);
  assert.ok(evidence.timing.totalMs >= 0 && evidence.timing.workers === 1);
  assert.equal(evidence.summary.timing.totalMs, evidence.timing.totalMs);
  assert.equal(evidence.renders[0].durationMs >= 0, true);

  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.evidence.schema.json'), 'utf8'));
  assert.equal(schema.properties.schemaVersion.const, '1.0');
  for (const field of schema.required) assert.ok(field in evidence, `evidence has ${field}`);

  // Contract violations are reported, not silently accepted.
  assert.ok(validateEvidence({ ...evidence, schemaVersion: undefined }).length > 0);
  assert.ok(validateEvidence({ ...evidence, target: 'https://h.test/?token=leaked' }).length > 0);
  assert.ok(validateEvidence(null).length > 0);

  // Report + terminal + SARIF are redacted too.
  const dir = tmpDir();
  writeReport(result, dir);
  const onDisk = fs.readFileSync(path.join(dir, 'evidence.json'), 'utf8');
  assert.ok(!onDisk.includes('supersecret'));
  assert.deepEqual(validateEvidence(JSON.parse(onDisk)), []);
  assert.ok(!htmlReport(result).includes('supersecret'));
  assert.ok(!terminalSummary(result, dir).includes('supersecret'));
  assert.match(terminalSummary(result, dir), /Timing:/);
  assert.ok(!JSON.stringify(buildSarif(result)).includes('supersecret'));
});

// ---------- timing + workers ----------

test('timing summary: per-render and per-route durations', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean.html`, `${server.baseUrl}/clean-2.html`],
    viewports: [PHONE],
    themes: ['light', 'dark'],
  });
  assert.equal(result.timing.renders.count, 4);
  assert.equal(result.timing.routes.length, 2);
  assert.ok(result.timing.totalMs > 0);
  assert.ok(result.timing.renders.slowestMs >= result.timing.renders.averageMs);
  assert.ok(result.renders.every((r) => typeof r.durationMs === 'number' && r.durationMs > 0));
});

test('workers: routes run concurrently, order preserved, invalid rejected', async () => {
  assert.equal(parseWorkers('4', '--workers'), 4);
  assert.throws(() => parseWorkers(0, '--workers'), /between 1 and 16/);
  assert.throws(() => parseWorkers(99, '--workers'), /between 1 and 16/);
  let active = 0;
  let maxActive = 0;
  const slowPlugin = {
    name: 'slow-check',
    async check() {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 300));
      active -= 1;
      return [];
    },
  };
  const targets = ['clean.html', 'clean-2.html', 'clean-small.html', 'clean-details.html'].map(
    (f) => `${server.baseUrl}/${f}`
  );
  const result = await runChecks({
    targets,
    viewports: [PHONE],
    themes: ['light'],
    workers: 4,
    plugins: [slowPlugin],
  });
  assert.ok(maxActive > 1, `expected concurrency, maxActive=${maxActive}`);
  assert.equal(result.timing.workers, 4);
  assert.deepEqual(result.renders.map((r) => r.route), targets);
  assert.deepEqual(result.networkInventory.map((r) => r.route), targets);
});

// ---------- scenario actions ----------

test('parseScenarios: new action types validated', () => {
  const [scenario] = parseScenarios([
    {
      name: 'flow',
      actions: [
        { type: 'waitForSelector', selector: '#menu' },
        { type: 'waitForText', text: 'Welcome' },
        { type: 'pressKey', key: 'Escape' },
        { type: 'assertVisible', text: 'Welcome' },
        { type: 'assertVisible', selector: '#menu', timeoutMs: 2000 },
      ],
    },
  ]);
  assert.equal(scenario.actions.length, 5);
  assert.throws(() => parseScenarios([{ name: 'x', actions: [{ type: 'waitForText' }] }]), /"text"/);
  assert.throws(() => parseScenarios([{ name: 'x', actions: [{ type: 'pressKey' }] }]), /"key"/);
  assert.throws(() => parseScenarios([{ name: 'x', actions: [{ type: 'assertVisible' }] }]), /selector.*text/);
  assert.throws(
    () => parseScenarios([{ name: 'x', actions: [{ type: 'click', selector: '#a', timeoutMs: 5 }] }]),
    /timeoutMs/
  );
});

test('scenarios: waitForSelector/waitForText/pressKey/assertVisible run; failed assert is INCOMPLETE', async () => {
  const ok = await runChecks({
    targets: [`${server.baseUrl}/interactive-scenario.html`],
    viewports: [PHONE],
    themes: ['light'],
    scenarios: [
      {
        name: 'menu flow',
        actions: [
          { type: 'click', selector: '#menu-button' },
          { type: 'waitForSelector', selector: '#menu' },
          { type: 'waitForText', text: 'Menu is open' },
          { type: 'assertVisible', selector: '#menu' },
          { type: 'pressKey', key: 'Escape' },
          { type: 'pressKey', selector: '#search', key: 'Tab' },
        ],
      },
    ],
  });
  const scenarioRender = ok.renders.find((r) => r.scenario === 'menu flow');
  assert.ok(scenarioRender && !scenarioRender.incomplete, scenarioRender?.incomplete);

  const bad = await runChecks({
    targets: [`${server.baseUrl}/interactive-scenario.html`],
    viewports: [PHONE],
    themes: ['light'],
    scenarios: [
      { name: 'never visible', actions: [{ type: 'assertVisible', selector: '#menu', timeoutMs: 500 }] },
    ],
  });
  const badRender = bad.renders.find((r) => r.scenario === 'never visible');
  assert.match(badRender.incomplete, /assertVisible failed/);
  assert.match(badRender.incomplete, /not clean/);
});

// ---------- framework adapters ----------

test('laravel adapter: detect artisan/composer, plan, safe route discovery', () => {
  const dir = laravelFixture();
  const detection = laravelAdapter.detect(dir);
  assert.equal(detection.confidence, 'high');
  assert.match(detection.signals.join(' '), /artisan/);
  assert.match(detection.signals.join(' '), /laravel\/framework/);
  assert.equal(detectFramework(dir).framework, 'laravel');

  const plan = laravelAdapter.startPlan(dir);
  assert.deepEqual(plan.command, ['php', 'artisan', 'serve', '--host=127.0.0.1', '--port=8000']);
  assert.equal(plan.url, 'http://127.0.0.1:8000');
  assert.equal(plan.requiresConfirmation, true);

  const { routes } = laravelAdapter.discoverRoutes(dir);
  const safe = routes.filter((r) => r.safe).map((r) => r.path);
  assert.deepEqual(safe.sort(), ['/', '/about', '/blog', '/pricing']);
  const skipped = Object.fromEntries(routes.filter((r) => !r.safe).map((r) => [r.path, r.reason]));
  assert.match(skipped['/users/{id}'], /parameter/);
  assert.match(skipped['/dashboard'], /auth/);
  assert.match(skipped['/logout'], /destructive/);
  assert.ok(!routes.some((r) => r.path === '/checkout' || r.path === '/commented-out'));
  assert.equal(routes.find((r) => r.path === '/').name, 'home');

  const doctor = laravelAdapter.doctor(dir);
  assert.ok(doctor.some((c) => c.label.includes('Start plan') && /--start/.test(c.detail)));
});

test('generic adapter: package.json script plan + config routes', () => {
  const dir = tmpDir('shotverdict-generic-');
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'app', scripts: { dev: 'vite --port 5173' } })
  );
  fs.writeFileSync(
    path.join(dir, 'shotverdict.config.json'),
    JSON.stringify({ baseUrl: 'http://localhost:5173', routes: ['/', '/pricing'] })
  );
  assert.equal(genericAdapter.detect(dir).framework, 'generic');
  const plan = genericAdapter.startPlan(dir);
  assert.deepEqual(plan.command, ['npm', 'run', 'dev']);
  assert.equal(plan.url, 'http://localhost:5173');
  assert.deepEqual(
    genericAdapter.discoverRoutes(dir).routes.map((r) => r.path),
    ['/', '/pricing']
  );
});

test('config: framework/start/wait/auth/workers/screenshots resolve; bad values error', () => {
  const options = resolveOptions(undefined, {
    baseUrl: 'http://127.0.0.1:8000',
    routes: ['/'],
    framework: 'laravel',
    start: { command: 'php artisan serve', waitUrl: 'http://127.0.0.1:8000' },
    wait: { url: 'http://127.0.0.1:8000', timeoutMs: 5000 },
    auth: { storageState: 'auth.json' },
    workers: 3,
    screenshots: false,
  });
  assert.equal(options.framework, 'laravel');
  assert.equal(options.workers, 3);
  assert.equal(options.screenshots, false);
  assert.equal(options.storageState, 'auth.json');
  assert.throws(() => resolveOptions('http://x.test', { framework: 'rails' }), /generic.*laravel/);
  assert.throws(() => resolveOptions('http://x.test', { start: {} }), /start\.command/);
  assert.throws(() => resolveOptions('http://x.test', { workers: 0 }), /workers/);
});

// ---------- auth storageState ----------

test('storageState: authenticated session applied, contents never in evidence', async () => {
  const app = http.createServer((req, res) => {
    const loggedIn = (req.headers.cookie || '').includes('session=sekrit-value');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(
      `<!DOCTYPE html><html><head><title>App</title></head><body><main>` +
        `<h1>${loggedIn ? 'Welcome back, member' : 'Please log in to continue'}</h1>` +
        `<p>${'Real application content for the false-clean guard. '.repeat(4)}</p>` +
        `</main></body></html>`
    );
  });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const { port } = app.address();
  const dir = tmpDir();
  const statePath = path.join(dir, 'auth.json');
  fs.writeFileSync(
    statePath,
    JSON.stringify({
      cookies: [
        {
          name: 'session',
          value: 'sekrit-value',
          domain: '127.0.0.1',
          path: '/',
          expires: -1,
          httpOnly: true,
          secure: false,
          sameSite: 'Lax',
        },
      ],
      origins: [],
    })
  );
  try {
    const result = await runChecks({
      targets: [`http://127.0.0.1:${port}/`],
      viewports: [PHONE],
      themes: ['light'],
      storageState: statePath,
      scenarios: [
        { name: 'logged in', actions: [{ type: 'assertVisible', text: 'Welcome back' }] },
      ],
    });
    assert.equal(result.authStorageState, true);
    const scenarioRender = result.renders.find((r) => r.scenario === 'logged in');
    assert.ok(!scenarioRender.incomplete, scenarioRender.incomplete);
    const evidence = buildEvidence(result);
    assert.deepEqual(evidence.auth, { storageState: true });
    assert.ok(!JSON.stringify(evidence).includes('sekrit-value'));
    await assert.rejects(
      runChecks({
        targets: [`http://127.0.0.1:${port}/`],
        viewports: [PHONE],
        themes: ['light'],
        storageState: path.join(dir, 'missing.json'),
      }),
      /storageState file not found/
    );
  } finally {
    await new Promise((r) => app.close(r));
  }
});

// ---------- CLI: routes / init / doctor / start ----------

test('CLI routes --framework laravel lists safe + skipped with reasons; --json too', async () => {
  const dir = laravelFixture();
  const human = await runCli(['routes', '--framework', 'laravel'], dir);
  assert.equal(human.code, 0, human.stderr);
  assert.match(human.stdout, /Safe GET routes \(4\)/);
  assert.match(human.stdout, /GET \/pricing/);
  assert.match(human.stdout, /Skipped \(3\)/);
  assert.match(human.stdout, /php artisan serve/);
  assert.match(human.stdout, /not run/);
  const json = await runCli(['routes', '--framework', 'laravel', '--json'], dir);
  const parsed = JSON.parse(json.stdout);
  assert.equal(parsed.framework, 'laravel');
  assert.equal(parsed.startPlan.requiresConfirmation, true);
  assert.equal(parsed.routes.filter((r) => r.safe).length, 4);
});

test('CLI init --framework laravel seeds config with discovered safe routes', async () => {
  const dir = laravelFixture();
  const run = await runCli(['init', '--framework', 'laravel'], dir);
  assert.equal(run.code, 0, run.stderr);
  assert.match(run.stdout, /start plan/);
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'shotverdict.config.json'), 'utf8'));
  assert.equal(config.framework, 'laravel');
  assert.equal(config.baseUrl, 'http://127.0.0.1:8000');
  assert.deepEqual(config.routes.sort(), ['/', '/about', '/blog', '/pricing']);
});

test('CLI doctor --framework laravel reports detection, routes, un-run plan', async () => {
  const dir = laravelFixture();
  const run = await runCli(['doctor', '--framework', 'laravel'], dir);
  assert.match(run.stdout, /Framework: laravel/);
  assert.match(run.stdout, /Route discovery/);
  assert.match(run.stdout, /Start plan \(not run\)/);
});

test('CLI check --framework laravel without --start never auto-starts; plan printed, exit 2', async () => {
  const dir = laravelFixture();
  // Nothing listens on 127.0.0.1:8000 in the test env (if something
  // did, this would check it instead — use a config baseUrl on a
  // dead port to be deterministic).
  fs.writeFileSync(
    path.join(dir, 'shotverdict.config.json'),
    JSON.stringify({ framework: 'laravel', baseUrl: 'http://127.0.0.1:9', routes: ['/'] })
  );
  const run = await runCli(['check', '--framework', 'laravel'], dir);
  assert.equal(run.code, 2);
  assert.match(run.stderr, /not answering/);
  assert.match(run.stderr, /Start plan \(not run\): php artisan serve/);
  assert.match(run.stderr, /--start to confirm/);
});

test('CLI check --start starts, waits, checks, stops (generic start command)', async () => {
  const dir = tmpDir('shotverdict-start-');
  // Ephemeral port: a fixed port collides with a leftover server
  // from an earlier (timed-out) run, especially on Windows CI.
  const port = await new Promise((resolve) => {
    const probe = http.createServer();
    probe.listen(0, '127.0.0.1', () => {
      const chosen = probe.address().port;
      probe.close(() => resolve(chosen));
    });
  });
  fs.writeFileSync(
    path.join(dir, 'server.js'),
    `const http=require('http');http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'SAMEORIGIN','Permissions-Policy':'camera=()','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Resource-Policy':'same-origin'});res.end('<!DOCTYPE html><html><head><title>Started app</title><style>body{background:#fff;color:#111}@media (prefers-color-scheme:dark){body{background:#111;color:#f5f5f5}}</style></head><body><main><h1>Started by ShotVerdict</h1><p>'+'Real content here for checks. '.repeat(6)+'</p></main></body></html>')}).listen(${port},'127.0.0.1');`
  );
  fs.writeFileSync(
    path.join(dir, 'shotverdict.config.json'),
    JSON.stringify({
      framework: 'generic',
      baseUrl: `http://127.0.0.1:${port}`,
      routes: ['/'],
      start: { command: 'node server.js', waitUrl: `http://127.0.0.1:${port}`, timeoutMs: 15000 },
    })
  );
  const run = await runCli(['check', '--start', '--no-screenshots'], dir);
  assert.equal(run.code, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /Starting app \(--start confirmed\)/);
  assert.match(run.stdout, /Stopped the app started with --start/);
  const evidence = JSON.parse(
    fs.readFileSync(path.join(dir, 'shotverdict-report', 'evidence.json'), 'utf8')
  );
  assert.equal(evidence.schemaVersion, '1.0');
  assert.equal(evidence.framework.startedByShotVerdict, true);
  assert.ok(!fs.existsSync(path.join(dir, 'shotverdict-report', 'screenshots')));
  // App was stopped: the port no longer answers (retry briefly —
  // Windows can lag closing the listening socket after taskkill).
  let stillUp = true;
  for (let i = 0; i < 50 && stillUp; i++) {
    try {
      await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1000) });
      await new Promise((r) => setTimeout(r, 200));
    } catch {
      stillUp = false;
    }
  }
  assert.equal(stillUp, false, 'started app must be stopped (port closed)');
});

test('CLI --route adds routes; --workers validated; secret URL redacted in output', async () => {
  const dir = tmpDir();
  const run = await runCli(
    [
      'check', `${server.baseUrl}/clean.html?token=supersecret`,
      '--route', '/clean-2.html',
      '--workers', '2',
      '--no-screenshots',
      '--viewport', 'phone:390x844',
      '--theme', 'light',
      '--out', path.join(dir, 'report'),
    ],
    dir
  );
  assert.equal(run.code, 0, run.stdout + run.stderr);
  assert.ok(!run.stdout.includes('supersecret'), run.stdout);
  const evidence = JSON.parse(fs.readFileSync(path.join(dir, 'report', 'evidence.json'), 'utf8'));
  assert.equal(evidence.summary.routes, 2);
  assert.equal(evidence.timing.workers, 2);
  assert.ok(!JSON.stringify(evidence).includes('supersecret'));

  const bad = await runCli(['check', `${server.baseUrl}/clean.html`, '--workers', '99'], dir);
  assert.equal(bad.code, 2);
  assert.match(bad.stderr, /--workers/);
});
