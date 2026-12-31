/* The first screen's extras, from the Corvana design: the pixel heartbeat that runs behind the prompt box, and the
   dots under the swipeable panel strip on phones. Pure helpers are on window.ShortlistBeat for the tests. */
(function (window, document) {
  'use strict';

  var GRID = 9.6;   // reference px between pixel centres (the design's 1514-wide frame)
  var PX = 6.2;     // pixel size
  var HALF = 757;   // half the frame width
  var PEAK_ROW = -6;

  // One heartbeat as columns of pixels: [steps from the tall R spike, top row, bottom row]. Rows count from the line,
  // negative is up. A small P bump, a Q dip, the R spike (about 60 up), the S drop (about 47 down), then a T bump.
  var BEAT = [[-6, -1, -1], [-5, -2, -1], [-4, -1, -1], [-3, 0, 0], [-2, 0, 0], [-1, 0, 1], [0, PEAK_ROW, 1],
    [1, -2, 5], [2, 3, 5], [3, 0, 2], [4, 0, 0], [5, -1, -1], [6, -2, -1], [7, -2, -1], [8, -1, -1]];
  // In grid steps from the middle: two beats on each side of the box. WIDE is the desktop trace (the box is about
  // 814 wide, so the beats start past 432); NARROW is the phone trace, drawn as a band above the box.
  var WIDE = { centres: [-68, -53, 53, 68], half: HALF, fadeFrom: 690, fadeLen: 70 };
  var NARROW = { centres: [-30, -14, 14, 30], half: 460, fadeFrom: 400, fadeLen: 60 };

  function pixels(o) {
    o = o || WIDE;
    // full strength through the middle, fading to faint dots at both ends
    var strength = function (d) { return d <= o.fadeFrom ? 1 : Math.max(0.2, 1 - (d - o.fadeFrom) / o.fadeLen); };
    var out = [], taken = {};
    o.centres.forEach(function (c) {
      BEAT.forEach(function (col) {
        var k = c + col[0];
        taken[k] = true;
        for (var r = col[1]; r <= col[2]; r++) out.push({ k: k, r: r, a: strength(Math.abs(k) * GRID), line: r === 0 });
      });
    });
    var last = Math.floor(o.half / GRID), sparse = o.fadeFrom + o.fadeLen / 2;
    for (var k = -last; k <= last; k++) {
      if (taken[k]) continue;
      var d = Math.abs(k) * GRID;
      if (d > sparse && k % 3) continue;          // sparse dots at the very ends
      if (d > o.fadeFrom && d <= sparse && k % 2) continue;
      out.push({ k: k, r: 0, a: strength(d), line: true });
    }
    return out;
  }

  function svg(list, o, cls) {
    o = o || WIDE;
    var h = ['<svg' + (cls ? ' class="' + cls + '"' : '') + ' viewBox="' + (-o.half) + ' -80 ' + (2 * o.half) + ' 150" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">'];
    list.forEach(function (p) {
      h.push('<rect x="' + (p.k * GRID - PX / 2).toFixed(1) + '" y="' + (p.r * GRID - PX / 2).toFixed(1) + '" width="' + PX + '" height="' + PX +
        '" fill="' + (p.line ? '#FB7565' : '#F8533F') + '" fill-opacity="' + p.a.toFixed(2) + '" style="--t:' + ((p.k * GRID + o.half) / (2 * o.half)).toFixed(3) + '"/>');
    });
    return h.join('') + '</svg>';
  }

  window.ShortlistBeat = { GRID: GRID, HALF: HALF, PEAK_ROW: PEAK_ROW, WIDE: WIDE, NARROW: NARROW, pixels: pixels, svg: svg };
  if (!document) return;

  var beat = document.getElementById('cvBeat');
  if (beat) beat.innerHTML = svg(pixels(WIDE), WIDE, 'b-wide') + svg(pixels(NARROW), NARROW, 'b-narrow');

  // phones: the panels scroll sideways; the dots show which one is in view
  var strip = document.getElementById('cvStrip');
  var dots = document.querySelectorAll('.cv-dots i');
  if (strip && dots.length) {
    var queued = false;
    var mark = function () {
      queued = false;
      var room = strip.scrollWidth - strip.clientWidth;
      var on = room > 0 ? Math.round(strip.scrollLeft / room * (dots.length - 1)) : 0;
      Array.prototype.forEach.call(dots, function (d, n) { d.classList.toggle('on', n === on); });
    };
    strip.addEventListener('scroll', function () {
      if (!queued) { queued = true; window.requestAnimationFrame(mark); }
    }, { passive: true });
    mark();
  }
})(window, typeof document === 'undefined' ? null : document);
