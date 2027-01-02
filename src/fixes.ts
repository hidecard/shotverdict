import type { CheckId, RawFinding, SuggestedFix } from './types';

/**
 * Auto-fix suggestions (v1.4.0): a deterministic, measured-value-driven
 * starting fix for every finding — `suggestedFix: { css?, diff?, note? }`
 * in evidence.json / MCP results / the HTML report.
 *
 * The runner attaches these to every finding (web + Flutter), and the
 * MCP `shotverdict_suggest_fix` tool exposes the same generator for a
 * single finding an agent is holding. ShotVerdict never applies a fix
 * itself: a suggestion is a reviewable starting point (the selector is
 * the rendered element's selector, which may not be the source rule
 * that styles it), and the gate is re-running the check afterwards.
 */

export interface FixInput {
  check: CheckId | string;
  selector?: string;
  measured?: Record<string, number | string>;
  message?: string;
  fixHint?: string;
}

function num(measured: Record<string, number | string>, key: string): number | undefined {
  const value = measured[key];
  const n = typeof value === 'number' ? value : value !== undefined ? Number(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

function str(measured: Record<string, number | string>, key: string): string {
  const value = measured[key];
  return value === undefined ? '' : String(value);
}

/** Selectors that are not CSS (response headers, cookies, console…). */
function isCssSelector(selector: string): boolean {
  return Boolean(selector) && !/^(response header|set-cookie|console)\b/.test(selector);
}

function cssRule(selector: string, declarations: string[]): string {
  const sel = isCssSelector(selector) ? selector : '/* your selector */';
  return `${sel} {\n${declarations.map((d) => `  ${d}`).join('\n')}\n}`;
}

function cssDiff(selector: string, declarations: string[]): string {
  const rule = cssRule(selector, declarations);
  return (
    '--- a/styles.css\n+++ b/styles.css\n@@\n' +
    rule
      .split('\n')
      .map((line) => '+' + line)
      .join('\n')
  );
}

function cssFix(
  selector: string,
  declarations: string[],
  note: string
): SuggestedFix {
  return { css: cssRule(selector, declarations), diff: cssDiff(selector, declarations), note };
}

function headerFix(line: string, note: string): SuggestedFix {
  return {
    diff:
      '--- a/server headers\n+++ b/server headers\n@@\n' +
      line
        .split('\n')
        .map((l) => '+' + l)
        .join('\n'),
    note,
  };
}

/** Response-header line for a security-header finding, by header name. */
const HEADER_LINES: Record<string, string> = {
  'content-security-policy':
    "Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
  'x-content-type-options': 'X-Content-Type-Options: nosniff',
  'referrer-policy': 'Referrer-Policy: strict-origin-when-cross-origin',
  'x-frame-options': 'X-Frame-Options: SAMEORIGIN',
  'strict-transport-security':
    'Strict-Transport-Security: max-age=31536000; includeSubDomains',
  'permissions-policy':
    'Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'Cross-Origin-Opener-Policy: same-origin',
  'cross-origin-resource-policy': 'Cross-Origin-Resource-Policy: same-origin',
  'cache-control': 'Cache-Control: no-store',
};

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseHex(value: string): Rgb | null {
  const m = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function toHex(c: Rgb): string {
  const h = (v: number): string =>
    Math.round(Math.max(0, Math.min(255, v)))
      .toString(16)
      .padStart(2, '0');
  return '#' + h(c.r) + h(c.g) + h(c.b);
}

function luminance(c: Rgb): number {
  const channel = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Nearest foreground colour (same hue direction, blended toward black
 * or white — whichever reaches the ratio with the smaller move) that
 * meets `required` against `background`. Null when unparseable.
 */
export function suggestContrastColor(
  foreground: string,
  background: string,
  required: number
): string | null {
  const fg = parseHex(foreground);
  const bg = parseHex(background);
  if (!fg || !bg || !(required > 0)) return null;
  if (contrastRatio(fg, bg) >= required) return toHex(fg);
  let best: { color: Rgb; t: number } | null = null;
  for (const target of [
    { r: 0, g: 0, b: 0 },
    { r: 255, g: 255, b: 255 },
  ]) {
    for (let step = 1; step <= 100; step++) {
      const t = step / 100;
      const candidate: Rgb = {
        r: fg.r + (target.r - fg.r) * t,
        g: fg.g + (target.g - fg.g) * t,
        b: fg.b + (target.b - fg.b) * t,
      };
      if (contrastRatio(candidate, bg) >= required) {
        if (!best || t < best.t) best = { color: candidate, t };
        break;
      }
    }
  }
  return best ? toHex(best.color) : null;
}

/**
 * Generate the suggested fix for one finding. Returns undefined only
 * for an unknown check id; every known check gets at least a note.
 */
export function suggestFix(input: FixInput): SuggestedFix | undefined {
  const check = input.check;
  const selector = input.selector || '';
  const measured = input.measured || {};

  switch (check) {
    case 'tap-target': {
      const width = num(measured, 'widthPx');
      const height = num(measured, 'heightPx');
      const min = num(measured, 'minPx') || 44;
      const padY = height !== undefined ? Math.max(0, Math.ceil((min - height) / 2)) : 8;
      const padX = width !== undefined ? Math.max(0, Math.ceil((min - width) / 2)) : 12;
      return cssFix(
        selector,
        [
          `min-width: ${min}px;`,
          `min-height: ${min}px;`,
          `padding: ${padY}px ${padX}px; /* grows the hit area, not just the text */`,
          'box-sizing: border-box;',
        ],
        `Measured ${width ?? '?'}x${height ?? '?'}px; this reaches at least ${min}x${min}px. ` +
          'If the visual size must stay small, keep the padding and shrink the painted background instead. Re-run to confirm.'
      );
    }
    case 'text-overflow':
      return cssFix(
        selector,
        [
          'white-space: normal;',
          'overflow-wrap: anywhere;',
          'height: auto;',
          'min-height: 44px;',
          'box-sizing: border-box;',
        ],
        'Lets the label wrap inside its button/card instead of spilling out. ' +
          'If wrapping is wrong for this design, shorten the text or drop the fixed width — then re-run with --expand 40 to prove longer translations fit.'
      );
    case 'text-clipped': {
      const scrollHeight = num(measured, 'scrollHeight');
      return cssFix(
        selector,
        [
          'height: auto;',
          ...(scrollHeight ? [`min-height: ${Math.ceil(scrollHeight)}px;`] : []),
          'overflow: visible;',
          'line-height: 1.6;',
        ],
        'Removes the fixed-height clip. If truncation is intentional, use text-overflow: ellipsis or line-clamp instead and the check will respect it.'
      );
    }
    case 'line-clipping': {
      const fontSize = num(measured, 'fontSizePx');
      const ink = num(measured, 'inkHeightPx');
      const needed =
        fontSize && ink ? Math.ceil((ink / fontSize) * 100) / 100 : 0;
      const lineHeight = Math.max(1.7, needed);
      return cssFix(
        selector,
        [`line-height: ${lineHeight.toFixed(2)};`, 'overflow: visible;'],
        `Stacked marks need about ${needed || 1.7}x the font size; 1.7 is the safe floor for Myanmar/Thai/Arabic/Devanagari/Bengali/Tamil/Telugu/Malayalam/Kannada/Gujarati/Gurmukhi/Odia/Sinhala/Hebrew/Armenian/Georgian/Greek/Cyrillic/Cherokee/Mongolian/Tibetan/Thaana/Syriac text. ` +
          'Apply it to the complex-script text (or a :lang() rule), not necessarily the whole page.'
      );
    }
    case 'horizontal-overflow': {
      if (selector === 'body' || !isCssSelector(selector)) {
        return cssFix(
          'html, body',
          ['max-width: 100%;', 'overflow-x: hidden; /* last resort: find the wide element first */'],
          'No single culprit element was found: look for 100vw widths (includes the scrollbar), negative margins, or unwrapped long content before masking it with overflow-x: hidden.'
        );
      }
      return cssFix(
        selector,
        [
          'max-width: 100%;',
          'min-width: 0; /* lets flex/grid children actually shrink */',
          'box-sizing: border-box;',
          'overflow-wrap: anywhere;',
        ],
        `Element sticks out by ${num(measured, 'overflowPx') ?? '?'}px. max-width + min-width: 0 fixes most flex/grid cases; ` +
          'if it is intentional wide art, clip it in a parent with overflow-x: hidden or add it to ignoreSelectors with a reason.'
      );
    }
    case 'unbroken-overflow':
      return cssFix(
        selector,
        [
          'overflow-wrap: anywhere; /* lets URLs/emails/unspaced phrases break */',
          'min-width: 0;',
          'max-width: 100%;',
        ],
        'A long unbroken string cannot wrap at a space, so it clips or spills even when wrapped text fits. ' +
          'overflow-wrap: anywhere breaks it only when needed; if the full string must stay readable, ' +
          'allow horizontal scrolling or ellipsis deliberately instead.'
      );
    case 'bidi-overflow':
      return cssFix(
        selector,
        [
          'max-width: 100%;',
          'min-width: 0;',
          'white-space: normal;',
          'overflow-wrap: anywhere;',
          'text-align: start; /* logical, flips with dir=rtl */',
          'box-sizing: border-box;',
        ],
        'RTL text overflows its container. Prefer logical properties (margin-inline-start, padding-inline-end, inset-inline-start) over left/right so the same CSS works in both directions, and let the text wrap.'
      );
    case 'contrast': {
      const fg = str(measured, 'foreground');
      const bg = str(measured, 'background');
      const required = num(measured, 'requiredRatio') || 4.5;
      const suggested = fg && bg ? suggestContrastColor(fg, bg, required) : null;
      if (suggested) {
        return cssFix(
          selector,
          [`color: ${suggested}; /* was ${fg} on ${bg} (${num(measured, 'contrastRatio') ?? '?'}:1) */`],
          `${suggested} on ${bg} reaches WCAG AA ${required}:1 with the smallest move from ${fg}. ` +
            'Check the other theme too — a colour that passes on light often fails on dark; use a per-theme token.'
        );
      }
      return {
        note:
          `Darken the text or lighten the background (reverse in dark mode) until it reaches ${required}:1. ` +
          'Pass measured foreground/background hex values to get a computed colour suggestion.',
      };
    }
    case 'overlap':
      return cssFix(
        selector,
        ['margin: 8px;', '/* or put both controls in a flex row with gap: 8px */'],
        `Overlaps ${str(measured, 'otherSelector') || 'another control'} by ${num(measured, 'overlapPercentOfSmaller') ?? '?'}% of the smaller element. ` +
          'Separate them with gap/margin; if the overlay is intentional (badge, FAB), ignoreSelectors it and say why.'
      );
    case 'broken-image':
      return {
        diff:
          '--- a/index.html\n+++ b/index.html\n@@\n' +
          `-<img src="${str(measured, 'src') || '…'}" alt="${str(measured, 'alt')}">\n` +
          `+<img src="<!-- corrected path to the deployed file -->" alt="${str(measured, 'alt')}">`,
        note: 'Fix the src path (check case-sensitivity and that the file is deployed), or remove the img.',
      };
    case 'stretched-image':
      return cssFix(
        selector,
        ['height: auto;', 'max-width: 100%;', '/* or, to fill a fixed box by cropping: object-fit: cover; */'],
        `Natural aspect vs rendered aspect differ by ${num(measured, 'distortionPercent') ?? '?'}%. height: auto restores the aspect; object-fit: cover crops intentionally.`
      );
    case 'tofu-glyph': {
      const scripts = str(measured, 'scripts') || 'the missing script';
      const first = scripts.split(',')[0].trim();
      return cssFix(
        selector,
        [
          `font-family: "Noto Sans ${first}", "Padauk", system-ui, sans-serif;`,
          '/* ship the webfont (@font-face) — system fallback is missing on some devices */',
        ],
        `No font in the stack has ${scripts} glyphs. Add a webfont that covers ${scripts} and make sure it actually loads (check the network tab), then re-run.`
      );
    }
    case 'focus-visible':
      return cssFix(
        `${isCssSelector(selector) ? selector : ''}:focus-visible`.trim(),
        ['outline: 3px solid currentColor;', 'outline-offset: 2px;'],
        'Keyboard users must see where focus is. Never outline: none without a replacement ring (box-shadow works too; a background-only change is still flagged).'
      );
    case 'reduced-motion': {
      const kind = str(measured, 'kind');
      if (kind === 'scroll-behavior') {
        return {
          css:
            '@media (prefers-reduced-motion: reduce) {\n' +
            '  html { scroll-behavior: auto; }\n' +
            '}',
          diff:
            '--- a/styles.css\n+++ b/styles.css\n@@\n' +
            '+@media (prefers-reduced-motion: reduce) {\n' +
            '+  html { scroll-behavior: auto; }\n' +
            '+}',
          note: 'Keep smooth scrolling for no-preference users; under reduce, anchor/programmatic scrolls jump instantly.',
        };
      }
      const sel = isCssSelector(selector) ? selector.replace(/::(before|after)$/, '') : '/* your selector */';
      return {
        css:
          '@media (prefers-reduced-motion: reduce) {\n' +
          `  ${sel} {\n` +
          '    animation-duration: 0.01ms !important;\n' +
          '    animation-iteration-count: 1 !important;\n' +
          '    transition-duration: 0.01ms !important;\n' +
          '  }\n' +
          '}',
        diff:
          '--- a/styles.css\n+++ b/styles.css\n@@\n' +
          '+@media (prefers-reduced-motion: reduce) {\n' +
          `+  ${sel} {\n` +
          '+    animation-duration: 0.01ms !important;\n' +
          '+    animation-iteration-count: 1 !important;\n' +
          '+    transition-duration: 0.01ms !important;\n' +
          '+  }\n' +
          '+}',
        note:
          'Better still: define the motion only under @media (prefers-reduced-motion: no-preference) so reduced-motion users never get it. ' +
          'For JS/WAAPI animation, check matchMedia("(prefers-reduced-motion: reduce)") before starting. Re-run with --reduced-motion to confirm.',
      };
    }
    case 'console-error':
      return {
        note:
          'Open the browser console on this page and fix the error at its source; it often means a broken script or missing asset. ' +
          `Console said: ${str(measured, 'consoleMessage') || input.message || '(see message)'}`,
      };
    case 'security-header':
    case 'permissions-policy':
    case 'coop':
    case 'corp':
    case 'cache-control': {
      const header =
        str(measured, 'header') ||
        (check === 'permissions-policy'
          ? 'permissions-policy'
          : check === 'coop'
            ? 'cross-origin-opener-policy'
            : check === 'corp'
              ? 'cross-origin-resource-policy'
              : check === 'cache-control'
                ? 'cache-control'
                : '');
      const line = HEADER_LINES[header];
      if (line) {
        return headerFix(
          line,
          `Send this header on the main document response (server/framework config, not a meta tag). ` +
            (header === 'content-security-policy'
              ? 'Start report-only if the app loads third parties, then enforce; loosen only what the page needs.'
              : header === 'strict-transport-security'
                ? 'Only once every subdomain is https-ready; start with a small max-age while testing.'
                : 'Then re-run --security-only to confirm it is sent.')
        );
      }
      return { note: input.fixHint || 'Send the missing security header on the main document.' };
    }
    case 'insecure-cookie': {
      const cookie = str(measured, 'cookie') || 'session';
      return headerFix(
        `Set-Cookie: ${cookie}=<value>; Secure; HttpOnly; SameSite=Lax; Path=/`,
        'Add the missing flags where the cookie is set. SameSite=Strict for sensitive session cookies; ' +
          'if page script must read it or it must ride cross-site, baseline/ignore this finding with that reason written down.'
      );
    }
    case 'mixed-content': {
      const url = str(measured, 'url');
      return {
        diff:
          '--- a/index.html\n+++ b/index.html\n@@\n' +
          `-${url || 'http://…'}\n+${url ? url.replace(/^http:/i, 'https:') : 'https://…'}`,
        note: 'Serve the subresource over https (or same-origin relative URL) and update the reference.',
      };
    }
    case 'insecure-form':
      return {
        diff:
          '--- a/index.html\n+++ b/index.html\n@@\n' +
          '-<form method="get" action="http://…">\n+<form method="post" action="https://…">',
        note: 'Post to an https URL with method="post". Never put a password in a GET form (URL, history, server logs).',
      };
    case 'unsafe-target-blank':
      return {
        diff:
          '--- a/index.html\n+++ b/index.html\n@@\n' +
          '-<a target="_blank" href="…">\n+<a target="_blank" rel="noopener noreferrer" href="…">',
        note: 'rel="noopener noreferrer" severs window.opener access from the opened page.',
      };
    case 'inline-script':
      return {
        diff:
          '--- a/index.html\n+++ b/index.html\n@@\n' +
          '-<button onclick="save()">Save</button>\n+<button id="save">Save</button>\n' +
          '+<!-- in a script file: document.querySelector("#save").addEventListener("click", save) -->',
        note: 'Move handlers into a script file with addEventListener and replace javascript: URLs with real URLs or buttons; then the CSP can drop \'unsafe-inline\'.',
      };
    case 'sri': {
      const url = str(measured, 'url');
      const element = str(measured, 'element') || 'script';
      const tag =
        element === 'link'
          ? `<link rel="stylesheet" href="${url}" integrity="sha384-<hash of the exact file>" crossorigin="anonymous">`
          : `<script src="${url}" integrity="sha384-<hash of the exact file>" crossorigin="anonymous"></script>`;
      return {
        diff: '--- a/index.html\n+++ b/index.html\n@@\n+' + tag,
        note:
          'Compute the hash of the exact file (e.g. `openssl dgst -sha384 -binary file.js | openssl base64 -A`) or self-host it. ' +
          'Update the hash whenever the file version changes, or the browser will refuse to load it.',
      };
    }
    case 'missing-label':
      return {
        diff:
          '--- a/lib/widget.dart\n+++ b/lib/widget.dart\n@@\n' +
          '+Semantics(label: "Describe this action", button: true, child: /* the tappable widget */)',
        note: 'Give the tappable node a label (visible text, tooltip, or Semantics label) so assistive technology can name it.',
      };
    case 'blank-image':
      return {
        note:
          'The golden rendered (nearly) one colour: check the widget actually painted (pump/settle, fonts/assets loaded, no exception swallowed) and re-export the golden.',
      };
    default:
      return undefined;
  }
}

/** Attach `suggestedFix` to a raw finding in place (runner/Flutter). */
export function attachSuggestedFix<T extends RawFinding>(finding: T): T {
  if (!finding.suggestedFix) {
    const fix = suggestFix(finding);
    if (fix) finding.suggestedFix = fix;
  }
  return finding;
}
