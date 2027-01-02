// v2.8.0: Arabic/Devanagari clean fixtures, Django/Rails form-state
// recipes, docs EN/MM sweep.
import assert from 'node:assert/strict';
import * as fs from 'fs'; import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import { runChecks } from '../dist/index.js';
import { DESKTOP, PHONE, startFixtureServer } from './helpers.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let server;
before(async () => { server = await startFixtureServer(); });
after(async () => { await server.close(); });

for (const fixture of ['clean-arabic.html', 'clean-devanagari.html']) {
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

test('v2.8.0 recipes: Django form-states + Rails Turbo form configs valid', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  for (const [file, framework, marker] of [
    ['examples/django/form-states.config.json', 'django', '.errorlist'],
    ['examples/rails/turbo-form.config.json', 'rails', 'turbo-frame'],
  ]) {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
    assert.equal(cfg.framework, framework, file);
    for (const key of Object.keys(cfg)) if (key !== '$schema') assert.ok(key in schema.properties, `${file}: ${key}`);
    assert.equal(cfg.scenarios.length, 2, file);
    const types = cfg.scenarios.flatMap((s) => s.actions.map((a) => a.type));
    for (const t of ['fill', 'click', 'waitForSelector', 'assertVisible']) assert.ok(types.includes(t), `${file}: ${t}`);
    assert.ok(JSON.stringify(cfg.scenarios).includes(marker), `${file}: ${marker}`);
    // Never submits a valid form: the only submit follows an invalid email.
    const submit = cfg.scenarios[0].actions;
    assert.ok(submit.some((a) => a.type === 'fill' && a.value === 'not-an-email'), file);
  }
  assert.match(fs.readFileSync(path.join(root, 'examples/django/README.md'), 'utf8'), /form-states\.config\.json/);
  assert.match(fs.readFileSync(path.join(root, 'examples/rails/README.md'), 'utf8'), /turbo-form\.config\.json/);
});

test('current surfaces (v2.8.0 fixtures, pins at 3.6.0): version, docs EN/MM, community, embedded fonts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.6.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.6.0'); assert.equal(lock.packages[''].version, '3.6.0');
  const docs = fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
  assert.match(docs, /New in v2\.9\.0/); assert.match(docs, /v2\.9\.0 အသစ်များ/);
  assert.match(docs, /<span class="ver">v3\.6\.0<\/span>/);
  assert.match(docs, /ShotVerdict v3\.6\.0/);
  for (const f of ['README.md', 'CHANGELOG.md', 'skills/shotverdict/SKILL.md', 'community/PRODUCT-HUNT.md'])
    assert.ok(fs.readFileSync(path.join(root, f), 'utf8').includes('3.6.0'), f);
  const seeds = fs.readFileSync(path.join(root, 'community/GOOD-FIRST-ISSUES.md'), 'utf8');
  assert.match(seeds, /landed in v2\.9\.0/);
  assert.ok(!/clean Arabic-only page/.test(seeds), 'landed seed removed');
  for (const [fixture, marker] of [['clean-arabic.html', 'arabic-subset'], ['clean-devanagari.html', 'devanagari-subset']]) {
    const html = fs.readFileSync(path.join(root, 'fixtures', fixture), 'utf8');
    const m = html.match(new RegExp(`/\\*${marker}\\*/url\\(data:font/woff2;base64,([A-Za-z0-9+/=]+)\\)`));
    assert.ok(m && m[1].length > 1000, `${fixture} embedded font`);
  }
  assert.match(fs.readFileSync(path.join(root, 'fixtures/clean-arabic.html'), 'utf8'), /dir="rtl"/);
  const script = fs.readFileSync(path.join(root, 'scripts/make-fixture-fonts.py'), 'utf8');
  assert.match(script, /arabic-subset/); assert.match(script, /devanagari-subset/);
});
