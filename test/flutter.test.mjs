// V1.0 Flutter mode: golden PNGs + semantics JSON, generated here
// (clean + broken) so no binary fixtures are committed. The PNG
// encoder below is independent of src/png.ts so decoder tests are
// not circular.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as zlib from 'node:zlib';
import {
  runFlutterChecks,
  parseSemantics,
  checkSemantics,
  checkGoldenImage,
  estimateTextWidthPx,
  decodePng,
  pngStats,
} from '../dist/index.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'cli.js');

function runCli(args, cwd) {
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd: cwd || root, timeout: 300000 }, (err, stdout, stderr) => {
      resolve({ code: err ? err.code : 0, stdout, stderr });
    });
  });
}

// ---------- independent PNG encoder for fixtures ----------

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 0);
  return Buffer.concat([head, data, crc]);
}
function makePng({ width, height, bitDepth = 8, colorType = 6, scanlines, palette, trns, interlace = 0 }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  ihdr[12] = interlace;
  const parts = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr)];
  if (palette) parts.push(chunk('PLTE', palette));
  if (trns) parts.push(chunk('tRNS', trns));
  parts.push(chunk('IDAT', zlib.deflateSync(scanlines)), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
/** RGBA8 image, filter 0 rows; pixel(x,y) -> [r,g,b,a]. */
function rgbaPng(width, height, pixel) {
  const rows = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      rows.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
    }
  }
  return makePng({ width, height, scanlines: rows });
}
const WHITE = [255, 255, 255, 255];
/** Phone-ish golden with real content blocks (not near-blank). */
function contentPng(width = 390, height = 844) {
  return rgbaPng(width, height, (x, y) => {
    if (y > 60 && y < 140 && x > 16 && x < width - 16) return [30, 120, 200, 255];
    if (y > 700 && y < 748 && x > 16 && x < width - 16) return [20, 160, 90, 255];
    if (y > 180 && y < 260 && x > 16 && x < 300) return [40, 40, 40, 255];
    return WHITE;
  });
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shotverdict-flutter-'));
}
function writeGolden(dir, name, png, semantics) {
  const pngPath = path.join(dir, name + '.png');
  fs.mkdirSync(path.dirname(pngPath), { recursive: true });
  fs.writeFileSync(pngPath, png);
  if (semantics !== undefined) {
    fs.writeFileSync(
      path.join(dir, name + '.semantics.json'),
      typeof semantics === 'string' ? semantics : JSON.stringify(semantics, null, 2)
    );
  }
}

const CLEAN_SEMANTICS = {
  name: 'Home',
  theme: 'light',
  width: 390,
  height: 844,
  nodes: [
    { label: 'Welcome back', text: 'Welcome back', rect: { x: 16, y: 180, width: 300, height: 24 }, flags: [] },
    { label: 'Save', text: 'Save', rect: { x: 16, y: 700, width: 358, height: 48 }, flags: ['isButton', 'hasTapAction'] },
    // Icon button: label is the accessibility name, no visible text.
    { label: 'Settings', rect: { x: 330, y: 16, width: 44, height: 44 }, flags: ['isButton', 'hasTapAction'] },
  ],
};
const BROKEN_SEMANTICS = {
  name: 'Checkout',
  width: 390,
  height: 844,
  nodes: [
    { label: '', rect: { x: 16, y: 16, width: 28, height: 28 }, flags: ['isButton', 'hasTapAction'] },
    {
      label: 'Pay now with saved card and confirm order',
      text: 'Pay now with saved card and confirm order',
      rect: { x: 16, y: 600, width: 90, height: 48 },
      flags: ['isButton', 'hasTapAction'],
    },
    { label: 'Cancel', text: 'Cancel', rect: { x: 60, y: 620, width: 120, height: 48 }, flags: ['isButton', 'hasTapAction'] },
  ],
};

// ---------- PNG decoder ----------

test('PNG decoder: all row filters 0-4 round-trip exact pixels', () => {
  const width = 6;
  const height = 5;
  const pixels = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) row.push([(x * 40 + y * 7) % 256, (y * 50 + x * 3) % 256, (x * y * 30) % 256, 255]);
    pixels.push(row);
  }
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  const scanlines = [];
  for (let y = 0; y < height; y++) {
    const filter = y; // rows use filters 0,1,2,3,4
    const raw = Buffer.concat(pixels[y].map((px) => Buffer.from(px)));
    const prev = y > 0 ? Buffer.concat(pixels[y - 1].map((px) => Buffer.from(px))) : Buffer.alloc(raw.length);
    const encoded = Buffer.alloc(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const left = i >= 4 ? raw[i - 4] : 0;
      const up = prev[i];
      const upLeft = i >= 4 ? prev[i - 4] : 0;
      const predictor = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][filter];
      encoded[i] = (raw[i] - predictor) & 0xff;
    }
    scanlines.push(Buffer.from([filter]), encoded);
  }
  const decoded = decodePng(makePng({ width, height, scanlines: Buffer.concat(scanlines) }), 'filters.png');
  assert.equal(decoded.width, width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      assert.deepEqual([...decoded.rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)], pixels[y][x]);
    }
  }
});

test('PNG decoder: grey, 1-bit grey, palette+tRNS, RGB 16-bit, grey+alpha', () => {
  // Grey 8-bit 2x1: black, white
  let png = decodePng(makePng({ width: 2, height: 1, colorType: 0, scanlines: Buffer.from([0, 0, 255]) }), 'g.png');
  assert.deepEqual([...png.rgba], [0, 0, 0, 255, 255, 255, 255, 255]);
  // Grey 1-bit 8x1: 10101010
  png = decodePng(makePng({ width: 8, height: 1, colorType: 0, bitDepth: 1, scanlines: Buffer.from([0, 0b10101010]) }), 'g1.png');
  assert.equal(png.rgba[0], 255);
  assert.equal(png.rgba[4], 0);
  // Palette: index 0 red opaque, index 1 green alpha 128
  png = decodePng(
    makePng({
      width: 2, height: 1, colorType: 3,
      palette: Buffer.from([255, 0, 0, 0, 255, 0]),
      trns: Buffer.from([255, 128]),
      scanlines: Buffer.from([0, 0, 1]),
    }),
    'p.png'
  );
  assert.deepEqual([...png.rgba], [255, 0, 0, 255, 0, 255, 0, 128]);
  // RGB 16-bit: high byte wins
  png = decodePng(
    makePng({ width: 1, height: 1, colorType: 2, bitDepth: 16, scanlines: Buffer.from([0, 0x12, 0x34, 0xab, 0xcd, 0xff, 0x00]) }),
    'rgb16.png'
  );
  assert.deepEqual([...png.rgba], [0x12, 0xab, 0xff, 255]);
  // Grey+alpha
  png = decodePng(makePng({ width: 1, height: 1, colorType: 4, scanlines: Buffer.from([0, 200, 90]) }), 'ga.png');
  assert.deepEqual([...png.rgba], [200, 200, 200, 90]);
});

test('PNG decoder: interlaced, non-PNG and truncated input fail with named reasons', () => {
  const interlaced = makePng({ width: 1, height: 1, interlace: 1, scanlines: Buffer.from([0, 0, 0, 0, 255]) });
  assert.throws(() => decodePng(interlaced, 'adam7.png'), /interlaced \(Adam7\)/);
  assert.throws(() => decodePng(Buffer.from('not a png at all'), 'x.png'), /not a PNG/);
  const good = contentPng(10, 10);
  assert.throws(() => decodePng(good.subarray(0, 40), 'cut.png'), /truncated|no IDAT|inflate/);
});

// ---------- blank / near-blank ----------

test('blank-image: solid and transparent are errors, near-blank warns, content is clean', () => {
  const solid = pngStats(decodePng(rgbaPng(100, 100, () => WHITE), 'solid.png'));
  assert.equal(solid.dominantPercent, 100);
  assert.equal(solid.dominantColor, '#ffffff');
  assert.equal(checkGoldenImage(solid, 'solid.png').severity, 'error');

  const transparent = pngStats(decodePng(rgbaPng(50, 50, () => [0, 0, 0, 0]), 't.png'));
  assert.equal(transparent.dominantColor, 'transparent');
  assert.equal(checkGoldenImage(transparent, 't.png').severity, 'error');

  // 30 dark pixels in 100x100 = 99.7% dominant -> near-blank warn.
  let n = 0;
  const near = pngStats(decodePng(rgbaPng(100, 100, () => (n++ < 30 ? [0, 0, 0, 255] : WHITE)), 'near.png'));
  assert.ok(near.dominantPercent >= 99.5 && near.dominantPercent < 99.95, String(near.dominantPercent));
  assert.equal(checkGoldenImage(near, 'near.png').severity, 'warn');

  const content = pngStats(decodePng(contentPng(), 'home.png'));
  assert.equal(checkGoldenImage(content, 'home.png'), undefined);
});

// ---------- semantics parsing + checks ----------

test('parseSemantics: object and bare-array forms, flag shapes, disabled derivation', () => {
  const doc = parseSemantics(JSON.stringify(CLEAN_SEMANTICS), 'home.semantics.json');
  assert.equal(doc.nodes.length, 3);
  assert.equal(doc.theme, 'light');
  const bare = parseSemantics(JSON.stringify(CLEAN_SEMANTICS.nodes), 'bare.json');
  assert.equal(bare.nodes.length, 3);

  const shapes = parseSemantics(
    JSON.stringify({
      nodes: [
        { label: 'A', rect: { x: 0, y: 0, width: 48, height: 48 }, flags: { isButton: true, hasTapAction: true } },
        { label: 'B', rect: { x: 0, y: 60, width: 48, height: 48 }, isButton: true, actions: ['tap'] },
        { label: 'C', rect: { x: 0, y: 120, width: 48, height: 48 }, flags: ['isButton', 'hasEnabledState'] },
        { label: 'D', rect: { x: 0, y: 180, width: 48, height: 48 }, flags: { isButton: true, isEnabled: false } },
      ],
    }),
    'shapes.json'
  );
  assert.ok(shapes.nodes[0].flags.has('isButton'));
  assert.ok(shapes.nodes[1].flags.has('hasTapAction'));
  assert.ok(shapes.nodes[2].flags.has('isDisabled'), 'hasEnabledState without isEnabled = disabled');
  assert.ok(shapes.nodes[3].flags.has('isDisabled'));

  assert.throws(() => parseSemantics('{nope', 'bad.json'), /Could not parse semantics/);
  assert.throws(() => parseSemantics('{"nodes":{}}', 'bad.json'), /must be \{"nodes"/);
  assert.throws(
    () => parseSemantics(JSON.stringify({ nodes: [{ label: 'X' }] }), 'bad.json'),
    /no "rect"/
  );
  assert.throws(
    () => parseSemantics(JSON.stringify({ theme: 'blue', nodes: [] }), 'bad.json'),
    /invalid "theme"/
  );
});

test('checkSemantics: clean nodes produce no findings', () => {
  const { nodes } = parseSemantics(JSON.stringify(CLEAN_SEMANTICS), 'home.json');
  assert.deepEqual(checkSemantics(nodes), []);
});

test('checkSemantics: broken nodes produce tap-target, overlap, missing-label, text-overflow', () => {
  const { nodes } = parseSemantics(JSON.stringify(BROKEN_SEMANTICS), 'checkout.json');
  const findings = checkSemantics(nodes);
  const byCheck = Object.fromEntries(findings.map((f) => [f.check, f]));
  assert.equal(byCheck['missing-label'].severity, 'error');
  assert.equal(byCheck['tap-target'].severity, 'warn');
  assert.equal(byCheck['tap-target'].measured.widthPx, 28);
  assert.equal(byCheck['overlap'].severity, 'error');
  assert.equal(byCheck['text-overflow'].severity, 'error'); // >2x estimate
  assert.ok(byCheck['text-overflow'].measured.overflowRatio >= 2);
});

test('checkSemantics: containment is not overlap; disabled/hidden handling', () => {
  const { nodes } = parseSemantics(
    JSON.stringify({
      nodes: [
        // Parent tile fully containing a child button: not overlap.
        { label: 'Tile', text: 'Tile', rect: { x: 0, y: 0, width: 390, height: 72 }, flags: ['hasTapAction'] },
        { label: 'Open', text: 'Open', rect: { x: 300, y: 14, width: 64, height: 44 }, flags: ['isButton', 'hasTapAction'] },
        // Disabled small button: no tap-target, but label still required.
        { label: '', rect: { x: 0, y: 100, width: 24, height: 24 }, flags: ['isButton', 'hasTapAction', 'isDisabled'] },
        // Hidden unlabeled small tappable: ignored entirely.
        { label: '', rect: { x: 0, y: 200, width: 24, height: 24 }, flags: ['isButton', 'hasTapAction', 'isHidden'] },
      ],
    }),
    'x.json'
  );
  const findings = checkSemantics(nodes);
  assert.deepEqual(findings.map((f) => f.check), ['missing-label']);
});

test('text-fit heuristic: tiers, fontSize/maxLines, combining marks cost no width', () => {
  const mk = (node) => parseSemantics(JSON.stringify({ nodes: [node] }), 'x.json').nodes;
  // Warn tier: estimate ~1.5x capacity.
  let findings = checkSemantics(mk({
    label: 'Save all changes', text: 'Save all changes',
    rect: { x: 0, y: 0, width: 80, height: 48 }, flags: ['isButton', 'hasTapAction'],
  }));
  assert.equal(findings[0].check, 'text-overflow');
  assert.equal(findings[0].severity, 'warn');
  // Declared small font makes the same rect fit.
  findings = checkSemantics(mk({
    label: 'Save all changes', text: 'Save all changes', fontSize: 8,
    rect: { x: 0, y: 0, width: 80, height: 48 }, flags: ['isButton', 'hasTapAction'],
  }));
  assert.deepEqual(findings, []);
  // maxLines lets a button label wrap.
  findings = checkSemantics(mk({
    label: 'Save all changes now please', text: 'Save all changes now please', maxLines: 3,
    rect: { x: 0, y: 0, width: 80, height: 72 }, flags: ['isButton', 'hasTapAction'],
  }));
  assert.deepEqual(findings, []);
  // Myanmar combining marks stack on their base: they add no width.
  const base = 'ကကကက';
  const stacked = 'ကိကိကိကိ'; // same bases + vowel sign U+102D each
  assert.equal(estimateTextWidthPx(stacked, 14), estimateTextWidthPx(base, 14));
  assert.ok(estimateTextWidthPx('Save', 14) > 0);
});

// ---------- runFlutterChecks ----------

test('runFlutterChecks: clean dir (nested + .dark naming) passes with flutter info', async () => {
  const dir = tmpDir();
  writeGolden(dir, 'home', contentPng(), CLEAN_SEMANTICS);
  writeGolden(dir, 'nested/settings.dark', contentPng(), { ...CLEAN_SEMANTICS, name: 'Settings', theme: undefined });
  const result = await runFlutterChecks(dir);
  assert.equal(result.browser, 'flutter');
  assert.deepEqual(result.flutter, { dir, goldens: 2, withSemantics: 2, withoutSemantics: 0, orphanSemantics: 0 });
  assert.equal(result.findings.length, 0);
  assert.equal(result.summary.incomplete, 0);
  const dark = result.renders.find((r) => r.route === 'nested/settings.dark.png');
  assert.equal(dark.theme, 'dark');
  assert.equal(dark.routeName, 'Settings');
  assert.deepEqual(dark.viewport, { name: 'flutter', width: 390, height: 844 });
});

test('runFlutterChecks: broken dir, semantics-less golden, annotated evidence', async () => {
  const dir = tmpDir();
  const shots = path.join(tmpDir(), 'screenshots');
  writeGolden(dir, 'checkout', contentPng(), BROKEN_SEMANTICS);
  writeGolden(dir, 'blank', rgbaPng(390, 844, () => WHITE)); // no semantics
  const result = await runFlutterChecks(dir, { screenshotDir: shots });
  assert.equal(result.flutter.withoutSemantics, 1);
  const checks = result.findings.map((f) => f.check).sort();
  assert.deepEqual(checks, ['blank-image', 'missing-label', 'overlap', 'tap-target', 'text-overflow']);
  for (const finding of result.findings) {
    assert.ok(finding.screenshot, `${finding.check} has annotated evidence`);
    const shot = decodePng(fs.readFileSync(path.join(shots, path.basename(finding.screenshot))), 'shot.png');
    assert.equal(shot.width, 390);
  }
  // The missing-label box is drawn in error red at the node rect.
  const labelled = result.findings.find((f) => f.check === 'missing-label');
  const shot = decodePng(fs.readFileSync(path.join(shots, path.basename(labelled.screenshot))), 'shot.png');
  const o = (16 * 390 + 16) * 4;
  assert.deepEqual([...shot.rgba.subarray(o, o + 3)], [225, 29, 72]);
});

test('runFlutterChecks: orphan semantics, malformed semantics, undecodable PNG are INCOMPLETE', async () => {
  const dir = tmpDir();
  writeGolden(dir, 'home', contentPng(), CLEAN_SEMANTICS);
  fs.writeFileSync(path.join(dir, 'ghost.semantics.json'), JSON.stringify(CLEAN_SEMANTICS));
  writeGolden(dir, 'badjson', contentPng(), '{not json');
  writeGolden(dir, 'notpng', Buffer.from('definitely not a png'), CLEAN_SEMANTICS);
  const result = await runFlutterChecks(dir);
  assert.equal(result.flutter.orphanSemantics, 1);
  assert.equal(result.summary.incomplete, 3);
  const reasons = result.renders.filter((r) => r.incomplete).map((r) => r.incomplete).join(' ');
  assert.match(reasons, /no sibling golden PNG/);
  assert.match(reasons, /Could not parse semantics/);
  assert.match(reasons, /not a PNG/);
  assert.equal(result.renders.find((r) => r.route === 'home.png').findings.length, 0);
});

test('runFlutterChecks: missing/empty directory is a usage error, never clean', async () => {
  await assert.rejects(() => runFlutterChecks(path.join(tmpDir(), 'nope')), /directory not found/);
  await assert.rejects(() => runFlutterChecks(tmpDir()), /No golden PNGs found/);
});

test('runFlutterChecks: severity overrides off/promote apply', async () => {
  const dir = tmpDir();
  writeGolden(dir, 'checkout', contentPng(), BROKEN_SEMANTICS);
  const result = await runFlutterChecks(dir, {
    severityOverrides: { 'tap-target': 'off', 'text-overflow': 'warn' },
  });
  assert.ok(!result.findings.some((f) => f.check === 'tap-target'));
  assert.equal(result.findings.find((f) => f.check === 'text-overflow').severity, 'warn');
});

// ---------- CLI ----------

test('CLI flutter: clean exits 0, broken exits 1, evidence/report carry flutter block', async () => {
  const cleanDir = tmpDir();
  writeGolden(cleanDir, 'home', contentPng(), CLEAN_SEMANTICS);
  const cleanOut = path.join(tmpDir(), 'report');
  let run = await runCli(['flutter', cleanDir, '--out', cleanOut]);
  assert.equal(run.code, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /1 Flutter golden\(s\)/);
  assert.match(run.stdout, /No findings\. Clean\./);
  let evidence = JSON.parse(fs.readFileSync(path.join(cleanOut, 'evidence.json'), 'utf8'));
  assert.equal(evidence.version, '3.5.0');
  assert.equal(evidence.browser, 'flutter');
  assert.equal(evidence.flutter.goldens, 1);
  assert.match(fs.readFileSync(path.join(cleanOut, 'report.html'), 'utf8'), /Flutter goldens/);

  const brokenDir = tmpDir();
  writeGolden(brokenDir, 'checkout', contentPng(), BROKEN_SEMANTICS);
  writeGolden(brokenDir, 'blank', rgbaPng(390, 844, () => WHITE));
  const brokenOut = path.join(tmpDir(), 'report');
  run = await runCli(['flutter', brokenDir, '--out', brokenOut]);
  assert.equal(run.code, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /1 without \(only the blank-image check ran/);
  assert.match(run.stdout, /Result: FAIL/);
  evidence = JSON.parse(fs.readFileSync(path.join(brokenOut, 'evidence.json'), 'utf8'));
  assert.equal(evidence.summary.errors, 4);
  assert.ok(fs.existsSync(path.join(brokenOut, 'screenshots')));
});

test('CLI flutter: warn-only passes by default, fails with --fail-on warn', async () => {
  const dir = tmpDir();
  writeGolden(dir, 'home', contentPng(), {
    name: 'Home', width: 390, height: 844,
    nodes: [{ label: 'Tiny', text: 'Tiny', rect: { x: 0, y: 0, width: 32, height: 32 }, flags: ['isButton', 'hasTapAction'] }],
  });
  let run = await runCli(['flutter', dir, '--out', path.join(tmpDir(), 'r')]);
  assert.equal(run.code, 0, run.stdout);
  run = await runCli(['flutter', dir, '--out', path.join(tmpDir(), 'r'), '--fail-on', 'warn']);
  assert.equal(run.code, 1, run.stdout);
});

test('CLI flutter: INCOMPLETE and usage errors exit 2', async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'ghost.semantics.json'), JSON.stringify(CLEAN_SEMANTICS));
  let run = await runCli(['flutter', dir, '--out', path.join(tmpDir(), 'r')]);
  assert.equal(run.code, 2, run.stdout + run.stderr);
  assert.match(run.stdout + run.stderr, /INCOMPLETE/);

  run = await runCli(['flutter']);
  assert.equal(run.code, 2);
  assert.match(run.stderr, /Missing goldens directory/);
  run = await runCli(['flutter', path.join(tmpDir(), 'missing')]);
  assert.equal(run.code, 2);
  run = await runCli(['flutter', dir, '--browser', 'firefox']);
  assert.equal(run.code, 2);
  assert.match(run.stderr, /Unknown option for flutter/);
});

test('CLI flutter: baseline write/compare and SARIF', async () => {
  const dir = tmpDir();
  writeGolden(dir, 'checkout', contentPng(), BROKEN_SEMANTICS);
  const baseline = path.join(tmpDir(), 'baseline.json');
  let run = await runCli(['flutter', dir, '--out', path.join(tmpDir(), 'r'), '--write-baseline', baseline]);
  assert.equal(run.code, 0, run.stdout + run.stderr);
  assert.ok(fs.existsSync(baseline));

  const sarif = path.join(tmpDir(), 'out.sarif');
  run = await runCli(['flutter', dir, '--out', path.join(tmpDir(), 'r'), '--baseline', baseline, '--sarif', sarif]);
  assert.equal(run.code, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /known \(baselined\)/);
  const doc = JSON.parse(fs.readFileSync(sarif, 'utf8'));
  const ruleIds = doc.runs[0].tool.driver.rules.map((r) => r.id);
  assert.ok(ruleIds.includes('missing-label'));
  assert.equal(doc.runs[0].tool.driver.version, '3.5.0');
  assert.equal(doc.runs[0].invocations[0].properties.flutter.goldens, 1);

  // A new broken golden is not in the baseline and fails.
  writeGolden(dir, 'blank', rgbaPng(390, 844, () => WHITE));
  run = await runCli(['flutter', dir, '--out', path.join(tmpDir(), 'r'), '--baseline', baseline]);
  assert.equal(run.code, 1, run.stdout);
});

test('CLI flutter: config severityOverrides are honoured', async () => {
  const dir = tmpDir();
  writeGolden(dir, 'checkout', contentPng(), BROKEN_SEMANTICS);
  const config = path.join(tmpDir(), 'shotverdict.config.json');
  fs.writeFileSync(config, JSON.stringify({
    severityOverrides: { 'missing-label': 'off', overlap: 'off', 'text-overflow': 'off', 'tap-target': 'off' },
  }));
  const run = await runCli(['flutter', dir, '--out', path.join(tmpDir(), 'r'), '--config', config]);
  assert.equal(run.code, 0, run.stdout + run.stderr);
  assert.match(run.stdout, /No findings\. Clean\./);
});

// ---------- version / docs / action surfaces ----------

test('version 1.5.0 and Flutter mode documented on every surface', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '3.5.0');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.version, '3.5.0');
  const { stdout } = await runCli(['--version']);
  assert.match(stdout, /shotverdict 3\.5\.0/);
  const help = await runCli(['--help']);
  assert.match(help.stdout, /shotverdict flutter <dir>/);
  assert.match(help.stdout, /semantics\.json/);
  for (const file of ['README.md', 'docs/checks.html', 'skills/shotverdict/SKILL.md']) {
    const text = file === 'docs/checks.html' ? fs.readdirSync(path.join(root, 'docs'), { recursive: true }).filter((f) => String(f).endsWith('.html')).map((f) => fs.readFileSync(path.join(root, 'docs', f), 'utf8')).join('\n') : fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(text.includes('1.5.0'), `${file} mentions 1.5.0`);
    assert.ok(!text.includes('0.4.0'), `${file} has no stale 0.4.0`);
    assert.ok(text.includes('shotverdict flutter'), `${file} documents the flutter command`);
    assert.ok(text.includes('semantics.json'), `${file} documents the semantics format`);
    assert.ok(text.includes('missing-label'), `${file} documents missing-label`);
    assert.ok(text.includes('blank-image'), `${file} documents blank-image`);
  }
  const actionYml = fs.readFileSync(path.join(root, 'action.yml'), 'utf8');
  assert.match(actionYml, /^  flutter-dir:$/m);
  assert.match(actionYml, /SV_FLUTTER_DIR/);
});
