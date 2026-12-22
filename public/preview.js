/* While the visitor fills in the form, the hero card shows THEIR inputs: their job title, the start of
   their job posting, a line from their resume, and job words that already appear in their resume.
   Everything is worked out here in the browser; nothing is sent until they press "Tailor my resume".
   With the form empty again, the sample animation (motion.js) comes back. */
(function () {
  'use strict';
  var m = document.getElementById('machine');
  if (!m) return;
  var $ = function (id) { return document.getElementById(id); };
  var title = $('fTitle'), job = $('fJob'), res = $('fResume');
  var you = m.querySelector('.m-you'), lines = m.querySelectorAll('.m-line'), scan = m.querySelector('.m-scan');
  var chips = m.querySelector('.m-chips'), footL = m.querySelector('.m-foot-l'), lbl = m.querySelector('.m-lbl');
  var ring = m.querySelector('.m-ring'), num = $('mNum'), tEl = $('mTitle'), atEl = $('mAt');
  var C = 2 * Math.PI * 50, SNIP = 160, MAX_CHIPS = 5, MIN_TEXT = 30;
  var JOB_READY = 200, RESUME_READY = 300; // the same minimums the form checks
  var defaults = { title: tEl.textContent, at: atEl.textContent, foot: footL.textContent, lbl: lbl ? lbl.textContent : '', aria: m.getAttribute('aria-label') };
  var STOP = new Set(('a an and or the to of in on for with by at as is are be been you your we our us will this that these those from it its their ' +
    'they them who what when where how all any can may must should have has had more other such per including include includes etc using use used ability able ' +
    'work working job jobs role team teams year years experience experienced strong excellent good great skills skill knowledge required requirements preferred ' +
    'plus within across new well also into over under about responsibilities responsible duties position candidate candidates apply applicants company ' +
    'please time full part day days week weekly hours hour per not but if so do does done one two three four five').split(' '));
  var live = false, last = '';

  function clean(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }
  function snippet(t) { t = clean(t); if (t.length <= SNIP) return t; var cut = t.slice(0, SNIP); return cut.slice(0, cut.lastIndexOf(' ')) + '…'; }
  /** A representative resume line: the first that reads like a bullet, not a name, contact or heading. */
  function resumeLine(t) {
    var rows = String(t || '').split(/\n+/).map(function (l) { return clean(l.replace(/^[\s•*\-–·]+/, '')); });
    var pick = rows.filter(function (l) { return l.length >= 35 && l.length <= 200 && l.indexOf('@') < 0 && l !== l.toUpperCase() && /[a-z]/.test(l); })[0];
    return snippet(pick || t);
  }
  function words(t) { return (t.match(/[a-z0-9][a-z0-9+#.\-]*/gi) || []).map(function (w) { return w.replace(/[.\-]+$/, ''); }); }
  function isTerm(w) { var l = w.toLowerCase(); return l.length >= 3 && !STOP.has(l) && !/^\d+$/.test(l); }
  /** Job words and two-word phrases that already appear in the resume, most frequent first. */
  function shared(jobText, resumeText) {
    var r = ' ' + resumeText.toLowerCase().replace(/\s+/g, ' ') + ' ';
    var w = words(jobText), counts = {}, show = {};
    function add(term) { var k = term.toLowerCase(); counts[k] = (counts[k] || 0) + 1; if (!show[k]) show[k] = term; }
    for (var i = 0; i < w.length; i++) {
      if (!isTerm(w[i])) continue;
      add(w[i]);
      if (i + 1 < w.length && isTerm(w[i + 1])) add(w[i] + ' ' + w[i + 1]);
    }
    var found = Object.keys(counts).filter(function (k) { return r.indexOf(' ' + k + ' ') >= 0 || r.indexOf(' ' + k + ',') >= 0 || r.indexOf(' ' + k + '.') >= 0; });
    found.sort(function (a, b) { return (b.indexOf(' ') >= 0) - (a.indexOf(' ') >= 0) || counts[b] - counts[a] || b.length - a.length; });
    var out = [];
    found.forEach(function (k) {
      if (out.length >= MAX_CHIPS) return;
      if (out.some(function (o) { return o.toLowerCase().indexOf(k) >= 0 || k.indexOf(o.toLowerCase()) >= 0; })) return;
      out.push(show[k]);
    });
    return out;
  }
  function setRing(v) { num.textContent = String(v); ring.style.strokeDashoffset = String(C * (1 - v / 100)); }

  function enter() {
    if (window.ShortlistMachine) window.ShortlistMachine.pause();
    lines.forEach(function (l) { l.style.display = 'none'; });
    scan.style.opacity = '0';
    you.hidden = false;
    m.classList.add('is-live');
    m.setAttribute('aria-label', 'A preview of your job title, job posting and resume. Nothing is sent until you press Tailor my resume.');
  }
  function leave() {
    you.hidden = true;
    m.classList.remove('is-live');
    tEl.textContent = defaults.title; atEl.textContent = defaults.at; footL.textContent = defaults.foot;
    if (lbl) lbl.textContent = defaults.lbl;
    m.setAttribute('aria-label', defaults.aria);
    chips.textContent = '';
    if (window.ShortlistMachine) window.ShortlistMachine.resume();
    else { // reduced motion: back to the sample's still, final state
      lines.forEach(function (l, i) { l.style.display = i === 0 ? 'grid' : 'none'; });
      setRing(83);
    }
  }
  function render(t, j, r) {
    tEl.textContent = t || 'your next job';
    atEl.textContent = '';
    var jEl = $('mJob'), rEl = $('mRes');
    jEl.textContent = j ? snippet(j) : 'Paste the job posting in the form.';
    jEl.classList.toggle('empty', !j);
    rEl.textContent = r ? resumeLine(r) : 'Add your resume: paste it, or upload a PDF or Word file.';
    rEl.classList.toggle('empty', !r);
    var found = j && r ? shared(j, r) : [];
    chips.textContent = '';
    found.forEach(function (f) { var c = document.createElement('span'); c.className = 'm-chip'; c.textContent = f; chips.appendChild(c); });
    footL.textContent = found.length ? 'Job words already in your resume' : j && r ? 'Few shared words yet: the rewrite uses the job’s wording where it’s true' : 'Job words in your resume will show here';
    var ready = (t ? 20 : 0) + (j.length >= JOB_READY ? 40 : j ? 20 : 0) + (r.length >= RESUME_READY ? 40 : r ? 20 : 0);
    setRing(ready);
    if (lbl) lbl.textContent = ready === 100 ? 'Ready to tailor' : 'Form filled in';
  }
  function update() {
    var t = clean(title.value), j = clean(job.value), r = res.value.trim();
    var key = t + '\u0001' + j.length + '\u0001' + r.length + '\u0001' + j.slice(0, 50) + r.slice(0, 50);
    if (key === last) return;
    last = key;
    var on = !!t || j.length >= MIN_TEXT || r.length >= MIN_TEXT;
    if (on !== live) { live = on; if (on) enter(); else leave(); }
    if (live) render(t, j, r);
  }
  var timer = null;
  function soon() { clearTimeout(timer); timer = setTimeout(update, 120); }
  [title, job, res].forEach(function (f) { f.addEventListener('input', soon); });
  // The example button, uploads and saved sessions fill the fields from code, without input events.
  setInterval(function () { if (!document.hidden) update(); }, 800);
  update();
})();
