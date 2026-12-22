/* Motion for the landing page, in plain JS with the Web Animations API:
   - the hero's rewrite machine (one orchestrated, looping sequence, only while on screen and the tab is visible),
   - the "How it works" scroll story (the step in view lights up; the sticky visual follows),
   - appear: hero pieces and section contents fade in while rising, in turn; small tags tilt into place,
   - a magnetic pull on the main buttons, smooth FAQ answers,
   - and the mobile menu.
   With reduced motion everything is shown in its final state and nothing moves. */
(function () {
  'use strict';
  var root = document.documentElement;
  var MOTION = root.classList.contains('motion-on');
  var T = { fast: 160, base: 320, slow: 620, word: 55, hold: 3200, gap: 700 };
  var EASE = 'cubic-bezier(.16,1,.3,1)';
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  /* ---------- mobile menu: a modal overlay with focus kept inside while open ---------- */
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

  /* ---------- FAQ: answers open and close smoothly ---------- */
  document.querySelectorAll('.faq details').forEach(function (d) {
    var sum = d.querySelector('summary'), body = d.querySelector('p');
    sum.addEventListener('click', function (e) {
      if (!MOTION || !body.animate) return;
      e.preventDefault();
      if (d.open) {
        body.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px)' }], { duration: T.fast, easing: 'ease-in' })
          .finished.then(function () { d.open = false; });
      } else {
        d.open = true;
        body.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: T.base, easing: EASE });
      }
    });
  });

  if (!MOTION || !Element.prototype.animate) return;

  /* ---------- magnetic primary buttons (fine pointers only) ---------- */
  if (window.matchMedia('(pointer: fine)').matches) {
    document.querySelectorAll('.send, .top-right .btn-white').forEach(function (el) {
      el.classList.add('magnetic');
      var PULL = 6;
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        var x = ((e.clientX - r.left) / r.width - 0.5) * 2 * PULL, y = ((e.clientY - r.top) / r.height - 0.5) * 2 * PULL;
        el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      });
      el.addEventListener('pointerleave', function () { el.style.transform = ''; });
    });
  }

  /* ---------- appear: fade in while rising, one after another (on load for the hero, on scroll below) ----------
     Distances and timing follow the reference the owner chose: 30px over ~0.8s for text and cards, a longer
     rise for the hero card, and the small tags tilting into place with a little overshoot. */
  var STAGGER = 80, HERO_START = 120;
  function mark(el, kind, delay) {
    if (!el || el.hasAttribute('data-appear')) return;
    el.setAttribute('data-appear', kind || '');
    el.style.setProperty('--appear-delay', (delay || 0) + 'ms');
  }
  // Hero, in reading order.
  var heroSeq = ['.hero h1', '.hero .subtitle', '.composer-shell', '.below-tool', '.trust'];
  heroSeq.forEach(function (sel, i) { mark(document.querySelector(sel), '', HERO_START + i * STAGGER); });
  mark(document.querySelector('.machine'), 'lift', HERO_START + 160);
  mark(document.querySelector('.m-score'), 'pop', HERO_START + 620);
  mark(document.querySelector('.m-pill-a'), 'tag', HERO_START + 760);
  mark(document.querySelector('.m-pill-b'), 'tag', HERO_START + 860);
  // Let the hidden starting state paint first (and the fonts arrive), then play the sequence.
  void document.body.offsetHeight;
  var heroFonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  Promise.race([heroFonts, sleep(450)]).then(function () {
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      document.querySelectorAll('.section-one [data-appear]').forEach(function (el) { el.classList.add('in'); });
    }); });
  });
  // Sections below the fold: each group's children appear in turn as the group scrolls in.
  var groups = [
    ['.section-two .story-text', 'h2, .subcopy, .step'], ['.section-two .story', '.story-stage'],
    ['#ats', 'h2, .lead, .principles li'], ['#privacy', 'h2, .ticks li'], ['#faq', 'h2, details'], ['.foot', '.foot-in']
  ];
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.querySelectorAll('[data-appear]').forEach(function (el) { el.classList.add('in'); });
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    groups.forEach(function (g) {
      var box = document.querySelector(g[0]);
      if (!box) return;
      box.querySelectorAll(g[1]).forEach(function (el, i) { mark(el, '', Math.min(i, 6) * STAGGER); });
      io.observe(box);
    });
  }
  root.classList.add('appear-on');

  /* ---------- scroll story ---------- */
  var steps = document.querySelectorAll('.story .step'), stages = document.querySelectorAll('.story .stage');
  if ('IntersectionObserver' in window && steps.length) {
    root.classList.add('story-on');
    var show = function (n) {
      steps.forEach(function (s, i) { s.classList.toggle('on', i === n); });
      stages.forEach(function (s, i) { s.classList.toggle('on', i === n); });
    };
    show(0);
    var so = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) show(Number(e.target.dataset.step)); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    steps.forEach(function (s) { so.observe(s); });
  }

  /* ---------- the rewrite machine ---------- */
  var m = document.getElementById('machine');
  if (!m) return;
  var lines = m.querySelectorAll('.m-line'), chips = m.querySelector('.m-chips'), scan = m.querySelector('.m-scan');
  var ring = m.querySelector('.m-ring'), num = document.getElementById('mNum'), score = m.querySelector('.m-score');
  var C = 2 * Math.PI * 50, FROM = 46, TO = 83, current = FROM;
  var run = 0, visible = false, playing = false, paused = false;

  function setScore(v) {
    current = v;
    num.textContent = String(Math.round(v));
    ring.style.strokeDashoffset = String(C * (1 - v / 100));
  }
  function countTo(v, ms) {
    var start = current, t0 = performance.now(), id = run;
    return new Promise(function (res) {
      (function frame(t) {
        if (id !== run) return res();
        var k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
        setScore(start + (v - start) * e);
        if (k < 1) requestAnimationFrame(frame); else res();
      })(t0);
    });
  }
  function resetLine(line) {
    var before = line.querySelector('.m-before');
    before.classList.remove('struck');
    line.querySelectorAll('.w').forEach(function (w) { w.getAnimations().forEach(function (a) { a.cancel(); }); w.style.opacity = '0'; });
    line.querySelectorAll('.kw').forEach(function (k) { k.classList.remove('lit'); });
    line.querySelector('.m-after .m-tag').style.opacity = '0';
  }

  async function playLine(line, step, id) {
    lines.forEach(function (l) { l.style.display = l === line ? 'grid' : 'none'; });
    resetLine(line);
    chips.textContent = '';
    var before = line.querySelector('.m-before');
    // 1. scan the old line
    var r = before.getBoundingClientRect(), sr = m.querySelector('.m-stage').getBoundingClientRect();
    scan.style.top = (r.top - sr.top) + 'px';
    await scan.animate([{ opacity: 0, transform: 'translateX(0)' }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 }, { opacity: 0, transform: 'translateX(' + (r.width - 40) + 'px)' }],
      { duration: 900, easing: 'ease-in-out' }).finished;
    if (id !== run) return;
    // 2. strike it out
    before.classList.add('struck');
    await sleep(T.base);
    // 3. write the new line word by word
    var tag = line.querySelector('.m-after .m-tag');
    tag.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T.base, fill: 'forwards' });
    var words = line.querySelectorAll('.w');
    for (var i = 0; i < words.length; i++) {
      if (id !== run) return;
      words[i].animate([{ opacity: 0, transform: 'translateY(6px)', filter: 'blur(3px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: T.base, easing: EASE, fill: 'forwards' });
      await sleep(T.word);
    }
    await sleep(T.base);
    // 4. each job term lights up, drops into the chip row, then flies into the ring
    var kws = line.querySelectorAll('.kw');
    for (var k = 0; k < kws.length; k++) {
      if (id !== run) return;
      kws[k].classList.add('lit');
      var chip = document.createElement('span');
      chip.className = 'm-chip'; chip.textContent = kws[k].textContent;
      chips.appendChild(chip);
      chip.animate([{ opacity: 0, transform: 'translateY(8px) scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: T.base, easing: EASE });
      await sleep(T.slow);
      var cr = chip.getBoundingClientRect(), rr = score.getBoundingClientRect();
      var dx = rr.left + rr.width / 2 - (cr.left + cr.width / 2), dy = rr.top + rr.height / 2 - (cr.top + cr.height / 2);
      var fly = chip.cloneNode(true);
      fly.style.cssText = 'position:fixed;left:' + cr.left + 'px;top:' + cr.top + 'px;margin:0;z-index:5;pointer-events:none';
      document.body.appendChild(fly);
      chip.style.visibility = 'hidden';
      var target = Math.min(TO, current + step);
      await fly.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.4)', opacity: 0 }], { duration: 700, easing: 'cubic-bezier(.5,0,.2,1)' }).finished;
      fly.remove(); chip.style.visibility = '';
      if (id !== run) return;
      score.classList.remove('pulse'); void score.offsetWidth; score.classList.add('pulse');
      await countTo(target, 520);
    }
  }

  async function loop() {
    if (playing) return;
    playing = true;
    var id = ++run;
    setScore(FROM);
    var stepPerKw = (TO - FROM) / 4; // two lines with two terms each
    while (id === run && visible && !paused && !document.hidden) {
      for (var i = 0; i < lines.length && id === run; i++) {
        await playLine(lines[i], stepPerKw, id);
        await sleep(T.hold);
      }
      if (id === run) { await sleep(T.gap); setScore(FROM); }
    }
    if (id === run) playing = false; // an older, cancelled loop must not clear a newer one's flag
  }
  function stop() { run++; playing = false; }

  // Final state until the first play (and for anyone who never scrolls back up).
  lines.forEach(function (l, i) { l.style.display = i === 0 ? 'grid' : 'none'; });
  lines[0].querySelector('.m-before').classList.add('struck');
  lines[0].querySelectorAll('.kw').forEach(function (k) { k.classList.add('lit'); });
  setScore(TO);

  var mo = new IntersectionObserver(function (es) {
    visible = es[0].isIntersecting;
    if (visible && !paused) loop(); else stop();
  }, { threshold: 0.35 });
  mo.observe(m);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stop(); else if (visible && !paused) loop();
  });
  // preview.js shows the visitor's own inputs in this card while they fill in the form.
  window.ShortlistMachine = {
    pause: function () { paused = true; stop(); },
    resume: function () {
      paused = false;
      lines.forEach(function (l, i) { l.style.display = i === 0 ? 'grid' : 'none'; });
      if (visible) loop();
    }
  };
})();
