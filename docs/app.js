(function () {
  'use strict';

  var STRINGS = {
    en: {
      title: 'ShotVerdict — Visual QA for AI-built apps',
      description: 'ShotVerdict checks your web app on phone and desktop, in light and dark mode, and reports layout bugs with screenshots and fix hints. One command. No cloud, no API key.',
      menu: 'Menu',
      skip: 'Skip to content',
      copy: 'Copy',
      copied: 'Copied',
      copyLabel: 'Copy code block'
    },
    mm: {
      title: 'ShotVerdict — AI ဖြင့် ဆောက်ထားသော app များအတွက် Visual QA',
      description: 'ShotVerdict က သင့် web app ကို ဖုန်းနှင့် desktop၊ light နှင့် dark mode တို့မှာ စစ်ဆေးပြီး layout bug များကို screenshot နှင့် ပြင်ဆင်ရန် အကြံပြုချက်တို့နှင့်အတူ အစီရင်ခံပါတယ်။ Command တစ်ခုတည်းပါ။ Cloud မလို၊ API key မလိုပါ။',
      menu: 'မီနူး',
      skip: 'အကြောင်းအရာသို့ ကျော်သွားရန်',
      copy: 'ကူးယူရန်',
      copied: 'ကူးပြီးပါပြီ',
      copyLabel: 'Code block ကို ကူးယူရန်'
    }
  };

  function initialLang() {
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q === 'mm' || q === 'my') return 'mm';
      if (q === 'en') return 'en';
      var saved = localStorage.getItem('shotverdict-lang');
      if (saved === 'mm' || saved === 'en') return saved;
    } catch (e) { /* localStorage unavailable */ }
    return 'en';
  }

  var lang = initialLang();

  // Mobile menu (one nav per language; the button toggles the visible one)
  var menuBtn = document.getElementById('menu-btn');
  function visibleMobileNav() {
    return document.getElementById(lang === 'mm' ? 'mobile-nav-mm' : 'mobile-nav-en');
  }
  function closeMenu() {
    document.querySelectorAll('.mobile-nav').forEach(function (nav) {
      nav.classList.remove('open');
    });
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
  }
  if (menuBtn) {
    menuBtn.addEventListener('click', function () {
      var nav = visibleMobileNav();
      if (!nav) return;
      var open = nav.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  document.querySelectorAll('.mobile-nav').forEach(function (nav) {
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) closeMenu();
    });
  });

  // Copy buttons on every code block, labelled in the block's language
  document.querySelectorAll('pre').forEach(function (pre) {
    var panel = pre.closest('[data-lang-panel]');
    var blockLang = panel && panel.getAttribute('data-lang-panel') === 'mm' ? 'mm' : 'en';
    var strings = STRINGS[blockLang];
    var wrap = document.createElement('div');
    wrap.className = 'codewrap';
    pre.parentNode.insertBefore(wrap, pre);
    var bar = document.createElement('div');
    bar.className = 'codebar';
    var label = document.createElement('span');
    label.className = 'lang';
    label.textContent = pre.getAttribute('data-lang') || 'code';
    var copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'copy-btn';
    copy.textContent = strings.copy;
    copy.setAttribute('aria-label', strings.copyLabel);
    copy.addEventListener('click', function () {
      var text = pre.innerText.replace(/\n$/, '');
      function done() {
        copy.textContent = strings.copied;
        setTimeout(function () { copy.textContent = strings.copy; }, 1800);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallback(); });
      } else {
        fallback();
      }
      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) { /* clipboard unavailable */ }
        document.body.removeChild(ta);
        done();
      }
    });
    bar.appendChild(label);
    bar.appendChild(copy);
    wrap.appendChild(bar);
    wrap.appendChild(pre);
  });

  // Anchors: links use the English id (e.g. #checks) in both languages.
  // Myanmar elements carry the same id with an "mm-" prefix, so resolve
  // against the visible language and scroll there.
  function targetFor(hash) {
    if (!hash || hash === '#') return null;
    var id = decodeURIComponent(hash.slice(1));
    if (lang === 'mm') {
      return document.getElementById('mm-' + id) || document.getElementById(id);
    }
    return document.getElementById(id);
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]');
    if (!a) return;
    var hash = a.getAttribute('href');
    var target = targetFor(hash);
    if (!target) return;
    e.preventDefault();
    closeMenu();
    history.pushState(null, '', hash);
    target.scrollIntoView();
    if (target.tabIndex < 0 || target.tagName === 'MAIN') {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
  });

  // Language switching
  function applyLang(next, updateUrl) {
    lang = next;
    var strings = STRINGS[lang];
    document.documentElement.setAttribute('data-lang', lang);
    document.documentElement.setAttribute('lang', lang === 'mm' ? 'my' : 'en');
    document.title = strings.title;
    var meta = document.getElementById('meta-desc');
    if (meta) meta.setAttribute('content', strings.description);
    document.querySelectorAll('[data-lang-panel]').forEach(function (panel) {
      panel.hidden = panel.getAttribute('data-lang-panel') !== lang;
    });
    document.querySelectorAll('.lang-btn').forEach(function (btn) {
      btn.setAttribute('aria-pressed',
        btn.getAttribute('data-set-lang') === lang ? 'true' : 'false');
    });
    if (menuBtn) menuBtn.textContent = strings.menu;
    var skip = document.getElementById('skip-link');
    if (skip) {
      skip.textContent = strings.skip;
      skip.setAttribute('href', lang === 'mm' ? '#main-mm' : '#main-en');
    }
    closeMenu();
    try { localStorage.setItem('shotverdict-lang', lang); } catch (e) { /* ignore */ }
    if (updateUrl) {
      var url = new URL(location.href);
      if (lang === 'mm') url.searchParams.set('lang', 'mm');
      else url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
  }
  document.querySelectorAll('.lang-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var next = btn.getAttribute('data-set-lang');
      if (next === lang) return;
      // Keep the reader in the same section across the switch.
      var hash = location.hash;
      applyLang(next, true);
      var target = targetFor(hash);
      if (target) target.scrollIntoView();
    });
  });

  applyLang(lang, false);
  // Arriving with #section + ?lang=mm: land on the Myanmar section.
  if (location.hash) {
    var initial = targetFor(location.hash);
    if (initial) initial.scrollIntoView();
  }

  // Highlight the current section in both sidebars (only one is visible)
  var sidebarLinks = [];
  document.querySelectorAll('.sidebar nav a').forEach(function (a) {
    sidebarLinks.push({ id: a.getAttribute('href').slice(1), el: a });
  });
  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var id = entry.target.id.replace(/^mm-/, '');
        sidebarLinks.forEach(function (link) {
          link.el.classList.toggle('active', link.id === id);
        });
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    document.querySelectorAll('main section[id]').forEach(function (s) {
      observer.observe(s);
    });
  }
})();
