/* Word files without a library: read the text out of an uploaded .docx, and write the tailored resume as a
   simple, single-column .docx (real text, standard headings, contact details in the body). */
(function () {
  'use strict';
  var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

  /* ---------- reading ---------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('unsupported');
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** Find one file inside a zip by name, using the central directory. */
  async function unzipEntry(buf, wanted) {
    var b = new Uint8Array(buf);
    var eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
      if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('not a zip');
    var count = u16(b, eocd + 10), p = u32(b, eocd + 16);
    var dec = new TextDecoder();
    for (var n = 0; n < count; n++) {
      if (u32(b, p) !== 0x02014b50) break;
      var method = u16(b, p + 10), csize = u32(b, p + 20);
      var nameLen = u16(b, p + 28), extraLen = u16(b, p + 30), commentLen = u16(b, p + 32), local = u32(b, p + 42);
      var name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
      if (name === wanted) {
        var start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
        var data = b.subarray(start, start + csize);
        if (method === 0) return data;
        if (method === 8) return inflateRaw(data);
        throw new Error('unsupported compression');
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    throw new Error('no document');
  }

  /** Plain text of a .docx: one line per paragraph, tabs and line breaks kept. */
  async function readDocx(file) {
    var xml = new TextDecoder().decode(await unzipEntry(await file.arrayBuffer(), 'word/document.xml'));
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('bad xml');
    var out = [];
    var paras = doc.getElementsByTagNameNS(W, 'p');
    for (var i = 0; i < paras.length; i++) {
      var line = '';
      var walker = doc.createTreeWalker(paras[i], NodeFilter.SHOW_ELEMENT);
      for (var el = walker.currentNode; el; el = walker.nextNode()) {
        if (el.namespaceURI !== W) continue;
        if (el.localName === 't') line += el.textContent;
        else if (el.localName === 'tab') line += '\t';
        else if (el.localName === 'br' || el.localName === 'cr') line += '\n';
      }
      out.push(line);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /* ---------- writing ---------- */
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /** A zip with no compression ("stored"): every Word version opens it. */
  function zip(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      var head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x0800, true);
      head.setUint16(8, 0, true); head.setUint16(10, 0, true); head.setUint16(12, 0x21, true);
      head.setUint32(14, crc, true); head.setUint32(18, data.length, true); head.setUint32(22, data.length, true);
      head.setUint16(26, name.length, true); head.setUint16(28, 0, true);
      parts.push(new Uint8Array(head.buffer), name, data);
      var cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
      cd.setUint16(10, 0, true); cd.setUint16(12, 0, true); cd.setUint16(14, 0x21, true);
      cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
      cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var cdSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    });
  }

  function esc(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function run(text, o) {
    o = o || {};
    // Element order follows the OOXML schema (b, caps, color, spacing, sz): Word rejects other orders.
    var rp = (o.bold ? '<w:b/>' : '') + (o.italic ? '<w:i/>' : '') + (o.caps ? '<w:caps/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') +
      (o.spacing ? '<w:spacing w:val="' + o.spacing + '"/>' : '') + (o.size ? '<w:sz w:val="' + o.size + '"/><w:szCs w:val="' + o.size + '"/>' : '');
    return '<w:r>' + (rp ? '<w:rPr>' + rp + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + esc(text) + '</w:t></w:r>';
  }
  function para(runs, o) {
    o = o || {};
    // Schema order: keepNext, numPr, pBdr, spacing, jc.
    var pp = (o.keep ? '<w:keepNext/>' : '') +
      (o.bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '') +
      (o.rule ? '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="' + (o.ruleColor || '222222') + '"/></w:pBdr>' : '') +
      (o.tabPos ? '<w:tabs><w:tab w:val="right" w:pos="' + o.tabPos + '"/></w:tabs>' : '') +
      '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after == null ? 60 : o.after) + '"/>' +
      (o.center ? '<w:jc w:val="center"/>' : '');
    return '<w:p><w:pPr>' + pp + '</w:pPr>' + runs + '</w:p>';
  }
  var TAB = '<w:r><w:tab/></w:r>';

  /** document.xml for a tailored resume, using the same blocks (and order) as the on-screen preview. */
  function documentXml(r, R, tpl) {
    var accent = tpl.accent, textWidth = 12240 - 2 * tpl.margin;
    var body = [];
    body.push(para(run(r.name || 'Your Name', { bold: true, caps: true, size: tpl.nameSize, color: accent }), { after: 20, center: true }));
    if (r.headline) body.push(para(run(r.headline, { size: tpl.size + 1, color: '333333' }), { after: 20, center: true }));
    var contact = R.parts.contactLine(r);
    if (contact) body.push(para(run(contact, { size: tpl.size - 1, color: '444444' }), { after: 160, center: true }));
    var firstInSection = false;
    R.resumeBlocks(r, tpl).forEach(function (b) {
      if (b.type === 'heading') {
        body.push(para(run(b.text, { bold: true, caps: true, size: tpl.size + 3, color: accent }), { before: 200, after: 80, rule: true, ruleColor: accent, keep: true }));
        firstInSection = true;
        return;
      }
      if (b.type === 'role') {
        var dates = b.dates && b.dates.length ? b.dates.map(function (d) { return d.sep != null ? d.sep : d.text; }).join('') : '';
        // Job and school titles 1 pt bigger than the text, so they stand out from the italic line below.
        body.push(para(run(b.text, { bold: true, size: tpl.size + 2 }) + (dates ? TAB + run(dates, { bold: true, size: tpl.size + 2 }) : ''),
          { before: firstInSection ? 0 : 120, after: 0, keep: true, tabPos: textWidth }));
      }
      else if (b.type === 'meta') {
        var place = b.place && b.place.length ? b.place.map(function (d) { return d.sep != null ? d.sep : d.text; }).join('') : '';
        body.push(para(run(b.text, { italic: true, color: '333333' }) + (place ? TAB + run(place, { italic: true, color: '333333' }) : ''), { after: 40, keep: true, tabPos: textWidth }));
      }
      else if (b.type === 'bullet') { if (b.text.trim()) body.push(para(run(b.text), { bullet: true, after: 20 })); }
      else if (b.type === 'skill') body.push(para((b.label ? run(b.label, { bold: true }) : '') + run(b.text), { bullet: true, after: 20 }));
      else body.push(para(run(b.text), { after: 60 }));
      firstInSection = false;
    });
    var m = tpl.margin;
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="' + W + '"><w:body>' + body.join('') +
      '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="' + m + '" w:right="' + m + '" w:bottom="' + m + '" w:left="' + m + '" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>' +
      '</w:body></w:document>';
  }

  function styles(tpl) {
    var f = esc(tpl.font);
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="' + W + '">' +
      '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + f + '" w:hAnsi="' + f + '" w:eastAsia="' + f + '" w:cs="' + f + '"/>' +
      '<w:sz w:val="' + tpl.size + '"/><w:szCs w:val="' + tpl.size + '"/><w:lang w:val="en-CA"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
  }
  var NUMBERING = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="' + W + '">' +
    '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/>' +
    '<w:lvlText w:val="\u2022"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="270"/></w:pPr></w:lvl></w:abstractNum>' +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
  var CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
  var RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
  var DOC_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>';
  function core(r) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + esc((r.name || 'Resume') + ' - Resume') + '</dc:title><dc:creator>' + esc(r.name || '') + '</dc:creator></cp:coreProperties>';
  }

  function buildDocx(resume, R, tplId) {
    var tpl = R.template(tplId);
    return zip([
      { name: '[Content_Types].xml', text: CONTENT_TYPES },
      { name: '_rels/.rels', text: RELS },
      { name: 'docProps/core.xml', text: core(resume) },
      { name: 'word/_rels/document.xml.rels', text: DOC_RELS },
      { name: 'word/document.xml', text: documentXml(resume, R, tpl) },
      { name: 'word/styles.xml', text: styles(tpl) },
      { name: 'word/numbering.xml', text: NUMBERING }
    ]);
  }

  /** The cover letter as a Word file, in the same font and margins as the chosen resume template. */
  function letterXml(r, c, meta, R, tpl) {
    var body = [];
    // Letter text is larger than the resume's so a normal letter fills the page: 12pt, or 11pt if it is long.
    var words = [c.greeting, c.closing].concat(c.paragraphs || []).join(' ').split(/\s+/).length;
    var sz = words > 430 ? 22 : 24;
    var t = function (text, o) { return run(text, Object.assign({ size: sz }, o || {})); };
    body.push(para(run(r.name || 'Your Name', { bold: true, caps: true, size: tpl.nameSize, color: tpl.accent }), { after: 20, center: true }));
    var contact = R.parts.contactLine(r);
    if (contact) body.push(para(run(contact, { size: tpl.size - 1, color: '444444' }), { after: 360, center: true, rule: true, ruleColor: tpl.accent }));
    if (meta.date) body.push(para(t(meta.date), { after: 240 }));
    if (meta.to) body.push(para(t(meta.to), { after: 240 }));
    if (c.greeting) body.push(para(t(c.greeting), { after: 200 }));
    c.paragraphs.forEach(function (p) { if (p.trim()) body.push(para(t(p), { after: 200 })); });
    if (c.closing) body.push(para(t(c.closing), { before: 80, after: 480 }));
    if (c.signature) body.push(para(t(c.signature, { bold: true }), { after: 0 }));
    var m = words > 430 ? 1080 : 1440;
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="' + W + '"><w:body>' + body.join('') +
      '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="' + m + '" w:right="' + m + '" w:bottom="' + m + '" w:left="' + m + '" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>' +
      '</w:body></w:document>';
  }
  function buildLetterDocx(resume, cover, meta, R, tplId) {
    var tpl = R.template(tplId);
    return zip([
      { name: '[Content_Types].xml', text: CONTENT_TYPES },
      { name: '_rels/.rels', text: RELS },
      { name: 'docProps/core.xml', text: core(resume).replace(' - Resume', ' - Cover letter') },
      { name: 'word/_rels/document.xml.rels', text: DOC_RELS },
      { name: 'word/document.xml', text: letterXml(resume, cover, meta || {}, R, tpl) },
      { name: 'word/styles.xml', text: styles(tpl) },
      { name: 'word/numbering.xml', text: NUMBERING }
    ]);
  }

  window.ShortlistDocx = { readDocx: readDocx, buildDocx: buildDocx, buildLetterDocx: buildLetterDocx, _zip: zip, _crc32: crc32, _documentXml: documentXml };
})();
