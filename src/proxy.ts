/**
 * Proxy support for the Chromium launch.
 *
 * Precedence (highest first):
 *   1. `--proxy <url>` CLI flag
 *   2. `"proxy"` in shotverdict.config.json
 *   3. `HTTPS_PROXY` environment variable
 *   4. `HTTP_PROXY` environment variable
 * (lowercase `https_proxy` / `http_proxy` are honoured after their
 * uppercase forms, matching common tooling.)
 *
 * A proxy value is a URL: `http://host:3128`,
 * `http://user:pass@host:3128`, `socks5://host:1080`, … Credentials in
 * the URL are split out into Playwright's username/password fields and
 * are never printed or written to a report. In config, an object form
 * `{ "server": "http://host:3128", "username": "…", "password": "…",
 * "bypass": "…" }` is also accepted.
 *
 * Bypass: hosts in `NO_PROXY` / `no_proxy` never go through the proxy,
 * and neither do `localhost` / `127.0.0.1` — the app under test is
 * usually a local dev server, and an ambient corporate/CI proxy must
 * not intercept (or block) checks against it.
 */

export interface ProxySettings {
  /** Proxy server URL without credentials, e.g. "http://host:3128". */
  server: string;
  username?: string;
  password?: string;
  /** Comma-separated hosts that bypass the proxy (Playwright format). */
  bypass?: string;
}

/** What config / CLI may supply: a URL string or an object. */
export type ProxyInput =
  | string
  | { server: string; username?: string; password?: string; bypass?: string };

const SUPPORTED_PROTOCOLS = new Set(['http:', 'https:', 'socks4:', 'socks5:']);

/** Loopback hosts always bypass the proxy (local dev server). */
const ALWAYS_BYPASS = ['localhost', '127.0.0.1'];

function bypassFromEnv(env: Record<string, string | undefined>): string[] {
  const raw = env.NO_PROXY || env.no_proxy || '';
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function mergeBypass(extra: string | undefined, env: Record<string, string | undefined>): string {
  const seen = new Set<string>();
  const merged: string[] = [];
  const add = (entry: string) => {
    const key = entry.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    merged.push(entry);
  };
  for (const entry of ALWAYS_BYPASS) add(entry);
  for (const entry of bypassFromEnv(env)) add(entry);
  if (extra) {
    for (const entry of extra.split(',').map((e) => e.trim()).filter(Boolean)) add(entry);
  }
  return merged.join(',');
}

/**
 * Parse and validate one proxy value. Throws with the source named
 * (e.g. `--proxy`, `"proxy" in config`, `HTTPS_PROXY`) so a bad value
 * is a clear usage error, never a silent direct connection.
 * The value itself is not echoed back: it may contain a password.
 */
export function parseProxy(
  value: ProxyInput,
  source: string,
  env: Record<string, string | undefined> = process.env
): ProxySettings {
  let serverRaw: string;
  let username: string | undefined;
  let password: string | undefined;
  let bypassExtra: string | undefined;

  if (typeof value === 'string') {
    serverRaw = value.trim();
  } else if (value && typeof value === 'object' && typeof value.server === 'string') {
    serverRaw = value.server.trim();
    username = value.username;
    password = value.password;
    bypassExtra = value.bypass;
  } else {
    throw new Error(
      `Invalid ${source}: expected a proxy URL string like "http://host:3128" ` +
        `(or an object with a "server" field).`
    );
  }
  if (!serverRaw) {
    throw new Error(`Invalid ${source}: empty proxy value.`);
  }
  // Be forgiving: "host:3128" means "http://host:3128".
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(serverRaw) ? serverRaw : 'http://' + serverRaw;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error(
      `Invalid ${source}: could not parse it as a proxy URL. ` +
        `Expected something like "http://host:3128" or "socks5://host:1080".`
    );
  }
  if (!SUPPORTED_PROTOCOLS.has(url.protocol)) {
    throw new Error(
      `Invalid ${source}: unsupported proxy scheme "${url.protocol.replace(':', '')}". ` +
        `Use http, https, socks4 or socks5.`
    );
  }
  if (!url.hostname) {
    throw new Error(`Invalid ${source}: proxy URL has no host.`);
  }
  if (url.username && username === undefined) username = decodeURIComponent(url.username);
  if (url.password && password === undefined) password = decodeURIComponent(url.password);

  const settings: ProxySettings = {
    server: `${url.protocol}//${url.host}`,
    bypass: mergeBypass(bypassExtra, env),
  };
  if (username !== undefined) settings.username = username;
  if (password !== undefined) settings.password = password;
  return settings;
}

/**
 * Resolve the effective proxy from flag / config / environment, in
 * that precedence. Returns undefined when no proxy is configured
 * anywhere (direct connection, the previous behaviour).
 */
export function resolveProxy(
  flagProxy: ProxyInput | undefined,
  configProxy: ProxyInput | undefined,
  env: Record<string, string | undefined> = process.env
): ProxySettings | undefined {
  if (flagProxy !== undefined) return parseProxy(flagProxy, '--proxy', env);
  if (configProxy !== undefined) return parseProxy(configProxy, '"proxy" in config', env);
  for (const name of ['HTTPS_PROXY', 'HTTP_PROXY', 'https_proxy', 'http_proxy']) {
    const value = env[name];
    if (value && value.trim()) return parseProxy(value, name, env);
  }
  return undefined;
}
