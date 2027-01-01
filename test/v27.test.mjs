// v2.7.0: community fixtures (Vue/Svelte/Khmer/Lao clean pages),
// LiveView form-state + baseline-in-CI recipes, docs EN/MM sweep.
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

for (const fixture of ['clean-vue.html', 'clean-svelte.html', 'clean-khmer.html', 'clean-lao.html']) {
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

test('v2.7.0 recipes: LiveView form config + baseline Action recipe valid', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'examples/phoenix/liveview-form.config.json'), 'utf8'));
  assert.equal(cfg.framework, 'phoenix');
  for (const key of Object.keys(cfg)) if (key !== '$schema') assert.ok(key in schema.properties, key);
  assert.equal(cfg.scenarios.length, 2);
  const types = cfg.scenarios.flatMap((s) => s.actions.map((a) => a.type));
  for (const t of ['fill', 'click', 'waitForSelector', 'assertVisible']) assert.ok(types.includes(t), t);
  const yml = fs.readFileSync(path.join(root, 'examples/github-action/baseline.yml'), 'utf8');
  assert.match(yml, /hidecard\/shotverdict@v3\.0\.0/);
  assert.match(yml, /baseline: shotverdict-baseline\.json/);
  assert.match(yml, /--write-baseline/);
  const action = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');
  assert.match(action, /^\s+baseline:/m);
});

test('current surfaces (v2.7.0 fixtures, pins at 3.0.0): version, docs EN/MM, community, pins', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.0.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.0.0'); assert.equal(lock.packages[''].version, '3.0.0');
  const docs = fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
  assert.match(docs, /New in v2\.9\.0/); assert.match(docs, /v2\.9\.0 အသစ်များ/);
  assert.match(docs, /<span class="ver">v3\.0\.0<\/span>/);
  assert.match(docs, /ShotVerdict v3\.0\.0/);
  for (const f of ['README.md', 'CHANGELOG.md', 'skills/shotverdict/SKILL.md', 'community/PRODUCT-HUNT.md'])
    assert.ok(fs.readFileSync(path.join(root, f), 'utf8').includes('3.0.0'), f);
  const seeds = fs.readFileSync(path.join(root, 'community/GOOD-FIRST-ISSUES.md'), 'utf8');
  assert.match(seeds, /landed in v2\.9\.0/);
  assert.ok(!/clean Vue\/Nuxt-content page\*\* — like/.test(seeds), 'landed seed removed');
  // Embedded subset fonts present (real glyphs, not placeholders).
  for (const [fixture, marker] of [['clean-khmer.html', 'khmer-subset'], ['clean-lao.html', 'lao-subset']]) {
    const html = fs.readFileSync(path.join(root, 'fixtures', fixture), 'utf8');
    const m = html.match(new RegExp(`/\\*${marker}\\*/url\\(data:font/woff2;base64,([A-Za-z0-9+/=]+)\\)`));
    assert.ok(m && m[1].length > 1000, `${fixture} embedded font`);
  }
});
