// v3.4.0: Hebrew/Armenian coverage + clean fixtures,
// Storybook/Flutter recipes, docs/community sweep.
import assert from 'node:assert/strict';
import * as fs from 'fs'; import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import { runChecks, estimateTextWidthPx, parseSemantics, checkSemantics } from '../dist/index.js';
import { DESKTOP, PHONE, startFixtureServer } from './helpers.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let server;
before(async () => { server = await startFixtureServer(); });
after(async () => { await server.close(); });

for (const fixture of ['clean-hebrew.html', 'clean-armenian.html']) {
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

test('v3.4.0 Hebrew/Armenian coverage in probe + Flutter estimate', () => {
  const probe = fs.readFileSync(path.join(root, 'dist/probe.js'), 'utf8');
  assert.match(probe, /Hebrew/); assert.match(probe, /0x0590/);
  assert.match(probe, /Armenian/); assert.match(probe, /0x0530/);
  assert.equal(estimateTextWidthPx('ש', 100), 65);
  assert.equal(estimateTextWidthPx('ա', 100), 65);
});

test('v3.4.0 recipes: Storybook interaction config + Flutter semantics example', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'examples/storybook/interaction-states.config.json'), 'utf8'));
  assert.equal(cfg.storybook, 'http://localhost:6006');
  for (const key of Object.keys(cfg)) if (key !== '$schema') assert.ok(key in schema.properties, key);
  assert.equal(cfg.scenarios.length, 2);
  const types = cfg.scenarios.flatMap((s) => s.actions.map((a) => a.type));
  for (const t of ['click', 'waitForSelector', 'assertVisible', 'pressKey']) assert.ok(types.includes(t), t);
  assert.ok(JSON.stringify(cfg.scenarios).includes('[role=menu]'));
  assert.ok(JSON.stringify(cfg.scenarios).includes('[role=dialog]'));
  assert.match(fs.readFileSync(path.join(root, 'examples/storybook/README.md'), 'utf8'), /interaction-states\.config\.json/);

  const doc = parseSemantics(
    fs.readFileSync(path.join(root, 'examples/flutter/home.semantics.json'), 'utf8'),
    'home.semantics.json'
  );
  assert.equal(doc.nodes.length, 3);
  assert.deepEqual(checkSemantics(doc.nodes), []);
  assert.match(fs.readFileSync(path.join(root, 'examples/flutter/README.md'), 'utf8'), /home\.semantics\.json/);
  const index = fs.readFileSync(path.join(root, 'examples/README.md'), 'utf8');
  assert.match(index, /Storybook mode config \+ command \+ interaction-state recipe/);
  assert.match(index, /Flutter golden \+ semantics mode \+ semantics export recipe/);
});

test('v3.4.0 surfaces: version, docs EN/MM, community, embedded fonts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.4.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.4.0'); assert.equal(lock.packages[''].version, '3.4.0');
  for (const f of ['README.md', 'CHANGELOG.md', 'skills/shotverdict/SKILL.md', 'community/PRODUCT-HUNT.md'])
    assert.ok(fs.readFileSync(path.join(root, f), 'utf8').includes('3.4.0'), f);
  const en = fs.readFileSync(path.join(root, 'docs/index.html'), 'utf8');
  const mm = fs.readFileSync(path.join(root, 'docs/mm/index.html'), 'utf8');
  assert.match(en, /New in v3\.4\.0/); assert.match(mm, /v3\.4\.0 အသစ်များ/);
  assert.match(en, /Hebrew/); assert.match(mm, /Armenian/);
  assert.match(en, /<div class="tile"><div class="num">18<\/div>/);
  assert.match(mm, /<div class="tile"><div class="num">18<\/div>/);
  for (const lang of ['', 'mm/']) {
    for (const page of ['index', 'getting-started', 'checks', 'usage', 'complex-scripts', 'flutter', 'ci', 'integrations', 'community']) {
      const html = fs.readFileSync(path.join(root, 'docs', lang, `${page}.html`), 'utf8');
      assert.ok(html.includes('<span class="ver">v3.4.0</span>'), `${lang}${page}`);
      assert.ok(html.includes('ShotVerdict v3.4.0'), `${lang}${page} footer`);
    }
  }
  const seeds = fs.readFileSync(path.join(root, 'community/GOOD-FIRST-ISSUES.md'), 'utf8');
  assert.match(seeds, /landed in v3\.4\.0/);
  assert.ok(!/clean Hebrew page/.test(seeds), 'landed seed removed');
  assert.ok(!/clean Armenian page/.test(seeds), 'landed seed removed');
  assert.ok(!/Storybook interaction states/.test(seeds), 'landed seed removed');
  assert.ok(!/Flutter semantics export/.test(seeds), 'landed seed removed');
  for (const [fixture, marker] of [['clean-hebrew.html', 'hebrew-subset'], ['clean-armenian.html', 'armenian-subset']]) {
    const html = fs.readFileSync(path.join(root, 'fixtures', fixture), 'utf8');
    const m = html.match(new RegExp(`/\\*${marker}\\*/url\\(data:font/woff2;base64,([A-Za-z0-9+/=]+)\\)`));
    assert.ok(m && m[1].length > 1000, `${fixture} embedded font`);
  }
  const script = fs.readFileSync(path.join(root, 'scripts/make-fixture-fonts.py'), 'utf8');
  assert.match(script, /hebrew-subset/); assert.match(script, /armenian-subset/);
});
