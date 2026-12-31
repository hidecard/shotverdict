/**
 * Visual regression engine: pixel-difference percentage and SSIM
 * (Structural Similarity Index) between two renders of the same page.
 *
 * Operates on decoded PNGs (see png.ts). Works entirely in-process, no
 * native image library — suitable for CI without canvas/cairo.
 *
 * Usage:
 *   import { decodePng } from './png';
 *   import { pixelDiffPercent, ssim } from './visual-diff';
 *   const a = decodePng(bufferA);
 *   const b = decodePng(bufferB);
 *   const pct = pixelDiffPercent(a, b);   // 0..100, percent of differing pixels
 *   const sim = ssim(a, b);               // 0..1, 1 = identical
 */

import { decodePng, DecodedPng } from './png';

export interface DiffResult {
  /** Pixel-difference percentage (0-100). */
  pixelDiffPercent: number;
  /** SSIM similarity (0-1). 1 = identical. */
  ssim: number;
  /** Number of pixels that differ above the luminance threshold. */
  differingPixels: number;
  /** Total pixels compared. */
  totalPixels: number;
  /** Image size (must match between the two renders). */
  width: number;
  height: number;
}

export interface DiffThresholds {
  /** Max pixel-diff percent before flagging. Default 2. */
  maxPixelDiffPercent: number;
  /** Min SSIM before flagging. Default 0.98. */
  minSsim: number;
  /** Luminance threshold (0-255) for treating pixels as different. Default 16. */
  luminanceThreshold: number;
}

export const DEFAULT_DIFF_THRESHOLDS: DiffThresholds = {
  maxPixelDiffPercent: 2,
  minSsim: 0.98,
  luminanceThreshold: 16,
};

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Resize a DecodedPng to a target size using nearest-neighbour (fast, no aliasing assumptions). */
function nearestResize(png: DecodedPng, targetWidth: number, targetHeight: number): Uint8Array {
  const src = png.rgba;
  const out = new Uint8Array(targetWidth * targetHeight * 4);
  const xScale = png.width / targetWidth;
  const yScale = png.height / targetHeight;
  for (let y = 0; y < targetHeight; y++) {
    const sy = Math.min(png.height - 1, Math.floor(y * yScale));
    const srcRow = sy * png.width * 4;
    const dstRow = y * targetWidth * 4;
    for (let x = 0; x < targetWidth; x++) {
      const sx = Math.min(png.width - 1, Math.floor(x * xScale));
      const s = (srcRow + sx * 4);
      const d = (dstRow + x * 4);
      out[d] = src[s];
      out[d + 1] = src[s + 1];
      out[d + 2] = src[s + 2];
      out[d + 3] = src[s + 3];
    }
  }
  return out;
}

function toGrayscale(rgba: Uint8Array, width: number, height: number): Float64Array {
  const gray = new Float64Array(width * height);
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    // Premultiply alpha over black for a stable comparison.
    const a = rgba[p + 3] / 255;
    gray[i] = (luminance(rgba[p], rgba[p + 1], rgba[p + 2]) * a);
  }
  return gray;
}

/** Mean of a Float64Array region. */
function regionMean(gray: Float64Array, width: number, height: number, y0: number, x0: number, size: number): number {
  let sum = 0;
  let count = 0;
  for (let y = y0; y < y0 + size; y++) {
    if (y < 0 || y >= height) continue;
    const row = y * width;
    for (let x = x0; x < x0 + size; x++) {
      if (x < 0 || x >= width) continue;
      sum += gray[row + x];
      count++;
    }
  }
  return count ? sum / count : 0;
}

/** Variance of a Float64Array region around its mean. */
function regionVariance(gray: Float64Array, width: number, height: number, y0: number, x0: number, size: number, mean: number): number {
  let sum = 0;
  let count = 0;
  for (let y = y0; y < y0 + size; y++) {
    if (y < 0 || y >= height) continue;
    const row = y * width;
    for (let x = x0; x < x0 + size; x++) {
      if (x < 0 || x >= width) continue;
      const d = gray[row + x] - mean;
      sum += d * d;
      count++;
    }
  }
  return count ? sum / count : 0;
}

/** Covariance of two regions around their means. */
function regionCovariance(a: Float64Array, b: Float64Array, width: number, height: number, y0: number, x0: number, size: number, meanA: number, meanB: number): number {
  let sum = 0;
  let count = 0;
  for (let y = y0; y < y0 + size; y++) {
    const row = y * width;
    for (let x = x0; x < x0 + size; x++) {
      if (x < width && y < height) {
        sum += (a[row + x] - meanA) * (b[row + x] - meanB);
        count++;
      }
    }
  }
  return count ? sum / count : 0;
}

/**
 * SSIM (Structural Similarity Index) between two same-sized images.
 * Uses an 11x11 Gaussian-like window, constants C1=(0.01*255)^2,
 * C2=(0.03*255)^2, C3=C2/2. Returns 0..1.
 */
export function ssim(a: DecodedPng, b: DecodedPng): number {
  const targetWidth = Math.min(a.width, b.width);
  const targetHeight = Math.min(a.height, b.height);
  const workSize = Math.max(8, Math.min(256, targetWidth, targetHeight));
  const ga = toGrayscale(nearestResize(a, workSize, workSize), workSize, workSize);
  const gb = toGrayscale(nearestResize(b, workSize, workSize), workSize, workSize);

  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;

  const window = 11;
  const half = Math.floor(window / 2);
  let sum = 0;
  let count = 0;

  for (let y = half; y < workSize - half; y += window) {
    for (let x = half; x < workSize - half; x += window) {
      const y0 = y - half;
      const x0 = x - half;
      const muA = regionMean(ga, workSize, workSize, y0, x0, window);
      const muB = regionMean(gb, workSize, workSize, y0, x0, window);
      const varA = regionVariance(ga, workSize, workSize, y0, x0, window, muA);
      const varB = regionVariance(gb, workSize, workSize, y0, x0, window, muB);
      const covar = regionCovariance(ga, gb, workSize, workSize, y0, x0, window, muA, muB);
      const ssimMap = ((2 * muA * muB + C1) * (2 * covar + C2)) /
        ((muA * muA + muB * muB + C1) * (varA + varB + C2));
      sum += ssimMap;
      count++;
    }
  }
  return count ? sum / count : 1;
}

/**
 * Pixel-difference percentage between two images.
 * Pixels whose luminance differs by more than `threshold` count as
 * different. Returns 0-100.
 */
export function pixelDiffPercent(a: DecodedPng, b: DecodedPng, threshold = DEFAULT_DIFF_THRESHOLDS.luminanceThreshold): number {
  const targetWidth = Math.min(a.width, b.width);
  const targetHeight = Math.min(a.height, b.height);
  const workSize = Math.max(8, Math.min(512, targetWidth, targetHeight));
  const ga = toGrayscale(nearestResize(a, workSize, workSize), workSize, workSize);
  const gb = toGrayscale(nearestResize(b, workSize, workSize), workSize, workSize);
  let differing = 0;
  let total = 0;
  for (let i = 0; i < workSize * workSize; i++) {
    total++;
    if (Math.abs(ga[i] - gb[i]) > threshold) differing++;
  }
  return total ? (differing / total) * 100 : 0;
}

/** Combined pixel-diff + SSIM comparison. */
export function compareImages(a: DecodedPng, b: DecodedPng, thresholds: DiffThresholds = DEFAULT_DIFF_THRESHOLDS): DiffResult {
  const targetWidth = Math.min(a.width, b.width);
  const targetHeight = Math.min(a.height, b.height);
  const workSize = Math.max(8, Math.min(512, targetWidth, targetHeight));
  const ga = toGrayscale(nearestResize(a, workSize, workSize), workSize, workSize);
  const gb = toGrayscale(nearestResize(b, workSize, workSize), workSize, workSize);

  let differing = 0;
  let total = 0;
  for (let i = 0; i < workSize * workSize; i++) {
    total++;
    if (Math.abs(ga[i] - gb[i]) > thresholds.luminanceThreshold) differing++;
  }
  const pixelDiffPercent = total ? (differing / total) * 100 : 0;
  const sim = ssim(a, b);

  return {
    pixelDiffPercent,
    ssim: sim,
    differingPixels: differing,
    totalPixels: total,
    width: targetWidth,
    height: targetHeight,
  };
}

/** True when the diff exceeds thresholds (a visual regression). */
export function isRegression(diff: DiffResult, thresholds: DiffThresholds = DEFAULT_DIFF_THRESHOLDS): boolean {
  return diff.pixelDiffPercent > thresholds.maxPixelDiffPercent || diff.ssim < thresholds.minSsim;
}
