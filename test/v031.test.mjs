import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import { assessPageShape, parseProxy, resolveOptions, resolveProxy } from '../dist/index.js';
import { startFixtureServer } from './helpers.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');

let server;
before(async () => {
  server = await startFixtureServer();
});
after(async () => {
  await server.close();
});

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-v031-'));
}

function runCli(args, cwd) {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd: cwd || root, timeout: 300000 }, (err, stdout, stderr) => {
      resolve({ code: err ? err.code : 0, stdout, stderr });
    });
  });
}

const PHONE_LIGHT = ['--viewport', 'phone:390x844', '--theme', 'light', '--no-screenshots'];

// ---------- proxy parsing (unit, no live proxy) ----------

test('parseProxy: plain, credentialed, socks and scheme-less values', () => {
  assert.deepEqual(parseProxy('http://proxy.example:3128', '--proxy', {}), {
    server: 'http://proxy.example:3128',
    bypass: 'localhost,127.0.0.1',
  });
  const credentialed = parseProxy('http://alice:s3cret@proxy.example:3128', '--proxy', {});
  assert.equal(credentialed.server, 'http://proxy.example:3128', 'credentials stripped from server');
  assert.equal(credentialed.username, 'alice');
  assert.equal(credentialed.password, 's3cret');
  assert.equal(parseProxy('socks5://127.0.0.1:1080', '--proxy', {}).server, 'socks5://127.0.0.1:1080');
  assert.equal(parseProxy('proxy.example:3128', '--proxy', {}).server, 'http://proxy.example:3128');
  // URL-encoded credentials are decoded for Playwright.
  assert.equal(parseProxy('http://a%40b:p%40ss@h:1', '--proxy', {}).username, 'a@b');
  assert.equal(parseProxy('http://a%40b:p%40ss@h:1', '--proxy', {}).password, 'p@ss');
});

test('parseProxy: config object form and bypass merging with NO_PROXY', () => {
  const parsed = parseProxy(
    { server: 'http://proxy.example:3128', username: 'u', password: 'p', bypass: 'internal.example' },
    '"proxy" in config',
    { NO_PROXY: 'example.com, localhost' }
  );
  assert.equal(parsed.username, 'u');
  assert.equal(parsed.password, 'p');
  assert.equal(parsed.bypass, 'localhost,127.0.0.1,example.com,internal.example');
});

test('parseProxy: invalid values are clear errors that never echo credentials', () => {
  assert.throws(() => parseProxy('ftp://user:topsecret@host:21', '--proxy', {}), /Invalid --proxy: unsupported proxy scheme "ftp"/);
  assert.throws(() => parseProxy('http://', '--proxy', {}), /Invalid --proxy/);
  assert.throws(() => parseProxy('', '--proxy', {}), /empty/);
  assert.throws(() => parseProxy(42, '"proxy" in config', {}), /Invalid "proxy" in config/);
  try {
    parseProxy('ftp://user:topsecret@host:21', '--proxy', {});
    assert.fail('should throw');
  } catch (err) {
    assert.ok(!err.message.includes('topsecret'), 'password not echoed');
  }
});

test('resolveProxy precedence: flag > config > HTTPS_PROXY > HTTP_PROXY > none', () => {
  const env = { HTTPS_PROXY: 'http://https-env:1', HTTP_PROXY: 'http://http-env:2' };
  assert.equal(resolveProxy('http://flag:3', 'http://config:4', env).server, 'http://flag:3');
  assert.equal(resolveProxy(undefined, 'http://config:4', env).server, 'http://config:4');
  assert.equal(resolveProxy(undefined, undefined, env).server, 'http://https-env:1');
  assert.equal(resolveProxy(undefined, undefined, { HTTP_PROXY: 'http://http-env:2' }).server, 'http://http-env:2');
  assert.equal(resolveProxy(undefined, undefined, { https_proxy: 'http://lower:5' }).server, 'http://lower:5');
  assert.equal(resolveProxy(undefined, undefined, {}), undefined);
  assert.equal(resolveProxy(undefined, undefined, { HTTPS_PROXY: '  ' }), undefined);
});

test('resolveOptions resolves proxy with the same precedence', () => {
  const env = { HTTPS_PROXY: 'http://env:1' };
  assert.equal(resolveOptions('http://localhost:3000', {}, {}, env).proxy.server, 'http://env:1');
  assert.equal(
    resolveOptions('http://localhost:3000', { proxy: 'http://config:2' }, {}, env).proxy.server,
    'http://config:2'
  );
  assert.equal(
    resolveOptions('http://localhost:3000', { proxy: 'http://config:2' }, { proxy: 'http://flag:3' }, env).proxy.server,
    'http://flag:3'
  );
  assert.equal(resolveOptions('http://localhost:3000', {}, {}, {}).proxy, undefined);
  assert.throws(
    () => resolveOptions('http://localhost:3000', { proxy: 'ftp://h:1' }, {}, {}),
    /"proxy" in config/
  );
});

// ---------- false-clean guard (unit) ----------

test('assessPageShape: only no-title + few elements + tiny text trips the guard', () => {
  // Block/intercept shape: trips.
  assert.match(assessPageShape({ title: '', elementCount: 5, textLength: 14 }), /block\/error\/intercept/);
  assert.match(assessPageShape({ title: '  ', elementCount: 6, textLength: 60 }), /INCOMPLETE|not checked/);
  assert.match(assessPageShape({ title: '', elementCount: 3, textLength: 0 }), /not the app/);
  // Each single signal alone must NOT trip it (normal small pages).
  assert.equal(assessPageShape({ title: 'Small clean page', elementCount: 5, textLength: 14 }), undefined);
  assert.equal(assessPageShape({ title: '', elementCount: 40, textLength: 14 }), undefined);
  assert.equal(assessPageShape({ title: '', elementCount: 5, textLength: 500 }), undefined);
  assert.equal(assessPageShape({ title: '', elementCount: 7, textLength: 14 }), undefined);
  // A minimal styled page with no title (the baseline test's shape:
  // 7 elements, 8 characters) is a real page, not a block page.
  assert.equal(assessPageShape({ title: '', elementCount: 7, textLength: 8 }), undefined);
  assert.equal(assessPageShape({ title: '', elementCount: 5, textLength: 61 }), undefined);
});

// ---------- guard + proxy end to end ----------

test('CLI: block page is INCOMPLETE with exit 2, never clean', async () => {
  const out = path.join(tempDir(), 'r');
  const { code, stdout, stderr } = await runCli([
    'check', `${server.baseUrl}/block-page.html`, ...PHONE_LIGHT, '--out', out,
  ]);
  assert.equal(code, 2, stdout + stderr);
  assert.match(stdout, /INCOMPLETE .*block-page\.html/);
  assert.match(stdout, /Result: INCOMPLETE/);
  assert.doesNotMatch(stdout, /No findings\. Clean\./);
  assert.match(stderr, /INCOMPLETE/);
  const evidence = JSON.parse(fs.readFileSync(path.join(out, 'evidence.json'), 'utf8'));
  assert.equal(evidence.version, '3.4.0');
  assert.equal(evidence.summary.incomplete, 1);
  assert.equal(evidence.findings.length, 0);
  assert.match(evidence.renders[0].incomplete, /block\/error\/intercept/);
  const html = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
  assert.match(html, /INCOMPLETE — not checked, not clean/);
  assert.doesNotMatch(html, /No findings in this render/);
});

test('CLI: normal small page stays clean across the full 4-render matrix', async () => {
  const out = path.join(tempDir(), 'r');
  const { code, stdout } = await runCli([
    'check', `${server.baseUrl}/clean-small.html`, '--no-screenshots', '--out', out,
  ]);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /No findings\. Clean\./);
  assert.match(stdout, /Result: PASS/);
  const evidence = JSON.parse(fs.readFileSync(path.join(out, 'evidence.json'), 'utf8'));
  assert.equal(evidence.renders.length, 4);
  assert.equal(evidence.summary.incomplete, 0);
  assert.ok(evidence.renders.every((r) => r.incomplete === null));
});

test('CLI: --write-baseline refuses to record a block page', async () => {
  const dir = tempDir();
  const baselinePath = path.join(dir, 'baseline.json');
  const { code, stdout } = await runCli([
    'check', `${server.baseUrl}/block-page.html`, ...PHONE_LIGHT,
    '--write-baseline', baselinePath, '--out', path.join(dir, 'r'),
  ]);
  assert.equal(code, 2, stdout);
  assert.equal(fs.existsSync(baselinePath), false, 'no baseline written from an incomplete run');
});

test('CLI: explicit proxy still bypasses localhost (local dev server)', async () => {
  // Port 9 is a dead proxy; the check can only pass if 127.0.0.1
  // bypasses it, exactly as a local dev server must.
  const { code, stdout } = await runCli([
    'check', `${server.baseUrl}/clean-small.html`, ...PHONE_LIGHT,
    '--proxy', 'http://127.0.0.1:9', '--out', path.join(tempDir(), 'r'),
  ]);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /No findings\. Clean\./);
});

test('CLI: invalid --proxy is a usage error (exit 2) without echoing the password', async () => {
  const { code, stderr } = await runCli([
    'check', `${server.baseUrl}/clean-small.html`, '--proxy', 'ftp://user:topsecret@host:21',
    '--out', path.join(tempDir(), 'r'),
  ]);
  assert.equal(code, 2);
  assert.match(stderr, /Invalid --proxy/);
  assert.ok(!stderr.includes('topsecret'));
});

test('MCP: block page verdict is incomplete; proxy argument is in the schema', async () => {
  const dir = tempDir();
  const messages = [
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    {
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: {
        name: 'shotverdict_check',
        arguments: {
          url: `${server.baseUrl}/block-page.html`,
          viewports: ['phone:390x844'], themes: ['light'], screenshots: false,
          outDir: path.join(dir, 'r'),
        },
      },
    },
  ];
  const responses = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, 'mcp'], { cwd: dir });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('error', reject);
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('MCP timed out: ' + out)); }, 300000);
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out.split('\n').filter(Boolean).map((line) => JSON.parse(line)));
    });
    for (const m of messages) child.stdin.write(JSON.stringify(m) + '\n');
    child.stdin.end();
  });
  const byId = new Map(responses.map((r) => [r.id, r]));
  assert.ok(byId.get(1).result.tools[0].inputSchema.properties.proxy, 'proxy in MCP schema');
  const payload = byId.get(2).result.structuredContent;
  assert.equal(payload.verdict, 'incomplete');
  assert.equal(payload.summary.incomplete, 1);
  assert.equal(payload.incompleteRenders.length, 1);
  assert.match(payload.incompleteRenders[0].reason, /block\/error\/intercept/);
});

// ---------- action / version surfaces ----------

test('action.yml exposes a proxy input and passes --proxy', () => {
  const actionYml = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');
  assert.match(actionYml, /^  proxy:$/m);
  assert.match(actionYml, /--proxy/);
  assert.match(actionYml, /INCOMPLETE/);
});

test('version 1.5.0 on package, CLI, README, docs and skill surfaces', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.4.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.4.0');
  const { stdout } = await runCli(['--version']);
  assert.match(stdout, /shotverdict 3\.4\.0/);
  for (const file of ['README.md', 'docs/checks.html', 'skills/shotverdict/SKILL.md']) {
    const text = file === 'docs/checks.html' ? fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n') : fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(text.includes('1.5.0'), `${file} mentions 1.5.0`);
    assert.ok(!text.includes('shotverdict@2.0.0'), `${file} has no stale CLI pin 2.0.0`);
    assert.ok(text.includes('--proxy'), `${file} documents --proxy`);
    assert.ok(text.includes('INCOMPLETE'), `${file} documents the INCOMPLETE guard`);
  }
});
