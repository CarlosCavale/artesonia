/**
 * Landing EstudioGuitarra — desbloqueo progresivo de clases.
 * localStorage eg_max_unlocked_class = número de la última clase accesible (1–6).
 * Tras completar la clase N, se guarda N+1.
 */
(function () {
  'use strict';

  var KEY = 'eg_max_unlocked_class';
  var MAX = 6;

  function getMaxUnlocked() {
    var v = parseInt(localStorage.getItem(KEY) || '1', 10);
    if (isNaN(v) || v < 1) return 1;
    if (v > MAX) return MAX;
    return v;
  }

  function applyCards() {
    var max = getMaxUnlocked();
    document.querySelectorAll('[data-class-id]').forEach(function (card) {
      var id = parseInt(card.getAttribute('data-class-id'), 10);
      if (isNaN(id)) return;
      var href = card.getAttribute('data-href') || '';
      var hasPage = card.getAttribute('data-has-page') === 'true';
      var lockEl = card.querySelector('.class-lock-msg');
      var action = card.querySelector('.class-card-action');

      card.classList.remove('active', 'locked');

      if (id <= max) {
        card.classList.add('active');
        if (lockEl) lockEl.hidden = true;
        if (action) {
          action.innerHTML = '';
          if (hasPage && href) {
            var a = document.createElement('a');
            a.href = href;
            a.className = 'eg-btn';
            a.style.alignSelf = 'flex-start';
            a.textContent = id === 1 ? 'Iniciar clase' : 'Abrir clase';
            action.appendChild(a);
          } else {
            var sp = document.createElement('span');
            sp.className = 'eg-btn ghost';
            sp.style.alignSelf = 'flex-start';
            sp.style.cursor = 'default';
            sp.setAttribute('role', 'status');
            sp.textContent = 'Contenido en preparación';
            action.appendChild(sp);
          }
        }
      } else {
        card.classList.add('locked');
        if (lockEl) {
          lockEl.hidden = false;
          lockEl.textContent = 'Disponible al completar la Clase ' + (id - 1) + '.';
        }
        if (action) action.innerHTML = '';
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyCards);
  } else {
    applyCards();
  }

  window.EG_getMaxUnlockedClass = getMaxUnlocked;
  window.EG_setMaxUnlockedClass = function (n) {
    var v = Math.max(1, Math.min(MAX, parseInt(n, 10) || 1));
    localStorage.setItem(KEY, String(v));
    applyCards();
  };
})();
