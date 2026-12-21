/* Direct PDF downloads for the resume and the cover letter (no print window). Real, selectable text in
   one column, in the same standard design as the Word file. jsPDF is stored on this site and only loaded
   when someone presses a PDF button. */
(function () {
  'use strict';
  var PAGE_W = 612, PAGE_H = 792, M = 50, W = PAGE_W - 2 * M; // US Letter, points
  var LH = 1.32; // line height
  var BLACK = [17, 17, 17], GREY = [68, 68, 68];

  var loading = null;
  function load() {
    if (window.jspdf) return Promise.resolve(window.jspdf);
    if (!loading) {
      loading = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'vendor/jspdf.umd.min.js';
        s.onload = function () { window.jspdf ? resolve(window.jspdf) : reject(new Error('PDF library missing')); };
        s.onerror = function () { loading = null; reject(new Error('PDF library did not load')); };
        document.head.appendChild(s);
      });
    }
    return loading;
  }

  /** A tiny layout engine: a y cursor, automatic page breaks, wrapped text. */
  function writer(doc) {
    var y = M;
    function font(size, style, color) { doc.setFont('helvetica', style || 'normal'); doc.setFontSize(size); doc.setTextColor.apply(doc, color || BLACK); }
    function room(h) { if (y + h > PAGE_H - M) { doc.addPage(); y = M; } }
    function gap(h) { y += h; }
    function lines(text, size, style, opts) {
      opts = opts || {};
      font(size, style, opts.color);
      var x = M + (opts.indent || 0), width = W - (opts.indent || 0);
      var parts = doc.splitTextToSize(String(text), width);
      var lh = size * LH;
      parts.forEach(function (ln) {
        room(lh);
        if (opts.align === 'center') doc.text(ln, PAGE_W / 2, y + size, { align: 'center' });
        else doc.text(ln, x, y + size);
        y += lh;
      });
    }
    /** "Label: text" on wrapped lines, with the label in bold. */
    function labelled(label, text, size, indent) {
      var x0 = M + indent, width = W - indent, lh = size * LH;
      font(size, 'bold');
      var lw = label ? doc.getTextWidth(label + ' ') : 0;
      font(size, 'normal');
      var words = String(text).split(/\s+/), lineWords = [], first = true, out = [];
      words.forEach(function (w) {
        var trial = lineWords.concat(w).join(' ');
        var avail = first ? width - lw : width;
        if (doc.getTextWidth(trial) > avail && lineWords.length) { out.push({ text: lineWords.join(' '), first: first }); first = false; lineWords = [w]; }
        else lineWords.push(w);
      });
      if (lineWords.length) out.push({ text: lineWords.join(' '), first: first });
      out.forEach(function (ln) {
        room(lh);
        if (ln.first && label) { font(size, 'bold'); doc.text(label, x0, y + size); font(size, 'normal'); doc.text(ln.text, x0 + lw, y + size); }
        else doc.text(ln.text, ln.first ? x0 + lw : x0, y + size);
        y += lh;
      });
    }
    function bullet(text, size, label) {
      room(size * LH);
      font(size, 'normal');
      doc.text('\u2022', M + 6, y + size);
      if (label) labelled(label, text, size, 18);
      else lines(text, size, 'normal', { indent: 18 });
    }
    function heading(text, size) {
      room(size * LH + 26);
      gap(9);
      lines(text.toUpperCase(), size, 'bold');
      doc.setDrawColor.apply(doc, BLACK); doc.setLineWidth(0.8);
      doc.line(M, y + 1, PAGE_W - M, y + 1);
      gap(6);
    }
    /** Bold title on the left, bold dates on the right of the same line. */
    function role(title, dates, size) {
      font(size, 'bold');
      var dw = dates ? doc.getTextWidth(dates) + 12 : 0;
      var parts = doc.splitTextToSize(String(title), W - dw);
      room(parts.length * size * LH + size * LH);
      parts.forEach(function (ln, i) {
        doc.text(ln, M, y + size);
        if (i === 0 && dates) doc.text(dates, PAGE_W - M, y + size, { align: 'right' });
        y += size * LH;
      });
    }
    function rule() { doc.setDrawColor.apply(doc, BLACK); doc.setLineWidth(0.8); doc.line(M, y, PAGE_W - M, y); }
    return { lines: lines, bullet: bullet, heading: heading, role: role, gap: gap, rule: rule, labelled: labelled };
  }

  function header(w, r, R) {
    w.lines((r.name || 'Your Name').toUpperCase(), 20, 'bold', { align: 'center' });
    if (r.headline) w.lines(r.headline, 11, 'normal', { align: 'center', color: [51, 51, 51] });
    var contact = R.parts.contactLine(r);
    if (contact) w.lines(contact, 9.5, 'normal', { align: 'center', color: GREY });
  }

  function newDoc(jspdf, title, author) {
    var doc = new jspdf.jsPDF({ unit: 'pt', format: 'letter', compress: true });
    doc.setProperties({ title: title, author: author || '', creator: 'Shortlist' });
    return doc;
  }

  async function resumePdf(r, R, tplId, title) {
    var jspdf = await load();
    var doc = newDoc(jspdf, title, r.name);
    var w = writer(doc);
    header(w, r, R);
    w.gap(2);
    var firstInSection = false;
    R.resumeBlocks(r, R.template(tplId)).forEach(function (b) {
      if (b.type === 'heading') { w.heading(b.text, 11); firstInSection = true; return; }
      if (b.type === 'role') {
        if (!firstInSection) w.gap(5);
        var dates = b.dates && b.dates.length ? b.dates.map(function (d) { return d.sep != null ? d.sep : d.text; }).join('') : '';
        w.role(b.text, dates, 10.5);
      } else if (b.type === 'meta') w.lines(b.text, 10, 'italic', { color: [51, 51, 51] });
      else if (b.type === 'bullet') { if (b.text.trim()) w.bullet(b.text, 10); }
      else if (b.type === 'skill') w.bullet(b.text, 10, b.label ? b.label.trim() : '');
      else w.lines(b.text, 10, 'normal');
      firstInSection = false;
    });
    return doc.output('blob');
  }

  async function letterPdf(r, c, meta, R, title) {
    var jspdf = await load();
    var doc = newDoc(jspdf, title, r.name);
    var w = writer(doc);
    w.lines((r.name || 'Your Name').toUpperCase(), 20, 'bold', { align: 'center' });
    var contact = R.parts.contactLine(r);
    if (contact) w.lines(contact, 9.5, 'normal', { align: 'center', color: GREY });
    w.gap(8); w.rule(); w.gap(22);
    var para = function (t) { if (t && t.trim()) { w.lines(t, 10.5, 'normal'); w.gap(9); } };
    para(meta.date);
    para(meta.to);
    para(c.greeting);
    c.paragraphs.forEach(para);
    w.gap(4);
    para(c.closing);
    w.gap(14);
    if (c.signature) w.lines(c.signature, 10.5, 'bold');
    return doc.output('blob');
  }

  window.ShortlistPdf = { resume: resumePdf, letter: letterPdf };
})();
