/* Home page motion that shows the product at work:
   - "Live example": three lines of the sample resume are rewritten one after another, with the job terms each
     line adds and the keyword match after it (scored the way the results page scores it). It plays only while
     it is on screen, the pause button stops it, and the step buttons jump to a line. With reduced motion it
     shows each line finished and never plays on its own.
   - "What you get" and "Who it's for": each card rises in once when it scrolls into view, and the feature
     cards then play their small preview.
   - The job-title box types a few example titles in its placeholder until the visitor uses it.
   The pure parts (LINES, scoreSteps, typeSteps) are on window.ShortlistDemo for the tests. */
(function (window, document) {
  'use strict';

  // Each "after" is copied from the sample's tailored resume, and "terms" are sample keywords the line adds.
  // tests/demo.test.mjs checks both against sample.js, so the example can't drift from the real sample.
  var LINES = [
    { part: 'Summary',
      before: 'Hard-working professional looking for a new opportunity to grow my skills.',
      after: 'Reporting and data professional with 2+ years turning sales and inventory data into weekly KPI reporting and Power BI dashboards.',
      terms: ['KPI reporting'] },
    { part: 'Experience',
      before: 'Made dashboards in Power BI for the sales team',
      after: 'Build and maintain [X] Power BI dashboards (data visualization) used by the sales team to track performance',
      terms: ['Data visualization'] },
    { part: 'Skills',
      before: 'Excel (pivot tables, VLOOKUP, macros), Power BI, SQL, Microsoft Office, teamwork, customer service',
      after: 'SQL, Power BI, Report automation, Advanced Excel, Pivot tables, Stakeholder management',
      terms: ['Report automation', 'Advanced Excel', 'Stakeholder management'] }
  ];

  function weight(k) { return k.importance === 'required' ? 2 : 1; }

  /** The keyword match before any line, then after each line: required terms count double, as on the results page. */
  function scoreSteps(keywords, lines) {
    var total = 0, have = 0, byTerm = {};
    (keywords || []).forEach(function (k) {
      total += weight(k);
      if (k.status === 'matched') have += weight(k);
      byTerm[k.term.toLowerCase()] = k;
    });
    if (!total) return [];
    var out = [Math.round((have / total) * 100)];
    lines.forEach(function (l) {
      l.terms.forEach(function (t) {
        var k = byTerm[t.toLowerCase()];
        if (k && k.status === 'added') have += weight(k);
      });
      out.push(Math.round((have / total) * 100));
    });
    return out;
  }

  /** The text after each key press when typing a word. */
  function typeSteps(word) {
    var out = [];
    for (var i = 1; i <= String(word || '').length; i++) out.push(word.slice(0, i));
    return out;
  }

  window.ShortlistDemo = { LINES: LINES, scoreSteps: scoreSteps, typeSteps: typeSteps };
  if (!document) return; // loaded by the tests

  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var sample = window.SHORTLIST_SAMPLE;
  var SCORES = scoreSteps(sample && sample.result ? sample.result.report.keywords : [], LINES);
  var EASE = 'cubic-bezier(.16,1,.3,1)';
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var span = function (cls, text) { var s = document.createElement('span'); s.className = cls; s.textContent = text; return s; };
  var canAnimate = function (el) { return !!(el && el.animate); };

  if (SCORES.length === LINES.length + 1) initExample();
  initFeatures();
  initTyping();

  /* ---------- Live example ---------- */
  function initExample() {
    var card = document.getElementById('demoCard');
    if (!card) return;
    var oldP = document.getElementById('dcOld'), newP = document.getElementById('dcNew');
    var chips = document.getElementById('dcChips'), part = document.getElementById('dcPart');
    var num = document.getElementById('dcNum'), ring = card.querySelector('.dc-ring'), box = card.querySelector('.dc-ringbox');
    var pauseBtn = document.getElementById('demoPause');
    var steps = Array.prototype.slice.call(document.querySelectorAll('#demoSteps .ds'));
    var C = 2 * Math.PI * 50, LINE_MS = 7800;
    var current = SCORES[0], run = 0, at = 0, visible = false, playing = false, bar = null;
    var paused = reduce || !canAnimate(card);

    function setScore(v) {
      current = v;
      num.textContent = String(Math.round(v));
      ring.style.strokeDashoffset = String(C * (1 - v / 100));
    }
    function countTo(v, ms, id) {
      var from = current, t0 = performance.now();
      return new Promise(function (res) {
        (function frame(t) {
          if (id !== run) return res();
          var k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
          setScore(from + (v - from) * e);
          if (k < 1) requestAnimationFrame(frame); else res();
        })(t0);
      });
    }
    function termFor(text, line) {
      for (var i = 0; i < line.terms.length; i++) if (line.terms[i].toLowerCase() === text.toLowerCase()) return line.terms[i];
      return text;
    }
    // The rewritten line as word spans, with each job term and the [X] kept whole.
    function build(line, into) {
      var target = into || newP;
      var esc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
      var re = new RegExp('(' + line.terms.map(esc).concat(['\\[X\\]']).join('|') + ')', 'i');
      target.textContent = '';
      line.after.split(re).forEach(function (piece, i) {
        if (!piece) return;
        if (i % 2 === 1) { target.appendChild(span(piece === '[X]' ? 'w fill' : 'w kw', piece)); return; }
        piece.split(/(\s+)/).forEach(function (p) {
          if (!p) return;
          target.appendChild(/^\s+$/.test(p) ? document.createTextNode(' ') : span('w', p));
        });
      });
    }
    function chipsUpTo(i) {
      chips.textContent = '';
      for (var j = 0; j <= i; j++) LINES[j].terms.forEach(function (t) { chips.appendChild(span('dc-chip', t)); });
    }
    function mark(i) {
      steps.forEach(function (s, j) {
        s.classList.toggle('on', j === i);
        if (j === i) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current');
      });
    }
    // Hidden copies of every version, laid over the live text, so each box is as tall as its longest version.
    function addSizers() {
      var fits = card.querySelectorAll('.dc-fit');
      if (fits.length < 3) return;
      var allChips = document.createElement('div');
      allChips.className = 'dc-chips dc-size';
      LINES.forEach(function (l) {
        var o = document.createElement('p');
        o.className = 'dc-old dc-size';
        o.appendChild(span('', l.before));
        fits[0].appendChild(o);
        var n = document.createElement('p');
        n.className = 'dc-new dc-size';
        build(l, n);
        n.querySelectorAll('.kw').forEach(function (k) { k.classList.add('lit'); });
        fits[1].appendChild(n);
        l.terms.forEach(function (t) { allChips.appendChild(span('dc-chip', t)); });
      });
      fits[2].appendChild(allChips);
    }
    function stopBar() { if (bar) { bar.cancel(); bar = null; } }
    // A line in its finished state: old text struck out, new text written, terms lit, score after it.
    function showLine(i) {
      at = i;
      mark(i);
      part.textContent = LINES[i].part;
      oldP.textContent = LINES[i].before;
      oldP.classList.add('struck');
      oldP.closest('.dc-row').classList.remove('scan');
      build(LINES[i]);
      newP.classList.remove('writing');
      newP.querySelectorAll('.kw, .fill').forEach(function (k) { k.classList.add('lit'); });
      chipsUpTo(i);
      setScore(SCORES[i + 1]);
    }

    async function playLine(i, id) {
      var line = LINES[i], t0 = performance.now();
      at = i;
      mark(i);
      part.textContent = line.part;
      oldP.textContent = line.before;
      oldP.classList.remove('struck');
      build(line);
      newP.classList.add('writing');
      chipsUpTo(i - 1);
      setScore(SCORES[i]);
      stopBar();
      var fillBar = steps[i] && steps[i].querySelector('.ds-bar i');
      if (fillBar) bar = fillBar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: LINE_MS, easing: 'linear', fill: 'forwards' });
      // 1. read the old line: a soft highlight passes over it
      var row = oldP.closest('.dc-row');
      row.classList.remove('scan'); void row.offsetWidth; row.classList.add('scan');
      await sleep(950); if (id !== run) return;
      // 2. strike it out
      oldP.classList.add('struck');
      await sleep(420); if (id !== run) return;
      // 3. write the new line word by word
      var words = newP.querySelectorAll('.w');
      for (var w = 0; w < words.length; w++) {
        if (id !== run) return;
        words[w].animate([{ opacity: 0, transform: 'translateY(6px)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
          { duration: 440, easing: EASE, fill: 'forwards' });
        await sleep(46);
      }
      await sleep(380); if (id !== run) return;
      // 4. each job term lights up, joins the chips, and moves the score
      var kws = newP.querySelectorAll('.kw'), from = SCORES[i], to = SCORES[i + 1];
      for (var q = 0; q < kws.length; q++) {
        if (id !== run) return;
        kws[q].classList.add('lit');
        var chip = span('dc-chip', termFor(kws[q].textContent, line));
        chips.appendChild(chip);
        chip.animate([{ opacity: 0, transform: 'translateY(6px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
        box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump');
        await countTo(q === kws.length - 1 ? to : from + ((to - from) * (q + 1)) / kws.length, 650, id);
        await sleep(220);
      }
      if (id !== run) return;
      // 5. the number left for the visitor to fill in
      var fill = newP.querySelector('.fill');
      if (fill) fill.classList.add('lit');
      await sleep(Math.max(900, LINE_MS - (performance.now() - t0)));
    }

    async function loop() {
      if (playing || paused || !visible || document.hidden) return;
      playing = true;
      var id = ++run;
      while (id === run) {
        await playLine(at, id);
        if (id !== run) break;
        at = (at + 1) % LINES.length;
        if (at === 0) await sleep(600);
      }
    }
    function stop() { run++; playing = false; stopBar(); }
    function freeze() { stop(); showLine(at); }

    addSizers();
    showLine(0);
    if (reduce || !canAnimate(card)) {
      if (pauseBtn) pauseBtn.hidden = true;
    } else if (pauseBtn) {
      pauseBtn.addEventListener('click', function () {
        paused = !paused;
        pauseBtn.setAttribute('aria-pressed', String(paused));
        if (paused) freeze(); else loop();
      });
    }
    steps.forEach(function (b, i) {
      b.addEventListener('click', function () {
        stop();
        at = i;
        if (paused) showLine(i); else loop();
      });
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        visible = es[0].isIntersecting;
        if (visible) loop(); else if (playing) freeze();
      }, { threshold: 0.35 }).observe(card);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (playing) freeze(); } else loop();
    });
  }

  /* ---------- What you get ---------- */
  function countUp(el) {
    var p = el.getAttribute('data-count').split(','), a = +p[0], b = +p[1];
    var delay = +(el.getAttribute('data-delay') || 300);
    if (reduce) { el.textContent = String(b); return; }
    el.textContent = String(a);
    setTimeout(function () {
      var t0 = performance.now();
      (function frame(t) {
        var k = Math.min(1, (t - t0) / 1400), e = 1 - Math.pow(1 - k, 3);
        el.textContent = String(Math.round(a + (b - a) * e));
        if (k < 1) requestAnimationFrame(frame);
      })(t0);
    }, delay);
  }
  function initFeatures() {
    var cards = Array.prototype.slice.call(document.querySelectorAll('.bento .bc, .who-grid .who-card'));
    if (!cards.length) return;
    var play = function (c) {
      if (c.classList.contains('play')) return;
      c.classList.add('play');
      c.querySelectorAll('[data-count]').forEach(countUp);
    };
    if (reduce || !('IntersectionObserver' in window)) { cards.forEach(play); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { play(e.target); io.unobserve(e.target); } });
    }, { threshold: 0.3 });
    cards.forEach(function (c) { io.observe(c); });
    // a soft light that follows the pointer across a card
    if (window.matchMedia('(pointer: fine)').matches) {
      cards.forEach(function (c) {
        if (!c.classList.contains('bc')) return;
        c.addEventListener('pointermove', function (e) {
          var r = c.getBoundingClientRect();
          c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
          c.style.setProperty('--my', (e.clientY - r.top) + 'px');
        });
      });
    }
  }

  /* ---------- Job title placeholder ---------- */
  function initTyping() {
    var input = document.getElementById('fTitle');
    if (!input || reduce) return;
    var BASE = 'Job title, e.g. ', FIXED = input.getAttribute('placeholder');
    var ROLES = ['Data Analyst', 'Pharmacy Assistant', 'Receptionist', 'Junior Web Developer', 'Retail Supervisor'];
    var run = 0, active = false, onScreen = true;
    var canRun = function () { return !input.value && document.activeElement !== input && !document.hidden && onScreen; };
    var show = function (role) { input.setAttribute('placeholder', BASE + role); };
    function stop() { run++; active = false; input.setAttribute('placeholder', FIXED); }
    async function go() {
      if (active || !canRun()) return;
      active = true;
      var id = ++run, r = 0;
      await sleep(2400);
      while (id === run) {
        var frames = typeSteps(ROLES[r]);
        for (var i = frames.length - 2; i >= -1; i--) {
          if (id !== run) return;
          if (!canRun()) return stop();
          show(i >= 0 ? frames[i] : '');
          await sleep(32);
        }
        r = (r + 1) % ROLES.length;
        frames = typeSteps(ROLES[r]);
        for (var j = 0; j < frames.length; j++) {
          if (id !== run) return;
          if (!canRun()) return stop();
          show(frames[j]);
          await sleep(70 + Math.round(Math.random() * 45));
        }
        await sleep(2100);
      }
    }
    input.addEventListener('focus', stop);
    input.addEventListener('input', stop);
    input.addEventListener('blur', function () { if (!input.value) go(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else go(); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        onScreen = es[0].isIntersecting;
        if (onScreen) go(); else if (active) stop();
      }).observe(input);
    } else go();
  }
})(window, typeof document === 'undefined' ? undefined : document);
