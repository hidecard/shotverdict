import type { NetworkPolicyName, ShotVerdictConfig } from './types';

/**
 * SSRF / scanner self-security (v1.3.0).
 *
 * ShotVerdict renders whatever URL it is given in a real browser, so
 * pointing it at an internal address makes the scanner itself the
 * SSRF client. The network policy is the guard:
 *
 *  - `--network-policy allow-private` (default, for local dev):
 *    localhost / private / link-local targets are allowed.
 *  - `--network-policy public-only`: localhost, private, link-local,
 *    CGNAT, documentation/reserved and `.local`/`.internal` target
 *    URLs are refused before the browser launches (exit 2), and the
 *    browser is stopped from fetching such subresources too.
 *  - Cloud metadata endpoints — 169.254.169.254 and
 *    metadata.google.internal — are ALWAYS blocked (targets and
 *    subresource requests), in both policies, unless the host is
 *    explicitly listed in config `network.allowedHosts`.
 *  - Config `network.blockedHosts` always wins; `allowedHosts`
 *    exempts a host from the metadata block and from public-only.
 *    Entries are exact hosts or `*.suffix` wildcards.
 *
 * Honest limit (DNS rebinding): host checks are lexical — they judge
 * the hostname/IP written in the URL. A public hostname whose DNS
 * resolves (or rebinds) to a private address is NOT detected: the
 * browser resolves DNS itself and ShotVerdict does not pin or
 * re-check resolved addresses. public-only therefore stops direct
 * internal URLs, not a hostile DNS record. Run untrusted targets in
 * a network sandbox if that threat matters.
 */

export interface ResolvedNetworkPolicy {
  name: NetworkPolicyName;
  allowPrivateAddresses: boolean;
  allowedHosts: string[];
  blockedHosts: string[];
}

export const METADATA_HOSTS = ['169.254.169.254', 'metadata.google.internal'];

export function parseNetworkPolicyName(value: unknown, source: string): NetworkPolicyName {
  if (value === 'public-only' || value === 'allow-private') return value;
  throw new Error(
    `Invalid ${source} "${String(value)}": expected "public-only" or "allow-private".`
  );
}

function hostList(value: unknown, source: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !v.trim())) {
    throw new Error(`Invalid ${source}: expected an array of host strings, e.g. ["staging.example.com", "*.internal.example.com"].`);
  }
  return value.map((v) => v.trim().toLowerCase().replace(/^\[|\]$/g, ''));
}

/**
 * Resolve the effective policy. Precedence: CLI flag > config
 * `networkPolicy` > config `network.allowPrivateAddresses` >
 * allow-private (local dev default, documented).
 */
export function resolveNetworkPolicy(
  config: ShotVerdictConfig,
  cliPolicy?: NetworkPolicyName
): ResolvedNetworkPolicy {
  const network = config.network || {};
  if (
    network.allowPrivateAddresses !== undefined &&
    typeof network.allowPrivateAddresses !== 'boolean'
  ) {
    throw new Error('Invalid "network.allowPrivateAddresses" in config: expected true or false.');
  }
  const name: NetworkPolicyName =
    cliPolicy !== undefined
      ? parseNetworkPolicyName(cliPolicy, '--network-policy')
      : config.networkPolicy !== undefined
        ? parseNetworkPolicyName(config.networkPolicy, '"networkPolicy" in config')
        : network.allowPrivateAddresses === false
          ? 'public-only'
          : 'allow-private';
  return {
    name,
    allowPrivateAddresses: name === 'allow-private',
    allowedHosts: hostList(network.allowedHosts, '"network.allowedHosts" in config'),
    blockedHosts: hostList(network.blockedHosts, '"network.blockedHosts" in config'),
  };
}

/** Hostname of a URL, lower-cased, IPv6 brackets stripped. '' if unparsable. */
export function urlHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  } catch {
    return '';
  }
}

function hostMatches(host: string, patterns: string[]): boolean {
  return patterns.some((pattern) =>
    pattern.startsWith('*.')
      ? host === pattern.slice(2) || host.endsWith(pattern.slice(1))
      : host === pattern
  );
}

function ipv4Parts(host: string): number[] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  return parts.every((n) => n >= 0 && n <= 255) ? parts : null;
}

/** Why an IPv4 address is not a public internet address, or null if it is. */
function ipv4NonPublicReason(parts: number[]): string | null {
  const [a, b] = parts;
  if (a === 127) return 'loopback address';
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
    return 'private address (RFC 1918)';
  }
  if (a === 169 && b === 254) return 'link-local address';
  if (a === 100 && b >= 64 && b <= 127) return 'CGNAT shared address space';
  if (a === 0) return '"this host" address (0.0.0.0/8)';
  if (a === 192 && b === 0 && parts[2] === 0) return 'IETF special-registry address';
  if ((a === 192 && b === 0 && parts[2] === 2) || (a === 198 && b === 51 && parts[2] === 100) || (a === 203 && b === 0 && parts[2] === 113)) {
    return 'documentation (TEST-NET) address';
  }
  if (a === 198 && (b === 18 || b === 19)) return 'benchmarking address';
  if (a >= 224) return 'multicast/reserved address';
  return null;
}

/** Expand an IPv6 literal to 8 hextets, or null. Handles :: and v4 tails. */
function ipv6Hextets(host: string): number[] | null {
  if (!host.includes(':')) return null;
  let value = host.toLowerCase();
  const v4Tail = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(value);
  if (v4Tail) {
    const parts = ipv4Parts(v4Tail[1]);
    if (!parts) return null;
    const hi = ((parts[0] << 8) | parts[1]).toString(16);
    const lo = ((parts[2] << 8) | parts[3]).toString(16);
    value = value.slice(0, v4Tail.index) + hi + ':' + lo;
  }
  const halves = value.split('::');
  if (halves.length > 2) return null;
  const parse = (side: string): number[] | null => {
    if (!side) return [];
    const out: number[] = [];
    for (const piece of side.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(piece)) return null;
      out.push(parseInt(piece, 16));
    }
    return out;
  };
  const head = parse(halves[0]);
  const tail = halves.length === 2 ? parse(halves[1]) : [];
  if (!head || !tail) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const missing = 8 - head.length - tail.length;
  if (missing < 1) return null;
  return [...head, ...Array(missing).fill(0), ...tail];
}

function ipv6NonPublicReason(host: string): string | null {
  const h = ipv6Hextets(host);
  if (!h) return 'unparsable IP literal';
  if (h.every((n) => n === 0)) return 'unspecified address (::)';
  if (h.slice(0, 7).every((n) => n === 0) && h[7] === 1) return 'loopback address (::1)';
  // IPv4-mapped ::ffff:a.b.c.d — judge the embedded IPv4 address.
  if (h.slice(0, 5).every((n) => n === 0) && h[5] === 0xffff) {
    return ipv4NonPublicReason([h[6] >> 8, h[6] & 0xff, h[7] >> 8, h[7] & 0xff]);
  }
  if ((h[0] & 0xffc0) === 0xfe80) return 'link-local address (fe80::/10)';
  if ((h[0] & 0xfe00) === 0xfc00) return 'unique-local address (fc00::/7)';
  if ((h[0] & 0xff00) === 0xff00) return 'multicast address';
  if (h[0] === 0x2001 && h[1] === 0x0db8) return 'documentation address (2001:db8::/32)';
  if (h[0] === 0x0100) return 'discard-only address (100::/64)';
  return null;
}

/**
 * Why a host is local/private/non-public, or null when it looks like a
 * public host. Lexical only — see the DNS-rebinding limit above.
 */
export function nonPublicHostReason(host: string): string | null {
  const normalized = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!normalized) return 'empty host';
  if (normalized === 'localhost' || normalized.endsWith('.localhost')) return 'localhost';
  if (normalized.endsWith('.local')) return 'mDNS (.local) host';
  if (normalized.endsWith('.internal')) return 'internal (.internal) host';
  if (normalized.endsWith('.home.arpa')) return 'home-network (.home.arpa) host';
  const v4 = ipv4Parts(normalized);
  if (v4) return ipv4NonPublicReason(v4);
  if (normalized.includes(':')) return ipv6NonPublicReason(normalized);
  return null;
}

export function isMetadataHost(host: string): boolean {
  return METADATA_HOSTS.includes(host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, ''));
}

/**
 * Why this URL is blocked by the policy, or null when allowed.
 * Non-http(s) URLs (data:, blob:, about:) are not network targets and
 * pass; the browser checks only ever navigate to http(s).
 */
export function networkBlockReason(url: string, policy: ResolvedNetworkPolicy): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `unparsable URL "${url}"`;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    return null;
  }
  const host = urlHost(url);
  if (hostMatches(host, policy.blockedHosts)) {
    return `host "${host}" is in config network.blockedHosts`;
  }
  const explicitlyAllowed = hostMatches(host, policy.allowedHosts);
  if (isMetadataHost(host) && !explicitlyAllowed) {
    return (
      `host "${host}" is a cloud metadata endpoint; ShotVerdict always blocks it ` +
      '(SSRF guard). List it in config network.allowedHosts only if you really mean to scan it.'
    );
  }
  if (!policy.allowPrivateAddresses && !explicitlyAllowed) {
    const reason = nonPublicHostReason(host);
    if (reason) {
      return (
        `host "${host}" is a ${reason} and --network-policy public-only blocks ` +
        'localhost/private/link-local targets. Use --network-policy allow-private ' +
        'for local dev, or list the host in config network.allowedHosts.'
      );
    }
  }
  return null;
}

/** Throw a clear error when a target URL violates the policy. */
export function assertUrlAllowed(url: string, policy: ResolvedNetworkPolicy): void {
  const reason = networkBlockReason(url, policy);
  if (reason) {
    throw new Error(`Network policy (${policy.name}) blocks target ${url}: ${reason}`);
  }
}
