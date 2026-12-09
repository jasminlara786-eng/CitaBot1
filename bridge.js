// bridge.js v9.7 (v107: proxy ACK ok flag; v108: bg channel + HUD) — CSP-safe, robust bot injection
// Waits for <meta id="__cita_cfg__"> to exist before injecting bot.js
// so there's no race condition between loader.js and bot.js startup.

(function () {
  'use strict';

  // GM_xmlhttpRequest bridge (content script → background)
  window.addEventListener('__GM_REQ__', function (e) {
    var detail = e.detail;
    chrome.runtime.sendMessage(
      { type: 'GM_XHR', method: detail.method, url: detail.url, data: detail.data },
      function (r) {
        window.dispatchEvent(new CustomEvent('__GM_RES__', {
          detail: { id: detail.id, text: (r && r.text) || '', error: (r && r.error) || null }
        }));
      }
    );
  });

  // v103: voice alert relay (bot.js in page world → background: system TTS + notification)
  window.addEventListener('__CITA_ALERT__', function (e) {
    try { chrome.runtime.sendMessage({ type: 'CITA_VOICE', text: (e.detail && e.detail.text) || '' }); } catch (err) {}
  });

  // v104: bot.js WAF/IP-blocked page → rotate proxy (background)
  window.addEventListener('__CITA_PROXY_ROTATE__', function (e) {
    try { chrome.runtime.sendMessage({ type: 'PROXY_ROTATE', reason: (e.detail && e.detail.reason) || 'WAF block', restart: false }); } catch (err) {}
  });

  // v105/v106: office open → booking IP, restart → wapas refresh (home) IP.
  // Background jab IP/proxy POORI tarah apply kar de tab __CITA_PROXY_ACK__ page ko bhejte hain,
  // taake bot IP badalne ke BAAD hi NIE fill / Aceptar / restart kare.
  // v107: ACK mein ok bhi jata hai — ok=false => nayi IP VERIFY nahi hui, bot NIE fill nahi karega.
  function relayProxy(type, reason, kind) {
    var acked = false;
    function ack(ok) {
      if (acked) return; acked = true;
      window.dispatchEvent(new CustomEvent('__CITA_PROXY_ACK__', { detail: { kind: kind, ok: ok !== false } }));
    }
    try { chrome.runtime.sendMessage({ type: type, reason: reason }, function (r) { void chrome.runtime.lastError; ack(!(r && r.ok === false)); }); }
    catch (err) { ack(true); }
  }
  window.addEventListener('__CITA_PROXY_BOOK__', function () { relayProxy('PROXY_BOOK', 'office open', 'BOOK'); });
  window.addEventListener('__CITA_PROXY_HOME__', function () { relayProxy('PROXY_HOME', 'restart', 'HOME'); });


  // v108: bot.js (MAIN world) → background, sirf whitelisted types
  var BG_OK = { CITA_COUNT: 1, CITA_IP_FLAG: 1, CITA_DATA_ERROR: 1, CITA_DATA_OK: 1, CITA_IPSTATE: 1, CITA_DATA_TRY: 1, CITA_W_ROTATE: 1, CITA_IP_BLOCK: 1, CITA_CLAVE_FAIL: 1, CITA_CLAVE_OK: 1, CITA_PRE_FAIL: 1, CITA_PRE_OK: 1, CITA_RMARK: 1 };   // v2.28.2: CITA_IP_BLOCK = WAF/IP-block page (pehli baar cookies, dobara IP change)   // v2.28.9: CITA_DATA_OK = asli data office / email page tak pahunch gaya (data theek sabit)
  window.addEventListener('__CITA_BG__', function (e) {
    var d = e.detail || {};
    var reply = function (r) { window.dispatchEvent(new CustomEvent('__CITA_BG_RES__', { detail: { id: d.id, r: r || null } })); };
    if (!d.msg || !BG_OK[d.msg.type]) { reply(null); return; }
    try { chrome.runtime.sendMessage({ type: d.msg.type, probe: d.msg.probe === true, s: (typeof d.msg.s === 'number' ? d.msg.s : 0), r: String(d.msg.r || '').slice(0, 20), u: String(d.msg.u || '').slice(0, 40) }, function (r) { void chrome.runtime.lastError; reply(r); }); }   // v2.28.8: r = CITA_CLAVE_FAIL ki wajah ('saml' / 'error'); v2.28.9: r = CITA_DATA_ERROR ka qisam ('salir' / 'cita')   // s = page ka HTTP status (CITA_IP_BLOCK)
    catch (err) { reply(null); }
  });

  // v2.14: bot.js (MAIN) -> background, whitelisted types (WhatsApp notify / already-booked / restart)
  var BG2_OK = { CITA_WA_NOTIFY: 1, CITA_ALREADY_BOOKED: 1, RELAY_RESTART_LOCAL: 1 };
  window.addEventListener('__CITA_BG2__', function (e) {
    var m = e.detail && e.detail.msg;
    if (!m || !BG2_OK[m.type]) return;
    try { chrome.runtime.sendMessage({ type: m.type, details: m.details || null, nie: m.nie || '', nombre: m.nombre || '', url: (typeof m.url === 'string' ? m.url : '') }, function () { void chrome.runtime.lastError; }); } catch (err) {}
  });

  // v2.28.7: bot.js (MAIN) -> background: CITA CONFIRMADA screenshot. bot.js ke page world mein chrome.runtime hota hi nahi,
  // isliye pehle ka direct chrome.runtime.sendMessage kabhi pohanchta nahi tha. Jawab (dataUrl samet) __CITA_SHOT_RES__ se wapas.
  window.addEventListener('__CITA_SHOT__', function (e) {
    var d = e.detail || {};
    var reply = function (r) { window.dispatchEvent(new CustomEvent('__CITA_SHOT_RES__', { detail: { id: d.id, r: r || null } })); };
    try {
      chrome.runtime.sendMessage({ type: 'CAPTURE_CITA_SCREENSHOT', profile: { profileName: String(d.name || '').slice(0, 40) }, part: (parseInt(d.part, 10) || 0), crop: d.crop || null },
        function (r) { void chrome.runtime.lastError; reply(r); });
    } catch (err) { reply(null); }
  });

  // v2.9.0: 2-mobile relay — bot.js (MAIN) <-> background (relay.js)
  window.addEventListener('__CITA_RELAY__', function (e) {
    var d = e.detail || {};
    try {
      if (d.op === 'send') { chrome.runtime.sendMessage({ type: 'RELAY_SEND', ev: d.ev }, function () { void chrome.runtime.lastError; }); return; }
      var t = d.op === 'state' ? 'RELAY_STATE' : d.op === 'use' ? 'RELAY_R_USE' : d.op === 'profile' ? 'RELAY_PROFILE_CHECK' : null;      // v2.28.5: 'profile' = R ka page provincia / tramite khali dekhe => background se confirm + W se maange
      if (!t) return;
      chrome.runtime.sendMessage({ type: t, why: String(d.why || '').slice(0, 30) }, function (r) {
        void chrome.runtime.lastError;
        window.dispatchEvent(new CustomEvent('__CITA_RELAY_RES__', { detail: { id: d.id, r: r || null } }));
      });
    } catch (err) {}
  });
  try {
    chrome.runtime.onMessage.addListener(function (msg) {
      if (msg && msg.type === 'RELAY_EVT') window.dispatchEvent(new CustomEvent('__CITA_RELAY_EVT__', { detail: { ev: msg.ev } }));
    });
    chrome.runtime.sendMessage({ type: 'RELAY_PING' }, function () { void chrome.runtime.lastError; });
  } catch (err) {}

  function injectBot() {
    try { document.documentElement.setAttribute('data-cita-inj', String(Date.now())); } catch (e) {}   // v2.29.5.16: HUD
    // Load gm_shim.js first, then bot.js
    var shim = document.createElement('script');
    shim.src = chrome.runtime.getURL('gm_shim.js');
    shim.onload = function () {
      shim.remove();
      var s = document.createElement('script');
      s.src = chrome.runtime.getURL('bot.js');
      s.onload = function () { s.remove(); };
      s.onerror = function () { console.error('[Cita] bot.js failed to load'); try { document.documentElement.setAttribute('data-cita-err', 'bot.js file load nahi hui'); } catch (e) {} };
      (document.head || document.documentElement).appendChild(s);
    };
    shim.onerror = function () { console.error('[Cita] gm_shim.js failed to load'); };
    (document.head || document.documentElement).appendChild(shim);
  }

  // Wait for loader.js to finish writing <meta id="__cita_cfg__">
  // (loader.js runs first due to manifest order, but storage.get is async)
  function waitForConfig(attempts) {
    attempts = attempts || 0;
    var cfgEl = document.getElementById('__cita_cfg__');
    if (cfgEl) {
      console.log('%c[Cita v9.5] Config found — injecting bot.js', 'color:#00cc66;font-weight:bold;');
      injectBot();
    } else if (attempts < 40) {
      // Retry every 100ms for up to 4 seconds
      setTimeout(function () { waitForConfig(attempts + 1); }, 100);
    } else {
      // Timeout — inject anyway (bot.js will use window.__CITA__ fallback)
      console.warn('[Cita v9.5] Config timeout — injecting bot.js anyway');
      injectBot();
    }
  }

  // Start waiting (no CLAIM_TAB needed — simplified for reliability)
  waitForConfig(0);
})();
