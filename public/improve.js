/* The "make it better" tools on the result page, all in the browser at no cost:
   - [X] number blanks highlighted on the resume,
   - the Fix-it checklist, with a jump to each line,
   - Review every change: keep the new line or switch back to the original, one line at a time.
   Everything is set with textContent: nothing from the model or the visitor is parsed as HTML. */
(function () {
  'use strict';
  var BLANK_SPLIT = /(\[X\])/;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function quote(t, max) { max = max || 70; return '“' + (t.length > max ? t.slice(0, max - 3).trim() + '…' : t) + '”'; }
  function norm(t) { return String(t || '').replace(/^\s*[-•*]\s*/, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function clean(t) { return String(t || '').replace(/^\s*[-•*]\s*/, '').trim(); }

  /** Is this line the rewritten one? A rewritten line with [X] still counts once its blanks are filled in. */
  function isAfter(text, after) {
    var t = norm(text), a = norm(after);
    if (t === a) return true;
    if (a.indexOf('[x]') < 0) return false;
    var pattern = a.split('[x]').map(function (part) { return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\S+');
    return new RegExp('^' + pattern + '$').test(t);
  }

  function getField(r, path) {
    var obj = r;
    path.split('.').forEach(function (k) { if (obj != null) obj = obj[/^\d+$/.test(k) ? Number(k) : k]; });
    return obj;
  }

  /** Wrap every [X] on the resume preview in a highlight. */
  function markBlanks(paper) {
    paper.querySelectorAll('[data-path]').forEach(function (node) {
      if (node.textContent.indexOf('[X]') < 0) return;
      var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), texts = [];
      while (walker.nextNode()) texts.push(walker.currentNode);
      texts.forEach(function (t) {
        if (t.nodeValue.indexOf('[X]') < 0) return;
        var frag = document.createDocumentFragment();
        t.nodeValue.split(BLANK_SPLIT).forEach(function (part) {
          if (!part) return;
          if (part === '[X]') { var m = el('mark', 'blank', '[X]'); m.title = 'Type your real number here'; frag.appendChild(m); }
          else frag.appendChild(document.createTextNode(part));
        });
        t.parentNode.replaceChild(frag, t);
      });
    });
  }

  /** Put the caret on a line of the resume (and select its first [X], if it has one). */
  function focusLine(paper, path) {
    var node = paper.querySelector('[data-path="' + path + '"]');
    if (!node) return false;
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node.focus({ preventScroll: true });
    var sel = window.getSelection(), range = document.createRange();
    var mark = node.querySelector('mark.blank');
    if (mark) range.selectNodeContents(mark);
    else { range.selectNodeContents(node); range.collapse(false); }
    sel.removeAllRanges(); sel.addRange(range);
    node.classList.remove('flash'); void node.offsetWidth; node.classList.add('flash');
    return true;
  }

  var MAX_LINES_SHOWN = 3;
  var expanded = {}; // checklist items the visitor opened with "Show N more" (kept across re-renders)
  /** The Fix-it checklist. onJump(path) is called when a line is clicked; decorate(row, path), if given,
   *  can add a suggested replacement under a line. */
  function renderFixit(list, count, done, items, onJump, decorate) {
    list.textContent = '';
    var must = items.filter(function (i) { return i.level === 'must'; }).length;
    items.forEach(function (item) {
      var li = el('li', 'fix-' + item.level);
      var head = el('p', 'fix-head');
      head.appendChild(el('span', 'fix-badge', item.level === 'must' ? 'Must fix' : 'Tip'));
      head.appendChild(el('b', null, item.title));
      li.appendChild(head);
      li.appendChild(el('p', 'fix-tip', item.tip));
      var lines = el('ul', 'fix-lines');
      var shown = expanded[item.id] ? item.lines : item.lines.slice(0, MAX_LINES_SHOWN);
      shown.forEach(function (l) {
        // the whole line is in the button (CSS trims it to two lines), so its spoken name matches what shows
        var b = el('button', 'fix-line');
        b.type = 'button';
        b.appendChild(el('span', 'fix-q', quote(l.text, Infinity)));
        b.appendChild(el('span', 'sr-only', ' Go to this line and edit it'))
        b.addEventListener('click', function () { onJump(l.path); });
        var row = el('li'); row.appendChild(b); lines.appendChild(row);
        if (decorate) decorate(row, l.path);
      });
      if (item.lines.length > MAX_LINES_SHOWN) {
        var more = el('button', 'fix-more', expanded[item.id] ? 'Show fewer' : 'Show ' + (item.lines.length - MAX_LINES_SHOWN) + ' more');
        more.type = 'button';
        more.setAttribute('aria-expanded', String(!!expanded[item.id]));
        more.addEventListener('click', function () {
          expanded[item.id] = !expanded[item.id];
          renderFixit(list, count, done, items, onJump, decorate);
        });
        var mr = el('li'); mr.appendChild(more); lines.appendChild(mr);
      }
      li.appendChild(lines);
      list.appendChild(li);
    });
    done.hidden = items.length > 0;
    count.textContent = items.length ? (must ? must + ' must fix · ' : '') + (items.length - must) + (items.length - must === 1 ? ' tip' : ' tips') : 'All clear';
    count.className = 'h-count ' + (must ? 'some' : items.length ? 'tips' : 'all');
  }

  /** Every line that a change can point at: summary, bullets, details, items, certifications. */
  function linePaths(r) {
    var out = [];
    if (r.summary != null) out.push('summary');
    function take(list, base) { (list || []).forEach(function (_, i) { out.push(base + '.' + i); }); }
    r.experience.forEach(function (j, i) { take(j.bullets, 'experience.' + i + '.bullets'); });
    r.projects.forEach(function (p, i) { take(p.bullets, 'projects.' + i + '.bullets'); });
    r.education.forEach(function (e, i) { take(e.details, 'education.' + i + '.details'); });
    r.extra_sections.forEach(function (s, i) { take(s.items, 'extra_sections.' + i + '.items'); });
    take(r.certifications, 'certifications');
    return out;
  }

  /** Match each before/after pair to the resume line it describes (by its new or its original text). */
  function pairPaths(r, pairs) {
    var paths = linePaths(r), used = {};
    return (pairs || []).filter(function (p) { return p.before && p.after; }).map(function (p) {
      var b = norm(p.before), found = null;
      [function (t) { return isAfter(t, p.after); }, function (t) { return norm(t) === b; }].some(function (same) {
        return paths.some(function (path) {
          if (used[path] || !same(getField(r, path))) return false;
          found = path; used[path] = true; return true;
        });
      });
      return { before: clean(p.before), after: p.after, path: found };
    });
  }

  function choiceOf(r, c) {
    if (!c.path) return 'gone';
    var now = getField(r, c.path);
    if (isAfter(now, c.after)) return 'new';
    if (norm(now) === norm(c.before)) return 'original';
    return 'edited';
  }

  /** Review every change. onChoose(change, 'new' | 'original') applies a choice. */
  function renderReview(list, sum, changes, r, onChoose) {
    list.textContent = '';
    var kept = 0, back = 0, edited = 0;
    changes.forEach(function (c, i) {
      var choice = choiceOf(r, c);
      if (choice === 'new') kept++; else if (choice === 'original') back++; else if (choice === 'edited') edited++;
      var li = el('li', 'ba-' + choice);
      [['ba-before', 'Your original', c.before, 'original'], ['ba-after', 'Rewritten', c.after, 'new']].forEach(function (x) {
        var box = el('div', x[0] + (choice === x[3] ? ' chosen' : ''));
        box.appendChild(el('span', 'ba-tag', x[1]));
        box.appendChild(el('p', null, x[2]));
        li.appendChild(box);
      });
      if (c.path) {
        var ctl = el('div', 'ba-ctl');
        ctl.setAttribute('role', 'group');
        ctl.setAttribute('aria-label', 'Change ' + (i + 1));
        [['new', '✓ Keep rewritten'], ['original', '↺ Use my original']].forEach(function (o) {
          var b = el('button', 'ba-btn', o[1]);
          b.type = 'button';
          b.setAttribute('aria-pressed', String(choice === o[0]));
          b.addEventListener('click', function () { if (choiceOf(r, c) !== o[0]) onChoose(c, o[0]); });
          ctl.appendChild(b);
        });
        if (choice === 'edited') ctl.appendChild(el('span', 'ba-note', 'You edited this line. Pick one to replace your edit.'));
        li.appendChild(ctl);
      }
      list.appendChild(li);
    });
    var parts = [changes.length + (changes.length === 1 ? ' line rewritten' : ' lines rewritten'), kept + ' kept'];
    if (back) parts.push(back + ' switched back');
    if (edited) parts.push(edited + ' edited by you');
    sum.textContent = parts.join(' · ');
  }

  window.ShortlistImprove = {
    markBlanks: markBlanks, focusLine: focusLine, renderFixit: renderFixit,
    pairPaths: pairPaths, renderReview: renderReview, getField: getField, isAfter: isAfter
  };
})();
