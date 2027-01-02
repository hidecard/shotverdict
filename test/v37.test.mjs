// v3.7.0: Mongolian/Tibetan coverage + clean fixtures,
// Laravel Livewire file-upload recipe, docs/community sweep
// (incl. dev.to/Reddit update drafts, not posted).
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

for (const fixture of ['clean-mongolian.html', 'clean-tibetan.html']) {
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

test('v3.7.0 Mongolian/Tibetan coverage in probe + Flutter estimate', () => {
  const probe = fs.readFileSync(path.join(root, 'dist/probe.js'), 'utf8');
  assert.match(probe, /Mongolian/); assert.match(probe, /0x1800/);
  assert.match(probe, /Tibetan/); assert.match(probe, /0x0f00/);
  assert.equal(estimateTextWidthPx('ᠮ', 100), 65);
  assert.equal(estimateTextWidthPx('བ', 100), 65);
  const mongolian = fs.readFileSync(path.join(root, 'fixtures/clean-mongolian.html'), 'utf8');
  assert.ok(mongolian.includes('᠑') && mongolian.includes('᠒') && mongolian.includes('᠓'), 'Mongolian digits');
  assert.match(mongolian, /vertical/, 'honest vertical-script note');
  const tibetan = fs.readFileSync(path.join(root, 'fixtures/clean-tibetan.html'), 'utf8');
  assert.ok(tibetan.includes('བསྒྲུབ'), 'stacked subjoined consonants');
  assert.ok(tibetan.includes('༡') && tibetan.includes('༢') && tibetan.includes('༣'), 'Tibetan digits');
});

test('v3.7.0 recipe: Laravel Livewire file-upload config valid', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'examples/laravel/livewire-upload.config.json'), 'utf8'));
  assert.equal(cfg.framework, 'laravel');
  for (const key of Object.keys(cfg)) if (key !== '$schema') assert.ok(key in schema.properties, key);
  assert.equal(cfg.scenarios.length, 2);
  const types = cfg.scenarios.flatMap((s) => s.actions.map((a) => a.type));
  for (const t of ['upload', 'waitForSelector', 'assertVisible']) assert.ok(types.includes(t), t);
  assert.ok(!types.includes('click'), 'form never submitted');
  const text = JSON.stringify(cfg.scenarios);
  assert.ok(text.includes('input[type=file]'), 'wire:model file input');
  assert.ok(text.includes('.upload-entry'), 'selected state');
  assert.ok(text.includes('progress'), 'progress state');
  assert.ok(text.includes('examples/laravel/upload-sample.txt'), 'bundled throwaway sample');
  assert.ok(fs.existsSync(path.join(root, 'examples/laravel/upload-sample.txt')));
  const readme = fs.readFileSync(path.join(root, 'examples/laravel/README.md'), 'utf8');
  assert.match(readme, /livewire-upload\.config\.json/);
  assert.match(readme, /wire:loading/);
  assert.match(readme, /NOT submitted/);
  assert.match(readme, /throwaway/);
  assert.match(readme, /dev\/test/);
  assert.match(fs.readFileSync(path.join(root, 'examples/README.md'), 'utf8'), /Laravel adapter:.*Livewire file-upload recipes/);
});

test('v3.7.0 surfaces: version, docs EN/MM all pages, community, drafts, embedded fonts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.7.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.7.0'); assert.equal(lock.packages[''].version, '3.7.0');
  for (const f of ['README.md', 'CHANGELOG.md', 'skills/shotverdict/SKILL.md', 'community/PRODUCT-HUNT.md', 'community/DEVTO-UPDATE.md', 'community/REDDIT-UPDATE.md'])
    assert.ok(fs.readFileSync(path.join(root, f), 'utf8').includes('3.7.0'), f);
  for (const f of ['community/DEVTO-UPDATE.md', 'community/REDDIT-UPDATE.md']) {
    const draft = fs.readFileSync(path.join(root, f), 'utf8');
    assert.match(draft, /maker here/, `${f} maker disclosure`);
    assert.match(draft, /24 complex scripts/, `${f} script count`);
    assert.ok(draft.includes('Mongolian') && draft.includes('Tibetan'), `${f} scripts`);
    assert.match(draft, /Livewire/, `${f} recipe`);
    assert.ok(draft.includes('https://github.com/hidecard/shotverdict'), `${f} link`);
    assert.match(draft, /not posted/, `${f} draft label`);
  }
  const en = fs.readFileSync(path.join(root, 'docs/index.html'), 'utf8');
  const mm = fs.readFileSync(path.join(root, 'docs/mm/index.html'), 'utf8');
  assert.match(en, /New in v3\.7\.0/); assert.match(mm, /v3\.7\.0 အသစ်များ/);
  assert.match(en, /Mongolian/); assert.match(mm, /Tibetan/);
  assert.match(en, /<div class="tile"><div class="num">24<\/div>/);
  assert.match(mm, /<div class="tile"><div class="num">24<\/div>/);
  for (const lang of ['', 'mm/']) {
    for (const page of ['index', 'getting-started', 'checks', 'usage', 'complex-scripts', 'flutter', 'ci', 'integrations', 'community']) {
      const html = fs.readFileSync(path.join(root, 'docs', lang, `${page}.html`), 'utf8');
      assert.ok(html.includes('<span class="ver">v3.7.0</span>'), `${lang}${page}`);
      assert.ok(html.includes('ShotVerdict v3.7.0'), `${lang}${page} footer`);
      assert.ok(!html.includes('v3.6.0</span>'), `${lang}${page} stale badge`);
    }
    for (const page of ['checks', 'complex-scripts', 'flutter']) {
      const html = fs.readFileSync(path.join(root, 'docs', lang, `${page}.html`), 'utf8');
      assert.ok(html.includes('Mongolian') && html.includes('Tibetan'), `${lang}${page} script list`);
    }
  }
  const seeds = fs.readFileSync(path.join(root, 'community/GOOD-FIRST-ISSUES.md'), 'utf8');
  assert.match(seeds, /landed in v3\.7\.0/);
  assert.match(seeds, /landed in v3\.6\.0/, 'older history kept');
  assert.ok(!/clean Mongolian page/.test(seeds), 'landed seed removed');
  assert.ok(!/clean Tibetan page/.test(seeds), 'landed seed removed');
  assert.ok(!/Laravel Livewire file-upload states/.test(seeds), 'landed seed removed');
  assert.match(seeds, /clean Thaana page/, 'new seed');
  assert.match(seeds, /clean Syriac page/, 'new seed');
  assert.match(seeds, /Laravel Livewire interaction states/, 'new seed');
  for (const [fixture, marker] of [['clean-mongolian.html', 'mongolian-subset'], ['clean-tibetan.html', 'tibetan-subset']]) {
    const html = fs.readFileSync(path.join(root, 'fixtures', fixture), 'utf8');
    const m = html.match(new RegExp(`/\\*${marker}\\*/url\\(data:font/woff2;base64,([A-Za-z0-9+/=]+)\\)`));
    assert.ok(m && m[1].length > 1000, `${fixture} embedded font`);
  }
  const script = fs.readFileSync(path.join(root, 'scripts/make-fixture-fonts.py'), 'utf8');
  assert.match(script, /mongolian-subset/); assert.match(script, /tibetan-subset/);
});
