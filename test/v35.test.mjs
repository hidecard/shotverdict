// v3.8.0: Georgian/Greek coverage + clean fixtures,
// Phoenix LiveView interaction recipe, docs/community sweep.
import assert from 'node:assert/strict';
import * as fs from 'fs'; import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import { runChecks, estimateTextWidthPx } from '../dist/index.js';
import { DESKTOP, PHONE, startFixtureServer } from './helpers.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let server;
before(async () => { server = await startFixtureServer(); });
after(async () => { await server.close(); });

for (const fixture of ['clean-georgian.html', 'clean-greek.html']) {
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

test('v3.8.0 Georgian/Greek coverage in probe + Flutter estimate', () => {
  const probe = fs.readFileSync(path.join(root, 'dist/probe.js'), 'utf8');
  assert.match(probe, /Georgian/); assert.match(probe, /0x10a0/);
  assert.match(probe, /Greek/); assert.match(probe, /0x0370/);
  assert.equal(estimateTextWidthPx('გ', 100), 65);
  assert.equal(estimateTextWidthPx('α', 100), 65);
});

test('v3.8.0 recipe: Phoenix LiveView interaction config valid', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'examples/phoenix/liveview-interaction.config.json'), 'utf8'));
  assert.equal(cfg.framework, 'phoenix');
  for (const key of Object.keys(cfg)) if (key !== '$schema') assert.ok(key in schema.properties, key);
  assert.equal(cfg.scenarios.length, 2);
  const types = cfg.scenarios.flatMap((s) => s.actions.map((a) => a.type));
  for (const t of ['click', 'fill', 'waitForSelector', 'assertVisible', 'pressKey']) assert.ok(types.includes(t), t);
  assert.ok(JSON.stringify(cfg.scenarios).includes('[role=dialog]'));
  assert.ok(JSON.stringify(cfg.scenarios).includes('#search-results'));
  assert.match(fs.readFileSync(path.join(root, 'examples/phoenix/README.md'), 'utf8'), /liveview-interaction\.config\.json/);
  assert.match(fs.readFileSync(path.join(root, 'examples/README.md'), 'utf8'), /Phoenix adapter:.*interaction-state and file-upload recipes/);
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
  assert.match(en, /Georgian/); assert.match(mm, /Greek/);
  assert.match(en, /<div class="tile"><div class="num">26<\/div>/);
  assert.match(mm, /<div class="tile"><div class="num">26<\/div>/);
  for (const lang of ['', 'mm/']) {
    for (const page of ['index', 'getting-started', 'checks', 'usage', 'complex-scripts', 'flutter', 'ci', 'integrations', 'community']) {
      const html = fs.readFileSync(path.join(root, 'docs', lang, `${page}.html`), 'utf8');
      assert.ok(html.includes('<span class="ver">v3.8.0</span>'), `${lang}${page}`);
      assert.ok(html.includes('ShotVerdict v3.8.0'), `${lang}${page} footer`);
      assert.ok(!html.includes('v3.4.0</span>'), `${lang}${page} stale badge`);
    }
    for (const page of ['checks', 'complex-scripts', 'flutter']) {
      const html = fs.readFileSync(path.join(root, 'docs', lang, `${page}.html`), 'utf8');
      assert.ok(html.includes('Georgian') && html.includes('Greek'), `${lang}${page} script list`);
    }
  }
  const seeds = fs.readFileSync(path.join(root, 'community/GOOD-FIRST-ISSUES.md'), 'utf8');
  assert.match(seeds, /landed in v3\.6\.0/);
  assert.ok(!/clean Georgian page/.test(seeds), 'landed seed removed');
  assert.ok(!/clean Greek page/.test(seeds), 'landed seed removed');
  assert.ok(!/Phoenix LiveView interaction states/.test(seeds), 'landed seed removed');
  for (const [fixture, marker] of [['clean-georgian.html', 'georgian-subset'], ['clean-greek.html', 'greek-subset']]) {
    const html = fs.readFileSync(path.join(root, 'fixtures', fixture), 'utf8');
    const m = html.match(new RegExp(`/\\*${marker}\\*/url\\(data:font/woff2;base64,([A-Za-z0-9+/=]+)\\)`));
    assert.ok(m && m[1].length > 1000, `${fixture} embedded font`);
  }
  const script = fs.readFileSync(path.join(root, 'scripts/make-fixture-fonts.py'), 'utf8');
  assert.match(script, /georgian-subset/); assert.match(script, /greek-subset/);
});
