/* The resume tool: form, file upload, the call to /api/tailor, and the result actions. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var R = window.ShortlistRender, X = window.ShortlistDocx, SAMPLE = window.SHORTLIST_SAMPLE;
  var H = window.ShortlistHealth, Apps = window.ShortlistApps;
  var F = window.ShortlistFixit, I = window.ShortlistImprove, S = window.ShortlistSuggest;
  var MIN = { job: 200, resume: 300 };
  var MAX_PDF = 5 * 1024 * 1024;
  var STORE_KEY = 'shortlist-last';
  var TPL_KEY = 'shortlist-template';
  var TEMPLATES = window.SHORTLIST_TEMPLATES;

  var form = $('tool'), title = $('fTitle'), job = $('fJob'), resume = $('fResume'), fileInput = $('fFile');
  // Three chips, one field shown at a time (the box has one text line, as in the Fastshot design): 0 title, 1 job, 2 resume.
  var tabs = [$('tabTitle'), $('tabJob'), $('tabResume')], panels = [$('panelTitle'), $('panelJob'), $('panelResume')];
  var TAB = { title: 0, job: 1, resume: 2 };
  var state = { pdf: '', pdfName: '', busy: false, result: null, demo: false, tsWidget: null, jobTitle: '', tpl: savedTemplate(), viewTpl: '' };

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
  var fields = [title, job, resume];
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(i); fields[i].focus(); });
    t.addEventListener('keydown', function (e) {
      var n = tabs.length;
      if (e.key === 'ArrowRight') { e.preventDefault(); selectTab((i + 1) % n, true); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); selectTab((i + n - 1) % n, true); }
      if (e.key === 'Home') { e.preventDefault(); selectTab(0, true); }
      if (e.key === 'End') { e.preventDefault(); selectTab(n - 1, true); }
    });
  });
  // Enter in the job title goes on to the job posting instead of sending the form.
  title.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); selectTab(TAB.job); job.focus(); }
  });

  function readiness() {
    var hasJob = job.value.trim().length >= MIN.job;
    var hasResume = !!state.pdf || resume.value.trim().length >= MIN.resume;
    tabs[TAB.title].classList.toggle('done', !!title.value.trim());
    tabs[TAB.job].classList.toggle('done', hasJob);
    tabs[TAB.resume].classList.toggle('done', hasResume);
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
    if (!title.value.trim()) errors.push([title, 'Enter the job title you are applying for.', TAB.title]);
    if (job.value.trim().length < MIN.job) errors.push([job, 'Paste the full job description (the duties and requirements), not just a line.', TAB.job]);
    if (!state.pdf && resume.value.trim().length < MIN.resume) errors.push([resume, 'Paste your current resume, or upload it as a PDF or Word file.', TAB.resume]);
    [title, job, resume].forEach(clearFieldError);
    errors.forEach(function (e) { setFieldError(e[0], e[1]); });
    if (errors.length) {
      var first = errors[0];
      selectTab(first[2]);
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

  /** Plain text of a PDF, using a PDF reader that is only downloaded when someone uploads a PDF. */
  var pdfReader = null;
  async function pdfText(file) {
    if (!pdfReader) pdfReader = import('./vendor/pdftext.mjs');
    var lib = await pdfReader;
    var doc = await lib.getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    var out = await lib.extractText(doc, { mergePages: true });
    var text = Array.isArray(out.text) ? out.text.join('\n') : String(out.text || '');
    return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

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
    selectTab(TAB.resume);
    clearFieldError(resume);
    var name = file.name.toLowerCase();
    try {
      if (file.size > MAX_PDF) throw new Error('That file is over 5 MB. Save a smaller copy, or paste the text.');
      if (name.endsWith('.pdf') || file.type === 'application/pdf') {
        var head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
        if (!window.ShortlistLanding.looksLikePdf(head)) throw new Error('That file isn’t a real PDF. Save your resume again as a PDF or Word file, or paste the text.');
        // Read the PDF's text right here in the browser (most resumes are real text). It's sent like a
        // pasted resume: more reliable and cheaper than sending the file. Scanned PDFs (pictures of
        // paper, no text inside) still go to Claude as the file itself.
        $('filePill').hidden = false;
        $('fileName').textContent = 'Reading ' + file.name + '…';
        var text = '';
        try { text = await pdfText(file); } catch (e) { text = ''; }
        if (text.length >= MIN.resume) {
          resume.value = text;
          setPdf('', file.name);
          $('fileName').textContent = file.name + ' (text taken from your PDF, check it below)';
        } else {
          setPdf(await readAsBase64(file), file.name);
          $('fileName').textContent = file.name + ' (scanned PDF: Claude will read the page images)';
        }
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
    selectTab(TAB.resume);
    $('readyText').textContent = 'Example loaded';
  });

  /* ---------- Turnstile bot check (only when a site key is configured) ---------- */
  var siteKey = (document.querySelector('meta[name="turnstile-sitekey"]') || {}).content || '';
  if (siteKey && !previewHost) {
    window.onShortlistTurnstile = function () {
      var box = $('tsBox');
      box.hidden = false;
      // 'compact' fits phones narrower than the standard 300px widget.
      state.tsWidget = window.turnstile.render(box, { sitekey: siteKey, theme: 'light', size: innerWidth < 380 ? 'compact' : 'flexible' });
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
    try { if (state.coverTs != null && window.turnstile) window.turnstile.reset(state.coverTs); } catch (e) { /* widget gone */ }
    try { if (state.fixTs != null && window.turnstile) window.turnstile.reset(state.fixTs); } catch (e) { /* widget gone */ }
  }
  function coverCheckToken() {
    try { return state.coverTs != null && window.turnstile ? window.turnstile.getResponse(state.coverTs) || '' : ''; } catch (e) { return ''; }
  }
  /* The "I am human" check for the cover letter appears right in the letter section, and the letter
     starts by itself once it passes, so nobody has to scroll back up to the form to find it. */
  function askCoverCheck() {
    $('coverSec').hidden = false;
    $('coverTools').hidden = true;
    var wrap = $('coverTsWrap');
    wrap.hidden = false;
    if (!window.turnstile) {
      coverError('The “I am human” check didn’t load. Refresh the page, or turn off an ad blocker for this site, then try again.');
      return;
    }
    coverError('');
    if (state.coverTs == null) {
      state.coverTs = window.turnstile.render($('coverTs'), {
        sitekey: siteKey, theme: 'light', size: innerWidth < 380 ? 'compact' : 'flexible',
        callback: function () { writeCover(); }
      });
    } else {
      resetTurnstile();
    }
    wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* The same in-place check for "Suggest fixes", shown in the checklist; the request starts once it passes. */
  function fixCheckToken() {
    try { return state.fixTs != null && window.turnstile ? window.turnstile.getResponse(state.fixTs) || '' : ''; } catch (e) { return ''; }
  }
  function askFixCheck(then) {
    var wrap = $('fixTsWrap');
    wrap.hidden = false;
    if (!window.turnstile) { $('fixErr').textContent = 'The “I am human” check didn’t load. Refresh the page, or turn off an ad blocker for this site, then try again.'; $('fixErr').hidden = false; return; }
    if (state.fixTs == null) {
      state.fixTs = window.turnstile.render($('fixTs'), { sitekey: siteKey, theme: 'light', size: innerWidth < 380 ? 'compact' : 'flexible', callback: function () { then(); } });
    } else { resetTurnstile(); }
    wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
  function readLines(res, onLine, onChunk) {
    var reader = res.body.getReader(), dec = new TextDecoder(), buf = '';
    function pump() {
      return reader.read().then(function (r) {
        if (onChunk) onChunk();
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

  /* Usage bar: how many free rewrites this visitor and the whole site have left today. */
  function drawUsageRow(bar, num, u) {
    var pct = u.limit ? Math.min(100, Math.round(u.used / u.limit * 100)) : 100;
    bar.style.width = pct + '%';
    bar.className = u.left <= 0 ? 'full' : pct >= 60 ? 'warn' : '';
    num.textContent = u.used + ' of ' + u.limit + ' used';
  }
  async function refreshUsage() {
    try {
      var res = await fetch('/api/usage', { cache: 'no-store' });
      var type = res.headers.get('content-type') || '';
      if (!res.ok || type.indexOf('application/json') < 0) { hideUsage(); return; }
      var u = await res.json();
      if (!u.you || !u.site) { hideUsage(); return; }
      drawUsageRow($('uYouBar'), $('uYou'), u.you);
      if (u.you.unlimited) { $('uYouBar').style.width = '0%'; $('uYou').textContent = u.you.reason === 'pass' ? 'Unlimited (pass code)' : 'Unlimited (site owner)'; }
      drawUsageRow($('uSiteBar'), $('uSite'), u.site);
      var reset = $('uReset');
      reset.textContent = '';
      if (u.promo && u.promo.ends) {
        var b = document.createElement('b'); b.textContent = 'Free period: ' + u.you.limit + ' a day each until ' + u.promo.ends + '.';
        var after = u.promo.after && u.promo.after.perIp ? ' After that it’s ' + u.promo.after.perIp + ' a day each.' : '';
        reset.appendChild(b); reset.appendChild(document.createTextNode(after + ' Counts reset at 12 am. A resume or a cover letter uses 1.'));
      } else {
        reset.textContent = 'Resets at 12 am Newfoundland time. A resume or a cover letter uses 1.';
      }
      $('passWrap').hidden = !!u.you.unlimited;
      if (u.you.unlimited && !$('passBox').hidden && $('passMsg').className.indexOf('ok') < 0) $('passBox').hidden = true;
      // The toolbar label shows your count (where Fastshot shows its model name); it opens the details.
      $('usageBtnText').textContent = u.you.unlimited ? 'Unlimited rewrites' : u.you.used + ' of ' + u.you.limit + ' rewrites used today';
      $('usageBtn').setAttribute('aria-label', $('usageBtnText').textContent + '. Show details'); // the visible words first, for voice control
      $('usageBtn').hidden = false;
      $('usageSep').hidden = false;
    } catch (e) { hideUsage(); } // offline or a static preview: no counter, the form still works
  }
  function hideUsage() { $('usage').hidden = true; $('usageBtn').hidden = true; $('usageSep').hidden = true; $('usageBtn').setAttribute('aria-expanded', 'false'); }
  function setUsageOpen(open) { $('usage').hidden = !open; $('usageBtn').setAttribute('aria-expanded', String(open)); }
  $('usageBtn').addEventListener('click', function () { setUsageOpen($('usage').hidden); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('usage').hidden) { setUsageOpen(false); $('usageBtn').focus(); }
  });
  document.addEventListener('click', function (e) {
    if ($('usage').hidden || $('usage').contains(e.target) || $('usageBtn').contains(e.target)) return;
    setUsageOpen(false);
  });
  refreshUsage();

  /* A pass code (made by the owner for one person) removes the daily limit on this device. */
  $('passOpen').addEventListener('click', function () {
    var open = $('passBox').hidden;
    $('passBox').hidden = !open;
    $('passOpen').setAttribute('aria-expanded', String(open));
    if (open) $('passCode').focus();
  });
  $('passBox').addEventListener('submit', async function (e) {
    e.preventDefault();
    var msg = $('passMsg'), go = $('passGo'), code = $('passCode').value.trim();
    msg.className = 'pass-msg';
    if (!code) { msg.className = 'pass-msg bad'; msg.textContent = 'Type the pass code you were given.'; $('passCode').focus(); return; }
    go.disabled = true; msg.textContent = 'Checking…';
    try {
      var res = await fetch('/api/pass', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: code }) });
      var data = {};
      try { data = await res.json(); } catch (x) { data = {}; }
      if (!res.ok) throw new Error(data.error || 'That didn’t work. Please try again.');
      $('passCode').value = '';
      msg.className = 'pass-msg ok';
      msg.textContent = 'Pass added. This device has no daily limit now.';
      await refreshUsage();
      setTimeout(function () { $('passBox').hidden = true; }, 3500);
    } catch (ex) {
      msg.className = 'pass-msg bad';
      msg.textContent = ex.message || 'That didn’t work. Please check your connection and try again.';
      $('passCode').select();
    } finally { go.disabled = false; }
  });

  async function callApi(body, path) {
    try { return await sendToApi(body, path); } finally { refreshUsage(); }
  }
  // Waiting limits: the server sends a small "still working" line every few seconds, so a long silence means
  // the connection is stuck; the total cap stops the working screen from ever running forever.
  var IDLE_MS = 75000, TOTAL_MS = 300000;
  var NETWORK_ERR = { message: 'We couldn’t reach Shortlist. Check your internet connection, then try again.' };
  var TIMEOUT_ERR = { message: 'This is taking much longer than usual, so we stopped waiting. Please try again in a minute.' };
  async function sendToApi(body, path) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null, why = '', idle = null;
    var total = ctrl ? setTimeout(function () { why = 'total'; ctrl.abort(); }, TOTAL_MS) : null;
    function poke() { if (!ctrl) return; clearTimeout(idle); idle = setTimeout(function () { why = 'idle'; ctrl.abort(); }, IDLE_MS); }
    try {
      poke();
      return await readAnswer(body, path, ctrl, poke, function () { return why; });
    } finally { clearTimeout(total); clearTimeout(idle); }
  }
  async function readAnswer(body, path, ctrl, poke, why) {
    var res;
    try {
      res = await fetch(path || '/api/tailor', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl ? ctrl.signal : undefined
      });
    } catch (e) { throw why() ? TIMEOUT_ERR : NETWORK_ERR; }
    poke();
    var type = res.headers.get('content-type') || '';
    if (type.indexOf('application/x-ndjson') >= 0) {
      var final = null;
      try {
        await readLines(res, function (line) {
          var msg;
          try { msg = JSON.parse(line); } catch (e) { return; }
          if (msg.t === 'done' || msg.t === 'error') final = msg;
        }, poke);
      } catch (e) { if (why()) throw TIMEOUT_ERR; }
      if (!final) throw { message: 'The connection dropped before your resume was ready. Please try again.' };
      if (final.t === 'error') throw { message: final.error + (final.detail ? '\nDetails: ' + final.detail : ''), fields: final.fields };
      return final.data;
    }
    if (type.indexOf('application/json') >= 0) {
      var data = await res.json();
      throw { message: data.error || 'Something went wrong. Please try again.', fields: data.fields, status: res.status };
    }
    // Anything else (an HTML error page, a missing route) is a server problem: say so, never show the demo.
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
    showResult(data, demo, true, body.title, null, null, null, { jobText: body.job });
    // Keep a copy in this browser's "My applications" list.
    state.appId = Apps.add({ jobTitle: body.title, employer: data.report.employer || '', tpl: state.viewTpl, demo: demo, data: state.result, original: state.original, jobText: body.job, cover: null });
    saveSession();
    renderApps();
  });

  /* ---------- result ---------- */
  function showResult(data, demo, scroll, jobTitle, original, appId, tplId, extra) {
    extra = extra || {};
    state.result = data;
    state.changes = I.pairPaths(data.resume, data.report.rewrites || []); // for "Review every change"
    state.jobText = extra.jobText || '';
    state.cover = extra.cover || null;
    state.fixes = extra.fixes || null;
    state.appId = appId || null;
    setViewTemplate(R.template(tplId || state.tpl).id, true);
    state.original = original || JSON.parse(JSON.stringify(data.resume)); // Claude's version, for "Undo my edits"
    state.jobTitle = jobTitle || data.resume.headline || '';
    state.demo = demo;
    $('demoNote').hidden = !demo;
    setEditing(false);
    drawResume();
    R.renderReport(data, $);
    S.refresh(); // gap suggestions sit inside the list renderReport just rebuilt
    showCover();
    $('result').hidden = false;
    $('fileHint').textContent = 'Downloads as “' + fileBase() + '.docx” or “' + fileBase() + '.pdf”.';
    $('copyStatus').textContent = '';
    saveSession();
    if (scroll) {
      $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(function () { $('resultTitle').focus({ preventScroll: true }); }, 400);
    }
  }

  function saveSession() {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ data: state.result, demo: state.demo, jobTitle: state.jobTitle, original: state.original, appId: state.appId, viewTpl: state.viewTpl, jobText: state.jobText, cover: state.cover, fixes: state.fixes }));
    } catch (e) { /* storage blocked or full */ }
    if (state.appId) Apps.update(state.appId, { data: state.result, tpl: state.viewTpl, cover: state.cover, fixes: state.fixes });
  }

  /* ---------- review every change: keep the rewritten line or go back to the original ---------- */
  function renderReview() {
    var ch = state.changes || [];
    I.renderReview($('baList'), $('baSum'), ch, state.result.resume, chooseChange);
    $('baBlock').hidden = !ch.length;
    var link = $('baLink');
    link.hidden = !ch.length;
    link.textContent = 'Review all ' + ch.length + ' changes: keep or undo each ↓';
  }
  function chooseChange(c, which) {
    // Remember the visitor's filled-in numbers, so going back to the rewritten line keeps them.
    var now = I.getField(state.result.resume, c.path);
    if (which === 'original' && I.isAfter(now, c.after)) c.filled = now;
    R.setField(state.result.resume, c.path, which === 'new' ? (c.filled || c.after) : c.before);
    drawResume();
    saveSession(); updateUndo();
  }

  /* ---------- fix-it checklist and [X] number blanks ---------- */
  function renderFixit() {
    var items = F.check(state.result.resume, { jobTitle: state.jobTitle });
    I.renderFixit($('fixList'), $('fixCount'), $('fixDone'), items, jumpToLine, S.decorateLine);
    var n = F.countBlanks(state.result.resume);
    $('blankBar').hidden = !n;
    $('blankTitle').textContent = n === 1 ? '1 number to fill in.' : n + ' numbers to fill in.';
  }
  function jumpToLine(path) {
    if (!state.editing) setEditing(true);
    I.focusLine(paper, path);
  }
  function firstBlankPath() {
    var item = F.check(state.result.resume, {}).filter(function (i) { return i.id === 'blanks'; })[0];
    return item ? item.lines[0].path : '';
  }
  /** Downloads and the cover letter wait until every [X] has a real number. */
  function blanksBlock() {
    var n = state.result ? F.countBlanks(state.result.resume) : 0;
    if (!n) return false;
    $('copyStatus').textContent = 'Fill in ' + (n === 1 ? 'the [X] number' : 'the ' + n + ' [X] numbers') + ' first, so no placeholder reaches an employer.';
    var bar = $('blankBar');
    bar.scrollIntoView({ block: 'center', behavior: 'smooth' });
    bar.classList.remove('flash'); void bar.offsetWidth; bar.classList.add('flash');
    return true;
  }
  S.init({
    $: $, state: state, F: F, I: I, R: R, callApi: callApi,
    changed: function (msg) { drawResume(); saveSession(); updateUndo(); if (msg) $('fixStatus').textContent = msg; },
    needsCheck: function () { return !!siteKey && !previewHost && !state.demo; },
    token: function () { return turnstileToken() || coverCheckToken() || fixCheckToken(); },
    askCheck: function (kind, then) { askFixCheck(then); },
    resetChecks: resetTurnstile,
    demo: function () { return previewHost || state.demo; }
  });
  $('fillBlanks').addEventListener('click', function () { var p = firstBlankPath(); if (p) jumpToLine(p); });

  /* ---------- edit before download ---------- */
  var paper = $('paper');
  var LIST_PATH = /^(.*\.(?:bullets|details|items)|certifications)\.(\d+)$/;
  function drawResume(focusPath, atEnd) {
    R.renderResume(paper, state.result.resume, state.viewTpl);
    I.markBlanks(paper);
    renderHealth();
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
    saveTimer = setTimeout(function () { saveSession(); updateUndo(); renderHealth(); $('fileHint').textContent = 'Downloads as “' + fileBase() + '.docx”, with your edits.'; }, 300);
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
  paper.addEventListener('click', function (e) {
    var m = e.target.closest && e.target.closest('mark.blank');
    if (!m || !state.editing) return;
    var sel = window.getSelection(), range = document.createRange();
    range.selectNodeContents(m); sel.removeAllRanges(); sel.addRange(range);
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
    $('copyStatus').textContent = edited() ? 'Edits saved. Download Word or PDF to get your updated resume.' : '';
    $('editBtn').focus();
  });
  $('undoEdits').addEventListener('click', function () {
    state.result.resume = JSON.parse(JSON.stringify(state.original));
    drawResume();
    saveSession(); updateUndo();
    $('fileHint').textContent = 'Downloads as “' + fileBase() + '.docx” or “' + fileBase() + '.pdf”.';
    $('copyStatus').textContent = 'Your edits were undone.';
  });

  /* ---------- ATS health check ---------- */
  function renderHealth() {
    if (!state.result) return;
    var results = H.check(state.result.resume), sum = H.summary(results);
    var order = { fail: 0, warn: 1, ok: 2 };
    var list = $('healthList');
    list.textContent = '';
    results.slice().sort(function (a, b) { return order[a.level] - order[b.level]; }).forEach(function (r) {
      var li = document.createElement('li');
      li.className = 'h-' + r.level;
      var mark = document.createElement('span');
      mark.className = 'h-mark';
      mark.textContent = r.level === 'ok' ? '✓' : r.level === 'warn' ? '!' : '✕';
      mark.setAttribute('aria-hidden', 'true');
      var body = document.createElement('span');
      body.className = 'h-body';
      var t = document.createElement('b');
      t.textContent = r.title;
      var sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = r.level === 'ok' ? ' (passed): ' : r.level === 'warn' ? ' (worth fixing): ' : ' (must fix): ';
      var d = document.createElement('span');
      d.className = 'h-detail';
      d.textContent = r.detail;
      body.appendChild(t); body.appendChild(sr); body.appendChild(d);
      li.appendChild(mark); li.appendChild(body);
      list.appendChild(li);
    });
    $('healthCount').textContent = sum.toFix ? sum.passed + ' of ' + sum.total + ' passed' : 'All ' + sum.total + ' passed';
    $('healthCount').className = 'h-count' + (sum.toFix ? ' some' : ' all');
    renderFixit();
    renderReview();
    R.renderScore(state.result, $, false);
    S.refresh();
  }

  /* ---------- My applications (this browser only) ---------- */
  function renderApps() {
    var items = Apps.list(), list = $('appsList');
    list.textContent = '';
    items.forEach(function (a) {
      var li = document.createElement('li');
      if (a.id === state.appId) li.className = 'current';
      var info = document.createElement('div');
      info.className = 'app-info';
      var t = document.createElement('b');
      t.textContent = a.jobTitle || a.data.resume.headline || 'Resume';
      var meta = document.createElement('span');
      var when = '';
      try { when = new Date(a.savedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { when = ''; }
      meta.textContent = [a.employer, when, a.demo ? 'sample' : ''].filter(Boolean).join(' · ');
      info.appendChild(t); info.appendChild(meta);
      var open = document.createElement('button');
      open.type = 'button'; open.className = 'btn-white sm'; open.textContent = a.id === state.appId ? 'Showing' : 'Open';
      open.disabled = a.id === state.appId;
      open.setAttribute('aria-label', open.textContent + ' the ' + t.textContent + ' resume'); // starts with the visible word, for voice control
      open.addEventListener('click', function () {
        var entry = Apps.get(a.id);
        if (!entry) return renderApps();
        showResult(entry.data, !!entry.demo, true, entry.jobTitle, entry.original, entry.id, entry.tpl, { jobText: entry.jobText, cover: entry.cover, fixes: entry.fixes });
        renderApps();
      });
      var del = document.createElement('button');
      del.type = 'button'; del.className = 'btn-ghost sm'; del.textContent = 'Delete';
      del.setAttribute('aria-label', 'Delete the ' + t.textContent + ' resume from this browser');
      del.addEventListener('click', function () {
        var saved = Apps.list();
        Apps.remove(a.id);
        if (a.id === state.appId) state.appId = null;
        $('copyStatus').textContent = '';
        offerUndo(saved, 'Deleted “' + t.textContent + '”.');
      });
      var btns = document.createElement('div');
      btns.className = 'app-btns';
      btns.appendChild(open); btns.appendChild(del);
      li.appendChild(info); li.appendChild(btns);
      list.appendChild(li);
    });
    $('apps').hidden = !items.length && $('appsUndo').hidden; // stays open while Undo is offered
    $('appsLink').hidden = !items.length;
    $('appsLinkA').textContent = items.length === 1 ? 'You have 1 saved resume ↓' : 'You have ' + items.length + ' saved resumes ↓';
  }
  $('appsClear').addEventListener('click', function () {
    var saved = Apps.list();
    Apps.clear();
    state.appId = null;
    offerUndo(saved, saved.length === 1 ? 'Cleared 1 saved resume.' : 'Cleared ' + saved.length + ' saved resumes.');
  });

  /* Delete and Clear all can be undone for 10 seconds; after that the removal stands. */
  var undo = { saved: null, timer: 0 };
  var UNDO_MS = 10000;
  function offerUndo(saved, message) {
    clearTimeout(undo.timer);
    undo.saved = saved;
    $('appsUndoText').textContent = message;
    $('appsUndo').hidden = false;
    renderApps();
    $('appsUndoBtn').focus(); // the button that was pressed is gone, so focus lands on Undo
    undo.timer = setTimeout(endUndo, UNDO_MS);
  }
  function endUndo() {
    clearTimeout(undo.timer);
    undo.saved = null;
    $('appsUndo').hidden = true;
    renderApps();
  }
  $('appsUndoBtn').addEventListener('click', function () {
    if (undo.saved) Apps.restore(undo.saved);
    endUndo();
    var first = $('appsList').querySelector('button');
    if (first) first.focus(); else title.focus();
  });

  /* ---------- cover letter ---------- */
  var letter = $('letter');
  function showCover() {
    var has = !!state.cover;
    $('coverSec').hidden = !has;
    $('coverBtn').textContent = has ? 'View cover letter' : 'Write cover letter';
    if (has) drawLetter();
  }
  function todayText() {
    try { return new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }); } catch (e) { return ''; }
  }
  function drawLetter() {
    var r = state.result.resume, c = state.cover;
    letter.textContent = '';
    letter.dataset.template = state.viewTpl;
    var add = function (tag, cls, text, key) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      n.textContent = text;
      if (key != null) {
        n.dataset.cover = key;
        n.setAttribute('contenteditable', 'plaintext-only');
        if (n.contentEditable !== 'plaintext-only') n.setAttribute('contenteditable', 'true');
        n.setAttribute('spellcheck', 'true');
      }
      letter.appendChild(n);
      return n;
    };
    add('h3', 'r-name', r.name || 'Your Name');
    var contact = R.parts.contactLine(r);
    if (contact) add('p', 'r-contact', contact);
    add('p', 'l-date', todayText());
    if (state.result.report.employer) add('p', 'l-to', 'Hiring Manager, ' + state.result.report.employer);
    add('p', 'l-greet', c.greeting, 'greeting');
    c.paragraphs.forEach(function (t, i) { add('p', 'l-para', t, 'p' + i); });
    add('p', 'l-close', c.closing, 'closing');
    add('p', 'l-sign', c.signature, 'signature');
  }
  letter.addEventListener('input', function (e) {
    var n = e.target.closest && e.target.closest('[data-cover]');
    if (!n || !state.cover) return;
    var key = n.dataset.cover, text = n.textContent.replace(/\s*\n\s*/g, ' ');
    if (key.charAt(0) === 'p' && /^p\d+$/.test(key)) state.cover.paragraphs[Number(key.slice(1))] = text;
    else state.cover[key] = text;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveSession, 300);
  });
  letter.addEventListener('paste', function (e) {
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData('text').replace(/\s*\n\s*/g, ' ');
    if (!document.execCommand('insertText', false, text)) {
      var sel = window.getSelection();
      if (sel.rangeCount) { sel.deleteFromDocument(); sel.getRangeAt(0).insertNode(document.createTextNode(text)); }
    }
  });
  function setCoverBusy(on) {
    $('coverWorking').hidden = !on;
    $('coverBtn').disabled = on;
    $('coverAgain').disabled = on;
    if (on) $('coverSec').hidden = false;
    letter.hidden = on || !state.cover; // no empty letter box when nothing was written
    $('coverTools').hidden = on || !state.cover;
  }
  function coverError(msg) {
    var p = $('coverErr');
    p.textContent = msg || '';
    p.hidden = !msg;
  }
  async function writeCover() {
    if (!state.result) return;
    coverError('');
    if (blanksBlock()) return; // the letter should use the real numbers
    if (!state.jobText) {
      $('coverSec').hidden = false;
      $('coverTools').hidden = true;
      coverError('The job description for this resume wasn’t saved (it was made before cover letters were added). Tailor the resume again, then write the letter.');
      return;
    }
    var token = '';
    if (siteKey && !previewHost && !state.demo) {
      token = turnstileToken() || coverCheckToken();
      if (!token) { askCoverCheck(); return; }
    }
    $('coverTsWrap').hidden = true;
    setCoverBusy(true);
    $('coverSec').scrollIntoView({ behavior: 'smooth', block: 'start' });
    var cover = null;
    try {
      if (previewHost || state.demo) {
        await new Promise(function (r) { setTimeout(r, 1500); });
        cover = JSON.parse(JSON.stringify(SAMPLE.cover));
      } else {
        cover = await callApi({
          title: state.jobTitle, job: state.jobText, employer: state.result.report.employer || '',
          resume: state.result.resume, website: $('fWebsite').value, turnstile: token
        }, '/api/cover');
      }
    } catch (err) {
      setCoverBusy(false);
      resetTurnstile();
      coverError((err && err.message) || 'We couldn’t write the cover letter. Please try again.');
      return;
    }
    resetTurnstile();
    state.cover = cover;
    setCoverBusy(false);
    showCover();
    saveSession();
    setTimeout(function () { $('coverTitle').focus({ preventScroll: true }); }, 300);
  }
  $('coverBtn').addEventListener('click', function () {
    if (state.cover) { $('coverSec').hidden = false; $('coverSec').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    writeCover();
  });
  $('coverAgain').addEventListener('click', writeCover);
  function coverFileBase() { return fileBase().replace(/ Resume$/, '') + ' Cover Letter'; }
  $('dlCover').addEventListener('click', function () {
    if (!state.cover) return;
    if (/\[X\]/.test(JSON.stringify(state.cover))) { $('coverStatus').textContent = 'Your letter has an [X] placeholder. Click it in the letter and type the number first.'; return; }
    var blob = X.buildLetterDocx(state.result.resume, state.cover, {
      date: todayText(), to: state.result.report.employer ? 'Hiring Manager, ' + state.result.report.employer : ''
    }, R, state.viewTpl);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = coverFileBase() + '.docx';
    a.textContent = 'Download'; a.hidden = true;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    $('coverStatus').textContent = 'Downloaded “' + coverFileBase() + '.docx”.';
  });
  $('pdfCover').addEventListener('click', async function () {
    if (!state.cover) return;
    if (/\[X\]/.test(JSON.stringify(state.cover))) { $('coverStatus').textContent = 'Your letter has an [X] placeholder. Click it in the letter and type the number first.'; return; }
    var btn = this, label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Making PDF…';
    try {
      var blob = await window.ShortlistPdf.letter(state.result.resume, state.cover, {
        date: todayText(), to: state.result.report.employer ? 'Hiring Manager, ' + state.result.report.employer : ''
      }, R, coverFileBase());
      saveBlob(blob, coverFileBase() + '.pdf');
      $('coverStatus').textContent = 'Downloaded “' + coverFileBase() + '.pdf”.';
    } catch (e) {
      printFallback(coverFileBase(), true);
    } finally { btn.disabled = false; btn.textContent = label; }
  });

  /** "Jordan Reyes - Data Analyst Resume": the person's name and the job title they applied with. */
  function fileBase() {
    var name = (state.result.resume.name || '').trim();
    var job = (state.jobTitle || state.result.resume.headline || '').trim();
    var base = [name, job ? job + ' Resume' : 'Resume'].filter(Boolean).join(' - ');
    return base.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Resume';
  }
  $('dlDocx').addEventListener('click', function () {
    if (!state.result || blanksBlock()) return;
    var blob = X.buildDocx(state.result.resume, R, state.viewTpl);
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
  /** Save a file the visitor made (Word or PDF) with a given name. */
  function saveBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.textContent = 'Download'; a.hidden = true;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /** The print window, only if the PDF tool could not load (offline, blocked). */
  function printFallback(title, letterOnly) {
    var old = document.title;
    document.title = title;
    document.body.classList.toggle('print-letter', !!letterOnly);
    window.print();
    setTimeout(function () { document.title = old; document.body.classList.remove('print-letter'); }, 800);
  }
  $('dlPdf').addEventListener('click', async function () {
    if (!state.result || blanksBlock()) return;
    if (state.editing) setEditing(false);
    var btn = this, label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Making PDF…';
    try {
      var blob = await window.ShortlistPdf.resume(state.result.resume, R, state.viewTpl, fileBase());
      saveBlob(blob, fileBase() + '.pdf');
      $('copyStatus').textContent = 'Downloaded “' + fileBase() + '.pdf”. Check your Downloads folder.';
    } catch (e) {
      printFallback(fileBase(), false);
    } finally { btn.disabled = false; btn.textContent = label; }
  });
  $('again').addEventListener('click', function () {
    job.value = '';
    title.value = '';
    readiness();
    selectTab(0);
    $('tool').scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(function () { title.focus({ preventScroll: true }); }, 400);
  });

  /* There is one resume design now; these keep the preview, the Word file and saved results in step with it. */
  function setNextTemplate(id) {
    state.tpl = id;
    try { localStorage.setItem(TPL_KEY, id); } catch (e) { /* storage blocked */ }
    var b = $('tplm-' + id);
    if (b) b.checked = true;
  }
  function setViewTemplate(id, quiet) {
    state.viewTpl = id;
    var a = $('tpl-' + id);
    if (a) a.checked = true;
    if (state.result) { drawResume(); if (state.cover) drawLetter(); }
    if (state.appId) Apps.update(state.appId, { tpl: id });
    if (!quiet) {
      setNextTemplate(id);
    }
  }

  // Bring back the last result after a refresh in the same tab.
  try {
    var saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null');
    if (saved && saved.data && saved.data.resume) showResult(saved.data, !!saved.demo, false, saved.jobTitle, saved.original, saved.appId, saved.viewTpl, { jobText: saved.jobText, cover: saved.cover, fixes: saved.fixes });
  } catch (e) { /* nothing saved */ }

  renderApps();
  readiness();
})();
