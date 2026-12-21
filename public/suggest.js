/* "Suggest fixes": one request to /api/fixes for better wording of every line the Fix-it checklist flagged,
   plus an honest bullet for each requirement the resume only partly covers. Suggestions appear under the
   lines they fix, with "Use this" / "Dismiss"; gap bullets appear in "How your resume answers the job"
   with "Add to <job>". app.js calls init() once with the few things this needs from it.
   Everything is set with textContent: nothing from the model or the visitor is parsed as HTML. */
(function () {
  'use strict';
  var MAX_LINES = 20;
  var deps = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function button(cls, text, onClick) {
    var b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function norm(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }

  /** What to send: the checklist's flagged lines (not [X] blanks, which only the visitor can fill) and the gaps. */
  function collect(resume, report, jobTitle) {
    var seen = {}, lines = [];
    deps.F.check(resume, { jobTitle: jobTitle }).forEach(function (item) {
      if (item.id === 'blanks') return;
      item.lines.forEach(function (l) {
        if (seen[l.path] || lines.length >= MAX_LINES) return;
        seen[l.path] = true;
        lines.push({ path: l.path, text: l.text, issue: item.title });
      });
    });
    var coverage = (report.coverage || []).filter(function (c) { return c.strength !== 'strong'; })
      .map(function (c) { return { requirement: c.requirement, strength: c.strength, where: c.where }; });
    return { lines: lines, coverage: coverage };
  }

  /** The suggestion for a line, if it still applies (the line hasn't been changed since). */
  function lineSuggestion(path) {
    var f = deps.state.fixes;
    if (!f || (f.dismissed || {})[path]) return null;
    var s = f.lines.filter(function (x) { return x.path === path; })[0];
    if (!s) return null;
    return norm(deps.I.getField(deps.state.result.resume, path)) === norm(s.text) ? s : null;
  }

  /** Called by the checklist renderer for each flagged line button. */
  function decorateLine(row, path) {
    var s = lineSuggestion(path);
    if (!s) return;
    var box = el('div', 'fix-sugg');
    box.appendChild(el('span', 'fix-sugg-tag', 'Suggested'));
    box.appendChild(el('p', 'fix-sugg-text', s.better));
    if (s.why) box.appendChild(el('p', 'fix-sugg-why', s.why));
    var acts = el('div', 'fix-sugg-acts');
    acts.appendChild(button('btn-white sm', 'Use this', function () { useLine(path, s.better); }));
    acts.appendChild(button('btn-ghost sm', 'Dismiss', function () { dismissLine(path); }));
    box.appendChild(acts);
    row.appendChild(box);
  }

  function useLine(path, better) {
    deps.R.setField(deps.state.result.resume, path, better);
    deps.changed('Line replaced. Fill in any [X] with your real number before you download.');
  }
  function dismissLine(path) {
    var f = deps.state.fixes;
    f.dismissed = f.dismissed || {};
    f.dismissed[path] = true;
    deps.changed('');
  }

  /** Gap bullets, appended under the matching requirement in "How your resume answers the job". */
  function renderCoverage() {
    var list = deps.$('coverList');
    if (!list) return;
    list.querySelectorAll('.cov-sugg').forEach(function (n) { n.remove(); });
    var f = deps.state.fixes, r = deps.state.result && deps.state.result.resume;
    if (!f || !r) return;
    var items = list.children;
    (deps.state.result.report.coverage || []).forEach(function (c, i) {
      var s = f.coverage.filter(function (x) { return x.requirement === c.requirement; })[0];
      if (!s || !items[i]) return;
      var job = r.experience[s.role >= 0 ? s.role : 0];
      var added = (f.added || {})[c.requirement];
      var box = el('div', 'cov-sugg');
      box.appendChild(el('span', 'fix-sugg-tag', added ? 'Added to your resume' : 'Suggested bullet'));
      box.appendChild(el('p', 'fix-sugg-text', s.bullet));
      if (s.note) box.appendChild(el('p', 'fix-sugg-why', s.note));
      if (!added && job) {
        var acts = el('div', 'fix-sugg-acts');
        acts.appendChild(button('btn-white sm', 'Add to ' + (job.title || job.company || 'this job'), function () { addBullet(c.requirement, s); }));
        box.appendChild(acts);
      }
      items[i].querySelector('.c-body').appendChild(box);
    });
  }
  function addBullet(requirement, s) {
    var r = deps.state.result.resume, idx = s.role >= 0 && s.role < r.experience.length ? s.role : 0;
    if (!r.experience[idx]) return;
    r.experience[idx].bullets.push(s.bullet);
    var f = deps.state.fixes;
    f.added = f.added || {};
    f.added[requirement] = true;
    deps.changed('Bullet added to ' + (r.experience[idx].title || 'that job') + '. Check it’s true for you, and fill in any [X].');
  }

  /* ---------- the request ---------- */
  function setBusy(on) {
    var b = deps.$('fixBtn');
    b.disabled = on;
    b.textContent = on ? 'Writing suggestions…' : (deps.state.fixes ? 'Suggest again' : 'Suggest fixes');
    deps.$('covFixBtn').disabled = on;
  }
  function error(msg) {
    var e = deps.$('fixErr');
    e.textContent = msg || '';
    e.hidden = !msg;
  }

  async function run() {
    var st = deps.state;
    if (!st.result) return;
    error('');
    if (!st.jobText) { error('The job description for this resume wasn’t saved. Tailor the resume again, then ask for fixes.'); return; }
    var want = collect(st.result.resume, st.result.report, st.jobTitle);
    if (!want.lines.length && !want.coverage.length) { deps.$('fixStatus').textContent = 'Nothing to fix right now.'; return; }
    var token = '';
    if (deps.needsCheck()) {
      token = deps.token('fix');
      if (!token) { deps.askCheck('fix', run); return; }
    }
    deps.$('fixTsWrap').hidden = true;
    setBusy(true);
    deps.$('fixStatus').textContent = '';
    var data;
    try {
      if (deps.demo()) {
        await new Promise(function (r) { setTimeout(r, 1200); });
        data = JSON.parse(JSON.stringify(window.SHORTLIST_SAMPLE.fixes));
      } else {
        data = await deps.callApi({ title: st.jobTitle, job: st.jobText, resume: st.result.resume, lines: want.lines, coverage: want.coverage, website: deps.$('fWebsite').value, turnstile: token }, '/api/fixes');
      }
    } catch (err) {
      setBusy(false);
      deps.resetChecks();
      error((err && err.message) || 'We couldn’t write suggestions. Please try again.');
      return;
    }
    deps.resetChecks();
    st.fixes = { lines: data.lines || [], coverage: data.coverage || [], dismissed: {}, added: {} };
    setBusy(false);
    var n = st.fixes.lines.length, g = st.fixes.coverage.length;
    deps.changed(n || g ? 'Suggestions ready: ' + n + (n === 1 ? ' line' : ' lines') + (g ? ' and ' + g + (g === 1 ? ' gap' : ' gaps') : '') + '. Press “Use this” to apply one.' : 'No changes suggested: your flagged lines already read well.');
  }

  function init(d) {
    deps = d;
    deps.$('fixBtn').addEventListener('click', run);
    deps.$('covFixBtn').addEventListener('click', function () { run(); deps.$('fixBlock').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }
  function refresh() {
    if (!deps) return;
    setBusy(false);
    renderCoverage();
  }

  window.ShortlistSuggest = { init: init, run: run, decorateLine: decorateLine, refresh: refresh, collect: collect };
})();
