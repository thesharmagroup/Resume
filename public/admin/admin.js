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
    $('sPass').textContent = String(t.pass || 0);
    var base = lim.base || lim; // the normal limits; a free period's higher cap is shown on its own card
    if (document.activeElement !== $('limPer')) $('limPer').value = base.perIp;
    if (document.activeElement !== $('limTotal')) $('limTotal').value = base.total;
    $('promoCard').hidden = !lim.promo;
    $('limSub').textContent = lim.promo
      ? 'These are the normal limits. They come back by themselves when the free period ends. Changes save straight away.'
      : 'Changes apply straight away, with no redeploy. A resume or a cover letter uses one run.';
    if (lim.promo) {
      $('promoText').textContent = 'Each person gets ' + lim.promo.perIp + ' a day and the whole site ' + lim.promo.total + ', until ' + lim.promo.ends + ' Newfoundland time. Then it goes back to ' + base.perIp + ' per person and ' + base.total + ' for the site by itself.';
    }

    var rows = $('weekRows'), max = Math.max(1, lim.total);
    s.days.forEach(function (d) { max = Math.max(max, d.used + d.owner + (d.pass || 0)); });
    rows.textContent = '';
    s.days.forEach(function (d) {
      var tr = document.createElement('tr');
      if (d.day === t.day) tr.className = 'today';
      [dayLabel(d.day, t.day), String(d.used), String(d.owner + (d.pass || 0))].forEach(function (v) {
        var td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      });
      var chart = document.createElement('td'); chart.className = 'chart';
      var bar = document.createElement('span'); bar.className = 'wk-bar'; bar.setAttribute('aria-hidden', 'true');
      var a = document.createElement('i'); a.style.width = (d.used / max * 100) + '%';
      var b = document.createElement('i'); b.className = 'own'; b.style.width = ((d.owner + (d.pass || 0)) / max * 100) + '%';
      bar.appendChild(a); bar.appendChild(b); chart.appendChild(bar); tr.appendChild(chart);
      rows.appendChild(tr);
    });
  }

  async function loadStats() {
    try { render(await api('stats')); }
    catch (e) { if (e.status === 401) { stopRefresh(); show('login'); } }
  }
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
      if (me.owner) { show('dash'); await loadStats(); loadPasses(); startRefresh(); }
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
      show('dash'); await loadStats(); loadPasses(); startRefresh();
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
      var saved = stats.limits.base || stats.limits;
      st.textContent = stats.limits.promo
        ? 'Saved. After the free period, each person gets ' + saved.perIp + ' a day, and the whole site ' + saved.total + '.'
        : 'Saved. Each person gets ' + saved.perIp + ' a day, and the whole site ' + saved.total + '.';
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

  /* ---- free period ---- */
  $('promoEnd').addEventListener('click', function () {
    var base = stats && stats.limits.base ? stats.limits.base : { perIp: 0, total: 0 };
    $('promoQ').textContent = 'Visitors go back to ' + base.perIp + ' a day each and ' + base.total + ' for the site straight away. The free period can’t be turned back on from here.';
    $('promoConfirm').hidden = false; $('promoEnd').hidden = true; $('promoNo').focus();
  });
  $('promoNo').addEventListener('click', function () { $('promoConfirm').hidden = true; $('promoEnd').hidden = false; $('promoEnd').focus(); });
  $('promoYes').addEventListener('click', async function () {
    var st = $('promoStatus');
    st.className = 'ad-status';
    try { render(await api('promoend', {})); $('limStatus').className = 'ad-status'; $('limStatus').textContent = 'The free period has ended. The normal limits are back.'; }
    catch (ex) { st.className = 'ad-status bad'; st.textContent = ex.message; }
    $('promoConfirm').hidden = true; $('promoEnd').hidden = false;
  });

  /* ---- pass codes ---- */
  function shortDate(ms) {
    return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function drawPasses(list) {
    var ul = $('passList');
    ul.textContent = '';
    if (!list.length) {
      var none = document.createElement('li'); none.className = 'empty'; none.textContent = 'No pass codes yet.'; ul.appendChild(none);
      return;
    }
    list.forEach(function (p) {
      var li = document.createElement('li');
      var who = document.createElement('span'); who.className = 'who'; who.textContent = p.label;
      var when = document.createElement('span'); when.className = 'when'; when.textContent = 'Made ' + shortDate(p.created);
      var off = document.createElement('button'); off.type = 'button'; off.className = 'btn-ghost sm'; off.textContent = 'Switch off';
      off.addEventListener('click', function () { confirmOff(li, p); });
      li.appendChild(who); li.appendChild(when); li.appendChild(off);
      ul.appendChild(li);
    });
  }
  function confirmOff(li, p) {
    li.textContent = '';
    var q = document.createElement('span'); q.className = 'who'; q.textContent = 'Switch off ' + p.label + '’s code? It stops working on all their devices.';
    var yes = document.createElement('button'); yes.type = 'button'; yes.className = 'btn-white sm ad-danger'; yes.textContent = 'Switch off ' + p.label + '’s code';
    var no = document.createElement('button'); no.type = 'button'; no.className = 'btn-ghost sm'; no.textContent = 'Cancel';
    yes.addEventListener('click', async function () {
      var st = $('passStatus'); st.className = 'ad-status';
      try { drawPasses((await api('passdel', { id: p.id })).passes); st.textContent = p.label + '’s code is switched off.'; $('newCode').hidden = true; }
      catch (ex) { st.className = 'ad-status bad'; st.textContent = ex.message; }
    });
    no.addEventListener('click', loadPasses);
    li.appendChild(q); li.appendChild(yes); li.appendChild(no);
    no.focus();
  }
  async function loadPasses() {
    try { drawPasses((await api('passes')).passes); }
    catch (ex) { $('passStatus').className = 'ad-status bad'; $('passStatus').textContent = ex.message; }
  }
  $('passForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    var st = $('passStatus'), name = $('passName').value.trim();
    st.className = 'ad-status'; st.textContent = '';
    if (!name) { st.className = 'ad-status bad'; st.textContent = 'Type a name for the code, like the person’s first name.'; $('passName').focus(); return; }
    try {
      var r = await api('passadd', { label: name });
      $('newCodeFor').textContent = name;
      $('newCodeVal').textContent = r.code;
      $('newCode').hidden = false;
      $('passName').value = '';
      drawPasses(r.passes);
      $('copyCode').textContent = 'Copy';
      $('copyCode').focus();
    } catch (ex) { st.className = 'ad-status bad'; st.textContent = ex.message; }
  });
  $('copyCode').addEventListener('click', async function () {
    try { await navigator.clipboard.writeText($('newCodeVal').textContent); $('copyCode').textContent = 'Copied'; }
    catch (e) {
      var r = document.createRange(); r.selectNodeContents($('newCodeVal'));
      var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      $('copyCode').textContent = 'Selected: press Ctrl+C';
    }
  });

  start();
})();
