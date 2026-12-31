import { request } from 'playwright';
import { parseProxy } from './proxy';
import type { ProxyInput, ProxySettings } from './proxy';
import type { CheckTarget, StorybookInfo } from './types';

/**
 * Storybook mode: discover stories from a running (or built) Storybook
 * and check each story's iframe page with the normal checks.
 *
 * Discovery reads the Storybook index the manager itself uses:
 * - Storybook 7+: `<base>/index.json` — `{ v, entries: { id: { id, title,
 *   name, type: "story" | "docs", ... } } }`. Only `type: "story"`
 *   entries are checked; docs pages are skipped.
 * - Storybook 6 fallback: `<base>/stories.json` — `{ v, stories: { id:
 *   { id, title|kind, name|story, ... } } }`.
 *
 * Each story is checked at `<base>/iframe.html?id=<id>&viewMode=story`
 * (the preview iframe, without the manager chrome), with the route name
 * "Title / Name" so findings read like the Storybook sidebar.
 */

export interface StoryEntry {
  id: string;
  title: string;
  name: string;
  /** Route name shown in reports: "Title / Name". */
  routeName: string;
  /** iframe.html URL that renders just this story. */
  url: string;
}

export interface StorybookDiscovery {
  info: StorybookInfo;
  stories: StoryEntry[];
  targets: CheckTarget[];
}

export const DEFAULT_MAX_STORIES = 50;

/**
 * Normalize a Storybook URL to its base directory URL (trailing slash).
 * Accepts the manager URL ("http://localhost:6006",
 * "http://localhost:6006/?path=/story/...", ".../index.html") and
 * subpath deployments ("https://example.com/storybook/").
 */
export function storybookBaseUrl(input: string): string {
  let value = input.trim();
  if (!/^https?:\/\//i.test(value)) value = 'http://' + value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid Storybook URL "${input}": expected e.g. http://localhost:6006.`);
  }
  url.search = '';
  url.hash = '';
  // Drop a trailing file segment (index.html / iframe.html) so the base
  // is the directory that holds index.json and iframe.html.
  url.pathname = url.pathname.replace(/\/(index|iframe)\.html$/i, '/');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.toString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function storyFromEntry(
  raw: Record<string, unknown>,
  baseUrl: string
): StoryEntry | undefined {
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (!id) return undefined;
  const title =
    (typeof raw.title === 'string' && raw.title) ||
    (typeof raw.kind === 'string' && raw.kind) ||
    id;
  const name =
    (typeof raw.name === 'string' && raw.name) ||
    (typeof raw.story === 'string' && raw.story) ||
    id;
  const url = new URL('iframe.html', baseUrl);
  url.searchParams.set('id', id);
  url.searchParams.set('viewMode', 'story');
  return { id, title, name, routeName: `${title} / ${name}`, url: url.toString() };
}

/**
 * Parse a Storybook index document (v7 index.json `entries`, or v6
 * stories.json `stories`, map or array form) into story entries.
 * Docs entries (type "docs") are excluded. Order is the index order.
 */
export function parseStorybookIndex(document: unknown, baseUrl: string): StoryEntry[] {
  if (!isRecord(document)) return [];
  const collection = document.entries ?? document.stories;
  const raws: unknown[] = Array.isArray(collection)
    ? collection
    : isRecord(collection)
      ? Object.values(collection)
      : [];
  const stories: StoryEntry[] = [];
  for (const raw of raws) {
    if (!isRecord(raw)) continue;
    // v7 marks docs pages type:"docs"; v6 stories.json has no type.
    if (raw.type !== undefined && raw.type !== 'story') continue;
    const story = storyFromEntry(raw, baseUrl);
    if (story) stories.push(story);
  }
  return stories;
}

async function fetchJson(
  url: string,
  proxy: ProxySettings | undefined,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; document?: unknown; error?: string }> {
  const context = await request.newContext(proxy ? { proxy } : {});
  try {
    const response = await context.get(url, { timeout: timeoutMs });
    const status = response.status();
    if (!response.ok()) return { ok: false, status };
    const text = await response.text();
    try {
      return { ok: true, status, document: JSON.parse(text) };
    } catch {
      return { ok: false, status, error: 'response was not JSON' };
    }
  } catch (err) {
    return { ok: false, status: 0, error: (err as Error).message.split('\n')[0] };
  } finally {
    await context.dispose().catch(() => undefined);
  }
}

export interface DiscoverOptions {
  maxStories?: number;
  /** Proxy for fetching the index (same value the browser will use). */
  proxy?: ProxyInput | ProxySettings;
  timeoutMs?: number;
}

/**
 * Discover stories from a Storybook base URL: try index.json (v7+)
 * first, fall back to stories.json (v6). Throws with both failures
 * named when neither yields stories — never silently checks nothing.
 */
export async function discoverStories(
  input: string,
  options: DiscoverOptions = {}
): Promise<StorybookDiscovery> {
  const baseUrl = storybookBaseUrl(input);
  const maxStories =
    options.maxStories !== undefined && options.maxStories > 0
      ? Math.floor(options.maxStories)
      : DEFAULT_MAX_STORIES;
  const proxy =
    options.proxy !== undefined ? parseProxy(options.proxy, 'proxy option') : undefined;
  const timeoutMs = options.timeoutMs || 15000;

  const failures: string[] = [];
  for (const file of ['index.json', 'stories.json']) {
    const url = new URL(file, baseUrl).toString();
    const result = await fetchJson(url, proxy, timeoutMs);
    if (!result.ok) {
      failures.push(
        `${file}: ${result.error || `HTTP ${result.status}`}`
      );
      continue;
    }
    const all = parseStorybookIndex(result.document, baseUrl);
    if (all.length === 0) {
      failures.push(`${file}: no stories found in the index`);
      continue;
    }
    const stories = all.slice(0, maxStories);
    return {
      info: {
        url: baseUrl,
        source: file,
        storiesDiscovered: all.length,
        storiesChecked: stories.length,
        truncated: all.length > stories.length,
      },
      stories,
      targets: stories.map((story) => ({
        url: story.url,
        name: story.routeName,
        story: true,
      })),
    };
  }
  throw new Error(
    `Could not discover Storybook stories at ${baseUrl} (${failures.join('; ')}). ` +
      'Is Storybook running there? ShotVerdict reads index.json (Storybook 7+) ' +
      'or stories.json (Storybook 6) from the Storybook base URL.'
  );
}
