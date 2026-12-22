/* The owner's admin page: sign in, today's numbers, the last 7 days, daily limits and a reset.
   Everything goes through /api/admin/*, which checks the owner cookie on the server. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var REFRESH_MS = 60000;
  var stats = null, timer = null;

  async function api(path, body) {
    var opts = body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
    var res = await fetch('/api/admin/' + path, opts);
    var data = {};
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) { var err = new Error(data.error || 'Something went wrong. Please try again.'); err.status = res.status; throw err; }
    return data;
  }

  function show(which) {
    $('loading').hidden = true;
    $('loginBox').hidden = which !== 'login';
    $('dash').hidden = which !== 'dash';
    $('signOut').hidden = which !== 'dash';
  }

  function dayLabel(day, today) {
    var p = day.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]);
    var label = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    return day === today ? label + ' (today)' : label;
  }

  function render(s) {
    stats = s;
    var t = s.today, lim = s.limits;
    $('resetsAt').textContent = 'Counts reset at ' + s.resets + '.';
    $('sUsed').textContent = String(t.used);
    $('sOf').textContent = 'of ' + lim.total;
    var pct = lim.total ? Math.min(100, Math.round(t.used / lim.total * 100)) : 100;
    $('sBar').style.width = pct + '%';
    $('sBar').className = t.used >= lim.total ? 'full' : '';
    $('sVisitors').textContent = String(t.visitors);
    $('sOwner').textContent = String(t.owner);
    if (document.activeElement !== $('limPer')) $('limPer').value = lim.perIp;
    if (document.activeElement !== $('limTotal')) $('limTotal').value = lim.total;

    var rows = $('weekRows'), max = Math.max(1, lim.total);
    s.days.forEach(function (d) { max = Math.max(max, d.used + d.owner); });
    rows.textContent = '';
    s.days.forEach(function (d) {
      var tr = document.createElement('tr');
      if (d.day === t.day) tr.className = 'today';
      [dayLabel(d.day, t.day), String(d.used), String(d.owner)].forEach(function (v) {
        var td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      });
      var chart = document.createElement('td'); chart.className = 'chart';
      var bar = document.createElement('span'); bar.className = 'wk-bar'; bar.setAttribute('aria-hidden', 'true');
      var a = document.createElement('i'); a.style.width = (d.used / max * 100) + '%';
      var b = document.createElement('i'); b.className = 'own'; b.style.width = (d.owner / max * 100) + '%';
      bar.appendChild(a); bar.appendChild(b); chart.appendChild(bar); tr.appendChild(chart);
      rows.appendChild(tr);
    });
  }

  async function loadStats() {
    try { render(await api('stats')); renderLinks((await api('links')).links); }
    catch (e) { if (e.status === 401) { stopRefresh(); show('login'); } }
  }

  /* ---------- personal links ---------- */
  function when(ms) {
    return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function linkUrl(id) { return location.origin + '/?r=' + id; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function renderLinks(links) {
    var ul = $('linkList');
    ul.textContent = '';
    if (!links.length) { ul.appendChild(el('li', 'ad-empty', 'No links yet. Make one above.')); return; }
    links.forEach(function (l) {
      var li = el('li', l.opens ? 'opened' : '');
      var top = el('div', 'lk-top');
      top.appendChild(el('b', null, l.label));
      top.appendChild(el('span', 'lk-state', l.opens
        ? 'Opened ' + l.opens + (l.opens === 1 ? ' time' : ' times') + '. First ' + when(l.first) + (l.opens > 1 ? ', last ' + when(l.last) : '') + '.'
        : 'Not opened yet'));
      li.appendChild(top);
      var row = el('div', 'lk-row');
      var code = el('code', 'lk-url', linkUrl(l.id));
      var copy = el('button', 'btn-white sm', 'Copy link'); copy.type = 'button';
      copy.addEventListener('click', function () {
        var done = function () { copy.textContent = 'Copied'; setTimeout(function () { copy.textContent = 'Copy link'; }, 1500); };
        if (navigator.clipboard) navigator.clipboard.writeText(linkUrl(l.id)).then(done, function () { selectText(code); });
        else selectText(code);
      });
      var del = el('button', 'btn-ghost sm', 'Delete'); del.type = 'button';
      del.addEventListener('click', async function () {
        if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'Delete for good?'; del.classList.add('ad-danger'); return; }
        try { renderLinks((await api('linkdel', { id: l.id })).links); setStatus('Link deleted.', false); }
        catch (e) { setStatus(e.message, true); }
      });
      row.appendChild(code); row.appendChild(copy); row.appendChild(del);
      li.appendChild(row);
      ul.appendChild(li);
    });
  }
  function selectText(node) { var r = document.createRange(); r.selectNodeContents(node); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  function setStatus(t, bad) { var s = $('linkStatus'); s.textContent = t; s.className = 'ad-status' + (bad ? ' bad' : ''); }
  $('linkForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var name = $('linkLabel').value.trim();
    if (!name) { setStatus('Type who the link is for.', true); $('linkLabel').focus(); return; }
    try {
      renderLinks((await api('linkadd', { label: name })).links);
      $('linkLabel').value = '';
      setStatus('Link made for ' + name + '. Copy it and send it to them.', false);
    } catch (err) { setStatus(err.message, true); }
  });
  function startRefresh() { stopRefresh(); timer = setInterval(function () { if (!document.hidden) loadStats(); }, REFRESH_MS); }
  function stopRefresh() { if (timer) clearInterval(timer); timer = null; }

  async function start() {
    try {
      var me = await api('me');
      if (!me.configured) {
        show('login');
        $('loginSub').textContent = 'The admin page isn’t set up yet. Add an ADMIN_PASSWORD secret (8+ characters) to the Worker in Cloudflare, then reload.';
        $('loginForm').hidden = true;
        return;
      }
      if (me.owner) { show('dash'); await loadStats(); startRefresh(); }
      else { show('login'); $('pw').focus(); }
    } catch (e) {
      show('login');
      $('loginErr').textContent = e.message; $('loginErr').hidden = false;
    }
  }

  $('loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var err = $('loginErr'), btn = $('loginBtn');
    err.hidden = true;
    if (!$('pw').value) { err.textContent = 'Enter your password.'; err.hidden = false; $('pw').focus(); return; }
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      await api('login', { password: $('pw').value });
      $('pw').value = '';
      show('dash'); await loadStats(); startRefresh();
    } catch (ex) {
      err.textContent = ex.message; err.hidden = false; $('pw').select();
    } finally { btn.disabled = false; btn.textContent = 'Sign in'; }
  });

  $('signOut').addEventListener('click', async function () {
    stopRefresh();
    try { await api('logout', {}); } catch (e) { /* the cookie is cleared either way on the next check */ }
    show('login'); $('pw').focus();
  });

  $('limForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var st = $('limStatus');
    st.className = 'ad-status';
    try {
      render(await api('limits', { perIp: Number($('limPer').value), total: Number($('limTotal').value) }));
      st.textContent = 'Saved. Each person gets ' + stats.limits.perIp + ' a day, and the whole site ' + stats.limits.total + '.';
    } catch (ex) { st.className = 'ad-status bad'; st.textContent = ex.message; }
  });

  $('resetBtn').addEventListener('click', function () {
    var t = stats ? stats.today : { used: 0, visitors: 0 };
    $('resetQ').textContent = 'This clears ' + t.used + (t.used === 1 ? ' visitor run' : ' visitor runs') + ' from ' + t.visitors + (t.visitors === 1 ? ' visitor' : ' visitors') + ' today. It can’t be undone.';
    $('resetConfirm').hidden = false; $('resetBtn').hidden = true; $('resetNo').focus();
  });
  $('resetNo').addEventListener('click', function () { $('resetConfirm').hidden = true; $('resetBtn').hidden = false; $('resetBtn').focus(); });
  $('resetYes').addEventListener('click', async function () {
    var st = $('resetStatus');
    st.className = 'ad-status';
    try {
      var r = await api('reset', {});
      render(r);
      st.textContent = 'Today’s counts were reset (' + r.cleared + (r.cleared === 1 ? ' visitor' : ' visitors') + ' cleared).';
    } catch (ex) { st.className = 'ad-status bad'; st.textContent = ex.message; }
    $('resetConfirm').hidden = true; $('resetBtn').hidden = false;
  });

  start();
})();
