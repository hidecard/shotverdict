import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'url';
import { promisify } from 'node:util';
import {
  buildBaseline,
  computeSecuritySummary,
  handleMcpMessage,
  mcpDiffBaseline,
  mcpSecuritySummary,
  mcpSuggestFix,
  parseScenarios,
  resolveOptions,
  runChecks,
  scenarioApplies,
  suggestContrastColor,
  suggestFix,
  terminalSummary,
  thirdPartyRiskLevel,
  writeReport,
} from '../dist/index.js';
import { DESKTOP, PHONE, startFixtureServer } from './helpers.mjs';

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

// ---------- 1. auto-fix suggestions ----------

test('suggestFix: tap-target / text-overflow / line-clipping / overflow css from measured', () => {
  const tap = suggestFix({
    check: 'tap-target', selector: '#tiny',
    measured: { widthPx: 28, heightPx: 28, minPx: 44 },
  });
  assert.match(tap.css, /#tiny \{/);
  assert.match(tap.css, /min-height: 44px/);
  assert.match(tap.css, /padding: 8px 8px/);
  assert.match(tap.diff, /^\+.*min-width: 44px/m);

  const text = suggestFix({ check: 'text-overflow', selector: '.btn', measured: {} });
  assert.match(text.css, /overflow-wrap: anywhere/);
  assert.match(text.css, /white-space: normal/);

  const clip = suggestFix({
    check: 'line-clipping', selector: 'p.my',
    measured: { fontSizePx: 16, inkHeightPx: 24 },
  });
  assert.match(clip.css, /line-height: 1\.70/);

  const over = suggestFix({
    check: 'horizontal-overflow', selector: '#wide', measured: { overflowPx: 172 },
  });
  assert.match(over.css, /max-width: 100%/);
  assert.match(over.css, /min-width: 0/);
  assert.match(over.note, /172px/);

  const bidi = suggestFix({ check: 'bidi-overflow', selector: '#rtl', measured: {} });
  assert.match(bidi.css, /text-align: start/);
  assert.match(bidi.note, /logical/);
});

test('suggestFix: contrast colour computed to reach WCAG AA; security header snippet', () => {
  const suggested = suggestContrastColor('#b6b6b6', '#ffffff', 4.5);
  assert.ok(suggested && suggested !== '#b6b6b6');
  const fix = suggestFix({
    check: 'contrast', selector: '#faint',
    measured: { foreground: '#b6b6b6', background: '#ffffff', requiredRatio: 4.5, contrastRatio: 2 },
  });
  assert.match(fix.css, new RegExp(`color: ${suggested}`));
  assert.match(fix.note, /4\.5:1/);
  // Dark background: lightens instead.
  const onDark = suggestContrastColor('#334155', '#0f172a', 4.5);
  assert.ok(onDark && parseInt(onDark.slice(1), 16) > parseInt('334155', 16));

  const header = suggestFix({
    check: 'security-header', selector: 'response header: content-security-policy',
    measured: { header: 'content-security-policy' },
  });
  assert.match(header.diff, /\+Content-Security-Policy: default-src 'self'/);
  assert.equal(header.css, undefined, 'header fix is a diff, not css');

  const sri = suggestFix({
    check: 'sri', selector: '#cdn',
    measured: { element: 'script', url: 'https://cdn.example.com/lib.js' },
  });
  assert.match(sri.diff, /integrity="sha384-/);
  assert.equal(suggestFix({ check: 'nope', selector: '#x' }), undefined);
});

test('findings carry suggestedFix in runChecks, evidence and terminal', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-tap-target.html`],
    viewports: [PHONE], themes: ['light'],
  });
  const tap = result.findings.find((f) => f.check === 'tap-target');
  assert.ok(tap, 'tap-target finding present');
  assert.match(tap.suggestedFix.css, /min-height: 44px/);
  assert.ok(result.findings.every((f) => f.suggestedFix), 'every finding has a suggested fix');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv-v14-'));
  const { jsonPath, htmlPath } = writeReport(result, dir);
  const evidence = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  assert.ok(evidence.findings[0].suggestedFix);
  assert.ok(evidence.securitySummary.thirdPartyRisk);
  assert.match(fs.readFileSync(htmlPath, 'utf8'), /Suggested fix/);
  assert.match(terminalSummary(result, dir), /suggested fix:/);
  assert.match(terminalSummary(result, dir), /Third-party risk: \d+\/100/);
});

// ---------- 6. third-party risk score ----------

test('third-party risk: documented formula, caps, levels', () => {
  const summary = computeSecuritySummary(
    [{ check: 'sri', severity: 'warn', measured: { element: 'script' } }],
    [{
      route: 'https://example.com/',
      resources: [
        { element: 'script', url: 'https://cdn.example.com/a.js', origin: 'https://cdn.example.com', integrity: false },
        { element: 'script', url: 'https://cdn.example.com/b.js', origin: 'https://cdn.example.com', integrity: true },
        { element: 'link', url: 'https://cdn.example.com/s.css', origin: 'https://cdn.example.com', integrity: false },
        { element: 'iframe', url: 'http://ads.example.com/f', origin: 'http://ads.example.com', integrity: false },
      ],
    }]
  );
  // 15 (script no SRI) + 8 (css no SRI) + 10 (iframe) + 10 (http) + 4 (2 origins)
  assert.equal(summary.thirdPartyRisk.score, 47);
  assert.equal(summary.thirdPartyRisk.level, 'medium');
  assert.equal(summary.external.scriptsWithoutSri, 1);
  assert.match(summary.thirdPartyRisk.formula, /15\/script without SRI/);

  const capped = computeSecuritySummary([], [{
    route: 'x',
    resources: Array.from({ length: 10 }, (_, i) => ({
      element: 'script', url: `https://c${i}.example.com/a.js`,
      origin: `https://c${i}.example.com`, integrity: false,
    })),
  }]);
  assert.equal(capped.thirdPartyRisk.factors[0].points, 45, 'script factor capped at 45');
  assert.ok(capped.thirdPartyRisk.score <= 100);
  assert.equal(computeSecuritySummary([], []).thirdPartyRisk.level, 'none');
  assert.equal(thirdPartyRiskLevel(0), 'none');
  assert.equal(thirdPartyRiskLevel(19), 'low');
  assert.equal(thirdPartyRiskLevel(50), 'high');
  assert.equal(thirdPartyRiskLevel(80), 'critical');
  // No inventory: sri findings stand in.
  const fallback = computeSecuritySummary(
    [{ check: 'sri', severity: 'warn', measured: { element: 'link' } }], []
  );
  assert.equal(fallback.external.stylesheetsWithoutSri, 1);
});

// ---------- 3. scenarios ----------

test('parseScenarios validates shape, fill value, unique names, caps', () => {
  assert.deepEqual(parseScenarios(undefined), []);
  const ok = parseScenarios([
    { name: 'menu open', routes: ['/'], actions: [{ type: 'click', selector: '#m' }] },
  ]);
  assert.equal(ok[0].name, 'menu open');
  assert.throws(() => parseScenarios([{ name: 'x', actions: [{ type: 'fill', selector: '#s' }] }]), /fill.*value/);
  assert.throws(() => parseScenarios([{ name: 'x', actions: [{ type: 'drag', selector: '#s' }] }]), /click.*hover.*fill/);
  assert.throws(() => parseScenarios([
    { name: 'x', actions: [{ type: 'click', selector: '#a' }] },
    { name: 'x', actions: [{ type: 'click', selector: '#b' }] },
  ]), /duplicate/);
  assert.throws(() => parseScenarios([{ actions: [{ type: 'click', selector: '#a' }] }]), /name/);
  assert.equal(scenarioApplies(ok[0], 'http://x.test/', undefined), true);
  assert.equal(scenarioApplies(ok[0], 'http://x.test/pricing', undefined), true, 'substring / matches');
  assert.equal(
    scenarioApplies({ name: 's', routes: ['Button / Primary'], actions: [] },
      'http://x.test/iframe.html?id=1', 'Components/Button / Primary'),
    true, 'story name match'
  );
  assert.equal(
    scenarioApplies({ name: 's', routes: ['/admin/*'], actions: [] }, 'http://x.test/', undefined),
    false
  );
  const resolved = resolveOptions('http://localhost:3000', {
    scenarios: [{ name: 'menu', actions: [{ type: 'hover', selector: '.card' }] }],
    stressScripts: true,
  });
  assert.equal(resolved.scenarios[0].name, 'menu');
  assert.equal(resolved.stressScripts, true);
  assert.throws(() => resolveOptions('http://x', { stressScripts: 'yes' }), /stressScripts/);
});

test('scenario renders: click reveals defect, labelled; base stays clean of it', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/interactive-scenario.html`],
    viewports: [PHONE], themes: ['light'],
    scenarios: [
      { name: 'menu open', actions: [{ type: 'click', selector: '#menu-button' }] },
      { name: 'hover card', actions: [{ type: 'hover', selector: '#hover-card' }] },
      { name: 'search filled', actions: [{ type: 'fill', selector: '#search', value: 'shoes' }] },
    ],
  });
  assert.equal(result.renders.length, 4, 'base + 3 scenario renders');
  const base = result.renders.find((r) => !r.scenario);
  assert.ok(!base.findings.some((f) => f.selector.includes('tiny')), 'tiny button hidden in base');
  const menu = result.renders.find((r) => r.scenario === 'menu open');
  const tiny = menu.findings.find((f) => f.check === 'tap-target');
  assert.ok(tiny, 'scenario click reveals tap-target defect');
  assert.equal(tiny.scenario, 'menu open');
  assert.match(tiny.suggestedFix.css, /min-height: 44px/);
  const hover = result.renders.find((r) => r.scenario === 'hover card');
  assert.ok(
    hover.findings.some((f) => f.check === 'text-overflow' && f.scenario === 'hover card'),
    'hover reveals text-overflow'
  );
  const filled = result.renders.find((r) => r.scenario === 'search filled');
  assert.ok(filled && !filled.incomplete, 'fill scenario applied');
  // Security/console not duplicated into scenario renders.
  assert.ok(menu.findings.every((f) => f.check !== 'security-header'));
});

test('scenario with missing selector is INCOMPLETE, never a silent pass', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean.html`],
    viewports: [PHONE], themes: ['light'],
    scenarios: [{ name: 'nope', actions: [{ type: 'click', selector: '#does-not-exist' }] }],
  });
  const scenario = result.renders.find((r) => r.scenario === 'nope');
  assert.ok(scenario.incomplete, 'incomplete set');
  assert.match(scenario.incomplete, /Scenario "nope" could not be applied/);
  assert.equal(scenario.findings.length, 0);
});

test('scenario routes filter applies per story name', async () => {
  const result = await runChecks({
    targets: [
      { url: `${server.baseUrl}/storybook/iframe.html?id=components-button--primary`, name: 'Components/Button / Primary', story: true },
      { url: `${server.baseUrl}/storybook/iframe.html?id=components-card--clean`, name: 'Components/Card / Clean', story: true },
    ],
    viewports: [PHONE], themes: ['light'],
    scenarios: [{
      name: 'click primary', routes: ['Button / Primary'],
      actions: [{ type: 'click', selector: '.btn' }],
    }],
  });
  const scenarioRenders = result.renders.filter((r) => r.scenario);
  assert.equal(scenarioRenders.length, 1, 'only the matching story gets the scenario');
  assert.equal(scenarioRenders[0].routeName, 'Components/Button / Primary');
  assert.ok(!scenarioRenders[0].incomplete);
});

// ---------- 4. i18n stress + bidi-overflow ----------

test('bidi-overflow catches broken RTL fixture; clean Arabic/Hindi stays clean of it', async () => {
  const broken = await runChecks({
    targets: [`${server.baseUrl}/broken-bidi.html`],
    viewports: [PHONE, DESKTOP], themes: ['light'],
  });
  const bidi = broken.findings.filter((f) => f.check === 'bidi-overflow');
  assert.ok(bidi.length >= 2, `bidi findings: ${bidi.map((f) => f.selector).join(', ')}`);
  assert.ok(bidi.every((f) => f.severity === 'error' && f.suggestedFix.css.includes('max-width')));
  assert.ok(
    !broken.findings.some((f) => f.check === 'text-overflow' && f.selector.includes('rtl-button')),
    'RTL button reported once as bidi-overflow, not also text-overflow'
  );

  const clean = await runChecks({
    targets: [`${server.baseUrl}/clean-arabic-hindi.html`],
    viewports: [PHONE, DESKTOP], themes: ['light', 'dark'],
  });
  const layout = clean.findings.filter((f) =>
    ['bidi-overflow', 'text-overflow', 'text-clipped', 'horizontal-overflow', 'line-clipping'].includes(f.check)
  );
  assert.deepEqual(layout.map((f) => `${f.check} ${f.selector}`), [],
    'clean Arabic/Hindi: no layout findings (tofu is font-dependent and excluded)');
});

test('--stress-scripts adds labelled arabic-rtl + devanagari renders', async () => {
  const result = await runChecks({
    targets: [`${server.baseUrl}/clean.html`],
    viewports: [PHONE], themes: ['light'],
    stressScripts: true,
  });
  assert.equal(result.renders.length, 3, 'base + 2 stress renders');
  assert.deepEqual(
    result.renders.map((r) => r.stressScript || 'base'),
    ['base', 'arabic-rtl', 'devanagari']
  );
  for (const render of result.renders.filter((r) => r.stressScript)) {
    assert.ok(!render.incomplete && !render.loadError);
    assert.ok(render.findings.every((f) => f.stressScript === render.stressScript));
    assert.ok(
      render.findings.every((f) => f.check !== 'security-header'),
      'security not duplicated into stress renders'
    );
  }
  assert.match(terminalSummary(result), /script-stress renders \(arabic-rtl, devanagari\)/);
});

test('CLI --stress-scripts exits and labels evidence', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv-v14-cli-'));
  const run = await execFileAsync(process.execPath, [
    cli, 'check', `${server.baseUrl}/clean.html`,
    '--viewport', 'phone:390x844', '--theme', 'light',
    '--stress-scripts', '--no-screenshots', '--out', dir, '--fail-on', 'never',
  ], { timeout: 300000 }).catch((err) => err);
  assert.equal(run.code ?? 0, 0, run.stderr || '');
  const evidence = JSON.parse(fs.readFileSync(path.join(dir, 'evidence.json'), 'utf8'));
  assert.deepEqual(
    evidence.renders.map((r) => r.stressScript),
    [null, 'arabic-rtl', 'devanagari']
  );
  assert.ok(evidence.securitySummary.thirdPartyRisk);
});

// ---------- 1+5+6. MCP tools ----------

test('MCP tools list includes suggest_fix / security_summary / diff_baseline', async () => {
  const list = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const names = list.result.tools.map((t) => t.name);
  assert.deepEqual(names, [
    'shotverdict_check', 'shotverdict_doctor', 'shotverdict_suggest_fix',
    'shotverdict_security_summary', 'shotverdict_diff_baseline',
  ]);
  const call = await handleMcpMessage({
    jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: {
      name: 'shotverdict_suggest_fix',
      arguments: { check: 'tap-target', selector: '#tiny', measured: { widthPx: 28, heightPx: 28 } },
    },
  });
  const payload = call.result.structuredContent;
  assert.match(payload.suggestedFix.css, /min-height: 44px/);
  assert.throws(() => mcpSuggestFix({ check: 'bogus' }), /Unknown check/);
  const fromFinding = mcpSuggestFix({
    finding: { check: 'line-clipping', selector: 'p', measured: { fontSizePx: 16, inkHeightPx: 20 } },
  });
  assert.match(fromFinding.suggestedFix.css, /line-height: 1\.70/);
});

test('MCP security_summary + diff_baseline from evidence.json', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sv-v14-mcp-'));
  const result = await runChecks({
    targets: [`${server.baseUrl}/broken-tap-target.html`],
    viewports: [PHONE], themes: ['light'],
  });
  const { jsonPath } = writeReport(result, dir);
  const summary = mcpSecuritySummary({ evidencePath: jsonPath });
  assert.equal(typeof summary.thirdPartyRisk.score, 'number');
  assert.match(summary.scope, /not a pentest/);

  const baselinePath = path.join(dir, 'baseline.json');
  fs.writeFileSync(baselinePath, JSON.stringify(buildBaseline(result.findings), null, 2));
  const same = mcpDiffBaseline({ baselinePath, evidencePath: jsonPath });
  assert.equal(same.newFindings, 0);
  assert.equal(same.baselinedFindings, result.findings.length);
  assert.equal(same.verdict, 'pass');

  const evidence = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  evidence.findings.push({
    ...evidence.findings[0], selector: '#brand-new', severity: 'error', scenario: 'menu open',
  });
  const evidence2 = path.join(dir, 'evidence2.json');
  fs.writeFileSync(evidence2, JSON.stringify(evidence));
  const diff = mcpDiffBaseline({ baselinePath, evidencePath: evidence2 });
  assert.equal(diff.newFindings, 1);
  assert.equal(diff.newErrors, 1);
  assert.equal(diff.new[0].scenario, 'menu open');
  assert.equal(diff.verdict, 'fail');
  assert.throws(() => mcpDiffBaseline({ evidencePath: jsonPath }), /baselinePath/);
  assert.throws(
    () => mcpDiffBaseline({ baselinePath, findings: [{ check: 'tap-target' }] }),
    /missing check\/route/
  );
});

test('baseline fingerprint separates scenario/stress, old baselines still match base', async () => {
  const base = {
    check: 'tap-target', severity: 'warn', selector: '#x', message: 'm',
    measured: {}, fixHint: 'f', id: 'f1', route: 'http://x.test/',
    viewport: PHONE, theme: 'light',
  };
  const baseline = buildBaseline([base]);
  assert.equal(baseline.entries[0].scenario, '');
  const scenarioBaseline = buildBaseline([{ ...base, scenario: 'menu open' }]);
  assert.notEqual(
    baseline.entries[0].fingerprint, scenarioBaseline.entries[0].fingerprint
  );
  const { parseBaseline, applyBaseline } = await import('../dist/index.js');
  const oldDoc = JSON.stringify({
    tool: 'ShotVerdict', version: '1.3.0', generatedAt: '',
    entries: [{
      check: 'tap-target', route: '/', viewport: PHONE, theme: 'light',
      expansionPercent: 0, fontScale: 100, selector: '#x', count: 1,
    }],
  });
  const outcome = applyBaseline([{ ...base }], parseBaseline(oldDoc, 'old'));
  assert.equal(outcome.baselinedFindings.length, 1, 'pre-1.4 baseline matches base render');
});

// ---------- 5. action + docs surfaces ----------

test('action.yml: stress-scripts input, summary tables, security + risk output', () => {
  const action = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');
  assert.match(action, /^  stress-scripts:$/m);
  assert.match(action, /--stress-scripts/);
  assert.match(action, /\| Result \| Count \|/);
  assert.match(action, /Security \(passive/);
  assert.match(action, /Third-party risk/);
  assert.match(action, /^  third-party-risk:$/m);
  assert.match(action, /third-party-risk=\$\{risk\}/);
});

test('v1.5.0 documented: README agent workflow, docs EN+MM, skill hard rule, changelog', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const docs = fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
  const skill = fs.readFileSync(path.join(root, 'skills/shotverdict/SKILL.md'), 'utf8');
  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  for (const [name, text] of [['README', readme], ['docs', docs], ['skill', skill], ['changelog', changelog]]) {
    assert.ok(text.includes('1.5.0'), `${name} mentions 1.5.0`);
    assert.ok(text.includes('suggestedFix'), `${name} mentions suggestedFix`);
    assert.ok(text.includes('bidi-overflow'), `${name} mentions bidi-overflow`);
    assert.ok(text.includes('stress-scripts') || text.includes('stressScripts'), `${name} mentions stress scripts`);
    assert.ok(text.includes('scenarios'), `${name} mentions scenarios`);
  }
  assert.match(readme, /28 checks in total/);
  assert.match(readme, /Agent workflow/);
  assert.match(readme, /error count (must be )?0/);
  assert.match(docs, /The 28 checks/);
  assert.match(skill, /28 checks in total/);
  assert.match(skill, /hard gate/i);
  assert.match(skill, /Report the counts/);
  // Myanmar docs carry the agent workflow too (not EN-only).
  assert.match(docs, /Agent workflow \(မြန်မာ\)|agent workflow[^\n]*မြန်မာ/i);
});
