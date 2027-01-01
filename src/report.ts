import * as fs from 'fs';
import * as path from 'path';
import { PRODUCT_NAME, VERSION } from './branding';
import { buildEvidence } from './evidence';
import { redactDeep, redactText } from './redact';
import type { Finding, PluginInfo, RunResult } from './types';
import { checkLabel } from './types';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function topCounts(counts: Record<string, number>, limit: number): string {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, limit)
    .map(([key, n]) => `${key} ${n}`)
    .join(', ');
}

export interface SummaryOptions {
  /** Baseline file the run was compared against (only new findings fail). */
  baselineFile?: string;
  /** Baseline file just written from this run. */
  wroteBaselineFile?: string;
  /** Baseline occurrences no longer produced. */
  staleBaselineCount?: number;
  /** SARIF file written for this run. */
  sarifFile?: string;
}

export function terminalSummary(result: RunResult, reportDir?: string, options: SummaryOptions = {}): string {
  const lines: string[] = [];
  const { summary } = result;
  const expansion = result.renders.find((r) => r.expansionPercent)?.expansionPercent;
  const fontScales = [...new Set(result.renders.map((r) => r.fontScale).filter(Boolean))].sort((a, b) => Number(a) - Number(b));
  const fontScale = fontScales.length ? fontScales.join('/') : undefined;
  const scenarioNames = [...new Set(result.renders.map((r) => r.scenario).filter(Boolean))];
  const stressKinds = [...new Set(result.renders.map((r) => r.stressScript).filter(Boolean))];
  const reducedMotionRenders = result.renders.some((r) => r.reducedMotion);
  if (result.flutter) {
    lines.push(
      `${PRODUCT_NAME} checked ${result.flutter.goldens} Flutter golden(s) ` +
        `(${summary.renders} render(s)) from ${result.flutter.dir} ` +
        `(golden PNG + semantics tree, no browser).`
    );
    lines.push(
      `  Flutter: ${result.flutter.withSemantics} golden(s) with semantics, ` +
        `${result.flutter.withoutSemantics} without` +
        (result.flutter.withoutSemantics
          ? ' (only the blank-image check ran for those — export <name>.semantics.json beside each PNG for the full checks)'
          : '') +
        (result.flutter.orphanSemantics
          ? `; ${result.flutter.orphanSemantics} semantics file(s) have no golden PNG (INCOMPLETE).`
          : '.')
    );
  } else {
    lines.push(
      `${PRODUCT_NAME} checked ${summary.routes} route(s) x ${summary.renders} render(s) ` +
        `in ${result.browser || 'chromium'} ` +
        `(phone/desktop x light/dark by default` +
        (expansion ? `, plus +${expansion}% text-expansion renders` : '') +
        (fontScale ? `, plus font-scale ${fontScale}% renders` : '') +
        (scenarioNames.length ? `, plus scenario renders (${scenarioNames.join(', ')})` : '') +
        (stressKinds.length ? `, plus script-stress renders (${stressKinds.join(', ')})` : '') +
        (reducedMotionRenders ? ', plus reduced-motion renders' : '') +
        `).`
    );
  }
  if (result.framework) {
    lines.push(
      `  Framework: ${result.framework.name} (${result.framework.signals.join('; ')})` +
        (result.framework.discoveredRoutes !== undefined
          ? ` — ${result.framework.discoveredRoutes} discovered safe route(s)` +
            (result.framework.skippedRoutes ? `, ${result.framework.skippedRoutes} skipped` : '')
          : '') +
        (result.framework.startedByShotVerdict ? '; app started by ShotVerdict (--start)' : '') +
        '.'
    );
  }
  if (result.fontScaleCompare) {
    const c = result.fontScaleCompare;
    lines.push(
      `  Font-scale compare: 100% vs ${c.scaledScale}% — ${c.newAtScaledTotal} finding(s) new at ${c.scaledScale}% across ${c.entries.length} route/viewport/theme screen(s) (sweep: ${c.scales.map((s) => s + '%').join(', ')}).`
    );
  }
  if (result.changedOnly) {
    const c = result.changedOnly;
    lines.push(
      `  Changed-only: ${c.changedFiles.length} changed file(s)` +
        (c.base ? ` vs ${c.base}` : '') +
        (c.allRoutes
          ? ' — shared/unrecognised change, all routes checked.'
          : ` — checking ${c.checkedRoutes.length} affected route(s) (${c.checkedRoutes.join(', ') || 'none'}), ${c.skippedRoutes} unchanged route(s) skipped.`)
    );
  }
  if (result.timing) {
    const t = result.timing;
    const slowest = [...t.routes].sort((a, b) => b.slowestMs - a.slowestMs)[0];
    lines.push(
      `  Timing: ${(t.totalMs / 1000).toFixed(1)}s total, ${t.renders.count} render(s) ` +
        `(avg ${t.renders.averageMs}ms, slowest ${t.renders.slowestMs}ms)` +
        (t.workers > 1 ? `, ${t.workers} workers` : '') +
        (t.renderWorkers && t.renderWorkers > 1 ? `, ${t.renderWorkers} render-workers` : '') +
        (t.contexts && t.contexts.reused > 0
          ? `, contexts ${t.contexts.created} created/${t.contexts.reused} reused`
          : '') +
        (t.cache?.enabled
          ? `, asset cache ${t.cache.hits} hit(s)/${t.cache.misses} miss(es)`
          : '') +
        (slowest && t.routes.length > 1
          ? `; slowest route ${slowest.routeName || slowest.route} (${slowest.slowestMs}ms render)`
          : '') +
        '.'
    );
    if (t.budget) {
      lines.push(
        t.budget.exceeded
          ? `  Timing budget: EXCEEDED — ${t.budget.totalMs}ms vs ${t.budget.limitMs}ms budget (${t.budget.overByMs}ms over).`
          : `  Timing budget: within budget — ${t.budget.totalMs}ms of ${t.budget.limitMs}ms.`
      );
    }
  }
  if (result.storybook) {
    const sb = result.storybook;
    lines.push(
      `  Storybook: ${sb.storiesChecked} of ${sb.storiesDiscovered} stories checked ` +
        `(discovered from ${sb.source} at ${sb.url})` +
        (sb.truncated
          ? ` — capped by --max-stories; ${sb.storiesDiscovered - sb.storiesChecked} stories were NOT checked.`
          : '.')
    );
  }
  if (!result.flutter) {
    const security = summary.security || { errors: 0, warnings: 0, infos: 0, total: 0 };
    lines.push(
      `  Security (passive, profile ${result.securityProfile || 'balanced'}${result.securityOnly ? ', security-only' : ''}, ` +
        `network ${result.networkPolicy || 'allow-private'}): ${security.total} finding(s) — ` +
        `${security.errors} error(s), ${security.warnings} warning(s), ${security.infos} info. ` +
        'Passive headers/DOM only; not a pentest.'
    );
    const external = result.externalResources || [];
    const externalTotal = external.reduce((n, r) => n + r.resources.length, 0);
    const origins = [...new Set(external.flatMap((r) => r.resources.map((x) => x.origin)))].sort();
    lines.push(
      externalTotal === 0
        ? '  External resources: none (no cross-origin subresources).'
        : `  External resources: ${externalTotal} cross-origin subresource(s) from ${origins.length} origin(s): ${origins.slice(0, 10).join(', ')}${origins.length > 10 ? `, +${origins.length - 10} more (see evidence.json)` : ''}.`
    );
    for (const routeResources of external) {
      for (const resource of routeResources.resources.slice(0, 20)) {
        lines.push(
          `    external ${resource.element} ${resource.url}${resource.integrity ? ' (integrity)' : ''}`
        );
      }
      if (routeResources.resources.length > 20) {
        lines.push(`    ... and ${routeResources.resources.length - 20} more external resource(s) on ${routeResources.route} (see evidence.json).`);
      }
    }
    const secSummary = summary.securitySummary;
    if (secSummary) {
      const risk = secSummary.thirdPartyRisk;
      lines.push(
        `  Third-party risk: ${risk.score}/100 (${risk.level})` +
          (risk.factors.length
            ? ` — ${risk.factors.map((f) => `${f.factor} x${f.count} (+${f.points})`).join(', ')}.`
            : ' — no external subresources.') +
          ' Simple documented score, not a security rating.'
      );
    }
    const network = summary.network;
    if (network && network.routes > 0) {
      lines.push(
        `  Network inventory (first normal render per route, ${network.routes} route(s)): ` +
          `${network.totalRequests} request(s)` +
          (network.nonNetworkRequests ? ` (${network.nonNetworkRequests} non-network data:/blob:)` : '') +
          ` — by type: ${topCounts(network.byType, 8) || 'none'}.`
      );
      lines.push(
        network.thirdParty.requests === 0
          ? `    Third-party: none. First-party: ${network.firstPartyRequests} request(s). ` +
            `Responses: ${network.responses} (${topCounts(network.statusClasses, 5) || 'none'}), failed: ${network.failedRequests}.`
          : `    Third-party: ${network.thirdParty.requests} request(s) from ${network.thirdParty.domains} domain(s): ` +
            `${network.thirdParty.domainList.slice(0, 10).join(', ')}${network.thirdParty.domainList.length > 10 ? `, +${network.thirdParty.domainList.length - 10} more` : ''} ` +
            `(by type: ${topCounts(network.thirdParty.byType, 6)}). First-party: ${network.firstPartyRequests} request(s). ` +
            `Responses: ${network.responses} (${topCounts(network.statusClasses, 5) || 'none'}), failed: ${network.failedRequests}.`
      );
      const topDomains = network.byDomain.slice(0, 8);
      if (topDomains.length) {
        lines.push(
          `    Top domains: ${topDomains.map((d) => `${d.domain} ${d.requests}${d.thirdParty ? ' (third-party)' : ''}`).join(', ')}` +
            `${network.domainsTruncated ? `, +${network.domainsTruncated} more domain(s) in evidence.json` : ''}.`
        );
      }
      if (network.responsesWithSize > 0) {
        lines.push(
          `    Response bytes (browser-reported sizes, ${network.responsesWithSize} response(s)): ${formatBytes(network.responseBytes)}.`
        );
      }
      for (const routeNetwork of result.networkInventory || []) {
        for (const failed of routeNetwork.failed.slice(0, 5)) {
          lines.push(
            `    failed ${failed.method} ${failed.url} (${failed.resourceType}${failed.thirdParty ? ', third-party' : ''}): ${failed.failure}`
          );
        }
        if (routeNetwork.failedRequests > 5) {
          lines.push(
            `    ... and ${routeNetwork.failedRequests - 5} more failed request(s) on ${routeNetwork.routeName || routeNetwork.route} (see evidence.json).`
          );
        }
      }
    }
    if (summary.ignored) {
      lines.push(
        `  Ignored: ${summary.ignored} finding(s) suppressed by config "ignore" rules (each with a written reason).`
      );
    }
  }
  for (const render of result.renders) {
    if (render.loadError) {
      lines.push(`  LOAD ERROR ${render.routeName || render.route} (${render.viewport.name}, ${render.theme}${render.scenario ? `, scenario "${render.scenario}"` : ''}${render.stressScript ? `, script stress ${render.stressScript}` : ''}${render.reducedMotion ? ', reduced motion' : ''}): ${render.loadError}`);
    }
    if (render.incomplete) {
      lines.push(`  INCOMPLETE ${render.routeName || render.route} (${render.viewport.name}, ${render.theme}${render.scenario ? `, scenario "${render.scenario}"` : ''}${render.stressScript ? `, script stress ${render.stressScript}` : ''}${render.reducedMotion ? ', reduced motion' : ''}): ${render.incomplete}`);
    }
  }
  const loadErrors = result.renders.filter((r) => r.loadError).length;
  const incomplete = result.renders.filter((r) => r.incomplete).length;
  if (result.findings.length === 0 && loadErrors === 0 && incomplete === 0) {
    lines.push('  No findings. Clean.');
  } else if (result.findings.length === 0) {
    const parts: string[] = [];
    if (loadErrors > 0) parts.push(`${loadErrors} render(s) failed to load`);
    if (incomplete > 0) parts.push(`${incomplete} render(s) INCOMPLETE (block/error page, not the app)`);
    lines.push(`  No findings, but ${parts.join(' and ')} — not checked, not clean.`);
  } else {
    const byCheck = Object.entries(summary.byCheck)
      .sort((a, b) => b[1] - a[1])
      .map(([check, n]) => `${check}: ${n}`)
      .join(', ');
    lines.push(`  ${summary.errors} error(s), ${summary.warnings} warning(s), ${summary.infos} info.`);
    lines.push(`  By check: ${byCheck}`);
    const ordered = options.baselineFile
      ? [...result.findings.filter((f) => !f.baselined), ...result.findings.filter((f) => f.baselined)]
      : result.findings;
    const shown = ordered.slice(0, 20);
    for (const f of shown) {
      lines.push(
        `  [${f.severity}] ${f.check} ${f.routeName || f.route} (${f.viewport.name} ${f.viewport.width}x${f.viewport.height}, ${f.theme}` +
          `${f.expansionPercent ? `, +${f.expansionPercent}% text expansion` : ''}` +
          `${f.fontScale ? `, font scale ${f.fontScale}%` : ''}` +
          `${f.scenario ? `, scenario "${f.scenario}"` : ''}` +
          `${f.stressScript ? `, script stress ${f.stressScript}` : ''}` +
          `${f.reducedMotion ? ', reduced motion' : ''}) ${f.selector}` +
          `${f.baselined ? ' (baselined)' : ''}`
      );
      lines.push(`      ${f.message}`);
      if (f.suggestedFix && (f.suggestedFix.css || f.suggestedFix.diff)) {
        const snippet = (f.suggestedFix.css || f.suggestedFix.diff || '')
          .split('\n')
          .filter((l) => l.trim() && !l.startsWith('---') && !l.startsWith('+++') && !l.startsWith('@@'))
          .slice(0, 4)
          .join(' ');
        if (snippet) lines.push(`      suggested fix: ${snippet}`);
      }
    }
    if (result.findings.length > shown.length) {
      lines.push(`  ... and ${result.findings.length - shown.length} more (see report).`);
    }
  }
  const newFindings = result.findings.filter((f) => !f.baselined);
  const newErrors = newFindings.filter((f) => f.severity === 'error').length;
  const newWarnings = newFindings.filter((f) => f.severity === 'warn').length;
  const baselinedCount = result.findings.length - newFindings.length;
  if (options.wroteBaselineFile) {
    lines.push(
      `Baseline written: ${options.wroteBaselineFile} (${result.findings.length} finding(s) recorded; future runs with --baseline only fail on new findings).`
    );
  } else if (options.baselineFile) {
    lines.push(
      `Baseline: ${options.baselineFile} — ${baselinedCount} known (baselined), ${newFindings.length} new ` +
        `(${newErrors} error(s), ${newWarnings} warning(s))` +
        (options.staleBaselineCount
          ? `; ${options.staleBaselineCount} baseline entr${options.staleBaselineCount === 1 ? 'y' : 'ies'} no longer occur (fixed — refresh with --write-baseline).`
          : '.')
    );
  }
  if (reportDir) {
    lines.push(`Report: ${path.join(reportDir, 'report.html')}`);
    lines.push(`Evidence: ${path.join(reportDir, 'evidence.json')}`);
  }
  if (options.sarifFile) lines.push(`SARIF: ${options.sarifFile}`);
  const failingErrors = options.baselineFile || options.wroteBaselineFile ? newErrors : summary.errors;
  const budgetExceeded = Boolean(result.timing?.budget?.exceeded);
  lines.push(
    incomplete > 0
      ? result.flutter
        ? `Result: INCOMPLETE (${incomplete} golden(s) could not be checked — undecodable PNG, malformed semantics, or semantics without a PNG; not clean)`
        : `Result: INCOMPLETE (${incomplete} render(s) looked like a block/error/intercept page, not the app — not checked, not clean)`
      : budgetExceeded
        ? `Result: FAIL (timing budget exceeded: ${result.timing?.budget?.totalMs}ms vs ${result.timing?.budget?.limitMs}ms budget${failingErrors > 0 ? '; error-severity findings also present' : ''})`
        : options.wroteBaselineFile
        ? 'Result: PASS (baseline recorded; no findings counted against this run)'
        : failingErrors > 0
          ? options.baselineFile
            ? `Result: FAIL (${newErrors} new error-severity finding(s) not in the baseline)`
            : 'Result: FAIL (error-severity findings present)'
          : loadErrors > 0
            ? 'Result: INCOMPLETE (some renders failed to load)'
            : options.baselineFile && baselinedCount > 0
              ? `Result: PASS (no new findings; ${baselinedCount} known finding(s) baselined)`
              : 'Result: PASS'
  );
  // Secret redaction (v1.7.0): no URL credential survives to terminal.
  return redactText(lines.join('\n'));
}

function findingCard(f: Finding, plugins?: PluginInfo[]): string {
  const measuredRows = Object.entries(f.measured)
    .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(String(v))}</td></tr>`)
    .join('');
  const shot = f.screenshot
    ? `<img class="crop" src="${escapeHtml(f.screenshot)}" alt="Annotated screenshot crop for ${escapeHtml(f.check)} at ${escapeHtml(f.selector)}">`
    : '<p class="noshot">No screenshot crop for this finding.</p>';
  return `<article class="card sev-${f.severity}">
    <header>
      <span class="badge">${escapeHtml(f.severity)}</span>
      <h3>${escapeHtml(checkLabel(f.check, plugins))}</h3>
      <code>${escapeHtml(f.check)}</code>
    </header>
    <p class="where">${escapeHtml(f.routeName ? `${f.routeName} — ${f.route}` : f.route)} &middot; ${escapeHtml(f.viewport.name)}
      ${f.viewport.width}x${f.viewport.height} &middot; ${escapeHtml(f.theme)} theme${f.expansionPercent ? ` &middot; +${f.expansionPercent}% text expansion` : ''}${f.fontScale ? ` &middot; font scale ${f.fontScale}%` : ''}${f.scenario ? ` &middot; scenario &quot;${escapeHtml(f.scenario)}&quot;` : ''}${f.stressScript ? ` &middot; script stress ${escapeHtml(f.stressScript)}` : ''}${f.reducedMotion ? ' &middot; reduced motion' : ''}</p>
    <p><code class="selector">${escapeHtml(f.selector)}</code></p>
    ${f.confidence || f.source ? `<p class="where">Confidence: ${escapeHtml(f.confidence || '—')} &middot; Source: ${escapeHtml(f.source || '—')}</p>` : ''}
    <p>${escapeHtml(f.message)}</p>
    ${shot}
    <table>${measuredRows}</table>
    <p class="fix"><strong>Fix:</strong> ${escapeHtml(f.fixHint)}</p>
    ${f.suggestedFix && (f.suggestedFix.css || f.suggestedFix.diff) ? `<p class="fix"><strong>Suggested fix</strong> (review before applying):</p><pre class="suggested">${escapeHtml(f.suggestedFix.css || f.suggestedFix.diff || '')}</pre>${f.suggestedFix.note ? `<p class="where">${escapeHtml(f.suggestedFix.note)}</p>` : ''}` : ''}
  </article>`;
}

export function htmlReport(rawResult: RunResult): string {
  // Secret redaction (v1.7.0): report.html is shareable, so URL
  // credentials are *** here exactly as in evidence.json.
  const result = redactDeep(rawResult);
  const { summary } = result;
  const sections: string[] = [];
  if (!result.flutter) {
    const security = summary.security || { errors: 0, warnings: 0, infos: 0, total: 0 };
    const external = result.externalResources || [];
    const externalRows = external
      .flatMap((routeResources) =>
        routeResources.resources.map(
          (resource) =>
            `<tr><td>${escapeHtml(resource.element)}</td><td>${escapeHtml(resource.url)}</td><td>${resource.integrity ? 'yes' : 'no'}</td><td>${escapeHtml(routeResources.routeName || routeResources.route)}</td></tr>`
        )
      )
      .join('');
    sections.push(
      `<section><h2>Security (passive)</h2>` +
        `<p>Profile: <code>${escapeHtml(result.securityProfile || 'balanced')}</code>` +
        `${result.securityOnly ? ' &middot; security-only mode' : ''} &middot; Network policy: <code>${escapeHtml(result.networkPolicy || 'allow-private')}</code>. ` +
        `${security.total} security finding(s): ${security.errors} error(s), ${security.warnings} warning(s), ${security.infos} info.` +
        `${summary.ignored ? ` ${summary.ignored} finding(s) ignored by config rules (with written reasons).` : ''}</p>` +
        (summary.securitySummary
          ? `<p>Third-party risk score: <strong>${summary.securitySummary.thirdPartyRisk.score}/100 (${escapeHtml(summary.securitySummary.thirdPartyRisk.level)})</strong>` +
            (summary.securitySummary.thirdPartyRisk.factors.length
              ? ` — ${summary.securitySummary.thirdPartyRisk.factors.map((f) => `${escapeHtml(f.factor)} x${f.count} (+${f.points})`).join(', ')}`
              : ' — no external subresources') +
            `. <span class="sub">${escapeHtml(summary.securitySummary.thirdPartyRisk.formula)}. A triage signal, not a security rating.</span></p>`
          : '') +
        `<p class="sub">Passive checks only: main-document headers, cookie flags and the rendered DOM. ` +
        `Not a penetration test — no endpoint probing, authentication testing, or SQL-injection/XSS execution testing.</p>` +
        `<h3>External resource inventory</h3>` +
        (externalRows
          ? `<table><tr><td><strong>Element</strong></td><td><strong>URL</strong></td><td><strong>SRI</strong></td><td><strong>Route</strong></td></tr>${externalRows}</table>`
          : '<p class="clean">No cross-origin subresources.</p>') +
        `</section>`
    );
  }
  if (!result.flutter && summary.network && summary.network.routes > 0) {
    const network = summary.network;
    const typeRows = Object.entries(network.byType)
      .sort((a, b) => b[1] - a[1])
      .map(([type, n]) => `<tr><td>${escapeHtml(type)}</td><td>${n}</td><td>${network.thirdParty.byType[type] || 0}</td></tr>`)
      .join('');
    const domainRows = network.byDomain
      .slice(0, 50)
      .map(
        (d) =>
          `<tr><td>${escapeHtml(d.domain)}</td><td>${d.requests}</td><td>${d.thirdParty ? 'third-party' : 'first-party'}</td><td>${d.responseBytes ? formatBytes(d.responseBytes) : '—'}</td></tr>`
      )
      .join('');
    const failedRows = (result.networkInventory || [])
      .flatMap((routeNetwork) =>
        routeNetwork.failed.map(
          (failed) =>
            `<tr><td>${escapeHtml(failed.method)}</td><td>${escapeHtml(failed.url)}</td><td>${escapeHtml(failed.resourceType)}</td><td>${failed.thirdParty ? 'third-party' : 'first-party'}</td><td>${escapeHtml(failed.failure)}</td><td>${escapeHtml(routeNetwork.routeName || routeNetwork.route)}</td></tr>`
        )
      )
      .join('');
    const routeRows = (result.networkInventory || [])
      .map(
        (r) =>
          `<tr><td>${escapeHtml(r.routeName || r.route)}</td><td>${r.totalRequests}</td><td>${r.firstParty.requests}</td><td>${r.thirdParty.requests} (${r.thirdParty.domains} domain(s))</td><td>${r.failedRequests}</td><td>${r.responsesWithSize ? formatBytes(r.responseBytes) : '—'}</td></tr>`
      )
      .join('');
    sections.push(
      `<section><h2>Network inventory</h2>` +
        `<p>${network.totalRequests} request(s) across ${network.routes} route(s) (first normal render per route: navigation, load, auto-scroll, checks)` +
        `${network.nonNetworkRequests ? `, including ${network.nonNetworkRequests} non-network (data:/blob:)` : ''}. ` +
        `First-party: ${network.firstPartyRequests}. Third-party: ${network.thirdParty.requests} request(s) from ${network.thirdParty.domains} domain(s)` +
        `${network.thirdParty.domainList.length ? ` (${network.thirdParty.domainList.map(escapeHtml).join(', ')})` : ''}. ` +
        `Responses: ${network.responses} (${escapeHtml(topCounts(network.statusClasses, 5) || 'none')}); failed: ${network.failedRequests}.` +
        `${network.responsesWithSize ? ` Response bytes (browser-reported, ${network.responsesWithSize} response(s)): ${formatBytes(network.responseBytes)}.` : ''}</p>` +
        `<p class="sub">An inventory, not a performance budget: counts only, no thresholds and no findings. ` +
        `Individual request URLs are not stored (query strings can carry tokens); failed requests show origin + path only. ` +
        `Scenario/stress/expansion renders are not re-counted.</p>` +
        `<h3>Requests by type</h3><table><tr><td><strong>Type</strong></td><td><strong>Requests</strong></td><td><strong>Third-party</strong></td></tr>${typeRows}</table>` +
        `<h3>Requests by domain</h3><table><tr><td><strong>Domain</strong></td><td><strong>Requests</strong></td><td><strong>Party</strong></td><td><strong>Response bytes</strong></td></tr>${domainRows}</table>` +
        (network.domainsTruncated
          ? `<p class="sub">+${network.domainsTruncated} more domain(s) in evidence.json.</p>`
          : '') +
        `<h3>Per route</h3><table><tr><td><strong>Route</strong></td><td><strong>Requests</strong></td><td><strong>First-party</strong></td><td><strong>Third-party</strong></td><td><strong>Failed</strong></td><td><strong>Response bytes</strong></td></tr>${routeRows}</table>` +
        (failedRows
          ? `<h3>Failed requests</h3><table><tr><td><strong>Method</strong></td><td><strong>URL (origin + path)</strong></td><td><strong>Type</strong></td><td><strong>Party</strong></td><td><strong>Failure</strong></td><td><strong>Route</strong></td></tr>${failedRows}</table>`
          : '<p class="clean">No failed requests.</p>') +
        `</section>`
    );
  }
  if (result.fontScaleCompare) {
    const c = result.fontScaleCompare;
    const rows = c.entries
      .map(
        (e) =>
          `<tr><td>${escapeHtml(e.routeName || e.route)}</td><td>${escapeHtml(e.viewport.name)} ${e.viewport.width}x${e.viewport.height}, ${escapeHtml(e.theme)}</td><td>${e.baseFindings}</td><td>${e.scaledFindings}</td><td>${e.newAtScaled.length ? e.newAtScaled.map((f) => `${escapeHtml(f.check)} (${escapeHtml(f.selector)})`).join('<br>') : '—'}</td></tr>`
      )
      .join('');
    sections.push(
      `<section><h2>Font scale: 100% vs ${c.scaledScale}%</h2>` +
        `<p>Same screen at normal text size and at ${c.scaledScale}% root font size (sweep rendered: ${c.scales.map((s) => s + '%').join(', ')}). ` +
        `${c.newAtScaledTotal} finding(s) are new at ${c.scaledScale}% — those are the line-height/layout regressions a raised browser font size causes. ` +
        `Once-per-route checks (security, console, focus) are excluded from both sides.</p>` +
        `<table><tr><td><strong>Route</strong></td><td><strong>Screen</strong></td><td><strong>100%</strong></td><td><strong>${c.scaledScale}%</strong></td><td><strong>New at ${c.scaledScale}%</strong></td></tr>${rows}</table></section>`
    );
  }
  if (result.timing) {
    const t = result.timing;
    const routeRows = t.routes
      .map(
        (r) =>
          `<tr><td>${escapeHtml(r.routeName || r.route)}</td><td>${r.renders}</td><td>${r.totalMs}ms</td><td>${r.averageMs}ms</td><td>${r.slowestMs}ms</td></tr>`
      )
      .join('');
    sections.push(
      `<section><h2>Timing</h2><p>Total ${(t.totalMs / 1000).toFixed(1)}s wall-clock, ` +
        `${t.renders.count} render(s), average ${t.renders.averageMs}ms, slowest ${t.renders.slowestMs}ms` +
        `${t.workers > 1 ? `, ${t.workers} workers (routes in parallel)` : ''}` +
        `${t.renderWorkers && t.renderWorkers > 1 ? `, ${t.renderWorkers} render-workers (renders in parallel)` : ''}` +
        `${t.contexts ? `; browser contexts ${t.contexts.created} created, ${t.contexts.reused} reused` : ''}` +
        `${t.cache?.enabled ? `; asset cache ${t.cache.hits} hit(s), ${t.cache.misses} miss(es), ${t.cache.entries} entr${t.cache.entries === 1 ? 'y' : 'ies'} (${formatBytes(t.cache.bytes)})` : ''}. ` +
        `Render durations include navigation, checks and screenshots.</p>` +
        (t.budget
          ? `<p class="${t.budget.exceeded ? 'load-error' : 'clean'}">Timing budget: ${t.budget.exceeded ? `EXCEEDED — ${t.budget.totalMs}ms vs ${t.budget.limitMs}ms budget (${t.budget.overByMs}ms over)` : `within budget — ${t.budget.totalMs}ms of ${t.budget.limitMs}ms`}.</p>`
          : '') +
        `<table><tr><td><strong>Route</strong></td><td><strong>Renders</strong></td><td><strong>Total</strong></td><td><strong>Average</strong></td><td><strong>Slowest</strong></td></tr>${routeRows}</table></section>`
    );
  }
  for (const render of result.renders) {
    const title =
      `${render.routeName ? `${render.routeName} (${render.route})` : render.route} — ${render.viewport.name} ${render.viewport.width}x${render.viewport.height}, ${render.theme}` +
      (render.expansionPercent ? `, +${render.expansionPercent}% text expansion` : '') +
      (render.fontScale ? `, font scale ${render.fontScale}%` : '') +
      (render.scenario ? `, scenario "${render.scenario}"` : '') +
      (render.stressScript ? `, script stress ${render.stressScript}` : '') +
      (render.reducedMotion ? ', reduced motion' : '');
    if (render.loadError) {
      sections.push(
        `<section><h2>${escapeHtml(title)}</h2><p class="load-error">Page failed to load: ${escapeHtml(render.loadError)}</p></section>`
      );
    } else if (render.incomplete) {
      sections.push(
        `<section><h2>${escapeHtml(title)}</h2><p class="load-error">INCOMPLETE — not checked, not clean. ${escapeHtml(render.incomplete)}</p></section>`
      );
    } else if (render.findings.length === 0) {
      sections.push(`<section><h2>${escapeHtml(title)}</h2><p class="clean">No findings in this render.</p></section>`);
    } else {
      sections.push(
        `<section><h2>${escapeHtml(title)} (${render.findings.length})</h2><div class="grid">` +
          render.findings.map((f) => findingCard(f, result.plugins)).join('\n') +
          '</div></section>'
      );
    }
  }
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${PRODUCT_NAME} report — ${summary.errors} errors, ${summary.warnings} warnings</title>
<style>
  :root { color-scheme: light dark; --bg:#f8fafc; --card:#fff; --text:#0f172a; --muted:#64748b; --border:#e2e8f0; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0b1120; --card:#111827; --text:#e5e7eb; --muted:#94a3b8; --border:#1f2937; } }
  * { box-sizing: border-box; }
  body { margin:0; padding:24px; background:var(--bg); color:var(--text); font:15px/1.55 system-ui, sans-serif; }
  h1 { margin:0 0 4px; font-size:26px; }
  h2 { margin:32px 0 12px; font-size:18px; word-break:break-all; }
  .sub { color:var(--muted); margin:0 0 8px; }
  .counts { display:flex; gap:12px; flex-wrap:wrap; margin:16px 0; }
  .count { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:12px 18px; min-width:120px; }
  .count b { display:block; font-size:24px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(340px,1fr)); gap:16px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; overflow:hidden; }
  .card header { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .card h3 { margin:0; font-size:16px; }
  .badge { color:#fff; font-size:12px; font-weight:700; text-transform:uppercase; padding:2px 8px; border-radius:999px; background:#2563eb; }
  .sev-error .badge { background:#e11d48; }
  .sev-warn .badge { background:#d97706; }
  .where { color:var(--muted); font-size:13px; word-break:break-all; }
  code { font:13px ui-monospace, monospace; word-break:break-all; }
  .selector { background:var(--bg); border:1px solid var(--border); padding:2px 6px; border-radius:6px; }
  img.crop { width:100%; height:auto; border:1px solid var(--border); border-radius:8px; margin:8px 0; }
  table { border-collapse:collapse; width:100%; font-size:13px; margin:8px 0; }
  td { border-top:1px solid var(--border); padding:4px 8px 4px 0; vertical-align:top; word-break:break-word; }
  td:first-child { color:var(--muted); white-space:nowrap; }
  .fix { margin-bottom:0; }
  pre.suggested { background:var(--bg); border:1px solid var(--border); border-radius:8px; padding:10px; overflow-x:auto; font:12.5px/1.5 ui-monospace, monospace; white-space:pre-wrap; word-break:break-word; }
  .clean { color:#16a34a; }
  .load-error { color:#e11d48; }
  .noshot { color:var(--muted); font-size:13px; }
</style>
</head>
<body>
<h1>${PRODUCT_NAME} report</h1>
<p class="sub">Target: ${escapeHtml(result.target)} &middot; ${result.flutter ? `Source: Flutter goldens + semantics (${result.flutter.withSemantics} of ${result.flutter.goldens} with semantics${result.flutter.withoutSemantics ? `, ${result.flutter.withoutSemantics} blank-image only` : ''})` : `Browser: ${escapeHtml(result.browser || 'chromium')}`}${result.storybook ? ` &middot; Storybook: ${result.storybook.storiesChecked} of ${result.storybook.storiesDiscovered} stories (${escapeHtml(result.storybook.source)})${result.storybook.truncated ? ' — capped by --max-stories, the rest were NOT checked' : ''}` : ''} &middot; Generated ${escapeHtml(result.generatedAt)} &middot; ${PRODUCT_NAME} v${VERSION}</p>
<div class="counts">
  <div class="count"><b>${summary.errors}</b>errors</div>
  <div class="count"><b>${summary.warnings}</b>warnings</div>
  <div class="count"><b>${summary.renders}</b>renders</div>
  <div class="count"><b>${summary.routes}</b>${result.flutter ? 'goldens' : 'routes'}</div>${summary.incomplete ? `
  <div class="count"><b>${summary.incomplete}</b>incomplete (not checked)</div>` : ''}
</div>
${sections.join('\n')}
</body>
</html>
`;
}

export interface ReportMeta {
  baselineFile?: string;
  wroteBaselineFile?: string;
  staleBaselineCount?: number;
  sarifFile?: string;
}

export function writeReport(
  result: RunResult,
  outputDir: string,
  meta: ReportMeta = {}
): { htmlPath: string; jsonPath: string } {
  fs.mkdirSync(outputDir, { recursive: true });
  const htmlPath = path.join(outputDir, 'report.html');
  const jsonPath = path.join(outputDir, 'evidence.json');
  fs.writeFileSync(htmlPath, htmlReport(result));
  const evidence = buildEvidence(result, meta);
  fs.writeFileSync(jsonPath, JSON.stringify(evidence, null, 2) + '\n');
  return { htmlPath, jsonPath };
}
