/**
 * Text-expansion (pseudo-localization) pass.
 *
 * This function is serialized by Playwright and run inside the page, so
 * it must be fully self-contained: no references to anything outside its
 * own body.
 *
 * Every visible text node is lengthened by roughly `percent` percent by
 * appending its own words cyclically (the final word may be truncated
 * to hit the target length). Deterministic: same page + same percent
 * always produces the same text. Structure, attributes and layout CSS
 * are untouched, so the normal checks then measure exactly what a
 * longer translation (German, Myanmar, ...) would do to the layout.
 *
 * Returns the number of text nodes expanded.
 */
export function expandText(percent: number): number {
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'CODE', 'PRE']);
  let expanded = 0;

  function lengthen(raw: string): string {
    const leading = raw.match(/^\s*/)?.[0] || '';
    const trailing = raw.match(/\s*$/)?.[0] || '';
    const core = raw.slice(leading.length, raw.length - trailing.length || undefined);
    if (!core) return raw;
    const target = Math.ceil(core.length * (1 + percent / 100));
    if (target <= core.length) return raw;
    const words = core.split(/\s+/).filter(Boolean);
    if (words.length === 0) return raw;
    let out = core;
    let i = 0;
    while (out.length < target) {
      const word = words[i % words.length];
      i++;
      const room = target - out.length;
      // ' ' + word, truncated to land exactly on the target length.
      out += (' ' + word).slice(0, room);
    }
    return leading + out + trailing;
  }

  if (!document.body) return 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node: Node): number {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      let el: Element | null = parent;
      while (el && el !== document.body) {
        if (SKIP_TAGS.has(el.tagName)) return NodeFilter.FILTER_REJECT;
        el = el.parentElement;
      }
      if (!(node.textContent || '').trim()) return NodeFilter.FILTER_REJECT;
      // Only text that is actually rendered: skip display:none /
      // visibility:hidden subtrees (menus that open later are not
      // part of the load-time layout anyway).
      const style = getComputedStyle(parent);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes: Text[] = [];
  let current: Node | null;
  while ((current = walker.nextNode())) nodes.push(current as Text);
  for (const node of nodes) {
    const before = node.textContent || '';
    const after = lengthen(before);
    if (after !== before) {
      node.textContent = after;
      expanded++;
    }
  }

  // Visible form text: placeholders and button values.
  for (const el of Array.from(document.querySelectorAll('input[placeholder], textarea[placeholder]'))) {
    const input = el as HTMLInputElement;
    const after = lengthen(input.placeholder);
    if (after !== input.placeholder) {
      input.placeholder = after;
      expanded++;
    }
  }
  for (const el of Array.from(
    document.querySelectorAll('input[type="button"], input[type="submit"], input[type="reset"]')
  )) {
    const input = el as HTMLInputElement;
    if (!input.value.trim()) continue;
    const after = lengthen(input.value);
    if (after !== input.value) {
      input.value = after;
      expanded++;
    }
  }
  return expanded;
}
