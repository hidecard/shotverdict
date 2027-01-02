import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'url';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

test('v2.1 examples: index, configs valid against schema keys, workflow pins current', () => {
  const index = read('examples/README.md');
  const schema = JSON.parse(read('shotverdict.config.schema.json'));
  const allowed = new Set(Object.keys(schema.properties));
  const exampleDirs = [
    'nextjs', 'laravel', 'django', 'rails', 'github-action',
    'mcp', 'plugin', 'storybook', 'flutter',
  ];
  for (const dir of exampleDirs) {
    assert.ok(exists(`examples/${dir}/README.md`), `examples/${dir}/README.md`);
    assert.ok(index.includes(`${dir}/`), `examples index lists ${dir}`);
  }
  // Every JSON config under examples/ parses and uses only schema keys.
  const walk = (dir) =>
    fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]
    );
  const files = walk('examples');
  let configs = 0;
  for (const file of files) {
    if (file.endsWith('shotverdict.config.json') || file.endsWith('.example.json')) {
      const cfg = JSON.parse(read(file));
      configs += 1;
      for (const key of Object.keys(cfg)) {
        assert.ok(allowed.has(key), `${file}: unknown config key ${key}`);
      }
    }
    if (file.endsWith('.yml')) {
      const yml = read(file);
      for (const m of yml.matchAll(/hidecard\/shotverdict@(v[\d.]+)/g)) {
        assert.equal(m[1], 'v3.4.0', `${file} pin`);
      }
    }
  }
  assert.ok(configs >= 6, `example configs found: ${configs}`);
  // Action recipes use only declared inputs.
  const action = read('action.yml');
  const inputs = new Set(
    [...action.matchAll(/^  ([a-z][a-z-]*):$/gm)].map((m) => m[1])
  );
  for (const recipe of ['basic.yml', 'changed-only.yml', 'sarif.yml']) {
    const yml = read(`examples/github-action/${recipe}`);
    const block = yml.split('hidecard/shotverdict@v3.4.0')[1] || '';
    for (const m of block.matchAll(/^          ([a-z][a-z-]*):/gm)) {
      assert.ok(inputs.has(m[1]), `${recipe}: undeclared input ${m[1]}`);
    }
  }
  assert.match(read('examples/github-action/changed-only.yml'), /fetch-depth: 0/);
  assert.match(read('examples/github-action/sarif.yml'), /security-events: write/);
  // MCP example is pinned and well-formed.
  const mcp = JSON.parse(read('examples/mcp/mcp.json'));
  assert.deepEqual(mcp.mcpServers.shotverdict.args, ['shotverdict@3.4.0', 'mcp']);
});

test('v2.1 plugin example loads and its check flags placeholder copy', async () => {
  const require = createRequire(import.meta.url);
  const cfg = require(path.join(root, 'examples/plugin/shotverdict.config.cjs'));
  assert.equal(cfg.plugins.length, 1);
  const plugin = cfg.plugins[0];
  assert.equal(plugin.name, 'no-lorem-ipsum');
  const ctx = {
    viewport: { name: 'phone' },
    theme: 'dark',
    page: { evaluate: async () => ['p'] },
  };
  const hits = await plugin.check(ctx);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].selector, 'p');
  assert.match(hits[0].message, /lorem ipsum/i);
  const clean = await plugin.check({ ...ctx, page: { evaluate: async () => [] } });
  assert.deepEqual(clean, []);
});

test('v2.1 community assets: honest, linked, shipped', () => {
  for (const file of ['community/README.md', 'community/SHOWCASE.md', 'community/GOOD-FIRST-ISSUES.md']) {
    assert.ok(exists(file), file);
  }
  const community = read('community/README.md');
  assert.match(community, /No fake stars/);
  assert.match(community, /SHOWCASE\.md/);
  assert.match(community, /GOOD-FIRST-ISSUES\.md/);
  assert.match(community, /examples\/README\.md/);
  assert.match(read('community/SHOWCASE.md'), /Real projects only/);
  assert.match(read('community/GOOD-FIRST-ISSUES.md'), /Myanmar docs review/);
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.files.includes('community'), 'community shipped in npm package');
  assert.ok(pkg.files.includes('examples'), 'examples shipped in npm package');
});

test('version 2.5.0 + community/examples documented on every surface', async () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '3.4.0');
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, '3.4.0');
  assert.equal(lock.packages[''].version, '3.4.0');
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(root, 'dist/cli.js'), '--version'],
    { timeout: 300000 }
  );
  assert.equal(stdout.trim(), 'shotverdict 3.4.0');

  const readme = read('README.md');
  const docs = fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n');
  const skill = read('skills/shotverdict/SKILL.md');
  const changelog = read('CHANGELOG.md');
  for (const [name, text] of Object.entries({ readme, docs, skill, changelog })) {
    assert.ok(text.includes('2.5.0'), `${name} mentions 2.3.0`);
  }
  assert.match(readme, /New in v2\.3\.0/);
  assert.match(readme, /community\/README\.md/);
  assert.match(readme, /examples\/README\.md/);
  assert.match(readme, /simran611/);
  assert.ok(!readme.includes('hidecard/shotverdict@v2.0.0'), 'README pins bumped');
  assert.ok(!docs.includes('hidecard/shotverdict@v2.0.0'), 'docs pins bumped');
  // Docs EN + MM community sections, nav, callouts, footer, badge.
  assert.match(docs, /id="community"/);
  assert.match(docs, /id="community"/);
  assert.match(docs, /href="community\.html"/);
  assert.match(docs, /href="community\.html"/);
  assert.match(docs, /New in v2\.3\.0/);
  assert.ok(docs.includes('v2.3.0 အသစ်များ'), 'MM v2.3.0 callout');
  assert.match(docs, /<span class="ver">v3\.4\.0<\/span>/);
  assert.match(docs, /ShotVerdict v3\.4\.0/);
  // Historical v2.0.0 performance notes retained.
  assert.match(docs, /Performance \(v2\.0\.0\)/);
  assert.match(changelog, /## v2\.3\.0/);
  // Contributor files preserved.
  for (const file of ['README.md', 'github-workflow.yml', 'shotverdict.config.json']) {
    assert.ok(exists(`examples/nextjs/${file}`), `examples/nextjs/${file} preserved`);
  }
});
