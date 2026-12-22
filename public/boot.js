/* Runs before first paint. Marks JS as on and, unless the visitor prefers reduced motion, arms the
   motion features in motion.js (each one only hides what it will itself reveal). */
(function () {
  var html = document.documentElement;
  html.classList.add('js');
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  html.classList.add('motion-on');
  // If motion.js never runs, show everything after a moment rather than leaving parts hidden.
  setTimeout(function () { if (!html.classList.contains('appear-on')) html.classList.add('appear-all'); }, 3000);
})();
