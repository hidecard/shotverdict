// v3.0.0: multi-page docs (EN + MM under mm/), Tamil/Sinhala
// coverage + clean fixtures, SvelteKit/Nuxt form recipes.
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

for (const fixture of ['clean-tamil.html', 'clean-sinhala.html']) {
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

test('v3.0.0 Tamil/Sinhala coverage in probe + Flutter estimate', () => {
  const probe = fs.readFileSync(path.join(root, 'dist/probe.js'), 'utf8');
  assert.match(probe, /Tamil/); assert.match(probe, /0x0b80/);
  assert.match(probe, /Sinhala/); assert.match(probe, /0x0d80/);
  assert.equal(estimateTextWidthPx('த', 100), 65);
  assert.equal(estimateTextWidthPx('අ', 100), 65);
});

test('v3.0.0 recipes: SvelteKit + Nuxt form configs valid', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'shotverdict.config.schema.json'), 'utf8'));
  for (const [file, framework, marker] of [
    ['examples/sveltekit/form-actions.config.json', 'sveltekit', '[data-form-error]'],
    ['examples/nuxt/form-states.config.json', 'nuxt', '[role=alert]'],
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
  assert.match(fs.readFileSync(path.join(root, 'examples/sveltekit/README.md'), 'utf8'), /form-actions\.config\.json/);
  assert.match(fs.readFileSync(path.join(root, 'examples/nuxt/README.md'), 'utf8'), /form-states\.config\.json/);
});

const PAGES = ['index', 'getting-started', 'checks', 'usage', 'complex-scripts',
  'flutter', 'ci', 'integrations', 'community'];

test('v3.0.0 docs: multi-page EN/MM, own nav, no mixed panels, links resolve', () => {
  for (const lang of ['en', 'mm']) {
    for (const page of PAGES) {
      const file = lang === 'en' ? `docs/${page}.html` : `docs/mm/${page}.html`;
      const html = fs.readFileSync(path.join(root, file), 'utf8');
      assert.ok(html.includes(`<html lang="${lang === 'en' ? 'en' : 'my'}">`), file);
      assert.ok(!html.includes('data-lang-panel'), `${file}: no mixed panels`);
      assert.ok(html.includes('<span class="ver">v3.8.0</span>'), file);
      assert.ok(html.includes('class="sidebar"') && html.includes('id="mobile-nav"'), file);
      assert.ok(html.includes('class="pager"'), file);
      // nav links to every page; language link to same page other language
      for (const p of PAGES) assert.ok(html.includes(`href="${p}.html"`), `${file} nav ${p}`);
      const other = lang === 'en' ? `href="mm/${page}.html"` : `href="../${page}.html"`;
      assert.ok(html.includes(other), `${file} lang link`);
      assert.ok(html.includes(lang === 'en' ? 'href="styles.css"' : 'href="../styles.css"'), file);
      assert.ok(html.includes(lang === 'en' ? 'src="app.js"' : 'src="../app.js"'), file);
      // every internal href resolves (file + anchor)
      for (const href of html.matchAll(/href="([^"]+)"/g)) {
        const h = href[1];
        if (/^(https?:|data:|mailto:)/.test(h)) continue;
        const [rel, frag] = h.split('#');
        const target = rel ? path.join(root, path.dirname(file), rel) : path.join(root, file);
        assert.ok(fs.existsSync(target), `${file} -> ${h}`);
        if (frag && target.endsWith('.html'))
          assert.ok(fs.readFileSync(target, 'utf8').includes(`id="${frag}"`), `${file} -> ${h} anchor`);
      }
    }
  }
  const en = fs.readFileSync(path.join(root, 'docs/index.html'), 'utf8');
  const mm = fs.readFileSync(path.join(root, 'docs/mm/index.html'), 'utf8');
  assert.match(en, /New in v3\.0\.0/); assert.match(mm, /v3\.0\.0 အသစ်များ/);
  assert.match(en, /Tamil/); assert.match(mm, /Sinhala/);
  // legacy redirects on both home pages
  assert.match(en, /mm\/index\.html/); assert.match(mm, /\.\.\/index\.html/);
  assert.match(en, /'checks':'checks\.html#checks'/);
  // MM checks page has all 28 check articles like EN
  for (const f of ['docs/checks.html', 'docs/mm/checks.html']) {
    const ids = fs.readFileSync(path.join(root, f), 'utf8').match(/<article class="check" id="check-/g) || [];
    assert.equal(ids.length, 28, f);
  }
  const app = fs.readFileSync(path.join(root, 'docs/app.js'), 'utf8');
  assert.ok(!app.includes('data-lang-panel'), 'app.js single-language pages');
});

test('v3.0.0 surfaces: version, community, embedded fonts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.8.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.8.0'); assert.equal(lock.packages[''].version, '3.8.0');
  for (const f of ['README.md', 'CHANGELOG.md', 'skills/shotverdict/SKILL.md', 'community/PRODUCT-HUNT.md'])
    assert.ok(fs.readFileSync(path.join(root, f), 'utf8').includes('3.8.0'), f);
  const seeds = fs.readFileSync(path.join(root, 'community/GOOD-FIRST-ISSUES.md'), 'utf8');
  assert.match(seeds, /landed in v3\.0\.0/);
  assert.ok(!/clean Tamil page/.test(seeds), 'landed seed removed');
  assert.ok(!/SvelteKit form actions/.test(seeds), 'landed seed removed');
  for (const [fixture, marker] of [['clean-tamil.html', 'tamil-subset'], ['clean-sinhala.html', 'sinhala-subset']]) {
    const html = fs.readFileSync(path.join(root, 'fixtures', fixture), 'utf8');
    const m = html.match(new RegExp(`/\\*${marker}\\*/url\\(data:font/woff2;base64,([A-Za-z0-9+/=]+)\\)`));
    assert.ok(m && m[1].length > 1000, `${fixture} embedded font`);
  }
  const script = fs.readFileSync(path.join(root, 'scripts/make-fixture-fonts.py'), 'utf8');
  assert.match(script, /tamil-subset/); assert.match(script, /sinhala-subset/);
});
