import type {
  CheckId,
  ExternalResource,
  RawFinding,
  RouteExternalResources,
  SecurityProfile,
  SecuritySummary,
  Severity,
  ThirdPartyRisk,
} from './types';

/**
 * Passive web security QA (v1.1.0, extended v1.3.0) — deterministic
 * checks next to the layout checks, in the same finding format.
 *
 * Eleven checks:
 *  - `security-header`      main-document response headers (warn)
 *  - `permissions-policy`   missing, or camera/mic/geo/payment/usb = * (warn)
 *  - `coop`                 Cross-Origin-Opener-Policy missing/unsafe-none (warn)
 *  - `corp`                 Cross-Origin-Resource-Policy missing/cross-origin (warn)
 *  - `cache-control`        sensitive route without no-store (warn, opt-in routes)
 *  - `insecure-cookie`      Set-Cookie flags on https (warn)
 *  - `mixed-content`        https page loading http subresources (error)
 *  - `insecure-form`        form posting over http / password over GET (error)
 *  - `unsafe-target-blank`  target=_blank without rel=noopener (warn)
 *  - `inline-script`        inline on* handlers / javascript: URLs (warn)
 *  - `sri`                  external script/stylesheet without integrity (warn)
 *
 * Scope, prominently: this is PASSIVE. It reads the main document's
 * response headers, Set-Cookie flags and the rendered DOM of pages it
 * was told to load. It is NOT a penetration test: it does not probe
 * other endpoints, test authentication/authorization, fuzz inputs,
 * or test for SQL injection / XSS execution / SSRF in the target app.
 * A clean run means "none of these passive problems", not "secure".
 *
 * Profiles (`security.profile` / `--security-profile`) map severities:
 * relaxed = headers info + HSTS off; balanced = the defaults above;
 * strict = header/cookie/SRI/cache findings error; owasp-baseline =
 * strict + weak-value rules (CSP 'unsafe-inline'/'unsafe-eval',
 * HSTS max-age < 1 year or no includeSubDomains, weak Referrer-Policy,
 * COOP same-origin-allow-popups, SameSite=None cookies) and
 * inline-script/unsafe-target-blank error. `severityOverrides` win
 * over the profile. Mixed-content/insecure-form stay error in every
 * profile — they are live defects, not header hygiene.
 *
 * Every security finding carries `confidence` and `source`
 * (response-header / set-cookie / rendered-dom).
 *
 * Dedupe design (runner): none of these depend on viewport, theme or
 * text expansion, so the runner emits them once per route, on the first
 * successful normal render — not once per render. Header/cookie
 * findings are additionally deduplicated across routes that share the
 * same document path (Storybook story iframes), so 50 stories do not
 * repeat the same missing-header warnings 50 times.
 */

export const SECURITY_CHECKS = [
  'security-header',
  'mixed-content',
  'insecure-form',
  'unsafe-target-blank',
  'inline-script',
  'insecure-cookie',
  'permissions-policy',
  'coop',
  'corp',
  'sri',
  'cache-control',
] as const;

export function isSecurityCheck(check: string): boolean {
  return (SECURITY_CHECKS as readonly string[]).includes(check);
}

/** Header/cookie findings have no element to box in a screenshot. */
export function isResponseFinding(check: string): boolean {
  return (
    check === 'security-header' ||
    check === 'insecure-cookie' ||
    check === 'permissions-policy' ||
    check === 'coop' ||
    check === 'corp' ||
    check === 'cache-control'
  );
}

export interface SecurityCheckOptions {
  profile?: SecurityProfile;
  /** Route patterns whose responses must send Cache-Control: no-store. */
  sensitiveRoutes?: string[];
}

/**
 * Map a security finding's severity through a profile. Returns 'off'
 * when the profile suppresses it (relaxed + HSTS). Non-security
 * findings pass through unchanged.
 */
export function profileSeverity(
  finding: RawFinding,
  profile: SecurityProfile
): Severity | 'off' {
  if (!isSecurityCheck(finding.check) || profile === 'balanced') return finding.severity;
  const header = String(finding.measured.header || '');
  if (profile === 'relaxed') {
    if (finding.check === 'security-header' && header === 'strict-transport-security') {
      return 'off';
    }
    if (finding.check === 'mixed-content' || finding.check === 'insecure-form') {
      return 'error';
    }
    // A broad Permissions-Policy grant is a live exposure, not hygiene.
    if (finding.check === 'permissions-policy' && finding.measured.kind === 'broad') {
      return 'warn';
    }
    return 'info';
  }
  // strict + owasp-baseline
  if (
    finding.check === 'security-header' ||
    finding.check === 'permissions-policy' ||
    finding.check === 'coop' ||
    finding.check === 'corp' ||
    finding.check === 'cache-control' ||
    finding.check === 'insecure-cookie' ||
    finding.check === 'sri' ||
    finding.check === 'mixed-content' ||
    finding.check === 'insecure-form'
  ) {
    return 'error';
  }
  return profile === 'owasp-baseline' ? 'error' : 'warn';
}

/** Apply a profile to a list of findings (drops 'off', re-severities). */
export function applySecurityProfile(
  findings: RawFinding[],
  profile: SecurityProfile
): RawFinding[] {
  const out: RawFinding[] = [];
  for (const finding of findings) {
    const severity = profileSeverity(finding, profile);
    if (severity === 'off') continue;
    out.push({ ...finding, severity });
  }
  return out;
}

/**
 * Sensitive-route pattern match against a URL path: a pattern with
 * `*` is a glob (`/admin/*`, `*checkout*`); without `*` it is a
 * substring (`/account` matches `/account/settings`).
 */
export function matchesSensitiveRoute(pathname: string, patterns: string[]): string | undefined {
  for (const pattern of patterns) {
    if (!pattern) continue;
    if (pattern.includes('*')) {
      const regex = new RegExp(
        '^' + pattern.split('*').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$'
      );
      if (regex.test(pathname)) return pattern;
    } else if (pathname.includes(pattern)) {
      return pattern;
    }
  }
  return undefined;
}

function schemeOf(url: string): string {
  try {
    return new URL(url).protocol.replace(':', '').toLowerCase();
  } catch {
    return '';
  }
}

function truncate(value: string, max = 120): string {
  return value.length > max ? value.slice(0, max) + '…' : value;
}

/**
 * Response-header checks for the main document.
 *
 * `headers` is a case-insensitive name -> value map (multiple values may
 * be joined with ", "). Only http/https documents are checked; HSTS is
 * only required on https (browsers ignore it over http). Every finding
 * is `warn` by default so a local dev server without headers does not
 * fail the run — raise `security-header` to `error` in
 * `severityOverrides` to gate on it, or turn it `off`.
 */
export function checkResponseHeaders(
  url: string,
  headers: Record<string, string | string[] | undefined>,
  options: SecurityCheckOptions = {}
): RawFinding[] {
  const profile = options.profile || 'balanced';
  const owasp = profile === 'owasp-baseline';
  const scheme = schemeOf(url);
  if (scheme !== 'http' && scheme !== 'https') return [];
  const get = (name: string): string | undefined => {
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() !== name) continue;
      const joined = Array.isArray(value) ? value.join(', ') : value;
      return joined === undefined ? undefined : String(joined).trim();
    }
    return undefined;
  };

  const findings: RawFinding[] = [];
  const push = (
    header: string,
    message: string,
    present: string,
    fixHint: string,
    check: CheckId = 'security-header',
    kind = 'missing-or-weak',
    extraMeasured: Record<string, string> = {}
  ): void => {
    findings.push({
      check,
      severity: 'warn',
      // Distinct selector per header: the baseline fingerprint includes
      // the selector, so fixing one header and losing another is a new
      // finding, not a silently still-baselined count.
      selector: 'response header: ' + header,
      message,
      measured: { header, present: truncate(present), scheme, kind, ...extraMeasured },
      fixHint,
      confidence: 'high',
      source: 'response-header',
    });
  };

  const csp = get('content-security-policy');
  const cspReportOnly = get('content-security-policy-report-only');
  if (!csp) {
    push(
      'content-security-policy',
      cspReportOnly
        ? 'Main document sends Content-Security-Policy-Report-Only but no enforcing Content-Security-Policy header; violations are reported, not blocked.'
        : 'Main document has no Content-Security-Policy header, so injected scripts/styles have no browser-enforced limit.',
      cspReportOnly ? 'report-only only' : 'missing',
      "Send a Content-Security-Policy header, starting from e.g. \"default-src 'self'; object-src 'none'; base-uri 'self'\" and loosening only what the page needs. Test in report-only mode first, then enforce."
    );
  }

  if (owasp && csp) {
    // OWASP baseline judges CSP strength, not just presence: script
    // sources (script-src, else default-src) must not allow inline /
    // eval / any origin.
    const directives = new Map<string, string>();
    for (const part of csp.split(';')) {
      const tokens = part.trim().split(/\s+/).filter(Boolean);
      if (tokens.length) directives.set(tokens[0].toLowerCase(), tokens.slice(1).join(' '));
    }
    const scriptSrc = directives.get('script-src') ?? directives.get('default-src') ?? '';
    const weak = ["'unsafe-inline'", "'unsafe-eval'", '*'].filter((token) =>
      scriptSrc.split(/\s+/).includes(token)
    );
    if (weak.length) {
      push(
        'content-security-policy',
        `Content-Security-Policy script sources allow ${weak.join(', ')}, so injected inline script can still run (OWASP baseline).`,
        truncate(csp, 80),
        "Remove 'unsafe-inline'/'unsafe-eval'/* from script-src (use nonces or hashes for the scripts you ship) so the CSP actually limits injected script.",
        'security-header',
        'weak-csp',
        { weak: weak.join(', ') }
      );
    }
  }

  const xcto = get('x-content-type-options');
  if (!xcto || xcto.toLowerCase() !== 'nosniff') {
    push(
      'x-content-type-options',
      xcto
        ? `X-Content-Type-Options is "${truncate(xcto, 60)}", not "nosniff"; browsers may MIME-sniff responses into a different content type.`
        : 'Main document has no X-Content-Type-Options: nosniff header, so browsers may MIME-sniff responses into a different content type.',
      xcto || 'missing',
      'Send "X-Content-Type-Options: nosniff" on the document (and ideally every response).'
    );
  }

  const referrer = get('referrer-policy');
  if (!referrer) {
    push(
      'referrer-policy',
      'Main document has no Referrer-Policy header, so full URLs (which can carry tokens or private paths) may leak to other sites in the Referer header.',
      'missing',
      'Send "Referrer-Policy: strict-origin-when-cross-origin" (or "no-referrer" if the app never needs referrers).'
    );
  }

  if (owasp && referrer && /^(unsafe-url|no-referrer-when-downgrade)$/i.test(referrer.trim())) {
    push(
      'referrer-policy',
      `Referrer-Policy is "${truncate(referrer, 60)}", which leaks full URLs cross-origin (OWASP baseline).`,
      referrer,
      'Send "Referrer-Policy: strict-origin-when-cross-origin" (or "no-referrer" / "same-origin").',
      'security-header',
      'weak-referrer-policy'
    );
  }

  const xfo = get('x-frame-options');
  const frameAncestors = csp ? /(?:^|;)\s*frame-ancestors\b([^;]*)/i.exec(csp) : null;
  const xfoOk = !!xfo && /^(deny|sameorigin)$/i.test(xfo.trim());
  if (!xfoOk && !frameAncestors) {
    push(
      'x-frame-options',
      xfo
        ? `X-Frame-Options is "${truncate(xfo, 60)}" (not DENY or SAMEORIGIN) and the CSP has no frame-ancestors directive, so other sites can frame this page (clickjacking).`
        : 'Main document has neither X-Frame-Options (DENY/SAMEORIGIN) nor a CSP frame-ancestors directive, so other sites can frame this page (clickjacking).',
      xfo || 'missing',
      "Send \"X-Frame-Options: SAMEORIGIN\" (or DENY), or add \"frame-ancestors 'self'\" to the Content-Security-Policy. If the page must be embeddable, allow only the origins that need it."
    );
  }

  if (scheme === 'https') {
    const hsts = get('strict-transport-security');
    const maxAge = hsts ? /max-age\s*=\s*(\d+)/i.exec(hsts) : null;
    if (!hsts || !maxAge || Number(maxAge[1]) <= 0) {
      push(
        'strict-transport-security',
        hsts
          ? `Strict-Transport-Security is "${truncate(hsts, 60)}" with no positive max-age, so it does not force HTTPS on repeat visits.`
          : 'HTTPS document has no Strict-Transport-Security (HSTS) header, so a first visit can still be downgraded to http.',
        hsts || 'missing',
        'Send "Strict-Transport-Security: max-age=31536000; includeSubDomains" once every subdomain is https-ready (start with a small max-age while testing).'
      );
    } else if (
      owasp &&
      (Number(maxAge[1]) < 31536000 || !/includesubdomains/i.test(hsts))
    ) {
      push(
        'strict-transport-security',
        `Strict-Transport-Security is "${truncate(hsts, 60)}": OWASP baseline wants max-age of at least 31536000 (one year) and includeSubDomains.`,
        hsts,
        'Send "Strict-Transport-Security: max-age=31536000; includeSubDomains" once every subdomain is https-ready.',
        'security-header',
        'weak-hsts'
      );
    }
  }

  // ---- permissions-policy -------------------------------------------
  const permissionsPolicy = get('permissions-policy');
  if (!permissionsPolicy) {
    push(
      'permissions-policy',
      'Main document has no Permissions-Policy header, so powerful browser features (camera, microphone, geolocation, payment, usb) are governed only by browser defaults and any embedded frame can request them.',
      'missing',
      'Send a Permissions-Policy that turns off what the app does not use, e.g. "camera=(), microphone=(), geolocation=(), payment=(), usb=()" and allow a feature only for the origins that need it.',
      'permissions-policy',
      'missing'
    );
  } else {
    const broad: string[] = [];
    for (const directive of permissionsPolicy.split(',')) {
      const match = /^\s*([a-z-]+)\s*=\s*(.+?)\s*$/i.exec(directive);
      if (!match) continue;
      const feature = match[1].toLowerCase();
      if (!['camera', 'microphone', 'geolocation', 'payment', 'usb'].includes(feature)) continue;
      const allowlist = match[2].replace(/[()"]/g, ' ').split(/\s+/).filter(Boolean);
      if (allowlist.includes('*')) broad.push(feature);
    }
    if (broad.length) {
      push(
        'permissions-policy',
        `Permissions-Policy grants ${broad.join(', ')} to every origin (*), including embedded third-party frames.`,
        permissionsPolicy,
        'Restrict each powerful feature to the origins that need it, e.g. "camera=(self), microphone=(), geolocation=(self), payment=(), usb=()". Never use * for camera/microphone/geolocation/payment/usb.',
        'permissions-policy',
        'broad',
        { features: broad.join(', ') }
      );
    }
  }

  // ---- coop ----------------------------------------------------------
  const coop = get('cross-origin-opener-policy');
  const coopValue = (coop || '').trim().toLowerCase();
  const coopOk = owasp
    ? coopValue === 'same-origin'
    : coopValue === 'same-origin' || coopValue === 'same-origin-allow-popups';
  if (!coopOk) {
    push(
      'cross-origin-opener-policy',
      coop
        ? `Cross-Origin-Opener-Policy is "${truncate(coop, 60)}"${owasp && coopValue === 'same-origin-allow-popups' ? ' (OWASP baseline wants same-origin)' : ', which does not isolate this page from cross-origin openers (window.opener attacks / Spectre-class leaks)'}.`
        : 'Main document has no Cross-Origin-Opener-Policy (COOP) header, so a cross-origin page that opens this one keeps a window reference to it.',
      coop || 'missing',
      'Send "Cross-Origin-Opener-Policy: same-origin" (use same-origin-allow-popups only if OAuth/payment popups must keep working, and know the trade-off).',
      'coop',
      coop ? 'weak' : 'missing'
    );
  }

  // ---- corp ----------------------------------------------------------
  const corp = get('cross-origin-resource-policy');
  const corpValue = (corp || '').trim().toLowerCase();
  if (corpValue !== 'same-origin' && corpValue !== 'same-site') {
    push(
      'cross-origin-resource-policy',
      corp
        ? `Cross-Origin-Resource-Policy is "${truncate(corp, 60)}", so other origins may embed this response as a subresource.`
        : 'Main document has no Cross-Origin-Resource-Policy (CORP) header, so other origins may embed this response as a subresource (Spectre-class / data-leak surface).',
      corp || 'missing',
      'Send "Cross-Origin-Resource-Policy: same-origin" (or same-site if sibling subdomains must embed it).',
      'corp',
      corp ? 'weak' : 'missing'
    );
  }

  // ---- cache-control on sensitive routes (opt-in) --------------------
  const sensitiveRoutes = options.sensitiveRoutes || [];
  if (sensitiveRoutes.length) {
    let pathname = '';
    try {
      pathname = new URL(url).pathname;
    } catch {
      pathname = '';
    }
    const pattern = pathname ? matchesSensitiveRoute(pathname, sensitiveRoutes) : undefined;
    if (pattern) {
      const cacheControl = get('cache-control');
      const directives = (cacheControl || '').toLowerCase().split(',').map((d) => d.trim());
      if (!directives.includes('no-store')) {
        push(
          'cache-control',
          `Sensitive route ${pathname} (matched "${pattern}") ${cacheControl ? `sends Cache-Control: ${truncate(cacheControl, 60)} without no-store` : 'sends no Cache-Control header'}, so browsers/shared caches may store this private response.`,
          cacheControl || 'missing',
          'Send "Cache-Control: no-store" on sensitive routes (account, admin, checkout, anything personal) so the response is never written to a cache.',
          'cache-control',
          cacheControl ? 'weak' : 'missing',
          { route: pathname, pattern }
        );
      }
    }
  }

  return findings;
}

/**
 * Set-Cookie flag checks. Only on https (the task rule): a cookie set
 * over https without Secure can still leak over http, without HttpOnly
 * page script can read it, and without SameSite it rides along on
 * cross-site requests. One finding per cookie, naming the missing
 * flags; the cookie VALUE is never read into a finding.
 */
export function checkCookies(
  url: string,
  setCookieHeaders: string[],
  options: SecurityCheckOptions = {}
): RawFinding[] {
  if (schemeOf(url) !== 'https') return [];
  const findings: RawFinding[] = [];
  for (const raw of setCookieHeaders) {
    const parts = String(raw).split(';').map((p) => p.trim());
    const name = (parts[0] || '').split('=')[0].trim();
    if (!name) continue;
    const attrs = new Set(
      parts.slice(1).map((p) => p.split('=')[0].trim().toLowerCase())
    );
    const missing: string[] = [];
    if (!attrs.has('secure')) missing.push('Secure');
    if (!attrs.has('httponly')) missing.push('HttpOnly');
    if (!attrs.has('samesite')) missing.push('SameSite');
    const sameSiteNone = parts
      .slice(1)
      .some((p) => /^samesite\s*=\s*none$/i.test(p));
    if (missing.length === 0 && !(options.profile === 'owasp-baseline' && sameSiteNone)) {
      continue;
    }
    if (missing.length === 0 && sameSiteNone) missing.push('SameSite=Lax/Strict (found None)');
    findings.push({
      check: 'insecure-cookie',
      severity: 'warn',
      selector: 'set-cookie: ' + name,
      message:
        `Cookie "${name}" is set over https without ${missing.join(', ')}` +
        (missing.includes('Secure') ? '; it can leak over plain http' : '') +
        (missing.includes('HttpOnly') ? '; page script can read it' : '') +
        (missing.includes('SameSite') ? '; it is sent on cross-site requests' : '') +
        '.',
      measured: { cookie: name, missing: missing.join(', '), scheme: 'https' },
      fixHint:
        'Set the cookie with "Secure; HttpOnly; SameSite=Lax" (SameSite=Strict for sensitive session cookies). If this cookie must be readable by page script or sent cross-site on purpose, baseline this finding or turn insecure-cookie off in severityOverrides — and say why.',
      confidence: 'high',
      source: 'set-cookie',
    });
  }
  return findings;
}

export interface SecurityProbeOptions {
  ignoreSelectors: string[];
  /**
   * Page scheme to judge mixed content / form downgrades against.
   * Defaults to location.protocol; the runner leaves it unset, tests
   * pass "https" to exercise the https-only rules against a local
   * http fixture server (no self-signed cert needed).
   */
  scheme?: string;
}

/**
 * The in-page DOM security probe. Serialized by Playwright and run
 * inside the page, so it must be fully self-contained (same rule as
 * the layout probe). Scans the whole DOM — including hidden elements,
 * because a mixed-content image or an insecure form is a defect even
 * before it becomes visible — and respects ignoreSelectors.
 */
export function securityProbe(options: SecurityProbeOptions): RawFinding[] {
  const findings: RawFinding[] = [];
  const ignoreSelectors = (options.ignoreSelectors || []).filter((s) => {
    try {
      document.querySelector(s);
      return true;
    } catch {
      return false;
    }
  });
  const ignoreJoined = ignoreSelectors.join(',');
  const MAX_PER_CHECK = 25;
  const counts: Record<string, number> = {};
  function push(f: RawFinding): void {
    counts[f.check] = (counts[f.check] || 0) + 1;
    if (counts[f.check] <= MAX_PER_CHECK) findings.push(f);
  }
  function isIgnored(el: Element): boolean {
    if (!ignoreJoined) return false;
    try {
      return el.closest(ignoreJoined) !== null;
    } catch {
      return false;
    }
  }
  function selectorFor(el: Element): string {
    if (el.id) {
      const byId = '#' + CSS.escape(el.id);
      if (document.querySelectorAll(byId).length === 1) return byId;
    }
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && node !== document.body && node !== document.documentElement && parts.length < 6) {
      let part = node.tagName.toLowerCase();
      if (node.id) {
        part += '#' + CSS.escape(node.id);
        parts.unshift(part);
        break;
      }
      const classes = Array.from(node.classList)
        .filter((c) => /^[A-Za-z_-][A-Za-z0-9_-]*$/.test(c))
        .slice(0, 2);
      if (classes.length) part += '.' + classes.map((c) => CSS.escape(c)).join('.');
      const parent: Element | null = node.parentElement;
      if (parent) {
        const sameTag = Array.from(parent.children).filter((c) => c.tagName === node!.tagName);
        if (sameTag.length > 1) part += ':nth-of-type(' + (sameTag.indexOf(node) + 1) + ')';
      }
      parts.unshift(part);
      const candidate = parts.join(' > ');
      try {
        if (document.querySelectorAll(candidate).length === 1) return candidate;
      } catch {
        /* keep building */
      }
      node = parent;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  }
  function bboxOf(el: Element): { x: number; y: number; width: number; height: number } {
    const r = el.getBoundingClientRect();
    const round = (n: number): number => Math.round(n * 10) / 10;
    return { x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height) };
  }
  const pageScheme = (options.scheme || location.protocol).replace(':', '').toLowerCase();
  // Resolve relative / protocol-relative URLs against the judged
  // scheme, so a scheme override (tests) behaves like a real https page.
  let baseURI = document.baseURI;
  if (options.scheme) {
    try {
      const base = new URL(document.baseURI);
      base.protocol = pageScheme + ':';
      baseURI = base.href;
    } catch {
      /* keep document.baseURI */
    }
  }
  function resolve(raw: string): URL | null {
    try {
      return new URL(raw, baseURI);
    } catch {
      return null;
    }
  }
  function shortUrl(raw: string): string {
    return raw.length > 160 ? raw.slice(0, 160) + '…' : raw;
  }

  const all = Array.from(document.querySelectorAll('*')).filter((el) => !isIgnored(el));

  // ---- mixed-content (error): https page, http subresource ----------
  if (pageScheme === 'https') {
    const SUBRESOURCE_ATTRS: Record<string, string[]> = {
      IMG: ['src'],
      SCRIPT: ['src'],
      LINK: ['href'],
      IFRAME: ['src'],
    };
    for (const el of all) {
      const attrs = SUBRESOURCE_ATTRS[el.tagName];
      if (!attrs) continue;
      // <link> only counts when it actually loads something;
      // rel=canonical/alternate http URLs are metadata, not mixed content.
      if (el.tagName === 'LINK') {
        const rel = (el.getAttribute('rel') || '').toLowerCase();
        if (!/(stylesheet|icon|preload|modulepreload|manifest)/.test(rel)) continue;
      }
      const urls: string[] = [];
      for (const attr of attrs) {
        const raw = el.getAttribute(attr);
        if (raw) urls.push(raw.trim());
      }
      const srcset = el.getAttribute('srcset');
      if (srcset) {
        for (const candidate of srcset.split(',')) {
          const first = candidate.trim().split(/\s+/)[0];
          if (first) urls.push(first);
        }
      }
      for (const raw of urls) {
        const resolved = resolve(raw);
        if (!resolved || resolved.protocol !== 'http:') continue;
        push({
          check: 'mixed-content',
          severity: 'error',
          selector: selectorFor(el),
          message:
            `HTTPS page loads an http subresource: <${el.tagName.toLowerCase()}> ${shortUrl(resolved.href)} — ` +
            'browsers block or auto-upgrade it, and on the wire it can be read and changed by a network attacker.',
          measured: { element: el.tagName.toLowerCase(), url: shortUrl(resolved.href), pageScheme },
          fixHint:
            'Serve the subresource over https (or same-origin relative URL) and update the reference. Protocol-relative // URLs inherit https and are fine.',
          confidence: 'high',
          source: 'rendered-dom',
          bbox: bboxOf(el),
        });
      }
    }
  }

  // ---- insecure-form (error) ----------------------------------------
  for (const el of all) {
    if (el.tagName !== 'FORM') continue;
    const form = el as HTMLFormElement;
    const method = (form.getAttribute('method') || 'get').toLowerCase();
    const actionRaw = form.getAttribute('action');
    const action = actionRaw ? resolve(actionRaw) : resolve(location.href);
    const hasPassword = !!form.querySelector('input[type="password" i]');
    const reasons: string[] = [];
    if (action && action.protocol === 'http:' && pageScheme === 'https') {
      reasons.push('form action posts over http from an https page');
    }
    if (hasPassword && action && action.protocol !== 'https:') {
      reasons.push('password field is submitted to a non-https action');
    }
    if (hasPassword && method === 'get') {
      reasons.push('password field is submitted with method=get, putting it in the URL, browser history and server logs');
    }
    // A submit button can override the form action with formaction.
    for (const btn of Array.from(form.querySelectorAll('[formaction]'))) {
      const override = resolve(btn.getAttribute('formaction') || '');
      if (!override) continue;
      if (override.protocol === 'http:' && pageScheme === 'https') {
        reasons.push('a submit button formaction posts over http from an https page');
      } else if (hasPassword && override.protocol !== 'https:') {
        reasons.push('a submit button formaction sends the password to a non-https URL');
      }
    }
    if (reasons.length === 0) continue;
    const uniqueReasons = [...new Set(reasons)];
    push({
      check: 'insecure-form',
      severity: 'error',
      selector: selectorFor(form),
      message: 'Insecure form: ' + uniqueReasons.join('; ') + '.',
      measured: {
        action: action ? shortUrl(action.href) : String(actionRaw || ''),
        method,
        hasPassword: hasPassword ? 'yes' : 'no',
        reasons: uniqueReasons.join('; '),
      },
      fixHint:
        'Post the form to an https URL with method="post". Never put a password in a GET form. On a local http dev server this still errors for password forms — that is the point: the same markup ships to production.',
      confidence: 'high',
      source: 'rendered-dom',
      bbox: bboxOf(form),
    });
  }

  // ---- unsafe-target-blank (warn) ------------------------------------
  for (const el of all) {
    if (el.tagName !== 'A') continue;
    if ((el.getAttribute('target') || '').toLowerCase() !== '_blank') continue;
    const rel = (el.getAttribute('rel') || '').toLowerCase().split(/\s+/).filter(Boolean);
    // noreferrer implies noopener in modern browsers; accept either.
    if (rel.includes('noopener') || rel.includes('noreferrer')) continue;
    push({
      check: 'unsafe-target-blank',
      severity: 'warn',
      selector: selectorFor(el),
      message:
        'Link opens a new tab (target="_blank") without rel="noopener"; the opened page can reach back through window.opener in older browsers and embedded webviews.',
      measured: {
        href: shortUrl(el.getAttribute('href') || ''),
        rel: el.getAttribute('rel') || 'missing',
      },
      fixHint: 'Add rel="noopener noreferrer" to target="_blank" links.',
      confidence: 'high',
      source: 'rendered-dom',
      bbox: bboxOf(el),
    });
  }

  // ---- inline-script (warn): on* handlers + javascript: URLs ---------
  const URL_ATTRS = ['href', 'src', 'action', 'formaction', 'xlink:href'];
  for (const el of all) {
    const problems: string[] = [];
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (/^on[a-z]+$/.test(name)) {
        problems.push('inline event handler ' + name);
      } else if (
        URL_ATTRS.includes(name) &&
        /^\s*javascript\s*:/i.test(attr.value)
      ) {
        problems.push('javascript: URL in ' + name);
      }
    }
    if (problems.length === 0) continue;
    push({
      check: 'inline-script',
      severity: 'warn',
      selector: selectorFor(el),
      message:
        `Inline script on <${el.tagName.toLowerCase()}>: ${problems.join(', ')}. ` +
        'Inline handlers and javascript: URLs force a weaker Content-Security-Policy and are a common XSS foothold.',
      measured: { element: el.tagName.toLowerCase(), problems: problems.join(', ') },
      fixHint:
        'Move the handler into a script file with addEventListener, and use a real URL (or a <button>) instead of a javascript: URL. Then the CSP can drop \'unsafe-inline\'.',
      confidence: 'high',
      source: 'rendered-dom',
      bbox: bboxOf(el),
    });
  }

  // ---- sri (warn): external script/stylesheet without integrity -----
  let pageOrigin = '';
  try {
    pageOrigin = new URL(baseURI).origin;
  } catch {
    pageOrigin = location.origin;
  }
  for (const el of all) {
    let raw: string | null = null;
    if (el.tagName === 'SCRIPT') raw = el.getAttribute('src');
    else if (el.tagName === 'LINK') {
      const rel = (el.getAttribute('rel') || '').toLowerCase();
      if (!/(^|\s)stylesheet(\s|$)/.test(rel)) continue;
      raw = el.getAttribute('href');
    } else continue;
    if (!raw || !raw.trim()) continue;
    const resolved = resolve(raw.trim());
    if (!resolved || (resolved.protocol !== 'http:' && resolved.protocol !== 'https:')) continue;
    if (resolved.origin === pageOrigin) continue;
    const integrity = (el.getAttribute('integrity') || '').trim();
    const validIntegrity = /^(sha256|sha384|sha512)-[A-Za-z0-9+/=]+(\s+(sha256|sha384|sha512)-[A-Za-z0-9+/=]+)*$/.test(
      integrity
    );
    if (validIntegrity) continue;
    push({
      check: 'sri',
      severity: 'warn',
      selector: selectorFor(el),
      message: integrity
        ? `External <${el.tagName.toLowerCase()}> ${shortUrl(resolved.href)} has a malformed integrity attribute ("${integrity.slice(0, 60)}"), so the browser cannot verify it (Subresource Integrity).`
        : `External <${el.tagName.toLowerCase()}> ${shortUrl(resolved.href)} loads without an integrity attribute, so a compromised or changed CDN file runs unchecked in this page (Subresource Integrity).`,
      measured: {
        element: el.tagName.toLowerCase(),
        url: shortUrl(resolved.href),
        origin: resolved.origin,
        integrity: integrity ? 'malformed' : 'missing',
      },
      fixHint:
        'Add integrity="sha384-…" (the hash of the exact file) and crossorigin="anonymous" to external script/stylesheet tags, or self-host the file. Update the hash whenever the file version changes.',
      confidence: 'high',
      source: 'rendered-dom',
      bbox: bboxOf(el),
    });
  }

  return findings;
}

/**
 * External-resource inventory probe: every cross-origin subresource
 * the rendered page loads (script, link, img, iframe, media, embed),
 * with whether it carries SRI. Self-contained for page.evaluate.
 * This is an inventory, not a finding — it answers "what third
 * parties does this page depend on?" in the summary/evidence.
 */
export function externalResourcesProbe(options: {
  ignoreSelectors: string[];
}): ExternalResource[] {
  const ignoreSelectors = (options.ignoreSelectors || []).filter((s) => {
    try {
      document.querySelector(s);
      return true;
    } catch {
      return false;
    }
  });
  const ignoreJoined = ignoreSelectors.join(',');
  const resources: ExternalResource[] = [];
  const seen = new Set<string>();
  const ATTRS: Record<string, string> = {
    SCRIPT: 'src',
    LINK: 'href',
    IMG: 'src',
    IFRAME: 'src',
    VIDEO: 'src',
    AUDIO: 'src',
    SOURCE: 'src',
    EMBED: 'src',
    OBJECT: 'data',
    TRACK: 'src',
  };
  for (const el of Array.from(document.querySelectorAll('*'))) {
    const attr = ATTRS[el.tagName];
    if (!attr) continue;
    if (el.tagName === 'LINK') {
      const rel = (el.getAttribute('rel') || '').toLowerCase();
      if (!/(stylesheet|icon|preload|modulepreload|manifest)/.test(rel)) continue;
    }
    if (ignoreJoined) {
      try {
        if (el.closest(ignoreJoined)) continue;
      } catch {
        /* ignore */
      }
    }
    const raw = el.getAttribute(attr);
    if (!raw || !raw.trim()) continue;
    let resolved: URL;
    try {
      resolved = new URL(raw.trim(), document.baseURI);
    } catch {
      continue;
    }
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
    if (resolved.origin === location.origin) continue;
    const key = el.tagName + ' ' + resolved.href;
    if (seen.has(key)) continue;
    seen.add(key);
    resources.push({
      element: el.tagName.toLowerCase(),
      url: resolved.href.length > 300 ? resolved.href.slice(0, 300) + '…' : resolved.href,
      origin: resolved.origin,
      integrity: Boolean((el.getAttribute('integrity') || '').trim()),
    });
    if (resources.length >= 200) break;
  }
  return resources;
}

/**
 * Security summary + third-party risk score (v1.4.0).
 *
 * The score is deliberately simple and documented (see ThirdPartyRisk
 * in types.ts) so it can be explained in one line in a job summary:
 * it counts what the external inventory already knows — scripts and
 * stylesheets without SRI, iframes, http resources, distinct origins.
 * It is a triage signal ("how much third-party surface, how well
 * pinned"), NOT a security rating and not a substitute for the
 * findings themselves. When no inventory was collected (e.g. a
 * findings list handed to the MCP tool), `sri` findings stand in for
 * the unpinned script/stylesheet counts.
 */
export const THIRD_PARTY_RISK_FORMULA =
  'score = min(100, 15/script without SRI (cap 45) + 8/stylesheet without SRI (cap 24) + ' +
  '10/iframe (cap 20) + 10/http external resource (cap 20) + 2/distinct external origin (cap 10)); ' +
  'levels: 0 none, 1-19 low, 20-49 medium, 50-79 high, 80+ critical';

export function thirdPartyRiskLevel(score: number): ThirdPartyRisk['level'] {
  if (score <= 0) return 'none';
  if (score < 20) return 'low';
  if (score < 50) return 'medium';
  if (score < 80) return 'high';
  return 'critical';
}

export function computeSecuritySummary(
  findings: Array<{ check: string; severity: string; measured?: Record<string, number | string> }>,
  externalResources: RouteExternalResources[] = []
): SecuritySummary {
  const security = findings.filter((f) => isSecurityCheck(f.check));
  const byCheck: Record<string, number> = {};
  for (const f of security) byCheck[f.check] = (byCheck[f.check] || 0) + 1;

  const resources = externalResources.flatMap((r) => r.resources);
  const origins = [...new Set(resources.map((r) => r.origin))].sort();
  const scripts = resources.filter((r) => r.element === 'script');
  const stylesheets = resources.filter((r) => r.element === 'link');
  let scriptsWithoutSri = scripts.filter((r) => !r.integrity).length;
  let stylesheetsWithoutSri = stylesheets.filter((r) => !r.integrity).length;
  if (resources.length === 0) {
    // No inventory: fall back to sri findings (element in measured).
    for (const f of security) {
      if (f.check !== 'sri') continue;
      if (String(f.measured?.element || '') === 'link') stylesheetsWithoutSri += 1;
      else scriptsWithoutSri += 1;
    }
  }
  const iframes = resources.filter((r) => r.element === 'iframe').length;
  const httpResources = resources.filter((r) => /^http:/i.test(r.url)).length;

  const factor = (name: string, count: number, per: number, cap: number) => ({
    factor: name,
    count,
    points: Math.min(cap, count * per),
  });
  const factors = [
    factor('external script without SRI', scriptsWithoutSri, 15, 45),
    factor('external stylesheet without SRI', stylesheetsWithoutSri, 8, 24),
    factor('external iframe', iframes, 10, 20),
    factor('http external resource', httpResources, 10, 20),
    factor('distinct external origin', origins.length, 2, 10),
  ].filter((f) => f.count > 0);
  const score = Math.min(
    100,
    factors.reduce((n, f) => n + f.points, 0)
  );

  return {
    total: security.length,
    errors: security.filter((f) => f.severity === 'error').length,
    warnings: security.filter((f) => f.severity === 'warn').length,
    infos: security.filter((f) => f.severity === 'info').length,
    byCheck,
    external: {
      total: resources.length,
      origins: origins.length,
      originList: origins,
      scripts: scripts.length,
      scriptsWithoutSri,
      stylesheetsWithoutSri,
      iframes,
      httpResources,
    },
    thirdPartyRisk: {
      score,
      level: thirdPartyRiskLevel(score),
      factors,
      formula: THIRD_PARTY_RISK_FORMULA,
    },
  };
}
