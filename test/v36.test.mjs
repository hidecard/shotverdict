// v3.8.0: Cyrillic/Cherokee coverage + clean fixtures,
// scenario upload action, Phoenix LiveView file-upload recipe,
// docs/community sweep.
import assert from 'node:assert/strict';
import * as fs from 'fs'; import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import { runChecks, estimateTextWidthPx, parseScenarios } from '../dist/index.js';
import { DESKTOP, PHONE, startFixtureServer } from './helpers.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let server;
before(async () => { server = await startFixtureServer(); });
after(async () => { await server.close(); });

for (const fixture of ['clean-cyrillic.html', 'clean-cherokee.html']) {
  test(`${fixture}: zero findings across phone/desktop x light/dark`, async () => {
    const result = await runChecks({
      targets: [`${server.baseUrl}/${fixture}`],
      viewports: [PHONE, DESKTOP],
      themes: ['light', 'dark'],
    });
    assert.equal(result.renders.length, 4);
    assert.deepEqual(
      result.findings.map((f) => `${f.viewport.name}/${f.theme} ${f.check} ${f.selector}: ${f.message}`),
      []
    );
    assert.equal(result.summary.errors, 0);
    assert.equal(result.summary.warnings, 0);
  });
}

test('v3.8.0 Cyrillic/Cherokee coverage in probe + Flutter estimate', () => {
  const probe = fs.readFileSync(path.join(root, 'dist/probe.js'), 'utf8');
  assert.match(probe, /Cyrillic/); assert.match(probe, /0x0400/);
  assert.match(probe, /Cherokee/); assert.match(probe, /0x13a0/);
  assert.equal(estimateTextWidthPx('Ж', 100), 65);
  assert.equal(estimateTextWidthPx('Ꭰ', 100), 65);
});

test('v3.8.0 scenario upload action: parse + real file-input state', async () => {
  const parsed = parseScenarios([
    { name: 'up', actions: [{ type: 'upload', selector: 'input[type=file]', value: 'x.txt' }] },
  ]);
  assert.equal(parsed[0].actions[0].type, 'upload');
  assert.throws(
    () => parseScenarios([{ name: 'up', actions: [{ type: 'upload', selector: 'input' }] }]),
    /"upload" actions need a string "value"/
  );
  assert.throws(
    () => parseScenarios([{ name: 'up', actions: [{ type: 'upload', value: 'x.txt' }] }]),
    /need a non-empty CSS "selector"/
  );
  const result = await runChecks({
    targets: [`${server.baseUrl}/upload-state.html`],
    viewports: [PHONE],
    themes: ['light'],
    scenarios: [{
      name: 'upload selected state',
      actions: [
        { type: 'upload', selector: 'input[type=file]', value: path.join(root, 'examples/phoenix/upload-sample.txt') },
        { type: 'waitForSelector', selector: '.upload-entry' },
        { type: 'assertVisible', selector: '.upload-entry' },
        { type: 'assertVisible', selector: 'progress' },
      ],
    }],
  });
  assert.equal(result.renders.length, 2);
  assert.ok(result.renders.some((r) => r.scenario === 'upload selected state' && !r.incomplete),
    JSON.stringify(result.renders));
  assert.deepEqual(
    result.findings.map((f) => `${f.check} ${f.selector}: ${f.message}`),
    []
  );
});

test('v3.8.0 recipe: Phoenix LiveView file-upload config valid', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'examples/phoenix/liveview-upload.config.json'), 'utf8'));
  assert.equal(cfg.framework, 'phoenix');
  for (const key of Object.keys(cfg)) if (key !== '$schema') assert.ok(key in schema.properties, key);
  assert.equal(cfg.scenarios.length, 2);
  const types = cfg.scenarios.flatMap((s) => s.actions.map((a) => a.type));
  for (const t of ['upload', 'waitForSelector', 'assertVisible']) assert.ok(types.includes(t), t);
  assert.ok(JSON.stringify(cfg.scenarios).includes('.upload-entry'));
  assert.ok(fs.existsSync(path.join(root, 'examples/phoenix/upload-sample.txt')));
  const enumValues = schema.properties.scenarios.items.properties.actions.items.properties.type.enum;
  assert.ok(enumValues.includes('upload'), 'schema upload enum');
  assert.match(fs.readFileSync(path.join(root, 'examples/phoenix/README.md'), 'utf8'), /liveview-upload\.config\.json/);
  assert.match(fs.readFileSync(path.join(root, 'examples/README.md'), 'utf8'), /Phoenix adapter:.*file-upload recipes/);
});

test('v3.8.0 surfaces: version, docs EN/MM all pages, community, embedded fonts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.8.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.8.0'); assert.equal(lock.packages[''].version, '3.8.0');
  for (const f of ['README.md', 'CHANGELOG.md', 'skills/shotverdict/SKILL.md', 'community/PRODUCT-HUNT.md'])
    assert.ok(fs.readFileSync(path.join(root, f), 'utf8').includes('3.8.0'), f);
  const en = fs.readFileSync(path.join(root, 'docs/index.html'), 'utf8');
  const mm = fs.readFileSync(path.join(root, 'docs/mm/index.html'), 'utf8');
  assert.match(en, /New in v3\.6\.0/); assert.match(mm, /v3\.6\.0 အသစ်များ/);
  assert.match(en, /Cyrillic/); assert.match(mm, /Cherokee/);
  assert.match(en, /<div class="tile"><div class="num">26<\/div>/);
  assert.match(mm, /<div class="tile"><div class="num">26<\/div>/);
  for (const lang of ['', 'mm/']) {
    for (const page of ['index', 'getting-started', 'checks', 'usage', 'complex-scripts', 'flutter', 'ci', 'integrations', 'community']) {
      const html = fs.readFileSync(path.join(root, 'docs', lang, `${page}.html`), 'utf8');
      assert.ok(html.includes('<span class="ver">v3.8.0</span>'), `${lang}${page}`);
      assert.ok(html.includes('ShotVerdict v3.8.0'), `${lang}${page} footer`);
      assert.ok(!html.includes('v3.5.0</span>'), `${lang}${page} stale badge`);
    }
    for (const page of ['checks', 'complex-scripts', 'flutter']) {
      const html = fs.readFileSync(path.join(root, 'docs', lang, `${page}.html`), 'utf8');
      assert.ok(html.includes('Cyrillic') && html.includes('Cherokee'), `${lang}${page} script list`);
    }
  }
  const seeds = fs.readFileSync(path.join(root, 'community/GOOD-FIRST-ISSUES.md'), 'utf8');
  assert.match(seeds, /landed in\s*\n?\s*v3\.6\.0|landed in v3\.6\.0/);
  assert.ok(!/clean Cyrillic page/.test(seeds), 'landed seed removed');
  assert.ok(!/clean Cherokee page/.test(seeds), 'landed seed removed');
  assert.ok(!/Phoenix LiveView file-upload states/.test(seeds), 'landed seed removed');
  for (const [fixture, marker] of [['clean-cyrillic.html', 'cyrillic-subset'], ['clean-cherokee.html', 'cherokee-subset']]) {
    const html = fs.readFileSync(path.join(root, 'fixtures', fixture), 'utf8');
    const m = html.match(new RegExp(`/\\*${marker}\\*/url\\(data:font/woff2;base64,([A-Za-z0-9+/=]+)\\)`));
    assert.ok(m && m[1].length > 1000, `${fixture} embedded font`);
  }
  const script = fs.readFileSync(path.join(root, 'scripts/make-fixture-fonts.py'), 'utf8');
  assert.match(script, /cyrillic-subset/); assert.match(script, /cherokee-subset/);
});
