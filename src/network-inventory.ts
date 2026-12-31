import type {
  NetworkDomainCount,
  NetworkFailedRequest,
  NetworkInventorySummary,
  NetworkRequestRecord,
  RouteNetworkInventory,
} from './types';

/**
 * Network inventory (issue #11, v1.5.0): what the page actually
 * fetched during the first normal render of each route — request
 * counts by resource type and by domain, first- vs third-party
 * split, response status classes, failed requests and (when the
 * browser reports it) response sizes.
 *
 * This is an inventory, not a performance budget: no thresholds, no
 * findings. It answers "what did this page load, from where?" in the
 * terminal, report.html and evidence.json, next to the external
 * (cross-origin DOM) inventory and third-party risk score.
 *
 * Note: data:/blob: subresources may not surface as request events
 * at all (Chromium does not emit them); nonNetworkRequests counts
 * the ones the browser does report.
 *
 * Privacy: aggregates only. Individual request URLs are NOT stored
 * (query strings carry tokens); failed requests keep origin + path
 * with the query stripped. Domains are hostnames (with port when
 * non-default).
 *
 * Capture scope (runner): the first successful normal render per
 * route, from navigation through load, auto-scroll and checks.
 * Scenario/stress/expansion renders are not re-counted, so counts
 * are per page load, not per render matrix. Requests the SSRF
 * network policy blocks appear as failed (blockedbyclient).
 */

/** Cap on domains listed per route / in the aggregate (sorted desc). */
export const NETWORK_MAX_DOMAINS = 100;
/** Cap on failed requests listed per route (count stays complete). */
export const NETWORK_MAX_FAILED_LISTED = 20;

function countBy(values: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const value of values) out[value] = (out[value] || 0) + 1;
  return out;
}

function domainCounts(records: NetworkRequestRecord[]): NetworkDomainCount[] {
  const byDomain = new Map<string, NetworkDomainCount>();
  for (const record of records) {
    const entry =
      byDomain.get(record.domain) ||
      { domain: record.domain, requests: 0, thirdParty: record.thirdParty, responseBytes: 0 };
    entry.requests += 1;
    entry.responseBytes = (entry.responseBytes || 0) + (record.responseBytes || 0);
    byDomain.set(record.domain, entry);
  }
  return [...byDomain.values()].sort(
    (a, b) => b.requests - a.requests || (a.domain < b.domain ? -1 : 1)
  );
}

function statusClasses(records: NetworkRequestRecord[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const record of records) {
    if (record.status === undefined) continue;
    const klass =
      record.status >= 200 && record.status < 300
        ? '2xx'
        : record.status >= 300 && record.status < 400
          ? '3xx'
          : record.status >= 400 && record.status < 500
            ? '4xx'
            : record.status >= 500
              ? '5xx'
              : 'other';
    out[klass] = (out[klass] || 0) + 1;
  }
  return out;
}

/**
 * Classify one observed request against the document URL.
 * Third-party = http(s)/ws(s) origin different from the document
 * origin. data:/blob:/about: etc. are neither first- nor
 * third-party network traffic: domain is the scheme label and
 * thirdParty is false; they are counted in byType and in
 * `nonNetworkRequests` of the summary.
 */
export function classifyRequest(
  input: {
    url: string;
    method?: string;
    resourceType?: string;
    status?: number;
    failure?: string;
    responseBytes?: number;
  },
  documentUrl: string
): NetworkRequestRecord {
  const resourceType = (input.resourceType || 'other').toLowerCase();
  const method = (input.method || 'GET').toUpperCase();
  let domain = '(unparsable)';
  let origin = '';
  let thirdParty = false;
  let network = false;
  try {
    const parsed = new URL(input.url);
    if (['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) {
      network = true;
      domain = parsed.host.toLowerCase();
      origin = parsed.origin;
      try {
        thirdParty = origin !== new URL(documentUrl).origin;
      } catch {
        thirdParty = false;
      }
    } else {
      domain = `(${parsed.protocol.replace(/:$/, '')}:)`;
    }
  } catch {
    /* keep the (unparsable) label; the request still counts */
  }
  return {
    url: input.url,
    method,
    resourceType,
    domain,
    origin,
    thirdParty,
    network,
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.failure ? { failure: input.failure } : {}),
    ...(input.responseBytes !== undefined && input.responseBytes > 0
      ? { responseBytes: Math.round(input.responseBytes) }
      : {}),
  };
}

/** Origin + path only (query/fragment stripped) for failed listings. */
export function safeRequestUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) {
      return parsed.origin + parsed.pathname;
    }
    return `(${parsed.protocol.replace(/:$/, '')}:)`;
  } catch {
    return '(unparsable)';
  }
}

/** Aggregate one route's captured records into its inventory entry. */
export function summarizeRouteNetwork(
  route: string,
  routeName: string | undefined,
  records: NetworkRequestRecord[]
): RouteNetworkInventory {
  const networkRecords = records.filter((r) => r.network);
  const thirdParty = networkRecords.filter((r) => r.thirdParty);
  const domains = domainCounts(networkRecords);
  const failed: NetworkFailedRequest[] = records
    .filter((r) => r.failure)
    .slice(0, NETWORK_MAX_FAILED_LISTED)
    .map((r) => ({
      url: safeRequestUrl(r.url),
      method: r.method,
      resourceType: r.resourceType,
      domain: r.domain,
      thirdParty: r.thirdParty,
      failure: r.failure as string,
    }));
  return {
    route,
    ...(routeName ? { routeName } : {}),
    totalRequests: records.length,
    networkRequests: networkRecords.length,
    nonNetworkRequests: records.length - networkRecords.length,
    byType: countBy(records.map((r) => r.resourceType)),
    byMethod: countBy(records.map((r) => r.method)),
    byDomain: domains.slice(0, NETWORK_MAX_DOMAINS),
    domainsTruncated: Math.max(0, domains.length - NETWORK_MAX_DOMAINS),
    firstParty: {
      requests: networkRecords.length - thirdParty.length,
      domains: new Set(networkRecords.filter((r) => !r.thirdParty).map((r) => r.domain)).size,
    },
    thirdParty: {
      requests: thirdParty.length,
      domains: new Set(thirdParty.map((r) => r.domain)).size,
      domainList: [...new Set(thirdParty.map((r) => r.domain))].sort(),
      byType: countBy(thirdParty.map((r) => r.resourceType)),
    },
    responses: records.filter((r) => r.status !== undefined).length,
    statusClasses: statusClasses(records),
    failedRequests: records.filter((r) => r.failure).length,
    failed,
    responseBytes: records.reduce((n, r) => n + (r.responseBytes || 0), 0),
    responsesWithSize: records.filter((r) => r.responseBytes !== undefined).length,
  };
}

/** Aggregate per-route inventories into the run-level summary. */
export function summarizeNetworkInventory(
  routes: RouteNetworkInventory[]
): NetworkInventorySummary {
  const mergeCounts = (pick: (r: RouteNetworkInventory) => Record<string, number>) => {
    const out: Record<string, number> = {};
    for (const route of routes) {
      for (const [key, n] of Object.entries(pick(route))) out[key] = (out[key] || 0) + n;
    }
    return out;
  };
  const domainMap = new Map<string, NetworkDomainCount>();
  for (const route of routes) {
    for (const entry of route.byDomain) {
      const merged =
        domainMap.get(entry.domain) ||
        { domain: entry.domain, requests: 0, thirdParty: entry.thirdParty, responseBytes: 0 };
      merged.requests += entry.requests;
      merged.responseBytes = (merged.responseBytes || 0) + (entry.responseBytes || 0);
      // A domain third-party on one route can be first-party on
      // another (multi-origin run); third-party wins so it is not
      // hidden, and per-route entries keep the exact split.
      merged.thirdParty = merged.thirdParty || entry.thirdParty;
      domainMap.set(entry.domain, merged);
    }
  }
  const domains = [...domainMap.values()].sort(
    (a, b) => b.requests - a.requests || (a.domain < b.domain ? -1 : 1)
  );
  const thirdPartyDomains = [
    ...new Set(routes.flatMap((r) => r.thirdParty.domainList)),
  ].sort();
  return {
    routes: routes.length,
    totalRequests: routes.reduce((n, r) => n + r.totalRequests, 0),
    networkRequests: routes.reduce((n, r) => n + r.networkRequests, 0),
    nonNetworkRequests: routes.reduce((n, r) => n + r.nonNetworkRequests, 0),
    byType: mergeCounts((r) => r.byType),
    byMethod: mergeCounts((r) => r.byMethod),
    byDomain: domains.slice(0, NETWORK_MAX_DOMAINS),
    domainsTruncated:
      Math.max(0, domains.length - NETWORK_MAX_DOMAINS) +
      routes.reduce((n, r) => n + r.domainsTruncated, 0),
    firstPartyRequests: routes.reduce((n, r) => n + r.firstParty.requests, 0),
    thirdParty: {
      requests: routes.reduce((n, r) => n + r.thirdParty.requests, 0),
      domains: thirdPartyDomains.length,
      domainList: thirdPartyDomains,
      byType: mergeCounts((r) => r.thirdParty.byType),
    },
    responses: routes.reduce((n, r) => n + r.responses, 0),
    statusClasses: mergeCounts((r) => r.statusClasses),
    failedRequests: routes.reduce((n, r) => n + r.failedRequests, 0),
    responseBytes: routes.reduce((n, r) => n + r.responseBytes, 0),
    responsesWithSize: routes.reduce((n, r) => n + r.responsesWithSize, 0),
  };
}
