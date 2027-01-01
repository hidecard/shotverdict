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
  applySecurityProfile,
  assertUrlAllowed,
  buildSarif,
  checkCookies,
  checkResponseHeaders,
  matchesSensitiveRoute,
  networkBlockReason,
  nonPublicHostReason,
  parseIgnoreRules,
  profileSeverity,
  resolveNetworkPolicy,
  resolveOptions,
  runChecks,
  runInit,
  terminalSummary,
} from '../dist/index.js';
import { PHONE } from './helpers.mjs';

const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');

const PAGE =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Account</title></head><body><main>' +
  '<h1>Account page</h1><p>Private account details with enough text to be checked normally.</p>' +
  '<script src="https://cdn.example.com/lib.js"></script>' +
  '<link rel="stylesheet" href="https://cdn.example.com/site.css" integrity="sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==" crossorigin="anonymous">' +
  '<img src="https://images.example.com/hero.png" width="200" height="100" alt="Hero">' +
  '<button type="button" style="min-height:48px;padding:10px 22px">Save changes</button>' +
  '</main></body></html>';

let server;
let baseUrl;
before(async () => {
  server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    const headers = { 'Content-Type': 'text/html; charset=utf-8' };
    if (urlPath === '/account') headers['Cache-Control'] = 'public, max-age=3600';
    if (urlPath === '/account-safe') headers['Cache-Control'] = 'no-store';
    res.writeHead(200, headers);
    res.end(PAGE);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

// ---------- 1. SSRF / network policy ----------

test('network policy: metadata always blocked, public-only blocks private, allowedHosts exempts', () => {
  const allowPrivate = resolveNetworkPolicy({});
  assert.equal(allowPrivate.name, 'allow-private', 'default is allow-private for local dev');
  assert.match(networkBlockReason('http://169.254.169.254/latest/meta-data/', allowPrivate), /metadata/);
  assert.match(networkBlockReason('http://metadata.google.internal/computeMetadata/v1/', allowPrivate), /metadata/);
  assert.equal(networkBlockReason('http://localhost:3000/', allowPrivate), null);
  assert.equal(networkBlockReason('http://127.0.0.1:3000/', allowPrivate), null);

  const publicOnly = resolveNetworkPolicy({ network: { allowPrivateAddresses: false } });
  assert.equal(publicOnly.name, 'public-only');
  for (const url of [
    'http://localhost:3000/',
    'http://127.0.0.1/',
    'http://2130706433/', // decimal 127.0.0.1, normalized by URL parser
    'http://10.0.0.5/',
    'http://172.16.1.1/',
    'http://192.168.1.1/',
    'http://169.254.10.10/',
    'http://[::1]/',
    'http://[fe80::1]/',
    'http://[fd00::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://printer.local/',
    'http://db.internal/',
  ]) {
    assert.ok(networkBlockReason(url, publicOnly), `${url} blocked in public-only`);
  }
  assert.equal(networkBlockReason('https://example.com/', publicOnly), null);
  assert.equal(networkBlockReason('https://8.8.8.8/', publicOnly), null);

  const exempt = resolveNetworkPolicy({
    network: { allowPrivateAddresses: false, allowedHosts: ['localhost', '169.254.169.254'] },
  });
  assert.equal(networkBlockReason('http://localhost:3000/', exempt), null, 'explicit allow exempts public-only');
  assert.equal(networkBlockReason('http://169.254.169.254/', exempt), null, 'explicit allow exempts metadata');

  const blocked = resolveNetworkPolicy({ network: { blockedHosts: ['*.evil.example.com', 'example.com'] } });
  assert.ok(networkBlockReason('https://x.evil.example.com/', blocked));
  assert.ok(networkBlockReason('https://example.com/', blocked));
  assert.equal(networkBlockReason('https://other.example.com/', blocked), null);

  assert.throws(() => assertUrlAllowed('http://127.0.0.1/', publicOnly), /public-only/);
  assert.ok(nonPublicHostReason('192.168.0.1'));
  assert.equal(nonPublicHostReason('example.com'), null);
});

test('runChecks refuses a metadata target before launching; CLI public-only exits 2', async () => {
  await assert.rejects(
    runChecks({ targets: ['http://169.254.169.254/'], viewports: [PHONE], themes: ['light'] }),
    /metadata/
  );
  const run = await execFileAsync(process.execPath, [
    cli, 'check', 'http://127.0.0.1:9/', '--network-policy', 'public-only',
  ], { timeout: 300000 }).catch((err) => err);
  assert.equal(run.code, 2);
  assert.match(run.stderr, /public-only/);
});

// ---------- 3. profiles ----------

test('profiles map severities: relaxed info/HSTS off, strict headers error, owasp strict+', () => {
  const headers = checkResponseHeaders('https://example.com/', {});
  const relaxed = applySecurityProfile(headers, 'relaxed');
  assert.ok(relaxed.every((f) => f.severity === 'info'));
  assert.ok(!relaxed.some((f) => f.measured.header === 'strict-transport-security'), 'relaxed turns HSTS off');

  const strict = applySecurityProfile(headers, 'strict');
  assert.ok(strict.every((f) => f.severity === 'error'), 'strict: headers error');

  const balanced = applySecurityProfile(headers, 'balanced');
  assert.ok(balanced.every((f) => f.severity === 'warn'));

  const inline = {
    check: 'inline-script', severity: 'warn', selector: '#x', message: 'm',
    measured: {}, fixHint: 'f', confidence: 'high', source: 'rendered-dom',
  };
  assert.equal(profileSeverity(inline, 'relaxed'), 'info');
  assert.equal(profileSeverity(inline, 'strict'), 'warn');
  assert.equal(profileSeverity(inline, 'owasp-baseline'), 'error', 'owasp = strict + more');

  const form = { ...inline, check: 'insecure-form', severity: 'error' };
  assert.equal(profileSeverity(form, 'relaxed'), 'error', 'live defects stay error in relaxed');
});

test('owasp-baseline flags weak values balanced accepts', () => {
  const weak = {
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'unsafe-url',
    'X-Frame-Options': 'SAMEORIGIN',
    'Strict-Transport-Security': 'max-age=86400',
    'Permissions-Policy': 'camera=()',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Cross-Origin-Resource-Policy': 'same-site',
  };
  assert.deepEqual(checkResponseHeaders('https://example.com/', weak), [], 'balanced accepts');
  const owasp = checkResponseHeaders('https://example.com/', weak, { profile: 'owasp-baseline' });
  assert.deepEqual(
    owasp.map((f) => f.measured.kind).sort(),
    ['weak', 'weak-csp', 'weak-hsts', 'weak-referrer-policy']
  );
  const cookie = checkCookies('https://example.com/', ['s=v; Secure; HttpOnly; SameSite=None']);
  assert.deepEqual(cookie, [], 'balanced accepts SameSite=None with Secure');
  const owaspCookie = checkCookies('https://example.com/', ['s=v; Secure; HttpOnly; SameSite=None'], {
    profile: 'owasp-baseline',
  });
  assert.equal(owaspCookie.length, 1);
});

// ---------- 6. new checks (pure) ----------

test('permissions-policy broad grants, coop/corp weak values, cache-control sensitive routes', () => {
  const broad = checkResponseHeaders('https://example.com/', {
    'Permissions-Policy': 'camera=*, microphone=(self "https://meet.example.com"), geolocation=*, payment=(self), usb=*',
    'Cross-Origin-Opener-Policy': 'unsafe-none',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  }).filter((f) => ['permissions-policy', 'coop', 'corp'].includes(f.check));
  assert.equal(broad.length, 3);
  const pp = broad.find((f) => f.check === 'permissions-policy');
  assert.equal(pp.measured.kind, 'broad');
  assert.equal(pp.measured.features, 'camera, geolocation, usb');
  assert.equal(profileSeverity(pp, 'relaxed'), 'warn', 'broad grant stays warn in relaxed');

  assert.equal(matchesSensitiveRoute('/account/settings', ['/account']), '/account');
  assert.equal(matchesSensitiveRoute('/admin/users', ['/admin/*']), '/admin/*');
  assert.equal(matchesSensitiveRoute('/shop/checkout/pay', ['*checkout*']), '*checkout*');
  assert.equal(matchesSensitiveRoute('/pricing', ['/account']), undefined);

  const sensitive = checkResponseHeaders('https://example.com/account', {}, {
    sensitiveRoutes: ['/account'],
  }).filter((f) => f.check === 'cache-control');
  assert.equal(sensitive.length, 1);
  assert.match(sensitive[0].message, /no Cache-Control/);
  const safe = checkResponseHeaders(
    'https://example.com/account',
    { 'Cache-Control': 'no-store' },
    { sensitiveRoutes: ['/account'] }
  ).filter((f) => f.check === 'cache-control');
  assert.deepEqual(safe, []);
  const notSensitive = checkResponseHeaders('https://example.com/pricing', {}, {
    sensitiveRoutes: ['/account'],
  }).filter((f) => f.check === 'cache-control');
  assert.deepEqual(notSensitive, [], 'cache-control only on configured sensitive routes');
});

// ---------- 5. ignore rules ----------

test('ignore rules require a reason; config resolution validates profile/network/ignore', () => {
  assert.throws(() => parseIgnoreRules([{ check: 'sri', selector: '#x' }]), /"reason" is required/);
  assert.throws(() => parseIgnoreRules([{ check: 'sri', selector: '#x', reason: '  ' }]), /reason/);
  assert.deepEqual(parseIgnoreRules([{ check: 'sri', selector: '#x', reason: 'vendor' }]), [
    { check: 'sri', selector: '#x', reason: 'vendor' },
  ]);
  assert.throws(
    () => resolveOptions('http://localhost:3000', { ignore: [{ check: 'sri', selector: '#x' }] }),
    /reason/
  );
  assert.throws(
    () => resolveOptions('http://localhost:3000', { security: { profile: 'paranoid' } }),
    /security\.profile/
  );
  const options = resolveOptions('http://localhost:3000', {
    security: { profile: 'strict', sensitiveRoutes: ['/account'] },
    network: { allowPrivateAddresses: false },
    ignore: [{ check: 'sri', selector: '#x', reason: 'vendor' }],
  });
  assert.equal(options.securityProfile, 'strict');
  assert.deepEqual(options.sensitiveRoutes, ['/account']);
  assert.equal(options.networkPolicy.name, 'public-only');
  assert.equal(options.ignoreRules.length, 1);
  const cliWins = resolveOptions('http://localhost:3000', { security: { profile: 'strict' } }, {
    securityProfile: 'relaxed',
    networkPolicy: 'allow-private',
  });
  assert.equal(cliWins.securityProfile, 'relaxed');
  assert.equal(cliWins.networkPolicy.name, 'allow-private');
});

// ---------- 4+6+7. integration: sri, cache, inventory, security-only, ignore ----------

test('security-only run: sri + cache-control + inventory + summary, one render, no layout checks', async () => {
  const result = await runChecks({
    targets: [`${baseUrl}/account`],
    viewports: [PHONE, { name: 'desktop', width: 1280, height: 800 }],
    themes: ['light', 'dark'],
    securityOnly: true,
    sensitiveRoutes: ['/account'],
  });
  assert.equal(result.renders.length, 1, 'security-only renders once per route');
  assert.equal(result.securityOnly, true);
  const checks = result.findings.map((f) => f.check);
  assert.ok(checks.includes('sri'), 'external script without integrity flagged');
  assert.ok(checks.includes('cache-control'), 'sensitive route without no-store flagged');
  assert.ok(!checks.some((c) => ['horizontal-overflow', 'contrast', 'focus-visible', 'console-error'].includes(c)),
    'no layout/focus/console checks in security-only');
  const sri = result.findings.find((f) => f.check === 'sri');
  assert.equal(sri.measured.origin, 'https://cdn.example.com');
  assert.ok(result.findings.every((f) => f.confidence && f.source), 'confidence+source on findings');
  assert.equal(result.summary.security.total, result.findings.length);
  assert.equal(result.summary.ignored, 0);
  // Inventory: cdn script + stylesheet + image = 3 resources, 2 origins.
  assert.equal(result.summary.externalResources.total, 3);
  assert.equal(result.summary.externalResources.origins, 2);
  const inventory = result.externalResources[0].resources;
  assert.ok(inventory.find((r) => r.element === 'link').integrity, 'stylesheet carries SRI');
  assert.ok(!inventory.find((r) => r.element === 'script').integrity);

  const terminal = terminalSummary(result);
  assert.match(terminal, /Security \(passive, profile balanced, security-only/);
  assert.match(terminal, /External resources: 3 cross-origin/);
  assert.match(terminal, /external script https:\/\/cdn\.example\.com\/lib\.js/);
});

test('ignore rules suppress per-finding and the ignored count is reported', async () => {
  const first = await runChecks({
    targets: [`${baseUrl}/account`],
    viewports: [PHONE],
    themes: ['light'],
    securityOnly: true,
    sensitiveRoutes: ['/account'],
  });
  const sri = first.findings.find((f) => f.check === 'sri');
  const second = await runChecks({
    targets: [`${baseUrl}/account`],
    viewports: [PHONE],
    themes: ['light'],
    securityOnly: true,
    sensitiveRoutes: ['/account'],
    ignoreRules: [{ check: 'sri', selector: sri.selector, reason: 'CDN file pinned by vendor contract' }],
  });
  assert.ok(!second.findings.some((f) => f.check === 'sri'));
  assert.equal(second.summary.ignored, 1);
  assert.match(terminalSummary(second), /Ignored: 1 finding\(s\) suppressed/);
  await assert.rejects(
    runChecks({
      targets: [`${baseUrl}/account`],
      viewports: [PHONE],
      themes: ['light'],
      ignoreRules: [{ check: 'sri', selector: '#x', reason: '' }],
    }),
    /reason/
  );
});

test('strict profile through the runner makes header findings errors; overrides still win', async () => {
  const strict = await runChecks({
    targets: [`${baseUrl}/account-safe`],
    viewports: [PHONE],
    themes: ['light'],
    securityOnly: true,
    securityProfile: 'strict',
    sensitiveRoutes: ['/account'],
  });
  assert.ok(strict.findings.length > 0);
  assert.ok(strict.findings.every((f) => f.severity === 'error'));
  assert.ok(!strict.findings.some((f) => f.check === 'cache-control'), 'no-store passes');

  const overridden = await runChecks({
    targets: [`${baseUrl}/account-safe`],
    viewports: [PHONE],
    themes: ['light'],
    securityOnly: true,
    securityProfile: 'strict',
    severityOverrides: { 'security-header': 'info', coop: 'off' },
  });
  assert.ok(overridden.findings.filter((f) => f.check === 'security-header').every((f) => f.severity === 'info'));
  assert.ok(!overridden.findings.some((f) => f.check === 'coop'));
});

// ---------- 4. SARIF confidence/source ----------

test('SARIF carries confidence/source properties and new security rules', () => {
  const finding = {
    id: 'f1', check: 'sri', severity: 'warn', selector: '#cdn',
    message: 'no integrity', measured: { origin: 'https://cdn.example.com' },
    fixHint: 'add integrity', confidence: 'high', source: 'rendered-dom',
    route: 'https://example.com/', viewport: PHONE, theme: 'light',
  };
  const sarif = buildSarif({
    target: 'https://example.com/', browser: 'chromium',
    securityProfile: 'strict', securityOnly: true, networkPolicy: 'public-only',
    externalResources: [{ route: 'https://example.com/', resources: [] }],
    generatedAt: new Date().toISOString(), renders: [], findings: [finding],
    summary: { routes: 1, renders: 1, errors: 0, warnings: 1, infos: 0, incomplete: 0, byCheck: { sri: 1 }, ignored: 2, security: { errors: 0, warnings: 1, infos: 0, total: 1 } },
  });
  const run = sarif.runs[0];
  assert.equal(run.results[0].properties.confidence, 'high');
  assert.equal(run.results[0].properties.source, 'rendered-dom');
  assert.ok(run.tool.driver.rules[0].properties.tags.includes('security'));
  assert.equal(run.invocations[0].properties.securityProfile, 'strict');
  assert.equal(run.invocations[0].properties.ignored, 2);
});

// ---------- 8. init + schema ----------

test('init generates config+workflow+gitignore, never overwrites without --force', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-init-'));
  try {
    const first = runInit(dir, { url: 'http://localhost:4000' });
    assert.deepEqual(first.written.sort(), ['.gitignore', '.github/workflows/shotverdict.yml', 'shotverdict.config.json'].sort());
    const config = JSON.parse(fs.readFileSync(path.join(dir, 'shotverdict.config.json'), 'utf8'));
    assert.match(config.$schema, /shotverdict\.config\.schema\.json$/);
    assert.equal(config.baseUrl, 'http://localhost:4000');
    assert.equal(config.security.profile, 'balanced');
    assert.ok(config.ignore[0].reason.length > 10, 'ignore example shows the required reason');
    const workflow = fs.readFileSync(path.join(dir, '.github/workflows/shotverdict.yml'), 'utf8');
    assert.match(workflow, /hidecard\/shotverdict@v3\.0\.0/);
    assert.match(workflow, /security-profile: balanced/);
    assert.match(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), /shotverdict-report\//);

    const second = runInit(dir, { url: 'http://localhost:9999' });
    assert.equal(second.written.length, 0, 'second init overwrites nothing');
    assert.equal(second.skipped.length, 3);
    const forced = runInit(dir, { url: 'http://localhost:9999', force: true });
    assert.ok(forced.written.includes('shotverdict.config.json'));
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(dir, 'shotverdict.config.json'), 'utf8')).baseUrl,
      'http://localhost:9999'
    );

    // CLI surface in a fresh dir.
    const cliDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-init-cli-'));
    const { stdout } = await execFileAsync(process.execPath, [cli, 'init', 'http://localhost:3000'], { cwd: cliDir, timeout: 300000 });
    assert.match(stdout, /Wrote shotverdict\.config\.json/);
    assert.ok(fs.existsSync(path.join(cliDir, '.github/workflows/shotverdict.yml')));
    fs.rmSync(cliDir, { recursive: true, force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('config JSON schema exists, example config references it and covers the new keys', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  for (const key of ['security', 'securityOnly', 'network', 'networkPolicy', 'ignore']) {
    assert.ok(schema.properties[key], `schema covers ${key}`);
  }
  assert.deepEqual(schema.properties.security.properties.profile.enum, [
    'relaxed', 'balanced', 'strict', 'owasp-baseline',
  ]);
  assert.deepEqual(schema.properties.ignore.items.required, ['check', 'selector', 'reason']);
  const example = JSON.parse(
    fs.readFileSync(path.join(root, 'examples/shotverdict.config.example.json'), 'utf8')
  );
  assert.match(example.$schema, /shotverdict\.config\.schema\.json$/);
  assert.equal(example.security.profile, 'balanced');
  assert.ok(example.ignore[0].reason);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.files.includes('shotverdict.config.schema.json'), 'schema ships in the npm package');
});

// ---------- 2. scope docs on every surface ----------

test('v1.5.0 scope + profiles + network policy documented EN/MM, README, skill, changelog', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const docs = fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
  const skill = fs.readFileSync(path.join(root, 'skills/shotverdict/SKILL.md'), 'utf8');
  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  for (const [name, text] of [['README', readme], ['docs', docs], ['skill', skill]]) {
    assert.ok(text.includes('1.5.0'), `${name} mentions 1.5.0`);
    for (const token of [
      'permissions-policy', 'coop', 'corp', 'sri', 'cache-control',
      'owasp-baseline', '--security-only', '--network-policy', 'public-only',
      '169.254.169.254', 'metadata.google.internal',
    ]) {
      assert.ok(text.includes(token), `${name} documents ${token}`);
    }
    assert.match(text, /not a penetration test|not a pentest/i, `${name} states passive scope`);
  }
  assert.match(readme, /28 checks in total/);
  assert.match(docs, /The 28 checks/);
  assert.match(docs, /စစ်ဆေးမှု ၂၈ မျိုး/);
  assert.match(skill, /28 checks in total/);
  assert.match(changelog, /## v1\.3\.0/);
  // DNS-rebinding limit is documented, not hidden.
  assert.match(readme, /DNS rebinding/i);
  assert.match(docs, /DNS rebinding/i);
});
