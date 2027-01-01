// Cookie settings on the legal page: the same choice as the app's cookie notice
// (localStorage sw_consent, see src/components/growth/track.js). "Essential only"
// also forgets the random visitor id used for campaign measurement.
(function () {
  var KEY = 'sw_consent';
  function get() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function show() {
    var v = get(), el = document.getElementById('cookie-choice');
    if (el) el.textContent = v === 'all' ? 'Allow campaign measurement' : v === 'essential' ? 'Essential only' : 'not chosen yet';
    ['cookie-essential', 'cookie-all'].forEach(function (id) {
      var b = document.getElementById(id); if (b) b.setAttribute('aria-pressed', String((id === 'cookie-all') === (v === 'all') && !!v));
    });
  }
  function set(v) {
    try {
      localStorage.setItem(KEY, v);
      if (v !== 'all') localStorage.removeItem('sw_vid');
    } catch (e) { /* storage blocked: nothing is kept anyway */ }
    show();
  }
  document.addEventListener('DOMContentLoaded', function () {
    var e = document.getElementById('cookie-essential'), a = document.getElementById('cookie-all');
    if (e) e.addEventListener('click', function () { set('essential'); });
    if (a) a.addEventListener('click', function () { set('all'); });
    show();
  });
})();
