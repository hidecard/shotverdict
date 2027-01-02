// v3.2.0: Kannada/Gujarati coverage + clean fixtures,
// SolidStart/Qwik form-state recipes, docs/community sweep.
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

for (const fixture of ['clean-kannada.html', 'clean-gujarati.html']) {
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

test('v3.2.0 Kannada/Gujarati coverage in probe + Flutter estimate', () => {
  const probe = fs.readFileSync(path.join(root, 'dist/probe.js'), 'utf8');
  assert.match(probe, /Kannada/); assert.match(probe, /0x0c80/);
  assert.match(probe, /Gujarati/); assert.match(probe, /0x0a80/);
  assert.equal(estimateTextWidthPx('ಅ', 100), 65);
  assert.equal(estimateTextWidthPx('અ', 100), 65);
});

test('v3.2.0 recipes: SolidStart + Qwik form configs valid', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  for (const [file, framework, marker] of [
    ['examples/solidstart/form-states.config.json', 'solidstart', '[role=alert]'],
    ['examples/qwik/form-states.config.json', 'qwik', '[role=alert]'],
  ]) {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
    assert.equal(cfg.framework, framework, file);
    for (const key of Object.keys(cfg)) if (key !== '$schema') assert.ok(key in schema.properties, `${file}: ${key}`);
    assert.equal(cfg.scenarios.length, 2, file);
    const types = cfg.scenarios.flatMap((s) => s.actions.map((a) => a.type));
    for (const t of ['fill', 'click', 'waitForSelector', 'assertVisible']) assert.ok(types.includes(t), `${file}: ${t}`);
    assert.ok(JSON.stringify(cfg.scenarios).includes(marker), `${file}: ${marker}`);
    assert.ok(cfg.scenarios[0].actions.some((a) => a.type === 'fill' && a.value === 'not-an-email'), file);
  }
  assert.match(fs.readFileSync(path.join(root, 'examples/solidstart/README.md'), 'utf8'), /form-states\.config\.json/);
  assert.match(fs.readFileSync(path.join(root, 'examples/qwik/README.md'), 'utf8'), /form-states\.config\.json/);
  const index = fs.readFileSync(path.join(root, 'examples/README.md'), 'utf8');
  assert.match(index, /SolidStart adapter:.*form-state recipe/);
  assert.match(index, /Qwik City adapter:.*form-state recipe/);
});

test('current surfaces (v3.2.0 fixtures, pins at 3.7.0): version, docs EN/MM, community, embedded fonts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.7.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.7.0'); assert.equal(lock.packages[''].version, '3.7.0');
  for (const f of ['README.md', 'CHANGELOG.md', 'skills/shotverdict/SKILL.md', 'community/PRODUCT-HUNT.md'])
    assert.ok(fs.readFileSync(path.join(root, f), 'utf8').includes('3.7.0'), f);
  const en = fs.readFileSync(path.join(root, 'docs/index.html'), 'utf8');
  const mm = fs.readFileSync(path.join(root, 'docs/mm/index.html'), 'utf8');
  assert.match(en, /New in v3\.3\.0/); assert.match(mm, /v3\.3\.0 အသစ်များ/);
  assert.match(en, /Kannada/); assert.match(mm, /Gujarati/);
  assert.match(en, /<div class="tile"><div class="num">24<\/div>/);
  assert.match(mm, /<div class="tile"><div class="num">24<\/div>/);
  for (const lang of ['', 'mm/']) {
    for (const page of ['index', 'getting-started', 'checks', 'usage', 'complex-scripts', 'flutter', 'ci', 'integrations', 'community']) {
      const html = fs.readFileSync(path.join(root, 'docs', lang, `${page}.html`), 'utf8');
      assert.ok(html.includes('<span class="ver">v3.7.0</span>'), `${lang}${page}`);
      assert.ok(html.includes('ShotVerdict v3.7.0'), `${lang}${page} footer`);
    }
  }
  const seeds = fs.readFileSync(path.join(root, 'community/GOOD-FIRST-ISSUES.md'), 'utf8');
  assert.match(seeds, /landed in v3\.3\.0/);
  assert.ok(!/clean Kannada page/.test(seeds), 'landed seed removed');
  assert.ok(!/clean Gujarati page/.test(seeds), 'landed seed removed');
  assert.ok(!/SolidStart form states/.test(seeds), 'landed seed removed');
  assert.ok(!/Qwik City form states/.test(seeds), 'landed seed removed');
  for (const [fixture, marker] of [['clean-kannada.html', 'kannada-subset'], ['clean-gujarati.html', 'gujarati-subset']]) {
    const html = fs.readFileSync(path.join(root, 'fixtures', fixture), 'utf8');
    const m = html.match(new RegExp(`/\\*${marker}\\*/url\\(data:font/woff2;base64,([A-Za-z0-9+/=]+)\\)`));
    assert.ok(m && m[1].length > 1000, `${fixture} embedded font`);
  }
  const script = fs.readFileSync(path.join(root, 'scripts/make-fixture-fonts.py'), 'utf8');
  assert.match(script, /kannada-subset/); assert.match(script, /gujarati-subset/);
});
