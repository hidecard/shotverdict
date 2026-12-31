import type { RawFinding } from './types';

/**
 * Reduced-motion check (issue #10, v1.5.0): extra renders with
 * `prefers-reduced-motion: reduce` emulated at the browser-context
 * level (before navigation, so CSS media queries AND load-time
 * `matchMedia` checks in page script see the preference — emulating
 * after load would false-flag JS that correctly gates on load).
 *
 * In that render this probe flags motion that still runs:
 *  - CSS animations and Web Animations (element.animate) that are
 *    running/pending with an effective duration over the threshold,
 *    via document.getAnimations();
 *  - CSS transitions that are running now, plus computed
 *    transition-duration over the threshold on visible elements
 *    (they will animate on hover/focus/state change even if idle at
 *    load);
 *  - `scroll-behavior: smooth` on the root element.
 *
 * Durations at or under REDUCED_MOTION_MAX_MS are treated as
 * effectively instant — the common
 * `@media (prefers-reduced-motion: reduce) { animation-duration:
 * 0.01ms !important; transition-duration: 0.01ms !important; }`
 * reset therefore passes.
 *
 * Honest limits: requestAnimationFrame-driven motion (canvas,
 * GSAP-style tickers), SMIL, animated images (GIF/WebP) and video
 * autoplay are not visible to getAnimations()/computed style and are
 * not judged. Animations inside iframes/shadow DOM are not reached.
 */

/** Motion at or under this many ms counts as effectively instant. */
export const REDUCED_MOTION_MAX_MS = 50;

/** Cap on reduced-motion findings per render. */
export const REDUCED_MOTION_MAX_FINDINGS = 25;

export interface MotionProbeOptions {
  ignoreSelectors: string[];
  /** Duration threshold in ms; defaults to REDUCED_MOTION_MAX_MS. */
  maxMs?: number;
}

/**
 * In-page probe; serialized by Playwright, so fully self-contained.
 * The runner verifies the emulation actually applied
 * (matchMedia reduce) before trusting a clean result from this.
 */
export function reducedMotionProbe(options: MotionProbeOptions): RawFinding[] {
  const findings: RawFinding[] = [];
  const maxMs =
    typeof options.maxMs === 'number' && options.maxMs >= 0 ? options.maxMs : 50;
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

  function isRendered(el: Element): boolean {
    let node: Element | null = el;
    while (node && node !== document.documentElement) {
      const style = getComputedStyle(node);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.visibility === 'collapse'
      ) {
        return false;
      }
      node = node.parentElement;
    }
    return true;
  }

  function round(n: number): number {
    return Math.round(n * 10) / 10;
  }

  const seen = new Set<string>();
  function push(
    el: Element,
    kind: string,
    name: string,
    durationMs: number,
    iterations: number | string,
    pseudo: string
  ): void {
    if (findings.length >= 25) return;
    const selector = selectorFor(el) + (pseudo || '');
    const key = selector + '|' + kind + '|' + name;
    if (seen.has(key)) return;
    seen.add(key);
    const infinite = iterations === 'infinite';
    findings.push({
      check: 'reduced-motion',
      severity: 'warn',
      selector,
      message:
        kind === 'scroll-behavior'
          ? 'scroll-behavior: smooth is still active under prefers-reduced-motion: reduce; ' +
            'programmatic/anchor scrolling will animate for users who asked for reduced motion.'
          : `${kind} "${name}" still runs under prefers-reduced-motion: reduce ` +
            `(${round(durationMs)}ms${infinite ? ', infinite iterations' : iterations !== 1 && iterations !== '' ? `, ${iterations} iterations` : ''}). ` +
            'Users who set reduced motion (vestibular disorders, migraine) still get this motion.',
      measured: {
        kind,
        name,
        durationMs: kind === 'scroll-behavior' ? 'n/a' : round(durationMs),
        iterations: infinite ? 'infinite' : Number(iterations) || 1,
        thresholdMs: maxMs,
        mediaQuery: '(prefers-reduced-motion: reduce)',
      },
      fixHint:
        'Gate the motion behind @media (prefers-reduced-motion: no-preference), or add a ' +
        '@media (prefers-reduced-motion: reduce) rule that removes/shortens it ' +
        '(animation: none / transition-duration: 0.01ms; scroll-behavior: auto). ' +
        'For JS animation, check matchMedia("(prefers-reduced-motion: reduce)") before starting it.',
      confidence: 'high',
      source: 'rendered-dom',
    });
  }

  // 1) Running/pending animations + transitions (CSS and WAAPI).
  const transitionSeen = new Set<string>();
  let animations: Animation[] = [];
  try {
    animations = document.getAnimations();
  } catch {
    animations = [];
  }
  for (const animation of animations) {
    const effect = animation.effect as KeyframeEffect | null;
    const target = effect ? effect.target : null;
    if (!target || !(target instanceof Element)) continue;
    if (isIgnored(target) || !isRendered(target)) continue;
    const playState: string = animation.playState;
    if (playState !== 'running' && playState !== 'pending') continue;
    if (animation.playbackRate === 0) continue;
    let durationMs = 0;
    let iterations: number | string = 1;
    try {
      const timing = effect ? effect.getTiming() : null;
      if (timing) {
        durationMs = typeof timing.duration === 'number' ? timing.duration : 0;
        iterations =
          timing.iterations === Infinity ? 'infinite' : timing.iterations || 1;
      }
    } catch {
      /* timing unavailable; computed style below still judges CSS */
    }
    // Effective duration accounts for playback rate (2x = half as long).
    const effectiveMs =
      animation.playbackRate !== 0
        ? durationMs / Math.abs(animation.playbackRate)
        : durationMs;
    if (!(effectiveMs > maxMs)) continue;
    const pseudo = effect && effect.pseudoElement ? effect.pseudoElement : '';
    const cssAnimation = animation as CSSAnimation;
    const cssTransition = animation as CSSTransition;
    if (typeof cssTransition.transitionProperty === 'string' && cssTransition.transitionProperty) {
      transitionSeen.add(selectorFor(target) + '|' + cssTransition.transitionProperty);
      push(target, 'transition', cssTransition.transitionProperty, effectiveMs, iterations, pseudo);
    } else if (typeof cssAnimation.animationName === 'string' && cssAnimation.animationName) {
      push(target, 'animation', cssAnimation.animationName, effectiveMs, iterations, pseudo);
    } else {
      push(target, 'web-animation', 'element.animate()', effectiveMs, iterations, pseudo);
    }
  }

  // 2) Computed transition-duration on visible elements: idle at load,
  //    but hover/focus/state changes will still animate them.
  const elements = document.querySelectorAll('body *');
  for (const el of Array.from(elements)) {
    if (findings.length >= 25) break;
    if (isIgnored(el)) continue;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const properties = (style.transitionProperty || '').split(',').map((p) => p.trim());
    const durations = (style.transitionDuration || '')
      .split(',')
      .map((d) => parseFloat(d) * (d.trim().endsWith('ms') ? 1 : 1000));
    if (!properties.length || properties.every((p) => p === 'none' || p === '')) continue;
    let worst = 0;
    let worstProperty = '';
    properties.forEach((property, index) => {
      if (property === 'none' || property === '') return;
      const duration = durations[index % durations.length] || 0;
      if (duration > worst) {
        worst = duration;
        worstProperty = property;
      }
    });
    if (!(worst > maxMs)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) continue;
    if (transitionSeen.has(selectorFor(el) + '|' + worstProperty)) continue;
    push(el, 'transition', worstProperty, worst, 1, '');
  }

  // 3) Smooth scrolling on the root.
  const rootStyle = getComputedStyle(document.documentElement);
  if (rootStyle.scrollBehavior === 'smooth' && !isIgnored(document.documentElement)) {
    push(document.documentElement, 'scroll-behavior', 'smooth', 0, 1, '');
  }

  return findings;
}
