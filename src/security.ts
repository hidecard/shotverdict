import type { RawFinding } from './types';

/**
 * Web security checks (v1.1.0) — a small, deterministic category next to
 * the layout checks, in the same finding format and config
 * (`severityOverrides` can raise/demote/turn off each check).
 *
 * Six checks:
 *  - `security-header`      main-document response headers (warn)
 *  - `insecure-cookie`      Set-Cookie flags on https (warn)
 *  - `mixed-content`        https page loading http subresources (error)
 *  - `insecure-form`        form posting over http / password over GET (error)
 *  - `unsafe-target-blank`  target=_blank without rel=noopener (warn)
 *  - `inline-script`        inline on* handlers / javascript: URLs (warn)
 *
 * Honest limit: this reads the main document's response headers and the
 * rendered DOM only. It is not a penetration test — it does not probe
 * other endpoints, test authentication, or judge whether a present CSP
 * is actually strict (only whether one is sent at all).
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
] as const;

/** Header/cookie findings have no element to box in a screenshot. */
export function isResponseFinding(check: string): boolean {
  return check === 'security-header' || check === 'insecure-cookie';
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
  headers: Record<string, string | string[] | undefined>
): RawFinding[] {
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
    fixHint: string
  ): void => {
    findings.push({
      check: 'security-header',
      severity: 'warn',
      // Distinct selector per header: the baseline fingerprint includes
      // the selector, so fixing one header and losing another is a new
      // finding, not a silently still-baselined count.
      selector: 'response header: ' + header,
      message,
      measured: { header, present: truncate(present), scheme },
      fixHint,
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
export function checkCookies(url: string, setCookieHeaders: string[]): RawFinding[] {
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
    if (missing.length === 0) continue;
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
      bbox: bboxOf(el),
    });
  }

  return findings;
}
