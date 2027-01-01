import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
test('showcase: real screenshots exist, docs EN/MM + README reference them, no fake users', () => {
  const imgs = ['report-desktop.png','report-phone.png','annotated-overflow-phone.png','docs-desktop.png','docs-phone-mm.png'];
  for (const i of imgs) {
    const p = root + 'docs/showcase/' + i;
    assert.ok(existsSync(p) && statSync(p).size > 5000, i);
    assert.equal(readFileSync(p).subarray(1,4).toString(), 'PNG', i);
  }
  const docs = readFileSync(root+'docs/index.html','utf8');
  assert.ok(docs.includes('id="showcase"') && docs.includes('id="mm-showcase"'));
  assert.ok(docs.includes('12 errors') && docs.includes('no fake users'));
  for (const i of imgs) assert.ok(docs.split(i).length >= 3, i+' EN+MM');
  const readme = readFileSync(root+'README.md','utf8');
  assert.ok(readme.includes('docs/showcase/report-desktop.png'));
  assert.ok(existsSync(root+'examples/showcase/demo.html'));
});
