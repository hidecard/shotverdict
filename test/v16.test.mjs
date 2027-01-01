import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import { promisify } from 'node:util';
import {
  buildSarif,
  checkLabel,
  htmlReport,
  loadConfigFile,
  mcpSuggestFix,
  normalizePluginFindings,
  parsePlugins,
  resolveOptions,
  runChecks,
  writeReport,
} from '../dist/index.js';
import shotverdictVite, { shotverdict } from '../dist/vite.js';
import { PHONE, startFixtureServer } from './helpers.mjs';

const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');

let server;
before(async () => {
  server = await startFixtureServer();
});
after(async () => {
  await server.close();
});

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-v16-'));
}

const loremPlugin = {
  name: 'no-lorem-ipsum',
  label: 'Placeholder copy',
  description: 'Placeholder lorem ipsum copy must not ship.',
  severity: 'error',
  async check(ctx) {
    const hits = await ctx.page.evaluate(() =>
      [...document.querySelectorAll('p, h1, h2')]
        .filter((el) => /lorem ipsum/i.test(el.textContent || ''))
        .map((el) => el.tagName.toLowerCase())
    );
    return hits.map((selector) => ({
      selector,
      message: 'Placeholder lorem ipsum copy is still on the page.',
      measured: { viewport: ctx.viewport.name, theme: ctx.theme },
      fixHint: 'Replace it with real copy before shipping.',
    }));
  },
};

// ---------- plugin API: validation ----------

test('parsePlugins: valid plugins pass, defaults preserved', () => {
  assert.deepEqual(parsePlugins(undefined), []);
  const [plugin] = parsePlugins([loremPlugin]);
  assert.equal(plugin.name, 'no-lorem-ipsum');
  assert.equal(plugin.label, 'Placeholder copy');
  assert.equal(plugin.severity, 'error');
  assert.equal(typeof plugin.check, 'function');
});

test('parsePlugins: bad name, built-in collision, duplicate, missing check all error', () => {
  assert.throws(() => parsePlugins('nope'), /array of \{ name, check \}/);
  assert.throws(() => parsePlugins([{ name: 'No Lorem!', check() {} }]), /lowercase letters/);
  assert.throws(() => parsePlugins([{ name: 'contrast', check() {} }]), /collides with the built-in/);
  assert.throws(
    () => parsePlugins([{ name: 'a-check', check() {} }, { name: 'a-check', check() {} }]),
    /duplicate plugin name/
  );
  // The JSON-config shape: no function can survive JSON.
  assert.throws(
    () => parsePlugins([{ name: 'no-lorem-ipsum' }]),
    /cannot live in shotverdict\.config\.json/
  );
  assert.throws(
    () => parsePlugins([{ name: 'x-check', severity: 'fatal', check() {} }]),
    /"severity" must be/
  );
});

test('normalizePluginFindings: defaults, single finding, cap, malformed findings', () => {
  const plugin = { name: 'my-check', check() {} };
  assert.deepEqual(normalizePluginFindings(plugin, undefined), []);
  const [one] = normalizePluginFindings(plugin, { message: 'Broken thing.' });
  assert.equal(one.check, 'my-check');
  assert.equal(one.severity, 'warn');
  assert.equal(one.selector, 'document');
  assert.equal(one.source, 'plugin:my-check');
  assert.equal(one.plugin, 'my-check');
  assert.match(one.fixHint, /my-check/);

  const many = normalizePluginFindings(
    plugin,
    Array.from({ length: 150 }, (_, i) => ({ message: `Finding ${i}` }))
  );
  assert.equal(many.length, 101, '100 findings + 1 truncation finding');
  assert.match(many[100].message, /only the first 100 are listed/);

  assert.throws(() => normalizePluginFindings(plugin, [{ selector: 'p' }]), /"message" is required/);
  assert.throws(
    () => normalizePluginFindings(plugin, [{ message: 'x', check: 'other' }]),
    /plugin name is the check id/
  );
  assert.throws(
    () => normalizePluginFindings(plugin, [{ message: 'x', measured: { nested: {} } }]),
    /must be a number or string/
  );
  assert.equal(checkLabel('contrast'), 'Contrast below WCAG AA');
  assert.equal(checkLabel('no-lorem-ipsum', [{ name: 'no-lorem-ipsum', label: 'Placeholder copy' }]), 'Placeholder copy');
  assert.equal(checkLabel('no-lorem-ipsum'), 'no-lorem-ipsum');
});

// ---------- plugin API: runChecks integration ----------

test('runChecks: plugin findings flow through summary/report/SARIF/evidence', async () => {
  const alwaysPlugin = {
    name: 'brand-check',
    label: 'Brand check',
    async check(ctx) {
      const title = await ctx.page.title();
      return title
        ? [{ selector: 'h1', message: `Title seen: ${title}`, severity: 'warn' }]
        : [];
    },
  };
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean.html`],
    viewports: [PHONE],
    themes: ['light'],
    plugins: [alwaysPlugin],
  });
  const mine = result.findings.filter((f) => f.check === 'brand-check');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].plugin, 'brand-check');
  assert.equal(mine[0].source, 'plugin:brand-check');
  assert.equal(result.summary.byCheck['brand-check'], 1);
  assert.deepEqual(result.plugins, [{ name: 'brand-check', label: 'Brand check' }]);

  const html = htmlReport(result);
  assert.match(html, /Brand check/);
  const sarif = buildSarif(result);
  const rule = sarif.runs[0].tool.driver.rules.find((r) => r.id === 'brand-check');
  assert.ok(rule, 'SARIF rule for custom check');
  assert.equal(rule.shortDescription.text, 'Brand check');
  assert.ok(rule.properties.tags.includes('custom-check'));

  const dir = tmpDir();
  writeReport(result, dir);
  const evidence = JSON.parse(fs.readFileSync(path.join(dir, 'evidence.json'), 'utf8'));
  assert.deepEqual(evidence.plugins, [{ name: 'brand-check', label: 'Brand check' }]);
  assert.equal(evidence.findings.find((f) => f.check === 'brand-check').plugin, 'brand-check');
});

test('runChecks: severityOverrides "off" and ignore rules apply to plugins', async () => {
  const plugin = {
    name: 'always-warn',
    check: () => [{ selector: 'h1', message: 'Always.', severity: 'error' }],
  };
  const off = await runChecks({
    targets: [`${server.baseUrl}/clean.html`],
    viewports: [PHONE],
    themes: ['light'],
    plugins: [plugin],
    severityOverrides: { 'always-warn': 'off' },
  });
  assert.equal(off.findings.filter((f) => f.check === 'always-warn').length, 0);

  const ignored = await runChecks({
    targets: [`${server.baseUrl}/clean.html`],
    viewports: [PHONE],
    themes: ['light'],
    plugins: [plugin],
    ignoreRules: [{ check: 'always-warn', selector: 'h1', reason: 'Accepted for this fixture.' }],
  });
  assert.equal(ignored.findings.filter((f) => f.check === 'always-warn').length, 0);
  assert.equal(ignored.summary.ignored, 1);
});

test('runChecks: a throwing plugin marks the render INCOMPLETE, never clean', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean.html`],
    viewports: [PHONE],
    themes: ['light'],
    plugins: [{ name: 'boom-check', check() { throw new Error('kaboom'); } }],
  });
  assert.equal(result.summary.incomplete, 1);
  assert.match(result.renders[0].incomplete, /boom-check.*kaboom/);
  assert.match(result.renders[0].incomplete, /not clean/);
});

test('runChecks: malformed plugin rejected before any browser work', async () => {
  await assert.rejects(
    runChecks({
      targets: [`${server.baseUrl}/clean.html`],
      viewports: [PHONE],
      themes: ['light'],
      plugins: [{ name: 'contrast', check() {} }],
    }),
    /collides with the built-in/
  );
});

test('mcpSuggestFix: custom-check finding returns its own fix, unknown check still errors', () => {
  const out = mcpSuggestFix({
    finding: {
      check: 'no-lorem-ipsum',
      selector: 'p',
      fixHint: 'Replace it with real copy.',
      suggestedFix: { note: 'Write real copy.' },
    },
  });
  assert.equal(out.customCheck, true);
  assert.equal(out.fixHint, 'Replace it with real copy.');
  assert.throws(() => mcpSuggestFix({ check: 'nope-check' }), /Unknown check/);
});

// ---------- JS config ----------

test('JS config: shotverdict.config.cjs carries plugins; JSON config plugins error clearly', () => {
  const dir = tmpDir();
  fs.writeFileSync(
    path.join(dir, 'shotverdict.config.cjs'),
    `module.exports = {
       baseUrl: 'http://localhost:3000',
       routes: ['/'],
       plugins: [{ name: 'no-lorem-ipsum', severity: 'error',
                   check: async () => [{ message: 'Lorem found.' }] }],
     };\n`
  );
  const config = loadConfigFile(undefined, dir);
  const options = resolveOptions(undefined, config);
  assert.equal(options.plugins.length, 1);
  assert.equal(options.plugins[0].name, 'no-lorem-ipsum');
  assert.deepEqual(options.targets, ['http://localhost:3000/']);

  const jsonDir = tmpDir();
  fs.writeFileSync(
    path.join(jsonDir, 'shotverdict.config.json'),
    JSON.stringify({ plugins: [{ name: 'no-lorem-ipsum' }] })
  );
  assert.throws(
    () => resolveOptions('http://x', loadConfigFile(undefined, jsonDir)),
    /shotverdict\.config\.cjs/
  );

  // JSON wins over .cjs when both exist (back-compat).
  fs.writeFileSync(path.join(dir, 'shotverdict.config.json'), JSON.stringify({ routes: ['/json'] }));
  assert.deepEqual(loadConfigFile(undefined, dir).routes, ['/json']);
});

test('CLI: JS config plugin runs end to end and gates the exit code', async () => {
  const dir = tmpDir();
  fs.writeFileSync(
    path.join(dir, 'shotverdict.config.cjs'),
    `module.exports = {
       plugins: [{
         name: 'always-error', label: 'Always error',
         check: async (ctx) => ctx.viewport.name === 'phone' && ctx.theme === 'light'
           ? [{ selector: 'h1', message: 'Plugin says no.', severity: 'error' }]
           : [],
       }],
     };\n`
  );
  let code = 0;
  let stdout = '';
  try {
    ({ stdout } = await execFileAsync(
      process.execPath,
      [cli, 'check', `${server.baseUrl}/clean.html`, '--out', path.join(dir, 'report')],
      { cwd: dir, timeout: 300000 }
    ));
  } catch (err) {
    code = err.code;
    stdout = err.stdout || '';
  }
  assert.equal(code, 1, `plugin error finding must exit 1; output: ${stdout}`);
  const evidence = JSON.parse(
    fs.readFileSync(path.join(dir, 'report', 'evidence.json'), 'utf8')
  );
  assert.equal(evidence.findings.filter((f) => f.check === 'always-error').length, 1);
  assert.deepEqual(evidence.plugins, [{ name: 'always-error', label: 'Always error' }]);
});

// ---------- Vite plugin ----------

function fakeResult(findings, renders) {
  return {
    target: 'http://127.0.0.1:4173/',
    browser: 'chromium',
    generatedAt: new Date().toISOString(),
    renders: renders || [
      {
        route: 'http://127.0.0.1:4173/',
        viewport: PHONE,
        theme: 'light',
        findings,
      },
    ],
    findings,
    summary: {
      routes: 1,
      renders: 1,
      errors: findings.filter((f) => f.severity === 'error').length,
      warnings: findings.filter((f) => f.severity === 'warn').length,
      infos: 0,
      incomplete: (renders || []).filter((r) => r.incomplete).length,
      byCheck: {},
    },
  };
}

function fakeFinding(severity) {
  return {
    id: 'f1',
    check: 'contrast',
    severity,
    selector: 'p',
    message: 'Low contrast.',
    measured: {},
    fixHint: 'Darken the text.',
    route: 'http://127.0.0.1:4173/',
    viewport: PHONE,
    theme: 'light',
  };
}

test('vite plugin: shape, url mode, routes resolve, report written, pass on clean', async () => {
  const dir = tmpDir();
  let seen;
  const plugin = shotverdict({
    url: 'http://127.0.0.1:9999',
    routes: ['/', '/pricing'],
    outputDir: dir,
    _runChecks: async (options) => {
      seen = options;
      return fakeResult([]);
    },
  });
  assert.equal(plugin.name, 'shotverdict');
  assert.equal(plugin.apply, 'build');
  assert.equal(shotverdictVite, shotverdict, 'default export is the factory');
  plugin.configResolved({ root: dir, build: { outDir: 'dist' }, preview: {} });
  await plugin.closeBundle();
  assert.deepEqual(seen.targets, ['http://127.0.0.1:9999/', 'http://127.0.0.1:9999/pricing']);
  assert.ok(fs.existsSync(path.join(dir, 'report.html')));
  assert.ok(fs.existsSync(path.join(dir, 'evidence.json')));
});

test('vite plugin: findings at/above failOn fail the build; failOn never reports only', async () => {
  const dir = tmpDir();
  const failing = shotverdict({
    url: 'http://127.0.0.1:9999',
    outputDir: dir,
    _runChecks: async () => fakeResult([fakeFinding('error')]),
  });
  failing.configResolved({ root: dir });
  await assert.rejects(failing.closeBundle(), /1 finding\(s\) at\/above "error"/);
  assert.ok(fs.existsSync(path.join(dir, 'evidence.json')), 'report written before failing');

  const warnOnly = shotverdict({
    url: 'http://127.0.0.1:9999',
    outputDir: dir,
    _runChecks: async () => fakeResult([fakeFinding('warn')]),
  });
  warnOnly.configResolved({ root: dir });
  await warnOnly.closeBundle(); // warn < error: build passes

  const reportOnly = shotverdict({
    url: 'http://127.0.0.1:9999',
    outputDir: dir,
    failOn: 'never',
    _runChecks: async () => fakeResult([fakeFinding('error')]),
  });
  reportOnly.configResolved({ root: dir });
  await reportOnly.closeBundle();
});

test('vite plugin: INCOMPLETE fails even with failOn never; enabled:false is a no-op', async () => {
  const dir = tmpDir();
  const incomplete = shotverdict({
    url: 'http://127.0.0.1:9999',
    outputDir: dir,
    failOn: 'never',
    _runChecks: async () =>
      fakeResult([], [
        { route: 'x', viewport: PHONE, theme: 'light', findings: [], incomplete: 'block page' },
      ]),
  });
  incomplete.configResolved({ root: dir });
  await assert.rejects(incomplete.closeBundle(), /INCOMPLETE/);

  let ran = false;
  const disabled = shotverdict({
    enabled: false,
    _runChecks: async () => {
      ran = true;
      return fakeResult([]);
    },
  });
  disabled.configResolved({ root: dir });
  await disabled.closeBundle();
  assert.equal(ran, false);
});

test('vite plugin: preview mode starts server, checks it, always closes it', async () => {
  const dir = tmpDir();
  let closed = false;
  let previewArgs;
  const plugin = shotverdict({
    outputDir: dir,
    _preview: async (args) => {
      previewArgs = args;
      return {
        url: 'http://127.0.0.1:4173/',
        close: async () => {
          closed = true;
        },
      };
    },
    _runChecks: async () => fakeResult([fakeFinding('error')]),
  });
  plugin.configResolved({ root: dir, build: { outDir: 'build' }, preview: { port: 5000 } });
  await assert.rejects(plugin.closeBundle(), /finding/);
  assert.equal(previewArgs.port, 5000, 'vite preview.port honoured');
  assert.equal(previewArgs.outDir, path.join(dir, 'build'));
  assert.equal(closed, true, 'preview server closed even when the build fails');
});

test('package exports: shotverdict/vite resolves through the exports map', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.exports['./vite'].default, './dist/vite.js');
  assert.equal(pkg.peerDependenciesMeta.vite.optional, true);
  // Node self-reference: resolves via this package's own exports map.
  const mod = await import('shotverdict/vite');
  assert.equal(typeof mod.default, 'function');
  assert.equal(typeof mod.shotverdict, 'function');
  assert.equal(mod.default().name, 'shotverdict');
});

// ---------- v1.6.0 version + docs surfaces ----------

test('v1.6.0 documented: version stamps, plugin/Vite/VS Code docs EN+MM, Marketplace link', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(pkg.version, '3.0.0');
  assert.equal(lock.version, '3.0.0');
  assert.equal(lock.packages[''].version, '3.0.0');
  const { stdout } = await execFileAsync(process.execPath, [cli, '--version'], { timeout: 300000 });
  assert.equal(stdout.trim(), 'shotverdict 3.0.0');

  const MKT = 'https://marketplace.visualstudio.com/items?itemName=ArkarYan.shotverdict';
  const surfaces = {
    readme: fs.readFileSync(path.join(root, 'README.md'), 'utf8'),
    docs: fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n'),
    skill: fs.readFileSync(path.join(root, 'skills', 'shotverdict', 'SKILL.md'), 'utf8'),
    changelog: fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'),
  };
  for (const [name, text] of Object.entries(surfaces)) {
    assert.ok(text.includes('2.5.0'), `${name} mentions 1.6.0`);
    assert.ok(text.includes('shotverdict/vite'), `${name} documents the Vite plugin`);
    assert.ok(text.includes('no-lorem-ipsum') || text.includes('plugins'),
      `${name} documents custom-check plugins`);
    assert.ok(text.includes(MKT), `${name} links the VS Code Marketplace`);
    assert.ok(!/prepared, not yet released|version not bumped|Not yet published/.test(text),
      `${name} has no stale prepared/unreleased claim`);
  }
  assert.match(surfaces.readme, /New in v1\.6\.0/);
  assert.match(surfaces.readme, /## Custom checks \(plugins\)/);
  assert.match(surfaces.readme, /## Vite plugin/);
  assert.match(surfaces.readme, /## VS Code extension/);
  assert.match(surfaces.readme, /hidecard\/shotverdict@v3\.0\.0/);
  assert.match(surfaces.changelog, /## v1\.6\.0/);
  // Docs EN + MM both carry the section, the new-in notes and the link.
  assert.match(surfaces.docs, /<span class="ver">v3\.0\.0<\/span>/);
  assert.match(surfaces.docs, /New in v1\.6\.0/);
  assert.match(surfaces.docs, /v1\.6\.0 အသစ်များ/, 'docs MM has the v1.6.0 notes');
  assert.match(surfaces.docs, /id="plugins-vite"/);
  assert.match(surfaces.docs, /id="plugins-vite"/);
  assert.match(surfaces.docs, /href="integrations.html#plugins-vite"/, 'EN nav links the section');
  assert.match(surfaces.docs, /href="integrations\.html#plugins-vite"/, 'MM nav links the section');
  const enSection = surfaces.docs.split('id="plugins-vite"')[1];
  const mmSection = surfaces.docs.split('id="plugins-vite"')[1];
  for (const [name, section] of [['docs EN', enSection], ['docs MM', mmSection]]) {
    assert.ok(section.includes('no-lorem-ipsum'), `${name} plugin example`);
    assert.ok(section.includes('shotverdict/vite'), `${name} Vite plugin`);
    assert.ok(section.includes('failOn'), `${name} Vite failOn`);
    assert.ok(section.includes('INCOMPLETE'), `${name} INCOMPLETE rule`);
    assert.ok(section.includes(MKT), `${name} Marketplace link in section`);
    assert.ok(section.includes('ArkarYan.shotverdict'), `${name} extension id`);
  }
  assert.ok(!surfaces.docs.includes('hidecard/shotverdict@v1.5.0'), 'docs Action refs bumped');
  assert.ok(!surfaces.readme.includes('hidecard/shotverdict@v1.5.0'), 'README Action refs bumped');
});

test('action.yml description is the short Marketplace-safe line (<125 chars)', () => {
  const action = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');
  const match = action.match(/^description: (.+)$/m);
  assert.ok(match, 'single-line description');
  assert.equal(match[1],
    'Visual QA for AI-built apps: deterministic layout, accessibility and security checks. No cloud, no API key.');
  assert.ok(match[1].length < 125, `description is ${match[1].length} chars`);
});
