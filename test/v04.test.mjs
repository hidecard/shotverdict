import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import {
  discoverStories,
  engineInstallCommand,
  launchBrowser,
  mcpCheck,
  mcpDoctor,
  parseBrowserEngine,
  parseMaxStories,
  parseStorybookIndex,
  resolveOptions,
  runChecks,
  storybookBaseUrl,
} from '../dist/index.js';
import { DESKTOP, PHONE, startFixtureServer } from './helpers.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');

let server;
before(async () => {
  server = await startFixtureServer();
});
after(async () => {
  await server.close();
});

function runCli(args, cwd) {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd: cwd || root, timeout: 300000 }, (err, stdout, stderr) => {
      resolve({ code: err ? err.code : 0, stdout, stderr });
    });
  });
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-test-'));
}

// ---------- browser engine option parsing ----------

test('parseBrowserEngine accepts the three engines, rejects others naming the source', () => {
  assert.equal(parseBrowserEngine('chromium', '--browser'), 'chromium');
  assert.equal(parseBrowserEngine('Firefox', '--browser'), 'firefox');
  assert.equal(parseBrowserEngine(' webkit ', '"browser" in config'), 'webkit');
  assert.throws(() => parseBrowserEngine('safari', '--browser'), /Invalid --browser "safari".*chromium.*firefox.*webkit/);
  assert.throws(() => parseBrowserEngine(42, '"browser" in config'), /Invalid "browser" in config/);
});

test('resolveOptions: browser default chromium, config, CLI wins, invalid is an error', () => {
  assert.equal(resolveOptions('http://localhost:3000', {}).browser, 'chromium');
  assert.equal(resolveOptions('http://localhost:3000', { browser: 'firefox' }).browser, 'firefox');
  assert.equal(
    resolveOptions('http://localhost:3000', { browser: 'firefox' }, { browser: 'webkit' }).browser,
    'webkit'
  );
  assert.throws(() => resolveOptions('http://localhost:3000', { browser: 'safari' }), /"browser" in config/);
});

test('parseMaxStories: default shape, bounds', () => {
  assert.equal(parseMaxStories('25', '--max-stories'), 25);
  assert.equal(parseMaxStories(50, '"maxStories" in config'), 50);
  assert.throws(() => parseMaxStories(0, '--max-stories'), /Invalid --max-stories "0"/);
  assert.throws(() => parseMaxStories('lots', '--max-stories'), /Invalid --max-stories/);
});

test('resolveOptions: storybook mode empties targets until discovery, maxStories resolves', () => {
  const options = resolveOptions(undefined, { storybook: 'http://localhost:6006', maxStories: 5 });
  assert.equal(options.storybook, 'http://localhost:6006/');
  assert.deepEqual(options.targets, [], 'targets come from discovery, never silently baseUrl');
  assert.equal(options.maxStories, 5);
  const cliWins = resolveOptions(undefined, { storybook: 'http://localhost:6006' }, { maxStories: 2 });
  assert.equal(cliWins.maxStories, 2);
  assert.equal(resolveOptions('http://localhost:3000', {}).maxStories, 50, 'default cap 50');
  assert.equal(resolveOptions('http://localhost:3000', {}).storybook, undefined);
});

test('engineInstallCommand names the exact install command per engine', () => {
  for (const engine of ['chromium', 'firefox', 'webkit']) {
    assert.match(engineInstallCommand(engine), new RegExp(`^npx playwright install (?:--with-deps )?${engine}$`));
  }
});

// ---------- doctor reports installed engines ----------

test('doctor reports all three engines with installed/ok/installCommand', async () => {
  const doctor = await mcpDoctor({});
  assert.equal(doctor.version, '3.0.0');
  for (const engine of ['chromium', 'firefox', 'webkit']) {
    const info = doctor.engines[engine];
    assert.ok(info, `engines.${engine} present`);
    assert.equal(typeof info.installed, 'boolean');
    assert.equal(typeof info.ok, 'boolean');
    assert.match(info.installCommand, new RegExp(`playwright install .*${engine}$`));
    if (info.ok) assert.ok(info.version, `${engine} version when it launches`);
    else assert.equal(info.fix, info.installCommand, `${engine} fix is the exact install command`);
  }
  assert.equal(doctor.engines.chromium.ok, true, 'chromium launches (test-suite prerequisite)');
  assert.equal(doctor.chromium.ok, true, 'legacy chromium field kept');
});

test('CLI doctor prints per-engine status and exits 0 when chromium works', async () => {
  const { code, stdout } = await runCli(['doctor']);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /chromium: OK, version /);
  assert.match(stdout, /firefox: (OK, version |NOT usable)/);
  assert.match(stdout, /webkit: (OK, version |NOT usable)/);
  assert.match(stdout, /Playwright:/);
});

// ---------- engine runs (verified when installed, honest error when not) ----------

for (const engine of ['firefox', 'webkit']) {
  test(`--browser ${engine}: clean fixture passes and broken fixture is caught, or the exact install command is reported`, async () => {
    let browser;
    try {
      browser = await launchBrowser(undefined, process.env, engine);
    } catch (err) {
      // Engine not usable on this machine: the failure must tell the
      // user the exact command, never a bare stack or a silent pass.
      assert.match(err.message, new RegExp(`Could not launch .*--browser ${engine}`));
      assert.ok(
        err.message.includes(engineInstallCommand(engine)),
        `error names exact install command: ${err.message}`
      );
      return;
    }
    await browser.close();

    const clean = await runChecks({
      targets: [`${server.baseUrl}/clean.html`],
      viewports: [PHONE, DESKTOP],
      themes: ['light', 'dark'],
      browser: engine,
    });
    assert.equal(clean.browser, engine);
    assert.equal(clean.summary.errors, 0, `${engine} clean errors: ${JSON.stringify(clean.findings)}`);
    assert.equal(clean.summary.warnings, 0, `${engine} clean warnings: ${JSON.stringify(clean.findings)}`);

    const broken = await runChecks({
      targets: [`${server.baseUrl}/broken-all.html`],
      viewports: [PHONE],
      themes: ['light'],
      browser: engine,
    });
    const checks = new Set(broken.findings.map((f) => f.check));
    for (const expected of ['horizontal-overflow', 'text-clipped', 'text-overflow', 'contrast', 'overlap']) {
      assert.ok(checks.has(expected), `${engine} catches ${expected}`);
    }
  });
}

test('CLI --browser firefox runs end to end (or reports the install command, exit 2)', async () => {
  const out = path.join(tempDir(), 'report');
  const { code, stdout, stderr } = await runCli([
    'check', `${server.baseUrl}/clean.html`, '--browser', 'firefox',
    '--viewport', 'phone:390x844', '--theme', 'light', '--out', out,
  ]);
  if (code === 2) {
    assert.match(stderr, /npx playwright install .*firefox/);
    return;
  }
  assert.equal(code, 0, stdout + stderr);
  assert.match(stdout, /in firefox/);
  assert.match(stdout, /Result: PASS/);
  const evidence = JSON.parse(fs.readFileSync(path.join(out, 'evidence.json'), 'utf8'));
  assert.equal(evidence.browser, 'firefox');
});

test('CLI rejects an unknown --browser value as a usage error', async () => {
  const { code, stderr } = await runCli(['check', `${server.baseUrl}/clean.html`, '--browser', 'safari']);
  assert.equal(code, 2);
  assert.match(stderr, /Invalid --browser "safari"/);
});

// ---------- Storybook discovery (pure parsing) ----------

test('storybookBaseUrl normalizes manager/index/subpath URLs', () => {
  assert.equal(storybookBaseUrl('http://localhost:6006'), 'http://localhost:6006/');
  assert.equal(storybookBaseUrl('localhost:6006'), 'http://localhost:6006/');
  assert.equal(
    storybookBaseUrl('http://localhost:6006/?path=/story/components-button--primary'),
    'http://localhost:6006/'
  );
  assert.equal(storybookBaseUrl('https://example.com/storybook/index.html'), 'https://example.com/storybook/');
  assert.equal(storybookBaseUrl('https://example.com/storybook'), 'https://example.com/storybook/');
});

test('parseStorybookIndex: v7 entries, docs excluded, iframe URLs + route names', () => {
  const stories = parseStorybookIndex(
    {
      v: 5,
      entries: {
        'a--one': { id: 'a--one', title: 'Components/Button', name: 'Primary', type: 'story' },
        'a--docs': { id: 'a--docs', title: 'Components/Button', name: 'Docs', type: 'docs' },
        'b--two': { id: 'b--two', title: 'Components/Card', name: 'Clean', type: 'story' },
      },
    },
    'http://localhost:6006/'
  );
  assert.equal(stories.length, 2, 'docs entry excluded');
  assert.equal(stories[0].routeName, 'Components/Button / Primary');
  assert.equal(stories[0].url, 'http://localhost:6006/iframe.html?id=a--one&viewMode=story');
});

test('parseStorybookIndex: v6 stories.json map and array forms', () => {
  const map = parseStorybookIndex(
    { v: 3, stories: { 'a--one': { id: 'a--one', kind: 'Components/Button', story: 'Primary' } } },
    'http://localhost:6006/sb/'
  );
  assert.equal(map.length, 1);
  assert.equal(map[0].routeName, 'Components/Button / Primary');
  assert.equal(map[0].url, 'http://localhost:6006/sb/iframe.html?id=a--one&viewMode=story');
  const array = parseStorybookIndex(
    { stories: [{ id: 'x--y', title: 'T', name: 'N' }] },
    'http://localhost:6006/'
  );
  assert.equal(array[0].routeName, 'T / N');
  assert.deepEqual(parseStorybookIndex({ nope: true }, 'http://localhost:6006/'), []);
  assert.deepEqual(parseStorybookIndex('junk', 'http://localhost:6006/'), []);
});

// ---------- Storybook discovery (fixture server) ----------

test('discoverStories reads v7 index.json from the fake Storybook fixture', async () => {
  const discovery = await discoverStories(`${server.baseUrl}/storybook`);
  assert.equal(discovery.info.source, 'index.json');
  assert.equal(discovery.info.storiesDiscovered, 3, 'docs entry not counted as a story');
  assert.equal(discovery.info.storiesChecked, 3);
  assert.equal(discovery.info.truncated, false);
  assert.deepEqual(
    discovery.stories.map((s) => s.routeName),
    ['Components/Button / Primary', 'Components/Button / Broken Wide', 'Components/Card / Clean']
  );
  assert.ok(discovery.targets.every((t) => t.story === true && t.url.includes('iframe.html?id=')));
});

test('discoverStories caps at maxStories and reports truncation', async () => {
  const discovery = await discoverStories(`${server.baseUrl}/storybook`, { maxStories: 2 });
  assert.equal(discovery.info.storiesDiscovered, 3);
  assert.equal(discovery.info.storiesChecked, 2);
  assert.equal(discovery.info.truncated, true);
  assert.equal(discovery.targets.length, 2);
});

test('discoverStories falls back to v6 stories.json', async () => {
  const discovery = await discoverStories(`${server.baseUrl}/storybook-v6`);
  assert.equal(discovery.info.source, 'stories.json');
  assert.equal(discovery.info.storiesDiscovered, 2);
});

test('discoverStories fails loudly when no index exists (never checks nothing silently)', async () => {
  await assert.rejects(
    () => discoverStories(`${server.baseUrl}/clean.html`),
    /Could not discover Storybook stories.*index\.json.*stories\.json/s
  );
});

// ---------- Storybook end to end ----------

test('CLI --storybook checks each story iframe, route name = title/name, broken story fails', async () => {
  const out = path.join(tempDir(), 'report');
  const { code, stdout } = await runCli([
    'check', '--storybook', `${server.baseUrl}/storybook`,
    '--viewport', 'phone:390x844', '--theme', 'light', '--out', out,
  ]);
  assert.equal(code, 1, stdout);
  assert.match(stdout, /discovered 3 stories from index\.json/);
  assert.match(stdout, /\[error\] horizontal-overflow Components\/Button \/ Broken Wide/);
  assert.doesNotMatch(stdout, /INCOMPLETE/, 'small stories are checked, not guard-blocked');

  const evidence = JSON.parse(fs.readFileSync(path.join(out, 'evidence.json'), 'utf8'));
  assert.equal(evidence.storybook.source, 'index.json');
  assert.equal(evidence.storybook.storiesChecked, 3);
  assert.deepEqual(
    evidence.renders.map((r) => r.routeName),
    ['Components/Button / Primary', 'Components/Button / Broken Wide', 'Components/Card / Clean']
  );
  assert.ok(evidence.renders.every((r) => r.route.includes('iframe.html?id=') && r.route.includes('viewMode=story')));
  const finding = evidence.findings.find((f) => f.check === 'horizontal-overflow');
  assert.equal(finding.routeName, 'Components/Button / Broken Wide');
  const html = fs.readFileSync(path.join(out, 'report.html'), 'utf8');
  assert.match(html, /Components\/Button \/ Broken Wide/);
  assert.match(html, /Storybook: 3 of 3 stories/);
});

test('CLI --storybook --max-stories caps and says the rest were NOT checked', async () => {
  const out = path.join(tempDir(), 'report');
  const { code, stdout } = await runCli([
    'check', '--storybook', `${server.baseUrl}/storybook`, '--max-stories', '1',
    '--viewport', 'phone:390x844', '--theme', 'light', '--out', out,
  ]);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /capped by --max-stories 1; the rest are NOT checked/);
  assert.match(stdout, /1 of 3 stories checked/);
  const evidence = JSON.parse(fs.readFileSync(path.join(out, 'evidence.json'), 'utf8'));
  assert.equal(evidence.storybook.truncated, true);
  assert.equal(evidence.renders.length, 1);
});

test('CLI refuses a positional URL together with --storybook', async () => {
  const { code, stderr } = await runCli([
    'check', `${server.baseUrl}/clean.html`, '--storybook', `${server.baseUrl}/storybook`,
  ]);
  assert.equal(code, 2);
  assert.match(stderr, /either a URL or --storybook/);
});

test('MCP shotverdict_check storybook + browser args', async () => {
  const out = path.join(tempDir(), 'report');
  const payload = await mcpCheck({
    storybook: `${server.baseUrl}/storybook`,
    maxStories: 3,
    viewports: ['phone:390x844'],
    themes: ['light'],
    outDir: out,
    screenshots: false,
  });
  assert.equal(payload.verdict, 'fail', JSON.stringify(payload.summary));
  assert.equal(payload.browser, 'chromium');
  assert.equal(payload.storybook.storiesChecked, 3);
  assert.ok(payload.findings.some((f) => f.routeName === 'Components/Button / Broken Wide'));
  await assert.rejects(
    () => mcpCheck({ url: server.baseUrl, storybook: `${server.baseUrl}/storybook` }),
    /either "url" or "storybook"/
  );
  await assert.rejects(() => mcpCheck({ url: server.baseUrl, browser: 'safari' }), /Invalid "browser"/);
});

// ---------- action / version surfaces ----------

test('action.yml exposes browser + storybook + max-stories inputs and installs the chosen engine', () => {
  const actionYml = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');
  for (const input of ['browser', 'storybook', 'max-stories']) {
    assert.match(actionYml, new RegExp(`^  ${input}:$`, 'm'), `input ${input} declared`);
  }
  assert.match(actionYml, /--browser/);
  assert.match(actionYml, /--storybook/);
  assert.match(actionYml, /--max-stories/);
  assert.match(actionYml, /playwright install --with-deps "\$SV_BROWSER"/);
});

test('version 1.5.0 and the new options are documented on README, docs and skill surfaces', async () => {
  const { stdout } = await runCli(['--help']);
  for (const flag of ['--browser', '--storybook', '--max-stories', 'doctor']) {
    assert.ok(stdout.includes(flag), `help mentions ${flag}`);
  }
  for (const file of ['README.md', 'docs/checks.html', 'skills/shotverdict/SKILL.md']) {
    const text = file === 'docs/checks.html' ? fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n') : fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(text.includes('1.5.0'), `${file} mentions 1.5.0`);
    assert.ok(text.includes('--browser'), `${file} documents --browser`);
    assert.ok(text.includes('--storybook'), `${file} documents --storybook`);
    assert.ok(!/Chromium only/.test(text), `${file} has no stale Chromium-only claim`);
  }
});
