/* Routing examples are illustrations; no model, network, or device is contacted. */
(function () {
  'use strict';
  var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-route]'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('[data-route-panel]'));
  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      var selected = button.getAttribute('data-route');
      buttons.forEach(function (item) {
        var active = item === button;
        item.classList.toggle('is-selected', active);
        item.setAttribute('aria-pressed', String(active));
      });
      panels.forEach(function (panel) { panel.hidden = panel.getAttribute('data-route-panel') !== selected; });
    });
  });
})();
