/* Turns Claude's structured answer into the on-screen resume, the plain-text copy and the match report.
   Everything is set with textContent: nothing from the model or the visitor is ever parsed as HTML. */
(function () {
  'use strict';

  var parts = {
    contactLine: function (r) {
      var c = r.contact || {};
      return [c.location, c.phone, c.email].concat(c.links || []).filter(Boolean).join(' | ');
    },
    roleLine: function (j) {
      return [j.title, j.company].filter(Boolean).join(', ');
    },
    metaLine: function (j) {
      var dates = [j.start, j.end].filter(Boolean).join(' – ');
      return [j.location, dates].filter(Boolean).join(' | ');
    },
    eduMeta: function (e) {
      return [e.school, e.location, e.end].filter(Boolean).join(' | ');
    }
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function list(items) {
    var ul = el('ul');
    items.forEach(function (t) { ul.appendChild(el('li', null, t)); });
    return ul;
  }

  function renderResume(paper, r) {
    paper.textContent = '';
    paper.appendChild(el('h3', 'r-name', r.name || 'Your Name'));
    if (r.headline) paper.appendChild(el('p', 'r-headline', r.headline));
    var contact = parts.contactLine(r);
    if (contact) paper.appendChild(el('p', 'r-contact', contact));

    if (r.summary) { paper.appendChild(el('h4', null, 'Summary')); paper.appendChild(el('p', null, r.summary)); }
    var skills = r.skills.filter(function (g) { return g.items.length; });
    if (skills.length) {
      paper.appendChild(el('h4', null, 'Skills'));
      skills.forEach(function (g) {
        var p = el('p', 'r-skill');
        if (g.group) p.appendChild(el('b', null, g.group + ': '));
        p.appendChild(document.createTextNode(g.items.join(', ')));
        paper.appendChild(p);
      });
    }
    if (r.experience.length) {
      paper.appendChild(el('h4', null, 'Experience'));
      r.experience.forEach(function (j) {
        var box = el('div', 'r-job');
        box.appendChild(el('p', 'r-role', parts.roleLine(j)));
        var meta = parts.metaLine(j);
        if (meta) box.appendChild(el('p', 'r-meta', meta));
        if (j.bullets.length) box.appendChild(list(j.bullets));
        paper.appendChild(box);
      });
    }
    if (r.projects.length) {
      paper.appendChild(el('h4', null, 'Projects'));
      r.projects.forEach(function (p) {
        var box = el('div', 'r-job');
        box.appendChild(el('p', 'r-role', p.name));
        if (p.bullets.length) box.appendChild(list(p.bullets));
        paper.appendChild(box);
      });
    }
    if (r.education.length) {
      paper.appendChild(el('h4', null, 'Education'));
      r.education.forEach(function (e) {
        var box = el('div', 'r-job');
        box.appendChild(el('p', 'r-role', e.credential));
        var meta = parts.eduMeta(e);
        if (meta) box.appendChild(el('p', 'r-meta', meta));
        if (e.details.length) box.appendChild(list(e.details));
        paper.appendChild(box);
      });
    }
    if (r.certifications.length) {
      paper.appendChild(el('h4', null, 'Certifications'));
      paper.appendChild(list(r.certifications));
    }
    r.extra_sections.forEach(function (s) {
      if (!s.items.length) return;
      paper.appendChild(el('h4', null, s.heading || 'Additional'));
      paper.appendChild(list(s.items));
    });
  }

  /** Plain text in the same order, for pasting into an application form's text box. */
  function toText(r) {
    var out = [r.name || 'Your Name'];
    if (r.headline) out.push(r.headline);
    var contact = parts.contactLine(r);
    if (contact) out.push(contact);
    function section(title, lines) {
      if (!lines.length) return;
      out.push('', title.toUpperCase());
      lines.forEach(function (l) { out.push(l); });
    }
    if (r.summary) section('Summary', [r.summary]);
    section('Skills', r.skills.filter(function (g) { return g.items.length; }).map(function (g) {
      return (g.group ? g.group + ': ' : '') + g.items.join(', ');
    }));
    var exp = [];
    r.experience.forEach(function (j, i) {
      if (i) exp.push('');
      exp.push(parts.roleLine(j));
      var meta = parts.metaLine(j);
      if (meta) exp.push(meta);
      j.bullets.forEach(function (b) { exp.push('- ' + b); });
    });
    section('Experience', exp);
    var proj = [];
    r.projects.forEach(function (p, i) {
      if (i) proj.push('');
      proj.push(p.name);
      p.bullets.forEach(function (b) { proj.push('- ' + b); });
    });
    section('Projects', proj);
    var edu = [];
    r.education.forEach(function (e) {
      edu.push(e.credential);
      var meta = parts.eduMeta(e);
      if (meta) edu.push(meta);
      e.details.forEach(function (d) { edu.push('- ' + d); });
    });
    section('Education', edu);
    section('Certifications', r.certifications.map(function (c) { return '- ' + c; }));
    r.extra_sections.forEach(function (s) { section(s.heading || 'Additional', s.items.map(function (t) { return '- ' + t; })); });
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

  window.ShortlistRender = { parts: parts, renderResume: renderResume, renderReport: renderReport, toText: toText, matchScores: matchScores };
})();
