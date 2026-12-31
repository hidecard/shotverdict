/**
 * Secret redaction for every ShotVerdict output surface (v1.7.0).
 *
 * Target URLs routinely carry credentials: basic-auth userinfo
 * (`https://user:pass@host/`), signed-URL query parameters
 * (`?token=…&X-Amz-Signature=…`), session ids, API keys. Evidence,
 * reports, terminal summaries, SARIF and MCP results are meant to be
 * shared (CI artifacts, agent transcripts), so no secret value may
 * survive into them. Redaction replaces the value with `***` and
 * keeps the parameter name, so the shape of the URL stays readable.
 *
 * This is defence in depth, not a vault: a secret in a URL *path*
 * segment (`/reset/<token>`) cannot be recognised generically and is
 * not redacted. Do not put secrets in paths.
 */

export const REDACTED = '***';

/** Query/fragment parameter names whose values are always secrets. */
const SENSITIVE_PARAMS = new Set([
  'token', 'accesstoken', 'refreshtoken', 'idtoken', 'authtoken',
  'apikey', 'api_key', 'key', 'secret', 'clientsecret', 'password',
  'passwd', 'pwd', 'auth', 'authorization', 'session', 'sessionid',
  'sid', 'signature', 'sig', 'xamzsignature', 'xamzcredential',
  'xgoogsignature', 'code', 'otp', 'privatekey', 'credential',
  'credentials', 'jwt', 'bearer', 'accesskey', 'secretkey',
]);

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[-_]/g, '');
}

/** True when a parameter/property name denotes a secret value. */
export function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  if (SENSITIVE_PARAMS.has(normalized)) return true;
  // Compound names: userToken, reset_password, apiSecret, authKey…
  return /(token|secret|password|passwd|apikey|privatekey|signature)$/.test(normalized);
}

function redactParams(params: URLSearchParams): boolean {
  let changed = false;
  for (const key of [...params.keys()]) {
    if (isSensitiveKey(key)) {
      params.set(key, REDACTED);
      changed = true;
    }
  }
  return changed;
}

/**
 * Redact credentials from one URL: userinfo and sensitive query /
 * fragment parameters. Non-URL input is returned via redactText.
 * Ordinary parameters (page, q, lang…) are kept.
 */
export function redactUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return redactText(input);
  }
  if (url.username) url.username = REDACTED;
  if (url.password) url.password = REDACTED;
  redactParams(url.searchParams);
  if (url.hash.length > 1 && url.hash.includes('=')) {
    // OAuth implicit-flow style: #access_token=…&token_type=bearer
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (redactParams(fragment)) url.hash = fragment.toString();
  }
  // URL re-encodes the asterisks in userinfo on some engines; keep
  // the marker readable (it is not a real credential).
  return url.toString().replace(/%2A%2A%2A/gi, REDACTED);
}

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;

/**
 * Redact secrets from free text: URLs inside it, `Authorization:
 * Bearer …` headers, and `token=…` / `"password": "…"` pairs.
 */
export function redactText(text: string): string {
  let out = text.replace(URL_PATTERN, (match) => {
    // Keep trailing sentence punctuation outside the URL.
    const trailing = match.match(/[),.;\]]+$/)?.[0] || '';
    const core = trailing ? match.slice(0, -trailing.length) : match;
    return redactUrl(core) + trailing;
  });
  out = out.replace(
    /\b(authorization\s*:\s*(?:bearer|basic)\s+)[^\s"']+/gi,
    `$1${REDACTED}`
  );
  out = out.replace(
    /(["']?(?:[A-Za-z0-9_-]*(?:token|secret|password|passwd|api[-_]?key|private[-_]?key|signature))["']?\s*[:=]\s*["']?)([^\s"',&}]+)/gi,
    (match, prefix: string, value: string) =>
      value === REDACTED ? match : `${prefix}${REDACTED}`
  );
  return out;
}

/**
 * Deep-redact a JSON-shaped value: every string passes redactText,
 * and properties with sensitive names become `***` outright.
 * Returns a copy; the input is not mutated.
 */
export function redactDeep<T>(value: T): T {
  if (typeof value === 'string') return redactText(value) as T;
  if (Array.isArray(value)) return value.map((item) => redactDeep(item)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      // Only scalar secret values are replaced wholesale; an
      // object under a sensitive name (e.g. evidence "auth":
      // { storageState: true }) is recursed into instead.
      out[key] =
        entry !== undefined &&
        entry !== null &&
        typeof entry !== 'object' &&
        isSensitiveKey(key)
          ? REDACTED
          : redactDeep(entry);
    }
    return out as T;
  }
  return value;
}
