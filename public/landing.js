/* Small pure helpers for the landing page, kept apart from motion.js so they can be unit tested:
   - splitWords: the pieces a heading is split into (words, with each run of spaces kept as one space),
   - videoSrc: the local file for a background video player (only ids listed in VIDEOS; none at the moment),
   - shouldPlayVideo: videos play only when motion is allowed, the visitor isn't saving data and isn't on 2G/3G,
   - looksLikePdf: a quick check that an uploaded ".pdf" really is one, before anything is sent. */
(function (window) {
  'use strict';
  var VIDEOS = {}; // no background videos in the clean design; add one here (id: local file) if a section gets one

  function splitWords(text) {
    if (!text) return [];
    return String(text).split(/(\s+)/).filter(function (p) { return p !== ''; })
      .map(function (p) { return /^\s+$/.test(p) ? ' ' : p; });
  }
  function videoSrc(id) {
    return Object.prototype.hasOwnProperty.call(VIDEOS, id) ? VIDEOS[id] : null;
  }
  var SLOW = { 'slow-2g': 1, '2g': 1, '3g': 1 };
  function shouldPlayVideo(env) {
    return !!(env && env.motion === true && !env.saveData && !SLOW[env.effectiveType]);
  }
  /** Is this file really a PDF? Real PDFs start with "%PDF-" (a little whitespace before it is allowed). */
  function looksLikePdf(bytes) {
    if (!bytes || !bytes.length) return false;
    var i = 0;
    while (i < bytes.length && i < 16 && (bytes[i] === 0x20 || bytes[i] === 0x0a || bytes[i] === 0x0d || bytes[i] === 0x09)) i++;
    var sig = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
    for (var k = 0; k < sig.length; k++) if (bytes[i + k] !== sig[k]) return false;
    return true;
  }
  /** How it works: the step to show is the last one whose top has passed the trigger line (so a fast scroll
   *  can't jump over one: the order only ever moves one way as the tops move up). */
  function activeStep(tops, line) {
    var n = 0;
    for (var i = 0; i < tops.length; i++) if (tops[i] <= line) n = i;
    return n;
  }
  window.ShortlistLanding = { splitWords: splitWords, videoSrc: videoSrc, shouldPlayVideo: shouldPlayVideo, looksLikePdf: looksLikePdf, activeStep: activeStep };
})(window);
