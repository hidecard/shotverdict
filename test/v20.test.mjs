import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { test, before, after } from 'node:test';
import { fileURLToPath } from 'url';
import { promisify } from 'node:util';
import {
  AssetCache,
  buildEvidence,
  isCacheableAssetRequest,
  isCacheableAssetResponse,
  mcpCheck,
  parseRenderWorkers,
  parseTimingBudgetMs,
  resolveOptions,
  runChecks,
  validateEvidence,
} from '../dist/index.js';
import { startFixtureServer, PHONE, DESKTOP } from './helpers.mjs';

const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'sv-v20-'));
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

// Counting server: cacheable assets, a no-store asset, and a page
// with a DOM security finding (target=_blank) + missing headers, so
// once-per-route security capture is observable.
let server;
let baseUrl;
const counts = { document: 0, cacheable: 0, nostore: 0 };

before(async () => {
  server = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0];
    if (url === '/a.css' || url === '/a.js') {
      counts.cacheable += 1;
      res.writeHead(200, {
        'Content-Type': url.endsWith('.css') ? 'text/css' : 'text/javascript',
        'Cache-Control': 'public, max-age=3600',
      });
      res.end(url.endsWith('.css') ? 'body{color:#111111;background:#ffffff}' : 'window.__a=1;');
      return;
    }
    if (url === '/nostore.css') {
      counts.nostore += 1;
      res.writeHead(200, { 'Content-Type': 'text/css', 'Cache-Control': 'no-store' });
      res.end('h1{color:#111111}');
      return;
    }
    counts.document += 1;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><title>Perf fixture</title>
      <link rel="stylesheet" href="/a.css">
      <link rel="stylesheet" href="/nostore.css">
      <script src="/a.js"></script></head>
      <body><h1>Performance fixture page with enough visible text for the guard.</h1>
      <p>Some body copy so the page looks like a real app and not a block page.</p>
      <a href="https://example.com" target="_blank" style="display:inline-block;width:120px;height:48px">External</a>
      <button style="width:120px;height:48px">OK</button>
      <script>
        const n = Number(localStorage.getItem('sv-count') || 0) + 1;
        localStorage.setItem('sv-count', String(n));
      </script></body></html>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const MATRIX = { viewports: [PHONE, DESKTOP], themes: ['light', 'dark'] };
const NO_FOCUS = { severityOverrides: { 'focus-visible': 'off' } };

function signatures(result) {
  return result.findings.map((f) =>
    [f.id, f.check, f.selector, f.viewport.name, f.theme, f.severity].join('|')
  );
}

test('parsers + config resolve: renderWorkers/reuseContexts/cache/timingBudgetMs', () => {
  assert.equal(parseRenderWorkers('4', '--render-workers'), 4);
  assert.throws(() => parseRenderWorkers(0, '--render-workers'), /between 1 and 16/);
  assert.throws(() => parseRenderWorkers(99, '--render-workers'), /between 1 and 16/);
  assert.equal(parseTimingBudgetMs('60000', '--timing-budget'), 60000);
  assert.throws(() => parseTimingBudgetMs(0, '--timing-budget'), /timing-budget/);
  assert.throws(() => parseTimingBudgetMs('soon', '--timing-budget'), /timing-budget/);

  const fromConfig = resolveOptions('http://x.test', {
    renderWorkers: 3,
    reuseContexts: true,
    cache: true,
    timingBudgetMs: 45000,
  });
  assert.equal(fromConfig.renderWorkers, 3);
  assert.equal(fromConfig.reuseContexts, true);
  assert.equal(fromConfig.cache, true);
  assert.equal(fromConfig.timingBudgetMs, 45000);

  // CLI overrides win, including explicit false over config true.
  const overridden = resolveOptions(
    'http://x.test',
    { renderWorkers: 3, reuseContexts: true, cache: true, timingBudgetMs: 45000 },
    { renderWorkers: 2, reuseContexts: false, cache: false, timingBudgetMs: 1000 }
  );
  assert.equal(overridden.renderWorkers, 2);
  assert.equal(overridden.reuseContexts, false);
  assert.equal(overridden.cache, false);
  assert.equal(overridden.timingBudgetMs, 1000);

  const defaults = resolveOptions('http://x.test', {});
  assert.equal(defaults.renderWorkers, 1);
  assert.equal(defaults.reuseContexts, false);
  assert.equal(defaults.cache, false);
  assert.equal(defaults.timingBudgetMs, undefined);
  assert.throws(() => resolveOptions('http://x.test', { cache: 'yes' }), /"cache" in config/);
  assert.throws(
    () => resolveOptions('http://x.test', { timingBudgetMs: -5 }),
    /timingBudgetMs/
  );
});

test('asset cache rules: documents/auth/no-store never cached; caps evict', () => {
  const req = (over) => ({
    method: 'GET',
    resourceType: 'stylesheet',
    url: 'http://x.test/a.css',
    headers: {},
    ...over,
  });
  assert.equal(isCacheableAssetRequest(req({})), true);
  assert.equal(isCacheableAssetRequest(req({ resourceType: 'document' })), false);
  assert.equal(isCacheableAssetRequest(req({ resourceType: 'xhr' })), false);
  assert.equal(isCacheableAssetRequest(req({ method: 'POST' })), false);
  assert.equal(isCacheableAssetRequest(req({ headers: { cookie: 'session=1' } })), false);
  assert.equal(
    isCacheableAssetRequest(req({ headers: { authorization: 'Bearer x' } })),
    false
  );
  assert.equal(isCacheableAssetRequest(req({ headers: { range: 'bytes=0-9' } })), false);

  const res = (over) => ({ status: 200, headers: {}, ...over });
  assert.equal(isCacheableAssetResponse(res({})), true);
  assert.equal(isCacheableAssetResponse(res({ status: 404 })), false);
  assert.equal(isCacheableAssetResponse(res({ headers: { 'set-cookie': 'a=1' } })), false);
  for (const cc of ['no-store', 'private', 'no-cache', 'public, no-store']) {
    assert.equal(
      isCacheableAssetResponse(res({ headers: { 'cache-control': cc } })),
      false,
      cc
    );
  }
  assert.equal(isCacheableAssetResponse(res({ headers: { vary: 'Cookie' } })), false);
  assert.equal(
    isCacheableAssetResponse(res({ headers: { vary: 'Accept-Encoding' } })),
    true
  );

  const cache = new AssetCache(10, 25);
  const entry = (n) => ({ status: 200, headers: {}, body: Buffer.alloc(n) });
  assert.equal(cache.set('big', entry(11)), false, 'per-entry cap');
  assert.equal(cache.set('a', entry(10)), true);
  assert.equal(cache.set('b', entry(10)), true);
  assert.equal(cache.set('c', entry(10)), true, 'evicts oldest to fit total cap');
  assert.equal(cache.get('a'), undefined);
  assert.ok(cache.get('c'));
  const stats = cache.stats(true);
  assert.equal(stats.entries, 2);
  assert.equal(stats.bytes, 20);
  assert.equal(stats.hits, 1);
});

test('renderWorkers: renders overlap, order/ids/security identical to sequential', async () => {
  let active = 0;
  let maxActive = 0;
  const slowPlugin = {
    name: 'slow-check',
    async check() {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 250));
      active -= 1;
      return [];
    },
  };

  const seqDir = tmpDir();
  const sequential = await runChecks({
    targets: [`${baseUrl}/`],
    ...MATRIX,
    ...NO_FOCUS,
    screenshotDir: path.join(seqDir, 'screenshots'),
  });
  const parDir = tmpDir();
  const parallel = await runChecks({
    targets: [`${baseUrl}/`],
    ...MATRIX,
    ...NO_FOCUS,
    renderWorkers: 4,
    plugins: [slowPlugin],
    screenshotDir: path.join(parDir, 'screenshots'),
  });

  assert.ok(maxActive > 1, `expected render concurrency, maxActive=${maxActive}`);
  assert.equal(parallel.timing.renderWorkers, 4);
  assert.deepEqual(
    parallel.renders.map((r) => `${r.viewport.name}/${r.theme}`),
    ['phone/light', 'phone/dark', 'desktop/light', 'desktop/dark']
  );
  // Same findings, same order, same ids as the sequential run.
  assert.deepEqual(signatures(parallel), signatures(sequential));
  assert.deepEqual(
    parallel.findings.map((f) => f.id),
    parallel.findings.map((_, i) => `f${i + 1}`)
  );
  // Once-per-route capture: one security segment, one network
  // inventory, one external inventory — not one per render.
  assert.equal(
    parallel.findings.filter((f) => f.check === 'unsafe-target-blank').length,
    1
  );
  assert.equal(parallel.networkInventory.length, 1);
  assert.equal(parallel.externalResources.length, 1);
  assert.equal(parallel.summary.ignored, sequential.summary.ignored);
  // Discarded security candidates leave no orphan screenshot crops:
  // files on disk are exactly the referenced crops.
  const referenced = parallel.findings
    .filter((f) => f.screenshot)
    .map((f) => path.basename(f.screenshot))
    .sort();
  const onDisk = fs.readdirSync(path.join(parDir, 'screenshots')).sort();
  assert.deepEqual(onDisk, referenced);
});

test('cache: static assets fetched once, documents and no-store refetched', async () => {
  counts.document = 0;
  counts.cacheable = 0;
  counts.nostore = 0;
  const uncached = await runChecks({ targets: [`${baseUrl}/`], ...MATRIX, ...NO_FOCUS });
  assert.equal(counts.document, 4);
  assert.equal(counts.cacheable, 8, '2 cacheable assets x 4 renders');
  assert.equal(counts.nostore, 4);
  assert.equal(uncached.timing.cache.enabled, false);

  counts.document = 0;
  counts.cacheable = 0;
  counts.nostore = 0;
  const cached = await runChecks({
    targets: [`${baseUrl}/`],
    ...MATRIX,
    ...NO_FOCUS,
    renderWorkers: 4,
    cache: true,
  });
  assert.equal(counts.document, 4, 'documents are never cached');
  assert.equal(counts.cacheable, 2, 'each cacheable asset fetched once');
  assert.equal(counts.nostore, 4, 'no-store asset refetched every render');
  assert.equal(cached.timing.cache.enabled, true);
  assert.equal(cached.timing.cache.misses, 6, '2 stored assets + 4 no-store fetches');
  assert.ok(cached.timing.cache.hits >= 6, `hits=${cached.timing.cache.hits}`);
  assert.equal(cached.timing.cache.entries, 2);
  // Findings are unchanged by serving assets from memory.
  assert.deepEqual(signatures(cached), signatures(uncached));
  assert.deepEqual(validateEvidence(buildEvidence(cached)), []);
});

test('reuseContexts: pooled context reused, localStorage persists (documented)', async () => {
  const seen = [];
  const reader = {
    name: 'read-count',
    async check(ctx) {
      seen.push(
        await ctx.page.evaluate(() => localStorage.getItem('sv-count'))
      );
      return [];
    },
  };
  const reused = await runChecks({
    targets: [`${baseUrl}/`, `${baseUrl}/`],
    viewports: [PHONE],
    themes: ['light'],
    ...NO_FOCUS,
    reuseContexts: true,
    plugins: [reader],
  });
  assert.equal(reused.timing.reuseContexts, true);
  assert.equal(reused.timing.contexts.created, 1);
  assert.equal(reused.timing.contexts.reused, 1);
  assert.deepEqual(seen, ['1', '2'], 'localStorage persists in a pooled context');

  seen.length = 0;
  const fresh = await runChecks({
    targets: [`${baseUrl}/`, `${baseUrl}/`],
    viewports: [PHONE],
    themes: ['light'],
    ...NO_FOCUS,
    plugins: [reader],
  });
  assert.equal(fresh.timing.contexts.created, 2);
  assert.equal(fresh.timing.contexts.reused, 0);
  assert.deepEqual(seen, ['1', '1'], 'fresh context per render stays isolated');
});

test('timing budget: recorded in timing/evidence, exceeded fails CLI', async () => {
  const result = await runChecks({
    targets: [`${baseUrl}/`],
    viewports: [PHONE],
    themes: ['light'],
    ...NO_FOCUS,
    timingBudgetMs: 1,
  });
  assert.equal(result.timing.budget.limitMs, 1);
  assert.equal(result.timing.budget.exceeded, true);
  assert.ok(result.timing.budget.overByMs > 0);
  assert.deepEqual(validateEvidence(buildEvidence(result)), []);

  const within = await runChecks({
    targets: [`${baseUrl}/`],
    viewports: [PHONE],
    themes: ['light'],
    ...NO_FOCUS,
    timingBudgetMs: 3600000,
  });
  assert.equal(within.timing.budget.exceeded, false);
  assert.equal(within.timing.budget.overByMs, 0);

  const fixtures = await startFixtureServer();
  try {
    const dir = tmpDir();
    const over = await runCli(
      [
        'check', `${fixtures.baseUrl}/clean.html`,
        '--viewport', 'phone:390x844', '--theme', 'light',
        '--no-screenshots', '--timing-budget', '1', '--out', path.join(dir, 'out'),
      ],
      dir
    );
    assert.equal(over.code, 1, over.stdout + over.stderr);
    assert.match(over.stdout, /Timing budget: EXCEEDED/);
    assert.match(over.stdout, /Result: FAIL \(timing budget exceeded/);
    assert.match(over.stderr, /Timing budget exceeded/);
    const evidence = JSON.parse(
      fs.readFileSync(path.join(dir, 'out', 'evidence.json'), 'utf8')
    );
    assert.equal(evidence.timing.budget.exceeded, true);
    assert.deepEqual(validateEvidence(evidence), []);

    const okDir = tmpDir();
    const ok = await runCli(
      [
        'check', `${fixtures.baseUrl}/clean.html`,
        '--viewport', 'phone:390x844', '--theme', 'light',
        '--no-screenshots', '--render-workers', '2', '--reuse-contexts', '--cache',
        '--timing-budget', '3600000', '--out', path.join(okDir, 'out'),
      ],
      okDir
    );
    assert.equal(ok.code, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /Timing budget: within budget/);
    const okEvidence = JSON.parse(
      fs.readFileSync(path.join(okDir, 'out', 'evidence.json'), 'utf8')
    );
    assert.equal(okEvidence.timing.renderWorkers, 2);
    assert.equal(okEvidence.timing.reuseContexts, true);
    assert.equal(okEvidence.timing.cache.enabled, true);

    const bad = await runCli(
      ['check', `${fixtures.baseUrl}/clean.html`, '--render-workers', '99'],
      tmpDir()
    );
    assert.equal(bad.code, 2);
    assert.match(bad.stderr, /--render-workers/);
    const badBudget = await runCli(
      ['check', `${fixtures.baseUrl}/clean.html`, '--timing-budget', 'soon'],
      tmpDir()
    );
    assert.equal(badBudget.code, 2);
    assert.match(badBudget.stderr, /--timing-budget/);
  } finally {
    await fixtures.close();
  }
});

test('MCP + Vite: performance options pass through, budget fails the gate', async () => {
  const dir = tmpDir();
  const mcp = await mcpCheck({
    url: `${baseUrl}/`,
    viewports: ['phone:390x844'],
    themes: ['light'],
    screenshots: false,
    renderWorkers: 2,
    cache: true,
    timingBudgetMs: 1,
    outDir: path.join(dir, 'mcp-out'),
  });
  assert.equal(mcp.verdict, 'fail');
  assert.equal(mcp.timing.budget.exceeded, true);
  assert.equal(mcp.timing.renderWorkers, 2);
  assert.equal(mcp.timing.cache.enabled, true);

  const { shotverdict } = await import('../dist/vite.js');
  let captured;
  const plugin = shotverdict({
    url: 'http://127.0.0.1:9',
    screenshots: false,
    workers: 2,
    renderWorkers: 3,
    reuseContexts: true,
    cache: true,
    timingBudgetMs: 1000,
    _runChecks: async (options) => {
      captured = options;
      return {
        target: 'http://127.0.0.1:9',
        browser: 'chromium',
        generatedAt: new Date().toISOString(),
        renders: [],
        findings: [],
        timing: {
          totalMs: 2000,
          workers: 2,
          renderWorkers: 3,
          renders: { count: 0, totalMs: 0, averageMs: 0, slowestMs: 0 },
          routes: [],
          budget: { limitMs: 1000, totalMs: 2000, exceeded: true, overByMs: 1000 },
        },
        summary: {
          routes: 1, renders: 0, errors: 0, warnings: 0, infos: 0,
          incomplete: 0, byCheck: {},
        },
      };
    },
  });
  plugin.configResolved({ root: dir, build: { outDir: 'dist' } });
  await assert.rejects(() => plugin.closeBundle(), /timing budget exceeded/);
  assert.equal(captured.workers, 2);
  assert.equal(captured.renderWorkers, 3);
  assert.equal(captured.reuseContexts, true);
  assert.equal(captured.cache, true);
  assert.equal(captured.timingBudgetMs, 1000);
});

test('version 2.0.0 + performance documented on every surface', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.6.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.6.0');
  assert.equal(lock.packages[''].version, '3.6.0');
  const { stdout } = await execFileAsync(process.execPath, [cli, '--version'], {
    timeout: 300000,
  });
  assert.equal(stdout.trim(), 'shotverdict 3.6.0');

  const surfaces = {
    'README.md': fs.readFileSync(path.join(root, 'README.md'), 'utf8'),
    'docs/checks.html': fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n'),
    'skills/shotverdict/SKILL.md': fs.readFileSync(
      path.join(root, 'skills/shotverdict/SKILL.md'),
      'utf8'
    ),
    'CHANGELOG.md': fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'),
    'action.yml': fs.readFileSync(path.join(root, 'action.yml'), 'utf8'),
  };
  for (const [name, text] of Object.entries(surfaces)) {
    if (name !== 'action.yml') assert.ok(text.includes('2.5.0'), `${name} mentions 2.3.0`);
    assert.ok(
      text.includes('render-workers') || text.includes('renderWorkers'),
      `${name} documents render workers`
    );
    assert.ok(
      text.includes('timing-budget') || text.includes('timingBudgetMs'),
      `${name} documents timing budget`
    );
  }
  // Myanmar docs carry the performance section too.
  assert.ok(surfaces['docs/checks.html'].includes('v2.0.0 အသစ်များ'));
  assert.ok(surfaces['docs/checks.html'].includes('--reuse-contexts'));
  // Action inputs declared.
  for (const input of ['render-workers', 'reuse-contexts', 'cache', 'timing-budget']) {
    assert.match(surfaces['action.yml'], new RegExp(`^  ${input}:$`, 'm'), input);
  }
  // Config + evidence schemas carry the new fields.
  const configSchema = JSON.parse(
    fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8')
  );
  for (const key of ['renderWorkers', 'reuseContexts', 'cache', 'timingBudgetMs']) {
    assert.ok(configSchema.properties[key], `config schema ${key}`);
  }
  const evidenceSchema = JSON.parse(
    fs.readFileSync(path.join(root, 'shotverdict.evidence.schema.json'), 'utf8')
  );
  const timingProps = evidenceSchema.properties.timing.properties;
  for (const key of ['renderWorkers', 'reuseContexts', 'contexts', 'cache', 'budget']) {
    assert.ok(timingProps[key], `evidence schema timing.${key}`);
  }
  // Contributor Next.js example preserved.
  for (const file of ['README.md', 'github-workflow.yml', 'shotverdict.config.json']) {
    assert.ok(
      fs.existsSync(path.join(root, 'examples/nextjs', file)),
      `examples/nextjs/${file} preserved`
    );
  }
});
