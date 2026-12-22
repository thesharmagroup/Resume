/* Small pure helpers for the landing page, kept apart from motion.js so they can be unit tested:
   - splitWords: the pieces a heading is split into (words, with each run of spaces kept as one space),
   - videoSrc: the local file for each background video player (only these three, nothing else),
   - shouldPlayVideo: videos play only when motion is allowed and the visitor isn't saving data. */
(function (window) {
  'use strict';
  var VIDEOS = { vHero: 'media/hero.mp4', vHow: 'media/bento.mp4', vCta: 'media/cta.mp4' };

  function splitWords(text) {
    if (!text) return [];
    return String(text).split(/(\s+)/).filter(function (p) { return p !== ''; })
      .map(function (p) { return /^\s+$/.test(p) ? ' ' : p; });
  }
  function videoSrc(id) {
    return Object.prototype.hasOwnProperty.call(VIDEOS, id) ? VIDEOS[id] : null;
  }
  function shouldPlayVideo(env) {
    return !!(env && env.motion === true && !env.saveData);
  }
  window.ShortlistLanding = { splitWords: splitWords, videoSrc: videoSrc, shouldPlayVideo: shouldPlayVideo };
})(window);
