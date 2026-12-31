import type { StressScript } from './types';

/**
 * Script-stress renders (`--stress-scripts`, v1.4.0): pseudo-localization
 * with real complex scripts. Each visible text node is replaced by
 * Arabic (dir=rtl, lang=ar) or Devanagari/Hindi (lang=hi) sample words
 * cycled to roughly the original length, and html lang/dir are set to
 * match. The normal checks then measure what that script does to the
 * layout: tofu glyphs (no font coverage), line-height clipping of
 * stacked marks, bidi-overflow, text overflow in fixed boxes.
 *
 * Honest limits: the sample is a stress fixture, not a translation —
 * word lengths, shaping and line-breaking differ from real Arabic/Hindi
 * copy, and length is held near the original (combine with --expand in
 * a separate run for longer text; stress renders do not combine with
 * expand/font-scale/scenario passes). Security, console and
 * focus-visible checks run on the base render only.
 *
 * Serialized by Playwright into the page: fully self-contained.
 */
export function stressScriptText(kind: StressScript): number {
  const SAMPLES: Record<string, { lang: string; dir: string; words: string[] }> = {
    'arabic-rtl': {
      lang: 'ar',
      dir: 'rtl',
      words: [
        'مرحبا', 'بالعالم', 'التعليم', 'للجميع', 'دروس', 'مجانية',
        'ابدأ', 'التعلم', 'الآن', 'حسابك', 'الإعدادات', 'حفظ',
      ],
    },
    devanagari: {
      lang: 'hi',
      dir: 'ltr',
      words: [
        'नमस्ते', 'दुनिया', 'शिक्षा', 'सभी', 'के', 'लिए',
        'मुफ़्त', 'पाठ', 'शुरू', 'करें', 'कृपया', 'धन्यवाद',
      ],
    },
  };
  const sample = SAMPLES[kind] || SAMPLES['arabic-rtl'];
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'CODE', 'PRE']);
  let replaced = 0;

  function stress(raw: string): string {
    const leading = raw.match(/^\s*/)?.[0] || '';
    const trailing = raw.match(/\s*$/)?.[0] || '';
    const core = raw.slice(leading.length, raw.length - trailing.length || undefined);
    if (!core.trim()) return raw;
    // Keep numbers/punctuation-only nodes (prices, counts) as they are:
    // they are not translated text and replacing them hides real layout.
    if (!/[A-Za-z\u00C0-\u024F]/.test(core)) return raw;
    const target = Math.max(core.length, sample.words[0].length);
    let out = '';
    let i = 0;
    while (out.length < target) {
      const word = sample.words[i % sample.words.length];
      i++;
      out += (out ? ' ' : '') + word;
    }
    return leading + out + trailing;
  }

  document.documentElement.setAttribute('lang', sample.lang);
  document.documentElement.setAttribute('dir', sample.dir);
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
    const after = stress(before);
    if (after !== before) {
      node.textContent = after;
      replaced++;
    }
  }
  for (const el of Array.from(document.querySelectorAll('input[placeholder], textarea[placeholder]'))) {
    const input = el as HTMLInputElement;
    const after = stress(input.placeholder);
    if (after !== input.placeholder) {
      input.placeholder = after;
      replaced++;
    }
  }
  return replaced;
}
