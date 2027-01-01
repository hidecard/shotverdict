import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url'; const root = fileURLToPath(new URL('..', import.meta.url)).split(String.fromCharCode(92)).join('/').replace(/\/?$/, '/');
test('showcase: tool images only, captions above images EN/MM, no docs screenshots, no fake users', () => {
  const imgs = ['report-desktop.png','report-phone.png','annotated-overflow-phone.png'];
  for (const i of imgs) {
    const p = root + 'docs/showcase/' + i;
    assert.ok(existsSync(p) && statSync(p).size > 5000, i);
    assert.equal(readFileSync(p).subarray(1,4).toString(), 'PNG', i);
  }
  for (const gone of ['docs-desktop.png','docs-phone-mm.png'])
    assert.ok(!existsSync(root + 'docs/showcase/' + gone), gone + ' removed');
  const docs = readFileSync(root+'docs/index.html','utf8');
  assert.ok(docs.includes('id="showcase"') && docs.includes('id="mm-showcase"'));
  assert.ok(docs.includes('12 errors') && docs.includes('no fake users'));
  assert.ok(!docs.includes('docs-desktop.png') && !docs.includes('docs-phone-mm.png'));
  for (const i of imgs) assert.ok(docs.split(i).length >= 5, i+' EN+MM img+link');
  // caption comes before its image in every showcase figure (EN + MM)
  const figures = docs.match(/<figure[^>]*><figcaption>[\s\S]*?<\/figure>/g) || [];
  assert.equal(figures.length, 6, '3 EN + 3 MM figures, caption first');
  for (const f of figures) assert.ok(f.indexOf('<figcaption>') < f.indexOf('<img'), 'caption above image');
  const readme = readFileSync(root+'README.md','utf8');
  for (const i of imgs) assert.ok(readme.includes('docs/showcase/' + i), i + ' in README');
  assert.ok(!readme.includes('docs-desktop.png') && !readme.includes('docs-phone-mm.png'));
  assert.ok(existsSync(root+'examples/showcase/demo.html'));
});
