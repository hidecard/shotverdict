import type { RawFinding } from './types';

/**
 * Long-unbroken-string check (v2.5.0, `unbroken-overflow`).
 *
 * A long token with no spaces — a URL, an email address, a hash, a
 * German compound word, an unspaced Myanmar phrase — cannot wrap at
 * a space, so it clips differently from wrapped text: with the
 * default `overflow-wrap: normal` it spills out of (or is cut off
 * by) its container even when ordinary paragraphs fit. This probe
 * flags visible elements whose own text contains such a token
 * (>= 24 characters, no whitespace) AND whose content is wider
 * than the box in a way the user can see: clipped by
 * overflow hidden/clip, or extending past the viewport edge.
 * Intentionally scrollable (overflow auto/scroll) and ellipsized
 * (text-overflow: ellipsis) elements are left alone, as are
 * elements that already break the token (overflow-wrap:
 * break-word/anywhere, word-break: break-all — those measure as
 * fitting, so they never trigger).
 *
 * Runs in the page via page.evaluate, so it must stay
 * self-contained (no imports/closures at runtime).
 */
export function unbrokenProbe(options: { ignoreSelectors: string[] }): RawFinding[] {
  const findings: RawFinding[] = [];
  const ignoreSelectors = options.ignoreSelectors || [];
  const MIN_TOKEN = 24;
  const MAX_FINDINGS = 20;

  const selectorFor = (el: Element): string => {
    if (el.id) return '#' + el.id;
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && node.tagName !== 'BODY' && parts.length < 4) {
      let part = node.tagName.toLowerCase();
      const cls = Array.from(node.classList).slice(0, 2).join('.');
      if (cls) part += '.' + cls;
      const parent: Element | null = node.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter(
          (c) => c.tagName === node!.tagName
        );
        if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')';
      }
      parts.unshift(part);
      node = parent;
    }
    return parts.join(' > ');
  };

  const ignored = (el: Element): boolean =>
    ignoreSelectors.some((sel) => {
      try {
        return el.closest(sel) !== null;
      } catch {
        return false;
      }
    });

  const elements = Array.from(document.body ? document.body.querySelectorAll('*') : []);
  for (const el of elements) {
    if (findings.length >= MAX_FINDINGS) break;
    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA') {
      continue;
    }
    // Own text only: a parent wrapping a long token is reported at
    // the element that actually holds the text, not every ancestor.
    let ownText = '';
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3) ownText += child.textContent || '';
    }
    if (!ownText.trim()) continue;
    const token = ownText
      .split(/\s+/)
      .filter((t) => t.length >= MIN_TOKEN)
      .sort((a, b) => b.length - a.length)[0];
    if (!token) continue;
    if (ignored(el)) continue;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const overflowX = style.overflowX;
    if (overflowX === 'auto' || overflowX === 'scroll') continue;
    // Inside a deliberately scrollable ancestor (the classic
    // <pre> code block) the token can be scrolled to — not clipped.
    let scrollAncestor = el.parentElement;
    let inScrollable = false;
    while (scrollAncestor && scrollAncestor.tagName !== 'BODY') {
      const aOverflow = window.getComputedStyle(scrollAncestor).overflowX;
      if (aOverflow === 'auto' || aOverflow === 'scroll') { inScrollable = true; break; }
      scrollAncestor = scrollAncestor.parentElement;
    }
    if (inScrollable) continue;
    if (style.textOverflow === 'ellipsis' && overflowX !== 'visible') continue;
    const clientWidth = (el as HTMLElement).clientWidth;
    const scrollWidth = (el as HTMLElement).scrollWidth;
    if (scrollWidth <= clientWidth + 2) continue;
    // The token's content extends to rect.left + scrollWidth; it is
    // clipped when this element or an ancestor with overflow
    // hidden/clip cuts it off before that point (the common card
    // pattern: the card clips, the paragraph inside spills).
    const contentRight = rect.left + scrollWidth;
    let clipped = (overflowX === 'hidden' || overflowX === 'clip') && contentRight > rect.right + 2;
    let ancestor = el.parentElement;
    while (!clipped && ancestor && ancestor.tagName !== 'BODY') {
      const aStyle = window.getComputedStyle(ancestor);
      if (
        (aStyle.overflowX === 'hidden' || aStyle.overflowX === 'clip') &&
        ancestor.getBoundingClientRect().right < contentRight - 2
      ) {
        clipped = true;
      }
      ancestor = ancestor.parentElement;
    }
    const pastViewport = contentRight > window.innerWidth + 2;
    if (!clipped && !pastViewport) continue;
    const shown = token.length > 48 ? token.slice(0, 48) + '…' : token;
    findings.push({
      check: 'unbroken-overflow',
      severity: 'warn',
      selector: selectorFor(el),
      message:
        'Long unbroken string "' +
        shown +
        '" (' +
        token.length +
        ' characters, no spaces) does not fit its container (' +
        Math.round(scrollWidth) +
        'px of content in a ' +
        Math.round(clientWidth) +
        'px box) and is ' +
        (clipped ? 'clipped' : 'spilling past the viewport edge') +
        '. URLs, emails and unspaced phrases clip differently from wrapped text.',
      measured: {
        token: shown,
        tokenLength: token.length,
        contentWidthPx: Math.round(scrollWidth),
        containerWidthPx: Math.round(clientWidth),
        overflowX,
      },
      bbox: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      fixHint:
        'Let the token break: overflow-wrap: anywhere (or word-break: break-word) on this element, ' +
        'or allow it to scroll/ellipsize deliberately.',
      confidence: 'high',
      source: 'rendered-dom',
    });
  }
  return findings;
}
