import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('v2.5.0 version swept everywhere current (v2.2.0 dogfood kept)', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '3.4.0');
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, '3.4.0');
  assert.equal(lock.packages[''].version, '3.4.0');
  assert.match(read('src/branding.ts'), /VERSION = '3\.4\.0'/);
  assert.match(read('README.md'), /New in v2\.3\.0/);
  assert.match(read('README.md'), /hidecard\/shotverdict@v3\.4\.0/);
  const docs = ['index','getting-started','checks','usage','complex-scripts','flutter','ci','integrations','community'].flatMap((p) => [read(`docs/${p}.html`), read(`docs/mm/${p}.html`)]).join('\n');
  assert.match(docs, /<span class="ver">v3\.4\.0<\/span>/);
  assert.match(docs, /New in v2\.3\.0/);
  assert.match(docs, /v2\.3\.0 အသစ်များ/);
  assert.match(read('CHANGELOG.md'), /## v2\.3\.0/);
  // showcase screenshots stay honestly labelled as the v2.1.0 run
  assert.match(read('README.md'), /real v2\.1\.0 run/);
});

test('dogfood workflow: live sites, artifact, fail only on INCOMPLETE', () => {
  assert.ok(existsSync(new URL('../.github/workflows/dogfood.yml', import.meta.url)));
  const wf = read('.github/workflows/dogfood.yml');
  assert.match(wf, /workflow_dispatch/);
  assert.match(wf, /schedule:/);
  assert.match(wf, /ubuntu-24\.04/);
  assert.match(wf, /https:\/\/hidecard\.github\.io\/shotverdict\//);
  assert.match(wf, /https:\/\/www\.atuthin\.com\//);
  assert.match(wf, /--network-policy public-only/);
  assert.match(wf, /upload-artifact@v4/);
  assert.match(wf, /GITHUB_STEP_SUMMARY/);
  // exit 2 (INCOMPLETE) fails; exit 1 (findings) must not
  assert.match(wf, /if \[ "\$code" = "2" \]/);
  assert.doesNotMatch(wf, /if \[ "\$code" = "1" \]/);
  assert.match(wf, /permissions:\s*\n\s+contents: read/);
});

test('Product Hunt draft: honest, within limits, current version', () => {
  const ph = read('community/PRODUCT-HUNT.md');
  assert.match(ph, /v2\.5\.0/);
  assert.match(ph, /28 checks/);
  assert.match(ph, /not a pentest/);
  assert.match(ph, /npx shotverdict@latest check http:\/\/localhost:3000/);
  assert.doesNotMatch(ph, /\b\d+ (users|customers|downloads|stars)\b/i);
  const tagline = ph.split('## Tagline')[1].split('##')[0].trim().split('\n').pop().trim();
  assert.ok(tagline.length <= 60, `tagline ${tagline.length} chars`);
  const desc = ph.split('## Description')[1].split('##')[0]
    .replace(/\(500 chars max\)/, '').trim().replace(/\s+/g, ' ');
  assert.ok(desc.length <= 500, `description ${desc.length} chars`);
});
