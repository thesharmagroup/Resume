/* Runs before first paint: arms the entrance animation unless the visitor prefers reduced motion. */
(function () {
  var html = document.documentElement;
  html.classList.add('js');
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  html.classList.add('entrance', 'entrance-s2');
  setTimeout(function () { html.classList.remove('entrance'); }, 3500);
})();
