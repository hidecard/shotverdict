import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'fs';
import * as path from 'path';
import { test } from 'node:test';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const actionYml = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');

test('action.yml is a composite action with the documented inputs/outputs', () => {
  assert.match(actionYml, /^name: ShotVerdict$/m);
  assert.match(actionYml, /using: composite/);
  for (const input of ['url', 'config', 'expand', 'fail-on', 'report-dir', 'node-version']) {
    assert.match(actionYml, new RegExp(`^  ${input}:$`, 'm'), `input ${input} declared`);
  }
  for (const output of ['report-dir', 'errors', 'warnings']) {
    assert.match(actionYml, new RegExp(`^  ${output}:$`, 'm'), `output ${output} declared`);
  }
  // Installs from the action checkout, gets a browser, uploads the
  // report and writes a step summary.
  assert.match(actionYml, /npm ci/);
  assert.match(actionYml, /playwright install/);
  assert.match(actionYml, /actions\/upload-artifact@v4/);
  assert.match(actionYml, /GITHUB_STEP_SUMMARY/);
  assert.match(actionYml, /evidence\.json/);
});

test('every CLI flag the action passes exists in the CLI', async () => {
  const help = await new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(root, 'dist', 'cli.js'), '--help'], { timeout: 300000 }, (err, stdout) =>
      err ? reject(err) : resolve(stdout)
    );
  });
  const flagsInAction = [...new Set(actionYml.match(/--[a-z][a-z-]*/g) || [])].filter(
    (flag) => !flag.startsWith('--with') // playwright install flag, not ours
  );
  assert.ok(flagsInAction.length >= 4, `action passes flags: ${flagsInAction.join(' ')}`);
  for (const flag of flagsInAction) {
    assert.ok(help.includes(flag), `CLI supports ${flag} (used by action.yml)`);
  }
});
