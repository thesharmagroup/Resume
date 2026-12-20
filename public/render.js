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
    function bullets(list, base) { list.forEach(function (t, k) { add('bullet', [{ path: base + '.' + k, text: t || '' }]); }); }
    var builders = {
      summary: function () { if (r.summary) { add('heading', [{ text: 'Summary' }]); add('para', seg('summary', r.summary)); } },
      skills: function () {
        var any = r.skills.some(function (g) { return g.items.length; });
        if (!any) return;
        add('heading', [{ text: 'Skills' }]);
        r.skills.forEach(function (g, i) {
          if (!g.items.length) return;
          add('skill', seg('skills.' + i + '.items', g.items.join(', ')), {
            label: g.group ? g.group + ': ' : '', labelPath: g.group ? 'skills.' + i + '.group' : ''
          });
        });
      },
      experience: function () {
        if (!r.experience.length) return;
        add('heading', [{ text: 'Experience' }]);
        r.experience.forEach(function (j, i) {
          var p = 'experience.' + i;
          add('role', line([seg(p + '.title', j.title), seg(p + '.company', j.company)], ', '));
          var meta = line([seg(p + '.location', j.location), line([seg(p + '.start', j.start), seg(p + '.end', j.end)], ' – ')], ' | ');
          if (meta.length) add('meta', meta);
          bullets(j.bullets, p + '.bullets');
        });
      },
      projects: function () {
        if (!r.projects.length) return;
        add('heading', [{ text: 'Projects' }]);
        r.projects.forEach(function (pr, i) { add('role', seg('projects.' + i + '.name', pr.name)); bullets(pr.bullets, 'projects.' + i + '.bullets'); });
      },
      education: function () {
        if (!r.education.length) return;
        add('heading', [{ text: 'Education' }]);
        r.education.forEach(function (e, i) {
          var p = 'education.' + i;
          add('role', seg(p + '.credential', e.credential));
          var meta = line([seg(p + '.school', e.school), seg(p + '.location', e.location), seg(p + '.end', e.end)], ' | ');
          if (meta.length) add('meta', meta);
          bullets(e.details, p + '.details');
        });
      },
      certifications: function () {
        if (!r.certifications.length) return;
        add('heading', [{ text: 'Certifications' }]);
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
      if (b.type === 'role') { box = el('div', 'r-job'); list = null; paper.appendChild(box); box.appendChild(fill(el('p', 'r-role'), b.segs)); return; }
      if (b.type === 'bullet') {
        if (!list) { list = el('ul'); box.appendChild(list); }
        var li = el('li', 'ed', b.segs[0].text);
        li.dataset.path = b.segs[0].path;
        list.appendChild(li);
        return;
      }
      list = null;
      if (b.type === 'meta') box.appendChild(fill(el('p', 'r-meta'), b.segs));
      else if (b.type === 'skill') {
        var p = el('p', 'r-skill');
        if (b.label) {
          var lab = el('b');
          fill(lab, [{ path: b.labelPath, text: b.label.replace(/: $/, '') }]);
          lab.appendChild(document.createTextNode(': '));
          p.appendChild(lab);
        }
        box.appendChild(fill(p, b.segs));
      } else box.appendChild(fill(el('p'), b.segs));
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

  function renderReport(data, $) {
    var after = data.scores.after, before = data.scores.before;
    var circ = 2 * Math.PI * 52;
    var fg = $('ringFg');
    fg.style.strokeDasharray = String(circ);
    fg.style.strokeDashoffset = String(circ);
    fg.style.stroke = after >= 75 ? '#2e9e5b' : after >= 50 ? '#e0a800' : '#e0533d';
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
    parts: parts, template: template, resumeBlocks: resumeBlocks, setField: setField,
    renderResume: renderResume, renderReport: renderReport, matchScores: matchScores
  };
})();
