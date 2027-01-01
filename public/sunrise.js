/* Sunrise motion: the menu changes tone once the orange first screen scrolls away, tilted cards drift
   at their own speed while scrolling (and lean toward the pointer on the first screen), and section
   headings fill in word by word as they come up. All of it stays off when the visitor asks for less motion. */
(function () {
  var root = document.documentElement;
  var topbar = document.getElementById('topbar');
  var hero = document.querySelector('.sr-hero') || document.querySelector('.section-one');
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* menu tone: white on the orange first screen, dark on the light panels below */
  if (topbar && hero && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      topbar.classList.toggle('on-light', !es[0].isIntersecting);
    }, { rootMargin: '-72px 0px 0px 0px', threshold: 0 }).observe(hero);
    // the orange closing card is dark too: turn the menu white again while it sits under the menu
    var cta = document.querySelector('.s-cta');
    var ats = document.getElementById('ats');
    var under = function () {
      var y = 40, dark = false;
      [cta, ats].forEach(function (el) { if (!el) return; var r = el.getBoundingClientRect(); if (r.top < y && r.bottom > y) dark = true; });
      if (dark) topbar.classList.remove('on-light');
      else if (hero.getBoundingClientRect().bottom < 72) topbar.classList.add('on-light');
    };
    window.addEventListener('scroll', under, { passive: true });
  }
  if (calm) return;

  /* How it works on wide screens: the card pins while you scroll and the steps take turns */
  var how = document.getElementById('how');
  var steps = how ? how.querySelectorAll('.step') : [], stages = how ? how.querySelectorAll('.stage') : [];
  var wide = matchMedia('(min-width: 1025px) and (min-height: 620px)');
  function setPin() { root.classList.toggle('story-pin', wide.matches && steps.length === 3); }
  setPin(); if (wide.addEventListener) wide.addEventListener('change', setPin);
  function storyFrame() {
    if (!root.classList.contains('story-pin')) return;
    var r = how.getBoundingClientRect(), span = r.height - innerHeight;
    var p = span > 0 ? Math.min(0.999, Math.max(0, -r.top / span)) : 0;
    var n = Math.floor(p * 3);
    for (var i = 0; i < 3; i++) { steps[i].classList.toggle('on', i === n); if (stages[i]) stages[i].classList.toggle('on', i === n); }
  }

  /* headings that fill in word by word */
  var heads = Array.prototype.slice.call(document.querySelectorAll('.sec-head h2, #how h2, #ats h2, #privacy h2, #faq h2, .s-cta h2'));
  heads.forEach(function (h) { h.classList.add('fill'); });
  root.classList.add('fill-on');

  /* drifting cards: data-par is how far (as a share of the scroll) each one moves */
  var par = Array.prototype.slice.call(document.querySelectorAll('[data-par]'));
  var tilt = { x: 0, y: 0 };

  function frame() {
    ticking = false;
    storyFrame();
    var vh = innerHeight;
    var atEnd = scrollY + vh >= document.documentElement.scrollHeight - 4; // the page can end before a heading reaches its spot
    heads.forEach(function (h) {
      var r = h.getBoundingClientRect();
      if (r.bottom < -50 || r.top > vh + 50) return;
      var words = h.querySelectorAll('.w>span');
      var p = atEnd ? 1 : Math.min(1, Math.max(0, (vh * 0.95 - r.top) / (vh * 0.35)));
      var n = words.length * p;
      for (var i = 0; i < words.length; i++) words[i].style.setProperty('--f', Math.max(0.22, Math.min(1, n - i + 0.6)).toFixed(3));
    });
    par.forEach(function (el) {
      var r = el.parentElement.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      var k = parseFloat(el.getAttribute('data-par')) || 0;
      var off = (r.top + r.height / 2 - vh / 2) * k;
      var t = el.hasAttribute('data-tilt') ? tilt : { x: 0, y: 0 };
      el.style.transform = 'translate3d(' + (t.x * 14).toFixed(1) + 'px,' + (off + t.y * 10).toFixed(1) + 'px,0)';
    });
  }
  var ticking = false;
  function ask() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask);
  if (hero && matchMedia('(pointer: fine)').matches) {
    hero.addEventListener('pointermove', function (e) {
      tilt.x = e.clientX / innerWidth - 0.5; tilt.y = e.clientY / innerHeight - 0.5; ask();
    }, { passive: true });
  }
  ask();
})();
