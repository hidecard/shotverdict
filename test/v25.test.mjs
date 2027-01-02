// v2.5.0: font-scale sweep (130/150/200) + 100%-vs-200% compare +
// long-unbroken-string check (community feedback).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { startFixtureServer, PHONE, DESKTOP } from './helpers.mjs';
import {
  runChecks,
  resolveOptions,
  parseFontScales,
  compareFontScale,
  FONT_SCALE_SWEEP,
  terminalSummary,
  htmlReport,
  writeReport,
  buildEvidence,
  validateEvidence,
  mcpCheck,
  MCP_TOOLS,
} from '../dist/index.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let server;
before(async () => { server = await startFixtureServer(); });
after(async () => { await server.close(); });

test('parseFontScales: single, comma list, array, dedupe/sort, 100 dropped, invalid throws', () => {
  assert.deepEqual(FONT_SCALE_SWEEP, [130, 150, 200]);
  assert.deepEqual(parseFontScales(130, '--font-scale'), [130]);
  assert.deepEqual(parseFontScales('130,150,200', '--font-scale'), [130, 150, 200]);
  assert.deepEqual(parseFontScales([200, 130, 130], '"fontScale" in config'), [130, 200]);
  assert.deepEqual(parseFontScales(100, '--font-scale'), []);
  assert.deepEqual(parseFontScales('100,130', '--font-scale'), [130]);
  assert.throws(() => parseFontScales('130,50', '--font-scale'), /--font-scale/);
  assert.throws(() => parseFontScales([], '"fontScale" in config'), /fontScale/);
  assert.throws(() => parseFontScales('big', '--font-scale'), /--font-scale/);
});

test('resolveOptions: array config, fontScaleSweep, CLI list wins', () => {
  const a = resolveOptions('http://localhost:3000', { fontScale: [130, 150, 200] });
  assert.deepEqual(a.fontScales, [130, 150, 200]);
  assert.equal(a.fontScale, 200);
  const b = resolveOptions('http://localhost:3000', { fontScaleSweep: true });
  assert.deepEqual(b.fontScales, [130, 150, 200]);
  const c = resolveOptions('http://localhost:3000', { fontScale: 130 }, { fontScales: [150] });
  assert.deepEqual(c.fontScales, [150]);
  const d = resolveOptions('http://localhost:3000', {});
  assert.deepEqual(d.fontScales, []);
  assert.equal(d.fontScale, 100);
});

test('compareFontScale: pure 100 vs 200, once-per-route checks excluded', () => {
  const vp = { name: 'phone', width: 390, height: 844 };
  const mk = (fontScale, findings) => ({
    route: 'http://x/', viewport: vp, theme: 'light', fontScale, findings,
  });
  const f = (check, selector) => ({ check, selector, severity: 'warn' });
  const cmp = compareFontScale([
    mk(undefined, [f('security-header', 'h'), f('contrast', '#a')]),
    mk(130, [f('contrast', '#a')]),
    mk(200, [f('contrast', '#a'), f('text-overflow', '#btn')]),
  ]);
  assert.equal(cmp.scaledScale, 200);
  assert.deepEqual(cmp.scales, [130, 200]);
  assert.equal(cmp.newAtScaledTotal, 1);
  assert.deepEqual(cmp.entries[0].newAtScaled, [
    { check: 'text-overflow', selector: '#btn', severity: 'warn' },
  ]);
  assert.equal(cmp.entries[0].baseFindings, 1);
  assert.equal(compareFontScale([mk(undefined, [])]), undefined);
});

test('sweep renders 130/150/200 labelled + compare in summary/report/evidence', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-font-scale.html`],
    viewports: [DESKTOP],
    themes: ['light'],
    fontScaleSweep: true,
  });
  assert.deepEqual(result.renders.map((r) => r.fontScale || 100), [100, 130, 150, 200]);
  assert.ok(result.fontScaleCompare, 'fontScaleCompare present');
  assert.equal(result.fontScaleCompare.scaledScale, 200);
  assert.ok(result.fontScaleCompare.newAtScaledTotal >= 1);
  assert.ok(
    result.fontScaleCompare.entries[0].newAtScaled.some(
      (f) => f.check === 'text-overflow' && f.selector === '#fixed-btn'
    )
  );
  assert.match(terminalSummary(result), /Font-scale compare: 100% vs 200%/);
  assert.match(htmlReport(result), /Font scale: 100% vs 200%/);
  const evidence = buildEvidence(result);
  assert.equal(evidence.fontScaleCompare.scaledScale, 200);
  assert.deepEqual(validateEvidence(evidence), []);
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-v25-'));
  writeReport(result, outDir);
  const written = JSON.parse(fs.readFileSync(path.join(outDir, 'evidence.json'), 'utf8'));
  assert.ok(written.fontScaleCompare, 'evidence.json carries fontScaleCompare');
});

test('unbroken-overflow: broken fixture flagged, clean fixture silent, fix suggested', async () => {
  const broken = await runChecks({
    targets: [`${server.baseUrl}/broken-unbroken.html`],
    viewports: [PHONE, DESKTOP],
    themes: ['light', 'dark'],
  });
  const hits = broken.findings.filter((f) => f.check === 'unbroken-overflow');
  assert.ok(hits.length >= 2, `expected unbroken hits, got ${hits.length}`);
  assert.ok(hits.some((f) => f.selector === '#long-url'));
  assert.ok(hits.some((f) => f.selector === '#long-email'));
  assert.ok(hits.every((f) => f.severity === 'warn'));
  assert.ok(hits.every((f) => f.suggestedFix && /overflow-wrap: anywhere/.test(f.suggestedFix.css || '')));
  assert.ok(hits.every((f) => f.measured.tokenLength >= 24));

  const clean = await runChecks({
    targets: [`${server.baseUrl}/clean-unbroken.html`],
    viewports: [PHONE, DESKTOP],
    themes: ['light', 'dark'],
  });
  assert.deepEqual(clean.findings.filter((f) => f.check === 'unbroken-overflow'), []);

  const off = await runChecks({
    targets: [`${server.baseUrl}/broken-unbroken.html`],
    viewports: [PHONE],
    themes: ['light'],
    severityOverrides: { 'unbroken-overflow': 'off' },
  });
  assert.deepEqual(off.findings.filter((f) => f.check === 'unbroken-overflow'), []);
});

test('CLI: --font-scale-sweep in help, comma list accepted, bad list exits 2', async () => {
  const cli = path.join(root, 'dist', 'cli.js');
  const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' });
  assert.match(help.stdout, /--font-scale-sweep/);
  assert.match(help.stdout, /130,150,200/);
  assert.match(help.stdout, /Checks \(28\)/);
  const bad = spawnSync(
    process.execPath,
    [cli, 'check', 'http://127.0.0.1:1/', '--font-scale', '130,50'],
    { encoding: 'utf8' }
  );
  assert.equal(bad.status, 2);
  assert.match(bad.stderr + bad.stdout, /--font-scale/);
});

test('MCP: fontScale array + fontScaleSweep in schema, compare in result', async () => {
  const check = MCP_TOOLS.find((t) => t.name === 'shotverdict_check');
  assert.ok(check.inputSchema.properties.fontScale, 'fontScale declared');
  assert.ok(check.inputSchema.properties.fontScaleSweep, 'fontScaleSweep declared');
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-v25-mcp-'));
  const result = await mcpCheck({
    url: `${server.baseUrl}/broken-font-scale.html`,
    viewports: ['desktop:1280x800'],
    themes: ['light'],
    fontScale: [130, 200],
    outDir,
    screenshots: false,
  });
  assert.ok(result.fontScaleCompare, 'MCP result carries fontScaleCompare');
  assert.equal(result.fontScaleCompare.scaledScale, 200);
  await assert.rejects(
    mcpCheck({ url: `${server.baseUrl}/clean.html`, fontScale: [50], outDir }),
    /fontScale/
  );
});

test('v2.5.0 surfaces: version, 28 checks EN/MM, docs/README/skill/schema/PH', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.4.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.4.0');
  assert.equal(lock.packages[''].version, '3.4.0');
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const docs = fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
  const readme = read('README.md');
  const skill = read('skills/shotverdict/SKILL.md');
  for (const [name, text] of [['docs', docs], ['readme', readme], ['skill', skill]]) {
    assert.ok(text.includes('2.5.0'), `${name} mentions 2.5.0`);
    assert.ok(text.includes('unbroken-overflow'), `${name} mentions unbroken-overflow`);
    assert.ok(text.includes('font-scale-sweep'), `${name} mentions font-scale-sweep`);
  }
  assert.ok(docs.includes('The 28 checks'));
  assert.ok(docs.includes('စစ်ဆေးမှု ၂၈ မျိုး'));
  assert.ok(docs.includes('id="check-unbroken-overflow"'));
  assert.ok(docs.includes('id="check-unbroken-overflow"'));
  assert.match(readme, /28 checks in total/);
  assert.match(skill, /28 checks in total/);
  const schema = JSON.parse(read('shotverdict.config.schema.json'));
  assert.ok(schema.properties.fontScaleSweep, 'config schema fontScaleSweep');
  assert.ok(schema.properties.fontScale.anyOf, 'config schema fontScale array');
  const evSchema = JSON.parse(read('shotverdict.evidence.schema.json'));
  assert.ok(evSchema.properties.fontScaleCompare, 'evidence schema fontScaleCompare');
  const ph = read('community/PRODUCT-HUNT.md');
  assert.match(ph, /28 checks/);
  assert.match(ph, /v2\.5\.0/);
  assert.match(read('CHANGELOG.md'), /## v2\.5\.0/);
});
