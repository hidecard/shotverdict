import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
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

function runCli(args, cwd) {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd: cwd || root, timeout: 120000 }, (err, stdout, stderr) => {
      resolve({ code: err ? err.code : 0, stdout, stderr });
    });
  });
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-test-'));
}

test('CLI exits 1 on a broken page and writes report + evidence + annotated crops', async () => {
  const out = path.join(tempDir(), 'report');
  const { code, stdout } = await runCli(['check', `${server.baseUrl}/broken-all.html`, '--out', out]);
  assert.equal(code, 1, stdout);
  assert.match(stdout, /error\(s\)/);
  assert.match(stdout, /Result: FAIL/);

  const html = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
  assert.match(html, /ShotVerdict report/);
  assert.match(html, /horizontal-overflow/);
  assert.match(html, /screenshots\//);

  const evidence = JSON.parse(fs.readFileSync(path.join(out, 'evidence.json'), 'utf8'));
  assert.equal(evidence.tool, 'ShotVerdict');
  assert.equal(evidence.renders.length, 4, 'phone+desktop x light+dark');
  assert.ok(evidence.summary.errors > 0);
  const checks = new Set(evidence.findings.map((f) => f.check));
  for (const expected of [
    'horizontal-overflow', 'text-clipped', 'text-overflow', 'contrast',
    'tap-target', 'overlap', 'broken-image', 'stretched-image', 'console-error',
  ]) {
    assert.ok(checks.has(expected), `evidence includes ${expected}`);
  }
  for (const f of evidence.findings) {
    assert.ok(f.screenshot, `finding ${f.check} has an annotated screenshot`);
    const shotPath = path.join(out, f.screenshot);
    assert.ok(fs.existsSync(shotPath) && fs.statSync(shotPath).size > 0, `screenshot exists: ${f.screenshot}`);
  }
});

test('CLI exits 0 on a clean page', async () => {
  const out = path.join(tempDir(), 'report');
  const { code, stdout } = await runCli(['check', `${server.baseUrl}/clean.html`, '--out', out]);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /No findings\. Clean\./);
  assert.match(stdout, /Result: PASS/);
  const evidence = JSON.parse(fs.readFileSync(path.join(out, 'evidence.json'), 'utf8'));
  assert.equal(evidence.findings.length, 0);
});

test('CLI reads shotverdict.config.json (routes, themes, severity overrides)', async () => {
  const dir = tempDir();
  fs.writeFileSync(
    path.join(dir, 'shotverdict.config.json'),
    JSON.stringify({
      baseUrl: server.baseUrl,
      routes: ['/broken-overflow.html'],
      themes: ['light'],
      viewports: [{ name: 'phone', width: 390, height: 844 }],
      severityOverrides: { 'horizontal-overflow': 'warn' },
      outputDir: path.join(dir, 'out'),
    })
  );
  const { code, stdout } = await runCli(['check', '--no-screenshots'], dir);
  assert.equal(code, 0, stdout); // downgraded to warn, so no error exit
  assert.match(stdout, /1 warning\(s\)|warning\(s\)/);
  const evidence = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'evidence.json'), 'utf8'));
  assert.equal(evidence.renders.length, 1);
  assert.ok(evidence.findings.every((f) => f.severity === 'warn'));
});

test('CLI --help and usage errors', async () => {
  const help = await runCli(['--help']);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /shotverdict check <url>/);

  const bad = await runCli(['check']);
  assert.equal(bad.code, 2);

  const unreachable = await runCli([
    'check', 'http://127.0.0.1:9/nope', '--out', path.join(tempDir(), 'r'),
    '--viewport', 'phone:390x844', '--theme', 'light', '--no-screenshots',
  ]);
  assert.equal(unreachable.code, 2, unreachable.stdout + unreachable.stderr);
});

test('CLI --expand catches the nav that only breaks with longer text', async () => {
  const out = path.join(tempDir(), 'report');
  const { code, stdout } = await runCli([
    'check', `${server.baseUrl}/expansion-nav.html`,
    '--expand', '40', '--viewport', 'phone:390x844', '--theme', 'light',
    '--no-screenshots', '--out', out,
  ]);
  assert.equal(code, 1, stdout);
  assert.match(stdout, /\+40% text expansion/);
  const evidence = JSON.parse(fs.readFileSync(path.join(out, 'evidence.json'), 'utf8'));
  assert.equal(evidence.renders.length, 2);
  assert.ok(evidence.findings.length > 0);
  assert.ok(evidence.findings.every((f) => f.expansionPercent === 40));
});

test('CLI --fail-on warn fails on warnings; --fail-on never always passes', async () => {
  const warnOnly = [
    'check', `${server.baseUrl}/broken-line-clipping.html`,
    '--viewport', 'phone:390x844', '--theme', 'light', '--no-screenshots',
    '--out', path.join(tempDir(), 'r'),
  ];
  const byDefault = await runCli(warnOnly);
  assert.equal(byDefault.code, 0, byDefault.stdout); // warnings only
  const failOnWarn = await runCli([...warnOnly, '--fail-on', 'warn']);
  assert.equal(failOnWarn.code, 1, failOnWarn.stdout);

  const never = await runCli([
    'check', `${server.baseUrl}/broken-tofu.html`,
    '--viewport', 'phone:390x844', '--theme', 'light', '--no-screenshots',
    '--fail-on', 'never', '--out', path.join(tempDir(), 'r'),
  ]);
  assert.equal(never.code, 0, never.stdout);
  assert.match(never.stdout, /tofu-glyph/);
});
