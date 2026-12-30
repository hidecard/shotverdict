import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseViewportFlag, resolveOptions, resolveTargets } from '../dist/index.js';

test('resolveTargets: CLI url only', () => {
  assert.deepEqual(resolveTargets('http://localhost:3000/', {}), ['http://localhost:3000/']);
});

test('resolveTargets: config routes resolve against CLI url or baseUrl', () => {
  assert.deepEqual(
    resolveTargets('http://localhost:3000', { routes: ['/', '/pricing'] }),
    ['http://localhost:3000/', 'http://localhost:3000/pricing']
  );
  assert.deepEqual(
    resolveTargets(undefined, { baseUrl: 'https://example.com', routes: ['/about'] }),
    ['https://example.com/about']
  );
  assert.deepEqual(
    resolveTargets(undefined, { routes: ['https://example.com/x'] }),
    ['https://example.com/x']
  );
});

test('resolveTargets: relative route without base is an error', () => {
  assert.throws(() => resolveTargets(undefined, { routes: ['/pricing'] }), /relative/);
  assert.throws(() => resolveTargets(undefined, {}), /No URL given/);
});

test('resolveOptions: defaults are phone+desktop, light+dark', () => {
  const options = resolveOptions('http://localhost:3000', {});
  assert.deepEqual(options.viewports.map((v) => v.name), ['phone', 'desktop']);
  assert.deepEqual(options.viewports.map((v) => `${v.width}x${v.height}`), ['390x844', '1280x800']);
  assert.deepEqual(options.themes, ['light', 'dark']);
  assert.equal(options.outputDir, 'shotverdict-report');
});

test('parseViewportFlag', () => {
  assert.deepEqual(parseViewportFlag('phone:390x844'), { name: 'phone', width: 390, height: 844 });
  assert.deepEqual(parseViewportFlag('768x1024'), { name: '768x1024', width: 768, height: 1024 });
  assert.throws(() => parseViewportFlag('big'), /Invalid --viewport/);
});

test('resolveOptions: expandPercent and failOn from config, CLI wins', () => {
  const fromConfig = resolveOptions('http://localhost:3000', { expandPercent: 40, failOn: 'warn' });
  assert.equal(fromConfig.expandPercent, 40);
  assert.equal(fromConfig.failOn, 'warn');

  const cliWins = resolveOptions(
    'http://localhost:3000',
    { expandPercent: 40, failOn: 'warn' },
    { expandPercent: 0, failOn: 'never' }
  );
  assert.equal(cliWins.expandPercent, 0);
  assert.equal(cliWins.failOn, 'never');

  const defaults = resolveOptions('http://localhost:3000', {});
  assert.equal(defaults.expandPercent, 0);
  assert.equal(defaults.failOn, 'error');
});

test('resolveOptions: invalid expandPercent / failOn are errors', () => {
  assert.throws(() => resolveOptions('http://localhost:3000', { expandPercent: 500 }), /expandPercent/);
  assert.throws(() => resolveOptions('http://localhost:3000', { expandPercent: -5 }), /expandPercent/);
  assert.throws(() => resolveOptions('http://localhost:3000', { failOn: 'sometimes' }), /failOn/);
});
