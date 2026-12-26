/* Direct PDF downloads for the resume and the cover letter (no print window). Real, selectable text in
   one column, in the same standard design as the Word file. jsPDF is stored on this site and only loaded
   when someone presses a PDF button. */
(function () {
  'use strict';
  var PAGE_W = 612, PAGE_H = 792, M = 50, W = PAGE_W - 2 * M; // US Letter, points
  var LH = 1.32; // line height (the letter may loosen it to fill its page)
  var BLACK = [17, 17, 17], GREY = [68, 68, 68];

  var loading = null, readyFonts = null;
  /** jsPDF and the fonts, both loaded on the first PDF. */
  function load() {
    return Promise.all([loadLib(), loadFonts()]).then(function (got) { readyFonts = got[1]; return got[0]; });
  }
  function loadLib() {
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

  /* Text sizes match the Word file: 10.5 pt body, 11.5 pt job titles, 12 pt section headings, 10 pt contact line,
     20 pt name.
     Shortlist Sans: a trimmed, renamed copy of Carlito, the free font with Calibri's letter widths, so the PDF
     looks like the Word file (vendor/fonts, SIL Open Font License). Loaded once, on the first PDF; if it can't
     load, the PDF falls back to Helvetica rather than failing. */
  var FONT_FILES = { normal: 'ShortlistSans-Regular.ttf', bold: 'ShortlistSans-Bold.ttf', italic: 'ShortlistSans-Italic.ttf', bolditalic: 'ShortlistSans-BoldItalic.ttf' };
  var FAMILY = 'ShortlistSans', fonts = null;
  function toBase64(buf) {
    var bytes = new Uint8Array(buf), out = '', CHUNK = 0x8000;
    for (var i = 0; i < bytes.length; i += CHUNK) out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    return btoa(out);
  }
  function loadFonts() {
    if (!fonts) {
      fonts = Promise.all(Object.keys(FONT_FILES).map(function (style) {
        return fetch('vendor/fonts/' + FONT_FILES[style]).then(function (r) {
          if (!r.ok) throw new Error('font ' + r.status);
          return r.arrayBuffer();
        }).then(function (buf) { return { style: style, file: FONT_FILES[style], data: toBase64(buf) }; });
      })).catch(function () { fonts = null; return null; });
    }
    return fonts;
  }
  function useFonts(doc, list) {
    doc.__family = 'helvetica';
    if (!list) return;
    try {
      list.forEach(function (f) { doc.addFileToVFS(f.file, f.data); doc.addFont(f.file, FAMILY, f.style); });
      doc.__family = FAMILY;
    } catch (e) { doc.__family = 'helvetica'; }
  }

  /** A tiny layout engine: a y cursor, automatic page breaks, wrapped text. */
  function writer(doc) {
    var y = M;
    function font(size, style, color) { doc.setFont(doc.__family || 'helvetica', style || 'normal'); doc.setFontSize(size); doc.setTextColor.apply(doc, color || BLACK); }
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
      // Keep the title with its company line and first two bullets, so a heading is never left alone at the
      // bottom of a page (the Word file does the same with "keep with next").
      room(parts.length * size * LH + size * LH * 4);
      parts.forEach(function (ln, i) {
        doc.text(ln, M, y + size);
        if (i === 0 && dates) doc.text(dates, PAGE_W - M, y + size, { align: 'right' });
        y += size * LH;
      });
    }
    /** Italic company on the left, italic city on the right of the same line. */
    function pair(left, right, size, color) {
      font(size, 'italic');
      if (color) doc.setTextColor.apply(doc, color);
      var rw = right ? doc.getTextWidth(right) + 12 : 0;
      var parts = left ? doc.splitTextToSize(String(left), W - rw) : [''];
      room(parts.length * size * LH);
      parts.forEach(function (ln, i) {
        if (ln) doc.text(ln, M, y + size);
        if (i === 0 && right) doc.text(right, PAGE_W - M, y + size, { align: 'right' });
        y += size * LH;
      });
      doc.setTextColor.apply(doc, BLACK);
    }
    function rule() { doc.setDrawColor.apply(doc, BLACK); doc.setLineWidth(0.8); doc.line(M, y, PAGE_W - M, y); }
    return { lines: lines, bullet: bullet, heading: heading, role: role, pair: pair, gap: gap, rule: rule, labelled: labelled };
  }

  function header(w, r, R) {
    w.lines((r.name || 'Your Name').toUpperCase(), 20, 'bold', { align: 'center' });
    if (r.headline) w.lines(r.headline, 11, 'normal', { align: 'center', color: [51, 51, 51] });
    var contact = R.parts.contactLine(r);
    if (contact) w.lines(contact, 10, 'normal', { align: 'center', color: GREY });
  }

  function newDoc(jspdf, title, author) {
    var doc = new jspdf.jsPDF({ unit: 'pt', format: 'letter', compress: true });
    doc.setProperties({ title: title, author: author || '', creator: 'Shortlist' });
    useFonts(doc, readyFonts);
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
      if (b.type === 'heading') { w.heading(b.text, 12); firstInSection = true; return; }
      if (b.type === 'role') {
        if (!firstInSection) w.gap(5);
        var dates = b.dates && b.dates.length ? b.dates.map(function (d) { return d.sep != null ? d.sep : d.text; }).join('') : '';
        w.role(b.text, dates, 11.5);
      } else if (b.type === 'meta') {
        var place = b.place && b.place.length ? b.place.map(function (d) { return d.sep != null ? d.sep : d.text; }).join('') : '';
        w.pair(b.text, place, 10.5, [51, 51, 51]);
      }
      else if (b.type === 'bullet') { if (b.text.trim()) w.bullet(b.text, 10.5); }
      else if (b.type === 'skill') w.bullet(b.text, 10.5, b.label ? b.label.trim() : '');
      else w.lines(b.text, 10.5, 'normal');
      firstInSection = false;
    });
    return doc.output('blob');
  }

  /* The letter is laid out at the largest comfortable size that still fits on one page:
     a normal letter gets 12.5pt text with 1-inch margins; only a very long one goes smaller. */
  var LETTER_FITS = [
    { size: 12.5, margin: 72 }, { size: 12, margin: 72 }, { size: 11.5, margin: 66 },
    { size: 11, margin: 60 }, { size: 10.5, margin: 54 }, { size: 10, margin: 50 }
  ];
  var LETTER_LH = [1.6, 1.5, 1.42, 1.32]; // roomier spacing first, so a normal letter fills the page
  function layoutLetter(jspdf, r, c, meta, R, title, fit, lh) {
    M = fit.margin; W = PAGE_W - 2 * M; LH = lh;
    var s = fit.size, doc = newDoc(jspdf, title, r.name), w = writer(doc);
    w.lines((r.name || 'Your Name').toUpperCase(), 20, 'bold', { align: 'center' });
    var contact = R.parts.contactLine(r);
    if (contact) w.lines(contact, Math.min(s - 1, 10.5), 'normal', { align: 'center', color: GREY });
    w.gap(8); w.rule(); w.gap(s * 2);
    var para = function (t) { if (t && t.trim()) { w.lines(t, s, 'normal'); w.gap(s * 0.85); } };
    para(meta.date);
    para(meta.to);
    para(c.greeting);
    c.paragraphs.forEach(para);
    w.gap(s * 0.4);
    para(c.closing);
    w.gap(s * 1.6);
    if (c.signature) w.lines(c.signature, s, 'bold');
    return doc;
  }
  async function letterPdf(r, c, meta, R, title) {
    var jspdf = await load(), keepM = M, keepLH = LH, doc;
    try {
      search: for (var i = 0; i < LETTER_FITS.length; i++) {
        for (var j = 0; j < LETTER_LH.length; j++) {
          doc = layoutLetter(jspdf, r, c, meta, R, title, LETTER_FITS[i], LETTER_LH[j]);
          if (doc.getNumberOfPages() === 1) break search;
        }
      }
    } finally { M = keepM; W = PAGE_W - 2 * M; LH = keepLH; }
    return doc.output('blob');
  }

  window.ShortlistPdf = { resume: resumePdf, letter: letterPdf };
})();
