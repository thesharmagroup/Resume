/* Personal links: when the page is opened from resume.sharmagroup.dev/?r=<code>, tell the site once (so the
   owner can see the link was opened), then take the code out of the address bar so a copied or forwarded
   address doesn't carry it. Link previews in chat apps don't run this, so they don't count as opens. */
(function () {
  'use strict';
  var url;
  try { url = new URL(location.href); } catch (e) { return; }
  var r = url.searchParams.get('r');
  if (!r) return;
  url.searchParams.delete('r');
  try { history.replaceState(null, '', url.pathname + (url.search || '') + url.hash); } catch (e) { /* old browser */ }
  if (!/^[a-z0-9]{8}$/.test(r)) return;
  var key = 'shortlist-opened-' + r;
  try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) { /* storage blocked: the server still dedupes */ }
  try {
    fetch('/api/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ r: r }), keepalive: true, credentials: 'same-origin' }).catch(function () {});
  } catch (e) { /* offline */ }
})();
