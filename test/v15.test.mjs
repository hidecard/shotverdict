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
  applyBaseline,
  buildBaseline,
  classifyRequest,
  fingerprintFinding,
  handleMcpMessage,
  initConfig,
  initWorkflow,
  mcpSecuritySummary,
  parseBaseline,
  parseReducedMotion,
  resolveOptions,
  runChecks,
  safeRequestUrl,
  suggestFix,
  summarizeNetworkInventory,
  summarizeRouteNetwork,
  terminalSummary,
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

// ---------- 1. reduced-motion check (issue #10) ----------

test('reducedMotion config/CLI parsing: opt-in, boolean only', () => {
  assert.equal(resolveOptions('http://x', {}).reducedMotion, false);
  assert.equal(resolveOptions('http://x', { reducedMotion: true }).reducedMotion, true);
  assert.equal(
    resolveOptions('http://x', { reducedMotion: true }, { reducedMotion: false }).reducedMotion,
    false,
    'CLI override wins over config'
  );
  assert.throws(() => resolveOptions('http://x', { reducedMotion: 'yes' }), /reducedMotion/);
  assert.equal(parseReducedMotion(true, 'x'), true);
  assert.throws(() => parseReducedMotion('true', 'x'), /true or false/);
});

test('suggestFix: reduced-motion media-query css/diff, scroll-behavior variant', () => {
  const fix = suggestFix({
    check: 'reduced-motion', selector: 'div.spinner',
    measured: { kind: 'animation', name: 'spin', durationMs: 1000 },
  });
  assert.match(fix.css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(fix.css, /div\.spinner \{/);
  assert.match(fix.css, /animation-duration: 0\.01ms !important/);
  assert.match(fix.css, /transition-duration: 0\.01ms !important/);
  assert.match(fix.note, /no-preference/);
  const scroll = suggestFix({
    check: 'reduced-motion', selector: 'html',
    measured: { kind: 'scroll-behavior', name: 'smooth' },
  });
  assert.match(scroll.css, /scroll-behavior: auto/);
  const pseudo = suggestFix({
    check: 'reduced-motion', selector: '.card::before',
    measured: { kind: 'animation', name: 'shimmer' },
  });
  assert.match(pseudo.css, /\.card \{/, 'pseudo-element stripped to the element rule');
});

test('broken-reduced-motion fixture: animation, WAAPI, transition and smooth scroll flagged', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-reduced-motion.html`],
    viewports: [PHONE], themes: ['light'], reducedMotion: true,
  });
  assert.equal(result.renders.length, 2, 'normal + reduced-motion render');
  const reduced = result.renders.find((r) => r.reducedMotion);
  assert.ok(reduced && !reduced.incomplete, 'reduced render checked, emulation applied');
  const motion = result.findings.filter((f) => f.check === 'reduced-motion');
  assert.ok(motion.length >= 5, `expected >=5 reduced-motion findings, got ${motion.length}`);
  assert.ok(motion.every((f) => f.reducedMotion === true && f.severity === 'warn'));
  assert.ok(motion.every((f) => f.suggestedFix && f.suggestedFix.css), 'media-query fix attached');
  const kinds = motion.map((f) => `${f.measured.kind}:${f.measured.name}`);
  assert.ok(kinds.includes('animation:spin'), kinds.join(', '));
  assert.ok(kinds.includes('animation:pulse'), kinds.join(', '));
  assert.ok(kinds.some((k) => k.startsWith('web-animation:')), kinds.join(', '));
  assert.ok(kinds.includes('transition:transform'), kinds.join(', '));
  assert.ok(kinds.includes('scroll-behavior:smooth'), kinds.join(', '));
  const spin = motion.find((f) => f.measured.name === 'spin');
  assert.equal(spin.measured.iterations, 'infinite');
  assert.equal(spin.measured.durationMs, 1000);
  // The normal render does not run the check.
  const normal = result.renders.find((r) => !r.reducedMotion);
  assert.equal(normal.findings.filter((f) => f.check === 'reduced-motion').length, 0);
  assert.match(terminalSummary(result), /plus reduced-motion renders/);
  assert.match(terminalSummary(result), /reduced motion\)/);
});

test('clean-reduced-motion fixture: gated motion stays silent', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean-reduced-motion.html`],
    viewports: [PHONE], themes: ['light', 'dark'], reducedMotion: true,
  });
  assert.equal(result.renders.length, 4, '2 themes x (normal + reduced)');
  assert.equal(
    result.findings.filter((f) => f.check === 'reduced-motion').length,
    0,
    'no-preference-gated CSS and matchMedia-gated JS pass'
  );
  assert.equal(result.summary.errors, 0);
});

test('reduced-motion severity override: error gates, off silences', async () => {
  const promoted = await runChecks({
    targets: [`${server.baseUrl}/broken-reduced-motion.html`],
    viewports: [PHONE], themes: ['light'], reducedMotion: true,
    severityOverrides: { 'reduced-motion': 'error' },
  });
  assert.ok(promoted.findings.some((f) => f.check === 'reduced-motion' && f.severity === 'error'));
  const off = await runChecks({
    targets: [`${server.baseUrl}/broken-reduced-motion.html`],
    viewports: [PHONE], themes: ['light'], reducedMotion: true,
    severityOverrides: { 'reduced-motion': 'off' },
  });
  assert.equal(off.findings.filter((f) => f.check === 'reduced-motion').length, 0);
});

test('baseline fingerprint includes reducedMotion; pre-1.5 baselines still match base renders', () => {
  const base = {
    id: 'f1', check: 'reduced-motion', severity: 'warn', selector: 'div.spinner',
    message: 'x', measured: {}, fixHint: 'y', route: 'http://localhost:3000/',
    viewport: PHONE, theme: 'light',
  };
  const reduced = { ...base, reducedMotion: true };
  assert.notEqual(fingerprintFinding(base), fingerprintFinding(reduced));
  // A baseline recorded from the reduced render matches it again.
  const baseline = buildBaseline([reduced]);
  assert.equal(baseline.entries[0].reducedMotion, true);
  assert.equal(applyBaseline([{ ...reduced }], baseline).newFindings.length, 0);
  assert.equal(applyBaseline([{ ...base }], baseline).newFindings.length, 1);
  // Pre-1.5 entry (no reducedMotion field) matches the base render.
  const legacy = parseBaseline(JSON.stringify({
    tool: 'ShotVerdict', version: '1.4.0', generatedAt: '',
    entries: [{
      check: 'tap-target', route: '/', viewport: PHONE, theme: 'light',
      expansionPercent: 0, fontScale: 100, scenario: '', stressScript: '',
      selector: '#tiny', count: 1,
    }],
  }), 'legacy');
  const finding = { ...base, check: 'tap-target', selector: '#tiny' };
  assert.equal(applyBaseline([finding], legacy).newFindings.length, 0);
});

// ---------- 2. network inventory (issue #11) ----------

test('classifyRequest: first/third-party, non-network schemes, safe failed URL', () => {
  const doc = 'http://localhost:3000/pricing';
  const first = classifyRequest({ url: 'http://localhost:3000/app.js', resourceType: 'script' }, doc);
  assert.equal(first.thirdParty, false);
  assert.equal(first.domain, 'localhost:3000');
  assert.equal(first.network, true);
  const third = classifyRequest(
    { url: 'https://cdn.example.com/lib.js?v=1', resourceType: 'script', status: 200 }, doc);
  assert.equal(third.thirdParty, true);
  assert.equal(third.domain, 'cdn.example.com');
  const data = classifyRequest({ url: 'data:image/png;base64,AAAA', resourceType: 'image' }, doc);
  assert.equal(data.network, false);
  assert.equal(data.thirdParty, false);
  assert.equal(data.domain, '(data:)');
  assert.equal(
    safeRequestUrl('https://api.example.com/v1/users?token=secret#frag'),
    'https://api.example.com/v1/users',
    'query (tokens) and fragment stripped'
  );
});

test('summarizeRouteNetwork + summarizeNetworkInventory aggregate counts', () => {
  const doc = 'http://localhost:3000/';
  const records = [
    classifyRequest({ url: doc, resourceType: 'document', status: 200, responseBytes: 5000 }, doc),
    classifyRequest({ url: 'http://localhost:3000/app.js', resourceType: 'script', status: 200, responseBytes: 9000 }, doc),
    classifyRequest({ url: 'https://cdn.example.com/lib.js', resourceType: 'script', status: 200 }, doc),
    classifyRequest({ url: 'https://cdn.example.com/font.woff2', resourceType: 'font', status: 404 }, doc),
    classifyRequest({ url: 'https://api.example.com/data?token=x', resourceType: 'fetch', failure: 'net::ERR_FAILED' }, doc),
    classifyRequest({ url: 'data:image/gif;base64,AAAA', resourceType: 'image' }, doc),
  ];
  const route = summarizeRouteNetwork(doc, undefined, records);
  assert.equal(route.totalRequests, 6);
  assert.equal(route.networkRequests, 5);
  assert.equal(route.nonNetworkRequests, 1);
  assert.equal(route.byType.script, 2);
  assert.equal(route.firstParty.requests, 2);
  assert.equal(route.thirdParty.requests, 3);
  assert.equal(route.thirdParty.domains, 2);
  assert.deepEqual(route.thirdParty.domainList, ['api.example.com', 'cdn.example.com']);
  assert.equal(route.thirdParty.byType.script, 1);
  assert.equal(route.statusClasses['2xx'], 3);
  assert.equal(route.statusClasses['4xx'], 1);
  assert.equal(route.failedRequests, 1);
  assert.equal(route.failed[0].url, 'https://api.example.com/data');
  assert.equal(route.responseBytes, 14000);
  const summary = summarizeNetworkInventory([route, route]);
  assert.equal(summary.routes, 2);
  assert.equal(summary.totalRequests, 12);
  assert.equal(summary.thirdParty.requests, 6);
  assert.equal(summary.byDomain[0].domain, 'cdn.example.com');
  assert.equal(summary.byDomain[0].requests, 4);
});

async function startNetworkServers() {
  const third = http.createServer((req, res) => {
    res.writeHead(200, {
      'Content-Type': req.url.endsWith('.js') ? 'text/javascript' : 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(req.url.endsWith('.js') ? 'window.__thirdParty = true;' : '{"ok":true}');
  });
  await new Promise((resolve) => third.listen(0, '127.0.0.1', resolve));
  const thirdBase = `http://127.0.0.1:${third.address().port}`;
  const main = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'self' " + thirdBase + " data:; script-src 'self' 'unsafe-inline' " + thirdBase + "; img-src 'self' data:; connect-src 'self' " + thirdBase + ' http://127.0.0.1:1; frame-ancestors \'self\'',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Frame-Options': 'SAMEORIGIN',
        'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Resource-Policy': 'same-origin',
      });
      res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>Network inventory fixture page</title>
<style>body{font-family:system-ui,sans-serif;background:#fff;color:#111827;line-height:1.6;padding:24px}
a{color:#1d4ed8} .btn{display:inline-flex;align-items:center;min-height:48px;padding:10px 22px}</style>
<script src="${thirdBase}/lib.js"></script></head><body>
<h1>Network inventory fixture</h1>
<p>This page loads a same-origin image, a cross-origin script, fetches
same-origin and cross-origin JSON, requests a missing image, tries a
dead endpoint, and embeds a data URL image, so the inventory has
something of every kind to count.</p>
<img src="/pixel.png" width="48" height="48" alt="Same-origin pixel artwork">
<img src="/missing.png" width="48" height="48" alt="Missing image artwork">
<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="48" height="48" alt="Data URL artwork">
<p><a class="btn" href="#more">Read more about this fixture page</a></p>
<script>
  fetch('/data.json').catch(() => {});
  fetch('${thirdBase}/data.json').catch(() => {});
  fetch('http://127.0.0.1:1/dead?token=secret123').catch(() => {});
</script>
</body></html>`);
      return;
    }
    if (urlPath === '/data.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
      return;
    }
    if (urlPath === '/pixel.png') {
      // 1x1 transparent PNG.
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
        'base64'
      ));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  await new Promise((resolve) => main.listen(0, '127.0.0.1', resolve));
  return {
    baseUrl: `http://127.0.0.1:${main.address().port}`,
    thirdBase,
    close: async () => {
      await new Promise((resolve) => main.close(resolve));
      await new Promise((resolve) => third.close(resolve));
    },
  };
}

test('network inventory captured per route: types, domains, third-party, failed, evidence/report/terminal', async () => {
  const net = await startNetworkServers();
  try {
    const result = await runChecks({
      targets: [`${net.baseUrl}/`],
      viewports: [PHONE], themes: ['light', 'dark'],
    });
    assert.equal(result.networkInventory.length, 1, 'once per route, not per render');
    const inv = result.networkInventory[0];
    assert.ok(inv.totalRequests >= 7, `requests counted: ${inv.totalRequests}`);
    assert.equal(inv.byType.document, 1);
    assert.ok(inv.byType.script >= 1, JSON.stringify(inv.byType));
    assert.ok(inv.byType.image >= 2, JSON.stringify(inv.byType));
    assert.ok(inv.byType.fetch >= 3, JSON.stringify(inv.byType));
    // data:/blob: subresources do not surface as Playwright request
    // events in Chromium, so nonNetworkRequests is unit-tested via
    // classifyRequest instead of asserted here.
    assert.ok(inv.thirdParty.requests >= 2, 'cross-origin script + fetch');
    assert.ok(inv.thirdParty.domainList.some((d) => net.thirdBase.includes(d)));
    assert.ok(inv.firstParty.requests >= 4);
    assert.ok(inv.statusClasses['2xx'] >= 4, JSON.stringify(inv.statusClasses));
    assert.ok(inv.statusClasses['4xx'] >= 1, 'missing image is a 404 response');
    assert.ok(inv.failedRequests >= 1, 'dead endpoint failed');
    const failedText = JSON.stringify(inv.failed);
    assert.ok(!failedText.includes('secret123'), 'failed URLs carry no query tokens');
    assert.ok(inv.responseBytes > 0 && inv.responsesWithSize > 0);
    const summary = result.summary.network;
    assert.equal(summary.totalRequests, inv.totalRequests);
    assert.equal(summary.thirdParty.requests, inv.thirdParty.requests);
    const terminal = terminalSummary(result);
    assert.match(terminal, /Network inventory \(first normal render per route/);
    assert.match(terminal, /Third-party: \d+ request\(s\) from \d+ domain\(s\)/);
    assert.match(terminal, /Top domains:/);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv-v15-'));
    const { jsonPath, htmlPath } = writeReport(result, dir);
    const evidence = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    assert.equal(evidence.networkInventory[0].totalRequests, inv.totalRequests);
    assert.equal(evidence.summary.network.thirdParty.requests, inv.thirdParty.requests);
    const html = fs.readFileSync(htmlPath, 'utf8');
    assert.match(html, /<h2>Network inventory<\/h2>/);
    assert.match(html, /Requests by type/);
    assert.match(html, /Requests by domain/);
    assert.ok(!html.includes('secret123'), 'report carries no query tokens');
    // MCP security-summary surfaces the inventory from evidence.
    const mcp = mcpSecuritySummary({ evidencePath: jsonPath });
    assert.ok(mcp.networkInventory && mcp.network, 'MCP summary returns network inventory');
    assert.equal(mcp.network.totalRequests, inv.totalRequests);
  } finally {
    await net.close();
  }
});

// ---------- 3. CLI / MCP / Action / init surfaces ----------

test('CLI --reduced-motion: labelled evidence, network inventory, warn gate', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv-v15-cli-'));
  const args = [
    'check', `${server.baseUrl}/broken-reduced-motion.html`,
    '--reduced-motion', '--viewport', 'phone:390x844', '--theme', 'light',
    '--no-screenshots', '--out', dir,
  ];
  const { stdout } = await execFileAsync(process.execPath, [cli, ...args], { timeout: 300000 });
  assert.match(stdout, /plus reduced-motion renders/);
  assert.match(stdout, /Network inventory/);
  assert.match(stdout, /\[warn\] reduced-motion .*reduced motion\)/);
  const evidence = JSON.parse(fs.readFileSync(path.join(dir, 'evidence.json'), 'utf8'));
  assert.equal(evidence.version, '3.5.0');
  assert.ok(evidence.renders.some((r) => r.reducedMotion === true));
  assert.ok(evidence.findings.some((f) => f.check === 'reduced-motion' && f.reducedMotion));
  assert.ok(evidence.networkInventory.length === 1);
  assert.ok(evidence.summary.network.totalRequests >= 1);
  await assert.rejects(
    execFileAsync(process.execPath, [cli, ...args, '--fail-on', 'warn'], { timeout: 300000 }),
    (err) => err.code === 1,
    '--fail-on warn gates on reduced-motion warnings'
  );
  const { stdout: help } = await execFileAsync(process.execPath, [cli, 'check', '--help'], { timeout: 300000 });
  assert.match(help, /--reduced-motion/);
  assert.match(help, /Checks \(28\)/);
  assert.match(help, /network inventory/);
});

test('MCP: reducedMotion argument, network inventory in check result', async () => {
  const list = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const check = list.result.tools.find((t) => t.name === 'shotverdict_check');
  assert.ok(check.inputSchema.properties.reducedMotion, 'reducedMotion in tool schema');
  assert.match(check.description, /reducedMotion/);
  const response = await handleMcpMessage({
    jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: {
      name: 'shotverdict_check',
      arguments: {
        url: `${server.baseUrl}/clean-reduced-motion.html`,
        viewports: ['phone:390x844'], themes: ['light'],
        reducedMotion: true, screenshots: false,
        outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sv-v15-mcp-')),
      },
    },
  });
  const payload = response.result.structuredContent;
  assert.equal(payload.verdict, 'pass', JSON.stringify(payload.findings));
  assert.ok(payload.networkInventory.length === 1);
  assert.ok(payload.network.totalRequests >= 1);
  assert.equal(payload.summary.network.totalRequests, payload.network.totalRequests);
});

test('init scaffolds reducedMotion; action.yml input, outputs and network summary', () => {
  const config = JSON.parse(initConfig('http://localhost:3000'));
  assert.equal(config.reducedMotion, false);
  assert.match(initWorkflow('http://localhost:3000'), /# reduced-motion: 'true'/);
  assert.match(initWorkflow('http://localhost:3000'), /hidecard\/shotverdict@v3\.5\.0/);
  const action = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');
  assert.match(action, /^ {2}reduced-motion:$/m);
  assert.match(action, /--reduced-motion/);
  assert.match(action, /^ {2}network-requests:$/m);
  assert.match(action, /^ {2}third-party-requests:$/m);
  assert.match(action, /Network inventory \(first normal render per route\)/);
  assert.match(action, /network-requests=\$\{networkRequests\}/);
});

// ---------- 4. Next.js example (issue #13) ----------

test('examples/nextjs: runnable config, workflow and README', () => {
  const dir = path.join(root, 'examples', 'nextjs');
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'shotverdict.config.json'), 'utf8'));
  const resolved = resolveOptions(undefined, config);
  assert.deepEqual(resolved.targets, [
    'http://localhost:3000/',
    'http://localhost:3000/pricing',
    'http://localhost:3000/docs',
  ]);
  assert.equal(resolved.reducedMotion, true);
  assert.equal(config.severityOverrides['reduced-motion'], 'error');
  assert.equal(config.severityOverrides['focus-visible'], 'error');
  assert.ok(config.ignoreSelectors.includes('nextjs-portal'));
  assert.ok(config.security.sensitiveRoutes.includes('/account'));
  const workflow = fs.readFileSync(path.join(dir, 'github-workflow.yml'), 'utf8');
  assert.match(workflow, /uses: hidecard\/shotverdict@v3\.5\.0/);
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /npm run start/);
  assert.match(workflow, /curl -sf http:\/\/localhost:3000\//, 'waits for Next.js');
  assert.match(workflow, /reduced-motion: 'true'/);
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
  assert.match(readme, /next\.config\.js/);
  assert.match(readme, /--write-baseline/);
  assert.match(readme, /motion-safe/);
  assert.match(readme, /network inventory/i);
  // Schema + generic example know the new key/check.
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  assert.equal(schema.properties.reducedMotion.type, 'boolean');
  assert.ok(schema.properties.severityOverrides.propertyNames.enum.includes('reduced-motion'));
  const example = JSON.parse(
    fs.readFileSync(path.join(root, 'examples', 'shotverdict.config.example.json'), 'utf8'));
  assert.equal(example.reducedMotion, true);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.files.includes('examples'), 'examples ship in the npm package');
});

// ---------- 5. version + docs surfaces ----------

test('v1.5.0 documented: README, docs EN+MM, skill, changelog, 27 checks', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(pkg.version, '3.5.0');
  assert.equal(lock.version, '3.5.0');
  assert.equal(lock.packages[''].version, '3.5.0');
  const { stdout } = await execFileAsync(process.execPath, [cli, '--version'], { timeout: 300000 });
  assert.equal(stdout.trim(), 'shotverdict 3.5.0');
  const surfaces = {
    readme: fs.readFileSync(path.join(root, 'README.md'), 'utf8'),
    docs: fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n'),
    skill: fs.readFileSync(path.join(root, 'skills', 'shotverdict', 'SKILL.md'), 'utf8'),
    changelog: fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'),
  };
  for (const [name, text] of Object.entries(surfaces)) {
    assert.ok(text.includes('1.5.0'), `${name} mentions 1.5.0`);
    assert.ok(text.includes('reduced-motion') || text.includes('reducedMotion'),
      `${name} mentions reduced motion`);
    assert.match(text, /network inventory/i, `${name} mentions network inventory`);
    assert.ok(text.includes('examples/nextjs'), `${name} mentions the Next.js example`);
  }
  assert.match(surfaces.readme, /28 checks in total/);
  assert.match(surfaces.readme, /New in v1\.5\.0/);
  assert.match(surfaces.docs, /The 28 checks/);
  assert.match(surfaces.docs, /စစ်ဆေးမှု ၂၈ မျိုး/, 'docs MM check count is 28');
  assert.match(surfaces.docs, /v1\.5\.0 အသစ်များ/, 'docs MM has the v1.5.0 notes');
  assert.match(surfaces.docs, /id="check-reduced-motion"/);
  assert.match(surfaces.docs, /id="check-reduced-motion"/);
  assert.match(surfaces.skill, /28 checks in total/);
  assert.match(surfaces.changelog, /## v1\.5\.0/);
  assert.match(surfaces.changelog, /issue #10/);
  assert.match(surfaces.changelog, /issue #11/);
  assert.match(surfaces.changelog, /issue #13/);
});
