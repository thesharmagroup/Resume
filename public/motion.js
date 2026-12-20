/* Logo rays, mobile menu and the one-time entrance choreography (ported from the DeepThink design). */
(function () {
  'use strict';
  var root = document.documentElement;
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.querySelectorAll('.rays').forEach(function (g) {
    var NS = 'http://www.w3.org/2000/svg';
    for (var i = 0; i < 24; i++) {
      var a = -Math.PI / 2 + (i / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      var l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', (26 + c * 10.4).toFixed(2)); l.setAttribute('y1', (26 + s * 10.4).toFixed(2));
      l.setAttribute('x2', (26 + c * 22.6).toFixed(2)); l.setAttribute('y2', (26 + s * 22.6).toFixed(2));
      g.appendChild(l);
    }
  });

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

  var vid = document.getElementById('heroVideo');
  var saveData = navigator.connection && navigator.connection.saveData;
  if (vid && (RM || saveData)) { vid.removeAttribute('autoplay'); vid.pause(); }

  if (RM || !Element.prototype.animate) {
    root.classList.remove('entrance', 'entrance-s2');
    root.classList.add('hero-ready');
    return;
  }

  var REVEAL = 'cubic-bezier(0.16, 1, 0.3, 1)', LIFT = 'cubic-bezier(0.22, 1, 0.36, 1)';
  var D = innerWidth <= 680 ? 0.7 : 1;
  function $(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function timeline() {
    var list = [];
    return {
      add: function (el, kf, o) { if (el) list.push(el.animate(kf, Object.assign({ fill: 'both' }, o))); },
      lift: function (el, t, y, dur) {
        this.add(el, [{ opacity: 0, transform: 'translateY(' + y * D + 'px)' }, { opacity: 1, transform: 'none' }],
          { delay: t * 1000, duration: (dur || 0.5) * 1000, easing: LIFT });
      },
      lines: function (els, base, dur, step) {
        var self = this;
        els.forEach(function (l, i) {
          self.add(l, [{ opacity: 0, transform: 'translateY(108%)', offset: 0 }, { opacity: 1, transform: 'translateY(108%)', offset: 0.14 }, { opacity: 1, transform: 'translateY(0)', offset: 1 }],
            { delay: base + i * (step || 90), duration: dur || 950, easing: REVEAL });
        });
      },
      finish: function (after, cls) {
        setTimeout(function () {
          root.classList.remove(cls);
          list.forEach(function (a) { try { a.cancel(); } catch (e) { /* already finished */ } });
          if (cls === 'entrance') root.classList.add('hero-ready');
        }, after);
      }
    };
  }

  function runHero() {
    var s = document.querySelector('.section-one'), tl = timeline();
    tl.add(s.querySelector('.topbar .logo'), [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 600, easing: LIFT });
    $('.nav-links li', s).forEach(function (el, i) { tl.lift(el, 0.10 + i * 0.05, 10); });
    if (burger.offsetParent) tl.lift(burger, 0.16, 10);
    tl.lift(s.querySelector('.top-right .btn-white'), 0.26, 10);
    tl.lines($('h1 .hl-line', s), 200);
    tl.lift(s.querySelector('.subtitle'), 0.52, 14, 0.65);
    tl.add(s.querySelector('.composer-shell'), [{ opacity: 0, transform: 'translateY(' + 22 * D + 'px) scale(.985)' }, { opacity: 1, transform: 'none' }], { delay: 640, duration: 950, easing: REVEAL });
    tl.lift(s.querySelector('#fTitle'), 0.78, 10, 0.55);
    $('.controls [data-enter]', s).forEach(function (el, i) { tl.lift(el, 0.84 + i * 0.055, 10); });
    tl.add(s.querySelector('.composer-glow'), [{ clipPath: 'inset(0 40% 0 40%)', opacity: 0 }, { clipPath: 'inset(0 0% 0 0%)', opacity: 0.95 }], { delay: 940, duration: 800, easing: REVEAL });
    $('.brand', s).forEach(function (el, i) { tl.lift(el, 1.08 + i * 0.06, 12); });
    tl.finish(2000, 'entrance');
  }
  var fr = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([fr, new Promise(function (r) { setTimeout(r, 400); })]).then(runHero);

  var s2 = document.querySelector('.section-two');
  // Everything in this section is visible from the first frame: the motion only slides pieces the last
  // few pixels into place (no fading in), so nothing ever looks like it is still loading.
  function runS2() {
    var slide = function (el, delayMs, y) {
      if (!el) return;
      el.animate([{ transform: 'translateY(' + y * D + 'px)' }, { transform: 'none' }], { delay: delayMs, duration: 600, easing: REVEAL, fill: 'backwards' });
    };
    slide(s2.querySelector('h2'), 0, 14);
    slide(s2.querySelector('.panel'), 60, 18);
    $('.msg', s2).forEach(function (el, i) {
      el.animate([{ transform: 'translateX(' + (el.classList.contains('user') ? 14 : -14) + 'px)' }, { transform: 'none' }],
        { delay: 120 + i * 50, duration: 500, easing: REVEAL, fill: 'backwards' });
    });
    slide(s2.querySelector('.inputbar'), 320, 10);
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); runS2(); }
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0 }); // play as it comes into view
    io.observe(s2);
  } else { runS2(); }
})();
