import * as zlib from 'zlib';

/**
 * Minimal PNG reader/writer — no new dependencies (Node's built-in zlib
 * does the DEFLATE work). It exists for Flutter golden screenshots:
 * decode a golden to measure blank/near-blank, and re-encode an
 * annotated copy (finding box drawn on the golden) as report evidence.
 *
 * Supported: non-interlaced PNGs, colour types 0 (grey), 2 (RGB),
 * 3 (palette), 4 (grey+alpha), 6 (RGBA), bit depths 1/2/4/8/16 where
 * the PNG spec allows them. That covers what `flutter test` goldens
 * and RepaintBoundary captures produce (RGBA, 8-bit, non-interlaced).
 * Interlaced (Adam7) PNGs are rejected with a named error instead of
 * being silently misread — the caller marks such a golden INCOMPLETE.
 * CRCs are not verified; a corrupt IDAT still fails in zlib or in the
 * length checks below.
 */

export interface DecodedPng {
  width: number;
  height: number;
  /** RGBA, 8 bits per channel, row-major, width*height*4 bytes. */
  rgba: Uint8Array;
  colorType: number;
  bitDepth: number;
}

export interface PngStats {
  width: number;
  height: number;
  /** Pixels actually examined (sampling kicks in on huge images). */
  sampledPixels: number;
  totalPixels: number;
  /**
   * Share of sampled pixels in the single most common colour, percent
   * (0-100). Colours are quantised to 5 bits/channel so anti-aliased
   * near-background pixels group with the background.
   */
  dominantPercent: number;
  /** Dominant colour as #rrggbb (a real pixel of that colour), or 'transparent'. */
  dominantColor: string;
  /** Share of sampled pixels that are (near-)fully transparent. */
  transparentPercent: number;
  /** Distinct quantised colours seen in the sample. */
  distinctColors: number;
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** Refuse absurd allocations from a corrupt/hostile header. */
const MAX_PIXELS = 64 * 1024 * 1024;

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Decode a PNG buffer to RGBA. Throws with a readable reason. */
export function decodePng(buffer: Buffer, source = 'PNG'): DecodedPng {
  if (buffer.length < 8 || PNG_SIGNATURE.some((b, i) => buffer[i] !== b)) {
    throw new Error(`${source} is not a PNG file (bad signature).`);
  }
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  let palette: Buffer | undefined;
  let trns: Buffer | undefined;
  const idat: Buffer[] = [];
  let offset = 8;
  let sawIend = false;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buffer.length) {
      throw new Error(`${source} is truncated (chunk ${type} runs past the end of the file).`);
    }
    const data = buffer.subarray(dataStart, dataEnd);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'PLTE') {
      palette = Buffer.from(data);
    } else if (type === 'tRNS') {
      trns = Buffer.from(data);
    } else if (type === 'IDAT') {
      idat.push(Buffer.from(data));
    } else if (type === 'IEND') {
      sawIend = true;
      break;
    }
    offset = dataEnd + 4; // skip CRC
  }
  if (!width || !height) throw new Error(`${source} has no IHDR header.`);
  if (width * height > MAX_PIXELS) {
    throw new Error(`${source} is ${width}x${height}, larger than the ${MAX_PIXELS}-pixel decode limit.`);
  }
  const channels = CHANNELS[colorType];
  if (channels === undefined) throw new Error(`${source} has unknown PNG colour type ${colorType}.`);
  if (![1, 2, 4, 8, 16].includes(bitDepth)) {
    throw new Error(`${source} has unsupported PNG bit depth ${bitDepth}.`);
  }
  if ((colorType === 2 || colorType === 4 || colorType === 6) && bitDepth < 8) {
    throw new Error(`${source} has invalid PNG bit depth ${bitDepth} for colour type ${colorType}.`);
  }
  if (interlace !== 0) {
    throw new Error(
      `${source} is an interlaced (Adam7) PNG, which ShotVerdict does not decode. ` +
        'Flutter goldens are non-interlaced; re-export this image without interlacing.'
    );
  }
  if (colorType === 3 && !palette) throw new Error(`${source} is a palette PNG with no PLTE chunk.`);
  if (idat.length === 0) throw new Error(`${source} has no IDAT image data.`);
  void sawIend;

  let raw: Buffer;
  try {
    raw = zlib.inflateSync(Buffer.concat(idat));
  } catch (err) {
    throw new Error(`${source} image data does not inflate: ${(err as Error).message}`);
  }

  const rowBytes = Math.ceil((width * channels * bitDepth) / 8);
  const filterBpp = Math.max(1, Math.ceil((channels * bitDepth) / 8));
  const expected = height * (rowBytes + 1);
  if (raw.length < expected) {
    throw new Error(
      `${source} image data is truncated (${raw.length} bytes, expected at least ${expected} for ${width}x${height}).`
    );
  }

  // Unfilter scanlines in place into `rows`.
  const rows = Buffer.alloc(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (rowBytes + 1)];
    const src = y * (rowBytes + 1) + 1;
    const dst = y * rowBytes;
    const prev = dst - rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      const value = raw[src + x];
      const left = x >= filterBpp ? rows[dst + x - filterBpp] : 0;
      const up = y > 0 ? rows[prev + x] : 0;
      const upLeft = y > 0 && x >= filterBpp ? rows[prev + x - filterBpp] : 0;
      let out: number;
      switch (filter) {
        case 0: out = value; break;
        case 1: out = value + left; break;
        case 2: out = value + up; break;
        case 3: out = value + ((left + up) >> 1); break;
        case 4: out = value + paeth(left, up, upLeft); break;
        default:
          throw new Error(`${source} uses unknown PNG row filter ${filter}.`);
      }
      rows[dst + x] = out & 0xff;
    }
  }

  // Expand samples to RGBA8.
  const rgba = new Uint8Array(width * height * 4);
  const maxSample = (1 << bitDepth) - 1;
  const sampleAt = (x: number, y: number, channel: number): number => {
    // Returns the raw sample value (not scaled) for pixel x,y.
    const rowStart = y * rowBytes;
    if (bitDepth === 16) {
      const i = rowStart + (x * channels + channel) * 2;
      return (rows[i] << 8) | rows[i + 1];
    }
    if (bitDepth === 8) {
      return rows[rowStart + x * channels + channel];
    }
    // Sub-byte: only single-channel (grey / palette) reaches here.
    const bitPos = x * bitDepth;
    const byte = rows[rowStart + (bitPos >> 3)];
    const shift = 8 - bitDepth - (bitPos & 7);
    return (byte >> shift) & maxSample;
  };
  const to8 = (sample: number): number =>
    bitDepth === 16 ? sample >> 8 : bitDepth === 8 ? sample : Math.round((sample * 255) / maxSample);

  // tRNS transparent colour (grey / RGB), stored as 16-bit values.
  const trnsGrey = colorType === 0 && trns && trns.length >= 2 ? trns.readUInt16BE(0) : undefined;
  const trnsRgb =
    colorType === 2 && trns && trns.length >= 6
      ? [trns.readUInt16BE(0), trns.readUInt16BE(2), trns.readUInt16BE(4)]
      : undefined;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (colorType === 0) {
        const s = sampleAt(x, y, 0);
        const g = to8(s);
        rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g;
        rgba[o + 3] = trnsGrey !== undefined && s === trnsGrey ? 0 : 255;
      } else if (colorType === 2) {
        const r = sampleAt(x, y, 0);
        const g = sampleAt(x, y, 1);
        const b = sampleAt(x, y, 2);
        rgba[o] = to8(r); rgba[o + 1] = to8(g); rgba[o + 2] = to8(b);
        rgba[o + 3] =
          trnsRgb && r === trnsRgb[0] && g === trnsRgb[1] && b === trnsRgb[2] ? 0 : 255;
      } else if (colorType === 3) {
        const index = sampleAt(x, y, 0);
        const p = index * 3;
        rgba[o] = palette && p < palette.length ? palette[p] : 0;
        rgba[o + 1] = palette && p + 1 < palette.length ? palette[p + 1] : 0;
        rgba[o + 2] = palette && p + 2 < palette.length ? palette[p + 2] : 0;
        rgba[o + 3] = trns && index < trns.length ? trns[index] : 255;
      } else if (colorType === 4) {
        const g = to8(sampleAt(x, y, 0));
        rgba[o] = g; rgba[o + 1] = g; rgba[o + 2] = g;
        rgba[o + 3] = to8(sampleAt(x, y, 1));
      } else {
        rgba[o] = to8(sampleAt(x, y, 0));
        rgba[o + 1] = to8(sampleAt(x, y, 1));
        rgba[o + 2] = to8(sampleAt(x, y, 2));
        rgba[o + 3] = to8(sampleAt(x, y, 3));
      }
    }
  }
  return { width, height, rgba, colorType, bitDepth };
}

/** Colour statistics for blank / near-blank detection. */
export function pngStats(png: DecodedPng): PngStats {
  const totalPixels = png.width * png.height;
  // Sample at most ~1M pixels, evenly strided, so a huge golden
  // cannot make the check slow; percentages stay representative.
  const stride = Math.max(1, Math.floor(totalPixels / 1024 / 1024));
  const counts = new Map<number, { count: number; r: number; g: number; b: number; a: number }>();
  let sampled = 0;
  let transparent = 0;
  for (let i = 0; i < totalPixels; i += stride) {
    const o = i * 4;
    const a = png.rgba[o + 3];
    if (a < 8) transparent++;
    const key =
      ((png.rgba[o] >> 3) << 15) |
      ((png.rgba[o + 1] >> 3) << 10) |
      ((png.rgba[o + 2] >> 3) << 5) |
      (a >> 3);
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { count: 1, r: png.rgba[o], g: png.rgba[o + 1], b: png.rgba[o + 2], a });
    sampled++;
  }
  let dominant = { count: 0, r: 0, g: 0, b: 0, a: 255 };
  for (const entry of counts.values()) {
    if (entry.count > dominant.count) dominant = entry;
  }
  const dominantCount = dominant.count;
  const hex = (v: number): string => Math.min(255, v).toString(16).padStart(2, '0');
  const dominantAlpha = dominant.a;
  return {
    width: png.width,
    height: png.height,
    sampledPixels: sampled,
    totalPixels,
    dominantPercent: sampled ? (dominantCount / sampled) * 100 : 100,
    dominantColor:
      dominantAlpha < 8
        ? 'transparent'
        : `#${hex(dominant.r)}${hex(dominant.g)}${hex(dominant.b)}`,
    transparentPercent: sampled ? (transparent / sampled) * 100 : 100,
    distinctColors: counts.size,
  };
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length, 0);
  header.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 0);
  return Buffer.concat([header, data, crc]);
}

/** Encode RGBA8 pixels as a non-interlaced PNG (filter: none). */
export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from(PNG_SIGNATURE),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Copy of the golden with a labelled-by-colour box drawn around the
 * finding's rect (image pixel coordinates). Returns PNG bytes.
 */
export function annotatePng(
  png: DecodedPng,
  box: { x: number; y: number; width: number; height: number } | undefined,
  severity: 'error' | 'warn' | 'info'
): Buffer {
  const rgba = new Uint8Array(png.rgba);
  if (box) {
    const [r, g, b] =
      severity === 'error' ? [225, 29, 72] : severity === 'warn' ? [217, 119, 6] : [37, 99, 235];
    const thickness = Math.max(2, Math.round(Math.min(png.width, png.height) / 200));
    const x0 = Math.max(0, Math.floor(box.x));
    const y0 = Math.max(0, Math.floor(box.y));
    const x1 = Math.min(png.width - 1, Math.ceil(box.x + box.width) - 1);
    const y1 = Math.min(png.height - 1, Math.ceil(box.y + box.height) - 1);
    const set = (x: number, y: number): void => {
      if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
      const o = (y * png.width + x) * 4;
      rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = b; rgba[o + 3] = 255;
    };
    if (x1 >= x0 && y1 >= y0) {
      for (let t = 0; t < thickness; t++) {
        for (let x = x0; x <= x1; x++) {
          set(x, y0 + t);
          set(x, y1 - t);
        }
        for (let y = y0; y <= y1; y++) {
          set(x0 + t, y);
          set(x1 - t, y);
        }
      }
    }
  }
  return encodePng(png.width, png.height, rgba);
}
