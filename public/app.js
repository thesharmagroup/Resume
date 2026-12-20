/* The resume tool: form, file upload, the call to /api/tailor, and the result actions. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var R = window.ShortlistRender, X = window.ShortlistDocx, SAMPLE = window.SHORTLIST_SAMPLE;
  var MIN = { job: 200, resume: 300 };
  var MAX_PDF = 5 * 1024 * 1024;
  var STORE_KEY = 'shortlist-last';
  var TPL_KEY = 'shortlist-template';
  var TEMPLATES = window.SHORTLIST_TEMPLATES;

  var form = $('tool'), title = $('fTitle'), job = $('fJob'), resume = $('fResume'), fileInput = $('fFile');
  var tabs = [$('tabJob'), $('tabResume')], panels = [$('panelJob'), $('panelResume')];
  var state = { pdf: '', pdfName: '', busy: false, result: null, demo: false, tsWidget: null, jobTitle: '', tpl: savedTemplate() };

  function savedTemplate() {
    var id = '';
    try { id = localStorage.getItem('shortlist-template') || ''; } catch (e) { /* storage blocked */ }
    return TEMPLATES.some(function (t) { return t.id === id; }) ? id : TEMPLATES[0].id;
  }

  /* ---------- demo mode: the page is opened without its backend (a file, or a preview host) ---------- */
  var host = location.hostname;
  var previewHost = location.protocol === 'file:' || /(^|\.)claude\.ai$|claudeusercontent\.com$/.test(host);

  /* ---------- tabs ---------- */
  function selectTab(i, focus) {
    tabs.forEach(function (t, k) {
      var on = k === i;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      panels[k].hidden = !on;
    });
    if (focus) tabs[i].focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(i); (i ? resume : job).focus(); });
    t.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); selectTab(i ? 0 : 1, true); }
      if (e.key === 'Home') { e.preventDefault(); selectTab(0, true); }
      if (e.key === 'End') { e.preventDefault(); selectTab(1, true); }
    });
  });

  function readiness() {
    var hasJob = job.value.trim().length >= MIN.job;
    var hasResume = !!state.pdf || resume.value.trim().length >= MIN.resume;
    tabs[0].classList.toggle('done', hasJob);
    tabs[1].classList.toggle('done', hasResume);
    var ready = title.value.trim() && hasJob && hasResume;
    $('sendBtn').classList.toggle('go', !!ready);
    $('readyText').textContent = ready ? 'Ready' : !hasJob ? 'Add the job' : !hasResume ? 'Add your resume' : 'Add the job title';
  }
  [title, job, resume].forEach(function (f) {
    f.addEventListener('input', function () { clearFieldError(f); readiness(); });
  });

  /* ---------- errors ---------- */
  var errFor = { fTitle: 'eTitle', fJob: 'eJob', fResume: 'eResume' };
  function setFieldError(field, msg) {
    var p = $(errFor[field.id]);
    p.textContent = msg;
    p.hidden = !msg;
    if (msg) field.setAttribute('aria-invalid', 'true'); else field.removeAttribute('aria-invalid');
  }
  function clearFieldError(field) { setFieldError(field, ''); }
  function showFormError(msg) {
    var p = $('formErr');
    p.textContent = msg || '';
    p.hidden = !msg;
  }

  function checkForm() {
    var errors = [];
    if (!title.value.trim()) errors.push([title, 'Enter the job title you are applying for.', 0]);
    if (job.value.trim().length < MIN.job) errors.push([job, 'Paste the full job description (the duties and requirements), not just a line.', 0]);
    if (!state.pdf && resume.value.trim().length < MIN.resume) errors.push([resume, 'Paste your current resume, or upload it as a PDF or Word file.', 1]);
    [title, job, resume].forEach(clearFieldError);
    errors.forEach(function (e) { setFieldError(e[0], e[1]); });
    if (errors.length) {
      var first = errors[0];
      if (first[0] !== title) selectTab(first[2]);
      first[0].focus();
    }
    return !errors.length;
  }

  /* ---------- file upload ---------- */
  function setPdf(b64, name) {
    state.pdf = b64;
    state.pdfName = name;
    $('filePill').hidden = !name;
    $('fileName').textContent = name ? name + (b64 ? ' (Claude will read this PDF)' : ' (text added below, check it)') : '';
    resume.hidden = !!b64;
    readiness();
  }
  $('fileRemove').addEventListener('click', function () {
    setPdf('', '');
    resume.hidden = false;
    fileInput.value = '';
    resume.focus();
  });

  function readAsBase64(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result).split(',')[1] || ''); };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsDataURL(file);
    });
  }

  fileInput.addEventListener('change', async function () {
    var file = fileInput.files && fileInput.files[0];
    if (!file) return;
    selectTab(1);
    clearFieldError(resume);
    var name = file.name.toLowerCase();
    try {
      if (file.size > MAX_PDF) throw new Error('That file is over 5 MB. Save a smaller copy, or paste the text.');
      if (name.endsWith('.pdf') || file.type === 'application/pdf') {
        setPdf(await readAsBase64(file), file.name);
      } else if (name.endsWith('.docx')) {
        var text = await X.readDocx(file);
        if (text.length < 50) throw new Error('We couldn’t find text in that Word file. Paste your resume instead.');
        resume.value = text;
        setPdf('', file.name);
      } else if (name.endsWith('.txt') || file.type === 'text/plain') {
        resume.value = (await file.text()).trim();
        setPdf('', file.name);
      } else if (name.endsWith('.doc')) {
        throw new Error('Old .doc files can’t be read here. In Word, use File → Save As → .docx or PDF, then upload that.');
      } else {
        throw new Error('Upload a PDF, Word (.docx) or text file, or paste your resume.');
      }
    } catch (err) {
      var msg = err && err.message && !/zip|xml|document|unsupported|compression/.test(err.message)
        ? err.message : 'We couldn’t read that file. Try saving it as a PDF, or paste the text.';
      setFieldError(resume, msg);
      setPdf('', '');
      resume.hidden = false;
    }
    fileInput.value = '';
    readiness();
  });

  /* ---------- example ---------- */
  $('exampleBtn').addEventListener('click', function () {
    title.value = SAMPLE.title;
    job.value = SAMPLE.job;
    resume.value = SAMPLE.resume;
    setPdf('', '');
    resume.hidden = false;
    [title, job, resume].forEach(clearFieldError);
    showFormError('');
    readiness();
    selectTab(1);
    $('readyText').textContent = 'Example loaded';
  });

  /* ---------- Turnstile bot check (only when a site key is configured) ---------- */
  var siteKey = (document.querySelector('meta[name="turnstile-sitekey"]') || {}).content || '';
  if (siteKey && !previewHost) {
    window.onShortlistTurnstile = function () {
      var box = $('tsBox');
      box.hidden = false;
      // 'compact' fits phones narrower than the standard 300px widget.
      state.tsWidget = window.turnstile.render(box, { sitekey: siteKey, theme: 'dark', size: innerWidth < 380 ? 'compact' : 'flexible' });
    };
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onShortlistTurnstile';
    s.async = true;
    document.head.appendChild(s);
  }
  function turnstileToken() {
    try { return state.tsWidget != null && window.turnstile ? window.turnstile.getResponse(state.tsWidget) || '' : ''; } catch (e) { return ''; }
  }
  function resetTurnstile() {
    try { if (state.tsWidget != null && window.turnstile) window.turnstile.reset(state.tsWidget); } catch (e) { /* widget gone */ }
  }

  /* ---------- working animation ---------- */
  var stepTimers = [];
  var STEP_AT = [0, 7000, 20000, 45000];
  var STEP_TEXT = ['Reading the job description…', 'Matching your experience…', 'Rewriting your bullets…', 'Checking the ATS format…'];
  function setBusy(on) {
    state.busy = on;
    $('cform').hidden = on;
    $('working').hidden = !on;
    $('composer').classList.toggle('busy', on);
    form.setAttribute('aria-busy', String(on));
    stepTimers.forEach(clearTimeout);
    stepTimers = [];
    var items = $('steps').children;
    for (var i = 0; i < items.length; i++) items[i].className = '';
    if (!on) return;
    STEP_AT.forEach(function (t, i) {
      stepTimers.push(setTimeout(function () {
        for (var k = 0; k < items.length; k++) items[k].className = k < i ? 'ok' : k === i ? 'on' : '';
        $('workStep').textContent = STEP_TEXT[i];
      }, t));
    });
  }

  /* ---------- the request ---------- */
  function readLines(res, onLine) {
    var reader = res.body.getReader(), dec = new TextDecoder(), buf = '';
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) { if (buf.trim()) onLine(buf); return; }
        buf += dec.decode(r.value, { stream: true });
        var idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          var line = buf.slice(0, idx); buf = buf.slice(idx + 1);
          if (line.trim()) onLine(line);
        }
        return pump();
      });
    }
    return pump();
  }

  async function callApi(body) {
    var res = await fetch('/api/tailor', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    var type = res.headers.get('content-type') || '';
    if (type.indexOf('application/x-ndjson') >= 0) {
      var final = null;
      await readLines(res, function (line) {
        var msg;
        try { msg = JSON.parse(line); } catch (e) { return; }
        if (msg.t === 'done' || msg.t === 'error') final = msg;
      });
      if (!final) throw { message: 'The connection dropped before your resume was ready. Please try again.' };
      if (final.t === 'error') throw { message: final.error, fields: final.fields };
      return final.data;
    }
    if (type.indexOf('application/json') >= 0) {
      var data = await res.json();
      throw { message: data.error || 'Something went wrong. Please try again.', fields: data.fields, status: res.status };
    }
    // No API here at all (static preview): fall back to the demo.
    if (res.status === 404 || res.status === 405 || res.ok) throw { demo: true };
    throw { message: 'The service is not responding. Please try again in a minute.' };
  }

  function demoResult() {
    var data = JSON.parse(JSON.stringify(SAMPLE.result));
    data.scores = R.matchScores(data.report.keywords);
    return data;
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (state.busy) return;
    showFormError('');
    if (!checkForm()) return;
    if (siteKey && !previewHost && !turnstileToken()) {
      showFormError(state.tsWidget == null
        ? 'The “I am human” check didn’t load. Refresh the page, or turn off an ad blocker for this site, then try again.'
        : 'Please wait for the “I am human” check below to show a green tick, then press the arrow again.');
      $('tsBox').scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    var body = {
      title: title.value.trim(),
      job: job.value.trim(),
      resumeText: state.pdf ? '' : resume.value.trim(),
      resumePdf: state.pdf || '',
      website: $('fWebsite').value,
      turnstile: turnstileToken()
    };
    setBusy(true);
    var data = null, demo = false;
    try {
      if (previewHost) throw { demo: true };
      data = await callApi(body);
    } catch (err) {
      if (err && err.demo) {
        demo = true;
        await new Promise(function (r) { setTimeout(r, 2600); }); // let the demo show the working state briefly
        data = demoResult();
      } else {
        setBusy(false);
        resetTurnstile();
        var fields = (err && err.fields) || {};
        if (fields.title) setFieldError(title, fields.title);
        if (fields.job) setFieldError(job, fields.job);
        if (fields.resume) setFieldError(resume, fields.resume);
        showFormError((err && err.message) || 'We couldn’t reach the service. Check your connection and try again.');
        $('formErr').scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
    }
    setBusy(false);
    resetTurnstile();
    showResult(data, demo, true, body.title);
  });

  /* ---------- result ---------- */
  function showResult(data, demo, scroll, jobTitle, original) {
    state.result = data;
    state.original = original || JSON.parse(JSON.stringify(data.resume)); // Claude's version, for "Undo my edits"
    state.jobTitle = jobTitle || data.resume.headline || '';
    state.demo = demo;
    $('demoNote').hidden = !demo;
    setEditing(false);
    drawResume();
    R.renderReport(data, $);
    renderBeforeAfter(data.report.rewrites || []);
    $('result').hidden = false;
    $('fileHint').textContent = 'Downloads as “' + fileBase() + '.docx”. Use Save as PDF for a PDF copy.';
    $('copyStatus').textContent = '';
    saveSession();
    if (scroll) {
      $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(function () { $('resultTitle').focus({ preventScroll: true }); }, 400);
    }
  }

  function saveSession() {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ data: state.result, demo: state.demo, jobTitle: state.jobTitle, original: state.original }));
    } catch (e) { /* storage blocked or full */ }
  }

  /* ---------- before / after ---------- */
  function renderBeforeAfter(pairs) {
    var list = $('baList');
    list.textContent = '';
    pairs.forEach(function (p) {
      if (!p.before || !p.after) return;
      var li = document.createElement('li');
      [['ba-before', 'Before', p.before.replace(/^\s*[-•*]\s*/, '')], ['ba-after', 'After', p.after]].forEach(function (x) {
        var box = document.createElement('div');
        box.className = x[0];
        var tag = document.createElement('span');
        tag.className = 'ba-tag';
        tag.textContent = x[1];
        var text = document.createElement('p');
        text.textContent = x[2];
        box.appendChild(tag); box.appendChild(text);
        li.appendChild(box);
      });
      list.appendChild(li);
    });
    $('baBlock').hidden = !list.children.length;
  }

  /* ---------- edit before download ---------- */
  var paper = $('paper');
  var LIST_PATH = /^(.*\.(?:bullets|details|items)|certifications)\.(\d+)$/;
  function drawResume(focusPath, atEnd) {
    R.renderResume(paper, state.result.resume, state.tpl);
    if (state.editing) {
      paper.querySelectorAll('[data-path]').forEach(function (n) {
        n.setAttribute('contenteditable', 'plaintext-only');
        if (n.contentEditable !== 'plaintext-only') n.setAttribute('contenteditable', 'true');
        n.setAttribute('spellcheck', 'true');
      });
    }
    if (focusPath) {
      var target = paper.querySelector('[data-path="' + focusPath + '"]');
      if (target) {
        target.focus();
        var sel = window.getSelection(), range = document.createRange();
        range.selectNodeContents(target);
        range.collapse(!atEnd ? true : false);
        sel.removeAllRanges(); sel.addRange(range);
      }
    }
  }
  function setEditing(on) {
    state.editing = on;
    paper.classList.toggle('editing', on);
    $('editBar').hidden = !on;
    $('editBtn').setAttribute('aria-pressed', String(on));
    $('editBtn').textContent = on ? 'Editing…' : 'Edit resume';
    if (state.result) drawResume();
    updateUndo();
  }
  function edited() { return state.result && JSON.stringify(state.result.resume) !== JSON.stringify(state.original); }
  function updateUndo() { $('undoEdits').hidden = !edited(); }
  function listOf(path) {
    var m = LIST_PATH.exec(path);
    if (!m) return null;
    var keys = m[1].split('.'), obj = state.result.resume;
    keys.forEach(function (k) { obj = obj[/^\d+$/.test(k) ? Number(k) : k]; });
    return { arr: obj, index: Number(m[2]), base: m[1] };
  }
  var saveTimer = null;
  paper.addEventListener('input', function (e) {
    var n = e.target.closest && e.target.closest('[data-path]');
    if (!n || !state.editing) return;
    R.setField(state.result.resume, n.dataset.path, n.textContent.replace(/\s*\n\s*/g, ' '));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveSession(); updateUndo(); $('fileHint').textContent = 'Downloads as “' + fileBase() + '.docx”, with your edits.'; }, 300);
  });
  paper.addEventListener('keydown', function (e) {
    var n = e.target.closest && e.target.closest('[data-path]');
    if (!n || !state.editing || e.key !== 'Enter') return;
    e.preventDefault();
    var l = listOf(n.dataset.path);
    if (!l) { n.blur(); return; }
    // Enter in a bullet: split it at the cursor into two bullets.
    var sel = window.getSelection(), text = n.textContent, cut = text.length;
    if (sel.rangeCount && n.contains(sel.anchorNode)) {
      var r = document.createRange(); r.selectNodeContents(n); r.setEnd(sel.anchorNode, sel.anchorOffset);
      cut = r.toString().length;
    }
    l.arr.splice(l.index, 1, text.slice(0, cut).trim(), text.slice(cut).trim());
    drawResume(l.base + '.' + (l.index + 1));
    saveSession(); updateUndo();
  });
  paper.addEventListener('focusout', function (e) {
    var n = e.target.closest && e.target.closest('[data-path]');
    if (!n || !state.editing || n.textContent.trim()) return;
    var l = listOf(n.dataset.path);
    if (!l) return;
    // An emptied bullet is deleted once the visitor leaves it.
    setTimeout(function () {
      if (l.arr[l.index] !== undefined && !String(l.arr[l.index]).trim()) {
        l.arr.splice(l.index, 1);
        drawResume();
        saveSession(); updateUndo();
      }
    }, 0);
  });
  paper.addEventListener('paste', function (e) {
    if (!state.editing) return;
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData('text').replace(/\s*\n\s*/g, ' ');
    if (!document.execCommand('insertText', false, text)) {
      var sel = window.getSelection();
      if (sel.rangeCount) { sel.deleteFromDocument(); sel.getRangeAt(0).insertNode(document.createTextNode(text)); }
    }
  });
  $('editBtn').addEventListener('click', function () {
    if (!state.result) return;
    setEditing(!state.editing);
    if (state.editing) {
      var first = paper.querySelector('[data-path]');
      $('editBar').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (first) setTimeout(function () { first.focus(); }, 150);
    }
  });
  $('doneEdit').addEventListener('click', function () {
    setEditing(false);
    $('copyStatus').textContent = edited() ? 'Edits saved. Download Word or Save as PDF to get your updated resume.' : '';
    $('editBtn').focus();
  });
  $('undoEdits').addEventListener('click', function () {
    state.result.resume = JSON.parse(JSON.stringify(state.original));
    drawResume();
    saveSession(); updateUndo();
    $('fileHint').textContent = 'Downloads as “' + fileBase() + '.docx”. Use Save as PDF for a PDF copy.';
    $('copyStatus').textContent = 'Your edits were undone.';
  });

  /** "Jordan Reyes - Data Analyst Resume": the person's name and the job title they applied with. */
  function fileBase() {
    var name = (state.result.resume.name || '').trim();
    var job = (state.jobTitle || state.result.resume.headline || '').trim();
    var base = [name, job ? job + ' Resume' : 'Resume'].filter(Boolean).join(' - ');
    return base.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Resume';
  }
  $('dlDocx').addEventListener('click', function () {
    if (!state.result) return;
    var blob = X.buildDocx(state.result.resume, R, state.tpl);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileBase() + '.docx';
    a.textContent = 'Download';
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    $('copyStatus').textContent = 'Downloaded “' + fileBase() + '.docx”. Check your Downloads folder.';
  });
  $('dlPdf').addEventListener('click', function () {
    if (state.editing) setEditing(false);
    var old = document.title;
    document.title = fileBase();
    window.print();
    setTimeout(function () { document.title = old; }, 500);
  });
  $('again').addEventListener('click', function () {
    job.value = '';
    title.value = '';
    readiness();
    selectTab(0);
    $('tool').scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(function () { title.focus({ preventScroll: true }); }, 400);
  });

  /* ---------- template picker ---------- */
  function buildPicker() {
    var row = $('tplRow');
    TEMPLATES.forEach(function (t) {
      var label = document.createElement('label');
      label.className = 'tpl';
      var input = document.createElement('input');
      input.type = 'radio'; input.name = 'tpl'; input.value = t.id; input.id = 'tpl-' + t.id;
      input.checked = t.id === state.tpl;
      var thumb = document.createElement('span');
      thumb.className = 'tpl-thumb'; thumb.dataset.template = t.id; thumb.setAttribute('aria-hidden', 'true');
      for (var i = 0; i < 7; i++) thumb.appendChild(document.createElement('i'));
      var name = document.createElement('span'); name.className = 'tpl-name'; name.textContent = t.name;
      var desc = document.createElement('span'); desc.className = 'tpl-desc'; desc.textContent = t.desc;
      label.appendChild(input); label.appendChild(thumb); label.appendChild(name); label.appendChild(desc);
      row.appendChild(label);
      input.addEventListener('change', function () { if (input.checked) setTemplate(t.id, true); });
    });

    // The short version under the form, so visitors can choose before they start.
    var mini = $('tplMini');
    TEMPLATES.forEach(function (t) {
      var label = document.createElement('label');
      label.className = 'tpl-chip';
      label.title = t.desc;
      var input = document.createElement('input');
      input.type = 'radio'; input.name = 'tplMini'; input.value = t.id; input.id = 'tplm-' + t.id;
      input.checked = t.id === state.tpl;
      var name = document.createElement('span');
      name.textContent = t.name;
      label.appendChild(input); label.appendChild(name);
      mini.appendChild(label);
      input.addEventListener('change', function () { if (input.checked) setTemplate(t.id, false); });
    });
  }

  /** Keep both pickers, the preview and the saved choice in step. */
  function setTemplate(id, announce) {
    state.tpl = id;
    try { localStorage.setItem(TPL_KEY, id); } catch (e) { /* storage blocked */ }
    var a = $('tpl-' + id), b = $('tplm-' + id);
    if (a) a.checked = true;
    if (b) b.checked = true;
    if (state.result) drawResume();
    if (announce) $('copyStatus').textContent = R.template(id).name + ' template selected. Downloads use it too.';
  }
  buildPicker();

  // Bring back the last result after a refresh in the same tab.
  try {
    var saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null');
    if (saved && saved.data && saved.data.resume) showResult(saved.data, !!saved.demo, false, saved.jobTitle, saved.original);
  } catch (e) { /* nothing saved */ }

  readiness();
})();
