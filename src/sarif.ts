import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { fingerprintFinding, routePath } from './baseline';
import { PRODUCT_NAME, VERSION } from './branding';
import { isSecurityCheck } from './security';
import { redactDeep } from './redact';
import type { BuiltInCheckId, Finding, RunResult, Severity } from './types';
import { checkLabel } from './types';

/**
 * SARIF 2.1.0 output for GitHub code scanning and other SARIF consumers.
 *
 * One rule per check type present in the run; one result per finding.
 * Locations identify the checked ROUTE (path, origin stripped), not a
 * source file — ShotVerdict measures a rendered page and does not know
 * which source line produced an element. GitHub will list the alerts in
 * the Security tab, but PR diff annotations may not attach to a file.
 * Viewport/theme/selector/measured values ride along in `properties`,
 * and `partialFingerprints` carries the stable baseline fingerprint
 * hash so consumers can deduplicate across runs. Baselined findings
 * (when a baseline was applied) are included with an external
 * suppression instead of being dropped.
 *
 * Diagnostics polish (v1.8.0): rules carry helpUri, markdown help
 * with the suggested-fix guidance, GitHub `security-severity` /
 * `precision` properties and accessibility/security tags; results
 * carry ruleIndex, rank, markdown message and stable fingerprints;
 * INCOMPLETE / load-failed renders become invocation
 * toolExecutionNotifications (level error) so code scanning shows
 * "not checked" instead of a silent clean run, and
 * executionSuccessful is false when any render was incomplete.
 * `validateSarif()` checks the emitted shape without a dependency.
 */

const CHECK_DESCRIPTIONS: Record<BuiltInCheckId, string> = {
  'horizontal-overflow': 'An element extends beyond the viewport width, causing horizontal page scroll.',
  'text-clipped': 'Text is cut off by a fixed-height container with overflow hidden.',
  'text-overflow': 'Text does not fit inside its button, link or card.',
  contrast: 'Text contrast is below WCAG AA (4.5:1 normal text, 3:1 large text) in this theme.',
  'tap-target': 'An interactive element is smaller than the recommended 44x44px tap target at phone width.',
  overlap: 'Interactive elements overlap enough to steal each other\'s taps.',
  'broken-image': 'An image failed to load.',
  'stretched-image': 'An image is rendered out of its natural aspect ratio.',
  'tofu-glyph': 'Complex-script characters render as tofu boxes because no font in the stack has the glyph.',
  'line-clipping': 'Stacked marks are taller than the line box and get clipped or collide.',
  'console-error': 'A console error or uncaught exception occurred during page load.',
  'security-header': 'The main document response is missing a security header (CSP, X-Content-Type-Options, Referrer-Policy, framing protection, or HSTS on https), or sends a value that does not protect.',
  'mixed-content': 'An https page loads an http subresource (img, script, stylesheet/icon link, or iframe).',
  'insecure-form': 'A form posts over http from an https page, sends a password to a non-https action, or submits a password with method=get.',
  'unsafe-target-blank': 'A target=_blank link has no rel=noopener (or noreferrer).',
  'inline-script': 'An element carries an inline on* event handler or a javascript: URL.',
  'insecure-cookie': 'A cookie set over https is missing Secure, HttpOnly and/or SameSite.',
  'permissions-policy': 'The main document has no Permissions-Policy header, or grants camera/microphone/geolocation/payment/usb to every origin (*).',
  coop: 'The main document has no Cross-Origin-Opener-Policy header, or sends unsafe-none (same-origin-allow-popups under owasp-baseline).',
  corp: 'The main document has no Cross-Origin-Resource-Policy header, or sends cross-origin.',
  sri: 'An external (cross-origin) script or stylesheet loads without a valid Subresource Integrity hash.',
  'cache-control': 'A configured sensitive route does not send Cache-Control: no-store, so private responses may be cached.',
  'missing-label': 'A tappable Flutter semantics node has no label, text, hint or tooltip for assistive technology.',
  'blank-image': 'A Flutter golden image is blank or near-blank (one dominant colour), so the screen rendered nothing.',
  'focus-visible': 'A focusable element shows no visible outline or box-shadow change when tabbed to, so a keyboard user cannot see where focus is.',
  'bidi-overflow': 'RTL (bidi) text overflows its container, spilling on the left where LTR testing misses it.',
  'unbroken-overflow': 'A long unbroken string (URL, email, unspaced phrase) is clipped by or spills out of its container because it cannot wrap at a space.',
  'reduced-motion': 'An animation, transition or smooth scrolling still runs when prefers-reduced-motion: reduce is emulated, so users who asked for reduced motion still get motion.',
};

const DEFAULT_LEVEL: Record<BuiltInCheckId, 'error' | 'warning'> = {
  'horizontal-overflow': 'error',
  'text-clipped': 'error',
  'text-overflow': 'error',
  contrast: 'error',
  'tap-target': 'warning',
  overlap: 'error',
  'broken-image': 'warning',
  'stretched-image': 'warning',
  'tofu-glyph': 'error',
  'line-clipping': 'warning',
  'console-error': 'warning',
  'security-header': 'warning',
  'mixed-content': 'error',
  'insecure-form': 'error',
  'unsafe-target-blank': 'warning',
  'inline-script': 'warning',
  'insecure-cookie': 'warning',
  'permissions-policy': 'warning',
  coop: 'warning',
  corp: 'warning',
  sri: 'warning',
  'cache-control': 'warning',
  'missing-label': 'error',
  'blank-image': 'error',
  'focus-visible': 'warning',
  'bidi-overflow': 'error',
  'reduced-motion': 'warning',
  'unbroken-overflow': 'warning',
};


/** GitHub code-scanning security-severity (0.0-10.0) per check. */
const SECURITY_SEVERITY: Partial<Record<BuiltInCheckId, string>> = {
  'mixed-content': '7.5',
  'insecure-form': '8.0',
  'insecure-cookie': '5.0',
  'security-header': '4.0',
  'permissions-policy': '4.0',
  coop: '3.5',
  corp: '3.5',
  sri: '6.0',
  'cache-control': '5.5',
  'unsafe-target-blank': '4.5',
  'inline-script': '5.0',
};

function sarifLevel(severity: Severity): 'error' | 'warning' | 'note' {
  return severity === 'error' ? 'error' : severity === 'warn' ? 'warning' : 'note';
}

function ruleName(check: string, label: string): string {
  const name = label
    .replace(/[^A-Za-z0-9]+(.)/g, (_m, c: string) => c.toUpperCase())
    .replace(/[^A-Za-z0-9]/g, '');
  return name || check.replace(/[^A-Za-z0-9]/g, '');
}

/** Route path as a SARIF artifact URI: no leading slash, root becomes "index". */
export function sarifUri(route: string): string {
  const p = routePath(route).split('?')[0].replace(/^\/+/, '');
  return p === '' ? 'index' : p;
}

export function buildSarif(result: RunResult): Record<string, unknown> {
  const checksPresent = [...new Set(result.findings.map((f) => f.check))].sort();
  const rules = checksPresent.map((check) => {
    const label = checkLabel(check, result.plugins);
    const plugin = result.plugins?.find((p) => p.name === check);
    const description =
      (CHECK_DESCRIPTIONS as Record<string, string>)[check] ||
      plugin?.description ||
      `Custom check "${check}" provided by a ShotVerdict plugin.`;
    const firstSeverity = result.findings.find((f) => f.check === check)?.severity;
    return {
      id: check,
      name: ruleName(check, label),
      shortDescription: { text: label },
      fullDescription: { text: description },
      helpUri: 'https://hidecard.github.io/shotverdict/',
      help: {
        text: description,
        markdown:
          `**${label}**\n\n${description}\n\n` +
          'ShotVerdict measures the rendered page (route + selector in the result properties), ' +
          'not a source line. Each result carries a deterministic `suggestedFix` in its ' +
          'properties — review before applying; ShotVerdict never applies it.',
      },
      defaultConfiguration: {
        level:
          (DEFAULT_LEVEL as Record<string, 'error' | 'warning'>)[check] ||
          (firstSeverity === 'error' ? 'error' : 'warning'),
      },
      properties: {
        tags: [
          'visual-qa',
          'shotverdict',
          check,
          ...(plugin ? ['plugin', 'custom-check'] : []),
          ...(isSecurityCheck(check) ? ['security', 'passive-security'] : ['accessibility', 'layout']),
        ],
        precision: 'high',
        ...((SECURITY_SEVERITY as Record<string, string>)[check]
          ? { 'security-severity': (SECURITY_SEVERITY as Record<string, string>)[check] }
          : isSecurityCheck(check)
            ? { 'security-severity': '4.0' }
            : {}),
      },
    };
  });

  const results = result.findings.map((finding: Finding) => {
    const fingerprintHash = crypto
      .createHash('sha256')
      .update(fingerprintFinding(finding))
      .digest('hex');
    const entry: Record<string, unknown> = {
      ruleId: finding.check,
      ruleIndex: checksPresent.indexOf(finding.check),
      level: sarifLevel(finding.severity),
      kind: 'fail',
      rank: finding.severity === 'error' ? 90 : finding.severity === 'warn' ? 50 : 10,
      message: {
        text: finding.message,
        markdown:
          `**${checkLabel(finding.check, result.plugins)}** on \`${finding.route}\` ` +
          `(${finding.viewport.name}, ${finding.theme}): ${finding.message}` +
          (finding.suggestedFix?.note ? `\n\nSuggested fix: ${finding.suggestedFix.note}` : ''),
      },
      locations: [
        {
          physicalLocation: {
            artifactLocation: { uri: sarifUri(finding.route) },
            region: { startLine: 1 },
          },
          logicalLocations: [
            { name: finding.selector, kind: 'element', fullyQualifiedName: finding.selector },
          ],
        },
      ],
      fingerprints: { 'shotverdict/v1': fingerprintHash },
      partialFingerprints: { 'shotverdict/v1': fingerprintHash },
      properties: {
        route: finding.route,
        ...(finding.routeName ? { routeName: finding.routeName } : {}),
        viewport: finding.viewport,
        theme: finding.theme,
        selector: finding.selector,
        severity: finding.severity,
        ...(finding.confidence ? { confidence: finding.confidence } : {}),
        ...(finding.source ? { source: finding.source } : {}),
        measured: finding.measured,
        fixHint: finding.fixHint,
        ...(finding.expansionPercent ? { expansionPercent: finding.expansionPercent } : {}),
        ...(finding.fontScale ? { fontScale: finding.fontScale } : {}),
        ...(finding.scenario ? { scenario: finding.scenario } : {}),
        ...(finding.stressScript ? { stressScript: finding.stressScript } : {}),
        ...(finding.reducedMotion ? { reducedMotion: true } : {}),
        ...(finding.suggestedFix ? { suggestedFix: finding.suggestedFix } : {}),
        ...(finding.baselined !== undefined ? { baselined: finding.baselined } : {}),
        ...(finding.screenshot ? { screenshot: finding.screenshot } : {}),
      },
    };
    if (finding.baselined) {
      entry.suppressions = [
        { kind: 'external', justification: 'Known finding recorded in the ShotVerdict baseline.' },
      ];
    }
    return entry;
  });

  const notifications = result.renders
    .filter((r) => r.incomplete || r.loadError)
    .map((r) => ({
      level: 'error',
      message: {
        text:
          `Render not checked (${r.route}, ${r.viewport.name}, ${r.theme}): ` +
          (r.incomplete || r.loadError || 'incomplete') +
          ' — this route is not clean; re-run after fixing access/loading.',
      },
      properties: { route: r.route, viewport: r.viewport.name, theme: r.theme, incomplete: true },
    }));

  // Secret-redacted (v1.7.0): SARIF is uploaded to code scanning.
  return redactDeep({
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: PRODUCT_NAME,
            version: VERSION,
            semanticVersion: VERSION,
            informationUri: 'https://github.com/hidecard/shotverdict',
            rules,
          },
        },
        columnKind: 'utf16CodeUnits',
        automationDetails: { id: `shotverdict/${result.browser || 'chromium'}` },
        invocations: [
          {
            executionSuccessful: notifications.length === 0,
            ...(notifications.length ? { toolExecutionNotifications: notifications } : {}),
            endTimeUtc: result.generatedAt,
            properties: {
              target: result.target,
              browser: result.browser || 'chromium',
              ...(result.securityProfile ? { securityProfile: result.securityProfile } : {}),
              ...(result.securityOnly !== undefined ? { securityOnly: result.securityOnly } : {}),
              ...(result.networkPolicy ? { networkPolicy: result.networkPolicy } : {}),
              ...(result.summary.ignored !== undefined ? { ignored: result.summary.ignored } : {}),
              ...(result.summary.security ? { security: result.summary.security } : {}),
              ...(result.summary.securitySummary
                ? { securitySummary: result.summary.securitySummary }
                : {}),
              ...(result.externalResources ? { externalResources: result.externalResources } : {}),
              ...(result.storybook ? { storybook: result.storybook } : {}),
              ...(result.framework ? { framework: result.framework } : {}),
              ...(result.changedOnly ? { changedOnly: result.changedOnly } : {}),
              incomplete: result.summary.incomplete,
              ...(result.flutter ? { flutter: result.flutter } : {}),
              routes: result.summary.routes,
              renders: result.summary.renders,
              errors: result.summary.errors,
              warnings: result.summary.warnings,
            },
          },
        ],
        results,
      },
    ],
  });
}

export function writeSarifFile(result: RunResult, filePath: string): string {
  const resolved = path.resolve(filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, JSON.stringify(buildSarif(result), null, 2) + '\n');
  return resolved;
}

/** Validate an emitted SARIF document shape; returns problems ([] = valid). */
export function validateSarif(doc: unknown): string[] {
  const errors: string[] = [];
  const isRecord = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isRecord(doc)) return ['SARIF must be a JSON object'];
  if (doc.version !== '2.1.0') errors.push(`version must be "2.1.0" (got ${JSON.stringify(doc.version ?? null)})`);
  if (!Array.isArray(doc.runs) || doc.runs.length === 0) {
    errors.push('"runs" must be a non-empty array');
    return errors;
  }
  doc.runs.forEach((run, ri) => {
    if (!isRecord(run)) { errors.push(`runs[${ri}] must be an object`); return; }
    const driver = isRecord(run.tool) && isRecord(run.tool.driver) ? run.tool.driver : undefined;
    if (!driver) { errors.push(`runs[${ri}].tool.driver must be an object`); return; }
    if (typeof driver.name !== 'string' || !driver.name) errors.push(`runs[${ri}].tool.driver.name required`);
    const rules = Array.isArray(driver.rules) ? driver.rules : [];
    const ruleIds = new Set<string>();
    rules.forEach((rule, i) => {
      if (!isRecord(rule) || typeof rule.id !== 'string') {
        errors.push(`runs[${ri}].tool.driver.rules[${i}].id required`);
        return;
      }
      if (ruleIds.has(rule.id)) errors.push(`duplicate SARIF rule id "${rule.id}"`);
      ruleIds.add(rule.id);
    });
    const results = Array.isArray(run.results) ? run.results : undefined;
    if (!results) { errors.push(`runs[${ri}].results must be an array`); return; }
    results.forEach((result, i) => {
      if (!isRecord(result)) { errors.push(`runs[${ri}].results[${i}] must be an object`); return; }
      if (typeof result.ruleId !== 'string' || !ruleIds.has(result.ruleId)) {
        errors.push(`runs[${ri}].results[${i}].ruleId "${String(result.ruleId)}" has no matching rule`);
      }
      if (typeof result.ruleIndex === 'number' && rules[result.ruleIndex] &&
          (rules[result.ruleIndex] as Record<string, unknown>).id !== result.ruleId) {
        errors.push(`runs[${ri}].results[${i}].ruleIndex does not point at its rule`);
      }
      if (!['error', 'warning', 'note', 'none'].includes(String(result.level))) {
        errors.push(`runs[${ri}].results[${i}].level must be error|warning|note|none`);
      }
      if (!isRecord(result.message) || typeof result.message.text !== 'string' || !result.message.text) {
        errors.push(`runs[${ri}].results[${i}].message.text required`);
      }
      if (!Array.isArray(result.locations) || result.locations.length === 0) {
        errors.push(`runs[${ri}].results[${i}].locations must be non-empty`);
      }
    });
  });
  return errors;
}
