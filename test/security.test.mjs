import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';
import {
  buildSarif,
  checkCookies,
  checkResponseHeaders,
  runChecks,
  securityProbe,
} from '../dist/index.js';
import { DESKTOP, PHONE } from './helpers.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = path.join(root, 'fixtures');

const SECURE_HEADERS = {
  // unsafe-inline because the fixtures carry inline style/script;
  // the check judges header presence, not CSP strictness.
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

// Local server serving the security fixtures with controlled headers:
//  /broken-security.html       no security headers, insecure cookie
//  /clean-security.html        full security headers, flagged cookie
//  /weak-headers.html          clean page, weak/report-only header values
//  /story/iframe.html?id=...   same document path, no headers (dedupe)
let server;
let baseUrl;
before(async () => {
  server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/broken-security.html' || urlPath === '/clean-security.html') {
      const headers = { 'Content-Type': 'text/html; charset=utf-8' };
      if (urlPath.startsWith('/clean')) {
        Object.assign(headers, SECURE_HEADERS);
        headers['Set-Cookie'] = 'session=abc; Secure; HttpOnly; SameSite=Lax; Path=/';
      } else {
        headers['Set-Cookie'] = 'session=abc; Path=/';
      }
      res.writeHead(200, headers);
      res.end(fs.readFileSync(path.join(fixturesDir, urlPath.slice(1))));
      return;
    }
    if (urlPath === '/weak-headers.html') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy-Report-Only': "default-src 'self'",
        'X-Content-Type-Options': 'sniff-please',
        'X-Frame-Options': 'ALLOWALL',
        // no Referrer-Policy
      });
      res.end(fs.readFileSync(path.join(fixturesDir, 'clean-security.html')));
      return;
    }
    if (urlPath === '/story/iframe.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Story</title></head>' +
          '<body><main><h1>Story</h1><p>A small story page with enough text to be checked normally.</p>' +
          '<button type="button" style="min-height:48px;padding:10px 22px">Story action</button></main></body></html>'
      );
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const SECURITY = [
  'security-header',
  'mixed-content',
  'insecure-form',
  'unsafe-target-blank',
  'inline-script',
  'insecure-cookie',
  'permissions-policy',
  'coop',
  'corp',
  'sri',
  'cache-control',
];
const securityFindings = (result) => result.findings.filter((f) => SECURITY.includes(f.check));

// ---------- pure header / cookie checks ----------

test('checkResponseHeaders: https with no headers warns on all eight, warn severity', () => {
  const findings = checkResponseHeaders('https://example.com/', {});
  assert.deepEqual(
    findings.map((f) => f.measured.header),
    [
      'content-security-policy',
      'x-content-type-options',
      'referrer-policy',
      'x-frame-options',
      'strict-transport-security',
      'permissions-policy',
      'cross-origin-opener-policy',
      'cross-origin-resource-policy',
    ]
  );
  assert.ok(findings.every((f) => f.severity === 'warn'));
  assert.ok(findings.every((f) => f.selector === 'response header: ' + f.measured.header));
  assert.ok(findings.every((f) => f.confidence === 'high' && f.source === 'response-header'));
  assert.ok(findings.every((f) => f.fixHint && f.measured.present === 'missing'));
});

test('checkResponseHeaders: http skips HSTS; full headers are silent; frame-ancestors alone passes framing', () => {
  const httpFindings = checkResponseHeaders('http://example.com/', {});
  assert.ok(!httpFindings.some((f) => f.measured.header === 'strict-transport-security'));
  assert.equal(httpFindings.length, 7);

  assert.deepEqual(checkResponseHeaders('https://example.com/', SECURE_HEADERS), []);

  const frameAncestorsOnly = { ...SECURE_HEADERS };
  delete frameAncestorsOnly['X-Frame-Options'];
  assert.deepEqual(checkResponseHeaders('https://example.com/', frameAncestorsOnly), []);

  // Non-web schemes are not judged.
  assert.deepEqual(checkResponseHeaders('file:///tmp/page.html', {}), []);
});

test('checkResponseHeaders: weak values count as not protecting', () => {
  const findings = checkResponseHeaders('https://example.com/', {
    'Content-Security-Policy-Report-Only': "default-src 'self'",
    'X-Content-Type-Options': 'sniff-please',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'ALLOWALL',
    'Strict-Transport-Security': 'max-age=0',
  });
  assert.deepEqual(
    findings.map((f) => f.measured.header),
    [
      'content-security-policy',
      'x-content-type-options',
      'x-frame-options',
      'strict-transport-security',
      'permissions-policy',
      'cross-origin-opener-policy',
      'cross-origin-resource-policy',
    ]
  );
  assert.match(findings[0].message, /Report-Only/);
});

test('checkCookies: https only, one finding per cookie, value never reported', () => {
  assert.deepEqual(checkCookies('http://example.com/', ['session=secret; Path=/']), []);
  assert.deepEqual(
    checkCookies('https://example.com/', ['session=secret; Secure; HttpOnly; SameSite=Lax']),
    []
  );
  const findings = checkCookies('https://example.com/', [
    'session=topsecretvalue; Path=/',
    'prefs=dark; Secure; SameSite=Lax',
  ]);
  assert.equal(findings.length, 2);
  assert.equal(findings[0].check, 'insecure-cookie');
  assert.equal(findings[0].severity, 'warn');
  assert.equal(findings[0].selector, 'set-cookie: session');
  assert.equal(findings[0].measured.missing, 'Secure, HttpOnly, SameSite');
  assert.equal(findings[1].measured.missing, 'HttpOnly');
  assert.ok(!JSON.stringify(findings).includes('topsecretvalue'), 'cookie value never in findings');
});

// ---------- integration: local server serving headers ----------

test('broken security fixture: every DOM check fires once per route across 4 renders', async () => {
  const result = await runChecks({
    targets: [`${baseUrl}/broken-security.html`],
    viewports: [PHONE, DESKTOP],
    themes: ['light', 'dark'],
  });
  assert.equal(result.renders.length, 4);
  const sec = securityFindings(result);
  const byCheck = {};
  for (const f of sec) byCheck[f.check] = (byCheck[f.check] || 0) + 1;
  // Once per route, not once per render: header warnings x4 headers
  // (http: no HSTS) + permissions-policy/coop/corp, 2 insecure forms,
  // 1 blank target, 2 inline scripts, 2 SRI (external http script +
  // stylesheet without integrity). Mixed content + cookie flags are
  // https-only, so silent here.
  assert.deepEqual(byCheck, {
    'security-header': 4,
    'permissions-policy': 1,
    coop: 1,
    corp: 1,
    sri: 2,
    'insecure-form': 2,
    'unsafe-target-blank': 1,
    'inline-script': 2,
  });
  assert.ok(sec.every((f) => f.viewport.name === 'phone' && f.theme === 'light'),
    'security findings attach to the first render only');
  assert.equal(sec.filter((f) => f.severity === 'error').length, 2, 'insecure forms are errors');
  assert.ok(sec.filter((f) => f.check === 'security-header').every((f) => f.severity === 'warn'));
  const selectors = sec.map((f) => f.selector);
  for (const expected of ['#pw-get', '#pw-http', '#blank-link', '#inline-btn', '#js-link']) {
    assert.ok(selectors.includes(expected), `selector ${expected} in ${selectors.join(', ')}`);
  }
  for (const f of sec) {
    assert.ok(f.measured && Object.keys(f.measured).length > 0 && f.fixHint);
  }
});

test('clean security fixture with secure headers stays silent across the 4-render matrix', async () => {
  const result = await runChecks({
    targets: [`${baseUrl}/clean-security.html`],
    viewports: [PHONE, DESKTOP],
    themes: ['light', 'dark'],
  });
  assert.deepEqual(
    result.findings.map((f) => `${f.check} ${f.selector}: ${f.message}`),
    []
  );
});

test('weak header values warn once; severityOverrides can raise and disable security checks', async () => {
  const weak = await runChecks({
    targets: [`${baseUrl}/weak-headers.html`],
    viewports: [PHONE],
    themes: ['light'],
  });
  const headers = weak.findings.filter((f) => f.check === 'security-header');
  assert.deepEqual(
    headers.map((f) => f.measured.header).sort(),
    ['content-security-policy', 'referrer-policy', 'x-content-type-options', 'x-frame-options']
  );

  const raised = await runChecks({
    targets: [`${baseUrl}/broken-security.html`],
    viewports: [PHONE],
    themes: ['light'],
    severityOverrides: { 'security-header': 'error', 'inline-script': 'off', 'unsafe-target-blank': 'off' },
  });
  const sec = securityFindings(raised);
  assert.ok(sec.filter((f) => f.check === 'security-header').every((f) => f.severity === 'error'));
  assert.ok(!sec.some((f) => f.check === 'inline-script' || f.check === 'unsafe-target-blank'));
});

test('header findings dedupe across routes sharing a document path (Storybook iframes)', async () => {
  const result = await runChecks({
    targets: [
      { url: `${baseUrl}/story/iframe.html?id=button--primary`, name: 'Button / Primary', story: true },
      { url: `${baseUrl}/story/iframe.html?id=card--clean`, name: 'Card / Clean', story: true },
      { url: `${baseUrl}/story/iframe.html?id=wide--broken`, name: 'Wide / Broken', story: true },
    ],
    viewports: [PHONE],
    themes: ['light'],
  });
  const headers = result.findings.filter((f) => f.check === 'security-header');
  assert.equal(headers.length, 4, 'same iframe document: headers reported once, not per story');
  assert.equal(headers[0].routeName, 'Button / Primary');
});

// ---------- https-only DOM rules via the probe ----------

test('securityProbe with https scheme: mixed content + form downgrade fire; clean https page silent', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`${baseUrl}/broken-security.html`, { waitUntil: 'load' });
    const broken = await page.evaluate(securityProbe, { ignoreSelectors: [], scheme: 'https' });
    const byCheck = {};
    for (const f of broken) byCheck[f.check] = (byCheck[f.check] || 0) + 1;
    assert.equal(byCheck['mixed-content'], 4, 'stylesheet link, img, iframe and script over http');
    assert.equal(byCheck['insecure-form'], 2);
    assert.ok(broken.filter((f) => f.check === 'mixed-content').every((f) => f.severity === 'error'));
    const mixedSelectors = broken.filter((f) => f.check === 'mixed-content').map((f) => f.selector);
    for (const expected of ['#mixed-style', '#mixed-img', '#mixed-frame']) {
      assert.ok(mixedSelectors.includes(expected), `${expected} in ${mixedSelectors.join(', ')}`);
    }
    const pwHttp = broken.find((f) => f.selector === '#pw-http');
    assert.match(pwHttp.message, /posts over http from an https page/);

    // ignoreSelectors are honoured by the security probe too.
    const ignored = await page.evaluate(securityProbe, {
      ignoreSelectors: ['#mixed-img', '#mixed-frame', '#mixed-style', 'script'],
      scheme: 'https',
    });
    assert.ok(!ignored.some((f) => f.check === 'mixed-content'));

    await page.goto(`${baseUrl}/clean-security.html`, { waitUntil: 'load' });
    // Swap in the https-clean fixture markup (password form, https
    // subresources) without navigating to example.com.
    const httpsClean = fs.readFileSync(path.join(fixturesDir, 'clean-security-https.html'), 'utf8');
    await page.setContent(httpsClean, { waitUntil: 'load' });
    const clean = await page.evaluate(securityProbe, { ignoreSelectors: [], scheme: 'https' });
    assert.deepEqual(clean, []);
  } finally {
    await browser.close();
  }
});

// ---------- SARIF + version/docs surfaces ----------

test('SARIF carries security rules with levels and the security tag', () => {
  const finding = (check, severity) => ({
    id: 'f-' + check,
    check,
    severity,
    selector: 'response header: content-security-policy',
    message: 'missing',
    measured: { header: 'content-security-policy' },
    fixHint: 'send it',
    route: 'https://example.com/',
    viewport: PHONE,
    theme: 'light',
  });
  const sarif = buildSarif({
    target: 'https://example.com/',
    browser: 'chromium',
    generatedAt: new Date().toISOString(),
    renders: [],
    findings: [finding('security-header', 'warn'), finding('mixed-content', 'error')],
    summary: { routes: 1, renders: 1, errors: 1, warnings: 1, infos: 0, incomplete: 0, byCheck: {} },
  });
  const run = sarif.runs[0];
  const rules = Object.fromEntries(run.tool.driver.rules.map((r) => [r.id, r]));
  assert.equal(rules['security-header'].defaultConfiguration.level, 'warning');
  assert.equal(rules['mixed-content'].defaultConfiguration.level, 'error');
  assert.ok(rules['security-header'].properties.tags.includes('security'));
  assert.equal(run.tool.driver.version, '3.1.0');
});

test('version 1.5.0 and the security checks are documented on every surface', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.1.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.1.0');
  for (const file of ['README.md', 'docs/checks.html', 'skills/shotverdict/SKILL.md']) {
    const text = file === 'docs/checks.html' ? fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n') : fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(text.includes('1.5.0'), `${file} mentions 1.5.0`);
    assert.ok(!text.includes('1.0.0'), `${file} has no stale 1.0.0`);
    for (const check of SECURITY) {
      assert.ok(text.includes(check), `${file} documents ${check}`);
    }
  }
  const docs = fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
  assert.ok(docs.includes('The 28 checks'), 'docs EN check count is 28');
  assert.ok(docs.includes('စစ်ဆေးမှု ၂၈ မျိုး'), 'docs MM check count is 28');
  assert.ok(docs.includes('Layout/script စစ်ဆေးမှု ၁၄ မျိုး'), 'docs MM layout check count is 14');
});
