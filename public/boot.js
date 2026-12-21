/* Runs before first paint: marks JS as on, and arms the hero's one-time underline drawing unless the
   visitor prefers reduced motion. motion.js starts it; the timer is a fallback so nothing stays hidden. */
(function () {
  var html = document.documentElement;
  html.classList.add('js');
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  html.classList.add('hero-armed');
  setTimeout(function () { html.classList.add('hero-play'); }, 2500);
})();
