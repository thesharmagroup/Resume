/* Turns Claude's structured answer into the on-screen resume, the plain-text copy and the match report.
   One block list (resumeBlocks) feeds the preview, the text copy and the Word file, so all three match.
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
    },
    roleLine: function (j) { return [j.title, j.company].filter(Boolean).join(', '); },
    metaLine: function (j) {
      var dates = [j.start, j.end].filter(Boolean).join(' – ');
      return [j.location, dates].filter(Boolean).join(' | ');
    },
    eduMeta: function (e) { return [e.school, e.location, e.end].filter(Boolean).join(' | '); }
  };

  /** The resume body as a flat list of blocks, in the template's section order. */
  function resumeBlocks(r, tpl) {
    var out = [];
    var add = function (type, text, extra) { var b = { type: type, text: text }; if (extra) for (var k in extra) b[k] = extra[k]; out.push(b); };
    var builders = {
      summary: function () { if (r.summary) { add('heading', 'Summary'); add('para', r.summary); } },
      skills: function () {
        var groups = r.skills.filter(function (g) { return g.items.length; });
        if (!groups.length) return;
        add('heading', 'Skills');
        groups.forEach(function (g) { add('skill', g.items.join(', '), { label: g.group ? g.group + ': ' : '' }); });
      },
      experience: function () {
        if (!r.experience.length) return;
        add('heading', 'Experience');
        r.experience.forEach(function (j) {
          add('role', parts.roleLine(j));
          var meta = parts.metaLine(j);
          if (meta) add('meta', meta);
          j.bullets.forEach(function (b) { add('bullet', b); });
        });
      },
      projects: function () {
        if (!r.projects.length) return;
        add('heading', 'Projects');
        r.projects.forEach(function (p) { add('role', p.name); p.bullets.forEach(function (b) { add('bullet', b); }); });
      },
      education: function () {
        if (!r.education.length) return;
        add('heading', 'Education');
        r.education.forEach(function (e) {
          add('role', e.credential);
          var meta = parts.eduMeta(e);
          if (meta) add('meta', meta);
          e.details.forEach(function (d) { add('bullet', d); });
        });
      },
      certifications: function () {
        if (!r.certifications.length) return;
        add('heading', 'Certifications');
        r.certifications.forEach(function (c) { add('bullet', c); });
      },
      extra: function () {
        r.extra_sections.forEach(function (s) {
          if (!s.items.length) return;
          add('heading', s.heading || 'Additional');
          s.items.forEach(function (t) { add('bullet', t); });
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

  function renderResume(paper, r, tplId) {
    var tpl = template(tplId);
    paper.textContent = '';
    paper.dataset.template = tpl.id;
    var head = el('header', 'r-head');
    head.appendChild(el('h3', 'r-name', r.name || 'Your Name'));
    if (r.headline) head.appendChild(el('p', 'r-headline', r.headline));
    var contact = parts.contactLine(r);
    if (contact) head.appendChild(el('p', 'r-contact', contact));
    paper.appendChild(head);

    var box = paper, list = null;
    resumeBlocks(r, tpl).forEach(function (b) {
      if (b.type === 'heading') { box = paper; list = null; paper.appendChild(el('h4', null, b.text)); return; }
      if (b.type === 'role') { box = el('div', 'r-job'); list = null; paper.appendChild(box); box.appendChild(el('p', 'r-role', b.text)); return; }
      if (b.type === 'bullet') {
        if (!list) { list = el('ul'); box.appendChild(list); }
        list.appendChild(el('li', null, b.text));
        return;
      }
      list = null;
      if (b.type === 'meta') box.appendChild(el('p', 'r-meta', b.text));
      else if (b.type === 'skill') {
        var p = el('p', 'r-skill');
        if (b.label) p.appendChild(el('b', null, b.label));
        p.appendChild(document.createTextNode(b.text));
        box.appendChild(p);
      } else box.appendChild(el('p', null, b.text));
    });
  }

  /** Plain text in the same order, for pasting into an application form's text box. */
  function toText(r, tplId) {
    var tpl = template(tplId);
    var out = [r.name || 'Your Name'];
    if (r.headline) out.push(r.headline);
    var contact = parts.contactLine(r);
    if (contact) out.push(contact);
    var afterHeading = false;
    resumeBlocks(r, tpl).forEach(function (b) {
      if (b.type === 'heading') { out.push('', b.text.toUpperCase()); afterHeading = true; return; }
      if (b.type === 'role') { if (!afterHeading) out.push(''); out.push(b.text); }
      else if (b.type === 'bullet') out.push('- ' + b.text);
      else if (b.type === 'skill') out.push(b.label + b.text);
      else out.push(b.text);
      afterHeading = false;
    });
    return out.join('\n');
  }

  var STATUS_LABEL = { matched: 'already on your resume', added: 'now worded in', missing: 'not on your resume' };
  var STATUS_CLASS = { matched: 'k-matched', added: 'k-added', missing: 'k-missing' };
  var ORDER = { matched: 0, added: 1, missing: 2 };

  function fillTicks(block, ul, items) {
    ul.textContent = '';
    items.forEach(function (t) { ul.appendChild(el('li', null, t)); });
    block.hidden = !items.length;
  }

  function renderReport(data, $) {
    var after = data.scores.after, before = data.scores.before;
    var circ = 2 * Math.PI * 52;
    var fg = $('ringFg');
    fg.style.strokeDasharray = String(circ);
    fg.style.strokeDashoffset = String(circ);
    fg.style.stroke = after >= 75 ? '#3ccf70' : after >= 50 ? '#ffd400' : '#ff8a7a';
    requestAnimationFrame(function () { requestAnimationFrame(function () { fg.style.strokeDashoffset = String(circ * (1 - after / 100)); }); });
    $('ringNum').textContent = String(after);
    $('ring').setAttribute('aria-label', 'Keyword match ' + after + ' percent, up from ' + before + ' percent');
    $('scoreDelta').textContent = before + '% → ' + after + '%';
    var level = after >= 75 ? 'strong' : after >= 50 ? 'good' : 'stretch';
    var verdict = $('scoreVerdict');
    verdict.textContent = { strong: 'Strong match', good: 'Good match', stretch: 'A stretch for this job' }[level];
    verdict.className = 'score-verdict v-' + level;
    var scale = document.querySelectorAll('.score-scale li');
    for (var i = 0; i < scale.length; i++) scale[i].classList.toggle('on', scale[i].className.indexOf('s-' + level) >= 0);

    var kw = $('kwList');
    kw.textContent = '';
    data.report.keywords.slice().sort(function (a, b) {
      return ORDER[a.status] - ORDER[b.status] || (a.importance === b.importance ? 0 : a.importance === 'required' ? -1 : 1);
    }).forEach(function (k) {
      var li = el('li', (k.importance === 'required' ? 'req ' : '') + k.status);
      var dot = el('i', STATUS_CLASS[k.status]);
      dot.setAttribute('aria-hidden', 'true');
      li.appendChild(dot);
      li.appendChild(document.createTextNode(k.term));
      li.appendChild(el('span', 'sr-only', ', ' + k.importance + ', ' + STATUS_LABEL[k.status]));
      kw.appendChild(li);
    });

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
    parts: parts, template: template, resumeBlocks: resumeBlocks,
    renderResume: renderResume, renderReport: renderReport, toText: toText, matchScores: matchScores
  };
})();
