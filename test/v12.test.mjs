import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import {
  MCP_TOOLS,
  buildBaseline,
  fingerprintFinding,
  htmlReport,
  mcpCheck,
  parseBaseline,
  parseFontScale,
  resolveOptions,
  runChecks,
  terminalSummary,
  writeReport,
} from '../dist/index.js';
import { DESKTOP, PHONE, startFixtureServer } from './helpers.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

let server;
before(async () => {
  server = await startFixtureServer();
});
after(async () => {
  await server.close();
});

// ---------------------------------------------------------------------
// Thai/Khmer clean fixture (PR #5 by @itshussainsprojects, issue #2):
// real Thai + Khmer text with embedded subset fonts must stay silent
// across the full 4-render matrix — no tofu, no line-clipping, and
// (since v1.2.0) no focus-visible warnings either.
// ---------------------------------------------------------------------
test('thai-khmer-clean fixture: zero findings across phone/desktop x light/dark', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/thai-khmer-clean.html`],
    viewports: [PHONE, DESKTOP],
    themes: ['light', 'dark'],
  });
  assert.equal(result.renders.length, 4);
  assert.deepEqual(
    result.findings.map(
      (f) => `${f.viewport.name}/${f.theme} ${f.check} ${f.selector}: ${f.message}`
    ),
    []
  );
  assert.equal(result.summary.errors, 0);
  assert.equal(result.summary.warnings, 0);
});

// ---------------------------------------------------------------------
// Focus-visible check (issue #4)
// ---------------------------------------------------------------------
test('focus-visible: outline:none controls flagged, outline/box-shadow controls pass', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-focus.html`],
    viewports: [DESKTOP],
    themes: ['light', 'dark'],
  });
  for (const theme of ['light', 'dark']) {
    const flagged = result.findings
      .filter((f) => f.theme === theme && f.check === 'focus-visible')
      .map((f) => f.selector)
      .sort();
    assert.deepEqual(flagged, ['#bad-button', '#bad-input', '#bad-link'], `${theme} theme`);
  }
  for (const f of result.findings) {
    assert.equal(f.severity, 'warn');
    assert.ok(f.measured.outlineStyle, 'measured outline style');
    assert.ok(f.measured.focusOrder >= 1, 'measured focus order');
    assert.match(f.fixHint, /focus-visible/);
  }
});

test('focus-visible: clean page with default focus outlines stays silent', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean.html`, `${server.baseUrl}/clean-myanmar.html`],
    viewports: [PHONE, DESKTOP],
    themes: ['light', 'dark'],
  });
  assert.deepEqual(result.findings.filter((f) => f.check === 'focus-visible'), []);
});

test('focus-visible: severityOverrides can turn it off or promote it', async () => {
  const off = await runChecks({
    targets: [`${server.baseUrl}/broken-focus.html`],
    viewports: [DESKTOP],
    themes: ['light'],
    severityOverrides: { 'focus-visible': 'off' },
  });
  assert.deepEqual(off.findings, []);

  const promoted = await runChecks({
    targets: [`${server.baseUrl}/broken-focus.html`],
    viewports: [DESKTOP],
    themes: ['light'],
    severityOverrides: { 'focus-visible': 'error' },
  });
  assert.ok(promoted.findings.length > 0);
  assert.ok(promoted.findings.every((f) => f.severity === 'error'));
});

// ---------------------------------------------------------------------
// Font-scale renders (--font-scale / "fontScale" / MCP fontScale /
// Action font-scale input)
// ---------------------------------------------------------------------
test('parseFontScale: 100-300 accepted, everything else is an error', () => {
  assert.equal(parseFontScale(100, '--font-scale'), 100);
  assert.equal(parseFontScale('130', '--font-scale'), 130);
  assert.equal(parseFontScale(300, '--font-scale'), 300);
  assert.throws(() => parseFontScale(99, '--font-scale'), /--font-scale/);
  assert.throws(() => parseFontScale(301, '--font-scale'), /between 100 and 300/);
  assert.throws(() => parseFontScale('big', '--font-scale'), /--font-scale/);
  assert.throws(() => parseFontScale(undefined, '"fontScale" in config'), /fontScale/);
});

test('resolveOptions: fontScale from config, CLI wins, default 100', () => {
  assert.equal(resolveOptions('http://localhost:3000', {}).fontScale, 100);
  assert.equal(resolveOptions('http://localhost:3000', { fontScale: 130 }).fontScale, 130);
  assert.equal(
    resolveOptions('http://localhost:3000', { fontScale: 130 }, { fontScale: 150 }).fontScale,
    150
  );
  assert.throws(() => resolveOptions('http://localhost:3000', { fontScale: 50 }), /fontScale/);
  assert.throws(
    () => resolveOptions('http://localhost:3000', {}, { fontScale: 400 }),
    /--font-scale/
  );
});

test('font-scale render: extra labelled render catches rem overflow the normal render misses', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-font-scale.html`],
    viewports: [DESKTOP],
    themes: ['light'],
    fontScale: 200,
  });
  assert.equal(result.renders.length, 2);
  const normal = result.renders.find((r) => !r.fontScale);
  const scaled = result.renders.find((r) => r.fontScale === 200);
  assert.ok(normal && scaled, 'normal + font-scale renders both present');
  assert.deepEqual(normal.findings, []);
  assert.ok(
    scaled.findings.some((f) => f.check === 'text-overflow' && f.selector === '#fixed-btn'),
    `expected text-overflow in font-scale render, got: ${scaled.findings.map((f) => f.check).join(', ')}`
  );
  assert.ok(scaled.findings.every((f) => f.fontScale === 200), 'findings tagged with fontScale');

  // The label reaches the terminal summary, HTML report and evidence.json.
  assert.match(terminalSummary(result), /font-scale 200% renders/);
  assert.match(terminalSummary(result), /font scale 200%/);
  assert.match(htmlReport(result), /font scale 200%/);
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-v12-'));
  writeReport(result, outDir);
  const evidence = JSON.parse(fs.readFileSync(path.join(outDir, 'evidence.json'), 'utf8'));
  assert.equal(evidence.renders.find((r) => r.fontScale === 200).fontScale, 200);
  assert.ok(evidence.findings.every((f) => f.fontScale === 200));
});

test('fontScale 100 adds no renders; expand + fontScale renders both stresses', async () => {
  const plain = await runChecks({
    targets: [`${server.baseUrl}/clean-small.html`],
    viewports: [DESKTOP],
    themes: ['light'],
    fontScale: 100,
  });
  assert.equal(plain.renders.length, 1);
  assert.equal(plain.renders[0].fontScale, undefined);

  const both = await runChecks({
    targets: [`${server.baseUrl}/clean-small.html`],
    viewports: [DESKTOP],
    themes: ['light'],
    expandPercent: 40,
    fontScale: 130,
  });
  assert.equal(both.renders.length, 4);
  const labels = both.renders.map((r) => `${r.expansionPercent || 0}/${r.fontScale || 100}`).sort();
  assert.deepEqual(labels, ['0/100', '0/130', '40/100', '40/130']);
});

test('baseline fingerprints distinguish font-scale findings; old baselines still match', () => {
  const base = {
    check: 'text-overflow',
    severity: 'error',
    selector: '#fixed-btn',
    message: 'x',
    measured: {},
    fixHint: 'y',
    id: 'f1',
    route: 'http://localhost:3000/page',
    viewport: DESKTOP,
    theme: 'light',
  };
  const normal = { ...base };
  const scaled = { ...base, fontScale: 200 };
  assert.notEqual(fingerprintFinding(normal), fingerprintFinding(scaled));

  const baseline = buildBaseline([normal, scaled]);
  assert.equal(baseline.entries.length, 2);
  assert.deepEqual(
    baseline.entries.map((e) => e.fontScale).sort((a, b) => a - b),
    [100, 200]
  );

  // A pre-v1.2 baseline entry has no fontScale field: it describes
  // the normal render and must still fingerprint-match it.
  const legacy = parseBaseline(
    JSON.stringify({
      tool: 'ShotVerdict',
      version: '1.1.0',
      generatedAt: '',
      entries: [
        {
          check: 'text-overflow',
          route: '/page',
          viewport: DESKTOP,
          theme: 'light',
          expansionPercent: 0,
          selector: '#fixed-btn',
          count: 1,
        },
      ],
    }),
    'legacy-baseline'
  );
  assert.equal(legacy.entries[0].fontScale, 100);
  assert.equal(legacy.entries[0].fingerprint, fingerprintFinding(normal));
});

test('CLI: --font-scale in help, invalid value exits 2', async () => {
  const run = (args) =>
    new Promise((resolve) => {
      execFile(process.execPath, [path.join(root, 'dist', 'cli.js'), ...args], { timeout: 300000 }, (err, stdout, stderr) =>
        resolve({ code: err ? err.code : 0, stdout, stderr })
      );
    });
  const help = await run(['--help']);
  assert.match(help.stdout, /--font-scale <pct>/);
  assert.match(help.stdout, /"fontScale": 130/);
  assert.match(help.stdout, /focus-visible/);

  const bad = await run(['check', 'http://127.0.0.1:1/', '--font-scale', '50']);
  assert.equal(bad.code, 2);
  assert.match(bad.stderr + bad.stdout, /--font-scale/);
});

test('MCP: fontScale in the check schema and honoured by mcpCheck', async () => {
  const check = MCP_TOOLS.find((t) => t.name === 'shotverdict_check');
  assert.ok(check.inputSchema.properties.fontScale, 'fontScale property declared');
  assert.match(check.description, /focus-visible/);

  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-v12-mcp-'));
  const result = await mcpCheck({
    url: `${server.baseUrl}/broken-font-scale.html`,
    viewports: ['desktop:1280x800'],
    themes: ['light'],
    fontScale: 200,
    outDir,
    screenshots: false,
  });
  assert.ok(
    result.findings.some((f) => f.check === 'text-overflow' && f.fontScale === 200),
    `expected fontScale-tagged finding, got: ${JSON.stringify(result.findings.map((f) => [f.check, f.fontScale]))}`
  );
  await assert.rejects(
    mcpCheck({ url: `${server.baseUrl}/clean.html`, fontScale: 50, outDir }),
    /fontScale/
  );
});

test('GitHub Action: font-scale input declared and passed as --font-scale', () => {
  const actionYml = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');
  assert.match(actionYml, /^  font-scale:$/m);
  assert.match(actionYml, /SV_FONT_SCALE: \$\{\{ inputs\.font-scale \}\}/);
  assert.match(actionYml, /args\+=\(--font-scale "\$SV_FONT_SCALE"\)/);
});

test('version is 1.5.0 everywhere it is stamped', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.8.0');
  const version = await new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(root, 'dist', 'cli.js'), '--version'], { timeout: 300000 }, (err, stdout) =>
      err ? reject(err) : resolve(stdout.trim())
    );
  });
  assert.equal(version, 'shotverdict 1.8.0');
});
