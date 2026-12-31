/**
 * False-clean guard.
 *
 * A page can "load" successfully yet not be the app at all: a proxy
 * block page, a captive-portal / intercept notice, a plain-text
 * gateway error. Those pages have almost no DOM, so every layout
 * check passes and the run reports a false "Clean".
 *
 * The guard is deliberately conservative — a render is marked
 * INCOMPLETE only when ALL THREE hold at once:
 *   - no <title> (empty document.title), AND
 *   - very few elements in the whole document, AND
 *   - only a tiny amount of visible text.
 * A normal small page (a landing page, a login form, even a one-line
 * notice with a title) fails at least one of these and is checked
 * normally. Fixtures: fixtures/block-page.html must trip the guard;
 * fixtures/clean-small.html must not.
 */

export interface PageShape {
  /** document.title, trimmed. */
  title: string;
  /** Total element count in the document (head included). */
  elementCount: number;
  /** Length of visible body text, whitespace collapsed. */
  textLength: number;
}

/**
 * At or below this many elements the page is barely a document.
 * Tuned tight (6, not 8): a minimal styled test page with no title
 * (html/head/2x meta/style/body/div = 7 elements, a few characters)
 * is a real page someone meant to check and must not false-trigger,
 * while plain block/intercept pages (html/head/meta/body/p = 5, or a
 * text/plain <pre> = 4) still trip it. Missing a styled block page
 * is the acceptable error; calling a real page INCOMPLETE is not.
 */
export const GUARD_MAX_ELEMENTS = 6;
/** At or below this many visible characters there is no real content. */
export const GUARD_MAX_TEXT_LENGTH = 60;

/**
 * Returns a human-readable INCOMPLETE reason when the loaded page
 * looks like a block/error/intercept page instead of the app, or
 * undefined when the page looks real enough to check.
 */
export function assessPageShape(shape: PageShape): string | undefined {
  if (shape.title.trim() !== '') return undefined;
  if (shape.elementCount > GUARD_MAX_ELEMENTS) return undefined;
  if (shape.textLength > GUARD_MAX_TEXT_LENGTH) return undefined;
  return (
    `Page looks like a block/error/intercept page, not the app ` +
    `(no <title>, only ${shape.elementCount} element(s), ` +
    `${shape.textLength} character(s) of visible text) — render not checked. ` +
    `Check the URL is reachable from this machine, any proxy (--proxy / ` +
    `HTTPS_PROXY) or access restriction in the way, then re-run.`
  );
}
