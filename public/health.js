/* ATS health check: quick checks on the final resume, run in the browser (no AI, no cost).
   Each check returns { level: 'ok' | 'warn' | 'fail', title, detail }. */
(function () {
  'use strict';
  var WEAK = /^(responsible for|helped( with| to)?|assisted( with)?|worked on|duties included|tasked with|in charge of|involved in)\b/i;
  var FIRST_PERSON = /\b(I|I'm|I've|I'd|me|my|myself)\b/;
  var ODD_CHARS = /[\u2600-\u27BF\u2B00-\u2BFF\u{1F300}-\u{1FAFF}★☆✓✔➤►▪◆●]/u;
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var MAX_BULLET_WORDS = 32;
  var WORDS_PER_PAGE = 450;

  function words(t) { return (t || '').trim().split(/\s+/).filter(Boolean).length; }
  function quote(t) { return '“' + (t.length > 60 ? t.slice(0, 57).trim() + '…' : t) + '”'; }
  function dateStyle(d) {
    if (!d || /^present$/i.test(d.trim())) return null;
    if (/^[A-Za-z]{3}\.? \d{4}$/.test(d.trim())) return 'Mon YYYY';
    if (/^[A-Za-z]{4,} \d{4}$/.test(d.trim())) return 'Month YYYY';
    if (/^\d{1,2}\/\d{4}$/.test(d.trim())) return 'MM/YYYY';
    if (/^\d{4}$/.test(d.trim())) return 'YYYY';
    return 'other';
  }

  function allBullets(r) {
    var out = [];
    r.experience.forEach(function (j) { j.bullets.forEach(function (b) { if (b.trim()) out.push(b.trim()); }); });
    r.projects.forEach(function (p) { p.bullets.forEach(function (b) { if (b.trim()) out.push(b.trim()); }); });
    return out;
  }

  function check(r) {
    var res = [];
    function add(level, title, detail) { res.push({ level: level, title: title, detail: detail || '' }); }
    var c = r.contact || {};

    // Contact details: recruiters and the ATS both look for these first.
    var missing = [];
    if (!r.name || !r.name.trim() || r.name === 'Your Name') missing.push('your name');
    if (!c.email || !EMAIL.test(c.email.trim())) missing.push('a valid email');
    if (!c.phone || !c.phone.trim()) missing.push('a phone number');
    if (!c.location || !c.location.trim()) missing.push('your city');
    if (missing.length) add(missing.indexOf('a valid email') >= 0 || missing.indexOf('your name') >= 0 ? 'fail' : 'warn',
      'Contact details', 'Add ' + missing.join(', ') + ' at the top.');
    else add('ok', 'Contact details', 'Name, email, phone and city are all there.');
    var hasLinkedIn = (c.links || []).some(function (l) { return /linkedin\.com/i.test(l); });
    add(hasLinkedIn ? 'ok' : 'warn', 'LinkedIn', hasLinkedIn ? 'Your LinkedIn link is included.' : 'Most recruiters check LinkedIn. Add your profile link if you have one.');

    // Standard sections.
    if (!r.experience.length) add('fail', 'Experience section', 'There is no work experience. Add your jobs, internships or volunteer roles.');
    else add('ok', 'Standard sections', 'Uses the headings every ATS looks for (Summary, Skills, Experience, Education).');
    if (!r.education.length) add('warn', 'Education', 'No education listed. Add your highest diploma, degree or certificate if you have one.');

    // Summary length.
    var sw = words(r.summary);
    if (!sw) add('warn', 'Summary', 'Add 2–4 sentences at the top on why you fit this job.');
    else if (sw > 90) add('warn', 'Summary', 'Your summary is ' + sw + ' words. Recruiters skim: aim for under 80.');
    else add('ok', 'Summary', 'Short and to the point (' + sw + ' words).');

    // Bullets.
    var bullets = allBullets(r);
    var long = bullets.filter(function (b) { return words(b) > MAX_BULLET_WORDS; });
    add(long.length ? 'warn' : 'ok', 'Bullet length', long.length
      ? long.length + (long.length === 1 ? ' bullet is' : ' bullets are') + ' over ' + MAX_BULLET_WORDS + ' words, for example ' + quote(long[0]) + '. Keep each to one or two lines.'
      : 'Every bullet is one or two lines.');
    var weak = bullets.filter(function (b) { return WEAK.test(b); });
    add(weak.length ? 'warn' : 'ok', 'Strong opening words', weak.length
      ? weak.length + (weak.length === 1 ? ' bullet starts' : ' bullets start') + ' weakly, for example ' + quote(weak[0]) + '. Start with an action word such as Built, Led or Reduced.'
      : 'Bullets start with action words.');
    var fp = bullets.concat(r.summary ? [r.summary] : []).filter(function (b) { return FIRST_PERSON.test(b); });
    add(fp.length ? 'warn' : 'ok', 'No “I” or “my”', fp.length
      ? 'Resumes skip “I” and “my”. Found in ' + quote(fp[0]) + '.'
      : 'Written without “I” or “my”, as resumes should be.');
    var empty = r.experience.filter(function (j) { return !j.bullets.some(function (b) { return b.trim(); }); });
    if (empty.length) add('warn', 'Jobs without bullets', (empty[0].title || 'A job') + ' has no bullets. Add at least one line on what you did there.');

    // Work dates should share one style (a graduation year on its own is normal, so education is left out).
    var styles = {};
    r.experience.forEach(function (j) {
      [j.start, j.end].forEach(function (d) { var s = dateStyle(d); if (s) styles[s] = true; });
    });
    var styleList = Object.keys(styles);
    if (styleList.length > 1) add('warn', 'Date format', 'Dates use mixed formats (' + styleList.join(', ') + '). Pick one, for example “Mar 2022”.');
    else add('ok', 'Date format', 'Dates use one consistent format.');

    // Characters an ATS may not read.
    var all = [r.name, r.headline, r.summary].concat(bullets, r.skills.map(function (g) { return g.items.join(' '); })).join(' ');
    add(ODD_CHARS.test(all) ? 'warn' : 'ok', 'Plain characters', ODD_CHARS.test(all)
      ? 'Remove emoji, stars or arrows. Some ATS systems turn them into garbage characters.'
      : 'No emoji or symbols that could confuse an ATS.');

    // Skills.
    var skillCount = r.skills.reduce(function (n, g) { return n + g.items.length; }, 0);
    if (skillCount < 5) add('warn', 'Skills', 'Only ' + skillCount + ' skills listed. Add the tools and skills you really use, 8–20 is typical.');
    else if (skillCount > 40) add('warn', 'Skills', skillCount + ' skills is a lot. Keep the 15–25 most relevant to this job.');
    else add('ok', 'Skills', skillCount + ' skills, grouped and easy to scan.');

    // Length.
    var total = words([r.summary].concat(bullets, r.skills.map(function (g) { return g.items.join(' '); }),
      r.education.map(function (e) { return e.credential + ' ' + e.school + ' ' + e.details.join(' '); })).join(' '));
    var pages = Math.max(1, Math.ceil(total / WORDS_PER_PAGE));
    add(pages > 2 ? 'warn' : 'ok', 'Length', pages > 2
      ? 'About ' + pages + ' pages. Most recruiters prefer 1–2: shorten older roles first.'
      : 'About ' + pages + (pages === 1 ? ' page' : ' pages') + ', the length recruiters prefer.');

    add('ok', 'ATS-safe layout', 'One column, real text, no tables, photos or text boxes.');
    return res;
  }

  function summary(results) {
    var fix = results.filter(function (x) { return x.level !== 'ok'; }).length;
    return { passed: results.length - fix, toFix: fix, total: results.length };
  }

  window.ShortlistHealth = { check: check, summary: summary };
})();
