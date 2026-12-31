import type { AssetCacheStats } from './types';

/**
 * In-memory static-asset cache (v2.0.0, `--cache` / config
 * `"cache": true`).
 *
 * A route is rendered at least 4 times (phone/desktop x light/dark),
 * more with expand/font-scale/scenario/stress passes, and every fresh
 * browser context refetches the same scripts, stylesheets, fonts and
 * images. With the cache on, the first fetch of a static asset is
 * kept in memory and later renders are served from it.
 *
 * Safety rules (the cache must never change what is checked):
 * - Documents are never cached: the main-document response (headers,
 *   cookies, Cache-Control) is judged fresh on every render, and
 *   HTML is never served stale.
 * - Only GET script/stylesheet/font/image requests over http(s).
 * - A request carrying Cookie or Authorization is never cached and
 *   never served from cache (authenticated/personalised assets stay
 *   on the wire, and one session's asset cannot leak to another).
 * - A response with Set-Cookie, or Cache-Control: no-store / private
 *   / no-cache, or a Vary on Cookie/Authorization/* is never stored.
 * - Only status 200 is stored; entries are capped per-entry and in
 *   total (oldest evicted first), so a huge asset cannot OOM the run.
 *
 * The cache lives for one run only and is never written to disk.
 */

export const ASSET_CACHE_MAX_ENTRY_BYTES = 5 * 1024 * 1024;
export const ASSET_CACHE_MAX_TOTAL_BYTES = 64 * 1024 * 1024;

const CACHEABLE_RESOURCE_TYPES = new Set(['script', 'stylesheet', 'font', 'image']);

export interface CachedAsset {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}

/** True when this request may be served from / stored in the cache. */
export function isCacheableAssetRequest(request: {
  method: string;
  resourceType: string;
  url: string;
  headers: Record<string, string>;
}): boolean {
  if (request.method !== 'GET') return false;
  if (!CACHEABLE_RESOURCE_TYPES.has(request.resourceType)) return false;
  if (!/^https?:\/\//i.test(request.url)) return false;
  const headers = lowerCaseHeaders(request.headers);
  // Authenticated or ranged requests are personalised/partial: never cache.
  if (headers['cookie'] || headers['authorization'] || headers['range']) return false;
  return true;
}

/** True when this response may be stored in the cache. */
export function isCacheableAssetResponse(response: {
  status: number;
  headers: Record<string, string>;
}): boolean {
  if (response.status !== 200) return false;
  const headers = lowerCaseHeaders(response.headers);
  if (headers['set-cookie']) return false;
  const cacheControl = (headers['cache-control'] || '').toLowerCase();
  if (/\b(no-store|private|no-cache)\b/.test(cacheControl)) return false;
  const vary = (headers['vary'] || '').toLowerCase();
  if (vary.includes('*') || vary.includes('cookie') || vary.includes('authorization')) {
    return false;
  }
  return true;
}

function lowerCaseHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) out[name.toLowerCase()] = value;
  return out;
}

/**
 * Headers safe to replay from cache: hop-by-hop and encoding headers
 * are dropped because the stored body is the decoded bytes
 * Playwright returned, not the wire bytes.
 */
export function replayHeaders(headers: Record<string, string>): Record<string, string> {
  const drop = new Set([
    'content-encoding',
    'content-length',
    'transfer-encoding',
    'connection',
    'keep-alive',
    'set-cookie',
  ]);
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (!drop.has(name.toLowerCase())) out[name] = value;
  }
  return out;
}

/** Cache key: URL plus the Accept header (format negotiation). */
export function assetCacheKey(url: string, headers: Record<string, string>): string {
  const accept = lowerCaseHeaders(headers)['accept'] || '';
  return `${url}\n${accept}`;
}

export class AssetCache {
  private entries = new Map<string, CachedAsset>();
  private bytes = 0;
  hits = 0;
  misses = 0;

  constructor(
    private maxEntryBytes: number = ASSET_CACHE_MAX_ENTRY_BYTES,
    private maxTotalBytes: number = ASSET_CACHE_MAX_TOTAL_BYTES
  ) {}

  get(key: string): CachedAsset | undefined {
    const entry = this.entries.get(key);
    if (entry) {
      this.hits += 1;
      // Refresh recency so hot assets survive eviction.
      this.entries.delete(key);
      this.entries.set(key, entry);
    }
    return entry;
  }

  /** Store an asset; returns false when it is too large to cache. */
  set(key: string, entry: CachedAsset): boolean {
    if (entry.body.length > this.maxEntryBytes) return false;
    const existing = this.entries.get(key);
    if (existing) {
      this.bytes -= existing.body.length;
      this.entries.delete(key);
    }
    while (this.bytes + entry.body.length > this.maxTotalBytes && this.entries.size > 0) {
      const oldestKey = this.entries.keys().next().value as string;
      const oldest = this.entries.get(oldestKey) as CachedAsset;
      this.bytes -= oldest.body.length;
      this.entries.delete(oldestKey);
    }
    if (this.bytes + entry.body.length > this.maxTotalBytes) return false;
    this.entries.set(key, entry);
    this.bytes += entry.body.length;
    return true;
  }

  stats(enabled: boolean): AssetCacheStats {
    return {
      enabled,
      hits: this.hits,
      misses: this.misses,
      entries: this.entries.size,
      bytes: this.bytes,
    };
  }
}
