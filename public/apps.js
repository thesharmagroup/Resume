/* "My applications": tailored resumes kept in this browser only (localStorage), never on the server.
   Storage can be blocked or full (private windows, strict settings), so every call fails quietly. */
(function () {
  'use strict';
  var KEY = 'shortlist-apps';
  var MAX = 10;

  function read() {
    try {
      var list = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(list) ? list.filter(function (a) { return a && a.id && a.data && a.data.resume; }) : [];
    } catch (e) { return []; }
  }
  function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); return true; } catch (e) { return false; }
  }
  function newId() { return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /** Newest first. */
  function list() { return read(); }
  function get(id) { return read().filter(function (a) { return a.id === id; })[0] || null; }
  function add(entry) {
    var item = Object.assign({ id: newId(), savedAt: new Date().toISOString() }, entry);
    var all = [item].concat(read());
    // If storage is full, drop the oldest until it fits.
    while (all.length && !write(all)) all = all.slice(0, -1);
    return all.length ? item.id : null;
  }
  function update(id, patch) {
    var all = read();
    var changed = false;
    all = all.map(function (a) { if (a.id !== id) return a; changed = true; return Object.assign({}, a, patch); });
    if (changed) write(all);
  }
  function remove(id) { write(read().filter(function (a) { return a.id !== id; })); }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ } }
  /** Put back a list saved from list() before a delete or clear (the Undo button). */
  function restore(saved) { if (Array.isArray(saved)) write(saved); }

  window.ShortlistApps = { list: list, get: get, add: add, update: update, remove: remove, clear: clear, restore: restore, MAX: MAX };
})();
