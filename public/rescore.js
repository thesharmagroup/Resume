/* Live keyword score after edits. Claude scores the resume once, when it's tailored; this re-checks it every
   time the resume changes (typing, "Use this", gap bullets):
   - a keyword marked missing counts as soon as its words really appear in the resume (status "added"),
   - a keyword that was written word-for-word in the tailored resume stops counting if it's deleted,
   - keywords Claude judged from meaning rather than exact words are never dropped by a word search.
   The "before" score (the original resume) never changes. Nothing here mutates the input. */
(function (window) {
  'use strict';

  function normalize(text) {
    return ' ' + String(text || '').toLowerCase()
      .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
      .replace(/[\u2010-\u2015-]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  }
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /** A term's alternatives: "Snowflake / cloud data warehouse" and "Power BI or Tableau" are either-or,
   *  but only when each side is short (so "2+ years in a data or reporting role" stays whole). */
  function variants(term) {
    var t = normalize(term).trim();
    var parts = t.split(/\s+\/\s+|\s+or\s+/);
    var short = parts.length > 1 && parts.every(function (p) { return p && p.split(' ').length <= 3; });
    return (short ? parts : [t]).filter(function (p) { return p.length >= 2; });
  }

  function pattern(variant) {
    var words = variant.split(' '), last = words.pop(), stem;
    if (/[a-z]ies$/.test(last)) stem = esc(last.slice(0, -3)) + '(?:y|ies)';
    else if (/[a-z]y$/.test(last) && last.length > 3) stem = esc(last.slice(0, -1)) + '(?:y|ies)';
    else if (/[a-z]s$/.test(last) && last.length > 3) stem = esc(last.slice(0, -1)) + '(?:s|es)?';
    else stem = esc(last) + (/[a-z]$/.test(last) ? '(?:s|es)?' : '');
    var body = words.map(esc).concat(stem).join(' ');
    return new RegExp('(?:^|[^a-z0-9])' + body + '(?![a-z0-9])');
  }
  /** Does normalized text contain this term (or any of its alternatives)? */
  function has(text, term) {
    var t = text.charAt(0) === ' ' ? text : normalize(text);
    return variants(term).some(function (v) { return pattern(v).test(t); });
  }

  function resumeText(r) {
    if (!r) return '';
    var out = [r.headline, r.summary];
    (r.skills || []).forEach(function (g) { out.push(g.group); out = out.concat(g.items || []); });
    (r.experience || []).forEach(function (j) { out.push(j.title, j.company); out = out.concat(j.bullets || []); });
    (r.education || []).forEach(function (e) { out.push(e.credential, e.school); out = out.concat(e.details || []); });
    out = out.concat(r.certifications || []);
    (r.projects || []).forEach(function (p) { out.push(p.name); out = out.concat(p.bullets || []); });
    (r.extra_sections || []).forEach(function (s) { out.push(s.heading); out = out.concat(s.items || []); });
    return normalize(out.filter(Boolean).join(' \n '));
  }

  function scoreOf(keywords) {
    var total = 0, b = 0, a = 0;
    keywords.forEach(function (k) {
      var w = k.importance === 'required' ? 2 : 1;
      total += w;
      if (k.status === 'matched') b += w;
      if (k.status !== 'missing') a += w;
    });
    return total ? { before: Math.round((b / total) * 100), after: Math.round((a / total) * 100) } : { before: 0, after: 0 };
  }

  /** The counted keywords written word-for-word in the resume as first shown (saved with the result). */
  function seen(keywords, resume) {
    var text = resumeText(resume);
    return (keywords || []).filter(function (k) { return k.status !== 'missing' && has(text, k.term); }).map(function (k) { return k.term; });
  }

  function rescore(keywords, resume, seenTerms) {
    var text = resumeText(resume), seenSet = {}, upgraded = [], removed = [];
    (seenTerms || []).forEach(function (t) { seenSet[t] = 1; });
    var out = (keywords || []).map(function (k) {
      var present = has(text, k.term);
      if (k.status === 'missing' && present) { upgraded.push(k.term); return Object.assign({}, k, { status: 'added', byEdit: 'added' }); }
      if (k.status !== 'missing' && seenSet[k.term] && !present) { removed.push(k.term); return Object.assign({}, k, { status: 'missing', byEdit: 'removed' }); }
      return Object.assign({}, k);
    });
    return { keywords: out, scores: { before: scoreOf(keywords || []).before, after: scoreOf(out).after }, upgraded: upgraded, removed: removed };
  }

  window.ShortlistRescore = { normalize: normalize, variants: variants, has: has, resumeText: resumeText, seen: seen, rescore: rescore };
})(window);
