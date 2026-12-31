import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { runChecks } from '../dist/index.js';
import { DESKTOP, PHONE, startFixtureServer } from './helpers.mjs';

let server;
before(async () => {
  server = await startFixtureServer();
});
after(async () => {
  await server.close();
});

test('tofu-glyph catches missing Myanmar/Thai/Arabic glyphs, spares real font and Latin', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-tofu.html`],
    viewports: [PHONE],
    themes: ['light'],
  });
  const tofu = result.findings.filter((f) => f.check === 'tofu-glyph');
  assert.deepEqual(
    tofu.map((f) => f.selector).sort(),
    ['#tofu-arabic', '#tofu-myanmar', '#tofu-thai']
  );
  for (const f of tofu) {
    assert.equal(f.severity, 'error');
    assert.ok(f.measured.missingCount > 0, 'reports how many characters are missing');
    assert.match(f.measured.missingChars, /U\+[0-9A-F]{4}/);
    assert.ok(f.measured.scripts, 'names the script');
  }
  const myanmar = tofu.find((f) => f.selector === '#tofu-myanmar');
  assert.equal(myanmar.measured.scripts, 'Myanmar');
  // Same Myanmar text in a real Myanmar font, and Latin in the tofu
  // stack, must not be flagged.
  assert.ok(!result.findings.some((f) => f.selector === '#real-myanmar'));
  assert.ok(!result.findings.some((f) => f.selector === '#latin-ok'));
});

test('line-clipping catches tight Myanmar/Thai leading, spares roomy leading', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-line-clipping.html`],
    viewports: [PHONE],
    themes: ['light'],
  });
  const clipped = result.findings.filter((f) => f.check === 'line-clipping');
  assert.deepEqual(
    clipped.map((f) => f.selector).sort(),
    ['#tight-myanmar', '#tight-thai']
  );
  for (const f of clipped) {
    assert.equal(f.severity, 'warn');
    assert.ok(f.measured.inkHeightPx > f.measured.lineHeightPx);
    assert.ok(f.measured.excessPx >= 3);
  }
  assert.ok(!result.findings.some((f) => f.selector.startsWith('#roomy')));
  // Tight leading is reported once, as line-clipping, not also as
  // generic text-clipped.
  assert.ok(
    !result.findings.some((f) => f.check === 'text-clipped' && f.selector === '#tight-myanmar')
  );
});

test('clean Myanmar page stays silent across the full 4-render matrix', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean-myanmar.html`],
    viewports: [PHONE, DESKTOP],
    themes: ['light', 'dark'],
  });
  assert.equal(result.renders.length, 4);
  assert.deepEqual(
    result.findings.map((f) => `${f.viewport.name}/${f.theme} ${f.check} ${f.selector}: ${f.message}`),
    []
  );
});

test('clean Thai and Khmer page stays silent across the full 4-render matrix', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean-thai-khmer.html`],
    viewports: [PHONE, DESKTOP],
    themes: ['light', 'dark'],
  });
  assert.equal(result.renders.length, 4);
  assert.deepEqual(
    result.findings.map((f) => `${f.viewport.name}/${f.theme} ${f.check} ${f.selector}: ${f.message}`),
    []
  );
});

test('expansion mode: nav fits normally, overflows only in the +40% render', async () => {
  const target = `${server.baseUrl}/expansion-nav.html`;

  const normal = await runChecks({ targets: [target], viewports: [PHONE], themes: ['light'] });
  assert.equal(normal.renders.length, 1);
  assert.deepEqual(normal.findings, [], 'nav fits at normal text length');

  const expanded = await runChecks({
    targets: [target],
    viewports: [PHONE],
    themes: ['light'],
    expandPercent: 40,
  });
  assert.equal(expanded.renders.length, 2, 'normal + expansion render');
  const normalRender = expanded.renders.find((r) => !r.expansionPercent);
  const expansionRender = expanded.renders.find((r) => r.expansionPercent === 40);
  assert.ok(normalRender && expansionRender);
  assert.deepEqual(normalRender.findings, [], 'normal render still clean');
  const overflow = expansionRender.findings.filter((f) => f.check === 'horizontal-overflow');
  assert.ok(overflow.length > 0, 'expanded nav overflows the phone viewport');
  for (const f of expansionRender.findings) {
    assert.equal(f.expansionPercent, 40, 'findings are tagged as expansion render');
  }
});
