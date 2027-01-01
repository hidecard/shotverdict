(function () {
  'use strict';
  var isMM = document.documentElement.lang === 'my';
  var strings = isMM
    ? { copy: 'ကူးယူရန်', copied: 'ကူးပြီးပါပြီ', copyLabel: 'Code block ကို ကူးယူရန်' }
    : { copy: 'Copy', copied: 'Copied', copyLabel: 'Copy code block' };
  // Mobile menu: one nav per page, in the page's own language.
  var menuBtn = document.getElementById('menu-btn');
  var mobileNav = document.getElementById('mobile-nav');
  function closeMenu() {
    if (mobileNav) mobileNav.classList.remove('open');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
  }
  if (menuBtn && mobileNav) {
    menuBtn.addEventListener('click', function () {
      var open = mobileNav.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    mobileNav.addEventListener('click', function (e) {
      if (e.target.closest('a')) closeMenu();
    });
  }
  // Remember the chosen language for the legacy ?lang= redirect.
  document.querySelectorAll('.lang-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      try {
        localStorage.setItem('shotverdict-lang',
          btn.getAttribute('hreflang') === 'my' ? 'mm' : 'en');
      } catch (e) { /* localStorage unavailable */ }
    });
  });
  // Copy buttons on every code block, labelled in the page language.
  document.querySelectorAll('pre').forEach(function (pre) {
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
        navigator.clipboard.writeText(text).then(done, fallback);
      } else { fallback(); }
      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); } catch (e) { /* unavailable */ }
        document.body.removeChild(ta);
        done();
      }
    });
    bar.appendChild(label);
    bar.appendChild(copy);
    wrap.appendChild(bar);
    wrap.appendChild(pre);
  });
})();
