import type { RawFinding } from './types';

/**
 * Focus-visible check (issue #4): tab through the page's focusable
 * elements with real Tab key presses (so `:focus-visible` matches the
 * way it does for a keyboard user) and flag elements whose computed
 * outline / box-shadow does not visibly change when they receive
 * focus. A keyboard user who cannot see where focus is cannot use
 * the page, however good it looks with a mouse.
 *
 * The three functions below are serialized by Playwright and run
 * inside the page, so each must be fully self-contained. State lives
 * on `window.__shotverdictFocus` between the setup and teardown
 * calls; the runner drives the Tab presses in between.
 */

/** Cap on focusable elements checked per render. */
export const FOCUS_MAX_ELEMENTS = 50;

export interface FocusSetupOptions {
  ignoreSelectors: string[];
  maxElements: number;
}

export interface FocusSetupResult {
  /** Focusable candidates found (capped at maxElements). */
  candidates: number;
  /** True when more focusable elements exist than the cap allows. */
  truncated: boolean;
}

export interface FocusActiveResult {
  /** A candidate element currently has focus. */
  focusedCandidate: boolean;
  /** Candidates checked so far (including this one). */
  checked: number;
  /** Finding for the newly focused candidate, when it has no indicator. */
  finding?: RawFinding;
  /** Selector of the element that has focus now ('' for body/none). */
  activeSelector: string;
}

/**
 * Snapshot every candidate's unfocused outline/box-shadow and tag it
 * with an index. Must run before any Tab press: the baseline is what
 * the focused style is compared against.
 */
export function focusSetup(options: FocusSetupOptions): FocusSetupResult {
  const ignoreSelectors = (options.ignoreSelectors || []).filter((s) => {
    try {
      document.querySelector(s);
      return true;
    } catch {
      return false;
    }
  });
  const ignoreJoined = ignoreSelectors.join(',');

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
    // Screen-reader-only / skip-link shape (<=2px) is excluded: a skip
    // link is invisible until focused by design, and flagging its
    // unfocused state would be a false positive.
    if (rect.width <= 2 || rect.height <= 2) return false;
    let node: Element | null = el;
    while (node && node !== document.documentElement) {
      if (node.tagName === 'DETAILS' && !(node as HTMLDetailsElement).open) {
        const summary = node.querySelector(':scope > summary');
        if (!summary || !summary.contains(el)) return false;
      }
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
        return false;
      }
      node = node.parentElement;
    }
    return true;
  }

  interface FocusStyle {
    outlineStyle: string;
    outlineWidth: string;
    outlineColor: string;
    outlineOffset: string;
    boxShadow: string;
  }
  function styleOf(el: Element): FocusStyle {
    const s = getComputedStyle(el);
    return {
      outlineStyle: s.outlineStyle,
      outlineWidth: s.outlineWidth,
      outlineColor: s.outlineColor,
      outlineOffset: s.outlineOffset,
      boxShadow: s.boxShadow,
    };
  }

  const selector =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, ' +
    '[contenteditable]:not([contenteditable="false"]), ' +
    '[tabindex]:not([tabindex="-1"])';
  const all = document.body
    ? Array.from(document.body.querySelectorAll(selector)).filter(
        (el): el is HTMLElement => el instanceof HTMLElement
      )
    : [];
  const candidates = all.filter((el) => {
    if ((el as HTMLButtonElement).disabled) return false;
    if (el.closest('[aria-hidden="true"]')) return false;
    if (isIgnored(el)) return false;
    const tabindex = el.getAttribute('tabindex');
    if (tabindex !== null && parseInt(tabindex, 10) < 0) return false;
    return isVisible(el);
  });

  const capped = candidates.slice(0, options.maxElements);
  const entries = capped.map((el, index) => {
    el.setAttribute('data-shotverdict-focus', String(index));
    const rect = el.getBoundingClientRect();
    return {
      el,
      selector: selectorFor(el),
      baseline: styleOf(el),
      text: (
        el.textContent ||
        (el as HTMLInputElement).value ||
        el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') ||
        (el.id
          ? document.querySelector('label[for="' + CSS.escape(el.id) + '"]')?.textContent || ''
          : '') ||
        el.closest('label')?.textContent ||
        ''
      )
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 60),
      bbox: {
        x: Math.round(rect.x * 10) / 10,
        y: Math.round(rect.y * 10) / 10,
        width: Math.round(rect.width * 10) / 10,
        height: Math.round(rect.height * 10) / 10,
      },
      checked: false,
    };
  });

  const w = window as unknown as Record<string, unknown>;
  w.__shotverdictFocus = { entries, checkedCount: 0 };
  // Start tabbing from the top of the page, not from wherever a
  // previous interaction left focus.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  window.scrollTo(0, 0);
  return { candidates: entries.length, truncated: candidates.length > entries.length };
}

/**
 * Judge the element that has focus after one Tab press. Returns a
 * finding the first time a candidate is focused with no visible
 * outline/box-shadow change from its unfocused baseline.
 */
export function focusCheckActive(): FocusActiveResult {
  interface FocusStyle {
    outlineStyle: string;
    outlineWidth: string;
    outlineColor: string;
    outlineOffset: string;
    boxShadow: string;
  }
  interface Entry {
    el: HTMLElement;
    selector: string;
    baseline: FocusStyle;
    text: string;
    bbox: { x: number; y: number; width: number; height: number };
    checked: boolean;
  }
  const w = window as unknown as Record<string, unknown>;
  const state = w.__shotverdictFocus as { entries: Entry[]; checkedCount: number } | undefined;
  const active = document.activeElement;
  if (!state || !active || active === document.body || active === document.documentElement) {
    return { focusedCandidate: false, checked: state ? state.checkedCount : 0, activeSelector: '' };
  }
  const indexAttr = active.getAttribute('data-shotverdict-focus');
  if (indexAttr === null) {
    // Focus landed on something that is not a candidate (an iframe, a
    // positive-tabindex element past the cap, a widget that grabbed
    // focus). Not judged; the runner keeps tabbing.
    return {
      focusedCandidate: false,
      checked: state.checkedCount,
      activeSelector: active.tagName.toLowerCase(),
    };
  }
  const entry = state.entries[Number(indexAttr)];
  if (!entry || entry.checked) {
    return {
      focusedCandidate: true,
      checked: state.checkedCount,
      activeSelector: entry ? entry.selector : '',
    };
  }
  entry.checked = true;
  state.checkedCount += 1;

  const s = getComputedStyle(active);
  const focused: FocusStyle = {
    outlineStyle: s.outlineStyle,
    outlineWidth: s.outlineWidth,
    outlineColor: s.outlineColor,
    outlineOffset: s.outlineOffset,
    boxShadow: s.boxShadow,
  };
  const base = entry.baseline;

  function outlineVisible(style: FocusStyle): boolean {
    if (style.outlineStyle === 'none' || style.outlineStyle === 'hidden') return false;
    if (!(parseFloat(style.outlineWidth) >= 1)) return false;
    // A transparent outline paints nothing.
    if (/rgba\([^)]*,\s*0\s*\)$/.test(style.outlineColor.trim())) return false;
    if (style.outlineColor === 'transparent') return false;
    return true;
  }
  const outlineChanged =
    focused.outlineStyle !== base.outlineStyle ||
    focused.outlineWidth !== base.outlineWidth ||
    focused.outlineColor !== base.outlineColor ||
    focused.outlineOffset !== base.outlineOffset;
  const shadowChanged = focused.boxShadow !== base.boxShadow && focused.boxShadow !== 'none';
  const hasIndicator = (outlineChanged && outlineVisible(focused)) || shadowChanged;

  if (hasIndicator) {
    return { focusedCandidate: true, checked: state.checkedCount, activeSelector: entry.selector };
  }
  const rect = active.getBoundingClientRect();
  return {
    focusedCandidate: true,
    checked: state.checkedCount,
    activeSelector: entry.selector,
    finding: {
      check: 'focus-visible',
      severity: 'warn',
      selector: entry.selector,
      message:
        'Focusable element' + (entry.text ? ' "' + entry.text + '"' : '') +
        ' shows no visible focus indicator: tabbing to it changes neither outline ' +
        '(' + focused.outlineStyle + ' ' + focused.outlineWidth + ' ' + focused.outlineColor + ') ' +
        'nor box-shadow (' + focused.boxShadow + '), so a keyboard user cannot see where focus is.',
      measured: {
        text: entry.text,
        focusOrder: state.checkedCount,
        outlineStyle: focused.outlineStyle,
        outlineWidth: focused.outlineWidth,
        outlineColor: focused.outlineColor,
        boxShadow: focused.boxShadow,
        unfocusedOutline: base.outlineStyle + ' ' + base.outlineWidth + ' ' + base.outlineColor,
        unfocusedBoxShadow: base.boxShadow,
      },
      fixHint:
        'Add a :focus-visible style with a visible outline or box-shadow, e.g. ' +
        ':focus-visible { outline: 3px solid currentColor; outline-offset: 2px; }. ' +
        'Do not remove the outline (outline: none) without a replacement indicator.',
      bbox: {
        x: Math.round(rect.x * 10) / 10,
        y: Math.round(rect.y * 10) / 10,
        width: Math.round(rect.width * 10) / 10,
        height: Math.round(rect.height * 10) / 10,
      },
    },
  };
}

/** Remove markers/state and return focus/scroll to neutral. */
export function focusTeardown(): void {
  document
    .querySelectorAll('[data-shotverdict-focus]')
    .forEach((n) => n.removeAttribute('data-shotverdict-focus'));
  const w = window as unknown as Record<string, unknown>;
  delete w.__shotverdictFocus;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  window.scrollTo(0, 0);
}
