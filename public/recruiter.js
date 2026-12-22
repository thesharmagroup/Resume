/* "Recruiter's 10-second read" in the match report: the original resume's keyword score with a plain verdict,
   a recruiter's first impression, the 3 red flags they'd notice in the first 10 seconds (each with its fix),
   and how a busy hiring manager skims each section of the new resume. Text only (no HTML is ever injected).
   Results saved before this feature have no recruiter read: the panel just stays hidden. */
(function (window) {
  'use strict';
  var LABEL = { read: 'Read', skim: 'Skimmed', skip: 'Skipped' };

  function verdict(score) {
    if (score >= 75) return { level: 'strong', text: 'Likely to get through an ATS' };
    if (score >= 50) return { level: 'good', text: 'Could pass an ATS, but likely skimmed' };
    return { level: 'stretch', text: 'Likely filtered out by an ATS' };
  }

  function view(data) {
    var rr = data && data.report && data.report.recruiter_read;
    if (!rr || typeof rr !== 'object') return null;
    var flags = (rr.red_flags || []).filter(function (f) { return f && f.flag; }).slice(0, 3)
      .map(function (f, i) { return { n: i + 1, flag: String(f.flag), fix: String(f.fix || '') }; });
    var skim = (rr.skim || []).filter(function (s) { return s && s.section && LABEL[s.verdict]; })
      .map(function (s) { return { section: String(s.section), verdict: s.verdict, label: LABEL[s.verdict], why: String(s.why || '') }; });
    if (!rr.first_impression && !flags.length && !skim.length) return null;
    var before = data.scores ? data.scores.before : 0, after = data.scores ? data.scores.after : 0;
    return { before: before, after: after, verdict: verdict(before), impression: String(rr.first_impression || ''), flags: flags, skim: skim };
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function render(data) {
    var box = document.getElementById('recruiterBlock');
    if (!box) return;
    var v = view(data);
    box.hidden = !v;
    if (!v) return;
    document.getElementById('rrBefore').textContent = v.before + '/100';
    var vd = document.getElementById('rrVerdict');
    vd.textContent = v.verdict.text;
    vd.className = 'rr-verdict v-' + v.verdict.level;
    document.getElementById('rrAfter').textContent = 'Your tailored resume: ' + v.after + '/100';
    var q = document.getElementById('rrQuote');
    q.textContent = v.impression;
    q.hidden = !v.impression;
    var fl = document.getElementById('rrFlags');
    fl.textContent = '';
    v.flags.forEach(function (f) {
      var li = el('li');
      li.appendChild(el('span', 'rr-n', String(f.n)));
      var body = el('div', 'rr-body');
      body.appendChild(el('b', null, f.flag));
      if (f.fix) body.appendChild(el('span', 'rr-fix', f.fix));
      li.appendChild(body);
      fl.appendChild(li);
    });
    document.getElementById('rrFlagsH').hidden = !v.flags.length;
    var sk = document.getElementById('rrSkim');
    sk.textContent = '';
    v.skim.forEach(function (s) {
      var li = el('li', 'sk-' + s.verdict);
      li.appendChild(el('span', 'rr-tag', s.label));
      var body = el('div', 'rr-body');
      body.appendChild(el('b', null, s.section));
      if (s.why) body.appendChild(el('span', 'rr-fix', s.why));
      li.appendChild(body);
      sk.appendChild(li);
    });
    document.getElementById('rrSkimH').hidden = !v.skim.length;
  }

  window.ShortlistRecruiter = { verdict: verdict, view: view, render: render };
})(window);
