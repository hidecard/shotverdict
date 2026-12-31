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

function checksFor(result, routeSuffix) {
  return result.findings.filter((f) => f.route.endsWith(routeSuffix)).map((f) => f.check);
}

test('each broken fixture is caught by its check (phone, light)', async () => {
  const cases = [
    ['broken-overflow.html', 'horizontal-overflow'],
    ['broken-clipped.html', 'text-clipped'],
    ['broken-button-overflow.html', 'text-overflow'],
    ['broken-contrast.html', 'contrast'],
    ['broken-tap-target.html', 'tap-target'],
    ['broken-overlap.html', 'overlap'],
    ['broken-image.html', 'broken-image'],
    ['broken-image.html', 'stretched-image'],
    ['broken-console.html', 'console-error'],
    ['broken-tofu.html', 'tofu-glyph'],
    ['broken-line-clipping.html', 'line-clipping'],
  ];
  const targets = [...new Set(cases.map(([file]) => `${server.baseUrl}/${file}`))];
  const result = await runChecks({ targets, viewports: [PHONE], themes: ['light'] });
  for (const [file, check] of cases) {
    assert.ok(
      checksFor(result, file).includes(check),
      `expected ${check} on ${file}, got: ${checksFor(result, file).join(', ') || '(none)'}`
    );
  }
  // Findings carry the evidence contract: route, viewport, theme, selector, measured, fix hint.
  for (const f of result.findings) {
    assert.ok(f.route && f.viewport.name === 'phone' && f.theme === 'light');
    assert.ok(f.selector, 'finding has a selector');
    assert.ok(f.measured && Object.keys(f.measured).length > 0, 'finding has measured values');
    assert.ok(f.fixHint, 'finding has a fix hint');
  }
});

test('contrast is checked per theme: dark-only failure appears only in dark', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-contrast.html`],
    viewports: [DESKTOP],
    themes: ['light', 'dark'],
  });
  const light = result.findings.filter((f) => f.theme === 'light' && f.check === 'contrast');
  const dark = result.findings.filter((f) => f.theme === 'dark' && f.check === 'contrast');
  assert.ok(light.some((f) => f.selector === '#low-light'), 'light failure caught in light theme');
  assert.ok(!light.some((f) => f.selector === '#low-dark'), 'dark-only text passes in light theme');
  assert.ok(dark.some((f) => f.selector === '#low-dark'), 'dark-only failure caught in dark theme');
  const measured = dark.find((f) => f.selector === '#low-dark').measured;
  assert.ok(measured.contrastRatio < 4.5 && measured.requiredRatio === 4.5);
});

test('tap-target check only applies at phone width', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-tap-target.html`],
    viewports: [DESKTOP],
    themes: ['light'],
  });
  assert.ok(!result.findings.some((f) => f.check === 'tap-target'));
});

test('clean fixtures stay silent across the full 4-render matrix', async () => {
  const result = await runChecks({
    targets: [
      `${server.baseUrl}/clean.html`,
      `${server.baseUrl}/clean-2.html`,
      `${server.baseUrl}/clean-myanmar.html`,
      `${server.baseUrl}/clean-details.html`,
    ],
    viewports: [PHONE, DESKTOP],
    themes: ['light', 'dark'],
  });
  assert.equal(result.renders.length, 16);
  assert.deepEqual(
    result.findings.map((f) => `${f.route} ${f.viewport.name}/${f.theme} ${f.check} ${f.selector}: ${f.message}`),
    []
  );
  assert.equal(result.summary.errors, 0);
});

test('ignoreSelectors and severityOverrides are honoured', async () => {
  const target = `${server.baseUrl}/broken-all.html`;
  const ignored = await runChecks({
    targets: [target],
    viewports: [PHONE],
    themes: ['light'],
    ignoreSelectors: ['#culprit', '#clipped', '#cramped', '#low-contrast', '#tiny-button', '#missing', '#stretched'],
    severityOverrides: { overlap: 'off', 'console-error': 'off' },
  });
  assert.deepEqual(ignored.findings, []);

  const downgraded = await runChecks({
    targets: [`${server.baseUrl}/broken-overflow.html`],
    viewports: [PHONE],
    themes: ['light'],
    severityOverrides: { 'horizontal-overflow': 'warn' },
  });
  assert.ok(downgraded.findings.length > 0);
  assert.ok(downgraded.findings.every((f) => f.severity === 'warn'));
  assert.equal(downgraded.summary.errors, 0);
});
