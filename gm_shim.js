// gm_shim.js \u2014 GM_xmlhttpRequest shim (external file, CSP-safe)
// Loaded as a web_accessible_resource via bridge.js
(function () {
  var _n = 0;
  window.GM_xmlhttpRequest = function (d) {
    var id = ++_n;
    var entries = [];
    if (d.data instanceof FormData) {
      for (var pair of d.data.entries()) entries.push([pair[0], pair[1]]);
    }
    window.dispatchEvent(new CustomEvent('__GM_REQ__', {
      detail: { id: id, method: d.method, url: d.url, data: entries }
    }));
    window.addEventListener('__GM_RES__', function h(e) {
      if (e.detail.id !== id) return;
      window.removeEventListener('__GM_RES__', h);
      if (e.detail.error) { if (d.onerror) d.onerror({ error: e.detail.error }); }
      else { if (d.onload) d.onload({ responseText: e.detail.text }); }
    });
  };
  window.GM_getValue = function (k, def) { return def; };
  window.GM_setValue = function () {};
  window.GM_log = console.log;
  // v2.29.5.16: bot.js mein koi error aaye to HUD dikhaye (pehle bot chupchap band ho jata tha)
  try {
    window.addEventListener('error', function (e) {
      try {
        var f = String((e && e.filename) || '');
        if (f && f.indexOf('bot.js') < 0) return;
        document.documentElement.setAttribute('data-cita-err', (String((e && e.message) || 'error').slice(0, 120)) + (e && e.lineno ? ' (line ' + e.lineno + ')' : ''));
      } catch (x) {}
    });
  } catch (x) {}
})();
