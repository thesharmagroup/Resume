/* Turns Claude's structured answer into the on-screen resume and the match report.
   One block list (resumeBlocks) feeds the preview and the Word file, so both match.
   Everything is set with textContent: nothing from the model or the visitor is ever parsed as HTML. */
(function () {
  'use strict';

  var TEMPLATES = window.SHORTLIST_TEMPLATES || [];
  function template(id) {
    for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === id) return TEMPLATES[i];
    return TEMPLATES[0];
  }

  var parts = {
    contactLine: function (r) {
      var c = r.contact || {};
      return [c.location, c.phone, c.email].concat(c.links || []).filter(Boolean).join(' | ');
    }
  };

  /* A "line" is a list of segments: editable pieces of text ({path, text}) and fixed separators ({sep}).
     The path says which field of the resume a piece came from, so edits can be written back. */
  function line(groups, sep) {
    var out = [];
    groups.filter(function (g) { return g.length; }).forEach(function (g, i) {
      if (i) out.push({ sep: sep });
      out.push.apply(out, g);
    });
    return out;
  }
  function seg(path, text) { return text ? [{ path: path, text: text }] : []; }
  function textOf(segs) { return segs.map(function (s) { return s.sep != null ? s.sep : s.text; }).join(''); }

  function contactSegs(r) {
    var c = r.contact || {};
    var groups = [seg('contact.location', c.location), seg('contact.phone', c.phone), seg('contact.email', c.email)];
    (c.links || []).forEach(function (l, i) { groups.push(seg('contact.links.' + i, l)); });
    return line(groups, ' | ');
  }

  /** The resume body as a flat list of blocks, in the template's section order. */
  function resumeBlocks(r, tpl) {
    var out = [];
    function add(type, segs, extra) {
      var b = { type: type, segs: segs, text: textOf(segs) };
      if (extra) for (var k in extra) b[k] = extra[k];
      out.push(b);
    }
    // Bullets keep their slot even when empty, so a bullet just added in edit mode can be typed into.
    var H = tpl.headings || {};
    var head = function (key, fallback) { add('heading', [{ text: H[key] || fallback }]); };
    function bullets(list, base) { list.forEach(function (t, k) { add('bullet', [{ path: base + '.' + k, text: t || '' }]); }); }
    var builders = {
      summary: function () { if (r.summary) { head('summary', 'Summary'); add('para', seg('summary', r.summary)); } },
      skills: function () {
        var any = r.skills.some(function (g) { return g.items.length; });
        if (!any) return;
        head('skills', 'Skills');
        r.skills.forEach(function (g, i) {
          if (!g.items.length) return;
          add('skill', seg('skills.' + i + '.items', g.items.join(', ')), {
            label: g.group ? g.group + ': ' : '', labelPath: g.group ? 'skills.' + i + '.group' : ''
          });
        });
      },
      experience: function () {
        if (!r.experience.length) return;
        head('experience', 'Experience');
        r.experience.forEach(function (j, i) {
          var p = 'experience.' + i;
          // Title on the left and dates on the right of one line; company (and place) in italics below.
          add('role', seg(p + '.title', j.title || j.company), { dates: line([seg(p + '.start', j.start), seg(p + '.end', j.end)], ' – ') });
          // Company in italics on the left, city in italics on the right.
          var co = j.title ? seg(p + '.company', j.company) : [], place = seg(p + '.location', j.location);
          if (co.length || place.length) add('meta', co, { place: place });
          bullets(j.bullets, p + '.bullets');
        });
      },
      projects: function () {
        if (!r.projects.length) return;
        head('projects', 'Projects');
        r.projects.forEach(function (pr, i) { add('role', seg('projects.' + i + '.name', pr.name)); bullets(pr.bullets, 'projects.' + i + '.bullets'); });
      },
      education: function () {
        if (!r.education.length) return;
        head('education', 'Education');
        r.education.forEach(function (e, i) {
          var p = 'education.' + i;
          add('role', seg(p + '.credential', e.credential || e.school), { dates: seg(p + '.end', e.end) });
          var sch = e.credential ? seg(p + '.school', e.school) : [], where = seg(p + '.location', e.location);
          if (sch.length || where.length) add('meta', sch, { place: where });
          bullets(e.details, p + '.details');
        });
      },
      certifications: function () {
        if (!r.certifications.length) return;
        head('certifications', 'Certifications');
        bullets(r.certifications, 'certifications');
      },
      extra: function () {
        r.extra_sections.forEach(function (s, i) {
          if (!s.items.length) return;
          add('heading', [{ text: s.heading || 'Additional' }]);
          bullets(s.items, 'extra_sections.' + i + '.items');
        });
      }
    };
    tpl.order.forEach(function (key) { builders[key](); });
    return out;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  /** Put a line's segments into an element: editable pieces become spans that know their field. */
  function fill(node, segs) {
    segs.forEach(function (s) {
      if (s.sep != null) { node.appendChild(document.createTextNode(s.sep)); return; }
      if (!s.path) { node.appendChild(document.createTextNode(s.text)); return; }
      var span = el('span', 'ed', s.text);
      span.dataset.path = s.path;
      node.appendChild(span);
    });
    return node;
  }

  function renderResume(paper, r, tplId) {
    var tpl = template(tplId);
    paper.textContent = '';
    paper.dataset.template = tpl.id;
    var head = el('header', 'r-head');
    var name = el('h3', 'r-name');
    fill(name, [{ path: 'name', text: r.name || 'Your Name' }]);
    head.appendChild(name);
    if (r.headline) head.appendChild(fill(el('p', 'r-headline'), seg('headline', r.headline)));
    var contact = contactSegs(r);
    if (contact.length) head.appendChild(fill(el('p', 'r-contact'), contact));
    paper.appendChild(head);

    var box = paper, list = null;
    resumeBlocks(r, tpl).forEach(function (b) {
      if (b.type === 'heading') { box = paper; list = null; paper.appendChild(el('h4', null, b.text)); return; }
      if (b.type === 'role') {
        box = el('div', 'r-job'); list = null; paper.appendChild(box);
        var rl = el('p', 'r-role');
        fill(rl, b.segs);
        if (b.dates && b.dates.length) rl.appendChild(fill(el('span', 'r-dates'), b.dates));
        box.appendChild(rl);
        return;
      }
      if (b.type === 'bullet') {
        if (!list) { list = el('ul'); box.appendChild(list); }
        var li = el('li', 'ed', b.segs[0].text);
        li.dataset.path = b.segs[0].path;
        list.appendChild(li);
        return;
      }
      if (b.type === 'skill') {
        if (!list) { list = el('ul', 'r-skills'); box.appendChild(list); }
        var p = el('li', 'r-skill');
        if (b.label) {
          var lab = el('b');
          fill(lab, [{ path: b.labelPath, text: b.label.replace(/: $/, '') }]);
          lab.appendChild(document.createTextNode(': '));
          p.appendChild(lab);
        }
        list.appendChild(fill(p, b.segs));
        return;
      }
      list = null;
      if (b.type === 'meta') {
        var mp = fill(el('p', 'r-meta'), b.segs);
        if (b.place && b.place.length) mp.appendChild(fill(el('span', 'r-place'), b.place));
        box.appendChild(mp);
      }
      else box.appendChild(fill(el('p'), b.segs));
    });
  }

  /** Write one edited piece of text back into the resume data. */
  function setField(r, path, value) {
    var keys = path.split('.'), obj = r;
    for (var i = 0; i < keys.length - 1; i++) obj = obj[/^\d+$/.test(keys[i]) ? Number(keys[i]) : keys[i]];
    var last = keys[keys.length - 1];
    var key = /^\d+$/.test(last) ? Number(last) : last;
    obj[key] = /^skills\.\d+\.items$/.test(path) ? value.split(/\s*,\s*/).filter(Boolean) : value;
  }

  var STATUS_LABEL = { matched: 'already on your resume', added: 'now worded in', missing: 'not on your resume' };
  var STATUS_CLASS = { matched: 'k-matched', added: 'k-added', missing: 'k-missing' };
  var ORDER = { matched: 0, added: 1, missing: 2 };

  function fillTicks(block, ul, items) {
    ul.textContent = '';
    items.forEach(function (t) { ul.appendChild(el('li', null, t)); });
    block.hidden = !items.length;
  }

  /* The live score: Claude's keyword list, re-checked against the resume as it is now (rescore.js), so
     edits and applied suggestions move the number. "kw_seen" remembers which counted keywords were written
     word-for-word in the resume as first shown; it's saved with the result. */
  function liveScore(data) {
    var S = window.ShortlistRescore;
    if (!S) return { keywords: data.report.keywords, scores: data.scores, upgraded: [], removed: [] };
    if (!Array.isArray(data.report.kw_seen)) data.report.kw_seen = S.seen(data.report.keywords, data.resume);
    return S.rescore(data.report.keywords, data.resume, data.report.kw_seen);
  }

  function editNote(live, claudeAfter) {
    var diff = live.scores.after - claudeAfter, parts = [];
    var names = function (list) { return list.map(function (t) { return '“' + t + '”'; }).join(', '); };
    if (live.upgraded.length) parts.push('Now on your resume: ' + names(live.upgraded) + '.');
    if (live.removed.length) parts.push('No longer on your resume: ' + names(live.removed) + '.');
    if (!parts.length) return '';
    var lead = diff > 0 ? 'Up ' + diff + (diff === 1 ? ' point' : ' points') + ' from your edits.' : diff < 0 ? 'Down ' + (-diff) + (-diff === 1 ? ' point' : ' points') + ' since your edits.' : 'Your edits haven’t changed the score.';
    return lead + ' ' + parts.join(' ');
  }

  /** The score ring, verdict, keyword chips and the edits note. first = animate the ring from zero. */
  function renderScore(data, $, first) {
    var live = liveScore(data);
    var after = live.scores.after, before = data.scores.before;
    var circ = 2 * Math.PI * 52;
    var fg = $('ringFg');
    fg.style.strokeDasharray = String(circ);
    fg.style.stroke = after >= 75 ? '#2e9e5b' : after >= 50 ? '#e0a800' : '#e0533d';
    if (first) {
      fg.style.strokeDashoffset = String(circ);
      requestAnimationFrame(function () { requestAnimationFrame(function () { fg.style.strokeDashoffset = String(circ * (1 - after / 100)); }); });
    } else {
      fg.style.strokeDashoffset = String(circ * (1 - after / 100));
    }
    $('ringNum').textContent = String(after);
    $('ring').setAttribute('aria-label', 'Keyword match ' + after + ' percent, up from ' + before + ' percent');
    $('scoreDelta').textContent = before + '% → ' + after + '%';
    var note = $('scoreEdits');
    if (note) { var t = editNote(live, data.scores.after); if (note.textContent !== t) note.textContent = t; note.hidden = !t; }
    var level = after >= 75 ? 'strong' : after >= 50 ? 'good' : 'stretch';
    var verdict = $('scoreVerdict');
    verdict.textContent = { strong: 'Strong match', good: 'Good match', stretch: 'A stretch for this job' }[level];
    verdict.className = 'score-verdict v-' + level;
    var scale = document.querySelectorAll('.score-scale li');
    for (var i = 0; i < scale.length; i++) scale[i].classList.toggle('on', scale[i].className.indexOf('s-' + level) >= 0);
    var rrAfter = $('rrAfter');
    if (rrAfter && rrAfter.textContent) rrAfter.textContent = 'Your tailored resume: ' + after + '/100';

    var kw = $('kwList');
    kw.textContent = '';
    live.keywords.slice().sort(function (a, b) {
      return ORDER[a.status] - ORDER[b.status] || (a.importance === b.importance ? 0 : a.importance === 'required' ? -1 : 1);
    }).forEach(function (k) {
      var li = el('li', (k.importance === 'required' ? 'req ' : '') + k.status + (k.byEdit ? ' by-you' : ''));
      var dot = el('i', STATUS_CLASS[k.status]);
      dot.setAttribute('aria-hidden', 'true');
      li.appendChild(dot);
      li.appendChild(document.createTextNode(k.term));
      if (k.byEdit === 'added') li.title = 'Counts now: you added it to your resume';
      if (k.byEdit === 'removed') li.title = 'No longer on your resume after your edits';
      li.appendChild(el('span', 'sr-only', ', ' + k.importance + ', ' + (k.byEdit === 'added' ? 'added by your edits' : k.byEdit === 'removed' ? 'removed by your edits' : STATUS_LABEL[k.status])));
      kw.appendChild(li);
    });
    return live;
  }

  function renderReport(data, $) {

    var cover = $('coverList'), items = data.report.coverage || [];
    cover.textContent = '';
    items.forEach(function (c) {
      var li = el('li', 'c-' + c.strength);
      li.appendChild(el('span', 'c-badge', { strong: 'Covered', partial: 'Partly', none: 'Not yet' }[c.strength]));
      var body = el('span', 'c-body');
      body.appendChild(el('b', null, c.requirement));
      if (c.where) body.appendChild(el('span', 'c-where', c.where));
      li.appendChild(body);
      cover.appendChild(li);
    });
    $('coverBlock').hidden = !items.length;

    fillTicks($('verifyBlock'), $('verifyList'), data.report.verify);
    fillTicks($('gapsBlock'), $('gapsList'), data.report.gaps);
    fillTicks($('changesBlock'), $('changesList'), data.report.changes);
    if (window.ShortlistRecruiter) window.ShortlistRecruiter.render(data);
    renderScore(data, $, true); // last, so the recruiter panel's "tailored resume" score is live too
  }

  /** Same scoring as the server (lib/schema.js), for the demo result. */
  function matchScores(keywords) {
    var total = 0, b = 0, a = 0;
    keywords.forEach(function (k) {
      var w = k.importance === 'required' ? 2 : 1;
      total += w;
      if (k.status === 'matched') b += w;
      if (k.status !== 'missing') a += w;
    });
    return total ? { before: Math.round((b / total) * 100), after: Math.round((a / total) * 100) } : { before: 0, after: 0 };
  }

  window.ShortlistRender = {
    parts: parts, template: template, resumeBlocks: resumeBlocks, setField: setField,
    renderResume: renderResume, renderReport: renderReport, renderScore: renderScore, matchScores: matchScores
  };
})();
