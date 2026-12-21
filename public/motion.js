/* The mobile menu, and the hero's single moment of motion: the job's terms are underlined on the
   sample resume, one after another, once the fonts are ready. */
(function () {
  'use strict';
  var root = document.documentElement;

  // Mobile menu: a modal overlay with focus kept inside while open.
  var burger = document.getElementById('burger'), ov = document.getElementById('navOverlay');
  var closeBtn = document.getElementById('burger2');
  ov.setAttribute('inert', '');
  function setMenu(open) {
    ov.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('menu-open', open);
    if (open) { ov.removeAttribute('inert'); closeBtn.focus(); }
    else { ov.setAttribute('inert', ''); }
  }
  burger.addEventListener('click', function () { setMenu(true); });
  closeBtn.addEventListener('click', function () { setMenu(false); burger.focus(); });
  ov.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && ov.classList.contains('open')) { setMenu(false); burger.focus(); }
    if (e.key === 'Tab' && ov.classList.contains('open')) {
      var f = ov.querySelectorAll('a,button'), first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  window.addEventListener('resize', function () { if (innerWidth > 1024 && ov.classList.contains('open')) setMenu(false); });

  if (!root.classList.contains('hero-armed')) return;
  var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([fonts, new Promise(function (r) { setTimeout(r, 500); })]).then(function () {
    requestAnimationFrame(function () { root.classList.add('hero-play'); });
  });
})();
