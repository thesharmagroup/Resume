/* Fix-it checklist: line-by-line things to improve on the final resume, each pointing at the exact
   lines (by data path) so the page can jump to them. Runs in the browser, no AI, no cost, and is
   re-run on every edit. Items: { id, level: 'must' | 'should', title, tip, lines: [{ path, text }] }. */
(function () {
  'use strict';
  var BLANK = /\[X\]/;
  var BLANKS = /\[X\]/g;
  var WEAK = /^(responsible for|helped( with| to)?|assisted( with)?|worked on|duties included|tasked with|in charge of|involved in)\b/i;
  var FIRST_PERSON = /\b(I|I'm|I've|I'd|me|my|myself)\b/;
  var HAS_NUMBER = /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|dozens?|hundreds?|thousands?|half|double[sd]?|triple[sd]?)\b/i;
  var MAX_WORDS = 32;
  var REPEAT_AT = 3; // the same first word on this many bullets is worth varying
  var NUMBER_TIP_AT = 2; // only nudge about numbers when several bullets lack one
  var SYNONYMS = {
    managed: 'Led, Oversaw, Ran', led: 'Directed, Headed, Guided', developed: 'Built, Designed, Created',
    created: 'Built, Designed, Launched', built: 'Developed, Set up, Designed', worked: 'Partnered, Collaborated, Delivered',
    helped: 'Supported, Enabled, Contributed to', supported: 'Assisted, Backed, Enabled', improved: 'Raised, Strengthened, Streamlined',
    handled: 'Managed, Processed, Resolved', provided: 'Delivered, Offered, Supplied', prepared: 'Produced, Drafted, Compiled',
    maintained: 'Kept, Upheld, Updated', coordinated: 'Organized, Arranged, Scheduled', conducted: 'Ran, Carried out, Performed'
  };

  function words(t) { return (t || '').trim().split(/\s+/).filter(Boolean).length; }

  /** Every bullet line on the resume, with the path the page uses for it. */
  function bulletLines(r) {
    var out = [];
    function take(list, base) { (list || []).forEach(function (t, i) { if (t && t.trim()) out.push({ path: base + '.' + i, text: t.trim() }); }); }
    r.experience.forEach(function (j, i) { take(j.bullets, 'experience.' + i + '.bullets'); });
    r.projects.forEach(function (p, i) { take(p.bullets, 'projects.' + i + '.bullets'); });
    return out;
  }
  /** Every text field that could hold an [X] blank. */
  function allLines(r) {
    var out = [];
    if (r.summary) out.push({ path: 'summary', text: r.summary });
    if (r.headline) out.push({ path: 'headline', text: r.headline });
    out = out.concat(bulletLines(r));
    r.education.forEach(function (e, i) { (e.details || []).forEach(function (t, k) { if (t) out.push({ path: 'education.' + i + '.details.' + k, text: t }); }); });
    r.extra_sections.forEach(function (s, i) { (s.items || []).forEach(function (t, k) { if (t) out.push({ path: 'extra_sections.' + i + '.items.' + k, text: t }); }); });
    (r.certifications || []).forEach(function (t, k) { if (t) out.push({ path: 'certifications.' + k, text: t }); });
    return out;
  }

  /** How many [X] blanks are still in the resume. */
  function countBlanks(r) {
    return allLines(r).reduce(function (n, l) { return n + (l.text.match(BLANKS) || []).length; }, 0);
  }

  function firstWord(t) { var m = /^[A-Za-z][A-Za-z'-]*/.exec(t); return m ? m[0].toLowerCase() : ''; }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function check(r, opts) {
    opts = opts || {};
    var items = [];
    var bullets = bulletLines(r);

    var blanks = allLines(r).filter(function (l) { return BLANK.test(l.text); });
    if (blanks.length) {
      var n = countBlanks(r);
      items.push({ id: 'blanks', level: 'must', title: 'Fill in ' + plural(n, 'number', 'numbers') + ' marked [X]',
        tip: 'Replace each [X] with your real number, or reword the line if you don’t know it. Downloads stay paused until you do, so no placeholder reaches an employer.',
        lines: blanks });
    }

    var weak = bullets.filter(function (l) { return WEAK.test(l.text); });
    if (weak.length) items.push({ id: 'weak', level: 'should', title: plural(weak.length, 'bullet starts', 'bullets start') + ' weakly',
      tip: 'Start with what you did: Built, Led, Reduced, Trained. “Responsible for” and “Helped” hide your part.', lines: weak });

    var counts = {};
    bullets.forEach(function (l) { var w = firstWord(l.text); if (w) (counts[w] = counts[w] || []).push(l); });
    Object.keys(counts).forEach(function (w) {
      if (counts[w].length < REPEAT_AT) return;
      var word = w.charAt(0).toUpperCase() + w.slice(1);
      items.push({ id: 'repeat-' + w, level: 'should', title: '“' + word + '” starts ' + counts[w].length + ' bullets',
        tip: 'Vary your action words so each line reads fresh' + (SYNONYMS[w] ? ', for example ' + SYNONYMS[w] + '.' : '.'), lines: counts[w] });
    });

    var fp = (r.summary ? [{ path: 'summary', text: r.summary }] : []).concat(bullets).filter(function (l) { return FIRST_PERSON.test(l.text); });
    var AI = window.ShortlistAiTells;
    if (AI) {
      var found = [], aiLines = allLines(r).filter(function (l) { var m = AI.scan(l.text); if (m.length) found = found.concat(m); return m.length; });
      if (aiLines.length) {
        var shown = [], tips = [];
        found.forEach(function (m) {
          var w = m.id === 'dash' ? '—' : m.word;
          if (shown.indexOf(w) < 0 && shown.length < 3) shown.push(w);
          if (tips.indexOf(m.tip) < 0 && tips.length < 2) tips.push(m.tip);
        });
        items.push({ id: 'ai-tells', level: 'should', title: plural(aiLines.length, 'line sounds', 'lines sound') + ' AI-written: ' + shown.map(function (w) { return '“' + w + '”'; }).join(', '),
          tip: 'These are common signs of AI writing (from Wikipedia’s list). They’re signals, not proof, but recruiters notice them. ' + tips.join(' '), lines: aiLines });
      }
    }
    if (fp.length) items.push({ id: 'first-person', level: 'should', title: 'Remove “I” and “my”',
      tip: 'Resumes are written without them: “I built dashboards” becomes “Built dashboards”.', lines: fp });

    var long = bullets.filter(function (l) { return words(l.text) > MAX_WORDS; });
    if (long.length) items.push({ id: 'long', level: 'should', title: plural(long.length, 'bullet is', 'bullets are') + ' too long',
      tip: 'Keep each bullet to one or two lines (under ' + MAX_WORDS + ' words). Cut filler, keep the result.', lines: long });

    var noNum = bullets.filter(function (l) { return !HAS_NUMBER.test(l.text) && !BLANK.test(l.text); });
    if (noNum.length >= NUMBER_TIP_AT) items.push({ id: 'numbers', level: 'should', title: plural(noNum.length, 'bullet has', 'bullets have') + ' no number',
      tip: 'Numbers make results real: people served, team size, money, hours saved, % change. Add one only where you honestly know it.', lines: noNum });

    var title = (opts.jobTitle || '').trim();
    if (title && r.summary && r.summary.toLowerCase().indexOf(title.toLowerCase()) < 0 && (r.headline || '').toLowerCase().indexOf(title.toLowerCase()) < 0) {
      items.push({ id: 'title', level: 'should', title: 'Summary doesn’t name the job',
        tip: 'Recruiters look for the job title near the top. Mention “' + title + '” in your summary if it honestly fits you.',
        lines: [{ path: 'summary', text: r.summary }] });
    }
    return items;
  }

  window.ShortlistFixit = { check: check, countBlanks: countBlanks, BLANK: BLANK };
})();
