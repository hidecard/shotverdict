import { PRODUCT_NAME, VERSION } from './branding';
import { redactDeep } from './redact';
import type { RunResult } from './types';

/**
 * Evidence contract (v1.7.0).
 *
 * `evidence.json` is the machine-readable output agents and CI
 * consume, so its shape is a versioned contract:
 * `schemaVersion: "1.0"`, described by
 * `shotverdict.evidence.schema.json` (shipped in the npm package).
 * Within schemaVersion 1.x, fields are only added, never removed
 * or re-typed; a breaking change bumps the major schema version.
 * Consumers should check `schemaVersion` and ignore unknown fields.
 *
 * Every evidence document is secret-redacted (see redact.ts):
 * URL userinfo and sensitive query parameters are `***`.
 */

export const EVIDENCE_SCHEMA_VERSION = '1.0';
export const EVIDENCE_SCHEMA_FILE = 'shotverdict.evidence.schema.json';
export const EVIDENCE_SCHEMA_URL =
  'https://raw.githubusercontent.com/hidecard/shotverdict/main/shotverdict.evidence.schema.json';

export interface EvidenceMeta {
  baselineFile?: string;
  wroteBaselineFile?: string;
  staleBaselineCount?: number;
  sarifFile?: string;
}

/** Build the evidence document for a run (redacted, schemaVersion 1.0). */
export function buildEvidence(
  result: RunResult,
  meta: EvidenceMeta = {}
): Record<string, unknown> {
  const evidence = {
    $schema: EVIDENCE_SCHEMA_URL,
    schemaVersion: EVIDENCE_SCHEMA_VERSION,
    tool: PRODUCT_NAME,
    version: VERSION,
    generatedAt: result.generatedAt,
    target: result.target,
    browser: result.browser || 'chromium',
    ...(result.framework ? { framework: result.framework } : {}),
    ...(result.changedOnly ? { changedOnly: result.changedOnly } : {}),
    ...(result.authStorageState ? { auth: { storageState: true } } : {}),
    ...(result.timing ? { timing: result.timing } : {}),
    ...(result.fontScaleCompare ? { fontScaleCompare: result.fontScaleCompare } : {}),
    ...(result.securityProfile ? { securityProfile: result.securityProfile } : {}),
    ...(result.securityOnly !== undefined ? { securityOnly: result.securityOnly } : {}),
    ...(result.networkPolicy ? { networkPolicy: result.networkPolicy } : {}),
    ...(result.externalResources ? { externalResources: result.externalResources } : {}),
    ...(result.networkInventory ? { networkInventory: result.networkInventory } : {}),
    ...(result.summary.securitySummary
      ? { securitySummary: result.summary.securitySummary }
      : {}),
    ...(result.plugins ? { plugins: result.plugins } : {}),
    ...(result.storybook ? { storybook: result.storybook } : {}),
    ...(result.flutter ? { flutter: result.flutter } : {}),
    summary: result.summary,
    renders: result.renders.map((r) => ({
      route: r.route,
      routeName: r.routeName || null,
      viewport: r.viewport,
      theme: r.theme,
      expansionPercent: r.expansionPercent || null,
      fontScale: r.fontScale || null,
      scenario: r.scenario || null,
      stressScript: r.stressScript || null,
      reducedMotion: Boolean(r.reducedMotion),
      durationMs: typeof r.durationMs === 'number' ? Math.round(r.durationMs) : null,
      findingCount: r.findings.length,
      loadError: r.loadError || null,
      incomplete: r.incomplete || null,
    })),
    findings: result.findings,
    ...(meta.baselineFile || meta.wroteBaselineFile
      ? {
          baseline: {
            file: meta.baselineFile || meta.wroteBaselineFile,
            written: Boolean(meta.wroteBaselineFile),
            newFindings: result.findings.filter((f) => !f.baselined).length,
            newErrors: result.findings.filter((f) => !f.baselined && f.severity === 'error').length,
            newWarnings: result.findings.filter((f) => !f.baselined && f.severity === 'warn').length,
            baselinedFindings: result.findings.filter((f) => f.baselined).length,
            staleEntries: meta.staleBaselineCount || 0,
          },
        }
      : {}),
    ...(meta.sarifFile ? { sarif: meta.sarifFile } : {}),
  };
  return redactDeep(evidence) as Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const SEVERITIES = new Set(['error', 'warn', 'info']);

/**
 * Validate an evidence document against the schemaVersion 1.0
 * contract. Returns a list of problems (empty = valid). This mirrors
 * shotverdict.evidence.schema.json without a JSON-Schema dependency,
 * and additionally rejects unredacted secret URL parameters.
 */
export function validateEvidence(doc: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(doc)) return ['evidence must be a JSON object'];
  if (doc.schemaVersion !== EVIDENCE_SCHEMA_VERSION) {
    errors.push(
      `schemaVersion must be "${EVIDENCE_SCHEMA_VERSION}" (got ${JSON.stringify(doc.schemaVersion ?? null)}); ` +
        'pre-1.7 evidence has no schemaVersion — re-run ShotVerdict to regenerate it'
    );
  }
  for (const field of ['tool', 'version', 'generatedAt', 'target', 'browser']) {
    if (typeof doc[field] !== 'string' || !(doc[field] as string)) {
      errors.push(`"${field}" must be a non-empty string`);
    }
  }
  if (typeof doc.generatedAt === 'string' && Number.isNaN(Date.parse(doc.generatedAt))) {
    errors.push('"generatedAt" must be an ISO date-time');
  }
  const summary = doc.summary;
  if (!isRecord(summary)) {
    errors.push('"summary" must be an object');
  } else {
    for (const field of ['routes', 'renders', 'errors', 'warnings', 'infos', 'incomplete']) {
      if (typeof summary[field] !== 'number' || (summary[field] as number) < 0) {
        errors.push(`"summary.${field}" must be a non-negative number`);
      }
    }
    if (!isRecord(summary.byCheck)) errors.push('"summary.byCheck" must be an object');
  }
  if (!Array.isArray(doc.renders)) {
    errors.push('"renders" must be an array');
  } else {
    doc.renders.forEach((render, index) => {
      if (!isRecord(render)) {
        errors.push(`renders[${index}] must be an object`);
        return;
      }
      if (typeof render.route !== 'string') errors.push(`renders[${index}].route must be a string`);
      if (!isRecord(render.viewport)) errors.push(`renders[${index}].viewport must be an object`);
      if (render.theme !== 'light' && render.theme !== 'dark') {
        errors.push(`renders[${index}].theme must be "light" or "dark"`);
      }
      if (typeof render.findingCount !== 'number') {
        errors.push(`renders[${index}].findingCount must be a number`);
      }
    });
  }
  if (!Array.isArray(doc.findings)) {
    errors.push('"findings" must be an array');
  } else {
    doc.findings.forEach((finding, index) => {
      if (!isRecord(finding)) {
        errors.push(`findings[${index}] must be an object`);
        return;
      }
      for (const field of ['id', 'check', 'selector', 'message', 'fixHint', 'route']) {
        if (typeof finding[field] !== 'string') {
          errors.push(`findings[${index}].${field} must be a string`);
        }
      }
      if (!SEVERITIES.has(String(finding.severity))) {
        errors.push(`findings[${index}].severity must be error|warn|info`);
      }
      if (!isRecord(finding.measured)) errors.push(`findings[${index}].measured must be an object`);
      if (!isRecord(finding.viewport)) errors.push(`findings[${index}].viewport must be an object`);
      if (finding.theme !== 'light' && finding.theme !== 'dark') {
        errors.push(`findings[${index}].theme must be "light" or "dark"`);
      }
    });
  }
  if (doc.timing !== undefined) {
    if (!isRecord(doc.timing) || typeof doc.timing.totalMs !== 'number') {
      errors.push('"timing.totalMs" must be a number when timing is present');
    } else {
      // v2.0.0 performance fields (additive within schemaVersion 1.0).
      const timing = doc.timing;
      if (timing.renderWorkers !== undefined && typeof timing.renderWorkers !== 'number') {
        errors.push('"timing.renderWorkers" must be a number when present');
      }
      if (timing.reuseContexts !== undefined && typeof timing.reuseContexts !== 'boolean') {
        errors.push('"timing.reuseContexts" must be a boolean when present');
      }
      if (
        timing.contexts !== undefined &&
        (!isRecord(timing.contexts) ||
          typeof timing.contexts.created !== 'number' ||
          typeof timing.contexts.reused !== 'number')
      ) {
        errors.push('"timing.contexts" must be { created, reused } numbers when present');
      }
      if (
        timing.cache !== undefined &&
        (!isRecord(timing.cache) ||
          typeof timing.cache.enabled !== 'boolean' ||
          typeof timing.cache.hits !== 'number' ||
          typeof timing.cache.misses !== 'number')
      ) {
        errors.push('"timing.cache" must carry enabled/hits/misses when present');
      }
      if (
        timing.budget !== undefined &&
        (!isRecord(timing.budget) ||
          typeof timing.budget.limitMs !== 'number' ||
          typeof timing.budget.totalMs !== 'number' ||
          typeof timing.budget.exceeded !== 'boolean' ||
          typeof timing.budget.overByMs !== 'number')
      ) {
        errors.push('"timing.budget" must be { limitMs, totalMs, exceeded, overByMs } when present');
      }
    }
  }
  // Contract: no unredacted secret URL parameters anywhere.
  const serialized = JSON.stringify(doc);
  const secretPattern =
    /[?&](?:[A-Za-z0-9_-]*(?:token|secret|password|api[-_]?key|signature))=(?!\*\*\*(?:&|"|#|$))[^&"\s]+/i;
  if (secretPattern.test(serialized)) {
    errors.push('evidence contains an unredacted secret URL parameter (expected ***)');
  }
  if (/https?:\/\/[^/\s"@:]+:[^/\s"@]+@/.test(serialized.replace(/:\*\*\*@/g, ':@'))) {
    errors.push('evidence contains unredacted URL userinfo credentials (expected ***)');
  }
  return errors;
}
