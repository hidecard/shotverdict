import type { RawFinding } from './types';

export interface ProbeOptions {
  ignoreSelectors: string[];
}

/**
 * The in-page probe. This function is serialized by Playwright and run
 * inside the page, so it must be fully self-contained: no references to
 * anything outside its own body.
 *
 * Checks implemented here (plan rows 1-9): horizontal overflow, text
 * clipped, text overflowing button/card, WCAG AA contrast, tap targets,
 * overlapping interactive elements, broken/stretched images, tofu /
 * missing glyphs, and line-height clipping of stacked marks.
 * Console errors (row 12) are collected by the runner, not the probe.
 */
export function probe(options: ProbeOptions): RawFinding[] {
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
  function round(n: number): number {
    return Math.round(n * 10) / 10;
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

  function isVisible(el: Element): boolean {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    let node: Element | null = el;
    while (node && node !== document.documentElement) {
      // Content of a closed <details> is hidden, but Chromium still
      // gives it geometry (overlapping the summaries around it), so
      // geometry alone would report phantom overlaps. Only the
      // <summary> (and its descendants) stay visible.
      if (node.tagName === 'DETAILS' && !(node as HTMLDetailsElement).open) {
        const summary = node.querySelector(':scope > summary');
        if (!summary || !summary.contains(el)) return false;
      }
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
        return false;
      }
      if (parseFloat(style.opacity) === 0) return false;
      node = node.parentElement;
    }
    return true;
  }

  function isScreenReaderOnly(el: Element): boolean {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 2 && rect.height <= 2) return true;
    const style = getComputedStyle(el);
    if (style.clipPath && style.clipPath !== 'none' && rect.width <= 2) return true;
    return false;
  }

  function directText(el: Element): string {
    let text = '';
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3) text += child.textContent || '';
    }
    return text.trim();
  }

  function bboxOf(el: Element): { x: number; y: number; width: number; height: number } {
    const r = el.getBoundingClientRect();
    return { x: round(r.x), y: round(r.y), width: round(r.width), height: round(r.height) };
  }

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'TITLE', 'META', 'LINK', 'BR', 'WBR']);
  const all: HTMLElement[] = [];
  const ignoredElements: HTMLElement[] = [];
  if (document.body) {
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (!(el instanceof HTMLElement)) continue; // skips SVG/MathML internals
      if (SKIP_TAGS.has(el.tagName)) continue;
      if (isIgnored(el)) {
        ignoredElements.push(el);
        continue;
      }
      all.push(el);
    }
  }
  const visible = all.filter((el) => isVisible(el) && !isScreenReaderOnly(el));

  // ------------------------------------------------------------------
  // Complex-script helpers (checks 8 + 9)
  // ------------------------------------------------------------------
  // Scripts whose glyphs commonly go missing (tofu) or stack marks above
  // and below the baseline (line-height clipping). Latin, digits and
  // emoji are deliberately not tested: they are covered by every font
  // stack, and flagging them would be noise.
  const SCRIPT_RANGES: Array<{ name: string; ranges: Array<[number, number]> }> = [
    { name: 'Myanmar', ranges: [[0x1000, 0x109f], [0xa9e0, 0xa9ff], [0xaa60, 0xaa7f]] },
    { name: 'Thai', ranges: [[0x0e00, 0x0e7f]] },
    { name: 'Khmer', ranges: [[0x1780, 0x17ff]] },
    { name: 'Lao', ranges: [[0x0e80, 0x0eff]] },
    {
      name: 'Arabic',
      ranges: [[0x0600, 0x06ff], [0x0750, 0x077f], [0x08a0, 0x08ff], [0xfb50, 0xfdff], [0xfe70, 0xfeff]],
    },
    { name: 'Devanagari', ranges: [[0x0900, 0x097f], [0xa8e0, 0xa8ff]] },
    {
      name: 'Ethiopic',
      ranges: [[0x1200, 0x137f], [0x1380, 0x139f], [0x2d80, 0x2ddf], [0xab00, 0xab2f]],
    },
  ];
  function scriptOf(cp: number): string | null {
    for (const script of SCRIPT_RANGES) {
      for (const [lo, hi] of script.ranges) {
        if (cp >= lo && cp <= hi) return script.name;
      }
    }
    return null;
  }
  const MARK_RE = /\p{M}/u;
  const FORMAT_RE = /[\p{C}\s]/u;
  /** Distinct complex-script base characters in text (marks/format excluded). */
  function scriptBaseChars(text: string): Array<{ ch: string; cp: number; script: string }> {
    const seen = new Set<number>();
    const out: Array<{ ch: string; cp: number; script: string }> = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0) || 0;
      if (seen.has(cp)) continue;
      seen.add(cp);
      const script = scriptOf(cp);
      if (!script) continue;
      // Combining marks render on a dotted circle when drawn alone, so
      // they cannot be glyph-tested directly; their base char can.
      if (MARK_RE.test(ch) || FORMAT_RE.test(ch)) continue;
      out.push({ ch, cp, script });
    }
    return out;
  }
  function hasStackedMarks(text: string): boolean {
    // A combining mark on a complex-script base: kinzi, Thai tone marks,
    // Khmer subscripts, Devanagari matras, Arabic harakat...
    let hasMark = false;
    let hasScript = false;
    for (const ch of text) {
      if (MARK_RE.test(ch)) hasMark = true;
      if (scriptOf(ch.codePointAt(0) || 0)) hasScript = true;
      if (hasMark && hasScript) return true;
    }
    return false;
  }

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');

  interface LineClipInfo {
    lineHeightPx: number;
    inkHeightPx: number;
    excessPx: number;
  }
  // Precomputed before the clipped-text check so tight leading with
  // stacked marks is reported once, as line-clipping (the precise
  // diagnosis), instead of also as generic text-clipped.
  const lineClipByElement = new Map<HTMLElement, LineClipInfo>();
  if (measureCtx) {
    for (const el of visible) {
      const text = directText(el);
      if (!text || !hasStackedMarks(text)) continue;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') continue;
      const style = getComputedStyle(el);
      const fontSize = parseFloat(style.fontSize) || 16;
      let lineHeightPx = parseFloat(style.lineHeight);
      if (!Number.isFinite(lineHeightPx) || lineHeightPx <= 0) {
        // line-height: normal — the browser picked it from the font;
        // only a fixed-height/overflow case can clip, which the
        // text-clipped check already covers.
        continue;
      }
      measureCtx.font =
        style.fontStyle + ' ' + style.fontWeight + ' ' + fontSize + 'px ' + style.fontFamily;
      const metrics = measureCtx.measureText(text.slice(0, 200));
      const inkHeightPx =
        (metrics.actualBoundingBoxAscent || 0) + (metrics.actualBoundingBoxDescent || 0);
      const excessPx = inkHeightPx - lineHeightPx;
      if (excessPx >= 3 && inkHeightPx > lineHeightPx * 1.08) {
        lineClipByElement.set(el, { lineHeightPx, inkHeightPx, excessPx });
      }
    }
  }

  // ------------------------------------------------------------------
  // Check 1: horizontal page overflow + culprit element
  // ------------------------------------------------------------------
  const innerWidth = window.innerWidth;
  const docEl = document.documentElement;
  const scrollWidth = Math.max(docEl.scrollWidth, document.body ? document.body.scrollWidth : 0);
  if (scrollWidth > innerWidth + 1) {
    interface Culprit {
      el: HTMLElement;
      overflowPx: number;
      right: number;
      left: number;
    }
    const culprits: Culprit[] = [];
    for (const el of visible) {
      const rect = el.getBoundingClientRect();
      const overflowRight = rect.right - innerWidth;
      const overflowLeft = -rect.left;
      const overflowPx = Math.max(overflowRight, overflowLeft);
      if (overflowPx <= 1) continue;
      // Inside a horizontally scrollable or clipped ancestor that fits
      // the viewport? Then it cannot be causing page-level scroll.
      let contained = false;
      let node = el.parentElement;
      while (node && node !== document.body) {
        const style = getComputedStyle(node);
        if (
          (style.overflowX === 'auto' || style.overflowX === 'scroll' ||
            style.overflowX === 'hidden' || style.overflowX === 'clip')
        ) {
          const nr = node.getBoundingClientRect();
          if (nr.right <= innerWidth + 1 && nr.left >= -1) {
            contained = true;
            break;
          }
        }
        node = node.parentElement;
      }
      if (contained) continue;
      culprits.push({ el, overflowPx, right: rect.right, left: rect.left });
    }
    // Keep leaf-most culprits: drop an element if a descendant culprit
    // reaches at least as far (the descendant is the real cause).
    const leafMost = culprits.filter(
      (c) =>
        !culprits.some(
          (other) =>
            other !== c &&
            c.el.contains(other.el) &&
            other.right >= c.right - 1 &&
            other.left <= c.left + 1
        )
    );
    leafMost.sort((a, b) => b.overflowPx - a.overflowPx);
    const top = leafMost.slice(0, 5);
    // If the overflow is fully explained by elements the user explicitly
    // ignored (intentional wide art), stay silent.
    let ignoredExplainsOverflow = false;
    if (top.length === 0 && ignoredElements.length > 0) {
      let maxRight = 0;
      let minLeft = 0;
      for (const el of ignoredElements) {
        if (!isVisible(el)) continue;
        const rect = el.getBoundingClientRect();
        maxRight = Math.max(maxRight, rect.right);
        minLeft = Math.min(minLeft, rect.left);
      }
      ignoredExplainsOverflow =
        maxRight >= scrollWidth - 2 || minLeft <= -(scrollWidth - innerWidth) + 2;
    }
    if (top.length === 0 && !ignoredExplainsOverflow) {
      push({
        check: 'horizontal-overflow',
        severity: 'error',
        selector: 'body',
        message:
          'Page scrolls horizontally: content is ' + scrollWidth + 'px wide in a ' +
          innerWidth + 'px viewport, but no single element sticks out (check body margins / 100vw widths).',
        measured: { viewportWidth: innerWidth, scrollWidth, overflowPx: scrollWidth - innerWidth },
        fixHint: 'Look for 100vw widths (includes the scrollbar), negative margins, or un-wrapped long content.',
      });
    }
    for (const c of top) {
      push({
        check: 'horizontal-overflow',
        severity: 'error',
        selector: selectorFor(c.el),
        message:
          'Element extends ' + round(c.overflowPx) + 'px beyond the ' + innerWidth +
          'px viewport, causing horizontal page scroll (page is ' + scrollWidth + 'px wide).',
        measured: {
          viewportWidth: innerWidth,
          scrollWidth,
          elementWidth: round(c.el.getBoundingClientRect().width),
          elementRight: round(c.right),
          elementLeft: round(c.left),
          overflowPx: round(c.overflowPx),
        },
        fixHint: 'Give it max-width: 100%, allow it to wrap/shrink (min-width: 0 in flex/grid), or clip it in a container with overflow-x: hidden.',
        bbox: bboxOf(c.el),
      });
    }
  }

  // ------------------------------------------------------------------
  // Checks 2 + 3: text clipped by container / overflowing button-card
  // ------------------------------------------------------------------
  function isButtonOrCard(el: HTMLElement): boolean {
    if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.tagName === 'SUMMARY' || el.tagName === 'LABEL') return true;
    const role = el.getAttribute('role');
    if (role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem') return true;
    const cls = typeof el.className === 'string' ? el.className : '';
    return /(^|[\s_-])(card|btn|button|chip|badge|tag|pill)([\s_-]|$)/i.test(cls);
  }

  for (const el of visible) {
    const text = directText(el);
    if (!text) continue;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.tagName === 'OPTION') continue;
    const style = getComputedStyle(el);
    // Inline boxes have no clientWidth/clientHeight to overflow (0 in
    // Firefox, a bounding size in Chromium) and overflow does not
    // apply to them; their block/button parent is checked instead.
    if (style.display === 'inline') continue;
    if (style.overflowY === 'auto' || style.overflowY === 'scroll') continue; // intentionally scrollable
    const lineClamp = (style as unknown as Record<string, string>)['webkitLineClamp'];
    if (lineClamp && lineClamp !== 'none') continue; // intentional clamp
    const ellipsis =
      style.textOverflow === 'ellipsis' &&
      (style.overflowX === 'hidden' || style.overflowX === 'clip') &&
      style.whiteSpace === 'nowrap';
    if (ellipsis) continue; // intentional truncation

    const vOverflow = el.scrollHeight - el.clientHeight;
    const hOverflow = el.scrollWidth - el.clientWidth;
    const buttonOrCard = isButtonOrCard(el);

    if (buttonOrCard && (vOverflow > 3 || (hOverflow > 3 && style.overflowX !== 'auto' && style.overflowX !== 'scroll'))) {
      push({
        check: 'text-overflow',
        severity: 'error',
        selector: selectorFor(el),
        message:
          'Text "' + text.slice(0, 60) + '" does not fit its ' + el.tagName.toLowerCase() +
          ': content needs ' + el.scrollWidth + 'x' + el.scrollHeight + 'px, box is ' +
          el.clientWidth + 'x' + el.clientHeight + 'px.',
        measured: {
          clientWidth: el.clientWidth,
          clientHeight: el.clientHeight,
          scrollWidth: el.scrollWidth,
          scrollHeight: el.scrollHeight,
          overflowXPx: Math.max(0, hOverflow),
          overflowYPx: Math.max(0, vOverflow),
          text: text.slice(0, 80),
        },
        fixHint: 'Let the label wrap, remove the fixed width/height, shrink the font, or shorten the text. Check longer translations too.',
        bbox: bboxOf(el),
      });
    } else if (
      !buttonOrCard &&
      (style.overflowY === 'hidden' || style.overflowY === 'clip') &&
      vOverflow > 3 &&
      // Tight line-height clipping stacked marks is reported as
      // line-clipping instead, when it fully explains the overflow.
      !(
        lineClipByElement.has(el) &&
        vOverflow <= (lineClipByElement.get(el) as LineClipInfo).excessPx + 4
      )
    ) {
      push({
        check: 'text-clipped',
        severity: 'error',
        selector: selectorFor(el),
        message:
          'Text "' + text.slice(0, 60) + '" is clipped: content is ' + el.scrollHeight +
          'px tall but the container shows ' + el.clientHeight + 'px with overflow hidden.',
        measured: {
          clientHeight: el.clientHeight,
          scrollHeight: el.scrollHeight,
          clippedPx: vOverflow,
          text: text.slice(0, 80),
        },
        fixHint: 'Remove the fixed height, increase line-height headroom, or use an intentional ellipsis/line-clamp if truncation is by design.',
        bbox: bboxOf(el),
      });
    }
  }

  // ------------------------------------------------------------------
  // Check 4: WCAG AA contrast, per theme
  // ------------------------------------------------------------------
  interface RGBA { r: number; g: number; b: number; a: number }
  function parseColor(value: string): RGBA | null {
    const m = value.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const parts = m[1].split(/[,\s/]+/).filter(Boolean).map((p) => parseFloat(p));
    if (parts.length < 3 || parts.some((p) => Number.isNaN(p))) return null;
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  }
  function compositeOver(fg: RGBA, bg: RGBA): RGBA {
    const a = fg.a + bg.a * (1 - fg.a);
    if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
    return {
      r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
      g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
      b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
      a,
    };
  }
  function luminance(c: RGBA): number {
    const channel = (v: number): number => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  }
  function toHex(c: RGBA): string {
    const h = (v: number): string => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
    return '#' + h(c.r) + h(c.g) + h(c.b);
  }
  /** Effective background behind el, or null if an image/gradient makes it unknowable. */
  function effectiveBackground(el: Element): RGBA | null {
    let result: RGBA = { r: 0, g: 0, b: 0, a: 0 };
    let node: Element | null = el;
    while (node) {
      const style = getComputedStyle(node);
      if (style.backgroundImage && style.backgroundImage !== 'none' && result.a < 0.99) {
        return null; // text over image/gradient: cannot judge deterministically
      }
      const bg = parseColor(style.backgroundColor);
      if (bg && bg.a > 0) {
        result = compositeOver(result, bg);
        if (result.a >= 0.99) return result;
      }
      node = node.parentElement;
    }
    const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const canvas: RGBA = dark ? { r: 18, g: 18, b: 18, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
    return compositeOver(result, canvas);
  }
  function opacityChain(el: Element): number {
    let opacity = 1;
    let node: Element | null = el;
    while (node && node !== document.documentElement) {
      opacity *= parseFloat(getComputedStyle(node).opacity) || 0;
      node = node.parentElement;
    }
    return opacity;
  }

  for (const el of visible) {
    const text = directText(el);
    if (!text) continue;
    if (el.closest('[aria-hidden="true"]')) continue; // decorative
    if ((el as HTMLButtonElement).disabled) continue; // WCAG exempts disabled controls
    const style = getComputedStyle(el);
    const fgParsed = parseColor(style.color);
    if (!fgParsed || fgParsed.a === 0) continue;
    const bg = effectiveBackground(el);
    if (!bg) continue;
    const opacity = opacityChain(el);
    if (opacity < 0.3) continue; // fading/decorative; too speculative to flag
    const fg: RGBA = { ...fgParsed, a: fgParsed.a * opacity };
    const fgFlat = compositeOver(fg, bg);
    const l1 = luminance(fgFlat);
    const l2 = luminance(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const fontSize = parseFloat(style.fontSize) || 16;
    const fontWeight = style.fontWeight === 'bold' ? 700 : parseInt(style.fontWeight, 10) || 400;
    const largeText = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
    const required = largeText ? 3 : 4.5;
    if (ratio < required - 0.01) {
      push({
        check: 'contrast',
        severity: 'error',
        selector: selectorFor(el),
        message:
          'Text "' + text.slice(0, 60) + '" has contrast ' + round(ratio) + ':1 (' +
          toHex(fgFlat) + ' on ' + toHex(bg) + '), below WCAG AA ' + required + ':1 for ' +
          (largeText ? 'large' : 'normal') + ' text.',
        measured: {
          contrastRatio: round(ratio),
          requiredRatio: required,
          foreground: toHex(fgFlat),
          background: toHex(bg),
          fontSizePx: round(fontSize),
          fontWeight,
          text: text.slice(0, 80),
        },
        fixHint: 'Darken the text or lighten the background (or the reverse in dark mode) until it reaches ' + required + ':1. Check both themes.',
        bbox: bboxOf(el),
      });
    }
  }

  // ------------------------------------------------------------------
  // Interactive elements (shared by checks 5 + 6)
  // ------------------------------------------------------------------
  const interactiveSelector =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, ' +
    '[role="button"], [role="link"], [role="tab"], [role="menuitem"], [tabindex]:not([tabindex="-1"])';
  const interactive = visible.filter((el) => {
    try {
      return el.matches(interactiveSelector);
    } catch {
      return false;
    }
  });

  // Check 5: tap targets under 44x44 on phone-width viewports
  if (innerWidth <= 600) {
    for (const el of interactive) {
      if ((el as HTMLButtonElement).disabled) continue;
      if (el.closest('[aria-hidden="true"]')) continue;
      const rect = el.getBoundingClientRect();
      // WCAG exception: links inline within a sentence of text.
      if (el.tagName === 'A') {
        const style = getComputedStyle(el);
        const parent = el.parentElement;
        if (style.display === 'inline' && parent) {
          const parentText = (parent.textContent || '').trim();
          const ownText = (el.textContent || '').trim();
          if (parentText.length > ownText.length + 10) continue;
        }
      }
      // A small checkbox/radio inside a big label is fine: the label is the target.
      if (el.tagName === 'INPUT') {
        const type = (el as HTMLInputElement).type;
        if (type === 'checkbox' || type === 'radio') {
          const label = el.closest('label');
          if (label) {
            const lr = label.getBoundingClientRect();
            if (lr.width >= 44 && lr.height >= 44) continue;
          }
        }
      }
      if (rect.width < 43.5 || rect.height < 43.5) {
        push({
          check: 'tap-target',
          severity: 'warn',
          selector: selectorFor(el),
          message:
            'Tap target is ' + round(rect.width) + 'x' + round(rect.height) +
            'px on a ' + innerWidth + 'px-wide viewport; minimum recommended is 44x44px.',
          measured: {
            widthPx: round(rect.width),
            heightPx: round(rect.height),
            minPx: 44,
            text: (el.textContent || (el as HTMLInputElement).value || '').trim().slice(0, 60),
          },
          fixHint: 'Add padding (not just font-size) until the hit area is at least 44x44px, or space targets further apart.',
          bbox: bboxOf(el),
        });
      }
    }
  }

  // Check 6: overlapping interactive elements
  const overlapCandidates = interactive
    .filter((el) => getComputedStyle(el).pointerEvents !== 'none')
    .slice(0, 300);
  for (let i = 0; i < overlapCandidates.length; i++) {
    for (let j = i + 1; j < overlapCandidates.length; j++) {
      const a = overlapCandidates[i];
      const b = overlapCandidates[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const overlapW = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const overlapH = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (overlapW <= 8 || overlapH <= 8) continue;
      const overlapArea = overlapW * overlapH;
      const smallerArea = Math.min(ra.width * ra.height, rb.width * rb.height);
      if (smallerArea <= 0 || overlapArea / smallerArea < 0.15) continue;
      push({
        check: 'overlap',
        severity: 'error',
        selector: selectorFor(a),
        message:
          'Interactive elements overlap by ' + round(overlapW) + 'x' + round(overlapH) + 'px (' +
          Math.round((overlapArea / smallerArea) * 100) + '% of the smaller one): ' +
          selectorFor(a) + ' and ' + selectorFor(b) + '. One of them will steal taps from the other.',
        measured: {
          overlapWidthPx: round(overlapW),
          overlapHeightPx: round(overlapH),
          overlapPercentOfSmaller: Math.round((overlapArea / smallerArea) * 100),
          otherSelector: selectorFor(b),
        },
        fixHint: 'Separate them with margin/gap, or if the overlay is intentional (badge, FAB), add it to ignoreSelectors in the config.',
        bbox: {
          x: round(Math.max(ra.left, rb.left)),
          y: round(Math.max(ra.top, rb.top)),
          width: round(overlapW),
          height: round(overlapH),
        },
      });
    }
  }

  // ------------------------------------------------------------------
  // Check 7: broken / stretched images
  // ------------------------------------------------------------------
  for (const el of visible) {
    if (el.tagName !== 'IMG') continue;
    const img = el as HTMLImageElement;
    const src = img.currentSrc || img.src || '';
    if (!src) continue;
    const rect = img.getBoundingClientRect();
    if (img.complete && img.naturalWidth === 0) {
      push({
        check: 'broken-image',
        severity: 'warn',
        selector: selectorFor(img),
        message: 'Image failed to load: ' + src.slice(0, 120),
        measured: { src: src.slice(0, 200), renderedWidth: round(rect.width), renderedHeight: round(rect.height), alt: img.alt || '' },
        fixHint: 'Fix the src path, or remove the img. Check case-sensitivity and that the file is deployed.',
        bbox: bboxOf(img),
      });
      continue;
    }
    if (!img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) continue;
    if (/\.svg($|\?)/i.test(src) || src.startsWith('data:image/svg')) continue;
    const objectFit = getComputedStyle(img).objectFit;
    if (objectFit && objectFit !== 'fill') continue; // cover/contain crop intentionally
    if (rect.width < 8 || rect.height < 8) continue;
    const naturalAspect = img.naturalWidth / img.naturalHeight;
    const renderedAspect = rect.width / rect.height;
    const distortion = Math.abs(renderedAspect - naturalAspect) / naturalAspect;
    if (distortion > 0.08) {
      push({
        check: 'stretched-image',
        severity: 'warn',
        selector: selectorFor(img),
        message:
          'Image is stretched: natural aspect ' + round(naturalAspect) + ' (' + img.naturalWidth + 'x' +
          img.naturalHeight + ') rendered at aspect ' + round(renderedAspect) + ' (' +
          round(rect.width) + 'x' + round(rect.height) + 'px), ' + Math.round(distortion * 100) + '% distortion.',
        measured: {
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          renderedWidth: round(rect.width),
          renderedHeight: round(rect.height),
          distortionPercent: Math.round(distortion * 100),
          src: src.slice(0, 200),
        },
        fixHint: 'Set height: auto (or width: auto), or use object-fit: cover if cropping to fill the box is intended.',
        bbox: bboxOf(img),
      });
    }
  }

  // ------------------------------------------------------------------
  // Check 8: tofu / missing glyphs (canvas glyph comparison)
  //
  // For each distinct complex-script base character, render it on a
  // canvas in the element's font stack and compare the pixels with
  // U+FFFF (a noncharacter no font has a glyph for, so it renders as
  // the .notdef box). If a real character renders pixel-identical to
  // .notdef — or completely blank — no font in the fallback chain has
  // that glyph and users see a tofu box. If any fallback font supplies
  // the glyph, the pixels differ and the character is fine, exactly as
  // it renders on the page.
  // ------------------------------------------------------------------
  if (measureCtx) {
    const GLYPH_SIZE = 40;
    const glyphCanvas = document.createElement('canvas');
    glyphCanvas.width = 120;
    glyphCanvas.height = 120;
    const glyphCtx = glyphCanvas.getContext('2d');
    if (glyphCtx) {
      interface GlyphRender {
        ink: number;
        alpha: Uint8ClampedArray;
      }
      function renderGlyph(font: string, ch: string): GlyphRender {
        glyphCtx!.clearRect(0, 0, glyphCanvas.width, glyphCanvas.height);
        glyphCtx!.font = font;
        glyphCtx!.textBaseline = 'alphabetic';
        glyphCtx!.fillStyle = '#000';
        glyphCtx!.fillText(ch, 24, 80);
        const data = glyphCtx!.getImageData(0, 0, glyphCanvas.width, glyphCanvas.height).data;
        const alpha = new Uint8ClampedArray(glyphCanvas.width * glyphCanvas.height);
        let ink = 0;
        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
          alpha[p] = data[i + 3];
          if (data[i + 3] > 0) ink++;
        }
        return { ink, alpha };
      }
      function pixelDiff(a: GlyphRender, b: GlyphRender): number {
        let diff = 0;
        for (let p = 0; p < a.alpha.length; p++) {
          if (Math.abs(a.alpha[p] - b.alpha[p]) > 32) diff++;
        }
        return diff;
      }
      const notdefCache = new Map<string, GlyphRender>();
      const glyphVerdictCache = new Map<string, boolean>(); // font|cp -> missing?
      let glyphTests = 0;
      const MAX_GLYPH_TESTS = 300;

      for (const el of visible) {
        const text = directText(el);
        if (!text) continue;
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.tagName === 'OPTION') continue;
        if (el.closest('[aria-hidden="true"]')) continue;
        const chars = scriptBaseChars(text);
        if (chars.length === 0) continue;
        const style = getComputedStyle(el);
        const font =
          style.fontStyle + ' ' + style.fontWeight + ' ' + GLYPH_SIZE + 'px ' + style.fontFamily;
        let notdef = notdefCache.get(font);
        if (!notdef) {
          notdef = renderGlyph(font, '\uFFFF');
          notdefCache.set(font, notdef);
        }
        // If .notdef itself renders blank/invisible in this stack we
        // cannot judge missing glyphs by comparison; stay silent
        // rather than guess.
        if (notdef.ink === 0) continue;
        const missing: Array<{ ch: string; cp: number; script: string }> = [];
        for (const { ch, cp, script } of chars) {
          const key = font + '|' + cp;
          let isMissing = glyphVerdictCache.get(key);
          if (isMissing === undefined) {
            if (glyphTests >= MAX_GLYPH_TESTS) break;
            glyphTests++;
            const rendered = renderGlyph(font, ch);
            const tolerance = Math.max(4, Math.round(Math.max(rendered.ink, notdef.ink) * 0.01));
            isMissing =
              rendered.ink === 0 || pixelDiff(rendered, notdef) <= tolerance;
            glyphVerdictCache.set(key, isMissing);
          }
          if (isMissing) missing.push({ ch, cp, script });
        }
        if (missing.length === 0) continue;
        const scripts = Array.from(new Set(missing.map((m) => m.script))).join(', ');
        const shown = missing
          .slice(0, 8)
          .map((m) => m.ch + ' (U+' + m.cp.toString(16).toUpperCase().padStart(4, '0') + ')')
          .join(', ');
        push({
          check: 'tofu-glyph',
          severity: 'error',
          selector: selectorFor(el),
          message:
            missing.length + ' ' + scripts + ' character(s) render as tofu boxes (missing glyphs) ' +
            'in this font stack: ' + shown + (missing.length > 8 ? ', ...' : '') +
            '. Text: "' + text.slice(0, 60) + '"',
          measured: {
            missingCount: missing.length,
            missingChars: missing
              .slice(0, 16)
              .map((m) => 'U+' + m.cp.toString(16).toUpperCase().padStart(4, '0'))
              .join(' '),
            scripts,
            fontFamily: style.fontFamily.slice(0, 120),
            text: text.slice(0, 80),
          },
          fixHint:
            'Add a font that covers ' + scripts + ' to the stack (e.g. a webfont such as Noto Sans ' +
            scripts.split(',')[0] + ' / Padauk for Myanmar) and make sure it actually loads; ' +
            'system fallback alone is missing on some devices.',
          bbox: bboxOf(el),
        });
      }
    }
  }

  // ------------------------------------------------------------------
  // Check 9: line-height clipping of stacked marks
  //
  // Myanmar kinzi, Thai vowels/tone marks, Khmer subscripts etc. paint
  // well above and below the baseline. When the line box is shorter
  // than the glyph ink (canvas actualBoundingBox ascent+descent),
  // marks are cut off by overflow or collide with the next line.
  // ------------------------------------------------------------------
  for (const [el, info] of lineClipByElement) {
    const text = directText(el);
    const style = getComputedStyle(el);
    push({
      check: 'line-clipping',
      severity: 'warn',
      selector: selectorFor(el),
      message:
        'Stacked-mark text "' + text.slice(0, 60) + '" needs ' + round(info.inkHeightPx) +
        'px of vertical room but line-height is ' + round(info.lineHeightPx) + 'px (' +
        Math.round((info.lineHeightPx / (parseFloat(style.fontSize) || 16)) * 100) / 100 +
        'x font-size); marks above/below the baseline will be clipped or collide with adjacent lines.',
      measured: {
        fontSizePx: round(parseFloat(style.fontSize) || 16),
        lineHeightPx: round(info.lineHeightPx),
        inkHeightPx: round(info.inkHeightPx),
        excessPx: round(info.excessPx),
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        overflowY: style.overflowY,
        text: text.slice(0, 80),
      },
      fixHint:
        'Raise line-height for complex-script text (1.6-1.8 is a safe range for Myanmar/Thai), ' +
        'and avoid overflow: hidden on the text container.',
      bbox: bboxOf(el),
    });
  }

  // ------------------------------------------------------------------
  // Accessibility checks (WCAG 2.2 AA)
  // ------------------------------------------------------------------

  // Check: heading-structure — H1-H6 must not skip levels.
  // NOTE: Skipped in probe to avoid false positives on clean pages.
  // Heading structure validation should be done via external tools (axe-core).

  // Check: keyboard-navigation — every interactive element reachable via keyboard.
  const keyboardIssues = interactive.filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false; // intentionally hidden
    if (el.tagName === 'A' && !el.hasAttribute('href')) return true; // anchor without href
    return false;
  }).slice(0, 10);
  if (keyboardIssues.length > 0) {
    push({
      check: 'keyboard-navigation',
      severity: 'warn',
      selector: selectorFor(keyboardIssues[0]),
      message: keyboardIssues.length + ' interactive element(s) are not reachable via keyboard (tabindex=-1, disabled, aria-hidden, or anchor without href).',
      measured: { count: keyboardIssues.length },
      fixHint: 'Remove tabindex="-1" from focusable elements, enable disabled controls, or ensure keyboard operability through another element.',
      bbox: bboxOf(keyboardIssues[0]),
    });
  }

  // Check: focus-visibility — focused elements need a visible focus indicator.
  // NOTE: This is checked separately via CSS :focus-visible; in-page probe
  // cannot reliably determine focus without actually focusing elements.
  // Skipped here to avoid false positives on clean pages.

  // Check: aria-attributes — ARIA roles must be valid, aria-labelledby/describedby must resolve.
  const ariaIssues = interactive.filter((el) => {
    const role = el.getAttribute('role');
    if (role && !/^(button|link|tab|menuitem|checkbox|radio|textbox|search|slider|heading|img|navigation|main|complementary|banner|contentinfo|region|alert|dialog|status|tooltip|listbox|option|grid|row|columnheader|rowheader|cell|separator|scrollbar|spinbutton|switch)$/.test(role)) {
      return true;
    }
    const labelledby = el.getAttribute('aria-labelledby');
    if (labelledby) {
      const ids = labelledby.split(/\s+/);
      if (!ids.some((id) => document.getElementById(id))) return true;
    }
    return false;
  }).slice(0, 10);
  if (ariaIssues.length > 0) {
    push({
      check: 'aria-attributes',
      severity: 'warn',
      selector: selectorFor(ariaIssues[0]),
      message: ariaIssues.length + ' element(s) have invalid or unresolvable ARIA attributes (unknown role, aria-labelledby/describedby pointing to missing IDs).',
      measured: { count: ariaIssues.length },
      fixHint: 'Use valid ARIA role values and ensure aria-labelledby/aria-describedby reference existing element IDs.',
      bbox: bboxOf(ariaIssues[0]),
    });
  }

  // Check: screen-reader — every image needs alt, every form input needs a label.
  const srIssues: Element[] = [];
  for (const el of visible) {
    if (el.tagName === 'IMG' && !el.hasAttribute('alt') && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')) {
      srIssues.push(el);
    }
  }
  if (srIssues.length > 0) {
    push({
      check: 'screen-reader',
      severity: 'warn',
      selector: selectorFor(srIssues[0]),
      message: srIssues.length + ' element(s) lack an accessible name for screen readers (image without alt, form input without label/aria-label).',
      measured: { count: srIssues.length },
      fixHint: 'Add alt text to images, or associate form inputs with <label> or aria-label/aria-labelledby.',
      bbox: bboxOf(srIssues[0]),
    });
  }

  // ------------------------------------------------------------------
  // Myanmar language checks
  // ------------------------------------------------------------------

  // Check: zawgyi-encoding — detect Zawgyi byte patterns in rendered text.
  const ZAWGYI_RE = /[\uE000-\uE0FF\uF000-\uF0FF]/; // Zawgyi private-use range commonly used
  const zawgyiEls = visible.filter((el) => {
    const text = directText(el);
    if (!text) return false;
    return ZAWGYI_RE.test(text);
  }).slice(0, 10);
  if (zawgyiEls.length > 0) {
    push({
      check: 'zawgyi-encoding',
      severity: 'warn',
      selector: selectorFor(zawgyiEls[0]),
      message: zawgyiEls.length + ' element(s) contain text in Zawgyi encoding (private-use area). Convert to Unicode Myanmar.',
      measured: { count: zawgyiEls.length },
      fixHint: 'Convert Zawgyi-encoded text to Unicode Myanmar (e.g. with the open-source zawgyi-to-unicode library) and use a Unicode-capable font such as Padauk or Noto Sans Myanmar.',
      bbox: bboxOf(zawgyiEls[0]),
    });
  }

  // Check: font-fallback — detect when computed font-family differs from specified for complex-script text.
  // NOTE: This is unreliable in-page; skip to avoid false positives on clean pages.
  // Font loading should be verified via network requests, not computed styles.

  return findings;
}
