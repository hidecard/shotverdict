import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import {
  applyBaseline,
  buildBaseline,
  buildSarif,
  fingerprintFinding,
  parseBaseline,
  resolveOptions,
} from '../dist/index.js';
import { startFixtureServer } from './helpers.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');

let server;
before(async () => {
  server = await startFixtureServer();
});
after(async () => {
  await server.close();
});

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-v03-'));
}

function runCli(args, cwd) {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd: cwd || root, timeout: 120000 }, (err, stdout, stderr) => {
      resolve({ code: err ? err.code : 0, stdout, stderr });
    });
  });
}

function fakeFinding(overrides = {}) {
  return {
    id: 'f1',
    check: 'horizontal-overflow',
    severity: 'error',
    selector: '#culprit',
    message: 'Element extends 172px beyond the viewport.',
    measured: { overflowPx: 172 },
    fixHint: 'Make it fit.',
    route: 'http://localhost:3000/pricing',
    viewport: { name: 'phone', width: 390, height: 844 },
    theme: 'light',
    ...overrides,
  };
}

// ---------- baseline: fingerprints ----------

test('baseline fingerprint ignores measured values, message, severity and origin/port', () => {
  const a = fakeFinding();
  const drifted = fakeFinding({
    severity: 'warn',
    message: 'Element extends 201px beyond the viewport.',
    measured: { overflowPx: 201 },
    route: 'http://127.0.0.1:4173/pricing', // CI port differs
  });
  assert.equal(fingerprintFinding(a), fingerprintFinding(drifted));
});

test('baseline fingerprint changes with check, route, viewport, theme, selector, expansion', () => {
  const base = fingerprintFinding(fakeFinding());
  const variants = [
    fakeFinding({ check: 'contrast' }),
    fakeFinding({ route: 'http://localhost:3000/about' }),
    fakeFinding({ viewport: { name: 'desktop', width: 1280, height: 800 } }),
    fakeFinding({ theme: 'dark' }),
    fakeFinding({ selector: '#other' }),
    fakeFinding({ expansionPercent: 40 }),
  ];
  for (const v of variants) assert.notEqual(fingerprintFinding(v), base);
});

test('applyBaseline is count-aware: extra occurrences are new, leftovers are stale', () => {
  const baseline = buildBaseline([fakeFinding(), fakeFinding(), fakeFinding({ selector: '#gone' })]);
  assert.equal(baseline.entries.length, 2);
  assert.equal(baseline.entries.find((e) => e.selector === '#culprit').count, 2);

  const findings = [fakeFinding(), fakeFinding(), fakeFinding()]; // 3 vs baseline 2
  const outcome = applyBaseline(findings, baseline);
  assert.equal(outcome.baselinedFindings.length, 2);
  assert.equal(outcome.newFindings.length, 1);
  assert.equal(outcome.staleCount, 1); // #gone no longer occurs
  assert.deepEqual(findings.map((f) => f.baselined), [true, true, false]);
});

test('parseBaseline validates shape and recomputes fingerprints', () => {
  assert.throws(() => parseBaseline('not json', 'x'), /Could not parse baseline/);
  assert.throws(() => parseBaseline('{}', 'x'), /entries/);
  assert.throws(
    () => parseBaseline(JSON.stringify({ entries: [{ check: 'contrast' }] }), 'x'),
    /malformed/
  );
  const doc = buildBaseline([fakeFinding()]);
  doc.entries[0].fingerprint = 'stale-hand-edit';
  const parsed = parseBaseline(JSON.stringify(doc), 'x');
  assert.equal(parsed.entries[0].fingerprint, fingerprintFinding(fakeFinding()));
});

test('resolveOptions: baseline/writeBaseline/sarif from config, CLI wins', () => {
  const fromConfig = resolveOptions('http://localhost:3000', {
    baseline: 'base.json',
    sarif: 'out.sarif',
  });
  assert.equal(fromConfig.baseline, 'base.json');
  assert.equal(fromConfig.sarif, 'out.sarif');
  const cliWins = resolveOptions(
    'http://localhost:3000',
    { baseline: 'base.json' },
    { baseline: 'cli.json', writeBaseline: 'new.json' }
  );
  assert.equal(cliWins.baseline, 'cli.json');
  assert.equal(cliWins.writeBaseline, 'new.json');
});

// ---------- baseline: CLI end to end ----------

test('CLI baseline: write, re-run exits 0, new breakage exits 1 with only the new finding failing', async () => {
  // Mutable page at a stable route so the same URL can gain a breakage.
  let extra = '';
  const page = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><html><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>body{margin:0;font-family:sans-serif;background:#fff;color:#111}
      #wide{width:600px;height:40px;background:#ddd}</style></head>
      <body><div id="wide">too wide</div>${extra}</body></html>`);
  });
  await new Promise((resolve) => page.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${page.address().port}/page.html`;
  const dir = tempDir();
  const baselinePath = path.join(dir, 'baseline.json');
  const common = ['--viewport', 'phone:390x844', '--theme', 'light', '--no-screenshots'];
  try {
    const write = await runCli(['check', url, ...common, '--write-baseline', baselinePath, '--out', path.join(dir, 'r1')]);
    assert.equal(write.code, 0, write.stdout + write.stderr);
    assert.match(write.stdout, /Baseline written/);
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    assert.ok(baseline.entries.length >= 1);
    assert.ok(baseline.entries.every((e) => e.route === '/page.html' && e.count >= 1));

    const rerun = await runCli(['check', url, ...common, '--baseline', baselinePath, '--out', path.join(dir, 'r2')]);
    assert.equal(rerun.code, 0, rerun.stdout + rerun.stderr);
    assert.match(rerun.stdout, /known \(baselined\), 0 new/);
    assert.match(rerun.stdout, /Result: PASS \(no new findings/);
    const evidence2 = JSON.parse(fs.readFileSync(path.join(dir, 'r2', 'evidence.json'), 'utf8'));
    assert.equal(evidence2.baseline.newFindings, 0);
    assert.ok(evidence2.findings.length > 0 && evidence2.findings.every((f) => f.baselined === true));

    // Add a NEW breakage (low contrast) on the same route.
    extra = '<p id="faint" style="color:#b6b6b6;background:#ffffff">faint new text</p>';
    const broken = await runCli(['check', url, ...common, '--baseline', baselinePath, '--out', path.join(dir, 'r3')]);
    assert.equal(broken.code, 1, broken.stdout + broken.stderr);
    assert.match(broken.stdout, /Result: FAIL \(\d+ new error/);
    const evidence3 = JSON.parse(fs.readFileSync(path.join(dir, 'r3', 'evidence.json'), 'utf8'));
    const newOnes = evidence3.findings.filter((f) => f.baselined === false);
    assert.ok(newOnes.length >= 1, 'new finding present');
    assert.ok(newOnes.every((f) => f.check === 'contrast'), `only the new contrast finding fails, got ${newOnes.map((f) => f.check)}`);
    assert.ok(evidence3.findings.some((f) => f.baselined === true), 'old finding still baselined');
    assert.equal(evidence3.baseline.newErrors, newOnes.filter((f) => f.severity === 'error').length);
  } finally {
    await new Promise((resolve) => page.close(resolve));
  }
});

test('CLI --baseline with a missing file is a usage error with a hint', async () => {
  const { code, stderr } = await runCli([
    'check', `${server.baseUrl}/clean.html`,
    '--viewport', 'phone:390x844', '--theme', 'light', '--no-screenshots',
    '--baseline', path.join(tempDir(), 'nope.json'), '--out', path.join(tempDir(), 'r'),
  ]);
  assert.equal(code, 2);
  assert.match(stderr, /Baseline file not found/);
  assert.match(stderr, /--write-baseline/);
});

// ---------- SARIF ----------

function assertValidSarif(sarif, findings) {
  assert.equal(sarif.version, '2.1.0');
  assert.match(sarif.$schema, /sarif-2\.1\.0/);
  assert.ok(Array.isArray(sarif.runs) && sarif.runs.length === 1);
  const run = sarif.runs[0];
  assert.equal(run.tool.driver.name, 'ShotVerdict');
  assert.equal(run.tool.driver.version, '1.7.0');
  const rules = run.tool.driver.rules;
  assert.ok(Array.isArray(rules));
  const ruleIds = new Set(rules.map((r) => r.id));
  for (const rule of rules) {
    assert.ok(rule.id && rule.name, 'rule id+name');
    assert.ok(rule.shortDescription.text && rule.fullDescription.text, 'rule descriptions');
    assert.ok(['error', 'warning', 'note'].includes(rule.defaultConfiguration.level));
  }
  assert.equal(run.results.length, findings.length);
  for (const result of run.results) {
    assert.ok(ruleIds.has(result.ruleId), `result ruleId ${result.ruleId} has a rule`);
    assert.ok(['error', 'warning', 'note'].includes(result.level));
    assert.ok(result.message.text.length > 0);
    const loc = result.locations[0].physicalLocation;
    assert.ok(loc.artifactLocation.uri.length > 0);
    assert.ok(!loc.artifactLocation.uri.startsWith('/'), 'uri is relative');
    assert.ok(result.partialFingerprints['shotverdict/v1'].match(/^[0-9a-f]{64}$/));
    assert.ok(result.properties.viewport && result.properties.theme && result.properties.selector);
    assert.ok(result.properties.measured && typeof result.properties.measured === 'object');
  }
  return run;
}

test('buildSarif: structure, rule ids match results, levels, suppressions for baselined', () => {
  const findings = [
    fakeFinding({ baselined: true }),
    fakeFinding({
      check: 'tap-target', severity: 'warn', selector: '#tiny',
      route: 'http://localhost:3000/', measured: { width: 28, height: 28 }, baselined: false,
    }),
  ];
  const result = {
    target: 'http://localhost:3000',
    generatedAt: new Date().toISOString(),
    renders: [],
    findings,
    summary: { routes: 1, renders: 4, errors: 1, warnings: 1, infos: 0, byCheck: {} },
  };
  const run = assertValidSarif(buildSarif(result), findings);
  assert.deepEqual(run.tool.driver.rules.map((r) => r.id).sort(), ['horizontal-overflow', 'tap-target']);
  const [overflow, tap] = run.results;
  assert.equal(overflow.level, 'error');
  assert.equal(overflow.locations[0].physicalLocation.artifactLocation.uri, 'pricing');
  assert.equal(overflow.suppressions[0].kind, 'external');
  assert.equal(tap.level, 'warning');
  assert.equal(tap.locations[0].physicalLocation.artifactLocation.uri, 'index');
  assert.equal(tap.suppressions, undefined);
  // Fingerprints are stable across runs (same finding -> same hash).
  const again = buildSarif(result).runs[0].results[0];
  assert.equal(again.partialFingerprints['shotverdict/v1'], overflow.partialFingerprints['shotverdict/v1']);
});

test('CLI --sarif writes valid SARIF for a broken fixture (and config sarif works)', async () => {
  const dir = tempDir();
  const sarifPath = path.join(dir, 'results.sarif');
  const { code, stdout } = await runCli([
    'check', `${server.baseUrl}/broken-all.html`,
    '--viewport', 'phone:390x844', '--theme', 'light', '--no-screenshots',
    '--sarif', sarifPath, '--out', path.join(dir, 'r'),
  ]);
  assert.equal(code, 1, stdout);
  assert.match(stdout, /SARIF: /);
  const sarif = JSON.parse(fs.readFileSync(sarifPath, 'utf8'));
  const evidence = JSON.parse(fs.readFileSync(path.join(dir, 'r', 'evidence.json'), 'utf8'));
  const run = assertValidSarif(sarif, evidence.findings);
  assert.ok(run.results.some((r) => r.ruleId === 'horizontal-overflow' && r.level === 'error'));
  assert.ok(run.results.every((r) => r.properties.route.endsWith('/broken-all.html')));
});

// ---------- MCP ----------

function runMcp(messages, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, 'mcp'], { cwd: cwd || root });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`MCP timed out. stdout=${out} stderr=${err}`));
    }, 120000);
    child.on('close', (code) => {
      clearTimeout(timer);
      const responses = out.split('\n').filter(Boolean).map((line) => JSON.parse(line));
      resolve({ code, responses, stderr: err });
    });
    for (const message of messages) child.stdin.write(JSON.stringify(message) + '\n');
    child.stdin.end();
  });
}

test('MCP: initialize, tools/list, doctor, check against fixture, errors', async () => {
  const dir = tempDir();
  const { code, responses } = await runMcp([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'shotverdict_doctor', arguments: {} } },
    {
      jsonrpc: '2.0', id: 4, method: 'tools/call',
      params: {
        name: 'shotverdict_check',
        arguments: {
          url: server.baseUrl,
          routes: ['/broken-overflow.html'],
          viewports: ['phone:390x844'],
          themes: ['light'],
          screenshots: false,
          outDir: path.join(dir, 'report'),
        },
      },
    },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope', arguments: {} } },
    { jsonrpc: '2.0', id: 6, method: 'bogus/method' },
  ], dir);
  assert.equal(code, 0);
  const byId = new Map(responses.map((r) => [r.id, r]));
  assert.equal(responses.length, 6, 'notification gets no response');

  const init = byId.get(1).result;
  assert.equal(init.protocolVersion, '2024-11-05');
  assert.equal(init.serverInfo.name, 'shotverdict');
  assert.equal(init.serverInfo.version, '1.7.0');
  assert.ok(init.capabilities.tools);

  const tools = byId.get(2).result.tools;
  assert.deepEqual(tools.map((t) => t.name), ['shotverdict_check', 'shotverdict_doctor', 'shotverdict_suggest_fix', 'shotverdict_security_summary', 'shotverdict_diff_baseline']);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, 'object');
    assert.ok(tool.description.length > 20);
  }
  assert.ok(tools[0].inputSchema.properties.url);
  assert.ok(tools[0].inputSchema.properties.routes);
  assert.ok(tools[0].inputSchema.properties.expand);

  const doctor = byId.get(3).result.structuredContent;
  assert.equal(doctor.version, '1.7.0');
  assert.match(doctor.node, /^v\d+/);
  assert.ok(doctor.playwright, 'playwright version reported');
  assert.equal(doctor.chromium.ok, true, JSON.stringify(doctor.chromium));
  assert.ok(doctor.chromium.version);
  assert.equal(doctor.config.found, false);

  const check = byId.get(4).result;
  assert.equal(check.isError, undefined);
  const payload = check.structuredContent;
  assert.equal(payload.verdict, 'fail');
  assert.ok(payload.summary.errors > 0);
  assert.ok(payload.findings.some((f) => f.check === 'horizontal-overflow' && f.selector));
  assert.ok(fs.existsSync(payload.evidence.reportHtml));
  assert.ok(fs.existsSync(payload.evidence.evidenceJson));
  // Text content carries the same payload for clients without structuredContent.
  assert.equal(JSON.parse(check.content[0].text).verdict, 'fail');

  assert.equal(byId.get(5).result.isError, true);
  assert.equal(byId.get(6).error.code, -32601);
});

test('MCP check on a clean page passes; bad arguments are tool errors, not crashes', async () => {
  const dir = tempDir();
  const { responses } = await runMcp([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '0' } } },
    {
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: {
        name: 'shotverdict_check',
        arguments: { url: `${server.baseUrl}/clean.html`, viewports: [{ name: 'phone', width: 390, height: 844 }], themes: ['light', 'dark'], screenshots: false, outDir: path.join(dir, 'r') },
      },
    },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'shotverdict_check', arguments: { url: 42 } } },
  ], dir);
  const byId = new Map(responses.map((r) => [r.id, r]));
  assert.equal(byId.get(2).result.structuredContent.verdict, 'pass');
  assert.equal(byId.get(2).result.structuredContent.findings.length, 0);
  assert.equal(byId.get(3).result.isError, true);
  assert.match(byId.get(3).result.structuredContent.error, /"url" must be a string/);
});

// ---------- action.yml / version surfaces ----------

test('action.yml exposes baseline + sarif inputs and passes the CLI flags', () => {
  const actionYml = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');
  for (const input of ['baseline', 'sarif']) {
    assert.match(actionYml, new RegExp(`^  ${input}:$`, 'm'), `input ${input} declared`);
  }
  assert.match(actionYml, /--baseline/);
  assert.match(actionYml, /--sarif/);
});

test('version is 1.5.0 on every surface', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.7.0');
  const { code, stdout } = await runCli(['--version']);
  assert.equal(code, 0);
  assert.match(stdout, /shotverdict 1\.7\.0/);
  const help = await runCli(['--help']);
  for (const flag of ['--baseline', '--write-baseline', '--sarif', '--proxy']) {
    assert.ok(help.stdout.includes(flag), `help mentions ${flag}`);
  }
  assert.match(help.stdout, /shotverdict mcp/);
});
