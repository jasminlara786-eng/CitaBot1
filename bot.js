(function () {
  // v2.29.5.2: R ab W wala Con Cl@ve option dabata hai (v2.29.11 ka relayWCcm \u2014 relay.js / loader.js / relay_ui.js). Pehle R apna option (default PIN)
  //            leta tha => W eIdentifier dabata, R "Cl@ve M\u00f3vil" (app) dabata. Certificate text har mobile ka apna.
  // v2.29.5.1: base v2.29.5 + v2.29.11 ka Cl@ve "Access eIdentifier" logic \u2014 asli button (card / article nahi), ek click, page aage na jaye to
  //            dobara (max 3). v2.29.5 ki purani eIdentifier strategies (clickExtended / text / card click) HATA di. Baaki sab v2.29.5 jaisa.
  // v103: (1) Step8 Tel/Email fill = new autofill logic (whole \u2192 backspace 2 \u2192 retype 2; emails whole+blur). (2) PKT reload Step7 se hata ke NIE page (Step5, Con Cl@ve ke baad) par; Step6/7 par 'no hay citas' / oficina not found = flow shuru se restart. (3) CitaGuard voice alert (beep+voice+TTS+notification) jab NIE page par office open ho; fill ke 1000ms baad Aceptar.
  // v102: Step 1\u20136 PAGE-READY GATE \u2014 bot tab tak select/click nahi karta jab tak page poora load na ho (readyState=complete + PAGE_SETTLE_MS + no pending ajax). humanPause() se har select/click ke beech slow pace. Step6 clickKw Promise bug fix. Tuning: PAGE_SETTLE_MS / PACE_MULT.
  'use strict';

  // v94: All step max attempts set to 10 (Step1: 40\u219210, Step2: 15\u219210, Step3: 15\u219210, Step4a: 15\u219210, Step4b: 6\u219210, Step8a: 6\u219210, Step8b: 8\u219210, LIBRE: 3\u219210, Empty poll: 600\u219210, OTP: 180\u219210)
  // v95: Calendar\u2192LIBRE wait polls 20\u219210; Humanized touch/tap system (humanTapSync) replaces ALL .click() calls \u2014 full TouchEvent+PointerEvent+MouseEvent sequence with random coordinates & micro-delays for server-side humanization detection
  // v101: LIBRE click = ONE native click (no triple handler fire); retries close the open popup (NO) first and never stack a 2nd popup.
  // v100: Review page (acVerificarCita) now ticks BOTH checkboxes (Estoy conforme + Acepto recibir) even when Auto-Confirm is OFF.
  // v96: LIBRE = single immediate click (last date in range, original logic). If missed and captcha image changes \u2192 re-click LIBRE at a RANDOM slot inside date range (userscript picker). S\u00cd = after captcha poll.
  // v99: clickCalendarDateInRange now auto-clicks the datepicker's next-month (Siguiente) arrow when no in-range day is visible on the current month and the range extends further out \u2014 capped at 12 tries, throttled to 1 click / 2.5s, skipped if the arrow is disabled (no later months).
  // v97: Panel switch to turn STEP7 oficina auto-reload ON/OFF (ofAutoReloadEnabled in storage). OFF = rapidReloadOficina() no longer self-reloads; user reloads manually via panel "Reload Now" button (or F5) \u2014 prefer-oficina select + Siguiente still runs automatically on every page load either way.

  // \u2500\u2500 Load PKT reload seconds \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // Primary source: cfg meta element (written by loader.js, which runs in the
  // extension's isolated world and CAN read chrome.storage). bot.js itself runs
  // in the page's MAIN world (injected via <script src>) where chrome.storage
  // is NOT reliably available \u2014 the direct chrome.storage.local.get() below is
  // kept only as a harmless best-effort fallback for environments where it works.
  window.__PKT_SECONDS__ = [2, 4, 5, 8, 9, 10, 13, 17, 19, 21, 23, 25, 26, 32, 34, 39, 43, 45, 49, 52, 55, 58]; // default
  (function initPktSeconds() {
    try {
      var _cfg0 = C();
      if (_cfg0 && _cfg0.pktReloadSeconds) {
        var _parsed0 = String(_cfg0.pktReloadSeconds).split(',')
          .map(function(s){ return parseInt(s.trim(), 10); })
          .filter(function(n){ return !isNaN(n) && n >= 0 && n <= 59; })
          .sort(function(a,b){ return a - b; });
        if (_parsed0.length) window.__PKT_SECONDS__ = _parsed0;
      }
      L('PKT seconds loaded (from cfg): [' + window.__PKT_SECONDS__.join(',') + ']', '#0088ff');
    } catch(e) {}
  })();
  try {
    chrome.storage.local.get(['pktReloadSeconds'], function(r) {
      if (r && r.pktReloadSeconds) {
        var parsed = r.pktReloadSeconds.split(',')
          .map(function(s){ return parseInt(s.trim(), 10); })
          .filter(function(n){ return !isNaN(n) && n >= 0 && n <= 59; })
          .sort(function(a,b){ return a - b; });
        if (parsed.length) window.__PKT_SECONDS__ = parsed;
      }
    });
  } catch(e) {}

  // \u2500\u2500 Step7 Oficina auto-reload toggle (panel switch) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // ON (default)  -> same as before: bot auto-reloads at PKT seconds until prefer oficina appears.
  // OFF            -> bot does NOT auto-reload by itself; user reloads manually (panel "Reload Now"
  //                    button or F5). Whenever the page (re)loads, prefer-oficina select + Siguiente
  //                    still runs automatically \u2014 only the automatic timed reload loop is skipped.
  // window.__OFIC_AUTO_RELOAD__ stays undefined until the popup explicitly pushes a live
  // override (toggle click on an already-open tab). ofAutoReloadOn() below is the single
  // source of truth: it prefers that live override, and otherwise reads the reliable cfg
  // value (set by loader.js, which DOES have chrome.storage access) on every check \u2014 so a
  // fresh page load always picks up the correct setting even though bot.js itself can't
  // read chrome.storage directly.
  function ofAutoReloadOn() {
    if (typeof window.__OFIC_AUTO_RELOAD__ === 'boolean') return window.__OFIC_AUTO_RELOAD__;
    var c = C();
    return !c || c.ofAutoReloadEnabled !== false;
  }

  // \u2500\u2500 acVerificarCita \u2014 Auto-Confirm toggle (panel switch) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // ON  -> bot ticks "Estoy conforme..." checkbox AND clicks CONFIRMAR itself;
  //        once the CITA CONFIRMADA page loads, a screenshot is captured and
  //        saved to phone storage automatically.
  // OFF (default) -> bot only ticks the checkbox and waits; user clicks
  //        CONFIRMAR manually. No auto-screenshot in this mode.
  function autoConfirmCitaOn() {
    if (typeof window.__AUTO_CONFIRM_CITA__ === 'boolean') return window.__AUTO_CONFIRM_CITA__;
    var c = C();
    return !!(c && c.autoConfirmCitaEnabled === true);
  }

  // \u2500\u2500 Time-of-day preference (panel toggles) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // Morning 06:00-11:50, Evening 12:30-16:00, Night 17:00-20:00 (all inclusive).
  // If NONE of the three are ON, any time is accepted (original behavior).
  function timePrefsOn() {
    var c = C();
    return {
      morning: !!(c && c.timeMorningEnabled === true),
      evening: !!(c && c.timeEveningEnabled === true),
      night:   !!(c && c.timeNightEnabled   === true)
    };
  }
  function _timeToMinutes(hhmm) {
    var m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
    if (!m) return null;
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  }
  // Returns true if timeStr (HH:MM) falls inside one of the enabled windows.
  // If no window is enabled, always true (no filtering). If a window IS
  // enabled but timeStr is unknown/unparseable, returns false (safer to
  // skip an unverifiable slot than to pick outside the requested window).
  function timeMatchesPref(timeStr) {
    var prefs = timePrefsOn();
    if (!prefs.morning && !prefs.evening && !prefs.night) return true; // no filter active
    var mins = _timeToMinutes(timeStr);
    if (mins === null) return false;
    if (prefs.morning && mins >= (6*60)      && mins <= (11*60+50)) return true;
    if (prefs.evening && mins >= (12*60+30)  && mins <= (16*60))    return true;
    if (prefs.night   && mins >= (17*60)     && mins <= (20*60))    return true;
    return false;
  }

  // \u2500\u2500\u2500 Config readers (CSP-safe, reads meta element set by loader.js) \u2500\u2500
  function C() {
    // Try meta element first
    var el = document.getElementById('__cita_cfg__');
    if (el) {
      try {
        var cfg = JSON.parse(el.getAttribute('data-cfg') || '{}');
        if (cfg && typeof cfg === 'object') return cfg;
      } catch(e) {}
    }
    // Fallback to window (set by loader.js and popup executeScript)
    return window.__CITA__ || {};
  }
  function ON() {
    var el = document.getElementById('__cita_cfg__');
    if (el) return el.getAttribute('data-on') === '1';
    return window.__CITA_ON__ === true;
  }

  function L(m, c) {
    console.log('%c[CITAv9] ' + m, 'color:' + (c||'#00aaff') + ';font-weight:bold;font-size:13px;');
    try { if (window === window.top) document.documentElement.setAttribute('data-cita-last', String(m).slice(0, 140)); } catch (e) {}   // v2.29.5.16: HUD par aakhri kaam
  }
  try { if (window === window.top) document.documentElement.setAttribute('data-cita-bot', 'loaded'); } catch (e) {}   // v2.29.5.16: HUD \u2014 bot.js chal gaya
  function S(ms) { return new Promise(function(r){ setTimeout(r, ms); }); }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v103 \u2014 CitaGuard VOICE ALERT + PKT helper + RESTART helper
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // Voice = CitaGuard ka same alert: 3 beep + speechSynthesis voice + vibrate,
  // plus background.js ke through system TTS + notification (page navigate
  // hone ke baad bhi awaaz chalti rahe). Browser sound policy: page par ek
  // dafa tap karna zaroori hai (pehle tap par audio unlock ho jata hai).
  var __cgAudioCtx = null;
  function cgBeep() {
    try {
      __cgAudioCtx = __cgAudioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (__cgAudioCtx.state === 'suspended') __cgAudioCtx.resume();
      [0, 0.25, 0.5].forEach(function(d) {
        var o = __cgAudioCtx.createOscillator(), g = __cgAudioCtx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(__cgAudioCtx.destination);
        g.gain.setValueAtTime(0.4, __cgAudioCtx.currentTime + d);
        g.gain.exponentialRampToValueAtTime(0.001, __cgAudioCtx.currentTime + d + 0.2);
        o.start(__cgAudioCtx.currentTime + d); o.stop(__cgAudioCtx.currentTime + d + 0.22);
      });
    } catch (e) {}
  }
  function cgSpeak(text) {
    try {
      var u = new SpeechSynthesisUtterance(text); u.rate = 1; u.volume = 1;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }
  try {
    window.addEventListener('pointerdown', function() {
      try { speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch (e) {}
      try { __cgAudioCtx = __cgAudioCtx || new (window.AudioContext || window.webkitAudioContext)(); __cgAudioCtx.resume(); } catch (e) {}
    }, { once: true, capture: true });
  } catch (e) {}
  function citaVoiceAlert() {
    try {
      var c = C();
      if (c && c.voiceAlertEnabled === false) return;
      var prov = (c && (c.provinciaText || c.provincia || '')) + '';
      prov = prov.replace(/\s+/g, ' ').trim();
      var text = prov
        ? 'Alert! Office open ho gaya hai. ' + prov + ' mein cita available hai.'
        : 'Alert! Office open ho gaya hai. Cita available hai.';
      L('VOICE ALERT: ' + text, '#00ff88');
      cgBeep(); cgSpeak(text);
      try { navigator.vibrate && navigator.vibrate([400, 200, 400]); } catch (e) {}
      // relay \u2192 bridge.js \u2192 background.js (system TTS + notification)
      try { window.dispatchEvent(new CustomEvent('__CITA_ALERT__', { detail: { text: text } })); } catch (e) {}
    } catch (e) {}
  }

  // ms until the next PKT clock-second from window.__PKT_SECONDS__ (panel "PKT reload seconds")
  function pktMsUntilNext() {
    var secsArr = window.__PKT_SECONDS__ || [3, 5, 12, 15, 18, 22, 41, 47, 57];
    var now = new Date(Date.now() + 5 * 3600 * 1000);
    var curSec = now.getUTCSeconds();
    var curMs  = now.getUTCMilliseconds();
    var next = null;
    for (var i = 0; i < secsArr.length; i++) {
      if (secsArr[i] >= curSec) { next = secsArr[i]; break; }
    }
    if (next === null) next = secsArr[0];
    var secsToNext = (next >= curSec) ? (next - curSec) : (60 - curSec + next);
    return secsToNext * 1000 - curMs + 50;
  }

  function noCitaTextOnPage() {
    var bt = (document.body ? document.body.innerText : '').toLowerCase();
    return bt.includes('no hay citas disponibles') ||
           bt.includes('en este momento no hay citas') ||
           bt.includes('no existen citas') ||
           bt.includes('no tiene citas disponibles');
  }

  // v103: "No hay citas" (Step 6/7) par is page par RELOAD nahi \u2014 poora flow shuru se restart
  // (index \u2192 provincia \u2192 tr\u00e1mite \u2192 Con Cl@ve \u2192 NIE page). PKT reload ab sirf NIE page (Step 5) par hai.
  // v106: IP switch helper \u2014 event bhejta hai aur background se ACK (IP apply ho chuki) ka intezar karta hai.
  // kind = 'BOOK' | 'HOME'. Timeout par bhi aage barhta hai (proxy OFF / API na ho to atkay nahi).
  // v107: resolve(ok) \u2014 BOOK ke liye ok=true sirf jab nayi IP VERIFY (connected) ho chuki ho. Timeout par ok=false.
  function proxySwitch(kind, timeoutMs) {
    if ((relayRole() === 'W' && kind !== 'HOME') || (relayRole() === 'R' && kind === 'BOOK')) return Promise.resolve(true); // v2.9.0: relay mode \u2014 W/R booking IP nahi badalte
    return new Promise(function (resolve) {
      var done = false;
      function fin(ok) { if (done) return; done = true; window.removeEventListener('__CITA_PROXY_ACK__', onAck); resolve(ok); }
      function onAck(e) { if (e && e.detail && e.detail.kind === kind) fin(e.detail.ok !== false); }
      window.addEventListener('__CITA_PROXY_ACK__', onAck);
      setTimeout(function () { fin(kind === 'HOME'); }, timeoutMs || 3000);
      try { window.dispatchEvent(new CustomEvent(kind === 'BOOK' ? '__CITA_PROXY_BOOK__' : '__CITA_PROXY_HOME__')); } catch (e) { fin(true); }
    });
  }
  // v107: office open par nayi IP \u2014 jab tak IP POORI connect na ho NIE fill nahi hota. Max 6 koshish (~2.5 min), phir aage.
  function proxyBookUntilConnected(n) {
    n = n || 1;
    return proxySwitch('BOOK', 35000).then(function (ok) {
      if (ok) return true;
      if (n >= 6) { L('STEP5: booking IP verify nahi hui (' + n + ' koshish) \u2014 aage barh raha hoon', '#ff0000'); return false; }
      L('STEP5: nayi IP abhi connect nahi hui \u2014 dobara koshish #' + (n + 1) + ' (NIE fill ruka hua hai)', '#ff8800');
      showBanner('\u23f3 Nayi IP connect ho rahi hai... NIE fill intezar mein (#' + n + ')', 'linear-gradient(135deg,#884400,#442200)');
      return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return proxyBookUntilConnected(n + 1); });
    });
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v108 \u2014 background call, IP/Data count, no-hay-citas streak, random-NIE probe
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var NC_BASE = function () {
    var p = window.location.pathname;
    return p.includes('icpplustiem') ? 'https://icp.administracionelectronica.gob.es/icpplustiem/index.html'
         : p.includes('icpplustieb') ? 'https://icp.administracionelectronica.gob.es/icpplustieb/index.html'
         : 'https://icp.administracionelectronica.gob.es/icpplus/index.html';
  };
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function ssDel(k) { try { sessionStorage.removeItem(k); } catch (e) {} }
  // \u2550\u2550\u2550 v2.29.5.34: "Confirm Form Resubmission" (Cancel / Continue) \u2014 ye Chrome / Kiwi ka APNA dialog hai, extension usay daba NAHI sakta.
  //   Isliye wo aane hi nahi dete: site ke har POST form (action + fields) ko is tab ki sessionStorage mein yaad rakhte hain; jahan
  //   "reload" chahiye (Anular ke baad Volver jo history.back karta hai, ERR_CACHE_MISS) wahan wahi form KHUD dobara bhejte hain = naya page,
  //   koi dialog / ERR_CACHE_MISS nahi.
  function postKey(u) { try { return new URL(u, location.href).pathname; } catch (e) { return ''; } }
  function postSave(form, submitter) {
    try {
      if (!form || String(form.method || form.getAttribute('method') || '').toLowerCase() !== 'post') return;
      var act = form.getAttribute('action') ? new URL(form.getAttribute('action'), location.href).href : location.href;
      if (!/\.gob\.es$/i.test(new URL(act).hostname)) return;
      var fd = new FormData(form), f = [];
      fd.forEach(function (v, k) { if (typeof v === 'string') f.push([k, v]); });
      if (submitter && submitter.name) f.push([submitter.name, submitter.value || '']);
      var all = {}; try { all = JSON.parse(ssGet('__POSTS__') || '{}') || {}; } catch (e) {}
      all[postKey(act)] = { a: act, f: f, at: Date.now(), from: location.pathname };
      var ks = Object.keys(all); if (ks.length > 12) { ks.sort(function (x, y) { return all[x].at - all[y].at; }); delete all[ks[0]]; }
      ssSet('__POSTS__', JSON.stringify(all));
    } catch (e) {}
  }
  function postGet(path, maxAge) {
    try { var all = JSON.parse(ssGet('__POSTS__') || '{}') || {}, o = all[path]; if (o && o.a && Date.now() - o.at < (maxAge || 30 * 60000)) return o; } catch (e) {}
    return null;
  }
  // wahi POST dobara (naya page) \u2014 true = bheja
  function postResubmit(path, why) {
    var o = postGet(path); if (!o) return false;
    try {
      var fm = document.createElement('form'); fm.method = 'POST'; fm.action = o.a; fm.style.display = 'none';
      o.f.forEach(function (kv) { var i = document.createElement('input'); i.type = 'hidden'; i.name = kv[0]; i.value = kv[1]; fm.appendChild(i); });
      (document.body || document.documentElement).appendChild(fm);
      try { console.log('%c[CITAv9] RESUBMIT (' + (why || '') + '): ' + path + ' \u2014 form khud dobara bheja (Confirm Resubmission dialog nahi)', 'color:#00ccff'); } catch (e) {}
      HTMLFormElement.prototype.__citaSubmit.call(fm);
      return true;
    } catch (e) { return false; }
  }
  (function postHook() {
    try {
      if (HTMLFormElement.prototype.__citaSubmit) return;
      var orig = HTMLFormElement.prototype.submit;
      HTMLFormElement.prototype.__citaSubmit = orig;
      HTMLFormElement.prototype.submit = function () { postSave(this, null); return orig.apply(this, arguments); };
      document.addEventListener('submit', function (e) { postSave(e.target, e.submitter); }, true);
    } catch (e) {}
  })();
  // ERR_CACHE_MISS ke baad background ne Provincia URL + #cita_resubmit=<path> khola => wahi POST dobara (cookies wahi, session wahi)
  (function postResubmitFromHash() {
    try {
      var h = location.hash || '';
      if (h.indexOf('#cita_resubmit=') !== 0) return;
      var path = decodeURIComponent(h.slice('#cita_resubmit='.length));
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      if (ssGet('__RESUB_DONE__') === path + '|' + Math.floor(Date.now() / 20000)) return;
      ssSet('__RESUB_DONE__', path + '|' + Math.floor(Date.now() / 20000));
      var go = function () { if (!postResubmit(path, 'ERR_CACHE_MISS')) { try { console.log('%c[CITAv9] RESUBMIT: ' + path + ' ka form yaad nahi \u2014 Provincia se normal shuru', 'color:#ffaa00'); } catch (e) {} } else { window.__RESUBMITTING__ = true; } };
      if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
    } catch (e) {}
  })();
  // bridge.js (whitelisted types) ke zariye background se baat
  function bgCall(msg, timeoutMs) {
    return new Promise(function (resolve) {
      var id = 'bg' + Date.now() + Math.random().toString(36).slice(2, 6), done = false;
      function fin(r) { if (done) return; done = true; window.removeEventListener('__CITA_BG_RES__', on); resolve(r || null); }
      function on(e) { if (e && e.detail && e.detail.id === id) fin(e.detail.r); }
      window.addEventListener('__CITA_BG_RES__', on);
      setTimeout(function () { fin(null); }, timeoutMs || 4000);
      try { window.dispatchEvent(new CustomEvent('__CITA_BG__', { detail: { id: id, msg: msg } })); } catch (e) { fin(null); }
    });
  }
  function pageHasSalir() {
    return Array.from(document.querySelectorAll('button,input[type=button],input[type=submit],a')).some(function (b) {
      if (b.offsetParent === null) return false;
      return (b.value || b.textContent || '').trim().toLowerCase() === 'salir';
    });
  }

  // v2.14: <input type=submit value="Solicitar Cita"> ka text innerText mein NAHI aata \u2014 button ko alag se dhoondo
  // v2.29.5.21: page asal mein "Solicitar Cita" wala page hai? (button + koi NIE box / oficina / tareekh / form nahi)
  function isSolicitarPageNow() {
    try {
      if (!solicitarBtnVisible()) return false;
      if (document.querySelector('input#txtIdCitado, input[name="txtIdCitado"], input[id*="IdCitado" i]')) return false;
      if (document.querySelector('input[type=radio]:not([disabled])')) return false;
      if (Array.from(document.querySelectorAll('select')).some(function (x) { return x.offsetParent !== null && x.options && x.options.length > 1; })) return false;
      if (document.querySelector('input#txtTelefonoCitado, input[name*="email" i]')) return false;
      return true;
    } catch (e) { return false; }
  }
  function solicitarBtnVisible() {
    try {
      return Array.from(document.querySelectorAll('button,input[type=button],input[type=submit],a')).some(function (b) {
        return b.offsetParent !== null && ((b.value || b.textContent || b.title || '').toLowerCase().indexOf('solicitar cita') >= 0);
      });
    } catch (e) { return false; }
  }
  // v2.15: booked/already-booked page par Salir dabao => session band, provincia page par wapas
  function clickSalirBtn() {
    try {
      var el = Array.from(document.querySelectorAll('button,input[type=button],input[type=submit],a')).find(function (b) {
        return b.offsetParent !== null && ((b.value || b.textContent || '').trim().toLowerCase() === 'salir');
      });
      if (!el) { L('SALIR button nahi mila', '#ff8800'); return false; }
      L('SALIR click \u2192 provincia page', '#00ff88');
      try { humanTapSync(el); } catch (e) { el.click(); }
      return true;
    } catch (e) { return false; }
  }
  // bot.js (MAIN world) -> bridge.js -> background (whitelisted messages)
  function bgSend(msg) { try { window.dispatchEvent(new CustomEvent('__CITA_BG2__', { detail: { msg: msg } })); } catch (e) {} }
  // v2.28.7: CITA CONFIRMADA screenshot \u2014 bridge.js ke zariye background (pageShot: captureVisibleTab ya domshot.js page-render).
  // Pehle yahan chrome.runtime.sendMessage tha, jo page world mein hota hi nahi => screenshot kabhi nahi liya jata tha. Jawab mein dataUrl bhi aa sakta hai.
  // v2.29.5.7: CITA CONFIRMADA screenshot "compact" \u2014 "CITA CONFIRMADA" aur "N\u00ba de Justificante" ke BEECH ka hissa (RECUERDE\u2026 + DOCUMENTACION A PRESENTAR list)
  //   aur neeche wali cookie patti screenshot ke dauran chhupa do, taake PEHLI tasveer mein Justificante \u2192 Presentador \u2192 TITULAR \u2192 Tel\u00e9fono \u2192 Correo \u2192 Direcci\u00f3n aayein.
  //   Kuch shak ho (beech mein Presentador / Titular / Tel\u00e9fono likha mile, ya Justificante na mile) => kuch nahi chhupta. restore() sab wapas.
  function shotCompact() {
    var hidden = [], wraps = [];
    function hide(el) { hidden.push([el, el.style.getPropertyValue('display'), el.style.getPropertyPriority('display')]); el.style.setProperty('display', 'none', 'important'); }
    function restore() {
      hidden.forEach(function (h) { try { if (h[1]) h[0].style.setProperty('display', h[1], h[2]); else h[0].style.removeProperty('display'); } catch (e) {} });
      wraps.forEach(function (w) { try { if (w.parentNode) w.parentNode.replaceChild(w.firstChild, w); } catch (e) {} });
      hidden = []; wraps = [];
    }
    var api = { restore: restore, n: 0, why: '', jbox: null };
    try {
      var norm = function (t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); };
      var all = Array.from(document.body.querySelectorAll('*'));
      var smallest = function (test) { var best = null; all.forEach(function (e) { if (test(norm(e.textContent)) && (!best || best.contains(e))) best = e; }); return best; };
      var A = smallest(function (t) { return t.indexOf('cita confirmada') >= 0 && t.length < 60; });
      var J = smallest(function (t) { return t.indexOf('justificante de cita') >= 0; });
      if (J) api.jbox = J;
      if (!A || !J || A.contains(J) || J.contains(A) || !(A.compareDocumentPosition(J) & Node.DOCUMENT_POSITION_FOLLOWING)) { api.why = 'CITA CONFIRMADA / Justificante nahi mila'; }
      else {
        while (J.parentElement && J.parentElement !== document.body && !J.parentElement.contains(A) && norm(J.parentElement.textContent).indexOf('presentador') < 0) J = J.parentElement;   // Justificante ka poora dabba
        api.jbox = J;                                                    // v2.29.5.8: doosri tasveer isi dabbe se shuru
        var between = function (n) { return (A.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) && !A.contains(n) && (n.compareDocumentPosition(J) & Node.DOCUMENT_POSITION_FOLLOWING) && !n.contains(J) && !n.contains(A); };
        var els = all.filter(function (e) { return between(e) && !(e.parentElement && between(e.parentElement)); });
        var txts = [], tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
        for (var tn = tw.nextNode(); tn; tn = tw.nextNode()) if (/\S/.test(tn.nodeValue) && between(tn) && !(tn.parentElement && between(tn.parentElement))) txts.push(tn);
        var gap = norm(els.map(function (e) { return e.textContent; }).join(' ') + ' ' + txts.map(function (t) { return t.nodeValue; }).join(' '));
        if (/presentador|titular|telefono|correo electronico|nombre y apellido|hora de la cita|\bdni\/nie\b/.test(gap)) api.why = 'beech mein booking ki details \u2014 kuch nahi chhupaya';
        else {
          els.forEach(hide);
          txts.forEach(function (t) { var s = document.createElement('span'); t.parentNode.replaceChild(s, t); s.appendChild(t); s.style.setProperty('display', 'none', 'important'); wraps.push(s); });
          api.n = els.length + txts.length;
        }
      }
      // cookie patti (Utilizamos cookies\u2026) \u2014 fixed / neeche chipki hui ho to poori
      var ck = smallest(function (t) { return t.indexOf('utilizamos cookies') === 0 || (t.indexOf('utilizamos cookies') >= 0 && t.length < 700); });
      if (ck) {
        var top = ck;
        for (var p = ck; p && p !== document.body; p = p.parentElement) { var cs = getComputedStyle(p); if (cs.position === 'fixed' || cs.position === 'sticky') { top = p; break; } }
        if (norm(top.textContent).length < 900) hide(top);
      }
    } catch (e) { api.why = 'compact error: ' + e.message; }
    return api;
  }
  // v3.0.7: confirmation screenshot ka crop (document coords): Justificante box se shuru, aakhri booking input (Mesa/Hora/Dirección) par khatam
  function shotCropRect(jb) {
    var pY = window.pageYOffset || 0;
    if (!jb || !document.contains(jb)) return null;
    var top = Math.floor(jb.getBoundingClientRect().top + pY) - 8;
    if (top < 0) top = 0;
    var bottom = -1;
    Array.prototype.forEach.call(document.querySelectorAll('input, textarea'), function (el) {
      if (el.type === 'hidden') return;
      if (!String(el.value || '').trim()) return;
      var r = el.getBoundingClientRect();
      if (r.height <= 0) return;
      var t = r.top + pY;
      if (t < top || t > top + 1500) return;
      bottom = Math.max(bottom, r.bottom + pY);
    });
    if (bottom < 0) bottom = top + 900;
    return { top: top, bottom: Math.ceil(bottom + 14) };
  }
  function shotCall(part, timeoutMs, crop) {
    return new Promise(function (resolve) {
      var id = 'sh' + Date.now() + Math.random().toString(36).slice(2, 6), done = false;
      function fin(r) { if (done) return; done = true; window.removeEventListener('__CITA_SHOT_RES__', on); resolve(r || null); }
      function on(e) { if (e && e.detail && e.detail.id === id) fin(e.detail.r); }
      window.addEventListener('__CITA_SHOT_RES__', on);
      setTimeout(function () { fin(null); }, timeoutMs || 38000);
      var nm = ''; try { nm = String((C() && (C().profileName || C().name)) || ''); } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('__CITA_SHOT__', { detail: { id: id, name: nm, part: part, crop: crop || null } })); } catch (e) { fin(null); }
    });
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.9.0 \u2014 2-MOBILE RELAY (R = reload mobile, W = waiter mobile)
  // R: con Cl@ve NIE page par refresh; office open dikhe => foran reload se confirm => W ko signal.
  // W: con Cl@ve NIE page par data bhar k ruka rehta hai; R ka CONFIRMED signal aate hi Aceptar.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var RL_CONFIRM_LOADS = 1;          // v2.10: R office open dikhte hi FORAN signal (dobara reload se confirm nahi)
  var RL_GO_TTL        = 20000;      // W: CONFIRMED signal itne ms tak taaza maana jata hai
  var RL_SALIR_WAIT    = 120000;     // v2.10: W: Salir page par 2 minute wait \u2014 har Salir page ka apna 2 minute (reload ke baad naya page, naya 2 minute). Is dauran R ka naya signal aaye to EK reload; signal na aaye to restart (v2.28.6)
  // v2.28.9: R ka 4 minute ka run (RL_RUN_MS) aur 6 minute ka cooldown (RL_CD_MS / RL_W_PREP_MS / RL_SUSTAIN_MS) POORA KHATAM \u2014 R lagatar reload, W lagatar wait
  var RL_W_WAIT_MS     = 5 * 60000;  // v2.29.5.48: Con Cl@ve par kul 5 minute (pehle 4)  // v2.29.0: W NIE page par (data bhar ke) itni der R ke signal ka intezar; signal nahi => sirf W Provincia page par wapas + Con Cl@ve dobara (R reload jaari)
  // v2.29.0: R office OPEN dikhe => HAR 2 SECOND par reload + har page par signal (office band hone tak); band => tay seconds. R ruke sirf jab W date page (ya aage) par pahunch jaye.
  //          W: R ne office OPEN bataya ho => Provincia \u2192 Con Cl@ve click tak thori tez speed; NIE page par office ab bhi OPEN => data bhar ke 1300 ms baad Aceptar, warna wohi normal (R ke signal ka intezar)
  var RL_OPEN_RELOAD_MS = 2000;      // R: office open => reload har itne ms par (page load ka waqt isi mein ginta hai)
  var RL_OPEN_MIN_MS    = 600;       // R: page par kam az kam itni der rukna (signal + banner ke liye) \u2014 load 2 s se zyada le to bhi
  var RL_W_SELF_MS      = 1300;      // W: office ab bhi OPEN => data bhar ke itne ms baad Aceptar (pehle 1000)
  var RL_OPEN_FRESH_MS  = 8000;      // W: R ka "office OPEN" itne ms tak taaza maana jata hai (speed + 1300 ms rule ke liye)
  var W_FAST_PACE       = 0.6;       // W (Provincia \u2192 Con Cl@ve click): humanPause ka multiplier \u2014 0.6 = 40% kam intezar ("thori tez")
  var W_FAST_SETTLE_MS  = 70;        // W tez: page load ke baad settle (normal PAGE_SETTLE_MS)
  var W_FAST_GATE_MS    = 100;       // W tez: page-ready dobara check karne ka waqfa (normal 250)
  function relayRole() { try { var r = C().relayRole; return (r === 'R' || r === 'W') ? r : ''; } catch (e) { return ''; } }
  function relaySend(ev) { try { if (ev && /^R_(CONFIRMED|STATUS|OPEN_PRE)$/.test(ev.type) && window.performance && performance.timeOrigin) ev.pa = Math.max(0, Math.round(Date.now() - performance.timeOrigin)); } catch (e0) {} try { window.dispatchEvent(new CustomEvent('__CITA_RELAY__', { detail: { op: 'send', ev: ev } })); } catch (e) {} }
  function relayAsk(op, timeoutMs, why) {
    return new Promise(function (resolve) {
      var id = 'rl' + Date.now() + Math.random().toString(36).slice(2, 6), done = false;
      function fin(r) { if (done) return; done = true; window.removeEventListener('__CITA_RELAY_RES__', on); resolve(r || null); }
      function on(e) { if (e && e.detail && e.detail.id === id) fin(e.detail.r); }
      window.addEventListener('__CITA_RELAY_RES__', on);
      setTimeout(function () { fin(null); }, timeoutMs || 3000);
      try { window.dispatchEvent(new CustomEvent('__CITA_RELAY__', { detail: { op: op, id: id, why: why || '' } })); } catch (e) { fin(null); }
    });
  }
  var __rlFresh = 0;     // R ka taaza CONFIRMED (local time) \u2014 0 = koi nahi
  var __rlGoCb = null;   // W ka intezar karta callback
  var __rlMinSeq = 0;
  var RL_STATUS_GO_MS = 5000;   // v2.29.5.17: R_STATUS (open) itna taaza ho to signal maana jaye    // v2.10: sirf is seq se NAYE signals maane jayen (Salir par purana signal ignore)
  var __rlOpenAt = 0;    // v2.29.0: R ne office OPEN kab bataya (local ms) \u2014 0 = nahi bataya / band
  var __rlNotBefore = 0; // v2.29.0: W hold \u2014 is waqt (ms) se pehle signal par bhi click nahi (office pehle se open tha => data bhar ke 1300 ms)
  var __rlNbTimer = null;
  function rlNoteOpen(open, age) { __rlOpenAt = open ? (Date.now() - Math.max(0, age || 0)) : 0; }
  function rlOpenFresh(maxMs) { return !!__rlOpenAt && (Date.now() - __rlOpenAt) <= (maxMs || RL_OPEN_FRESH_MS); }
  // relay /state se: R ne abhi office OPEN bataya? => us event ka local waqt, warna 0.  (R_STATUS taaza + open, ya R_CONFIRMED taaza jise R_CLOSED / R_ERROR ne baad mein kaata na ho)
  function rlOpenFromState(st) {
    var l = st && st.last; if (!l) return 0;
    var rs = l.R_STATUS, c = l.R_CONFIRMED, cl = l.R_CLOSED, er = l.R_ERROR, best = 0, now = Date.now();
    if (rs && rs.open === true && rs.age <= RL_OPEN_FRESH_MS) best = Math.max(best, now - rs.age);
    if (c && c.age <= RL_OPEN_FRESH_MS && !(cl && cl.seq > c.seq) && !(er && er.seq > c.seq)) best = Math.max(best, now - c.age);
    if (rs && rs.open === false && rs.age <= RL_OPEN_FRESH_MS && (!c || rs.seq > c.seq)) best = 0;      // R ka naya status "band" hai
    return best;
  }
  // v3.0.9: wait khatam hone par bhi agar R ka FRESH "office OPEN" signal hai to Provincia par restart NAHI, balkay continue
  function rlOpenNowFresh(cb) {
    relayAsk('state', 1500).then(function (st) {
      var l = (st && st.last) || {}, rs = l.R_STATUS, c = l.R_CONFIRMED, cl = l.R_CLOSED, er = l.R_ERROR;
      var stT = !!(rs && rs.open === true && (rs.age || 0) <= RL_STATUS_GO_MS && !(cl && cl.seq > rs.seq));
      var cfT = !!(c && (c.age || 0) <= RL_GO_TTL && !(cl && cl.seq > c.seq) && !(er && er.seq > c.seq));
      cb(stT || cfT);
    }, function () { cb(false); });
  }
  function rlContinueOpen(why) {
    L('RELAY W: ' + why + ' \u2014 Provincia par NAHI jaayega, signal par continue', '#00ff88');
    showBanner('\u2705 ' + why + ' \u2014 continue (Provincia nahi)', 'linear-gradient(135deg,#006633,#003318)');
    __rlFresh = Date.now(); __rlNotBefore = 0; relayTryGo();
  }
  function relayTryGo() {
    if (!__rlGoCb || !__rlFresh || (Date.now() - __rlFresh) > RL_GO_TTL) return;
    var now = Date.now();
    // v2.29.5.33: Anular cita abhi dabaya (Anular page aa raha hai) => Solicitar abhi NAHI dabana (do POST takra kar site Provincia par bhej deti thi).
    //   Anular -> Volver -> Solicitar par wapas aate hi wahi signal (relay mein yaad + R har 1 s dohrata hai) => foran Solicitar.
    if (window.__RL_HOLD_WHY__ === 'SOLICITAR' && window.__KA_CLICK_AT__ && now - window.__KA_CLICK_AT__ < 15000) {
      if (!window.__KA_DEFER_LOG__) { window.__KA_DEFER_LOG__ = 1; L('RELAY W: signal aaya magar Anular cita abhi chal raha \u2014 Volver ke baad Solicitar par aate hi foran click', '#ffcc00'); }
      if (!__rlNbTimer) __rlNbTimer = setTimeout(function () { __rlNbTimer = null; relayTryGo(); }, 1000);
      return;
    }
    if (__rlNotBefore > now) {          // v2.29.0: office pehle se open tha \u2014 click data bhar ke 1300 ms se pehle nahi (signal baad mein bhi kaam karega)
      if (!__rlNbTimer) __rlNbTimer = setTimeout(function () { __rlNbTimer = null; relayTryGo(); }, __rlNotBefore - now + 5);
      return;
    }
    var cb = __rlGoCb; __rlGoCb = null; cb();
  }
  // v2.29.5.48: Solicitar / Salir par intezar => sirf wo R signal jiska R page is mobile ke yahan pohanchne ke BAAD load hua
  //   (yani R ne dobara reload karke office abhi bhi open dekha). R ka purana page (pohanchne se pehle ka) signal dohraye to wo nahi.
  function rlAfterArr(ev) {
    var w = window.__RL_HOLD_WHY__;
    if (!ev || w !== 'SOLICITAR' || !window.__SOL_ARR__ || typeof ev.pa !== 'number') return true;     // v2.29.5.49: sirf Solicitar (Salir ko foran)
    return (ev.pa + (ev.age || 0)) < (Date.now() - window.__SOL_ARR__);
  }
  // W jab ready ho: shayad R pehle hi confirm kar chuka ho \u2014 relay se last state poochho.
  // notBefore (v2.29.0): R ne pehle hi OPEN bataya => click us waqt se pehle nahi (data bhar ke 1300 ms)
  function relayCheckLate(notBefore) {
    relayAsk('state', 2500).then(function (st) {
      var l = st && st.last; if (!l) return;
      var c = l.R_CONFIRMED;
      var pre = l.R_OPEN_PRE;      // v2.29.5.27: Con Cl@ve / NIE wala waiter R ka pehla open bhi le
      if (pre && window.__RL_HOLD_WHY__ !== 'SOLICITAR' && (!c || pre.seq > c.seq)) c = pre;
      if (!c) return;
      if (c.seq <= __rlMinSeq) return;
      if (!rlAfterArr(c)) return;
      if ((l.R_CLOSED && l.R_CLOSED.seq > c.seq) || (l.R_ERROR && l.R_ERROR.seq > c.seq)) return;
      if (c.age > RL_GO_TTL) return;
      if (notBefore && notBefore > __rlNotBefore) __rlNotBefore = notBefore;
      __rlFresh = Date.now() - c.age; relayTryGo();
    });
  }
  if (window === window.top) {
    window.addEventListener('__CITA_RELAY_EVT__', function (e) {
      var ev = e && e.detail && e.detail.ev; if (!ev) return;
      if (ev.type === 'R_CONFIRMED') { rlNoteOpen(true, ev.age); if (ev.seq && ev.seq <= __rlMinSeq) return; if (!rlAfterArr(ev)) return; __rlFresh = Date.now() - (ev.age || 0); relayTryGo(); }
      else if (ev.type === 'R_OPEN_PRE') {     // v2.29.5.27: R ko pehli dafa open dikha \u2014 Con Cl@ve / NIE wala waiter foran; Solicitar wala R ke confirm ka intezar
        if (!__rlGoCb || window.__RL_HOLD_WHY__ === 'SOLICITAR') { if (__rlGoCb) L('RELAY W: R ko office open dikha \u2014 R confirm reload kar raha hai, confirm aate hi Solicitar', '#ffcc00'); return; }
        if (ev.seq && ev.seq <= __rlMinSeq) return;
        rlNoteOpen(true, ev.age); __rlFresh = Date.now() - (ev.age || 0); relayTryGo();
      }
      else if (ev.type === 'R_CLOSED' || ev.type === 'R_ERROR') { __rlFresh = 0; rlNoteOpen(false); }
      else if (ev.type === 'R_RELOAD_START' && relayRole() === 'W') {     // v2.29.5.25
        window.__R_RL_START_AT__ = Date.now();
        L('RELAY: R ne reload shuru kar diya \u2014 W / M active (intezar jaari)', '#00ff88');
        try { screenAwake(); } catch (e) {}
        try { document.documentElement.setAttribute('data-cita-ralive', '\ud83d\udce1 R ne reload shuru kiya \u2014 ACTIVE'); } catch (e) {}
        if (__rlGoCb) showBanner('\ud83d\udce1 R ne reload shuru kar diya \u2014 ye mobile ACTIVE hai, office open hote hi signal aayega', 'linear-gradient(135deg,#004488,#002244)');
      }
      else if (ev.type === 'R_STATUS') {
        rlNoteOpen(ev.open === true, ev.age);
        // v2.29.5.17: R har 2 s "office OPEN" status bhi bhejta hai - R_CONFIRMED kisi wajah se na pahunche to bhi isi se foran chalo
        if (ev.open === true && ev.sig !== false && (ev.age || 0) <= RL_STATUS_GO_MS && !(ev.seq && ev.seq <= __rlMinSeq) && rlAfterArr(ev)) { __rlFresh = Date.now() - (ev.age || 0); relayTryGo(); }
      }
    });
    // v2.29.5.17: intezar (NIE / Solicitar / Salir) ke dauran har 2 s relay se KHUD poochho "R ne office open bataya?" - push event
    //   (background so gaya / tab tak message na pahuncha / internet tunnel ka jhatka) chhoot jaye to bhi 2 s ke andar signal mil jaye.
    setInterval(function () {
      if (!__rlGoCb || window.__RL_POLL_BUSY__ || relayRole() !== 'W') return;
      window.__RL_POLL_BUSY__ = true;
      relayAsk('state', 2500).then(function (st) {
        window.__RL_POLL_BUSY__ = false;
        rlHudR(st);
        if (!__rlGoCb) return;
        var l = (st && st.last) || {}, c = l.R_CONFIRMED, rs = l.R_STATUS, cl = l.R_CLOSED, er = l.R_ERROR;
        if (l.R_OPEN_PRE && window.__RL_HOLD_WHY__ !== 'SOLICITAR' && (!c || l.R_OPEN_PRE.seq > c.seq)) c = l.R_OPEN_PRE;     // v2.29.5.27
        var at = 0;
        if (c && c.seq > __rlMinSeq && c.age <= RL_GO_TTL && !(cl && cl.seq > c.seq) && !(er && er.seq > c.seq) && rlAfterArr(c)) at = Date.now() - c.age;
        if (rs && rs.open === true && rs.sig !== false && rs.seq > __rlMinSeq && rs.age <= RL_STATUS_GO_MS && rlAfterArr(rs)) at = Math.max(at, Date.now() - rs.age);
        if (!at) return;
        if (!window.__RL_POLL_LOGGED__) { window.__RL_POLL_LOGGED__ = true; L('RELAY W: relay se poochha - R office OPEN bata raha hai -> chalo', '#00ff88'); }
        __rlFresh = at; relayTryGo();
      }, function () { window.__RL_POLL_BUSY__ = false; });
    }, 2000);
    // v2.29.5.18: teeno mobile ZINDA rahein - har 3 s relay se R ka haal (intezar na bhi ho): background soye nahi, HUD par R ka haal dikhe
    setInterval(function () {
      if (!ON() || !relayRole() || window.__RL_HB_BUSY__ || __rlGoCb) return;            // intezar ke dauran upar wala 2 s poll yahi kaam karta hai
      window.__RL_HB_BUSY__ = true;
      relayAsk('state', 2500).then(function (st) { window.__RL_HB_BUSY__ = false; rlHudR(st); }, function () { window.__RL_HB_BUSY__ = false; });
    }, 3000);
  }
  // v2.29.5.18: HUD ki line par R ka haal: "R: OPEN (2 s pehle)" / "R: band" / "R se rabta nahi"
  // v2.29.5.25: W / M har 10 s dekhte hain R reload kar raha hai ya nahi (R ka aakhri status kitna purana) \u2014 na kare to saaf batao
  if (window === window.top) setInterval(function () {
    try {
      if (!ON() || relayRole() !== 'W') return;
      var st = window.__RL_LAST_ST__;
      if (!st) { if (window.__RL_LAST_ST_AT__) document.documentElement.setAttribute('data-cita-ralive', '\u26a0\ufe0f relay se rabta nahi'); return; }
      var l = st.last || {}, rs = l.R_STATUS, p = st.peers || {};
      var rOn = p.R !== null && p.R !== undefined && p.R < 45000;
      var age = rs ? rs.age + (Date.now() - (window.__RL_LAST_ST_AT__ || Date.now())) : 1e9;
      var dly = Date.now() - (window.__RL_LAST_ST_AT__ || Date.now()), rst = l.R_RELOAD_START;
      var stAge = Math.min(Date.now() - (window.__R_RL_START_AT__ || 0), rst ? rst.age + dly : 1e9);
      if (rs && stAge < age) age = stAge;                    // R ne abhi reload shuru kiya => purana (pichhle session ka) status ginti mein nahi
      var bad = !rOn ? 'R OFFLINE hai (relay se juda nahi)'
        : !rs ? (stAge < 30000 ? '' : 'R ne abhi reload shuru NAHI kiya')                                   // R juda hai par ek bhi status nahi
        : (age > 20000 ? 'R ne ' + Math.round(age / 1000) + ' s se reload NAHI kiya' : '');
      if (!bad && !rs) { document.documentElement.setAttribute('data-cita-ralive', '\ud83d\udce1 R ne reload shuru kiya \u2014 ACTIVE'); window.__R_WAS_BAD__ = false; return; }
      var okT = (rs && rs.paused) ? '\u23f8 R ruka hai (W / M aage chal rahe)' : '\u2705 R reload chal raha (' + Math.round(age / 1000) + ' s)';
      document.documentElement.setAttribute('data-cita-ralive', bad ? '\u26a0\ufe0f ' + bad : okT);
      var wasBad = window.__R_WAS_BAD__; window.__R_WAS_BAD__ = !!bad;
      if (bad && (!wasBad || !window.__R_BAD_AT__ || Date.now() - window.__R_BAD_AT__ > 60000)) {   // theek -> kharab hote hi foran, phir har 60 s
        window.__R_BAD_AT__ = Date.now();
        L('RELAY W: ' + bad + ' \u2014 R mobile check karo', '#ff4444');
        if (__rlGoCb) showBanner('\u26a0\ufe0f ' + bad + ' \u2014 R mobile dekho (Termux / Kiwi / screen). Ye mobile signal ke intezar mein ACTIVE hai', 'linear-gradient(135deg,#884400,#442200)');
      }
    } catch (e) {}
  }, 10000);
  function rlHudR(st) {
    window.__RL_LAST_ST__ = st; window.__RL_LAST_ST_AT__ = Date.now();
    try {
      var t;
      if (!st) t = '\u274c relay se rabta nahi';
      else {
        var l = st.last || {}, rs = l.R_STATUS, c = l.R_CONFIRMED, p = st.peers || {};
        var rOn = p.R !== null && p.R !== undefined && p.R < 45000;
        if (!rOn) t = '\u26aa R offline';
        else if (c && c.age < 20000 && !(l.R_CLOSED && l.R_CLOSED.seq > c.seq)) t = '\ud83d\udfe2 R: OFFICE OPEN (' + Math.round(c.age / 1000) + ' s pehle)';
        else if (rs && rs.age < 15000) t = rs.open ? '\ud83d\udfe2 R: office OPEN' : '\ud83d\udfe1 R: office band (reload jaari)';
        else t = '\ud83d\udfe1 R: status purana';
        if (relayRole() === 'R') t = 'W ' + (p.W !== null && p.W !== undefined && p.W < 45000 ? '\ud83d\udfe2' : '\u274c') + ' M ' + (p.M !== null && p.M !== undefined && p.M < 45000 ? '\ud83d\udfe2' : '\u274c');
      }
      document.documentElement.setAttribute('data-cita-r', t);
    } catch (e) {}
  }

  // \u2500\u2500 v2.11: R har 2s office open/band ki details bhejta hai; W mobile par neeche box mein dikhti hain
  //    (jab tak W par office nahi dikh jata \u2014 yani W OFICINA/FORM/DATE... stage par na pahunch jaye)
  var __rlStat = null, __rlStatAt = 0;
  function relayWShowsOffice() {
    var st = window.__RL_LAST_STAGE__;
    return st === 'OFICINA' || st === 'FORM' || st === 'DATE' || st === 'REVIEW' || st === 'DONE';
  }
  function relayRenderStatus() {
    try {
      var id = '__rl_stat__', el = document.getElementById(id);
      if (relayRole() !== 'W' || relayWShowsOffice() || !__rlStat) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('div'); el.id = id;
        el.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:999998;padding:6px 8px;font:bold 13px monospace;text-align:center;color:#fff;pointer-events:none';
        (document.body || document.documentElement).appendChild(el);
      }
      var age = Math.round((Date.now() - __rlStatAt) / 1000);
      if (age > 7) {
        el.style.background = '#555';
        el.textContent = '\ud83d\udce1 R se status nahi aa raha (' + age + 's)';
        return;
      }
      var o = __rlStat.open, ck = !o && __rlStat.checking;      // v2.29.5.3: R ne open dekha, confirm-reload chal raha
      el.style.background = o ? '#0a7a3a' : (ck ? '#8a6d00' : '#a02020');
      el.textContent = '\ud83d\udce1 R: office ' + (o ? 'OPEN \u2705' : (ck ? 'OPEN? \ud83d\udd0e confirm ho raha' : 'BAND \u274c')) + ' | reload #' + (__rlStat.n || 0) + ' | ' + (__rlStat.paused ? 'R ruka hua' : 'R reload jaari') + ' | ' + age + 's pehle';
    } catch (e) {}
  }
  if (window === window.top) {
    window.addEventListener('__CITA_RELAY_EVT__', function (e) {
      var ev = e && e.detail && e.detail.ev;
      if (ev && ev.type === 'R_STATUS') { __rlStat = ev; __rlStatAt = Date.now() - (ev.age || 0); relayRenderStatus(); }
    });
    setInterval(function () { if (relayRole() === 'W') relayRenderStatus(); }, 1000);
  }
  // v2.28.9: purane build (v2.24\u2013v2.28.8) ke 4/6-minute ke sessionStorage nishan (is tab mein bache hon) ek baar saaf \u2014 naya code inhein padhta hi nahi, sirf safai
  function relayLegacyClean() {
    ['__RL_CD_UNTIL__', '__RL_CD_OPEN__', '__RL_CD_KIND__', '__RL_RUN_START__', '__RL_OPEN_SINCE__', '__RL_WAS_OPEN__', '__RL_CD_PARKED__', '__RL_CD_RESTARTED__', '__RL_START_AT__', '__RL_W_CYC__'].forEach(ssDel);
  }
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.28.5: R par provincia / tramite khali (Con Cl@ve R par hamesha hai) \u2014 W se maango
  //   Pehle: "Provincia configurada nahi \u2014 manually select karo" par R ruk jata tha jab ke W aage chal raha hota. Ab R (page) background (relay.js) se storage DOBARA parhwata hai:
  //   data wahan ho (page ka config purana tha) => tab reload; na ho => background W ko R_NEED_PROFILE bhejta hai, W PROFILE_DATA (provincia / tramite / Cl@ve option) se jawab deta hai,
  //   R apply karke confirm karta hai aur tab reload. Background ki ginti (5 koshish, badhta waqfa) aur page ki hadd (12 baar, har 12s) \u2014 dono bounded; jawab (R_PROFILE_STATE) se banner badalta hai.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var RL_NEED_PAGE_MAX = 12;           // page ki hadd: ek START ke liye itni baar (har RL_NEED_PAGE_GAP par) background se poochna
  var RL_NEED_PAGE_GAP = 12000;
  function relayR_needBanner(state, info) {
    try {
      info = info || {};
      var what = info.kind || ((info.miss && info.miss.length) ? info.miss.join(' + ') : 'provincia / tramite');
      var n = (info.n ? (' (' + info.n + '/' + (info.max || 5) + ')') : '');
      var T = {
        asking:      ['\u23f3 R: ' + what + ' khali \u2014 storage check + W se profile maang raha hai (' + (info.c || 1) + '/' + RL_NEED_PAGE_MAX + ')...', '#cc6600'],
        asked:       ['\ud83d\udce8 R: ' + what + ' khali \u2014 W ko request bheji' + n + ', W ke jawab ka intezar...', '#cc6600'],
        waiting:     ['\u23f3 R: W ke jawab ka intezar' + n + '...', '#cc6600'],
        verify_bad:  ['\ud83d\udd0e R: confirm karne par ' + what + ' khali mila \u2014 W se maang raha hai...', '#cc6600'],
        stale:       ['\ud83d\udd04 R: data storage mein mil gaya \u2014 page reload ho raha hai (naya config)...', '#0a7a3a'],
        ok:          ['\u2705 R: W se provincia / tramite / Con Cl@ve mil gaya \u2014 page reload ho raha hai...', '#0a7a3a'],
        w_empty:     ['\u26a0\ufe0f R: W ke paas bhi ' + what + ' khali hai' + (info.reason === 'W_NOT_STARTED' ? ' (W par START nahi hua)' : '') + ' \u2014 W mobile par provincia / tramite select karke Save / START karein, R khud le lega', '#cc3300'],
        exhausted:   ['\u26a0\ufe0f R: W se profile ' + (info.max || 5) + ' baar maangi \u2014 jawab nahi mila. W mobile ka relay / START check karein, phir W par START dobara dabayein', '#cc0000'],
        not_running: ['\u26d4 R: bot band hai (koi profile active nahi) \u2014 W par START dabayein', '#cc3300'],
        relay_down:  ['\ud83d\udce1 R: relay se rabta nahi \u2014 W se profile nahi maangi ja saki, dobara koshish hogi...', '#cc3300'],
        off:         ['\u26a0\ufe0f R: relay band hai \u2014 W se profile nahi maangi ja sakti', '#cc3300']
      };
      var t = T[state]; if (!t) return;
      showBanner(t[0], t[1]);
    } catch (e) {}
  }
  function relayR_needProfile(kind) {
    try {
      if (relayRole() !== 'R' || window !== window.top) return false;
      var n = String((C() && C().relayStartAt) || ''), st = null;
      try { st = JSON.parse(ssGet('__RL_NEED__') || 'null'); } catch (e0) { st = null; }
      if (!st || st.n !== n) st = { n: n, c: 0 };
      if (st.c >= RL_NEED_PAGE_MAX) { relayR_needBanner('exhausted', { max: 5 }); return true; }
      st.c++; ssSet('__RL_NEED__', JSON.stringify(st));
      L('RELAY R: ' + kind + ' khali \u2014 storage check + W se profile maang raha hai (page ' + st.c + '/' + RL_NEED_PAGE_MAX + ')', '#ffaa00');
      relayR_needBanner('asking', { kind: kind, c: st.c });
      relayAsk('profile', 5000, kind).then(function (res) {
        var s = (res && res.state) || 'relay_down';
        relayR_needBanner(s, { kind: kind, n: res && res.n, max: res && res.max, miss: res && res.miss });
        if (s === 'stale' || s === 'not_running' || s === 'off' || s === 'exhausted') return;      // stale: background tab reload kar raha hai; baaqi: dobara poochne ka fayda nahi
        setTimeout(function () { relayR_needProfile(kind); }, RL_NEED_PAGE_GAP);                  // ab bhi khali? (W ka jawab / reload na aaya to) dobara \u2014 hadd 12 baar
      });
      return true;
    } catch (e) { return false; }
  }

  function relayR_startStatus(open) {
    window.__RL_R_OPEN__ = open;
    var n = (parseInt(ssGet('__RL_N__'), 10) || 0) + 1; ssSet('__RL_N__', String(n));
    if (window.__RL_STAT_IV__) return;
    function send() { relaySend({ type: 'R_STATUS', open: !!window.__RL_R_OPEN__, n: n, paused: !!window.__RL_R_PAUSED__, sig: !!window.__RL_SIG_ON__ }); }   // v2.29.5.29: sig=false => open status signal nahi (sirf haal)
    send(); window.__RL_STAT_IV__ = setInterval(send, 2000);
    // v2.13: office open hai aur W "go" mode mein hai => har 1.5s signal dobara bhejte raho
    window.__RL_SIG_IV__ = setInterval(function () {
      if (!(window.__RL_R_OPEN__ && window.__RL_SIG_ON__) || window.__RL_ARR_FIRED__) return;
      // v2.29.5.48: koi W / M is page ke load hone ke BAAD Solicitar / Salir par pohancha => purana signal dohrana nahi; FORAN dobara reload => ab bhi open => tab signal
      relayAsk('state', 1200).then(function (st) {
        if (window.__RL_ARR_FIRED__ || !window.__RL_R_OPEN__) return;
        var pageAgo = Date.now() - ((window.performance && performance.timeOrigin) || Date.now()), who = [];
        [['W', 'W_STAGE'], ['M', 'M_STAGE']].forEach(function (x) {
          var sg = st && st.last && st.last[x[1]];
          if (sg && sg.stage === 'SOLICITAR' && relayOneMode(st, x[0], x[1]) === 'go' && sg.age + 100 < pageAgo) who.push(x[0] + ' (' + sg.stage + ')');     // v2.29.5.49: confirm sirf Solicitar
        });
        if (who.length) {
          window.__RL_ARR_FIRED__ = true; window.__RL_SIG_ON__ = false;
          L('RELAY R: ' + who.join(' + ') + ' abhi pohancha \u2014 v3.0.5: confirm reload HATA diya, FORAN signal', '#ffcc00');
        }
        relaySend({ type: 'R_CONFIRMED', streak: 1, repeat: true });
      });
    }, 1500);
  }

  // \u2500\u2500 v2.10: W apni stage R ko batata hai; R us hisaab se reload speed/pause karta hai \u2500\u2500
  //  PRE/NIE/DATE/REVIEW/DONE => R PAUSE | FORM/OFICINA => R 10s par reload | NIE_READY/SOLICITAR/SALIR => R normal
  var RL_SLOW_MS = 10000;
  function relayStage(st) {
    if (relayRole() !== 'W') return;
    if (window.__RL_LAST_STAGE__ === st) return; window.__RL_LAST_STAGE__ = st;
    relaySend({ type: 'W_STAGE', stage: st });
  }
  function relayReportStage(path, bt) {
    var st = 'PRE';
    if (ssGet('__KA_BACK__')) { relayStage('SOLICITAR'); return; }   // v2.20: keepalive (Anular/Volver) \u2014 R reload jaari rakhe
    try {
      if (isRealConfirmation(bt)) { relayStage('DONE'); return; }
      // v2.19.2: "no hay citas" + Salir page \u2014 path kuch bhi ho, W SALIR stage hai (pehle ye 'PRE' ban kar R ko rok deta tha)
      if (path.indexOf('acEntrada') < 0 && pageHasSalir() && !solicitarBtnVisible() && noCitaTextOnPage() && bt.indexOf('seleccione') < 0) { relayStage('SALIR'); return; }
      if (path.indexOf('acValidarEntrada') < 0 && isSolicitarPageNow()) st = 'SOLICITAR';   // v2.29.5.21
      else if (path.indexOf('acEntrada') >= 0) st = 'NIE';
      else if (path.indexOf('acValidarEntrada') >= 0) st = (pageHasSalir() && bt.indexOf('solicitar cita') < 0 && !solicitarBtnVisible() && noCitaTextOnPage()) ? 'SALIR' : 'SOLICITAR';
      else if (path.indexOf('acVerFormulario') >= 0) st = 'FORM';
      else if (path.indexOf('acVerificarCita') >= 0 || path.indexOf('acConfirmar') >= 0) {
        st = isRealConfirmation(bt) ? 'DONE' : 'REVIEW';
      }
      else if (path.indexOf('acCitar') >= 0 || path.indexOf('acOfertarCita') >= 0) {
        var form = (bt.indexOf('tel\u00e9fono') >= 0 || bt.indexOf('telefono') >= 0) && (bt.indexOf('correo electr') >= 0 || bt.indexOf('repite') >= 0 || bt.indexOf('e-mail') >= 0) && bt.indexOf('selecciona oficina') < 0;
        var libre = Array.from(document.querySelectorAll('td')).some(function (td) { return td.textContent.trim().toUpperCase() === 'LIBRE'; });
        if (form) st = 'FORM';
        else if (hasCitasOnPage() || libre || bt.indexOf('selecciona una de las siguientes citas') >= 0 || bt.indexOf('buscar nuevas citas') >= 0) st = 'DATE';
        else if (pageHasSalir() && bt.indexOf('solicitar cita') < 0 && !solicitarBtnVisible() && !hasRealOptions(getOficinaSel()) && !clickKwSyncExists(['siguiente'])) st = 'SALIR';
        else if (hasRealOptions(getOficinaSel())) st = 'OFICINA';
        else st = 'PRE';
      }
      else if (bt.indexOf('verificaci\u00f3n') >= 0 && bt.indexOf('c\u00f3digo') >= 0) st = 'REVIEW';
    } catch (e) {}
    relayStage(st);
  }
  // v2.29.0: R KABHI nahi rukta \u2014 chahe W Provincia / tramite / Con Cl@ve / NIE / Solicitar / Salir / office page par ho (pehle PRE / NIE par R ruk jata tha).
  //   Ruk'ta sirf tab hai jab W DATE (tareekh wala) page par pahunch jaye \u2014 aur us ke baad ke pages (FORM / REVIEW / DONE) par bhi (booking chal rahi hai).
  //   'go' => R reload karta hai + office open ho to signal deta hai.
  // v2.29.5.3: 3-mobile \u2014 W aur M dono waiter. R tabhi rukta hai jab JO BHI waiter online hai wo sab booking (DATE / FORM / REVIEW / DONE) par hon;
  //   ek bhi waiter abhi NIE / Solicitar par intezar kar raha ho to R reload + signal jaari (signal dono ko jata hai, jo ready ho wo Aceptar dabata hai).
  function relayOneMode(st, role, key) {
    var p = st && st.peers;
    if (!p || p[role] === null || p[role] === undefined || p[role] > 45000) return 'off';   // ye waiter offline
    var s = st.last && st.last[key]; if (!s) return 'go';
    if (s.stage !== 'DONE' && s.age > 15 * 60000) return 'go';                  // purani/atki hui stage ignore
    switch (s.stage) {
      case 'DATE': case 'FORM': case 'REVIEW': case 'DONE': return 'pause';
      default: return 'go';
    }
  }
  function relayWMode(st) {
    var w = relayOneMode(st, 'W', 'W_STAGE'), m = relayOneMode(st, 'M', 'M_STAGE');
    // v3.0.1: W YA M mein se KOI BHI dates / booking page par pahunche => R reload ROK de. Is se pehle sirf tab rukta tha jab SAB online waiter booking par hon.
    //         Jab tak koi dates page load na ho, R reload jaari rakhta hai (offline waiter ignore).
    if (w === 'pause' || m === 'pause') return 'pause';
    return 'go';
  }
  function relayWaitersStageTxt(st) {
    var l = (st && st.last) || {}, out = [];
    if (relayOneMode(st, 'W', 'W_STAGE') !== 'off') out.push('W "' + (l.W_STAGE ? l.W_STAGE.stage : '?') + '"');
    if (relayOneMode(st, 'M', 'M_STAGE') !== 'off') out.push('M "' + (l.M_STAGE ? l.M_STAGE.stage : '?') + '"');
    return out.join(' + ') || '?';
  }
  // v2.20: W tabhi khud reload/restart kare jab R sach mein reload kar raha ho
  function relayRReloading() {
    return relayAsk('state', 2500).then(function (st) {
      var rs = st && st.last && st.last.R_STATUS, p = st && st.peers;
      return !!(rs && rs.age < 15000 && p && p.R !== null && p.R !== undefined && p.R < 45000);
    });
  }
  function rlFmt(ms) { ms = Math.max(0, Math.round(ms / 1000)); return Math.floor(ms / 60) + ':' + ('0' + (ms % 60)).slice(-2); }
  // v2.20: Solicitar Cita page par ruke hue W ka session zinda rakhne ke liye: har 1 minute "Anular cita" -> "Volver"
  // v2.29.5.18: Solicitar Cita par intezar ka POORA chakkar (W / M) - sessionStorage mein waqt, page badalne par bhi yaad:
  //   * pehunchte hi ginti shuru (t0). FORAN Anular kabhi nahi - pehla Anular poore 1 minute baad, phir har 1 minute: Anular cita -> Volver -> wapas Solicitar.
  //   * t0 se THEEK 4 minute baad: shuru se dobara (cookies clear + Provincia page, same IP same data) -> Con Cl@ve -> NIE -> phir Solicitar par naya 4-min chakkar.
  //   * signal mila => chakkar khatam. Anular ke baad 40 s mein Solicitar par wapas na aaye => shuru se dobara.
  var SOLW_KA_MS = 60000, SOLW_RESTART_MS = 300000;     // v2.29.5.48: Solicitar par kul 5 minute (pehle 4), har 1 min Anular -> Volver
  function solwGet() { try { return JSON.parse(ssGet('__SOLW__') || 'null'); } catch (e) { return null; } }
  function solwSet(o) { ssSet('__SOLW__', JSON.stringify(o)); }
  function solwClear() { ssDel('__SOLW__'); ssDel('__KA_BACK__'); ssDel('__KA_RET__'); }
  function solwRestart(why) {
    if (window.__SOLW_RESTARTING__) return; window.__SOLW_RESTARTING__ = true;
    solwClear();
    L('SOLICITAR: ' + why + ' - shuru se dobara (same IP, same data) -> Con Cl@ve -> Solicitar', '#ff8800');
    showBanner('\ud83d\udd01 ' + why + ' - shuru se dobara, phir Solicitar Cita par intezar...', 'linear-gradient(135deg,#884400,#442200)');
    __rlGoCb = null; window.__RL_S6_HOLD__ = false;
    bgSend({ type: 'RELAY_RESTART_LOCAL', url: NC_BASE() });
    setTimeout(function () { try { window.location.href = NC_BASE(); } catch (e) {} }, 4000);   // background jawab na de to khud
  }
  // v2.29.5.33: Volver ne history.back se purana Solicitar page (bfcache) wapas dikhaya => script dobara nahi chalti \u2014 yahin keepalive ka haal theek karo
  try {
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      window.__KA_CLICK_AT__ = 0; window.__KA_DEFER_LOG__ = 0; window.__SOL_ARR__ = Date.now();
      try { if (solicitarBtnVisible()) { ssDel('__KA_BACK__'); ssSet('__KA_RET__', String(Date.now())); } } catch (e2) {}
      try { L('BFCACHE: Solicitar page wapas (history) \u2014 signal dobara dekh raha hoon', '#888888'); relayTryGo(); relayCheckLate(0); } catch (e3) {}
    });
  } catch (e) {}
  function relayKeepAliveStart() {
    try { if (postGet(location.pathname)) ssSet('__SOL_PATH__', location.pathname); } catch (e) {}     // v2.29.5.34: Solicitar page kis POST se aaya
    var now = Date.now(), o = solwGet(), ret = parseInt(ssGet('__KA_RET__') || '0', 10) || 0;
    ssDel('__KA_RET__');
    if (o && o.t0 && ret && now - ret < 45000 && now - o.t0 < SOLW_RESTART_MS + 60000) {
      o.ka = Math.max(o.ka || 0, ret);                       // Anular -> Volver ke baad wapas: wahi chakkar jaari, agla Anular Volver se 1 minute baad
    } else {
      o = { t0: now, ka: now };                              // naya chakkar (pehli dafa pahunche) - pehla Anular 1 minute baad
      L('SOLICITAR: intezar shuru - har 1 min Anular/Volver, 4 min baad shuru se dobara (jab tak R ka signal na aaye)', '#00aaff');
    }
    solwSet(o);
    if (window.__KA_IV__) return;
    window.__KA_IV__ = setInterval(function () {
      if (!__rlGoCb || !window.__RL_S6_HOLD__) { clearInterval(window.__KA_IV__); window.__KA_IV__ = null; return; }
      var c = solwGet(); if (!c || !c.t0) return;
      var n = Date.now(), left = SOLW_RESTART_MS - (n - c.t0);
      try { document.documentElement.setAttribute('data-cita-last', 'Solicitar par R ke signal ka intezar - ' + rlFmt(n - c.t0) + ' / 4:00 (agla Anular ' + rlFmt(Math.max(0, SOLW_KA_MS - (n - c.ka))) + ')'); } catch (e) {}
      if (left <= 0) {
        if (!window.__SOLW_CHK__) { window.__SOLW_CHK__ = 1; rlOpenNowFresh(function (o) { window.__SOLW_CHK__ = 0; if (o && __rlGoCb) { solwSet({ t0: Date.now(), ka: Date.now() }); rlContinueOpen('Solicitar 5 min poore, office abhi OPEN'); return; } solwRestart('Solicitar par 5 minute ho gaye'); }); }
        return;
      }
      if (n - c.ka < SOLW_KA_MS || left < 15000) return;     // restart se 15 s pehle Anular nahi
      if (!solicitarBtnVisible()) return;
      c.ka = n; solwSet(c); ssSet('__KA_BACK__', String(n));
      L('KEEPALIVE: ' + rlFmt(n - c.t0) + ' par Anular cita - phir Volver', '#888888');
      window.__KA_CLICK_AT__ = n;          // v2.29.5.33: Anular ka page aa raha hai \u2014 is beech signal aaye to Solicitar NAHI (Solicitar par wapas aate hi)
      if (!clickKwSync(['anular cita'])) { ssDel('__KA_BACK__'); window.__KA_CLICK_AT__ = 0; }
    }, 1000);
  }
  // Anular page par aaye hon to Volver dabao
  // v2.29.5.33: kya ye Anular cita wala page hai? (Volver button + "anula" likha, office / tareekh / email ka page NAHI)
  function kaIsAnularPage() {
    try {
      // v2.29.5.35: asli Anular page par "anula" likha hi nahi hota (DATOS DEL CITADO / JUSTIFICANTE DE CITA PREVIA / Consultar / Volver)
      //   => pehchaan: Volver button hai + (justificante / anula / citado likha) + Solicitar button nahi + office / tareekh / email page nahi
      var bt = ((document.body && document.body.innerText) || '').toLowerCase();
      if (!clickKwSyncExists(['volver'])) return false;
      if (solicitarBtnVisible()) return false;
      if (!/anular/i.test(location.pathname || '') && bt.indexOf('anula') < 0 && bt.indexOf('justificante') < 0 && bt.indexOf('citado') < 0) return false;   // asli URL: /icpplustiem//acBuscarCitaAnular
      if (hasRealOptions(getOficinaSel()) || hasCitasOnPage() || document.querySelector('input#txtTelefonoCitado, input#emailUNO')) return false;
      return true;
    } catch (e) { return false; }
  }
  function relayKeepAliveBack() {
    var t = parseInt(ssGet('__KA_BACK__') || '0', 10); if (!t) return false;
    if (solicitarBtnVisible()) { ssDel('__KA_BACK__'); return false; }          // wapas Solicitar page par hain
    // v2.29.5.33: Anular wala page nahi (signal ke baad office / tareekh / email page) => keepalive ka kaam khatam \u2014 Provincia par restart KABHI nahi
    if (!kaIsAnularPage()) { ssDel('__KA_BACK__'); L('KEEPALIVE: ye Anular page nahi (' + (location.pathname || '') + ') \u2014 keepalive band, bot aage chalega', '#888888'); return false; }
    if (Date.now() - t > 40000) { ssDel('__KA_BACK__'); solwRestart('Anular ke baad Solicitar par wapas nahi aaye'); return true; }
    var tries = 0;
    // v2.29.5.34: Volver agar history.back karta hai (Android par ERR_CACHE_MISS / "Confirm Form Resubmission" dialog) => Solicitar page wala form KHUD dobara bhejo
    var solPath = ssGet('__SOL_PATH__') || '';
    var vb = Array.from(document.querySelectorAll('input[type=button],input[type=submit],button,a')).find(function (b) { return /^\s*volver\s*$/i.test(b.value || b.textContent || ''); });
    var vbBack = vb && /history\.(back|go)/i.test((vb.getAttribute('onclick') || '') + ' ' + (vb.getAttribute('href') || ''));
    if (vbBack && solPath && postGet(solPath)) {
      ssSet('__KA_RET__', String(Date.now()));
      L('KEEPALIVE: Volver = history.back (dialog ka khatra) \u2014 Solicitar page ka form khud dobara bheja', '#888888');
      postResubmit(solPath, 'Volver');
      return true;
    }
    (function tryBack() {
      if (clickKwSync(['volver'])) { L('KEEPALIVE: Volver dabaya \u2014 Solicitar page par wapas', '#888888'); ssSet('__KA_RET__', String(Date.now())); return; }
      if (++tries < 6) setTimeout(tryBack, 1000);
      else if (solPath && postResubmit(solPath, 'Volver nahi mila')) { ssSet('__KA_RET__', String(Date.now())); }
      else { try { history.back(); } catch (e) {} }
    })();
    return true;
  }
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.29.5.12: "Su sesi\u00f3n ha caducado por permanecer demasiado tiempo inactiva. Deber\u00e1s iniciar de nuevo la solicitud de la cita" + [Volver]
  //   Ye box page load par bhi aata hai aur intezar ke DAURAN bhi (W / M Solicitar / NIE page par ruke hon) \u2014 dono jagah SIRF isi box ka "Volver" dabta hai.
  //   Kisi aur page ka Volver nahi chhedte (sesCaducadaOnPage pehle check karta hai).
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function sesCaducadaOnPage() {
    var bt = ((document.body && document.body.innerText) || '').toLowerCase();
    return bt.indexOf('sesi\u00f3n ha caducado') >= 0 || bt.indexOf('sesion ha caducado') >= 0 || bt.indexOf('demasiado tiempo inactiva') >= 0 ||
           (bt.indexOf('iniciar de nuevo la solicitud') >= 0 && bt.indexOf('caducad') >= 0);
  }
  function sesVolverBtn() {
    var els = Array.from(document.querySelectorAll('button,input[type=button],input[type=submit],a,[role=button],div[onclick],span[onclick]'));
    var vis = function (el) { try { var r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; } catch (e) { return false; } };
    var cand = els.filter(function (el) { var t = (el.value || el.textContent || el.title || '').toLowerCase().replace(/\s+/g, ' ').trim(); return (t === 'volver' || t === '< volver' || t === 'volver >') && vis(el); });
    if (!cand.length) return null;
    // caducado wale box ke andar wala Volver pehle (sab se chhota dabba jis mein "caducado" likha ho)
    var inBox = cand.find(function (el) { var n = el; for (var i = 0; i < 8 && n; i++) { n = n.parentElement; if (n && /caducad/i.test(n.textContent || '') && (n.textContent || '').length < 1500) return true; } return false; });
    return inBox || cand[0];
  }
  function sesCaducadaClick(src, force) {
    if (window.__SES_VOLVER_AT__ && Date.now() - window.__SES_VOLVER_AT__ < 5000) return true;
    var tries = 0;
    (function tryIt() {
      if (!force && !sesCaducadaOnPage()) return;
      var b = sesVolverBtn();
      if (b) {
        window.__SES_VOLVER_AT__ = Date.now();
        L('SESION CADUCADA (' + src + '): Volver dabaya', '#00ff88');
        errBackToConClave('sesion caducada');
        try { humanTapSync(b); } catch (e) { try { b.click(); } catch (e2) {} }
        setTimeout(function () { if (sesCaducadaOnPage() && sesVolverBtn() === b) { try { b.click(); } catch (e) {} } }, 1500);   // touch se na laga ho to seedha click
        return;
      }
      if (++tries < 15) { setTimeout(tryIt, 300); return; }
      // Volver nahi mila => purana tareeqa (Aceptar), aakhir mein shuru ka page
      if (clickByText('aceptar')) { L('SESION CADUCADA: Volver nahi mila \u2014 Aceptar dabaya', '#ff8800'); return; }
      L('SESION CADUCADA: koi button nahi \u2014 shuru ka page khol raha hoon', '#ff8800');
      try { window.location.href = NC_BASE(); } catch (e) {}
    })();
    return true;
  }
  if (window === window.top) {
    setInterval(function () { try { if (ON() && sesCaducadaOnPage()) sesCaducadaClick('watch'); } catch (e) {} }, 1500);   // intezar ke dauran aaya box
  }
  // v2.23: SAB IP 5/5 \u2014 bot is page par ruk jaye (profile/relay background band karta hai), awaaz + banner
  function allIpHalt(text) {
    var first = !window.__ALL_IP_DONE__;
    window.__ALL_IP_DONE__ = true;
    try { showBanner('\u26d4 SAB IP 5/5 use ho chuki hain \u2014 bot aur relay band. Subah 4:00 AM ke baad dobara START karein.', 'linear-gradient(135deg,#aa0000,#550000)'); } catch (e) {}
    if (!first) return;
    L('SAB IP 5/5 \u2014 bot band', '#ff0000');
    var say = function () { try { cgSpeak(text || 'Alert! Sab IP 5 baar use ho chuki hain. Bot aur relay band.'); } catch (e) {} };
    try { cgBeep(); navigator.vibrate && navigator.vibrate([500, 200, 500, 200, 500]); } catch (e) {}
    setTimeout(say, 7000); setTimeout(say, 21000);
  }
  if (window === window.top) {
    window.addEventListener('__CITA_RELAY_EVT__', function (e) {
      var ev = e && e.detail && e.detail.ev;
      if (ev && ev.type === 'ALL_IP_DONE') allIpHalt(ev.text);
      if (ev && ev.type === 'R_PROFILE_STATE' && relayRole() === 'R') relayR_needBanner(ev.state, ev);       // v2.28.5: background ka profile confirm / W se request ka haal
    });
  }
  // v2.29.5.12: NIE page \u2014 pehli pass: yahin R ke signal ka intezar (pehle jaisa). Doosri pass se: NIE bhar ke seedha Aceptar, intezar Solicitar Cita page par (step6).
  function wNieHoldOrGo(doClick) {
    if (wSecondPass() && ssGet('__PROBE_ACTIVE__') !== '1') {
      L('RELAY W: doosri pass \u2014 NIE page par intezar NAHI, Aceptar \u2192 Solicitar Cita page par R ke signal ka intezar', '#00aaff');
      showBanner('\u27a1\ufe0f W: NIE bhar diya \u2014 Solicitar Cita page par R ke signal ka intezar hoga...', 'linear-gradient(135deg,#004488,#002244)');
      setTimeout(doClick, 700);
      return;
    }
    relayW_hold(doClick);
  }
  function relayW_hold(doClick, why) {
    // v2.22: random-NIE probe chal raha ho => R ka intezar nahi, foran aage (IP check)
    if (ssGet('__PROBE_ACTIVE__') === '1') {
      L('RELAY W: probe (random NIE) \u2014 R ka intezar nahi, foran aage', '#00aaff');
      showBanner('\ud83e\uddea W probe: random NIE se IP check \u2014 bina intezar aage...', 'linear-gradient(135deg,#004488,#002244)');
      setTimeout(doClick, 700);
      return;
    }
    ssDel('__RL_SALIR_N__');
    showBanner(why === 'SOLICITAR'
      ? '\ud83d\udfe1 W: Solicitar Cita button par ruka hai \u2014 R ke "office open" signal ka intezar...'
      : '\ud83d\udfe1 W READY (Con Cl@ve) \u2014 data bhar diya. R ke "office open" signal ka intezar (5 minute; phir dobara start => Solicitar Cita par intezar)...', 'linear-gradient(135deg,#886600,#443300)');
    if (why !== 'SOLICITAR') { window.__RL_LAST_STAGE__ = null; relayStage('NIE_READY'); }
    if (why === 'SOLICITAR' && !window.__SOL_ARR__) window.__SOL_ARR__ = (window.performance && performance.timeOrigin) || Date.now();     // v2.29.5.48
    window.__RL_HOLD_WHY__ = why || '';     // v2.29.5.27: Solicitar par intezar => R ka bina-confirm (R_OPEN_PRE) signal nahi lena
    relaySend({ type: 'W_READY' });
    __rlGoCb = function () {
      ssSet('__RL_GO_AT__', String(Date.now()));
      solwClear();      // v2.29.5.18: signal mila - Solicitar wala 1-min / 4-min chakkar khatam
      if (why !== 'SOLICITAR') { wMarkSecond('NIE page par signal mila'); ssDel('__RL_NIEW__'); try { clearTimeout(window.__RL_W_MID_T__); } catch (e) {} }      // v2.29.5.12: agli pass se Solicitar Cita par intezar
      relaySend({ type: 'W_GO' });
      L('RELAY: R ka signal mila \u2192 foran click', '#00ff88');
      showBanner('\ud83d\udfe2 SIGNAL mila \u2014 click!', 'linear-gradient(135deg,#006633,#003318)');
      doClick();
    };
    // v2.29.0: data bhar ke is waqt office ab bhi OPEN hai (W ke apne page par "no hay citas" nahi, YA R ne abhi OPEN bataya) => data bhar ke 1300 ms baad Aceptar
    //          (is se pehle signal aaye to bhi 1300 ms se pehle click nahi). Office band => wohi normal: R ke NAYE signal ka intezar, signal aate hi foran click.
    var _holdAt = Date.now();
    var _ownOpen = false;     // v2.29.5.48: pehli pass Con Cl@ve par R ke signal ka hi intezar (apne page ko dekh kar khud Aceptar NAHI)
    var _rOpen = (why !== 'SOLICITAR') && rlOpenFresh();
    __rlNotBefore = (_ownOpen || _rOpen) ? (_holdAt + RL_W_SELF_MS) : 0;
    // v2.29.5.48: Solicitar par pohancha => sirf yahan pohanchne ke BAAD ka R signal (R ne dobara reload karke office abhi bhi open dekha) \u2014 Con Cl@ve wala purana signal nahi
    if (why === 'SOLICITAR') relayAsk('state', 2500).then(function (st) { if (st && st.seq && st.seq > __rlMinSeq) __rlMinSeq = st.seq; __rlFresh = 0; relayCheckLate(0); });
    else relayCheckLate(_holdAt + RL_W_SELF_MS);
    if (_ownOpen || _rOpen) {
      L('RELAY W: office ab bhi OPEN (' + (_ownOpen ? 'apne page par' : 'R ne bataya') + ') \u2014 data bhar ke ' + RL_W_SELF_MS + ' ms baad Aceptar', '#00ff88');
      showBanner('\ud83d\udfe2 W: office OPEN dikh raha hai \u2014 ' + RL_W_SELF_MS + ' ms baad Aceptar', 'linear-gradient(135deg,#006633,#003318)');
      setTimeout(function () { if (__rlGoCb) { var cb0 = __rlGoCb; __rlGoCb = null; cb0(); } }, RL_W_SELF_MS);
    }
    if (why === 'SOLICITAR') relayKeepAliveStart();
    // v2.29.0: NIE page par data bhar ke W sirf RL_W_WAIT_MS (4 minute) R ke "office open" signal ka intezar karta hai. Signal nahi aaya => FORAN sirf W: cookies clear + Provincia page par wapas,
    //          phir foran Con Cl@ve (normal flow) \u2014 R ko RESTART NAHI bheja jata, R apna reload jaari rakhta hai. R reload hi nahi kar raha (offline / pause) => W restart nahi karta, 30 s baad dobara dekhta hai.
    //          (Pehle wala 8 minute ka NIE reload+refill ab nahi.) Signal / apna 1300 ms click aa jaye to ye intezar khud khatam (__rlGoCb null).
    // v2.29.5.50: Con Cl@ve (NIE, data bhar ke) => kul 5 min; 2:30 par signal na aaya ho to SIRF EK reload (data phir bhar ke intezar, kul waqt wahi)
    var nw = (why !== 'SOLICITAR') ? waitCycle('__RL_NIEW__', RL_W_WAIT_MS) : null;
    if (nw && !nw.mid) {
      window.__RL_W_MID_T__ = setTimeout(function () {
        if (!__rlGoCb || window.__ALL_IP_DONE__) return;
        nw.mid = Date.now(); ssSet('__RL_NIEW__', JSON.stringify(nw)); __rlGoCb = null;
        try { clearTimeout(window.__RL_W_WAIT_T__); } catch (e) {}
        L('RELAY W: Con Cl@ve par 2:30 tak signal nahi \u2014 EK reload (data phir bhar ke intezar, kul 5 min wahi)', '#ffaa00');
        showBanner('\ud83d\udd04 CON CL@VE: 2:30 tak signal nahi \u2014 EK reload (data phir bhar ke intezar, baqi ' + rlFmt(Math.max(0, nw.t0 + RL_W_WAIT_MS - Date.now())) + ')', 'linear-gradient(135deg,#886600,#443300)');
        waitPageReload('Con Cl@ve 2:30 reload');
      }, Math.max(500, nw.t0 + Math.round(RL_W_WAIT_MS / 2) - Date.now()));
    }
    if (why !== 'SOLICITAR') (function wWait(delay) {
      if (window.__RL_W_WAIT_T__) { try { clearTimeout(window.__RL_W_WAIT_T__); } catch (e) {} }
      window.__RL_W_WAIT_T__ = setTimeout(function () {
        window.__RL_W_WAIT_T__ = 0;
        if (!__rlGoCb || window.__ALL_IP_DONE__) return;
        rlOpenNowFresh(function (openNow) {
        if (openNow && __rlGoCb && !window.__ALL_IP_DONE__) { rlContinueOpen('Con Cl@ve ' + rlFmt(RL_W_WAIT_MS) + ' poore, office abhi OPEN'); return; }
        relayRReloading().then(function (alive) {
          if (!__rlGoCb || window.__ALL_IP_DONE__) return;
          if (!alive) {
            L('RELAY W: R reload nahi kar raha \u2014 W NIE page par ruka hai (restart nahi), 30 s baad dobara dekhega', '#ff8800');
            showBanner('\u23f8 R reload nahi kar raha \u2014 W ruka hua hai (Provincia restart nahi)', 'linear-gradient(135deg,#444444,#222222)');
            wWait(30000); return;
          }
          __rlGoCb = null; ssDel('__RL_NIEW__'); wMarkSecond('Con Cl@ve par 5 min poore');      // v2.29.5.48: dobara start => Solicitar Cita par intezar
          L('RELAY W: ' + rlFmt(RL_W_WAIT_MS) + ' mein office open signal nahi aaya \u2014 W Provincia page par wapas, phir foran Con Cl@ve (R reload jaari)', '#ff8800');
          showBanner('\ud83d\udd01 W: Con Cl@ve par ' + rlFmt(RL_W_WAIT_MS) + ' mein signal nahi aaya \u2014 dobara start, ab Solicitar Cita par intezar (R ka reload nahi ruka)...', 'linear-gradient(135deg,#884400,#442200)');
          bgSend({ type: 'RELAY_RESTART_LOCAL', url: NC_BASE() });      // sirf W: cookies clear + apni province ka Provincia page. relaySend({type:'RESTART'}) JAAN BOOJH KAR NAHI \u2014 wo R ko bhi restart kar deta
        });
        });
      }, delay);
    })(Math.max(1000, nw.t0 + RL_W_WAIT_MS - Date.now()));
  }
  // v2.28.6: SALIR ("En este momento no hay citas" + Salir button) page par W ka RULE \u2014 sirf ye, aur kuch nahi:
  //   1. W yahan aa kar RUK jata hai. Khud ka koi reload / keepalive / 1-minute wala kaam NAHI.
  //   2. R ke NAYE "office open" signal ka intezar \u2014 zyada se zyada RL_SALIR_WAIT (2 minute). Purane signal (is page se pehle ke) ginay nahi jate.
  //   3. Signal aaye => W page ko EK dafa reload karta hai (har signal par sirf ek reload). Office dikhe => select + Siguiente (router).
  //      Salir dobara aaye => wapas 2: naya signal, aur is naye Salir page ke apne naye 2 minute.
  //   4. 2 minute poore, naya signal nahi => (R reload kar raha ho to) R + W cookies clear karke Provincia -> Con Cl@ve se dobara start; W phir R ke signal ka intezar karta hai.
  //      R reload nahi kar raha (offline) => W ruka rehta hai (restart nahi), har 2 minute dobara dekhta hai.
  //   Pehle jaisa safety exit: IP 5/5 => nayi IP + restart.
  //   Screen par: har second countdown banner (kitna intezar baaki) \u2014 banner 20 second baad khud hat jata hai, isliye har second dobara lagta hai.
  // v2.29.5.50: intezar wala reload \u2014 POST page ho to wahi form khud dobara (Confirm Form Resubmission dialog nahi), warna normal reload
  function waitPageReload(why) {
    try { if (postGet(location.pathname) && postResubmit(location.pathname, why)) return; } catch (e) {}
    try { window.location.reload(); } catch (e) {}
  }
  // v2.29.5.50: intezar ka chakkar (reload ke baad bhi wahi kul waqt) \u2014 key: Con Cl@ve / Salir
  function waitCycle(key, total) {
    var c = null; try { c = JSON.parse(ssGet(key) || 'null'); } catch (e) {}
    if (!(c && c.t0 && c.mid && Date.now() - c.mid < 45000 && Date.now() - c.t0 < total + 30000)) c = { t0: Date.now(), mid: 0 };
    ssSet(key, JSON.stringify(c)); return c;
  }
  function relayW_onSalir() {
    if (window.__RL_SALIR__) return; window.__RL_SALIR__ = true;
    var n = (parseInt(ssGet('__RL_SALIR_N__'), 10) || 0) + 1; ssSet('__RL_SALIR_N__', String(n));
    relaySend({ type: 'W_SALIR', n: n });
    // v2.29.5.46: Con Cl@ve ka "no hay citas" page (acEntrada) => R ko stage NIE batao (pehle 'PRE' rehta tha => R signal hi nahi bhejta tha)
    if ((window.location.pathname || '').indexOf('acEntrada') >= 0) { window.__RL_LAST_STAGE__ = null; relayStage('NIE'); }
    else { window.__RL_LAST_STAGE__ = null; relayStage('SALIR'); }     // v2.29.5.49: Salir page => R ko SALIR batao (pehle 'SOLICITAR' hi rehta tha => R Salir wale ko Solicitar samajh kar confirm karta)
    // v2.22: IP 5/5 poori => Salir page par intezar nahi, nayi IP + naya start
    bgCall({ type: 'CITA_IPSTATE' }, 3000).then(function (r) {
      if (r && r.exhausted) { window.__RL_SALIR_ROT__ = true; __rlGoCb = null; L('RELAY W: IP ' + r.uses + '/' + r.limit + ' poori \u2014 Salir par nayi IP + restart', '#ff8800'); wRotateAndRestart('W IP 5/5 poori'); }
    });
    // v2.29.5.48: Con Cl@ve "no hay citas" (acEntrada) => kul 5 min; Salir ("no hay citas") => kul 2 min. Beech mein signal => foran ek reload => aage.
    //   Poora waqt ho gaya => sirf ye mobile wapas (Provincia se), agli pass Solicitar Cita par intezar.
    var ccPage = (window.location.pathname || '').indexOf('acEntrada') >= 0, WAIT = ccPage ? RL_W_WAIT_MS : RL_SALIR_WAIT, where = ccPage ? 'CON CL@VE' : 'SALIR';
    if (!ccPage) window.__RL_HOLD_WHY__ = 'SALIR';     // v2.29.5.49: Salir par R ka PEHLA open signal bhi (confirm nahi)     // Salir par R ka CONFIRM wala signal hi (pehli jhalak R_OPEN_PRE nahi)
    // v2.29.5.50: kul waqt reload ke baad bhi wahi; aadhe waqt par (Salir 1:00, Con Cl@ve 2:30) signal na aaya ho to SIRF EK apna reload
    var CYK = ccPage ? '__RL_CC_CYC__' : '__RL_SALIR_CYC__', cyc = waitCycle(CYK, WAIT), MID = Math.round(WAIT / 2);
    var armed = false, rIdle = false, ivId = null, toId = null, midId = null, endAt = cyc.t0 + WAIT;
    function stopTimers() { if (ivId) { clearInterval(ivId); ivId = null; } if (toId) { clearTimeout(toId); toId = null; } if (midId) { clearTimeout(midId); midId = null; } }
    if (!cyc.mid) {
      midId = setTimeout(function () {
        midId = null;
        if (!__rlGoCb || window.__RL_SALIR_ROT__ || window.__ALL_IP_DONE__) return;
        cyc.mid = Date.now(); ssSet(CYK, JSON.stringify(cyc)); __rlGoCb = null; stopTimers();
        L('RELAY W: ' + where + ' par ' + rlFmt(MID) + ' tak signal nahi \u2014 EK reload (kul ' + rlFmt(WAIT) + ' wahi, baqi ' + rlFmt(endAt - Date.now()) + ')', '#ffaa00');
        showBanner('\ud83d\udd04 ' + where + ': ' + rlFmt(MID) + ' tak signal nahi \u2014 EK reload (' + (ccPage ? 'NIE page aaya to data bhar ke intezar' : 'office dikha to select + Siguiente') + '; baqi ' + rlFmt(endAt - Date.now()) + ')', 'linear-gradient(135deg,#886600,#443300)');
        waitPageReload(where + ' ' + rlFmt(MID) + ' reload');
      }, Math.max(500, cyc.t0 + MID - Date.now()));
    }
    function paint() {
      if (window.__RL_SALIR_ROT__ || window.__ALL_IP_DONE__ || (armed && !__rlGoCb)) { stopTimers(); return; }       // signal mila / restart / IP rotate \u2014 ye page ab countdown nahi dikhata
      showBanner(rIdle
        ? '\u23f8 ' + where + ' #' + n + ' \u2014 R reload nahi kar raha: W ruka hai (restart nahi). Dobara check ' + rlFmt(endAt - Date.now()) + ' baad'
        : '\u23f3 ' + where + ' #' + n + ' \u2014 R ke signal ka intezar ' + rlFmt(endAt - Date.now()) + ' baaki (kul ' + rlFmt(WAIT) + ') | ' + (cyc.mid ? rlFmt(MID) + ' wala reload ho chuka' : rlFmt(MID) + ' par EK reload') + ' | signal par foran 1 reload => aage | waqt poora => dobara start (phir Solicitar par intezar)',
        rIdle ? 'linear-gradient(135deg,#444444,#222222)' : 'linear-gradient(135deg,#884400,#442200)');
    }
    L('RELAY W: ' + where + ' page (#' + n + ') \u2014 W ruka hai: R ke naye signal ka intezar ' + rlFmt(WAIT) + ' tak (signal par 1 reload)', '#ff8800');
    paint(); ivId = setInterval(paint, 1000);
    relayAsk('state', 2500).then(function (st) {
      if (window.__RL_SALIR_ROT__) return;
      __rlMinSeq = (st && st.seq) || 0;      // is waqt se pehle ke signal purane hain
      __rlFresh = 0;
      __rlGoCb = function () {               // relayTryGo isay EK hi dafa chalata hai (pehle __rlGoCb null, phir cb) => har signal par ek reload
        stopTimers();
        relaySend({ type: 'W_GO', salir: true });
        L('RELAY W: office open signal \u2014 Salir page ek dafa reload \u2192 office select \u2192 Siguiente', '#00ff88');
        showBanner('\ud83d\udfe2 R ka signal mila \u2014 ' + where + ' page ek dafa reload ho raha hai (' + (ccPage ? 'NIE page => Aceptar' : 'office dikhe to select + Siguiente') + ')', 'linear-gradient(135deg,#006633,#003318)');
        ssDel(CYK);      // v2.29.5.50: signal => naya chakkar
        waitPageReload(where + ' signal reload');
      };
      armed = true;
    });
    function onDeadline() {
      toId = null;
      if (!__rlGoCb) return;     // signal aa chuka / IP rotate \u2014 kuch nahi karna
      rlOpenNowFresh(function (openNow) {
      if (openNow && __rlGoCb) { rlContinueOpen(where + ' ' + rlFmt(WAIT) + ' poore, office abhi OPEN'); return; }
      relayRReloading().then(function (alive) {
        if (!__rlGoCb) return;
        if (!alive) {            // v2.20: R reload nahi kar raha => W khud restart/reload nahi karega; 2 minute baad dobara dekhega
          L('RELAY W: R reload nahi kar raha \u2014 W ' + where + ' page par ruka hai (restart nahi), ' + rlFmt(WAIT) + ' baad dobara dekhega', '#ff8800');
          rIdle = true; endAt = Date.now() + WAIT; paint(); ssDel(CYK);
          toId = setTimeout(onDeadline, WAIT); return;
        }
        // v2.14: 2 minute mein signal nahi aaya => R aur W dono cookies clear karke shuru se start (Provincia -> Con Cl@ve), W phir R ke signal ka intezar
        // v2.29.5.48: poora waqt (Con Cl@ve 5 min / Salir 2 min), signal nahi => SIRF ye mobile dobara start (R / doosra waiter nahi); agli pass Solicitar par intezar
        stopTimers(); __rlGoCb = null; ssDel(CYK); wMarkSecond(where + ' par waqt poora');
        L('RELAY W: ' + where + ' par ' + rlFmt(WAIT) + ' mein signal nahi \u2014 sirf ye mobile Provincia se dobara start, phir Solicitar Cita par intezar', '#ff8800');
        showBanner('\ud83d\udd01 ' + where + ': ' + rlFmt(WAIT) + ' poore, signal nahi aaya \u2014 dobara start, phir Solicitar Cita par intezar...', 'linear-gradient(135deg,#884400,#442200)');
        bgSend({ type: 'RELAY_RESTART_LOCAL', url: NC_BASE() });      // v2.28.6: apni province ka base URL (icpplus / icpplustiem / icpplustieb), baqi restarts jaisa
      });
      });
    }
    toId = setTimeout(onDeadline, Math.max(1000, endAt - Date.now()));     // v2.29.5.50: reload ke baad bhi wahi kul waqt
  }
  // R: agla reload kab \u2014 W ki stage dekh kar (pause = reload ruka; baaki sab: neeche wale tay seconds par)
  // v2.28.3: R ka reload RANDOM bilkul nahi \u2014 sirf device clock ke in seconds par (har minute): :01 :03 :06 :09 :12 :17 :19 :23 :28 :34 :38 :42 :46 :51 :55 (15 reload/minute; :55 ke baad agla :01 = 6 s \u2014 v2.29.5.26: :01 :03 naye).
  // Agla reload hamesha us waqt ke BAAD wala agla mark (page load / relay state ka waqt khud ginta hai): mark chhoot jaye to wo skip \u2014 kabhi extra ya jaldi reload nahi, na pichle gap se hisaab.
  // Har tarah ke R reload par laagu: office band, office open, W 'fast' \u2014 sab isi ek function se (v2.28.9: koi cooldown / 4-minute stop nahi).
  var RL_R_SECONDS = [1, 3, 6, 9, 12, 17, 19, 23, 28, 34, 38, 42, 46, 51, 55];
  var RL_R_LEAD_MS = 40;       // reload mark ke itni der baad (timer kabhi mark se pehle na chale)
  var RL_NOTE_WINDOW_MS = 4000;  // v2.29.0: naya page plan ke reload ke itne ms ke andar shuru hua ho tabhi "us second par open mila" note hota hai
  // v2.29.0: tay seconds ki list PERMANENT seekhi jati hai \u2014 R jab office pehli baar open dekhe to us reload ka second note hota hai, uske +-2 s ke tay seconds hat kar wohi rehta hai (rmarks.js, storage 'rlMarks').
  //          loader.js list ko page config (C().rlMarks) mein deta hai; kuch na mila / kharab ho to upar wali default list.
  function rMarksOk(a) {
    if (!a || !a.length || a.length > 60) return false;
    for (var i = 0; i < a.length; i++) { if (typeof a[i] !== 'number' || a[i] !== Math.floor(a[i]) || a[i] < 0 || a[i] > 59 || (i && a[i] <= a[i - 1])) return false; }
    return true;
  }
  function rMarks() {
    var a = window.__RL_MARKS__;
    if (!rMarksOk(a)) { try { a = (C() || {}).rlMarks; } catch (e) { a = null; } }
    return rMarksOk(a) ? a : RL_R_SECONDS;
  }
  // agla mark: { ms: kitni der baad, sec: us mark ka second }
  function rNextMark() {
    var M = rMarks(), sm = Date.now() % 60000, tgt = -1, sec = M[0], i, m;
    for (i = 0; i < M.length; i++) { m = M[i] * 1000 + RL_R_LEAD_MS; if (m > sm) { tgt = m; sec = M[i]; break; } }
    if (tgt < 0) { tgt = 60000 + M[0] * 1000 + RL_R_LEAD_MS; sec = M[0]; }     // is minute ke saare mark nikal gaye => agle minute ka pehla
    return { ms: tgt - sm, sec: sec };
  }
  function rNextReloadMs() { return rNextMark().ms; }
  function rSecTxt() { return rMarks().map(function (s) { return ':' + ('0' + s).slice(-2); }).join(' '); }
  // v2.29.0: office pehli baar OPEN mila (pichla page BAND tha aur wo isi tay second ke reload se aaya) => us reload ka second background ko do:
  //          uske aas paas (+-2 s) ke tay seconds hat jate hain, wo second permanent rehta hai. Pehla page / manual reload / 500 reload / lamba gap => note NAHI (plan match nahi karta).
  function rNoteOpenSecond(done) {
    try {
      var pl = null; try { pl = JSON.parse(ssGet('__RL_R_PLAN__') || 'null'); } catch (e0) { pl = null; }
      ssDel('__RL_R_PLAN__');
      if (!pl || typeof pl.s !== 'number' || typeof pl.at !== 'number') return;
      var t0 = 0; try { t0 = performance.timeOrigin; } catch (e1) { t0 = 0; }
      if (!(t0 > 0)) return;
      if (t0 < pl.at - 300 || t0 > pl.at + RL_NOTE_WINDOW_MS) return;           // ye page us plan ke reload se nahi aaya
      bgCall({ type: 'CITA_RMARK', s: pl.s }, 3000).then(function (r) {
        if (!r || r.ok !== true || !rMarksOk(r.sec)) { L('RELAY R: office open :' + ('0' + pl.s).slice(-2) + ' \u2014 second note nahi ho saka (background jawab nahi)', '#ff8800'); return; }
        window.__RL_MARKS__ = r.sec;
        var txt = 'office :' + ('0' + pl.s).slice(-2) + ' par open mila' + (r.rm && r.rm.length ? ' \u2014 aas paas ke hataye: ' + r.rm.map(function (x) { return ':' + ('0' + x).slice(-2); }).join(' ') : ' \u2014 aas paas koi tay second nahi tha') + ' | ab tay seconds: ' + rSecTxt();
        L('RELAY R: \ud83d\udccc ' + txt, '#00ff88');
        window.__RL_NOTE_TXT__ = txt;
        try { done && done(txt); } catch (e2) {}
      });
    } catch (e) {}
  }
  // v2.29.0: office OPEN => HAR 2 SECOND par reload (page load ka waqt is 2 s mein ginta hai: navigation shuru + 2 s, kam az kam RL_OPEN_MIN_MS page par). Band hone tak.
  function rOpenReloadMs() {
    var el = 0;
    try { el = Date.now() - performance.timeOrigin; } catch (e) { el = 0; }
    if (!(el > 0 && el < 30000)) el = 0;               // timeOrigin na mile / ajeeb ho => seedha 2 s
    return Math.max(RL_OPEN_MIN_MS, RL_OPEN_RELOAD_MS - el);
  }
  function relayR_scheduleReload() {
    relayAsk('state', 2500).then(function (st) {
      var mode = relayWMode(st);
      window.__RL_R_PAUSED__ = (mode === 'pause');
      window.__RL_SIG_ON__ = (mode === 'go') && relayR_pos(st).any;     // W date / form / review / done par ho to signal band; v2.29.5.29: sirf Con Cl@ve / Solicitar wale ko
      if (mode === 'pause') {
        showBanner('\u23f8 R: ' + relayWaitersStageTxt(st) + ' (tareekh / booking) par \u2014 reload ROK diya (koi bhi waiter wapas Cl@ve / NIE / Solicitar / Salir par aate hi dobara chalu)...', 'linear-gradient(135deg,#444444,#222222)');
        setTimeout(function () { relayR_scheduleReload(); }, 1500);
        return;
      }
      var open = !!window.__RL_R_OPEN__;
      var nm = open ? null : rNextMark();
      var d = open ? rOpenReloadMs() : nm.ms;
      if (open) { ssSet('__RL_R_OPEN_AT__', String(Date.now())); ssDel('__RL_R_PLAN__'); }       // 500 error par bhi (page badal jaye) R 2 s par hi reload kare \u2014 iseReload isay padhta hai
      else { ssDel('__RL_R_OPEN_AT__'); ssSet('__RL_R_PLAN__', JSON.stringify({ s: nm.sec, at: Date.now() + d })); }      // v2.29.0: band page \u2014 agla reload is tay second par; agla page open mila to yahi second note hoga
      setTimeout(function () { if (window.__ALL_IP_DONE__) return; if (open) rlConfMark(); window.location.reload(); }, d);      // v2.29.5.3: confirmed open page se reload => agla open page bhi signal de sakta hai
    });
  }
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.28.9: R ka 4 minute ka run aur 6 minute ka cooldown (office 6s+ open note, Provincia par park, note+5:00 restart, R_COOLDOWN, W ka bounce / gate / cycle lock) POORA KHATAM.
  //   R: Con Cl@ve ke baad NIE page par LAGATAR reload karta hai (tay seconds par) \u2014 koi stop / park / intezar nahi.
  //   W: Con Cl@ve ke baad NIE page par data bhar ke LAGATAR R ke "office open" signal ka intezar karta hai. Office open ho to R signal deta rehta hai (reload bhi jaari), W foran Aceptar.
  //   Jo pehle jaisa hai: error / IP block / Con Cl@ve error par restart; W ki stage ke hisaab se R ka pause / fast; Salir page ka 2 minute wala rule.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.29.5: R "office OPEN" tabhi kehta hai jab PAKKA sabit ho ke ye asli NIE page hai (Con Cl@ve ke baad wala): HTTP status theek, N.I.E. box,
  //   "Aceptar" button aur "datos del solicitante / tipo de documento" text \u2014 aur "no hay citas" NAHI. Pehle sirf "no hay citas nahi likha" = open maana jata tha,
  //   is liye 502 Bad Gateway / 503 / 504 / IP block / khali / koi aur page bhi "open" ban jata aur W ko galat signal chala jata (W ka data + IP limit zaya).
  //   Return: { s: 'open' | 'closed' | 'error' | 'unknown', why }
  function rPageState() {
    try {
      var st = wafPageStatus();
      if (st && (st < 200 || st >= 300)) return { s: 'error', why: 'HTTP ' + st };
      if (noCitaTextOnPage()) return { s: 'closed', why: 'no hay citas' };
      var bt = ((document.body && document.body.innerText) || '').toLowerCase();
      // N.I.E. / documento box \u2014 wahi tareeqa jo W ka autofill istemal karta hai (IdCitado, warna label ke baad wala box)
      var nieEl = document.querySelector('input[name*=IdCitado], input[id*=IdCitado]');
      if (!nieEl) { try { nieEl = findInputAfterLabel('N.I.E') || findInputAfterLabel('NIE') || findInputAfterLabel('D.N.I') || findInputAfterLabel('Pasaporte'); } catch (e1) { nieEl = null; } }
      var nieOk = !!(nieEl && nieEl.tagName === 'INPUT' && nieEl.offsetParent !== null);
      // aage badhne ka button \u2014 W jin naamon se dabata hai (Aceptar / Siguiente / Enviar), button ya link
      var accOk = Array.from(document.querySelectorAll('button,input[type=button],input[type=submit],a,div[onclick],span[onclick]')).some(function (b) {
        if (b.offsetParent === null) return false; var t = (b.value || b.textContent || b.title || '').toLowerCase().trim();
        return t.length < 40 && (t.indexOf('aceptar') >= 0 || t.indexOf('siguiente') >= 0 || t.indexOf('enviar') >= 0);
      });
      var txtOk = bt.indexOf('datos del solicitante') >= 0 || bt.indexOf('tipo de documento') >= 0 || (bt.indexOf('n.i.e') >= 0 && bt.indexOf('nombre y apellidos') >= 0);
      if (nieOk && accOk && txtOk) return { s: 'open', why: 'NIE page' + (bt.indexOf('usuario clave') >= 0 || bt.indexOf('usuario cl@ve') >= 0 ? ' (Usuario CLAVE)' : '') };
      return { s: 'unknown', why: !nieOk ? 'N.I.E. box nahi' : (!accOk ? 'Aceptar button nahi' : 'NIE page ka text nahi') };
    } catch (e) { return { s: 'unknown', why: 'check error' }; }
  }
  var RL_BAD_PAGE_MS = 3000;          // R: pakka-nahi page (error / koi aur) => itni der baad reload (office open tha to 2 s)
  function relayR_badPage(ps) {
    L('RELAY R: ye pakka NIE (office open) page NAHI \u2014 ' + ps.why + ' \u2014 W ko open signal NAHI; R_ERROR + reload', '#ff4444');
    relaySend({ type: 'R_ERROR', reason: 'R page check: ' + ps.why });
    relayR_startStatus(false);
    ssDel('__RL_USE_DONE__'); ssDel('__RL_R_PLAN__');
    var oa = parseInt(ssGet('__RL_R_OPEN_AT__') || '0', 10) || 0, wasOpen = !!oa && (Date.now() - oa) <= RL_OPEN_FRESH_MS;
    var d = wasOpen ? RL_OPEN_RELOAD_MS : RL_BAD_PAGE_MS;
    showBanner('\u26a0\ufe0f R: ye office-open page nahi (' + ps.why + ') \u2014 W ko signal NAHI bheja; ' + Math.round(d / 1000) + ' s mein reload...', 'linear-gradient(135deg,#aa0000,#550000)');
    setTimeout(function () { if (window.__ALL_IP_DONE__) return; try { window.location.reload(); } catch (e) {} }, d);
  }
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.29.5.3: R office OPEN ko CONFIRM karke hi W ko signal deta hai.
  //   Pehle: pehla open page dikhte hi R_CONFIRMED => W foran Aceptar; agla reload IP block / error nikla tab bhi W ja chuka hota tha.
  //   Ab: open page #1 => W ko signal NAHI, R foran (RL_CONFIRM_FAST_MS) reload karta hai. Agla page bhi pakka open (NIE page) ho, aur wo
  //   ISI reload se bana ho (beech mein IP block / 429 / 500 / koi aur page nahi) => tab R_CONFIRMED. Beech mein koi bhi aur page => ginti khatam,
  //   phir se do lagatar open pages chahiye. Office open rehte (har 2 s reload) har lagatar open page par signal jaari; ek bhi kharab page => dobara confirm.
  //   Nishan: sessionStorage '__RL_R_CONF__' = { at: R ne reload kab kiya } \u2014 sirf open page se reload karte waqt likha jata hai, har naya page
  //   boot par isay padh ke FORAN mita deta hai (jis page par bot chale \u2014 IP block, error, koi bhi \u2014 wo khud zanjeer tod deta hai).
  //   Chrome ka apna error page (jahan bot nahi chalta): naye page ki navigation R ke reload ke RL_CONFIRM_LINK_MS ke andar shuru honi chahiye, warna confirm nahi.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var RL_R_CONFIRM_RELOAD = false;    // v2.29.5.12: false = pehla pakka open page dikhte hi signal (confirm-reload nahi)
  var RL_CONFIRM_FAST_MS = 300;       // R: pehla open page => itni der baad confirm-reload (sirf jab RL_R_CONFIRM_RELOAD = true)
  var RL_CONFIRM_LINK_MS = 1500;      // naya page R ke reload ke itne ms ke andar shuru hua ho (beech mein koi aur page / error nahi)
  var __rlPrevOpen = null;            // pichle page ka nishan (boot par padha, storage se mita diya)
  try {
    if (window === window.top) {
      var _rc = ssGet('__RL_R_CONF__');
      if (_rc) { ssDel('__RL_R_CONF__'); try { __rlPrevOpen = JSON.parse(_rc); } catch (e0) { __rlPrevOpen = null; } }
    }
  } catch (e) {}
  function rlConfLinked() {
    try {
      if (!__rlPrevOpen || !__rlPrevOpen.at) return false;
      var t0 = performance.timeOrigin || 0; if (!t0) return false;
      var gap = t0 - __rlPrevOpen.at;
      return gap > -500 && gap < RL_CONFIRM_LINK_MS;
    } catch (e) { return false; }
  }
  // open page se reload: nishan reload ke waqt likho (taake agla page jaan sake ke wo seedha isi reload se aaya)
  function rlConfMark() { try { ssSet('__RL_R_CONF__', JSON.stringify({ at: Date.now() })); } catch (e) {} }
  function relayR_confirmReload(ps) {
    window.__RL_R_PENDING__ = true;
    L('RELAY R: office open dikha (' + ps.why + ') \u2014 CONFIRM ke liye foran dobara reload; Solicitar wale waiter ko abhi signal NAHI', '#ffcc00');
    relaySend({ type: 'R_STATUS', open: false, checking: true, n: parseInt(ssGet('__RL_N__'), 10) || 0, paused: !!window.__RL_R_PAUSED__ });
    showBanner('\ud83d\udd0e R: office OPEN dikha \u2014 Con Cl@ve wale ko signal gaya; Solicitar wale ke liye confirm reload (agle page par bhi open mila to hi)...', 'linear-gradient(135deg,#886600,#443300)');
    setTimeout(function () { if (window.__ALL_IP_DONE__) return; rlConfMark(); try { window.location.reload(); } catch (e) {} }, RL_CONFIRM_FAST_MS);
  }
  function relayR_step5() {
    // v2.29.5.25: R ne reload shuru kiya => W / M ko batao "main reload kar raha hoon, active raho" (shuru mein, aur 90 s ke waqfe ke baad dobara)
    try {
      var _rs = parseInt(ssGet('__R_RL_START__') || '0', 10) || 0;
      if (!_rs || Date.now() - _rs > 90000) relaySend({ type: 'R_RELOAD_START' });
      ssSet('__R_RL_START__', String(Date.now()));
    } catch (e) {}
    if (window.__RL_R_LOCK__) return; window.__RL_R_LOCK__ = true;
    var ps = rPageState();
    if (ps.s === 'error' || ps.s === 'unknown') { relayR_badPage(ps); return; }
    // v2.29.5.12: confirm-reload HATA diya \u2014 Con Cl@ve ke baad pakka NIE page (rPageState sakht check: N.I.E. box + Aceptar + NIE text, HTTP theek, "no hay citas" nahi)
    //   dikhte hi W aur M dono ko FORAN signal (relay state ka intezar bhi nahi). IP block / error / koi aur page "open" nahi banta (wo upar relayR_badPage).
    var open = ps.s === 'open';
    if (open) relayR_openVoice(!rlConfLinked());      // v2.29.5.49: office open hote hi FORAN awaaz (pehla open page = 4 s wali rok nahi); v2.29.5.28: office open => R par awaaz (har ~4 s, jab tak open + W / M email page tak na pohanchein)
    // v2.29.5.27: office PEHLI baar open dikha (pichla page open nahi tha):
    //   * Con Cl@ve / NIE par ruke W / M ko FORAN signal (R_OPEN_PRE) \u2014 wo isi par Aceptar daba dete hain.
    //   * koi waiter Solicitar Cita page par ruka hai => R pehle FORAN reload karke CONFIRM karta hai (office ab bhi open?) \u2014
    //     agla page bhi open mila tabhi R_CONFIRMED => Solicitar wale foran Solicitar Cita dabate hain. Band / error mila => Solicitar wale nahi hilte.
    //   Lagatar open pages (har 2 s reload, pichla page bhi open) = pakka => seedha R_CONFIRMED.
    // v2.29.5.29: signal SIRF unhi ko jo Con Cl@ve (NIE) ya Solicitar Cita page par hain \u2014 baqi pages (office / Salir / email ...) par koi signal nahi
    if (open && !rlConfLinked()) {
      relayR_posGet(function (pos) {
        if (pos.nie) { relaySend({ type: 'R_OPEN_PRE' }); L('RELAY R: office OPEN dikha \u2014 ' + pos.nie + ' Con Cl@ve / NIE par \u2192 FORAN signal', '#00ff88'); }
        // v3.0.8: Solicitar Cita waiter ke liye CONFIRM reload (stored rule: Solicitar par R ek dafa dobara reload karke confirm kare, phir signal).
        //   Con Cl@ve / Salir waiter ko upar hi foran signal ja chuka hai. Confirm reload ke agle page par office open mila to relayR_step5Go R_CONFIRMED bhejega.
        if (pos.sol) L('RELAY R: ' + pos.sol + ' Solicitar Cita par \u2014 office OPEN, FORAN signal (confirm reload nahi)', '#ffcc00');
        if (!pos.nie && !pos.sol) L('RELAY R: office OPEN \u2014 koi waiter Con Cl@ve / Solicitar par nahi (' + (pos.txt || '-') + ') \u2192 signal NAHI, sirf awaaz', '#ffcc00');
        relayR_step5Go(ps, true);
      });
      return;
    }
    if (open) { relayR_posGet(function () { relayR_step5Go(ps, true); }); return; }
    relayR_step5Go(ps, open);
  }
  // v2.29.5.29: W / M kahan hain? nie = Con Cl@ve / NIE page par, sol = Solicitar Cita par ('W' / 'M' / 'W + M' / '').
  //   Relay state se (aakhri 2.5 s ka jawab yaad \u2014 dobara poochhne ka waqt bache). window.__RL_POS__ = aakhri natija.
  function relayR_pos(st) {
    var nie = [], sol = [], oth = [];
    [['W', 'W_STAGE'], ['M', 'M_STAGE']].forEach(function (x) {
      if (relayOneMode(st, x[0], x[1]) === 'off') return;
      var s = st && st.last && st.last[x[1]], stg = (s && s.age <= 15 * 60000) ? s.stage : '';
      if (relayOneMode(st, x[0], x[1]) === 'go' && stg === 'SOLICITAR') sol.push(x[0]);     // v2.29.5.49: confirm SIRF Solicitar wale ke liye
      else if (relayOneMode(st, x[0], x[1]) === 'go' && stg === 'SALIR') nie.push(x[0] + ' (Salir)');     // v2.29.5.49: Salir wale ko FORAN signal (confirm nahi)
      else if (relayOneMode(st, x[0], x[1]) === 'go' && (stg === 'NIE_READY' || stg === 'NIE' || !stg)) nie.push(x[0]);      // stage ka pata nahi => purane jaisa foran signal
      else oth.push(x[0] + ' "' + (stg || '?') + '"');
    });
    if (!st) nie.push('W / M (relay state nahi mila)');                      // haal maloom nahi => signal bhej do (W khud dekh leta hai)
    var r = { nie: nie.join(' + '), sol: sol.join(' + '), txt: oth.join(', '), at: Date.now() };
    r.any = !!(r.nie || r.sol);
    window.__RL_POS__ = r; try { ssSet('__RL_POS__', JSON.stringify(r)); } catch (e) {}
    return r;
  }
  function relayR_posGet(cb) {
    try { var c = JSON.parse(ssGet('__RL_POS__') || 'null'); if (c && Date.now() - c.at < 2500) { window.__RL_POS__ = c; window.__RL_SIG_ON__ = c.any; cb(c); return; } } catch (e) {}
    relayAsk('state', 1200).then(function (st) { var r = relayR_pos(st); window.__RL_SIG_ON__ = r.any; cb(r); });
  }
  function relayR_sigOk() { var p = window.__RL_POS__; return !!(p && p.any); }
  // v2.29.5.28: R par office-open AWAAZ \u2014 beep + bolna + vibrate + background TTS (page badalne par bhi). R har 2 s reload karta hai,
  //   awaaz har ~4 s (beech mein kat-ti nahi). Pehli dafa (ya 1 min baad) poora jumla, phir chhota "Office open hai".
  //   W aur M dono email / phone page (ya aage) par => R ruk jata hai => awaaz bhi band.
  function relayR_openVoice(first) {
    try {
      var now = Date.now(), last = parseInt(ssGet('__R_VOICE_AT__') || '0', 10) || 0;
      if (!first && now - last < 4000) return;
      var c = C() || {};
      if (c.voiceAlertEnabled === false) return;
      // v2.29.5.49: jab bhi office open ho R bolta hai (W / M email page par hon tab bhi) \u2014 pehle wahan chup ho jata tha
      ssSet('__R_VOICE_AT__', String(now));
      var prov = String(c.provinciaText || c.provincia || '').replace(/\s+/g, ' ').trim();
      var text = (now - last > 60000) ? ('Alert! ' + (prov ? prov + ' mein ' : '') + 'office open ho gaya hai.') : ((prov ? prov + ' mein ' : '') + 'office open hai.');   // v2.29.5.29: sooba ka naam (Barcelona / Madrid / Alicante ...)
      L('VOICE (R): ' + text, '#00ff88');
      cgBeep(); cgSpeak(text);
      try { navigator.vibrate && navigator.vibrate([400, 200, 400]); } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('__CITA_ALERT__', { detail: { text: text } })); } catch (e) {}
    } catch (e) {}
  }
  // v2.29.5.27: koi online waiter (W / M) Solicitar Cita page par intezar kar raha hai? => 'W' / 'M' / 'W + M' / ''
  function relayAnySol(st) {
    var out = [];
    [['W', 'W_STAGE'], ['M', 'M_STAGE']].forEach(function (x) {
      if (relayOneMode(st, x[0], x[1]) !== 'go') return;
      var s = st.last && st.last[x[1]];
      if (s && s.stage === 'SOLICITAR' && s.age <= 15 * 60000) out.push(x[0]);     // v2.29.5.49: sirf Solicitar (Salir ko foran signal)
    });
    return out.join(' + ');
  }
  function relayR_step5Go(ps, open) {
    if (open && relayR_sigOk()) relaySend({ type: 'R_CONFIRMED', streak: 1, first: true });
    L('RELAY R: page check = ' + ps.s + ' (' + ps.why + ')' + (open ? (relayR_sigOk() ? ' \u2014 OFFICE OPEN \u2192 Con Cl@ve / Solicitar wale ko signal' : ' \u2014 OFFICE OPEN (koi Con Cl@ve / Solicitar par nahi \u2014 signal nahi)') : ''), open ? '#00ff88' : '#ffaa00');
    relayR_startStatus(open);
    relayAsk('state', 1200).then(function (st) {
      var mode = relayWMode(st), pos = relayR_pos(st);
      window.__RL_SIG_ON__ = (mode === 'go') && pos.any;       // v2.29.5.29: sirf Con Cl@ve / Solicitar wale ko
      if (open) {
        // office open dikha => W ko FORAN signal (confirm-reload ka intezar nahi). Phir jab tak office open dikhe R HAR 2 SECOND par reload karta rehta hai (v2.29.0; band hote hi tay seconds);
        // signal W ko har 1.5 s dohraya jata hai (relayR_startStatus) aur har naye page par dobara jata hai.
        if (mode === 'go' && pos.any) {
          if (ssGet('__RL_USE_DONE__') !== '1') { ssSet('__RL_USE_DONE__', '1'); relayAsk('use', 3000).then(function (u) { if (u) L('RELAY R: refresh IP use ' + u.uses + (u.rotated ? ' \u2192 IP badal di' : ''), '#00aaff'); }); citaVoiceAlert(); }
          relaySend({ type: 'R_CONFIRMED', streak: 1 });
          L('RELAY R: office open \u2192 W ko foran signal (har page par dohrata hai), R HAR 2 SECOND par reload karega jab tak office band na ho', '#00ff88');
          showBanner('\u2705 OFFICE OPEN \u2014 W ko signal bheja; R har 2 second par reload karta rahega jab tak office band na ho (phir tay seconds par)', 'linear-gradient(135deg,#006633,#003318)');
        }
        rNoteOpenSecond(function (txt) { showBanner('\u2705 OFFICE OPEN \u2014 R har 2 second par reload karega jab tak band na ho | \ud83d\udccc ' + txt, 'linear-gradient(135deg,#006633,#003318)'); });       // v2.29.0: kis second par open mila \u2014 note + tay seconds update
      } else {
        ssDel('__RL_USE_DONE__');
        relaySend({ type: 'R_CLOSED' });        // office band => foran W ko batao (W Solicitar Cita par ruk jaye)
        showBanner('\ud83d\udd04 R: office band \u2014 reload tay seconds par (' + rSecTxt() + ') \u2014 lagatar chalta rahega (office open hote hi har 2 s)...', 'linear-gradient(135deg,#884400,#442200)');
      }
      relayR_scheduleReload();
    });
  }
  function clickKwSyncExists(kws) {
    return Array.from(document.querySelectorAll('button,input[type=button],input[type=submit]')).some(function (b) {
      if (b.offsetParent === null) return false; var t = (b.value || b.textContent || '').toLowerCase().trim();
      return kws.some(function (k) { return t.includes(k); });
    });
  }
  function clickKwSync(kws) {
    var all = Array.from(document.querySelectorAll('button,input[type=button],input[type=submit],a,div[onclick],span[onclick]'));
    for (var i = 0; i < all.length; i++) {
      var t = (all[i].value || all[i].textContent || all[i].title || '').toLowerCase().trim();
      for (var j = 0; j < kws.length; j++) if (t.includes(kws[j])) { humanTapSync(all[i]); return true; }
    }
    return false;
  }

  // Valid-format random NIE (X + 7 digits + sahi check letter) \u2014 sirf probe ke liye
  function genRandomNie() {
    var d = ''; for (var i = 0; i < 7; i++) d += Math.floor(Math.random() * 10);
    var letters = 'TRWAGMYFPDXBNJZSQVHLCKE';
    return 'X' + d + letters[parseInt(d, 10) % 23];
  }
  function clearProbe() { ['__PROBE_ACTIVE__', '__PROBE_NIE__', '__PROBE_FILLED__', '__PROBE_AFTER_SOLICITAR__', '__PROBE_NEXT__', '__PROBE_SOL_AT__'].forEach(ssDel); }

  // Aceptar dabao => Provincia page. stayIp=true => IP NAHI badalti (probe usi IP se hoga); warna reload (HOME) IP pehle apply.
  function goBackViaAceptar(why, stayIp) {
    showBanner('\u21a9\ufe0f ' + why + (stayIp ? ' \u2014 SAME IP par rehkar' : ' \u2014 reload IP par wapas') + ', Aceptar \u2192 Provincia page...', 'linear-gradient(135deg,#884400,#442200)');
    (stayIp ? Promise.resolve() : proxySwitch('HOME', 2500)).then(function () {
      var ok = clickByText('aceptar');
      L('Aceptar ' + (ok ? 'clicked' : 'NOT found') + ' \u2192 Provincia page', ok ? '#00ff88' : '#ff8800');
      setTimeout(function () { if (noCitaTextOnPage() || !ok) window.location.href = NC_BASE(); }, ok ? 3000 : 300);
    });
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.28.9 \u2014 RANDOM-NIE PROBE: random NIE se kabhi booking nahi + "DATA ERROR" ek hi baar ke natije par nahi
  //   Pehle: probe sirf "date radio + tareekh" ya "LIBRE" wali page ko cita maanta tha. Office dropdown / calendar / Tel-Email form / review page par probe ruk'ta hi nahi tha:
  //   bot random NIE ke saath Step 7 -> Step 8 (email page) tak chalta jata, aur wahan kisi bhi "Salir" wali page ko "DATA ERROR" maan leta tha (jab ke data theek tha).
  //   Ab: (1) Solicitar ke baad koi bhi cita / office / calendar / Tel-Email / review page dikhe => probe FORAN khatam, kuch select / fill / click nahi (probeBookingKind, probeGuard)
  //       (2) "data par shak" ka faisla background (CITA_DATA_ERROR) karta hai: 2 baar saboot \u2014 asli data pehle email / office page tak pahunch chuka ho (CITA_DATA_OK) to 3 baar
  //       (3) Salir button par "no hay citas" text na ho to wo natija nahi (data error nahi)
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var PROBE_MAX_MS = 180000;     // Solicitar click ke itni der baad "probe ka natija" maanna band (adhoori probe ka nishan)
  function provinciaDropdownOnPage() {
    try {
      return Array.from(document.querySelectorAll('select')).some(function (s) {
        var opts = Array.from(s.options).map(function (o) { return o.text.toLowerCase(); }).join(' ');
        return /madrid|barcelona|albacete|alicante|zaragoza|sevilla|murcia|granada|valencia|coru\u00f1a/.test(opts) && s.options.length > 3 && !opts.includes('comisaria') && !opts.includes('cnp');
      });
    } catch (e) { return false; }
  }
  // Solicitar ke baad kaunsi "cita wali" page hai? '' = koi nahi. (office dropdown / date cards / LIBRE / calendar / Tel-Email form / review)
  function probeBookingKind() {
    try {
      var path = window.location.pathname || '';
      var bt = (document.body ? document.body.innerText : '').toLowerCase();
      if (path.indexOf('acEntrada') >= 0 || path.indexOf('acValidarEntrada') >= 0) return '';   // NIE page / Solicitar page = booking se PEHLE ke page (route() mein bhi URL path hi sab se upar hai)
      if (path.indexOf('acVerFormulario') >= 0) return 'form';
      if (path.indexOf('acVerificarCita') >= 0 || path.indexOf('acConfirmar') >= 0) return 'review';
      if (hasCitasOnPage()) return 'dates';
      if (Array.from(document.querySelectorAll('td')).some(function (td) { return td.textContent.trim().toUpperCase() === 'LIBRE'; })) return 'libre';
      var provDd = provinciaDropdownOnPage();
      if ((bt.indexOf('tel\u00e9fono') >= 0 || bt.indexOf('telefono') >= 0) && (bt.indexOf('correo electr') >= 0 || bt.indexOf('repite') >= 0 || bt.indexOf('e-mail') >= 0) && bt.indexOf('selecciona oficina') < 0 && !provDd) return 'form';
      if (!provDd && !noCitaTextOnPage()) {
        if (bt.indexOf('selecciona oficina') >= 0 || bt.indexOf('seleccione oficina') >= 0 || bt.indexOf('seleccione la oficina') >= 0 || bt.indexOf('selecciona una de las siguientes citas') >= 0 ||
            bt.indexOf('seleccione una de las siguientes citas') >= 0 || bt.indexOf('buscar nuevas citas') >= 0 || !!findBuscarNuevasCitasBtn() || bt.indexOf('cita 1') >= 0) return 'office';
        if (path.indexOf('acCitar') >= 0 || path.indexOf('acOfertarCita') >= 0) {
          if (hasRealOptions(getOficinaSel())) return 'office';
          if (isCalendarPage()) return 'calendar';
        }
      }
      return '';
    } catch (e) { return ''; }
  }
  // random NIE par "data par shak" (Salir page / cita dikhi): faisla background karta hai \u2014 shak ya (strikes poore) DATA ERROR + profile band
  function probeDataSuspect(kind, what) {
    showBanner('\ud83e\uddea Probe: random NIE par ' + what + ' \u2014 data par shak. Background se faisla (DATA ERROR ke liye 2 baar saboot chahiye)...', 'linear-gradient(135deg,#884400,#442200)');
    bgCall({ type: 'CITA_DATA_ERROR', r: kind }, 8000).then(function (res) {
      // v2.29.5.6: saboot poore \u2014 DATA ERROR se pehle EK dafa nayi IP par asli data se check (IP ka masla to nahi?)
      if (res && res.ipRetry) {
        L('PROBE: data par shak ' + res.strikes + '/' + res.need + ' \u2014 DATA ERROR se pehle IP badal ke asli data se ek dafa aur', '#ffaa00');
        showBanner('\ud83d\udd01 Data par shak poora (' + res.strikes + '/' + res.need + ') \u2014 DATA ERROR se pehle IP badal ke asli data se EK dafa aur check. Phir bhi yahi => DATA ERROR pakka, agla profile.', 'linear-gradient(135deg,#884400,#442200)');
        bgCall({ type: 'CITA_IP_NEW' }, 20000).then(function (ip) {
          var t = !ip ? 'IP jawab nahi' : (ip.allDone ? 'sab IP 5/5' : (ip.noProxy ? 'proxy OFF \u2014 IP nahi badli' : (ip.rotated ? 'nayi IP lag gayi' : 'IP nahi badli')));
          L('DATA CHECK: ' + t + ' \u2014 asli data se dobara shuru', '#ffaa00');
          if (ip && ip.allDone) return;                    // bot + relay band ho rahe hain
          setTimeout(function () { restartFromStart('Data check: ' + t + ' \u2014 asli data se ek dafa aur'); }, 600);
        });
        return;
      }
      if (res && res.parked === false) {
        L('PROBE: data par shak ' + res.strikes + '/' + res.need + (res.proof ? ' (asli data aaj email/office page tak pahunch chuka)' : '') + ' \u2014 profile abhi band NAHI, asli data se dobara', '#ffaa00');
        showBanner('\ud83d\udd0e Data par shak ' + res.strikes + '/' + res.need + (res.proof ? ' (data aaj email/office page tak pahunch chuka)' : '') + ' \u2014 profile abhi band NAHI. Asli data se dobara start; DATA ERROR tab hi jab ' + res.need + ' baar yahi natija aaye.', 'linear-gradient(135deg,#884400,#442200)');
        setTimeout(function () { restartFromStart('Probe: data par shak ' + res.strikes + '/' + res.need + ' \u2014 asli data se dobara'); }, 800);
        return;
      }
      if (res && res.parked) {
        L('PROBE: DATA ERROR pakka (' + what + ') \u2014 data 5/5 + 4:00 AM tak band', '#ff0000');
        showBanner('\u26a0\ufe0f DATA ERROR \u2014 ' + what + '; lagatar saboot mile \u2014 data 5/5 complete, 4:00 AM tak band. IP theek hai (1 try add). Dusra profile ON ho raha hai.', 'linear-gradient(135deg,#aa0000,#550000)');
        try { cgBeep(); } catch (e) {}
      } else {
        L('PROBE: background se jawab nahi aaya \u2014 profile band nahi kiya, restart', '#ff8800');
      }
      setTimeout(function () { restartFromStart(res && res.parked ? 'Data error \u2014 profile switch' : 'Probe: jawab nahi aaya \u2014 shuru se restart'); }, 800);
    });
  }
  // random NIE se koi bhi booking page: kuch select / fill / click NAHI. Probe khatam, page par latch (route / steps ab is page par kuch nahi karenge), phir restart.
  function probeBookingAbort(kind) {
    window.__PROBE_ABORTED__ = true;
    if (window.__PROBE_DONE__) return true; window.__PROBE_DONE__ = true;
    clearProbe();
    L('PROBE: random NIE par ' + kind + ' page dikhi \u2014 kuch select / fill / click NAHI kiya, probe khatam', '#ff0000');
    if (relayRole() === 'W') {
      L('PROBE (W): random NIE par office / cita dikha \u2014 IP theek, asli data par shak (kuch select nahi kiya)', '#ff0000');
      probeDataSuspect('cita', 'office / cita dikha (' + kind + ')');
      return true;
    }
    L('PROBE: random NIE par cita dikhi \u2014 ABORT, kuch select nahi kiya, restart', '#ff0000');
    restartFromStart('Probe abort (random NIE par cita dikhi)');
    return true;
  }
  // booking steps (7 / 8 / review) ka aakhri pehra: random NIE (probe) active ho to koi step nahi chalega
  function probeGuard(where) {
    try {
      if (window.__PROBE_ABORTED__) return true;
      if (ssGet('__PROBE_ACTIVE__') === '1' || ssGet('__PROBE_AFTER_SOLICITAR__') === '1') {
        L('PROBE GUARD (' + where + '): random NIE se booking step nahi chalega \u2014 probe abort', '#ff0000');
        probeBookingAbort(probeBookingKind() || where);
        return true;
      }
    } catch (e) {}
    return false;
  }
  // random NIE ka aakhri taala: probe chal raha ho (ya abort ho chuka) AUR page booking wali ho => click / select / fill / tick KOI NAHI.
  // Observer (LIBRE / calendar), S\u00cd poller, "conforme" tick, OTP aur tap / fill primitives sab yahin se guzarte hain \u2014 route() ke abort se pehle ya bahar chalne wale actor bhi rukte hain.
  // Normal probe pages (NIE page, Solicitar page, "no hay citas") booking page nahi => taala laagu nahi (probe apna kaam kar sake).
  function probeLocked() {
    try {
      if (window.__PROBE_ABORTED__) return true;
      if (ssGet('__PROBE_ACTIVE__') !== '1' && ssGet('__PROBE_AFTER_SOLICITAR__') !== '1') return false;
      return probeBookingKind() !== '';
    } catch (e) { return false; }
  }
  // asli data (probe nahi) Solicitar ke baad office / date / email / review page tak pahunch gaya => is profile ka data aaj THEEK sabit hua (background: CITA_DATA_OK)
  function dataOkWatch() {
    if (window.__DATA_OK_SENT__ || relayRole() === 'R') return;
    if (ssGet('__PROBE_ACTIVE__') === '1' || ssGet('__PROBE_AFTER_SOLICITAR__') === '1' || ssGet('__PROBE_NEXT__') === '1') return;
    var bk = probeBookingKind(); if (!bk) return;
    window.__DATA_OK_SENT__ = true;
    L('DATA OK: asli data ' + bk + ' page tak pahunch gaya \u2014 is profile ka data theek sabit hua', '#00ff88');
    bgCall({ type: 'CITA_DATA_OK' }, 3000);
  }

  // Adhoori / purani probe: Solicitar ko PROBE_MAX_MS se zyada ho gaya aur page booking wali NAHI => flags saaf, natija nahi maana (normal handling chale).
  // Booking page ho to kabhi expire nahi: wo session random NIE ka hai \u2014 probeCheckPage abort karega.
  function probeExpire() {
    try {
      if (ssGet('__PROBE_AFTER_SOLICITAR__') !== '1') return false;
      var at = parseInt(ssGet('__PROBE_SOL_AT__') || '0', 10) || 0;
      if (!at || Date.now() - at <= PROBE_MAX_MS) return false;
      if (probeBookingKind()) return false;
      clearProbe(); L('PROBE: Solicitar ko ' + Math.round((Date.now() - at) / 1000) + ' s ho gaye \u2014 purani probe, natija nahi maana', '#ff8800');
      return true;
    } catch (e) { return false; }
  }

  // Post-Solicitar result page par probe ka nateeja (sirf jab probe active ho)
  function probeCheckPage() {
    var active = ssGet('__PROBE_ACTIVE__') === '1', after = ssGet('__PROBE_AFTER_SOLICITAR__') === '1';
    if (!active && !after) return false;
    var bt = (document.body ? document.body.innerText : '').toLowerCase();
    if (after && bt.includes('solicitar cita') && !noCitaTextOnPage()) return false; // abhi Step6 page par hain
    var bk = probeBookingKind();
    if (bk) return probeBookingAbort(bk);                  // random NIE par koi bhi cita wali page \u2014 kabhi aage nahi
    if (!after) return false;
    if (probeExpire()) return false;                       // adhoori probe ka purana nishan \u2014 ise natija na maano
    var noCita = noCitaTextOnPage(), salir = pageHasSalir();
    if (!noCita && !salir) return false;                   // abhi page badal raha hai / kuch aur \u2014 intezar
    if (window.__PROBE_DONE__) return true; window.__PROBE_DONE__ = true;
    clearProbe();
    if (!noCita) {                                         // Salir button hai par "no hay citas" text nahi: koi aur page \u2014 natija saaf nahi (data error / IP flag dono nahi)
      L('PROBE: Salir page par "no hay citas" text nahi \u2014 natija saaf nahi, probe cancel, shuru se restart', '#ff8800');
      showBanner('\u26a0\ufe0f Probe: ye "no hay citas" wali page nahi lagti \u2014 natija saaf nahi (data error nahi). Shuru se restart...', 'linear-gradient(135deg,#884400,#442200)');
      restartFromStart('Probe: natija saaf nahi (Salir par no-hay-citas text nahi)');
      return true;
    }
    if (salir) {
      // Random NIE par "no hay citas" + Salir (office band, page theek) \u2014 asli data par Aceptar-only tha => IP theek, data par shak (strikes: background)
      L('PROBE: random NIE par SALIR page \u2014 IP theek, asli data par shak', '#ff8800');
      probeDataSuspect('salir', 'SALIR page (no hay citas)');
    } else {
      // Random NIE par bhi wahi "no hay citas" (Aceptar) => IP ka masla: IP 5/5 + reload pool
      L('PROBE: random NIE par bhi same "no hay citas" \u2192 IP kharab, reload pool mein', '#ff8800');
      showBanner('\ud83d\udeab Random NIE par bhi same page \u2014 ye IP 5/5 kar di, reload pool mein. Data theek hai.', 'linear-gradient(135deg,#884400,#442200)');
      if (relayRole() === 'W') { bgCall({ type: 'CITA_IP_FLAG' }, 15000).then(function (r) { wAfterRotate(r, 'W: IP kharab \u2014 nayi IP'); }); return true; }
      bgCall({ type: 'CITA_IP_FLAG' }, 4000).then(function () { goBackViaAceptar('Probe: IP flagged'); });
    }
    return true;
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.29.5.12: (a) asli data is pass mein booking page (office / tareekh / Email-Tel form / review) tak pahuncha, phir "no hay citas" (Aceptar wala) aaya
  //   => ye OFFICE BAND (citas khatam) hai, data / IP ki kharabi NAHI: random NIE probe nahi, IP flag nahi \u2014 SAME IP + SAME data se Con Cl@ve dobara.
  //   (b) W / M ka intezar: kisi provincia / START ki PEHLI pass mein Con Cl@ve ke baad NIE page par (pehle jaisa); us ke baad har pass mein
  //   NIE bhar ke seedha aage aur "Solicitar Cita" page par R ke signal ka intezar (signal pehle se taaza ho to foran). Naya START / doosri provincia => phir pehli pass.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var BOOK_REACHED_TTL = 15 * 60000;
  function bookReachedMark() {
    if (relayRole() === 'R') return;
    if (ssGet('__PROBE_ACTIVE__') === '1' || ssGet('__PROBE_AFTER_SOLICITAR__') === '1' || window.__PROBE_ABORTED__) return;
    var bk = probeBookingKind(); if (!bk) return;
    if (window.__BOOK_MARKED__ === bk) return; window.__BOOK_MARKED__ = bk;
    ssSet('__BOOK_REACHED__', JSON.stringify({ at: Date.now(), k: bk }));
  }
  function bookReachedRecent() {
    try { var o = JSON.parse(ssGet('__BOOK_REACHED__') || 'null'); return !!(o && o.at && Date.now() - o.at < BOOK_REACHED_TTL) ? o : null; } catch (e) { return null; }
  }
  function wWaitKey() { var c = C() || {}; return [c.relayStartAt || '', c.provinciaText || '', c.tramiteText || ''].join('|'); }
  // v2.29.5.46: ERROR ke baad bot Provincia se shuru hota hai => agli pass mein W / M Con Cl@ve (NIE page, data bhar ke) par rukte hain (Solicitar wala nishan saaf)
  function errBackToConClave(why) {
    L('ERROR (' + why + ') \u2014 Provincia se dobara shuru', '#ff8800');
    ssDel('__SOLW__'); ssDel('__KA_BACK__'); ssDel('__KA_RET__');     // v2.29.5.48: __RL_W2__ nahi mitaate \u2014 dobara start => Solicitar Cita par intezar
  }
  try {
    if ((location.hash || '').indexOf('#cita_err') === 0) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      errBackToConClave('error page / ERR_ (errwatch)');
    }
  } catch (e) {}
  // v3.0.1: W ab HAMESHA doosri pass mein hai — Con Cl@ve / NIE par intezar NAHI; data bhar ke seedha Aceptar, intezar Solicitar Cita page par (R ka signal)
  function wSecondPass() { return relayRole() === 'W'; }
  function wMarkSecond(why) {
    if (relayRole() !== 'W') return;
    if (ssGet('__RL_W2__') !== wWaitKey()) L('RELAY W: pehli pass khatam (' + why + ') \u2014 ab se har pass mein Solicitar Cita page par signal ka intezar', '#00aaff');
    ssSet('__RL_W2__', wWaitKey());
  }
  function officeClosedAfterBooking(br) {
    ssDel('__BOOK_REACHED__'); ssDel('__PROBE_NEXT__'); clearProbe();
    wMarkSecond('booking page ke baad office band');
    var what = br && br.k === 'form' ? 'Email / Tel\u00e9fono page' : 'booking (' + ((br && br.k) || '?') + ') page';
    L('OFFICE BAND: ' + what + ' ke baad "no hay citas" \u2014 data / IP theek, random NIE NAHI; same IP + same data se Con Cl@ve', '#ff8800');
    showBanner('\ud83d\udd01 ' + what + ' ke baad "no hay citas" = OFFICE BAND (data theek, IP theek) \u2014 random NIE nahi lagegi. Same IP + same data se Con Cl@ve' +
      (relayRole() === 'W' ? '; is dafa Solicitar Cita page par R ke signal ka intezar' : '') + '...', 'linear-gradient(135deg,#884400,#442200)');
    if (relayRole() === 'W') {
      relaySend({ type: 'W_NOCITA', afterBook: true });
      bgCall({ type: 'CITA_IPSTATE' }, 3000).then(function (r) {
        if (r && r.exhausted) { L('W: IP ' + r.uses + '/' + r.limit + ' poori \u2014 nayi IP + restart', '#ff8800'); wRotateAndRestart('W IP 5/5 poori'); return; }
        goBackViaAceptar('Office band (booking page ke baad)', true);
      });
      return true;
    }
    goBackViaAceptar('Office band (booking page ke baad)', true);
    return true;
  }

  // Normal (non-probe) "no hay citas" + Aceptar (Salir ke bina) page: agli pass mein random NIE usi IP se check hoga
  function handleNoCitaOutcome() {
    if (window.__NC_HANDLED__) return true;
    window.__NC_HANDLED__ = true;
    if (probeCheckPage()) return true;
    var _br = bookReachedRecent();
    if (_br && relayRole() !== 'R') return officeClosedAfterBooking(_br);      // v2.29.5.12
    if (relayRole() === 'W') {
      relaySend({ type: 'W_NOCITA' });
      bgCall({ type: 'CITA_IPSTATE' }, 3000).then(function (r) {
        if (r && r.exhausted) { L('W: IP ' + r.uses + '/' + r.limit + ' poori \u2014 nayi IP + restart', '#ff8800'); wRotateAndRestart('W IP 5/5 poori'); return; }
        ssSet('__PROBE_NEXT__', '1');
        L('W: "No hay citas" \u2014 usi IP par random NIE se check', '#ff8800');
        showBanner('\ud83e\uddea W: "No hay citas" aaya \u2014 usi IP par random NIE se IP check hoga', 'linear-gradient(135deg,#004488,#002244)');
        goBackViaAceptar('No hay citas (W) \u2014 random NIE probe', true);
      });
      return true;
    }
    L('NO-CITA page (Aceptar, Salir nahi)', '#ff8800');
    bgCall({ type: 'CITA_IPSTATE' }, 3000).then(function (r) {
      if (r && r.exhausted) {
        // IP pehle hi 5/5 use ho chuki => random NIE probe nahi, sirf IP badlo (agle office-open par fresh IP). Nayi IP par ye page aaya to probe hoga.
        L('IP ' + r.uses + '/' + r.limit + ' complete \u2014 probe nahi, IP badal rahe hain', '#ff8800');
        showBanner('\ud83d\udd04 "No hay citas" \u2014 ye IP ' + r.uses + '/' + r.limit + ' complete hai, random NIE nahi lagegi. IP badal rahe hain (nayi IP par ye page aaya to probe hoga).', 'linear-gradient(135deg,#884400,#442200)');
        goBackViaAceptar('IP 5/5 complete');
        return;
      }
      L('agli pass mein random NIE, SAME IP', '#ff8800');
      ssSet('__PROBE_NEXT__', '1');
      showBanner('\ud83e\uddea "No hay citas" aaya \u2014 dobara start par NIE page par random NIE usi IP se lagegi (office open/band se matlab nahi, koi reload nahi, Salir page tak)', 'linear-gradient(135deg,#004488,#002244)');
      goBackViaAceptar('No hay citas', true);
    });
    return true;
  }

  // v2.22: W \u2014 nayi IP connect (background, cookies saaf) phir shuru se start
  function wRotateAndRestart(why) {
    clearProbe();
    showBanner('\ud83d\udd04 ' + why + ' \u2014 W nayi IP connect kar raha hai, phir shuru se...', 'linear-gradient(135deg,#884400,#442200)');
    bgCall({ type: 'CITA_W_ROTATE' }, 15000).then(function (r) { wAfterRotate(r, why); });
  }
  function wAfterRotate(r, why) {
    if (r && r.allDone) { allIpHalt(); return; }   // sab IP 5/5: restart nahi, bot band
    if (r && r.rotated === false) {
      L('W: koi nayi IP nahi bachi \u2014 60s baad usi IP par dobara', '#ff4444');
      showBanner('\u26a0\ufe0f W: nayi IP available nahi (sab 5/5 ya R ki) \u2014 60 second baad dobara koshish...', 'linear-gradient(135deg,#aa0000,#550000)');
      setTimeout(function () { restartFromStart(why); }, 60000);
      return;
    }
    restartFromStart(why);
  }
  // v2.29.5.18: bot ON ho to mobile ki SCREEN band na ho (Android screen band => Kiwi page "so" jata hai: na signal par click, na Anular/Volver, na reload)
  function screenAwake() {
    if (window.__WAKE_SET__) return; window.__WAKE_SET__ = true;
    var lock = null;
    function req() {
      if (!ON() || document.visibilityState !== 'visible' || lock) return;
      try {
        if (!navigator.wakeLock || !navigator.wakeLock.request) { document.documentElement.setAttribute('data-cita-wake', 'no-api'); return; }
        navigator.wakeLock.request('screen').then(function (l) {
          lock = l; document.documentElement.setAttribute('data-cita-wake', 'on');
          l.addEventListener('release', function () { lock = null; document.documentElement.setAttribute('data-cita-wake', 'off'); });
        }, function (e) { document.documentElement.setAttribute('data-cita-wake', 'err'); });
      } catch (e) {}
    }
    req();
    document.addEventListener('visibilitychange', req);
    setInterval(req, 15000);
  }
  function restartFromStart(reason) {
    if (window.__RESTART_LOCK__) return;
    window.__RESTART_LOCK__ = true;
    L('RESTART FROM START: ' + reason, '#ff8800');
    showBanner('\ud83d\udd01 ' + reason + ' \u2014 wapas refresh (home) IP par, shuru se restart...', 'linear-gradient(135deg,#884400,#442200)');
    var curPath = window.location.pathname;
    var baseUrl = curPath.includes('icpplustiem')
      ? 'https://icp.administracionelectronica.gob.es/icpplustiem/index.html'
      : curPath.includes('icpplustieb')
      ? 'https://icp.administracionelectronica.gob.es/icpplustieb/index.html'
      : 'https://icp.administracionelectronica.gob.es/icpplus/index.html';
    // v106: pehle home IP apply hone ka ACK, phir hi navigate (warna request booking IP se chali jati)
    proxySwitch('HOME', 2500).then(function () { window.location.href = baseUrl; });
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.28.8 \u2014 CON CL@VE (pasarela.clave.gob.es) ERROR PAGE: "Se ha producido un error... Invalid session for the SAML request. Por favor, reint\u00e9ntelo de nuevo m\u00e1s tarde"
  //   Pehle: is page par koi button nahi hota, generic "Aceptar" handler 10 koshish karke haar jata tha \u2014 bot hamesha yahin atka rehta tha.
  //   Ab: page background ko CITA_CLAVE_FAIL bhejta hai; background (proxy_manager.js pxFailHit) lagatar failure ginta hai aur khud karta hai:
  //     #1 cookies (ICP + Clave dono) clear + is mobile ke aakhri ICP base (icpplus / icpplustiem / icpplustieb) ke Provincia page se restart \u2014 IP wahi
  //     #2 IP change (W: pxWPick, R: pxRPick) + cookies clear + Provincia se restart
  //     #3, #4 ...: har baar nayi IP connect + cookies clear + restart \u2014 jab tak NIE page (acEntrada) tak pahunch kar CITA_CLAVE_OK na aaye (ginti 0)
  //   (v2.28.9: 4-minute / 6-minute ka hisaab hata diya gaya \u2014 R lagatar reload karta hai, W lagatar intezar karta hai; restart sirf upar likhi wajah par.)
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function isClaveHost(h) { return /(^|\.)clave\.gob\.es$/i.test(String(h || '')); }
  // bodyText chhota (lowercase, sirf nazar aane wala text). "invalid session for the saml" khaas jumla hai (kisi bhi host par); "se ha producido un error" sirf Clave host par
  // (ICP ka apna "Se ha producido un error" + Aceptar wala page alag generic handler se chalta hai). Clave ka seedha error page 2-3 jumlon ka hota hai: 700 akshar se lambe
  // page (help / FAQ / footer wala normal Clave page) mein ye jumla aaye to wo error page nahi \u2014 warna jhoota restart + IP badalne ka loop ban sakta hai.
  function claveErrorKind(host, bodyText) {
    var b = String(bodyText || '');
    if (b.indexOf('invalid session for the saml') >= 0) return 'saml';
    if (isClaveHost(host) && b.length <= 700 && (b.indexOf('se ha producido un error') >= 0 || /reint[e\u00e9]ntelo de nuevo m[a\u00e1]s tarde/.test(b))) return 'error';
    return '';
  }
  function claveFailRestart(kind) {
    if (window.__CL_FAIL_SENT__) return; window.__CL_FAIL_SENT__ = true;
    var why = kind === 'saml' ? 'Con Cl@ve error: "Invalid session for the SAML request"' : 'Con Cl@ve error page ("Se ha producido un error")';
    L('CLAVE FAIL: ' + why, '#ff4444');
    showBanner('\u26a0\ufe0f ' + why + ' \u2014 cookies (ICP + Clave) clear karke Provincia page se dobara start ho raha hai...', 'linear-gradient(135deg,#aa0000,#550000)');
    bgCall({ type: 'CITA_CLAVE_FAIL', r: kind }, 6000).then(function (r) {
      if (r && r.ok) {
        var n = r.n || 1, tag = kind === 'saml' ? 'Clave SAML error' : 'Clave error', txt = r.action === 'rotate'
          ? (n === 2 ? tag + ' lagatar dobara (#2) \u2014 IP change + cookies clear, phir Provincia page se start' : tag + ' phir bhi (#' + n + ') \u2014 nayi IP connect + cookies clear, phir Provincia page se start')
          : tag + ' #1 \u2014 cookies (ICP + Clave) clear, IP wahi, Provincia page se start';
        L('CLAVE FAIL \u2192 ' + txt + (r.action === 'rotate' && r.px === false ? ' [proxy OFF \u2014 IP khud badlen]' : ''), '#ff8800');
        showBanner('\ud83d\udd01 ' + txt + (r.action === 'rotate' && r.px === false ? ' [proxy OFF \u2014 IP khud badlen]' : ''), 'linear-gradient(135deg,#884400,#442200)');
        setTimeout(function () { if (!window.__ALL_IP_DONE__) { try { window.location.href = r.base || NC_BASE(); } catch (e) {} } }, 20000);       // background se tab navigate na ho paya to khud (cookies clear ho chuki)
        return;
      }
      L('CLAVE FAIL: background se jawab nahi aaya \u2014 sirf cookies clear + restart (ginti nahi hui)', '#ff8800');
      bgSend({ type: 'RELAY_RESTART_LOCAL', url: NC_BASE() });
      setTimeout(function () { if (!window.__ALL_IP_DONE__) { try { window.location.href = NC_BASE(); } catch (e) {} } }, 15000);
    });
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.28.2 \u2014 IP BLOCK usool (WAF "requested URL was rejected" / "too many requests" page):
  //   1. IP par PEHLI baar block: SIRF cookies clear + reload \u2014 IP NAHI badli. Website chal pade to usi IP par chalte raho.
  //   2. Usi IP par DOBARA block (cookies clear ke baad bhi): tab IP change; naye IP par phir se "pehli baar" (sirf cookies).
  // Har IP ka hisaab background (proxy_manager.js pxBlockHit) rakhta hai \u2014 page sirf CITA_IP_BLOCK se poochta hai aur jawab (clear / rotate) ke hisaab se
  // banner/log dikhata hai. Cookies background se (chrome.cookies \u2014 HttpOnly bhi) clear hoti hain; page ka document.cookie + storage bhi saaf,
  // magar WAF_KEEP_KEYS bacha ke.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.29.5.22: relay W / M ka "pehli pass ho chuki => Solicitar par intezar" nishan bhi bachao \u2014 pehle IP block (WAF) page par sessionStorage
  //   saaf hota tha => agli pass phir "pehli" ban jati aur W / M Solicitar ki bajaye Con Cl@ve (NIE) page par rukte.
  var WAF_KEEP_KEYS = ['__WAF_COUNT__', '__RL_W2__', '__PRE_STUCK__', '__ACT_RELOAD_AT__'];     // v2.28.9: 4/6-minute ke nishan ab hain hi nahi
  function wafWipePage() {
    try {
      document.cookie.split(';').forEach(function (c) {
        var eq = c.indexOf('='), nm = eq > -1 ? c.substr(0, eq).trim() : c.trim();
        if (!nm) return;
        document.cookie = nm + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/';
        document.cookie = nm + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;domain=' + window.location.hostname;
        document.cookie = nm + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;domain=.' + window.location.hostname;
      });
    } catch (e) {}
    var keep = {};
    WAF_KEEP_KEYS.forEach(function (k) { var v = ssGet(k); if (v !== null && v !== undefined) keep[k] = v; });
    try { sessionStorage.clear(); } catch (e) {}
    Object.keys(keep).forEach(function (k) { ssSet(k, keep[k]); });
    try { localStorage.clear(); } catch (e) {}
  }
  // is page ka HTTP status (Chrome 109+); pata na chale to 0
  function wafPageStatus() {
    try { var nv = performance.getEntriesByType('navigation')[0]; return (nv && typeof nv.responseStatus === 'number') ? nv.responseStatus : 0; } catch (e) { return 0; }
  }
  // r = background ka jawab { action: 'clear' | 'rotate' | 'sw', n, px } ya null (background se jawab nahi aaya)
  function wafSay(r, count, waitMs) {
    var act = r && r.action, n = (r && r.n) || 0, xs = count > 1 ? ' [lagatar x' + count + ']' : '';
    var secN = Math.max(waitMs, act === 'rotate' ? 4000 : 0) / 1000, sec = (secN % 1 === 0) ? String(secN) : secN.toFixed(1);   // R ka 2.5s "3s" na dikhe
    if (act === 'rotate' && r.px === false) {
      L('WAF block dobara is IP par (#' + n + ') \u2014 proxy OFF hai, IP khud badlen; cookies clear + reload ' + sec + 's mein' + xs, '#ff0000');
      showBanner('\ud83d\udeab Cookies clear ke baad bhi IP block (#' + n + ') \u2014 proxy OFF hai, IP khud badlen (VPN/network)! ' + sec + 's mein cookies clear + reload' + xs, 'linear-gradient(135deg,#aa0000,#550000)');
    } else if (act === 'rotate') {
      L('WAF block dobara is IP par (#' + n + ', cookies clear ke baad bhi) \u2014 IP change + cookies clear + reload ' + sec + 's mein' + xs, '#ff0000');
      showBanner('\ud83d\udeab Cookies clear ke baad bhi IP block (#' + n + ') \u2014 IP badal rahi hai, phir cookies clear + reload (' + sec + 's)' + xs, 'linear-gradient(135deg,#aa0000,#550000)');
    } else if (act === 'clear') {
      L('WAF block (is IP par pehli baar) \u2014 sirf cookies clear + reload ' + sec + 's mein; IP NAHI badli' + xs, '#ff4444');
      showBanner('\ud83d\udeab IP block (pehli baar) \u2014 sirf cookies clear + reload, IP wahi (' + sec + 's)' + xs, 'linear-gradient(135deg,#880000,#440000)');
    } else {
      L('WAF block \u2014 background se jawab nahi aaya: ab sirf cookies clear + reload (IP nahi badli)' + xs, '#ff4444');
      showBanner('\ud83d\udeab IP block \u2014 background jawab nahi de raha (IP check nahi hui): ab cookies clear + reload' + xs, 'linear-gradient(135deg,#880000,#440000)');
    }
  }
  // count = lagatar WAF pages, waitMs = kam az kam itni der baad reload (R: 2.5s). retry=true => HTTP 429 par background ne 10s mein kaam nahi kiya, ab page khud.
  function wafHandleBlock(count, waitMs, retry) {
    var t0 = Date.now(), navDone = false;
    function nav() { if (navDone) return; navDone = true; try { wafWipePage(); } catch (e) {} try { window.location.href = NC_BASE(); } catch (e) {} }
    showBanner('\ud83d\udeab IP block mila \u2014 check ho raha hai (pehle cookies clear + reload)...', 'linear-gradient(135deg,#880000,#440000)');
    var pr = bgCall({ type: 'CITA_IP_BLOCK', s: retry ? 0 : wafPageStatus() }, 3500);
    pr.then(function (r) { if (!(r && r.action === 'sw')) wafSay(r, count, waitMs); });
    Promise.all([pr, new Promise(function (res) { setTimeout(res, waitMs); })]).then(function (a) {
      var r = a[0] || null;
      if (r && r.action === 'sw') {
        // HTTP 429: background ka webRequest hook khud cookies clear + reload / IP rule chalata hai \u2014 yahan dobara ginti nahi. 10s mein page na badle to khud.
        L('HTTP 429 \u2014 background (cookies clear + IP usool) kar raha hai; 10s mein page na badla to page khud karega', '#ff8800');
        showBanner('\ud83d\udeab HTTP 429 (too many requests) \u2014 background cookies clear + reload kar raha hai...', 'linear-gradient(135deg,#880000,#440000)');
        setTimeout(function () { if (!navDone) wafHandleBlock(count, waitMs, true); }, 10000);
        return;
      }
      // IP badalne (rotate) par background ko naya proxy apply karne ka waqt do (R ka 2.5s wait kam padta tha: peer ledger 2.5s tak)
      var extra = (r && r.action === 'rotate') ? Math.max(0, 4000 - (Date.now() - t0)) : 0;
      setTimeout(nav, extra);
    });
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.28.9 \u2014 INTERNAL SERVER ERROR (HTTP 500) => SIRF page reload. Koi restart / IP change / cookies clear / Aceptar / R_ERROR nahi.
  //   Do jagah se: (1) background (relay.js, webRequest main_frame statusCode 500) \u2014 Chrome khali body wale 500 par apna "HTTP ERROR 500" page dikhata hai jahan bot.js chalta hi nahi;
  //   (2) yahan: server ka apna 500 page (body mein likha) ya status 200 par bhi "Internal Server Error" likha page. Asli HTTP 500 par background pehle reload karta hai, ye page sirf pichla sahara (der se).
  //   R mobile: reload sirf tay seconds par (rNextReloadMs \u2014 baqi R reloads jaisa). W / akela mobile: lagatar 500 par 1s, 2s, 3s, 4s, 4s... Normal page aate hi ginti 0.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var ISE_RE = /internal server error|error interno del servidor|http (?:status|error) 500|error 500\b|server error in '\/' application|the server encountered an internal error/;
  var ISE_STEP_MS = 1000, ISE_MAX_MS = 4000;                 // W / akela: n-th lagatar 500 par n seconds (4 se zyada nahi)
  var ISE_BACKUP_MS = 6000, ISE_BACKUP_R_MS = 13000;         // asli HTTP 500: background ka reload isse pehle aata hai (R: agla tay second 11s se door nahi)
  var ISE_OTHER = { 403: 1, 407: 1, 429: 1, 502: 1, 503: 1, 504: 1 };      // in status ke apne handler hain (IP block / proxy) \u2014 Internal Server Error wala reload yahan nahi lagta
  function iseDetect(bodyText) {
    try {
      var head = ((document.title || '') + ' ' + String(bodyText || '').slice(0, 700)).toLowerCase();
      var st = wafPageStatus();
      if (st === 500) return { st: 500 };
      if (!ISE_OTHER[st] && ISE_RE.test(head)) return { st: st };
    } catch (e) {}
    return null;
  }
  function iseReload(info) {
    if (window.__ISE_PAGE__) return; window.__ISE_PAGE__ = true;
    var n = (parseInt(ssGet('__ISE_N__'), 10) || 0) + 1; ssSet('__ISE_N__', String(n));
    var isR = relayRole() === 'R', d;
    // v2.29.0: R ne is error se pehle office OPEN dekha tha (aakhri 8 s mein) => reload 2 s par (error ke dauran bhi); warna tay seconds par
    var rOpen = false;
    if (isR) { var oa = parseInt(ssGet('__RL_R_OPEN_AT__') || '0', 10) || 0; rOpen = !!oa && (Date.now() - oa) <= RL_OPEN_FRESH_MS; if (rOpen) ssSet('__RL_R_OPEN_AT__', String(Date.now())); }
    if (info && info.st === 500) d = isR ? ISE_BACKUP_R_MS : ISE_BACKUP_MS;
    else d = isR ? (rOpen ? RL_OPEN_RELOAD_MS : rNextReloadMs()) : Math.min(ISE_STEP_MS * n, ISE_MAX_MS);
    var secs = Math.round(d / 100) / 10;
    L('Internal Server Error (#' + n + ') \u2014 sirf page reload ' + secs + 's baad' + (isR ? (rOpen ? ' (R: office open tha \u2014 2 s)' : ' (R: tay second par)') : ''), '#ff8800');
    showBanner('\ud83d\udd01 Internal Server Error (#' + n + ') \u2014 bas page reload ho raha hai (' + (isR ? (rOpen ? 'R: office open tha \u2014 2 s' : 'R: agla tay second') : secs + 's baad') + ') \u2014 koi restart / IP change nahi', 'linear-gradient(135deg,#884400,#442200)');
    setTimeout(function () { if (window.__ALL_IP_DONE__) return; try { window.location.reload(); } catch (e) {} }, d);
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v102 PAGE-READY GATE + HUMAN PACE (Step 1\u20136)
  // Bot tab tak kuch select/click nahi karta jab tak page POORA load na ho
  // (readyState=complete + settle time + koi ajax pending nahi).
  // Speed kam/zyada karni ho to sirf neeche 3 numbers badlo.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var PAGE_SETTLE_MS   = 150;    // load event ke baad extra wait (ms)
  var GATE_MAX_WAIT_MS = 30000;  // itni der baad gate chhod do (bot atke na)
  var PACE_MULT        = 0.15;     // 1 = normal slow, 1.5 = aur slow, 0.7 = thora fast
  var __pageLoadAt = (document.readyState === 'complete') ? Date.now() : 0;
  try { window.addEventListener('load', function () { __pageLoadAt = Date.now(); }); } catch (e) {}
  // v2.29.0: W mobile \u2014 R ne abhi office OPEN bataya ho to Provincia \u2192 Tramite \u2192 Entrar \u2192 Con Cl@ve click tak (NIE page se PEHLE ke pages) thori tez speed:
  //   humanPause x W_FAST_PACE, page settle W_FAST_SETTLE_MS, gate recheck W_FAST_GATE_MS. NIE page (data bharna) aur uske baad ke pages par normal speed. R band bataye / R ka status na ho => normal.
  function wPreNiePage() {
    try { return !/acEntrada|acValidarEntrada|acCitar|acOfertarCita|acVerFormulario|acVerificarCita|acConfirmar/.test(window.location.pathname || ''); } catch (e) { return false; }
  }
  function wFastOn() {
    try { return relayRole() === 'W' && rlOpenFresh() && wPreNiePage(); } catch (e) { return false; }
  }
  function humanPause(min, max) {
    min = (min === undefined) ? 700 : min;
    max = (max === undefined) ? 1300 : max;
    return Math.round(_randInt(min, max) * PACE_MULT * (wFastOn() ? W_FAST_PACE : 1));
  }
  function pageReady() {
    if (document.readyState !== 'complete') return false;
    if (!__pageLoadAt) __pageLoadAt = Date.now();
    if (Date.now() - __pageLoadAt < (wFastOn() ? W_FAST_SETTLE_MS : PAGE_SETTLE_MS)) return false;
    try { if (window.jQuery && window.jQuery.active > 0) return false; } catch (e) {}
    if (!document.body) return false;
    return true;
  }
  // gateStep(fn): true = page abhi ready nahi, fn 250ms baad dobara chalega (caller return kare)
  //               false = page ready, caller aage chale
  function gateStep(fn, label) {
    if (pageReady()) { fn.__gateStart = 0; return false; }
    if (!fn.__gateStart) {
      fn.__gateStart = Date.now();
      L(label + ': page poora load hone ka wait...', '#ff8800');
    }
    if (Date.now() - fn.__gateStart > GATE_MAX_WAIT_MS) {
      fn.__gateStart = 0;
      L(label + ': gate timeout \u2014 aage chal raha hoon', '#ff4444');
      return false;
    }
    setTimeout(fn, wFastOn() ? W_FAST_GATE_MS : 250);
    return true;
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v95 HUMANIZE TOUCH/TAP SYSTEM \u2014 server ko lagay ke human touch hai, na ke bot
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // humanTap(el): ek element par humanized touch+tap+click fire karta hai
  // - Random tap coordinates (element ke andar random point)
  // - Touch events: touchstart \u2192 touchend (mobile screen tap simulation)
  // - Mouse events: mouseover \u2192 mousemove \u2192 mousedown \u2192 mouseup \u2192 click
  // - Random micro-delays between events (human finger jitter)
  // - Pointer events: pointerover \u2192 pointerdown \u2192 pointerup
  // \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

  function _randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
  function _randFloat(min, max) {
    return Math.random() * (max - min) + min;
  }

  // Get element bounding rect and pick a random point inside it (human finger tap)
  function _tapPoint(el) {
    try {
      var rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        var x = rect.left + _randFloat(0.15, 0.85) * rect.width;
        var y = rect.top + _randFloat(0.15, 0.85) * rect.height;
        return { x: x, y: y, clientX: x, clientY: y };
      }
    } catch(e) {}
    return { x: 0, y: 0, clientX: 0, clientY: 0 };
  }

  // Fire a single event with try/catch safety
  function _fire(el, evt) {
    try { el.dispatchEvent(evt); } catch(e) {}
  }

  // \u2500\u2500 humanTap: full humanized tap sequence on an element \u2500\u2500
  // Usage: humanTap(element) \u2014 async, returns Promise
  // Usage: humanTap(element, callback) \u2014 callback-based
  function humanTap(el, cb) {
    if (!el) { if (cb) cb(false); return Promise.resolve(false); }
    if (probeLocked()) { L('PROBE LOCK: random NIE booking page \u2014 tap roka', '#ff0000'); if (cb) cb(false); return Promise.resolve(false); }     // v2.28.9

    var pt = _tapPoint(el);
    var touchId = _randInt(1000, 9999);

    // Random micro-delays to simulate human finger timing
    var d_over    = _randInt(20, 80);    // hover before tap
    var d_move    = _randInt(10, 50);    // mousemove
    var d_touch   = _randInt(30, 90);    // touchstart to touchend (finger contact duration)
    var d_down    = _randInt(5, 25);     // mousedown to mouseup
    var d_click   = _randInt(5, 15);     // mouseup to click

    function _evt(type, ctor, extra) {
      try {
        var opts = { bubbles: true, cancelable: true, view: window, clientX: pt.clientX, clientY: pt.clientY, screenX: pt.x, screenY: pt.y };
        if (extra) { for (var k in extra) { opts[k] = extra[k]; } }
        if (ctor === 'TouchEvent') {
          var t = new Touch({ identifier: touchId, target: el, clientX: pt.clientX, clientY: pt.clientY, screenX: pt.x, screenY: pt.y, radiusX: _randFloat(5, 12), radiusY: _randFloat(5, 12), force: _randFloat(0.3, 0.8) });
          opts.touches = (type === 'touchend' || type === 'touchcancel') ? [] : [t];
          opts.targetTouches = (type === 'touchend' || type === 'touchcancel') ? [] : [t];
          opts.changedTouches = [t];
          return new TouchEvent(type, opts);
        } else if (ctor === 'PointerEvent') {
          return new PointerEvent(type, opts);
        } else if (ctor === 'MouseEvent') {
          return new MouseEvent(type, opts);
        }
      } catch(e) {}
      return null;
    }

    // Also set :hover style (some sites check hover state)
    try { el.style.cursor = 'pointer'; } catch(e) {}

    // Step 1: pointerover + mouseover (finger approaching screen)
    _fire(el, _evt('pointerover', 'PointerEvent'));
    _fire(el, _evt('mouseover', 'MouseEvent'));

    setTimeout(function() {
      // Step 2: pointermove + mousemove (finger hovering over target)
      _fire(el, _evt('pointermove', 'PointerEvent'));
      _fire(el, _evt('mousemove', 'MouseEvent'));

      setTimeout(function() {
        // Step 3: touchstart (finger touches screen)
        _fire(el, _evt('touchstart', 'TouchEvent'));
        // Step 4: pointerdown + mousedown (finger press)
        _fire(el, _evt('pointerdown', 'PointerEvent'));
        _fire(el, _evt('mousedown', 'MouseEvent'));

        setTimeout(function() {
          // Step 5: touchend (finger lifts off screen)
          _fire(el, _evt('touchend', 'TouchEvent'));
          // Step 6: pointerup + mouseup (finger release)
          _fire(el, _evt('pointerup', 'PointerEvent'));
          _fire(el, _evt('mouseup', 'MouseEvent'));

          setTimeout(function() {
            // Step 7: click (final synthetic click)
            _fire(el, _evt('click', 'MouseEvent'));
            // Also try native click() as fallback
            try { el.click(); } catch(e) {}
            // jQuery trigger fallback (some sites use jQuery event handlers)
            try { if (window.jQuery) window.jQuery(el).trigger('click'); } catch(e) {}

            if (cb) cb(true);
          }, d_click);
        }, d_down);
      }, d_touch);
    }, d_over + d_move);

    return new Promise(function(resolve) {
      // Resolve after full sequence (~total time)
      var total = d_over + d_move + d_touch + d_down + d_click + 50;
      setTimeout(function() { resolve(true); }, total);
    });
  }

  // \u2500\u2500 humanTapSync: synchronous version (for places that need immediate click) \u2500\u2500
  // Fires touch+mouse+click events synchronously (no delays), but still includes
  // full event sequence for server-side humanization detection.
  // opts.once = true \u2192 fire the pointer/mouse/touch sequence but only ONE click
  // (native el.click()); skips the extra dispatched 'click' + jQuery trigger so a
  // slot's handler can never run 2-3x (= multiple reserve popups).
  function humanTapSync(el, opts) {
    if (!el) return false;
    if (probeLocked()) { L('PROBE LOCK: random NIE booking page \u2014 tap roka', '#ff0000'); return false; }     // v2.28.9
    var _once = !!(opts && opts.once);

    var pt = _tapPoint(el);
    var touchId = _randInt(1000, 9999);

    function _evt(type, ctor) {
      try {
        var opts = { bubbles: true, cancelable: true, view: window, clientX: pt.clientX, clientY: pt.clientY, screenX: pt.x, screenY: pt.y };
        if (ctor === 'TouchEvent') {
          var t = new Touch({ identifier: touchId, target: el, clientX: pt.clientX, clientY: pt.clientY, screenX: pt.x, screenY: pt.y, radiusX: _randFloat(5, 12), radiusY: _randFloat(5, 12), force: _randFloat(0.3, 0.8) });
          opts.touches = (type === 'touchend' || type === 'touchcancel') ? [] : [t];
          opts.targetTouches = (type === 'touchend' || type === 'touchcancel') ? [] : [t];
          opts.changedTouches = [t];
          return new TouchEvent(type, opts);
        } else if (ctor === 'PointerEvent') {
          return new PointerEvent(type, opts);
        } else {
          return new MouseEvent(type, opts);
        }
      } catch(e) {}
      return null;
    }

    function _f(e) { try { el.dispatchEvent(e); } catch(ex) {} }

    // Full sequence but synchronous (no setTimeout delays)
    _f(_evt('pointerover', 'PointerEvent'));
    _f(_evt('mouseover', 'MouseEvent'));
    _f(_evt('pointermove', 'PointerEvent'));
    _f(_evt('mousemove', 'MouseEvent'));
    _f(_evt('touchstart', 'TouchEvent'));
    _f(_evt('pointerdown', 'PointerEvent'));
    _f(_evt('mousedown', 'MouseEvent'));
    _f(_evt('touchend', 'TouchEvent'));
    _f(_evt('pointerup', 'PointerEvent'));
    _f(_evt('mouseup', 'MouseEvent'));
    if (_once) {
      try { el.click(); } catch(e) {}   // exactly ONE click
      return true;
    }
    _f(_evt('click', 'MouseEvent'));
    try { el.click(); } catch(e) {}
    try { if (window.jQuery) window.jQuery(el).trigger('click'); } catch(e) {}

    return true;
  }

  // \u2500\u2500 fahad_dateStrToNum: "DD/MM/YYYY" \u2192 YYYYMMDD number for range comparison \u2500\u2500
  function fahad_dateStrToNum(ds) {
    if (!ds) return 0;
    var p = String(ds).split('/');
    if (p.length !== 3) return 0;
    return parseInt(p[2],10)*10000 + parseInt(p[1],10)*100 + parseInt(p[0],10);
  }

  // \u2500\u2500\u2500 clearNonSessionCookies: wipe tracking/WAF cookies, keep session alive \u2500\u2500
  // Fired after each major checkpoint (Provincia, Tramite, Entrar, NIE, Solicitar Cita).
  // Does NOT reload or navigate \u2014 bot's normal flow continues immediately after.
  function clearNonSessionCookies(label) {
    try {
      chrome.runtime.sendMessage({ type: 'CLEAR_NONSESSION_COOKIES' }, function(resp) {
        if (resp && resp.ok) {
          L('Cookies cleared (' + label + '): ' + resp.cleared + ' removed, ' + resp.kept + ' kept (session)', '#888888');
        }
      });
    } catch(e) {}
  }

  // \u2500\u2500\u2500 setV: React/Angular-safe input setter \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // FIX: Do NOT dispatch 'blur' on email inputs \u2014 causes setSelectionRange crash
  function setV(el, val) {
    if (!el || val == null) return false;
    if (probeLocked()) return false;     // v2.28.9: random NIE se koi field nahi bharega
    // Never try to fill hidden inputs \u2014 causes setSelectionRange crash
    if ((el.type || '').toLowerCase() === 'hidden') return false;
    try {
      var d = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
      if (d) d.set.call(el, val); else el.value = val;
    } catch(e) { el.value = val; }
    var isEmail = (el.type || '').toLowerCase() === 'email';
    var events = isEmail ? ['input','change'] : ['input','change','blur'];
    events.forEach(function(ev){
      try { el.dispatchEvent(new Event(ev, {bubbles:true})); } catch(e){}
    });
    try { if (window.jQuery) window.jQuery(el).trigger('change'); } catch(e){}
    return true;
  }

  // \u2500\u2500\u2500 setSelectValue: React/Angular-safe select setter \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function setSelectValue(sel, index) {
    if (probeLocked()) return;           // v2.28.9: random NIE se koi option select nahi hoga
    try {
      var d = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value');
      if (d) d.set.call(sel, sel.options[index].value);
      else sel.value = sel.options[index].value;
    } catch(e) { sel.selectedIndex = index; }
    sel.selectedIndex = index;
    ['input','change'].forEach(function(ev){
      sel.dispatchEvent(new Event(ev, {bubbles:true}));
    });
    try { if (window.jQuery) window.jQuery(sel).trigger('change'); } catch(e){}
  }

  // \u2500\u2500\u2500 selByTxt \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function selByTxt(sel, txt) {
    if (!sel || !txt) return false;
    var t = txt.toLowerCase().trim();
    // Pass 1: exact includes match
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].text.toLowerCase().includes(t)) {
        setSelectValue(sel, i);
        L('SELECT ok: "' + sel.options[i].text + '"', '#00cc66');
        return true;
      }
    }
    // Pass 2: all significant words must appear in option text
    // e.g. "Alicante Mira 6" -> "CNP Alicante, Calle Mira el Sol, 6"
    var words = t.split(/\s+/).filter(function(w){ return w.length > 1; });
    if (words.length > 1) {
      for (var j = 0; j < sel.options.length; j++) {
        var optT = sel.options[j].text.toLowerCase();
        var allMatch = words.every(function(w){ return optT.includes(w); });
        if (allMatch) {
          setSelectValue(sel, j);
          L('SELECT word-match ok: "' + sel.options[j].text + '"', '#00cc66');
          return true;
        }
      }
    }
    return false;
  }

  // \u2500\u2500\u2500 selOficinaStrict: v91 FIX (Issue 2) \u2014 STRICT oficina matching \u2500\u2500\u2500
  // Unlike selByTxt (which uses loose includes() and picks FIRST partial match),
  // this function requires the user's oficina name to match as precisely as possible:
  //   Pass 1: EXACT match (case-insensitive, trimmed)
  //   Pass 2: Option text contains the FULL user input as substring (user input is part of option)
  //   Pass 3: All significant words from user input must appear in option text
  // NEVER picks an option that merely shares a few characters with user input.
  function selOficinaStrict(sel, txt) {
    if (!sel || !txt) return false;
    var t = txt.toLowerCase().trim();
    var words = t.split(/\s+/).filter(function(w){ return w.length > 1; });
    // Pass 1: exact match
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].text.toLowerCase().trim() === t) {
        setSelectValue(sel, i);
        L('STRICT SELECT exact: "' + sel.options[i].text + '"', '#00cc66');
        return true;
      }
    }
    // Pass 2: option text contains the FULL user input as substring
    if (t.length > 3) {
      for (var k = 0; k < sel.options.length; k++) {
        var ot2 = sel.options[k].text.toLowerCase().trim();
        if (ot2.includes(t)) {
          setSelectValue(sel, k);
          L('STRICT SELECT substring: "' + sel.options[k].text + '"', '#00cc66');
          return true;
        }
      }
    }
    // Pass 3: all significant words must appear in option text
    if (words.length > 1) {
      for (var j = 0; j < sel.options.length; j++) {
        var optT = sel.options[j].text.toLowerCase();
        var allMatch = words.every(function(w){ return optT.includes(w); });
        if (allMatch) {
          setSelectValue(sel, j);
          L('STRICT SELECT word-match: "' + sel.options[j].text + '"', '#00cc66');
          return true;
        }
      }
    }
    return false;
  }

  // \u2500\u2500\u2500 selOficinaMulti: v95 FIX \u2014 MULTI-OFICINA "any one" matching \u2500\u2500\u2500
  // User can type several oficina names in one field (e.g. "Igualada Manresa vilafranca").
  // Behaviour:
  //   1) Try the whole string as ONE oficina name via selOficinaStrict (unchanged old behaviour \u2014
  //      exact match / full-substring match / all-words-in-one-option match).
  //   2) If that fails, split on common list delimiters (comma, semicolon, slash, pipe, " y ", " o ",
  //      " or ", newline). If that gives 2+ candidates, try each candidate (in the order typed) with
  //      selOficinaStrict and select the FIRST one that exists in the dropdown.
  //   3) If still nothing (no delimiter was typed, just spaces \u2014 e.g. the screenshot case), split on
  //      whitespace and try each single word/token as its own candidate oficina name, again picking
  //      the first that exists.
  // This means: whichever of the typed oficinas actually appears in the dropdown gets selected \u2014
  // no need to reload waiting for one specific office when any of the listed ones will do.
  function selOficinaMulti(sel, txt) {
    if (!sel || !txt) return false;
    // Pass A: whole string as a single oficina (preserves old exact/strict behaviour)
    if (selOficinaStrict(sel, txt)) return true;

    // Pass B: split on explicit list delimiters
    var delimRe = /\s*(?:,|;|\/|\||\by\b|\bo\b|\bor\b|\n)\s*/i;
    var candidates = txt.split(delimRe).map(function(s){ return s.trim(); }).filter(Boolean);
    if (candidates.length > 1) {
      for (var i = 0; i < candidates.length; i++) {
        if (selOficinaStrict(sel, candidates[i])) {
          L('MULTI-OFICINA: matched "' + candidates[i] + '" from list "' + txt + '"', '#00cc66');
          return true;
        }
      }
    }

    // Pass C: no delimiter typed \u2014 fall back to trying each whitespace-separated token on its own
    var tokens = txt.split(/\s+/).map(function(s){ return s.trim(); }).filter(function(s){ return s.length > 1; });
    if (tokens.length > 1) {
      for (var j = 0; j < tokens.length; j++) {
        if (selOficinaStrict(sel, tokens[j])) {
          L('MULTI-OFICINA: matched token "' + tokens[j] + '" from "' + txt + '"', '#00cc66');
          return true;
        }
      }
    }
    return false;
  }

  // \u2500\u2500\u2500 clickRadioByText \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function clickRadioByText(txt, scope) {
    if (!txt) return false;
    var t = txt.toLowerCase().trim();
    var radios = Array.from((scope||document).querySelectorAll('input[type=radio]'));
    for (var i = 0; i < radios.length; i++) {
      var lbl = document.querySelector('label[for="'+radios[i].id+'"]')
        || radios[i].closest('label')
        || radios[i].parentElement
        || radios[i].closest('li')
        || radios[i].closest('div');
      var lt = (lbl ? lbl.textContent : '').toLowerCase().trim();
      if (lt.includes(t)) {
        radios[i].checked = true;
        radios[i].dispatchEvent(new Event('change', {bubbles:true}));
        humanTapSync(radios[i]);
        if (lbl) humanTapSync(lbl);
        L('RADIO ok: "' + lt.substring(0,60) + '"', '#00ff88');
        return true;
      }
    }
    return false;
  }

  // \u2500\u2500\u2500 clickByText \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function clickByText(txt, scope) {
    if (!txt) return false;
    var t = txt.toLowerCase().trim();
    var els = Array.from((scope||document).querySelectorAll(
      'button,input[type=button],input[type=submit],a,div,span,li,td,label,p'
    ));
    for (var i = 0; i < els.length; i++) {
      var et = (els[i].value || els[i].textContent || els[i].title || '').toLowerCase().trim();
      if (et.includes(t) && et.length < 300) {
        L('CLICK ok: "' + et.substring(0,60) + '"', '#00ff88');
        humanTapSync(els[i]);
        /* humanTapSync already fired full event sequence */
        return true;
      }
    }
    return false;
  }

  // \u2500\u2500\u2500 clickKw \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function clickKw(kws, delay) {
    return S(delay||0).then(function() {
      var all = Array.from(document.querySelectorAll(
        'button,input[type=button],input[type=submit],a,div[onclick],span[onclick]'
      ));
      for (var i = 0; i < all.length; i++) {
        var t = (all[i].value || all[i].textContent || all[i].title || '').toLowerCase().trim();
        for (var j = 0; j < kws.length; j++) {
          if (t.includes(kws[j].toLowerCase())) {
            L('KW-CLICK: "' + t.substring(0,50) + '"', '#00ff88');
            humanTapSync(all[i]);
            return true;
          }
        }
      }
      return false;
    });
  }

  // \u2500\u2500\u2500 showBanner \u2014 only shows critical messages, hides routine working status \u2500\u2500
  var BANNER_SILENT_PATTERNS = [
    'Sin citas. Reintento', 'Seleccionando provincia', 'Auto-click Entrar',
    'Bot cargado pero NO activo', 'esperando p\u00e1gina real', 'TSPD gateway',
    'Sesi\u00f3n caducada \u2014 reiniciando',
    'Captcha resuelto', 'Watching for', 'LIBRE ahora', 'Sin LIBRE',
    'Confirmando cita',
  ];
  function showBanner(msg, color) {
    // Suppress ALL banners on confirmation page \u2014 keeps printed document clean
    var _path = window.location.pathname || '';
    if (_path.includes('acVerificarCita') || _path.includes('acConfirmar') ||
        (document.body && (document.body.textContent||'').toLowerCase().includes('cita confirmada'))) {
      return;
    }
    // Suppress routine working-page notifications
    for (var _i=0; _i<BANNER_SILENT_PATTERNS.length; _i++) {
      if (msg.indexOf(BANNER_SILENT_PATTERNS[_i]) !== -1) return;
    }
    var id = '__cv9b__';
    var old = document.getElementById(id); if (old) old.remove();
    var b = document.createElement('div');
    b.id = id;
    b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:999999;background:'
      + (color || 'linear-gradient(135deg,#9900cc,#4400ff)')
      + ';color:#fff;font-family:sans-serif;font-size:13px;font-weight:700;'
      + 'padding:12px 16px;text-align:center;box-shadow:0 2px 12px rgba(0,0,0,.5);cursor:pointer;';
    b.textContent = msg;
    b.onclick = function(){ b.remove(); };
    document.body.appendChild(b);
    setTimeout(function(){ if(b.parentNode) b.remove(); }, 20000);
  }

  // \u2500\u2500\u2500 findInputAfterLabel \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function findInputAfterLabel(labelText) {
    var labels = Array.from(document.querySelectorAll('label,div,span,p'));
    for (var i = 0; i < labels.length; i++) {
      if (labels[i].textContent.trim().toLowerCase().includes(labelText.toLowerCase())) {
        var forId = labels[i].getAttribute('for');
        if (forId) return document.getElementById(forId);
        var next = labels[i].nextElementSibling;
        while (next) {
          if (next.tagName === 'INPUT') return next;
          var inp = next.querySelector('input');
          if (inp) return inp;
          next = next.nextElementSibling;
        }
      }
    }
    return null;
  }

  function findSelectAfterLabel(labelText) {
    var labels = Array.from(document.querySelectorAll('label,div,span,p'));
    for (var i = 0; i < labels.length; i++) {
      if (labels[i].textContent.trim().toLowerCase().includes(labelText.toLowerCase())) {
        var forId = labels[i].getAttribute('for');
        if (forId) { var el = document.getElementById(forId); if (el && el.tagName==='SELECT') return el; }
        var next = labels[i].nextElementSibling;
        while (next) {
          if (next.tagName === 'SELECT') return next;
          var sel = next.querySelector('select');
          if (sel) return sel;
          next = next.nextElementSibling;
        }
      }
    }
    return null;
  }

  // \u2500\u2500\u2500 Click LIBRE slot \u2014 FAHAD range logic (v31.1 FIX: strict single-click locks) \u2500\u2500\u2500
  var __LIBRE_RUNNING__ = false;   // global: only one clickLibreAndConfirm() at a time
  var __LIBRE_CLICKED__ = false;   // global: only ONE libre ever clicked per page load
  var __SIGUIENTE_SENT__ = false;  // global: only ONE Siguiente per page load
  var __CITA_FOUND_SENT__ = false; // global: only ONE CITA_FOUND per page load
  var __SI_BANNER_SHOWN__ = false;  // global: only ONE SI banner per page load
  var __SIG_STEP7_SENT__ = false;   // guard: only ONE Siguiente click on step7 (cita) page
  var __SIG_STEP8_SENT__ = false;   // guard: only ONE Siguiente click on step8 (tel/email) page
  var __SIG_STEP9_SENT__ = false;   // guard: only ONE Siguiente click on step9 (date) page
  var __ACEP_STEP1_SENT__ = false;  // guard: only ONE Aceptar on step1 (Provincia)
  var __ACEP_STEP2_SENT__ = false;  // guard: only ONE Aceptar on step2 (Tramite)
  var __ACEP_STEP3_SENT__ = false;  // guard: only ONE Aceptar on step3 (acInfo/Entrar)
  var __oficina2AppliedSelects__ = new WeakMap(); // guard: same as oficina-selector's appliedSelects \u2014
  // keyed on the actual <select> DOM node (not a page-load boolean). A same node keeping the
  // applied value is skipped; a NEW node (page re-render, real revisit) is treated as unapplied again.
  window.__STEP6_SENT__      = false;  // guard: only ONE Solicitar Cita click per page load
  window.__NO_CITA_LOOP__    = false;  // guard: only ONE no-cita reload loop running
  window.__OFIC_RELOAD_LOCK__ = false; // guard: only ONE oficina reload scheduled per page

  // \u2500\u2500 isStep7Page: true ONLY on acCitar/acOfertarCita URL path \u2500\u2500
  // Strict path-only check \u2014 body text caused false positives on step8 (tel/email) page
  function isStep7Page() {
    var path = window.location.pathname || '';
    return path.includes('acCitar') || path.includes('acOfertarCita');
  }

  // \u2500\u2500 CALENDAR DATE CLICK \u2014 clicks a day in the calendar within date range \u2500\u2500\u2500\u2500\u2500\u2500
  // Called when page shows "Selecciona una de las siguientes citas disponibles"
  // with a calendar (day numbers), NOT yet the LIBRE/OCUPADO table.
  // Flow: click a day in range \u2192 page reloads \u2192 LIBRE table appears \u2192 clickLibreAndConfirm()
  var __CALENDAR_CLICKED__ = false;

  function clickCalendarDateInRange(overrideRs, overrideRe) {
    if (probeLocked()) return false;     // v2.28.9: random NIE
    if (__CALENDAR_CLICKED__) { L('CALENDAR: already clicked -- skip', '#888888'); return false; }

    var c = C();
    var rs = overrideRs || c.s4_start || '';
    var re = overrideRe || c.s4_end   || '';

    var MONTH_MAP = {
      'enero':1,'febrero':2,'marzo':3,'abril':4,'mayo':5,'junio':6,
      'julio':7,'agosto':8,'septiembre':9,'octubre':10,'noviembre':11,'diciembre':12,
      'january':1,'february':2,'march':3,'april':4,'may':5,'june':6,
      'july':7,'august':8,'september':9,'october':10,'november':11,'december':12
    };

    // Step 1: Read month/year from jQuery UI datepicker
    // <span class="ui-datepicker-month">Mayo</span> <span class="ui-datepicker-year">2026</span>
    var calMonth = 0, calYear = 0;
    var monthEl = document.querySelector('.ui-datepicker-month');
    var yearEl  = document.querySelector('.ui-datepicker-year');
    if (monthEl && yearEl) {
      calMonth = MONTH_MAP[monthEl.textContent.trim().toLowerCase()] || 0;
      calYear  = parseInt(yearEl.textContent.trim(), 10) || 0;
      L('CALENDAR(jqUI): month=' + calMonth + ' year=' + calYear, '#00aaff');
    }
    // Fallback: scan for "MonthName YYYY" text
    if (!calMonth || !calYear) {
      var allEls2 = Array.from(document.querySelectorAll('div,span,th,td,strong,b'));
      for (var ei = 0; ei < allEls2.length; ei++) {
        var et = allEls2[ei].textContent.trim();
        if (et.length > 20) continue;
        var wds = et.toLowerCase().split(/\s+/);
        if (wds.length === 2 && MONTH_MAP[wds[0]] && /^\d{4}$/.test(wds[1])) {
          calMonth = MONTH_MAP[wds[0]]; calYear = parseInt(wds[1],10); break;
        }
      }
      L('CALENDAR(scan): month=' + calMonth + ' year=' + calYear, '#00aaff');
    }
    if (!calMonth || !calYear) {
      var now0 = new Date(); calMonth = now0.getMonth()+1; calYear = now0.getFullYear();
      L('CALENDAR(default): month=' + calMonth + ' year=' + calYear, '#ff8800');
    }

    // Step 2: Parse date range
    function parseDN(ds) {
      if (!ds) return 0;
      var p = String(ds).split('/');
      if (p.length !== 3) return 0;
      return parseInt(p[2],10)*10000 + parseInt(p[1],10)*100 + parseInt(p[0],10);
    }
    var rangeStartN = parseDN(rs);
    var rangeEndN   = parseDN(re);
    var useRange    = !!(rangeStartN && rangeEndN);

    // v79: STRICT RANGE ONLY \u2014 no range configured \u2192 do NOT click any date,
    // just wait. (Previously fell back to the nearest future date, which
    // caused the bot to proceed even when the person hadn't set a range yet.)
    if (!useRange) {
      L('CALENDAR: No date range configured \u2014 bot will NOT click any date. Add date range in panel first.', '#ff8800');
      showBanner('\u26a0\ufe0f Date range set nahi \u2014 panel mein date range add karo, bot wait kar raha hai.', 'linear-gradient(135deg,#884400,#442200)');
      return false;
    }

    // Step 3: Get clickable day cells from jQuery UI datepicker
    // Structure: <td><a class="ui-state-default">7</a></td>
    // Disabled:  <td class="ui-datepicker-unselectable ui-state-disabled"><span>9</span></td>
    var dpDiv = document.querySelector('#ui-datepicker-div, .ui-datepicker');
    var root  = dpDiv || document;
    var dayCells = [];

    // PRIMARY: <a class="ui-state-default"> in non-disabled <td>
    var anchors = Array.from(root.querySelectorAll('a.ui-state-default'));
    L('CALENDAR: ui-state-default anchors=' + anchors.length, '#00aaff');
    if (anchors.length > 0) {
      anchors.forEach(function(a) {
        var n = parseInt(a.textContent.trim(), 10);
        if (isNaN(n) || n < 1 || n > 31) return;
        if (a.offsetParent === null) return;
        var td = a.parentElement;
        if (!td) return;
        var tdCls = (td.className || '').toLowerCase();
        if (tdCls.includes('unselectable') || tdCls.includes('disabled')) return;
        dayCells.push(a);
      });
    }

    // FALLBACK: scan <td> elements
    if (dayCells.length === 0) {
      L('CALENDAR: fallback td scan', '#ff8800');
      Array.from(root.querySelectorAll('td')).forEach(function(td) {
        var tdCls = (td.className || '').toLowerCase();
        if (tdCls.includes('unselectable') || tdCls.includes('disabled') ||
            tdCls.includes('week-col') || tdCls.includes('week_col')) return;
        var a = td.querySelector('a');
        var target = a || td;
        var txt = target.textContent.trim();
        var n = parseInt(txt, 10);
        if (isNaN(n) || n < 1 || n > 31 || String(n) !== txt) return;
        if (target.offsetParent === null) return;
        dayCells.push(target);
      });
    }

    L('CALENDAR: valid cells=' + dayCells.length, '#00aaff');
    if (dayCells.length === 0) { L('CALENDAR: no cells found', '#ff4444'); return false; }

    // Step 4: Pick best cell (earliest in range)
    var bestCell = null, bestKey = Infinity;
    var now1 = new Date();
    var todayKey = now1.getFullYear()*10000 + (now1.getMonth()+1)*100 + now1.getDate();

    for (var ci = 0; ci < dayCells.length; ci++) {
      var dn = parseInt(dayCells[ci].textContent.trim(), 10);
      var ck = calYear*10000 + calMonth*100 + dn;
      if (ck < rangeStartN || ck > rangeEndN) continue;
      if (ck < bestKey) { bestKey = ck; bestCell = dayCells[ci]; }
    }
    // v79: no fallback \u2014 if no day in range is visible on this month, wait
    // (do NOT select an out-of-range date just to "make progress").
    if (!bestCell) {
      L('CALENDAR: no day in range ' + rs + '-' + re + ' on this month \u2014 waiting', '#ff8800');

      // v99: if the range extends beyond the month currently shown, click the
      // datepicker's "next month" (Siguiente) arrow so the following poll can
      // check that month too. Throttled + capped so it can't loop forever.
      var curYM = calYear * 100 + calMonth;
      var endYM = parseInt(re.split('/')[2], 10) * 100 + parseInt(re.split('/')[1], 10);
      if (curYM < endYM) {
        var nowTs = Date.now();
        window.__CAL_NEXT_TRIES__ = window.__CAL_NEXT_TRIES__ || 0;
        window.__CAL_NEXT_LAST_TS__ = window.__CAL_NEXT_LAST_TS__ || 0;
        if (window.__CAL_NEXT_TRIES__ < 12 && (nowTs - window.__CAL_NEXT_LAST_TS__) > 2500) {
          var nextArrow = root.querySelector(
            'a.ui-datepicker-next, .ui-datepicker-next a, [data-handler="next"], a[title="Siguiente"], a[title="Next"]'
          );
          if (nextArrow) {
            var arrowCls = (nextArrow.className || '').toLowerCase();
            var parentCls = (nextArrow.parentElement ? (nextArrow.parentElement.className || '') : '').toLowerCase();
            if (arrowCls.includes('ui-state-disabled') || parentCls.includes('ui-state-disabled')) {
              L('CALENDAR: next-month arrow is disabled \u2014 no later months available', '#ff8800');
            } else {
              window.__CAL_NEXT_TRIES__++;
              window.__CAL_NEXT_LAST_TS__ = nowTs;
              L('CALENDAR: no dates this month \u2014 clicking next-month arrow (' + window.__CAL_NEXT_TRIES__ + '/12)', '#00aaff');
              showBanner('\u27a1\ufe0f Is mahine mein date nahi \u2014 agla mahina check ho raha hai...', 'linear-gradient(135deg,#004466,#002233)');
              try { humanTapSync(nextArrow); } catch (e) {}
              try { if (window.jQuery) window.jQuery(nextArrow).trigger('click'); } catch (e) {}
            }
          } else {
            L('CALENDAR: next-month arrow not found on page', '#ff4444');
          }
        }
      }
      return false;
    }

    // Step 5: Click the <a> tag \u2014 jQuery UI listens on <a>
    __CALENDAR_CLICKED__ = true;
    var dn5 = parseInt(bestCell.textContent.trim(), 10);
    var lbl = String(dn5).padStart(2,'0')+'/'+String(calMonth).padStart(2,'0')+'/'+calYear;
    L('CALENDAR: Clicking day ' + lbl, '#00ff88');
    showBanner('\uD83D\uDCC5 Seleccionando fecha: ' + lbl, 'linear-gradient(135deg,#004400,#002200)');

    humanTapSync(bestCell);
    /* humanTapSync already fired full touch+pointer+mouse+click sequence */
    try { if (window.jQuery) window.jQuery(bestCell).trigger('click'); } catch(e) {}
    // Also fire on parent <td> -- jQuery UI sometimes binds there too
    try {
      var ptd = (bestCell.tagName === 'A') ? bestCell.parentElement : null;
      if (ptd && ptd.tagName === 'TD') {
        humanTapSync(ptd);
        /* humanTapSync already fired */
        if (window.jQuery) window.jQuery(ptd).trigger('click');
      }
    } catch(e) {}

    // \u2500\u2500 v79: click "Buscar nuevas citas" once captcha (if any) is filled \u2500\u2500
    // Selecting the day alone isn't enough on this page \u2014 the search must be
    // explicitly re-run so the server reloads onto the newly picked date.
    runAfterCaptchaFilled(function() {
      var buscarBtn = findBuscarNuevasCitasBtn();
      if (buscarBtn) {
        L('CALENDAR: clicking "Buscar nuevas citas" for ' + lbl, '#00ff88');
        showBanner('\ud83d\udd0e "Buscar nuevas citas" \u2014 ' + lbl + ' ke liye search ho rahi hai...', 'linear-gradient(135deg,#004488,#002266)');
        try { humanTapSync(buscarBtn); } catch(e) {}
        try { if (window.jQuery) window.jQuery(buscarBtn).trigger('click'); } catch(e) {}
      } else {
        L('CALENDAR: "Buscar nuevas citas" button not found on this page \u2014 assuming auto-reload', '#ff8800');
      }
    }, 'CALENDAR-BUSCAR');

    return true;
  }

  function isCalendarPage() {
    // FIX v66: Check LIBRE/OCUPADO table FIRST \u2014 before ANY text match.
    // LIBRE table page always has "citas disponibles" text + month names in headers,
    // which caused false positive on the slot table page.
    var hasLibreTable = Array.from(document.querySelectorAll('td')).some(function(td) {
      var t = td.textContent.trim().toUpperCase();
      return t === 'LIBRE' || t === 'OCUPADO';
    });
    if (hasLibreTable) return false;  // slot table page \u2014 NOT a calendar

    // Also require jQuery UI datepicker to be present (most reliable signal)
    var dpAnchors = document.querySelectorAll('a.ui-state-default');
    if (dpAnchors.length > 0) {
      // Double-check: calendar text must also be present
      var bt = (document.body ? document.body.innerText : '').toLowerCase();
      var hasCalendarText = bt.includes('selecciona una de las siguientes citas') ||
                            bt.includes('seleccione una de las siguientes citas') ||
                            bt.includes('citas disponibles') ||
                            bt.includes('elija una de las siguientes citas');
      return hasCalendarText;
    }

    // Fallback: month header (MonthName YYYY) present \u2014 but NOT if it's just a date column header
    // FIX v66: Only match standalone month headers in div/span/strong, NOT td (date table columns)
    var MONTHS = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto',
                  'septiembre','octubre','noviembre','diciembre',
                  'january','february','march','april','may','june','july','august',
                  'september','october','november','december'];
    var headerEls = Array.from(document.querySelectorAll('div,span,strong,b,h1,h2,h3,p'));
    var hasMonthHeader = headerEls.some(function(el) {
      var t = el.textContent.trim();
      if (t.length > 20) return false;
      var wds = t.toLowerCase().split(/\s+/);
      return wds.length === 2 && MONTHS.indexOf(wds[0]) !== -1 && /^\d{4}$/.test(wds[1]);
    });
    if (!hasMonthHeader) return false;

    // Final check: calendar text must be present
    var bt2 = (document.body ? document.body.innerText : '').toLowerCase();
    return bt2.includes('selecciona una de las siguientes citas') ||
           bt2.includes('seleccione una de las siguientes citas') ||
           bt2.includes('citas disponibles') ||
           bt2.includes('elija una de las siguientes citas');
  }

  // \u2500\u2500 LIBRE/S\u00cd stop tracking (v65) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // Single attempt only \u2014 no retry. If the bot doesn't progress past this
  // page after the LIBRE+S\u00cd click, it stops completely (manual takeover).
  function stopBotLibreSiExhausted() {
    L('LIBRE/SI: did not progress \u2014 stopping bot, manual action required', '#ff4444');
    showBanner(
      '\ud83d\uded1 BOT DETENIDO \u2014 LIBRE/S\u00cd click ke baad bhi agay nahi gaya. Ab manually continue karein, ya popup se INICIAR dobara dabayein.',
      'linear-gradient(135deg,#cc0033,#880022)'
    );
    try { chrome.storage.local.set({ botStopped: true, botStoppedOficina: 'LIBRE/S\u00cd confirm \u2014 no progress', activeProfile: null }); } catch(e) {}
    try {
      var el = document.getElementById('__cita_cfg__');
      if (el) el.setAttribute('data-on', '0');
      window.__CITA_ON__ = false;
    } catch(e) {}
  }
  // \u2500\u2500 scheduleLibreSiWatchdog: after a LIBRE+S\u00cd attempt, confirm bot moved on \u2500\u2500
  // v94: Retry up to 10 times if captcha fails (was 1). After 10, stop bot.
  function scheduleLibreSiWatchdog() {
    var startPath = window.location.pathname;
    setTimeout(function() {
      if (!ON()) return; // already stopped
      if (window.location.pathname !== startPath) {
        L('LIBRE/SI: page advanced \u2014 success', '#00ff88');
        // Reset retry counter on success
        try { sessionStorage.removeItem('__LIBRE_SI_RETRY_COUNT__'); } catch(e) {}
        return;
      }
      // Page did not advance \u2014 check if LIBRE table still visible (server reloaded due to captcha fail)
      var hasLibreTable = Array.from(document.querySelectorAll('td')).some(function(td) {
        var t = td.textContent.trim().toUpperCase();
        return t === 'LIBRE' || t === 'OCUPADO';
      });
      var _retryCountKey = '__LIBRE_SI_RETRY_COUNT__';
      var _retryCount = parseInt(sessionStorage.getItem(_retryCountKey) || '0', 10);
      if (hasLibreTable && _retryCount < 10) {
        // Server reloaded LIBRE page (captcha fail) \u2014 retry (up to 10)
        _retryCount++;
        try { sessionStorage.setItem(_retryCountKey, String(_retryCount)); } catch(e) {}
        L('LIBRE/SI: server reloaded page (captcha fail?) \u2014 retrying LIBRE click (' + _retryCount + '/10)', '#ff8800');
        showBanner('\u26a0\ufe0f Captcha galat tha \u2014 LIBRE dobara click ho raha hai (' + _retryCount + '/10)...', '#884400');
        requeueLibreClick('watchdog: page did not advance', 1000); // closes open popup, random slot in range
      } else {
        // Already retried 10 times, or no LIBRE table \u2014 stop bot
        try { sessionStorage.removeItem(_retryCountKey); } catch(e) {}
        stopBotLibreSiExhausted();
      }
    }, 5000); // 2s S\u00cd-click wait + ~3s buffer for click + page navigation
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // LIBRE RETRY (v96) \u2014 random pick (from Auto LIBRE userscript) restricted
  // to the date range. First click = LAST date in range (original logic).
  // If that click is missed (S\u00cd not clicked yet) and the captcha image
  // CHANGES, LIBRE is clicked again at a RANDOM in-range slot.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var LIBRE_CFG = {
    AVOID_REPEAT : true,     // don't pick the same slot twice in a row
    AVOID_MS     : 12000,    // don't re-target a recently clicked slot for this long
    MAX_MISS_RETRIES : 10    // max captcha-change re-clicks per page load
  };
  var __libreClickedAt = new WeakMap();
  var __libreLastEl = null;

  function _libreRecentlyClicked(el) {
    var t = __libreClickedAt.get(el);
    return t !== undefined && (performance.now() - t) < LIBRE_CFG.AVOID_MS;
  }
  // items: [{el,date,time}] already filtered to the date range
  function _librePickRandom(items) {
    var pool = items;
    var fresh = items.filter(function(it) { return !_libreRecentlyClicked(it.el); });
    if (fresh.length) pool = fresh;
    if (LIBRE_CFG.AVOID_REPEAT && pool.length > 1) {
      var f2 = pool.filter(function(it) { return it.el !== __libreLastEl; });
      if (f2.length) pool = f2;
    }
    var pick = pool[Math.floor(Math.random() * pool.length)];
    __libreLastEl = pick.el;
    return pick;
  }

  // v101: ONE controlled way to re-click LIBRE after a miss. Closes any open
  // reserve popup (NO) first, cancels the old S\u00cd poller, enforces a cooldown so
  // watchdog + captcha-watcher can never both fire, then clicks ONE cell.
  function requeueLibreClick(reason, delayMs) {
    var now = Date.now();
    if (window.__LIBRE_REQUEUE_AT__ && now - window.__LIBRE_REQUEUE_AT__ < 1500) {
      L('LIBRE requeue skipped (cooldown) \u2014 ' + reason, '#888888');
      return false;
    }
    window.__LIBRE_REQUEUE_AT__ = now;
    window.__SI_POLL_GEN__ = (window.__SI_POLL_GEN__ || 0) + 1;      // cancel old S\u00cd poller
    window.__LIBRE_WATCH_GEN__ = (window.__LIBRE_WATCH_GEN__ || 0) + 1; // cancel old captcha watcher
    window.__LIBRE_RANDOM_NEXT__ = true;
    var noBtn = null;
    if (findSiButton()) {
      var cand = Array.from(document.querySelectorAll('button,input[type=button],input[type=submit],a,div[role=button],span[role=button]'));
      noBtn = cand.find(function(el) {
        var t = (el.value || el.textContent || '').trim().toUpperCase();
        return t === 'NO' && el.offsetParent !== null;
      }) || null;
    }
    if (noBtn) {
      L('LIBRE requeue (' + reason + '): closing open popup via NO first', '#ff8800');
      try { humanTapSync(noBtn, { once: true }); } catch (e) {}
    }
    setTimeout(function() {
      __LIBRE_RUNNING__ = false;
      __LIBRE_CLICKED__ = false;
      window.__LIBRE_RETRY_COUNT__ = 0;
      clickLibreAndConfirm();
    }, (noBtn ? 400 : 0) + (delayMs || 0));
    return true;
  }

  function _libreCaptchaSrc() {
    try {
      var img = document.querySelector('img[alt="captcha"]');
      return (img && img.src) ? img.src : null;
    } catch (e) { return null; }
  }

  // Watches the captcha image after a LIBRE click. If S\u00cd has not been clicked
  // yet and the captcha image changes (new captcha loaded = click was missed /
  // server refreshed), re-click LIBRE at a random slot inside the date range.
  function watchCaptchaChangeForLibreRetry() {
    var gen = window.__LIBRE_WATCH_GEN__ = (window.__LIBRE_WATCH_GEN__ || 0) + 1;
    var startPath = window.location.pathname;
    var baseline = _libreCaptchaSrc();
    var t0 = Date.now();
    var siClickedAtStart = !!__SI_BANNER_SHOWN__;
    (function tick() {
      if (gen !== window.__LIBRE_WATCH_GEN__) return;   // superseded
      if (!ON()) return;
      if (window.location.pathname !== startPath) return; // page advanced
      if (__SI_BANNER_SHOWN__ && !siClickedAtStart) return; // S\u00cd already clicked \u2014 watchdog handles the rest
      if (Date.now() - t0 > 30000) return;
      var now = _libreCaptchaSrc();
      if (now) {
        if (!baseline) {
          baseline = now; // first captcha seen after the click \u2014 not a "change"
        } else if (now !== baseline) {
          var n = (window.__LIBRE_MISS_RETRIES__ = (window.__LIBRE_MISS_RETRIES__ || 0) + 1);
          if (n > LIBRE_CFG.MAX_MISS_RETRIES) {
            L('LIBRE: captcha changed but max re-clicks reached (' + LIBRE_CFG.MAX_MISS_RETRIES + ')', '#ff4444');
            return;
          }
          L('LIBRE: captcha CHANGED before S\u00cd \u2014 click missed, re-clicking RANDOM in range (' + n + '/' + LIBRE_CFG.MAX_MISS_RETRIES + ')', '#ff8800');
          showBanner('\ud83d\udd01 Captcha change hua \u2014 LIBRE dobara (random, range ke andar) ' + n + '/' + LIBRE_CFG.MAX_MISS_RETRIES, '#884400');
          requeueLibreClick('captcha changed', 100);
          return;
        }
      }
      setTimeout(tick, 100);
    })();
  }

  function clickLibreAndConfirm() {
    if (!ON()) return; // bot stopped
    if (probeLocked()) return;     // v2.28.9: random NIE
    if (__LIBRE_RUNNING__) { L('LIBRE: already running \u2014 skip duplicate call', '#888888'); return; }
    if (__LIBRE_CLICKED__) { L('LIBRE: already clicked this page \u2014 skip', '#888888'); return; }
    __LIBRE_RUNNING__ = true;
    // Safety: auto-reset LIBRE_RUNNING after 8s in case it gets stuck
    setTimeout(function() {
      if (__LIBRE_RUNNING__ && !__LIBRE_CLICKED__) {
        L('LIBRE: safety reset \u2014 was stuck for 8s', '#ff8800');
        __LIBRE_RUNNING__ = false;
      }
    }, 8000);
    L('Looking for LIBRE slot...', '#00aaff');

    var c = C();
    var rs = c.s4_start || '';
    var re = c.s4_end   || '';
    var useRange    = !!(rs && re);
    var rangeStartN = fahad_dateStrToNum(rs);
    var rangeEndN   = fahad_dateStrToNum(re);
    var MAX_LIBRE_CLICKS = 1; // v90: single LIBRE slot only \u2014 clicked immediately

    // \u2500\u2500 getAllLibre \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
    // FIX v57: Removed offsetParent checks \u2014 LIBRE cells below scroll fold
    // have offsetParent=null but are perfectly clickable (scrollIntoView handles it)
    function getAllLibre(ignoreClicked) {
      var results = [];
      // Method 1: Table column-based \u2014 scan ALL rows including scroll-hidden
      var tables = document.querySelectorAll('table');
      for (var ti = 0; ti < tables.length; ti++) {
        var rows = Array.from(tables[ti].querySelectorAll('tr'));
        if (rows.length < 2) continue;
        // Find header row with dates
        var headerCells = [];
        for (var ri = 0; ri < rows.length; ri++) {
          var cells = Array.from(rows[ri].querySelectorAll('td, th'));
          if (cells.some(function(cc){ return /\d{2}\/\d{2}\/\d{4}/.test(cc.textContent.trim()); })) {
            headerCells = cells; break;
          }
        }
        var colMap = {};
        headerCells.forEach(function(cell, idx) {
          var m = cell.textContent.trim().match(/\d{2}\/\d{2}\/\d{4}/);
          if (m) colMap[idx] = m[0];
        });
        rows.forEach(function(row) {
          var cells = Array.from(row.querySelectorAll('td, th'));
          // Row's time label (e.g. "09:30") \u2014 usually the first cell of the row
          var rowTime = null;
          for (var tc = 0; tc < cells.length; tc++) {
            var tm = cells[tc].textContent.trim().match(/^(\d{2}:\d{2})$/);
            if (tm) { rowTime = tm[1]; break; }
          }
          cells.forEach(function(cell, idx) {
            if (cell.textContent.trim().toUpperCase() === 'LIBRE' &&
                (ignoreClicked || cell.dataset.libreClicked !== 'true')) {
              var resolvedDate = colMap[idx] || null;
              if (!resolvedDate) {
                for (var bi = idx; bi >= 0; bi--) {
                  if (colMap[bi]) { resolvedDate = colMap[bi]; break; }
                }
              }
              results.push({ el: cell, date: resolvedDate, time: rowTime });
            }
          });
        });
      }
      // Method 2: Generic fallback (no offsetParent check)
      if (results.length === 0) {
        var all2 = document.querySelectorAll('td, a, button, span, div');
        for (var ai = 0; ai < all2.length; ai++) {
          var el2 = all2[ai];
          if (el2.textContent.trim().toUpperCase() === 'LIBRE' &&
              (ignoreClicked || el2.dataset.libreClicked !== 'true')) {
            results.push({ el: el2, date: null, time: null });
          }
        }
      }
      // FIX: apply time-of-day preference filter (panel toggles) first \u2014
      // if a window is enabled, only keep slots whose row-time falls inside
      // it (unknown time = excluded when a window is active, since we can't
      // verify it). If nothing survives, return empty so the caller waits/
      // retries rather than picking an out-of-window slot.
      var prefsActive = timePrefsOn();
      if (prefsActive.morning || prefsActive.evening || prefsActive.night) {
        results = results.filter(function(r) { return timeMatchesPref(r.time); });
        if (results.length === 0) return results;
      }
      // FIX: prefer the LAST (latest) date column instead of whatever slot
      // happened to be found first in table-scan order. Group by date, find
      // the max date, and reorder so a slot from that column comes first \u2014
      // any slot within that last column is fine ("koi bhi").
      var withDate = results.filter(function(r) { return !!r.date; });
      if (withDate.length) {
        var maxN = -1;
        withDate.forEach(function(r) {
          var n = fahad_dateStrToNum(r.date);
          if (n > maxN) maxN = n;
        });
        var lastColumn = withDate.filter(function(r) { return fahad_dateStrToNum(r.date) === maxN; });
        var others = results.filter(function(r) { return fahad_dateStrToNum(r.date) !== maxN; });
        // pick the middle slot of the last column if there are several, else the only one
        var midIdx = Math.floor((lastColumn.length - 1) / 2);
        var pick = lastColumn.splice(midIdx, 1);
        results = pick.concat(lastColumn, others);
      }
      return results;
    }

    // \u2500\u2500 triggerLibreClickMulti \u2014 click IMMEDIATELY on page load (v90),
    // no waiting for captcha before clicking LIBRE. S\u00cd confirmation is
    // handled separately by fastClickSiAfterCaptcha(), which polls the
    // captcha field every 100ms and clicks S\u00cd the instant it's filled. \u2500\u2500
    function triggerLibreClickMulti(items) {
      if (__LIBRE_CLICKED__) { L('LIBRE: click guard triggered \u2014 skip', '#888888'); __LIBRE_RUNNING__ = false; return; }
      __LIBRE_CLICKED__ = true;  // lock: no more libre clicks this page

      var batch  = items.slice(0, MAX_LIBRE_CLICKS);
      var labels = [];

      batch.forEach(function(item) {
        var el     = item.el;
        var inner  = el.querySelector('a, button, input[type="button"], input[type="submit"]');
        var target = inner || el;
        item._target = target;
        target.dataset.libreClicked = 'true';
        el.dataset.libreClicked     = 'true';
        labels.push(item.date || target.textContent.trim());
        // FIX v57: scrollIntoView first \u2014 LIBRE may be below the fold (offsetParent=null)
        try { target.scrollIntoView({ behavior: 'instant', block: 'center' }); } catch(e) {}
      });

      // v101 GUARD: a reserve popup (S\u00cd/NO) is already open \u2192 NEVER click another
      // LIBRE cell (that stacks a 2nd popup). Just keep waiting on the open one.
      if (findSiButton()) {
        L('LIBRE: reserve popup already open \u2014 NOT clicking another cell', '#ff8800');
        __LIBRE_RUNNING__ = false;
        scheduleLibreSiWatchdog();
        fastClickSiAfterCaptcha('LIBRE');
        watchCaptchaChangeForLibreRetry();
        return;
      }
      L(batch.length + ' LIBRE slot(s) \u2014 clicking NOW (immediate, no captcha wait): ' + labels.join(', '), '#00ff88');
      showBanner('\u2705 LIBRE mila \u2014 turant click ho raha hai: ' + labels.join(', '), '#006600');
      batch.forEach(function(item) {
        var target = item._target;
        // v82 FIX: only ONE click method \u2014 firing both native click() AND
        // jQuery trigger('click') on sites that have jQuery loaded caused
        // the site's own click handler to fire TWICE per slot. Prefer
        // jQuery trigger when available, else native.
        // v101: ONE click only (was dispatch click + el.click() + jQuery trigger = 3 handler runs)
        try { humanTapSync(target, { once: true }); } catch(e) {}
      });
      L('LIBRE clicked (' + batch.length + 'x) \u2014 polling captcha every 100ms for S\u00cd...', '#00aaff');
      showBanner('\u23f3 LIBRE seleccionado \u2014 captcha fill hote hi S\u00cd (100ms poll)...', '#006600');
      __LIBRE_RUNNING__ = false;
      scheduleLibreSiWatchdog();
      fastClickSiAfterCaptcha('LIBRE');
      watchCaptchaChangeForLibreRetry();
    }

    var _randomRetry = !!window.__LIBRE_RANDOM_NEXT__;
    window.__LIBRE_RANDOM_NEXT__ = false;
    var list = getAllLibre(_randomRetry);
    L('LIBRE slots found: ' + list.length + (_randomRetry ? ' (retry \u2192 random in range)' : ''), '#00aaff');

    if (list.length === 0) {
      // FIX v57: 2 quick retries (500ms each), then stop \u2014 let user act manually
      // Page may have reloaded before table fully rendered
      if (!window.__LIBRE_RETRY_COUNT__) window.__LIBRE_RETRY_COUNT__ = 0;
      window.__LIBRE_RETRY_COUNT__++;
      if (window.__LIBRE_RETRY_COUNT__ <= 10) {
        L('LIBRE: no slots yet \u2014 retry ' + window.__LIBRE_RETRY_COUNT__ + '/10 in 500ms', '#ff8800');
        showBanner('\u23f3 LIBRE table load ho rahi hai... retry ' + window.__LIBRE_RETRY_COUNT__ + '/10', '#884400');
        __LIBRE_RUNNING__ = false;
        setTimeout(function() { clickLibreAndConfirm(); }, 500);
      } else {
        window.__LIBRE_RETRY_COUNT__ = 0;
        L('LIBRE: no slots after 10 retries \u2014 manual action needed', '#ff4444');
        showBanner('\u26a0\ufe0f LIBRE nahi mila \u2014 manually select karein ya page reload karein', '#884400');
        __LIBRE_RUNNING__ = false;
      }
      return;
    }

    // Reset retry counter on success
    window.__LIBRE_RETRY_COUNT__ = 0;

    // \u2500\u2500 STRICT RANGE ONLY (v61) \u2500\u2500
    // no range configured OR no slot matches range \u2192 select NOTHING, just wait.
    if (!useRange) {
      L('LIBRE: No date range configured \u2014 bot will NOT select any slot. Add date range in panel first.', '#ff8800');
      showBanner('\u26a0\ufe0f Date range set nahi \u2014 panel mein date range add karo phir bot automatic select karega.', 'linear-gradient(135deg,#884400,#442200)');
      __LIBRE_RUNNING__ = false;
      return;
    }

    var rangeItems = list.filter(function(item) {
      if (!item.date) return false;
      var n = fahad_dateStrToNum(item.date);
      return n && n >= rangeStartN && n <= rangeEndN;
    }).sort(function(a,b){
      var na = fahad_dateStrToNum(a.date), nb = fahad_dateStrToNum(b.date);
      if (!na) return 1; if (!nb) return -1;
      return na - nb;
    });

    if (rangeItems.length > 0) {
      // v90: SINGLE slot only \u2014 pick the LAST (latest/akhri) date in range,
      // not the earliest, not middle-of-column, not multiple columns.
      var lastPick;
      if (_randomRetry) {
        // RETRY after a miss + captcha change: RANDOM slot, still strictly inside the date range
        lastPick = _librePickRandom(rangeItems);
        L('LIBRE: retry RANDOM slot in range: ' + lastPick.date + ' ' + (lastPick.time || '') + ' (' + rs + ' to ' + re + ')', '#ff00ff');
      } else {
        lastPick = rangeItems[rangeItems.length - 1];
        L('LIBRE: single slot \u2014 LAST date in range: ' + lastPick.date + ' (' + rs + ' to ' + re + ')', '#ff00ff');
      }
      __libreClickedAt.set(lastPick.el, performance.now());
      triggerLibreClickMulti([lastPick]);
    } else {
      // v79: no slot in range on the currently shown columns. This page also
      // has a calendar above the LIBRE/OCUPADO table (like the CITA card
      // page) \u2014 try selecting the range date there. If accepted, the server
      // reloads onto that date and this function will pick it up again.
      L('LIBRE: No slot in range ' + rs + '-' + re + ' \u2014 trying on-page calendar', '#ff8800');
      showBanner('\u26a0\ufe0f Range mein LIBRE nahi \u2014 calendar se date select ho rahi hai...', 'linear-gradient(135deg,#884400,#442200)');
      __LIBRE_RUNNING__ = false;
      if (!__CALENDAR_CLICKED__) {
        var _calOnLibrePage = clickCalendarDateInRange();
        if (!_calOnLibrePage) {
          showBanner('\u26a0\ufe0f Range mein LIBRE nahi aur calendar mein bhi range date nahi mili \u2014 esperando...', 'linear-gradient(135deg,#884400,#442200)');
        }
      }
    }
  }


  // \u2500\u2500 findAllSiButtons: up to `max` visible S\u00cd confirm buttons on the page \u2500\u2500
  function findAllSiButtons(max) {
    max = max || 3;
    var results = [];
    var all = Array.from(document.querySelectorAll('button,input[type=button],input[type=submit],a,div[role=button],span[role=button]'));
    for (var i = 0; i < all.length && results.length < max; i++) {
      var t = (all[i].value || all[i].textContent || '').trim();
      // Only S\u00cd/SI exact match \u2014 confirmar excluded
      if (t === 'S\u00cd' || t === 'S\u00ed' || t === 'SI' || t === 'Si' || t === 's\u00ed' || t === 'si') {
        if (all[i].offsetParent !== null) results.push(all[i]);
      }
    }
    return results;
  }
  function findSiButton() {
    var all = findAllSiButtons(1);
    return all.length ? all[0] : null;
  }

  // \u2500\u2500 findBuscarNuevasCitasBtn \u2014 the "Buscar nuevas citas" search button that
  // sits below the calendar (on both the calendar+LIBRE page and the CITA
  // card page) \u2014 v79 \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function findBuscarNuevasCitasBtn() {
    var all = Array.from(document.querySelectorAll('button,input[type=button],input[type=submit],a,div[role=button],span[role=button]'));
    for (var i = 0; i < all.length; i++) {
      var t = (all[i].value || all[i].textContent || '').trim().toLowerCase();
      if (t.includes('buscar nuevas citas') || t.includes('buscar nueva cita')) {
        if (all[i].offsetParent !== null) return all[i];
      }
    }
    return null;
  }

  // \u2500\u2500 runAfterCaptchaFilled \u2014 generic version of the captcha-wait logic used
  // by the LIBRE flow, extracted so other actions (e.g. "Buscar nuevas citas")
  // can also wait for a pre-existing captcha to be solved before acting \u2014 v79 \u2500\u2500
  function runAfterCaptchaFilled(actionFn, label) {
    label = label || 'ACTION';
    var EXIST_GRACE_MS = 3000, FILL_MAX_MS = 30000, LIVE_POLL_MS = 200;
    var _start = Date.now(), _done = false, _pollTimer = null, _captchaInput = null, _lastLoggedVal = null;
    var PRIMARY_SELECTOR  = 'input[name="txtCaptcha"]';
    var FALLBACK_SELECTOR = 'input[id*="captcha" i]:not([type="hidden"]), input[name*="captcha" i]:not([type="hidden"]), input[placeholder*="captcha" i]:not([type="hidden"]), input[placeholder*="texto" i]:not([type="hidden"])';

    function _findCaptchaDeep(doc, depth, selector) {
      if (!doc || depth > 4) return null;
      try { var el = doc.querySelector(selector); if (el) return el; } catch (e) {}
      try {
        var frames = doc.querySelectorAll('iframe');
        for (var i = 0; i < frames.length; i++) {
          try {
            var idoc = frames[i].contentDocument;
            if (idoc) { var found = _findCaptchaDeep(idoc, depth + 1, selector); if (found) return found; }
          } catch (e) {}
        }
      } catch (e) {}
      return null;
    }
    function _findCaptcha() {
      return _findCaptchaDeep(document, 0, PRIMARY_SELECTOR) || _findCaptchaDeep(document, 0, FALLBACK_SELECTOR);
    }
    function _cleanup() {
      if (_pollTimer) { clearTimeout(_pollTimer); _pollTimer = null; }
      if (_captchaInput) {
        _captchaInput.removeEventListener('input', _onInputEvent);
        _captchaInput.removeEventListener('change', _onInputEvent);
        _captchaInput.removeEventListener('keyup', _onInputEvent);
      }
    }
    function _proceed(reason) {
      if (_done) return;
      _done = true;
      _cleanup();
      L(label + ': captcha ready (' + reason + ') \u2014 running now', '#00ff88');
      actionFn();
    }
    function _onInputEvent() {
      if (_captchaInput && _captchaInput.value.trim().length > 0) {
        _proceed('captcha filled, value="' + _captchaInput.value.trim() + '"');
      }
    }
    function _attachListeners() {
      _captchaInput.addEventListener('input', _onInputEvent);
      _captchaInput.addEventListener('change', _onInputEvent);
      _captchaInput.addEventListener('keyup', _onInputEvent);
    }
    function _poll() {
      if (_done) return;
      if (!ON()) return;
      var elapsed = Date.now() - _start;
      if (!_captchaInput) {
        _captchaInput = _findCaptcha();
        if (_captchaInput) {
          if (_captchaInput.value.trim().length > 0) { _proceed('captcha appeared already filled'); return; }
          _attachListeners();
        } else if (elapsed < EXIST_GRACE_MS) {
          _pollTimer = setTimeout(_poll, LIVE_POLL_MS);
          return;
        } else {
          _proceed('no captcha field appeared within ' + EXIST_GRACE_MS + 'ms grace period');
          return;
        }
      }
      var curVal = _captchaInput.value.trim();
      if (curVal.length > 0) { _proceed('captcha ready \u2014 live poll'); return; }
      if (elapsed > FILL_MAX_MS) {
        L(label + ': captcha not solved in 30s \u2014 giving up', '#ff4444');
        _cleanup();
        return;
      }
      if (curVal !== _lastLoggedVal) {
        _lastLoggedVal = curVal;
        L(label + ': waiting for captcha to fill... (' + Math.round(elapsed / 1000) + 's)', '#ff8800');
      }
      _pollTimer = setTimeout(_poll, LIVE_POLL_MS);
    }
    _poll();
  }

  // \u2500\u2500 fastClickSiAfterCaptcha (v90) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // Used by BOTH the LIBRE flow and the CITA-card flow. LIBRE/cita is
  // clicked IMMEDIATELY on page load (no waiting for captcha first).
  // This function then polls the captcha field every 100ms and clicks
  // S\u00cd the instant it becomes filled (or immediately if no captcha
  // field ever appears within a short grace window).
  function fastClickSiAfterCaptcha(label) {
    label = label || 'SI';
    var POLL_MS       = 100;
    var EXIST_GRACE_MS = 3000;   // no captcha field appeared at all -> just click SI
    var FILL_MAX_MS   = 30000;
    var _start = Date.now(), _done = false, _captchaInput = null;
    var _gen = window.__SI_POLL_GEN__ = (window.__SI_POLL_GEN__ || 0) + 1; // newer call / LIBRE re-click cancels this poller
    var PRIMARY_SELECTOR  = 'input[name="txtCaptcha"]';
    var FALLBACK_SELECTOR = 'input[id*="captcha" i]:not([type="hidden"]), input[name*="captcha" i]:not([type="hidden"]), input[placeholder*="captcha" i]:not([type="hidden"]), input[placeholder*="texto" i]:not([type="hidden"])';

    function _findDeep(doc, depth, selector) {
      if (!doc || depth > 4) return null;
      try { var el = doc.querySelector(selector); if (el) return el; } catch (e) {}
      try {
        var frames = doc.querySelectorAll('iframe');
        for (var i = 0; i < frames.length; i++) {
          try { var idoc = frames[i].contentDocument; if (idoc) { var f = _findDeep(idoc, depth + 1, selector); if (f) return f; } } catch (e) {}
        }
      } catch (e) {}
      return null;
    }
    function _findCaptcha() {
      return _findDeep(document, 0, PRIMARY_SELECTOR) || _findDeep(document, 0, FALLBACK_SELECTOR);
    }
    function _clickSiNow() {
      if (_done || _gen !== window.__SI_POLL_GEN__) return;
      // FIX: only ONE S\u00cd button should ever be clicked per confirmation \u2014
      // clicking every matched S\u00cd element on the page (up to 3) fired 3
      // separate confirm actions / 3 popups. Take just the first match.
      var sBtns = findAllSiButtons(1);
      if (!sBtns.length) {
        // S\u00cd popup not rendered yet \u2014 keep polling at 100ms until it is
        setTimeout(_poll, POLL_MS);
        return;
      }
      _done = true;
      try { humanTapSync(sBtns[0], { once: true }); } catch (e) {}
      __SI_BANNER_SHOWN__ = true;
      L(label + ': S\u00cd clicked (1x, single-button fix) \u2014 100ms captcha poll', '#00ff88');
    }
    function _poll() {
      if (_done || _gen !== window.__SI_POLL_GEN__) return;
      if (!ON()) return;
      var elapsed = Date.now() - _start;
      if (!_captchaInput) {
        _captchaInput = _findCaptcha();
        if (_captchaInput) {
          if (_captchaInput.value.trim().length > 0) { _clickSiNow(); return; }
        } else if (elapsed < EXIST_GRACE_MS) {
          setTimeout(_poll, POLL_MS);
          return;
        } else {
          _clickSiNow(); // no captcha field ever appeared \u2014 click SI directly
          return;
        }
      }
      if (_captchaInput.value.trim().length > 0) { _clickSiNow(); return; }
      if (elapsed > FILL_MAX_MS) {
        L(label + ': captcha not filled in 30s \u2014 giving up on S\u00cd auto-click', '#ff4444');
        return;
      }
      setTimeout(_poll, POLL_MS);
    }
    _poll();
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // STEP 1 \u2014 Provincia page (radio list or select)
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function step1_Provincia() {
    if (gateStep(step1_Provincia, 'STEP1')) return;
    // FIX: Duplicate call guard
    if (window.__STEP1_RUNNING__) { L('STEP1: already running \u2014 skip duplicate', '#888888'); return; }
    window.__STEP1_RUNNING__ = true;
    setTimeout(function() { window.__STEP1_RUNNING__ = false; }, 8000);
    var txt = (C().provinciaText || '').trim();
    L('STEP1 Provincia: "' + txt + '"', '#0088ff');
    showBanner('\ud83e\udd16 Bot v38 \u2014 Seleccionando provincia: ' + (txt||'(ninguna)'));

    // FIX v36: If no provincia configured, NEVER auto-select anything
    if (!txt) {
      if (relayR_needProfile('provincia')) return;       // v2.28.5: R \u2014 storage dobara check + W se provincia / tramite / Con Cl@ve maango (banner khud badalta hai)
      L('STEP1: No provincia configured \u2014 waiting for manual selection', '#888888');
      showBanner('\u26a0\ufe0f Provincia configurada nahi \u2014 manually select karo', '#cc6600');
      return;
    }

    var attempts = 0;
    function tryIt() {
      attempts++;
      // Try radio buttons
      if (txt && clickRadioByText(txt)) {
        // Verify radio is actually checked before clicking Aceptar
        S(humanPause(800,1200)).then(function(){
          var radios = Array.from(document.querySelectorAll('input[type=radio]'));
          var checked = radios.find(function(r){ return r.checked; });
          var checkedLabel = '';
          if (checked) {
            var lbl = document.querySelector('label[for="'+checked.id+'"]');
            checkedLabel = lbl ? lbl.textContent.trim().toLowerCase() : (checked.value||'').toLowerCase();
          }
          if (checked && checkedLabel.includes(txt.toLowerCase())) {
            L('Provincia radio verified: "' + checkedLabel + '"', '#00cc66');
            if (!__ACEP_STEP1_SENT__) { __ACEP_STEP1_SENT__ = true; clearNonSessionCookies('Provincia'); clickKw(['aceptar','siguiente','enviar'], humanPause(500,900)); preStepRetry('prov'); }
          } else {
            L('Provincia radio check failed \u2014 retrying', '#ff8800');
            if (attempts < 10) setTimeout(tryIt, humanPause(500,800));
          }
        });
        return;
      }
      // Try <select> \u2014 ONLY select configured provincia name, no fallback
      var sels = Array.from(document.querySelectorAll('select'));
      var ps = sels.find(function(s){
        var opts = Array.from(s.options).map(function(o){return o.text.toLowerCase();}).join(' ');
        return opts.includes(txt.toLowerCase());
      });
      if (ps) {
        if (selByTxt(ps, txt)) {
          var chosen = ps.options[ps.selectedIndex];
          var chosenText = chosen ? chosen.text.trim().toLowerCase() : '';
          if (chosenText && chosenText.includes(txt.toLowerCase())) {
            S(humanPause(800,1200)).then(function(){
              // Re-verify selected value still matches before Aceptar
              var reChosen = ps.options[ps.selectedIndex];
              var reText = reChosen ? reChosen.text.trim().toLowerCase() : '';
              if (reText && reText.includes(txt.toLowerCase())) {
                L('Provincia select verified: "' + reText + '"', '#00cc66');
                if (!__ACEP_STEP1_SENT__) { __ACEP_STEP1_SENT__ = true; clearNonSessionCookies('Provincia'); clickKw(['aceptar','siguiente','enviar'], humanPause(500,900)); preStepRetry('prov'); }
              } else {
                L('Provincia select verify failed \u2014 retrying', '#ff8800');
                if (attempts < 10) setTimeout(tryIt, humanPause(500,800));
              }
            });
            return;
          }
        }
      }
      // Try li/div with exact text
      if (txt) {
        var items = Array.from(document.querySelectorAll('li,div,span'));
        for (var i = 0; i < items.length; i++) {
          var t2 = items[i].textContent.trim().toLowerCase();
          if (t2 === txt.toLowerCase()) {
            var _clickedText = items[i].textContent.trim().toLowerCase();
            humanTapSync(items[i]);
            S(humanPause(800,1200)).then(function(){
              // Verify something is selected/active with matching text
              var active = document.querySelector('.selected,.active,[aria-selected="true"]');
              var activeText = active ? active.textContent.trim().toLowerCase() : '';
              if (activeText.includes(txt.toLowerCase()) || _clickedText.includes(txt.toLowerCase())) {
                L('Provincia li/div verified: "' + _clickedText + '"', '#00cc66');
                if (!__ACEP_STEP1_SENT__) { __ACEP_STEP1_SENT__ = true; clearNonSessionCookies('Provincia'); clickKw(['aceptar','siguiente','enviar'], humanPause(500,900)); preStepRetry('prov'); }
              } else {
                L('Provincia li/div verify failed \u2014 retrying', '#ff8800');
                if (attempts < 10) setTimeout(tryIt, humanPause(500,800));
              }
            });
            return;
          }
        }
      }
      if (attempts < 10) setTimeout(tryIt, humanPause(500,800));
      else showBanner('\u26a0\ufe0f Provincia "'+txt+'" no encontrada. Selecciona manualmente.', '#cc0000');
    }
    preStuckWatch('prov');
    setTimeout(tryIt, humanPause(700,1100));
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.29.5.12: START ke baad Provincia / Tramite page par bot ATAK na jaye (kabhi R, kabhi W, kabhi M).
  //   (1) Aceptar dabaya magar page aage nahi badha (9 s) => EK dafa dobara select + Aceptar.
  //   (2) Phir bhi usi page par (Provincia 25 s / Tramite 30 s) => page reload (5 minute mein zyada se zyada 3 dafa; phir banner \u2014 haath se dekho).
  //   Navigation shuru ho chuki ho (beforeunload) to 20 s aur intezar (dheemi IP).
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  var PRE_RETRY_MS = 9000, PRE_STUCK_MS = { prov: 25000, tram: 30000 };
  window.addEventListener('beforeunload', function () { window.__NAV_AT__ = Date.now(); });
  function preOnPage(kind) {
    try {
      if (kind === 'prov') return provinciaDropdownOnPage() || /\/(icpplustiem|icpplustieb|icpplus|icpco|icpcotieb)\/?(?:index(\.html)?)?$/i.test(location.pathname);
      var bt = ((document.body && document.body.innerText) || '').toLowerCase();
      return /\/citar|\/actramite|\/tramite/i.test(location.pathname) || bt.indexOf('tr\u00e1mites polic\u00eda nacional') >= 0 || bt.indexOf('tramites policia nacional') >= 0 || bt.indexOf('tr\u00e1mites oficinas de extranjer\u00eda') >= 0;
    } catch (e) { return false; }
  }
  function preNavPending() { return !!window.__NAV_AT__ && Date.now() - window.__NAV_AT__ < 20000; }
  function preStepRetry(kind) {
    if (window['__PRE_RETRY_' + kind]) return;
    var href = location.href;
    setTimeout(function () {
      if (!ON() || window.__ALL_IP_DONE__ || location.href !== href || !preOnPage(kind) || preNavPending()) return;
      window['__PRE_RETRY_' + kind] = true;
      L((kind === 'prov' ? 'STEP1' : 'STEP2') + ': Aceptar ke baad page aage nahi badha \u2014 dobara koshish', '#ff8800');
      if (kind === 'prov') { __ACEP_STEP1_SENT__ = false; window.__STEP1_RUNNING__ = false; step1_Provincia(); }
      else { __ACEP_STEP2_SENT__ = false; step2_Tramite(); }
    }, PRE_RETRY_MS);
  }
  function preStuckWatch(kind) {
    if (window['__PRE_WATCH_' + kind]) return; window['__PRE_WATCH_' + kind] = true;
    var href = location.href;
    (function chk(wait) {
      setTimeout(function () {
        if (!ON() || window.__ALL_IP_DONE__ || location.href !== href || !preOnPage(kind)) return;
        if (sesCaducadaOnPage()) return;                                   // Volver wala box khud sambhalta hai
        if (preNavPending()) { chk(5000); return; }
        var o = null; try { o = JSON.parse(ssGet('__PRE_STUCK__') || 'null'); } catch (e) { o = null; }
        if (!o || !o.t || Date.now() - o.t > 300000) o = { t: Date.now(), n: 0 };
        if (o.n >= 3) {
          L('PRE-STEP: ' + kind + ' page par 3 reload ke baad bhi atka \u2014 ruk gaya (haath se dekho)', '#ff4444');
          showBanner('\u26a0\ufe0f Bot ' + (kind === 'prov' ? 'Provincia' : 'Tr\u00e1mite') + ' page par atka hua hai (3 reload ho chuke) \u2014 haath se ek dafa aage barhao ya START dobara', 'linear-gradient(135deg,#aa0000,#550000)');
          return;
        }
        o.n++; ssSet('__PRE_STUCK__', JSON.stringify(o));
        L('PRE-STEP: ' + (kind === 'prov' ? 'Provincia' : 'Tr\u00e1mite') + ' page par ' + Math.round(PRE_STUCK_MS[kind] / 1000) + ' s se atka \u2014 page reload (#' + o.n + ')', '#ff8800');
        showBanner('\ud83d\udd01 ' + (kind === 'prov' ? 'Provincia' : 'Tr\u00e1mite') + ' page par atka tha \u2014 reload (#' + o.n + '/3)...', 'linear-gradient(135deg,#884400,#442200)');
        try { window.location.reload(); } catch (e) {}
      }, wait);
    })(PRE_STUCK_MS[kind]);
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // STEP 2 \u2014 Tramite page
  // FIX v31.1: Aceptar SIRF tab kare jab tramite actually found+selected ho
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.29.5.13: oficina2 (Tr\u00e1mite page) \u2014 ek pass mein kitni dafa select hui (sessionStorage, page reload ke baad bhi yaad). NIE / acInfo par saaf.
  var OF2_MAX = 2, OF2_TTL = 180000, OF2_NAV_WAIT_MS = 1800;
  function of2Get() { try { var o = JSON.parse(ssGet('__OF2__') || 'null'); return (o && o.at && Date.now() - o.at < OF2_TTL) ? o : null; } catch (e) { return null; } }
  function of2Set(o) { try { ssSet('__OF2__', JSON.stringify(o)); } catch (e) {} }
  // sirf EK change event (native \u2014 inline onchange aur jQuery dono ke handler isi se chalte hain); jQuery.trigger dobara nahi
  function setSelectOnce(sel, index) {
    if (probeLocked()) return;
    try { var d = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value'); if (d) d.set.call(sel, sel.options[index].value); else sel.value = sel.options[index].value; } catch (e) {}
    sel.selectedIndex = index;
    try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
  }
  function step2_Tramite() {
    if (gateStep(step2_Tramite, 'STEP2')) return;
    preStuckWatch('tram');   // v2.29.5.12
    var cfg = C();
    var txt = (cfg.tramite2 || cfg.tramiteText || '').trim().toLowerCase();
    var ofic2 = (cfg.oficina2 || '').trim();
    L('STEP2 Tramite: "' + txt + '" | Oficina2: "' + ofic2 + '"', '#0088ff');

    // \u2500\u2500 STEP 2A: Select Oficina2 first (if configured) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
    // Dropdown-finding + matching logic ported directly from the uploaded
    // oficina-selector/content.js (findOficinaSelect + tryApply), instead of
    // the old bespoke heuristic that used to live here.
    function findOficinaSelect() {
      var selects = document.querySelectorAll('select');
      for (var si = 0; si < selects.length; si++) {
        var optionTexts = Array.from(selects[si].options).map(function(o) {
          return (o.textContent || '').trim().toLowerCase();
        });
        if (optionTexts.some(function(t) { return t.includes('cualquier oficina'); })) {
          return selects[si];
        }
      }
      return null;
    }
    function selectOficina2ThenTramite() {
      if (!ofic2) {
        // Empty oficina2 \u2014 skip, go directly to tramite
        tryTramite();
        return;
      }
      // \u2500\u2500 Same detection order as oficina-selector: look for the select whose
      // options include "cualquier oficina" (the site's real marker for this
      // dropdown) first, then fall back to id/name/content heuristics \u2500\u2500
      var oficSel = findOficinaSelect();
      if (!oficSel) {
        var allSelects = Array.from(document.querySelectorAll('select'));
        for (var si = 0; si < allSelects.length; si++) {
          var sid = (allSelects[si].id + ' ' + allSelects[si].name).toLowerCase();
          if (sid.includes('oficin') || sid.includes('office')) { oficSel = allSelects[si]; break; }
        }
        if (!oficSel) {
          oficSel = allSelects.find(function(s) {
            var opts = Array.from(s.options);
            return opts.some(function(o) {
              var t = o.text.toLowerCase();
              return t.length > 8 && (t.includes('comisaria') || t.includes('oficina') || t.includes('cnp') || t.includes('policia') || t.includes('extranjeria'));
            });
          }) || null;
        }
      }
      if (!oficSel) {
        L('Oficina2 dropdown not found \u2014 skipping to tramite', '#ff8800');
        tryTramite();
        return;
      }
      // \u2500\u2500 Same node-level dedupe as oficina-selector's appliedSelects WeakMap:
      // if we already set THIS exact <select> DOM node to a value and it's
      // still that value (site hasn't reset it), skip re-selecting \u2014 just
      // continue to tramite. A page re-render/real revisit gives a NEW select
      // node, which is untouched in the WeakMap, so it gets reselected fresh. \u2500\u2500
      if (__oficina2AppliedSelects__.get(oficSel) === oficSel.value && oficSel.value) {
        tryTramite();
        return;
      }
      // \u2500\u2500 Same matching logic as oficina-selector: simple case-insensitive
      // "option text includes priority text" \u2014 first match wins \u2500\u2500
      var needle = ofic2.toLowerCase();
      var opts = Array.from(oficSel.options);
      var match = opts.find(function(o) { return (o.textContent || '').toLowerCase().includes(needle); });
      if (match) {
        if (oficSel.value === match.value) {
          __oficina2AppliedSelects__.set(oficSel, oficSel.value);
          tryTramite();
          return;
        }
        // v2.29.5.13: oficina badalte hi site page dobara mangwati hai. Pehle: (1) change event 2 dafa (native + jQuery) => 2 request,
        //   (2) 0.7-1.1 s baad tramite + Aceptar \u2014 jab ke oficina wala reload abhi chal raha hota => 2-3 request 2 s mein => WAF "IP block",
        //   (3) naya page oficina na rakhe to har page par dobara select => request ka loop => bar bar block.
        //   Ab: ek hi change event; reload shuru ho to is page par aur kuch nahi (naye page par tramite); ek pass mein oficina zyada se zyada 2 dafa.
        var of2 = of2Get();
        if (of2 && of2.o === needle && of2.n >= OF2_MAX) {
          L('Oficina2: "' + match.textContent.trim() + '" ' + of2.n + ' dafa select kiya, site ne nahi rakha \u2014 ab dobara NAHI (request loop / IP block se bachao), tramite par', '#ff8800');
          tryTramite();
          return;
        }
        if (of2 && of2.o === needle && of2.n >= 1 && !window.__OF2_SLOW__) {      // pichle page par select kiya tha, site ne nahi rakha => dobara, magar thehar kar
          window.__OF2_SLOW__ = true;
          L('Oficina2: pichle page par select kiya tha, site ne nahi rakha \u2014 2.5 s baad aakhri dafa', '#ff8800');
          setTimeout(selectOficina2ThenTramite, 2500);
          return;
        }
        of2Set({ o: needle, n: (of2 && of2.o === needle ? of2.n : 0) + 1, at: Date.now() });
        var _t0 = Date.now();
        setSelectOnce(oficSel, opts.indexOf(match));
        __oficina2AppliedSelects__.set(oficSel, oficSel.value);
        L('Oficina2 selected: "' + match.textContent.trim() + '" (#' + of2Get().n + ') \u2014 page reload ho to naye page par tramite', '#00cc66');
        (function waitOf2Nav() {
          if (window.__NAV_AT__ && window.__NAV_AT__ >= _t0) { L('Oficina2: site ne page dobara mangwaya \u2014 is page par tramite / Aceptar NAHI (naye page par)', '#00aaff'); return; }
          if (Date.now() - _t0 < OF2_NAV_WAIT_MS) { setTimeout(waitOf2Nav, 150); return; }
          S(humanPause(700, 1100)).then(function () { tryTramite(); });       // reload nahi hua (page khud badla) => ab tramite
        })();
      } else {
        L('Oficina2 "' + ofic2 + '" not found in dropdown \u2014 skipping to tramite', '#ff8800');
        tryTramite();
      }
    }

    var attempts = 0;
    var __tramiteFound = false;

    function tryTramite() {
      attempts++;
      var found = false;

      if (txt) {
        // 1. Try every <select>
        var allSelects = Array.from(document.querySelectorAll('select'));
        for (var i = 0; i < allSelects.length && !found; i++) {
          var opts = Array.from(allSelects[i].options);
          for (var j = 0; j < opts.length && !found; j++) {
            var optTxt = opts[j].text.toLowerCase().trim();
            if (optTxt.includes('despliega') || optTxt.includes('seleccion') || optTxt.length < 3) continue;
            // FIX v66: Exact match first, then starts-with match \u2014 prevents "IBIZA" matching when "MALLORCA" configured
            var exactMatch = (optTxt === txt);
            var optInTxt = txt.includes(optTxt);  // configured text contains full option text
            var txtInOpt = optTxt.includes(txt);  // option text contains full configured text
            if (exactMatch || txtInOpt || optInTxt) {
              setSelectValue(allSelects[i], j);
              L('Tramite <select> ok: "' + opts[j].text + '"', '#00cc66');
              found = true;
            }
          }
        }

        // 2. Radio buttons fallback
        if (!found) found = clickRadioByText(txt);

        // 3. Any clickable element fallback
        if (!found) found = clickByText(txt);

        if (!found && attempts < 10) {
          L('Tramite not found yet, retry ' + attempts, '#ff8800');
          setTimeout(tryTramite, humanPause(500,800));
          return; // DO NOT click Aceptar \u2014 wait for tramite to appear
        }
        if (!found) {
          L('Tramite "' + txt + '" NOT found after retries', '#ff4444');
          return; // Still don't click Aceptar if tramite never found
        }
      } else {
        // No tramite text configured \u2014 do nothing, wait for user
        if (relayR_needProfile('tramite')) { L('Tramite empty \u2014 R: W se maang raha hai', '#ffaa00'); return; }       // v2.28.5
        L('Tramite empty \u2014 waiting for user to select manually', '#888888');
        return;
      }

      // \u2500\u2500 Tramite selected \u2014 NOW click Aceptar, but only ONCE \u2500\u2500
      if (__tramiteFound) { L('Tramite: Aceptar already scheduled \u2014 skipping duplicate', '#888888'); return; }
      __tramiteFound = true;

      // Wait 650ms then click Aceptar \u2014 verify tramite still selected
      S(humanPause(1100,1700)).then(function() {
        if (!txt) {
          // No tramite configured \u2014 check page has no "selecciona un tramite" warning
          var bodyTxt = (document.body ? document.body.innerText : '').toLowerCase();
          if (bodyTxt.includes('selecciona un tr') || bodyTxt.includes('debes seleccionar')) {
            L('Tramite: page says select a tramite \u2014 aborting Aceptar, retrying', '#ff4444');
            __tramiteFound = false;
            setTimeout(tryTramite, humanPause(500,800));
            return;
          }
          if (!__ACEP_STEP2_SENT__) { __ACEP_STEP2_SENT__ = true; var clicked = clickKw(['aceptar','siguiente','enviar'], 0) || clickByText('aceptar'); L('Step2: Aceptar clicked (no tramite configured): ' + clicked, clicked ? '#00ff88' : '#ff4444'); preStepRetry('tram'); }
          return;
        }

        // Double-check tramite is still selected (guard against page reset)
        var stillOk = false;
        var chkLen = Math.min(txt.length, 15);
        var allSels2 = Array.from(document.querySelectorAll('select'));
        for (var si = 0; si < allSels2.length && !stillOk; si++) {
          var selOpt = allSels2[si].options[allSels2[si].selectedIndex];
          var selTxt = selOpt ? selOpt.text.toLowerCase().trim() : '';
          if (selTxt && !selTxt.includes('despliega') && !selTxt.includes('seleccion') &&
              (selTxt === txt || selTxt.includes(txt) || txt.includes(selTxt))) {
            stillOk = true;
          }
        }
        if (!stillOk) {
          // Try radio check
          var radios = Array.from(document.querySelectorAll('input[type=radio]'));
          for (var ri = 0; ri < radios.length && !stillOk; ri++) {
            if (radios[ri].checked) {
              var rl = radios[ri].closest('label,div,li,tr');
              if (rl && (rl.textContent||'').toLowerCase().includes(txt.substring(0, chkLen))) stillOk = true;
            }
          }
        }
        if (!stillOk) {
          L('Tramite: selection lost or not confirmed \u2014 retrying before Aceptar', '#ff8800');
          __tramiteFound = false;
          tryTramite();
          return;
        }
        if (!__ACEP_STEP2_SENT__) { __ACEP_STEP2_SENT__ = true; if (!of2Get()) clearNonSessionCookies('Tramite'); else L('Step2: oficina abhi select hui \u2014 cookies clear NAHI (naye page ki WAF cookie zaroori)', '#888888'); var clicked = clickKw(['aceptar','siguiente','enviar'], 0) || clickByText('aceptar'); L('Step2: Aceptar clicked (tramite confirmed): ' + clicked, clicked ? '#00ff88' : '#ff4444'); preStepRetry('tram'); }
      });
    }

    setTimeout(selectOficina2ThenTramite, humanPause(800,1300));
  }
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function step3_acInfo() {
    if (gateStep(step3_acInfo, 'STEP3')) return;
    ssDel('__OF2__');      // v2.29.5.13: Tr\u00e1mite page paar \u2014 oficina ki ginti saaf
    var acc = (relayRole() ? 'CON_CLAVE' : (C().acceso || 'SIN_CLAVE')).toUpperCase();   // v2.21: R hamesha Con Cl@ve; v2.29.3: 2-mobile (R ya W) => hamesha Con Cl@ve; relay OFF => popup ka choice
    L('STEP3 acInfo acceso=' + acc, '#0088ff');

    // \u2500\u2500 directEntrarClick: robust Entrar button finder \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
    // Screenshot: big red button with text "Entrar" on acInfo page.
    // Tries every reliable selector strategy before giving up.
    function directEntrarClick() {
      // Strategy 1: input[type=submit] or button whose value/text === "Entrar"
      var allBtns = Array.from(document.querySelectorAll(
        'input[type=submit], input[type=button], button, a'
      ));
      for (var i = 0; i < allBtns.length; i++) {
        var el = allBtns[i];
        var t = (el.value || el.textContent || el.innerText || '').trim().toLowerCase();
        if (t === 'entrar') {
          L('Entrar found via btn/input/a (strategy 1): "' + t + '"', '#00ff88');
          if (!__ACEP_STEP3_SENT__) { __ACEP_STEP3_SENT__ = true; clearNonSessionCookies('Entrar'); humanTapSync(el); }
          return true;
        }
      }

      // Strategy 2: any element whose trimmed text is exactly "Entrar" (case-insensitive)
      var allEls = Array.from(document.querySelectorAll('*'));
      for (var j = 0; j < allEls.length; j++) {
        var el2 = allEls[j];
        // Only leaf-ish elements (few children) so we don't click page containers
        if (el2.children.length > 3) continue;
        var t2 = (el2.textContent || '').trim().toLowerCase();
        if (t2 === 'entrar' && el2.offsetParent !== null) {
          L('Entrar found via allEls (strategy 2): <' + el2.tagName + '>', '#00ff88');
          humanTapSync(el2);
          /* humanTapSync already fired */
          return true;
        }
      }

      // Strategy 3: onclick attribute containing "entrar" or "Entrar"
      var onclickEls = Array.from(document.querySelectorAll('[onclick]'));
      for (var k = 0; k < onclickEls.length; k++) {
        var oc = (onclickEls[k].getAttribute('onclick') || '').toLowerCase();
        if (oc.includes('entrar') || (onclickEls[k].textContent||'').trim().toLowerCase() === 'entrar') {
          L('Entrar found via onclick attr (strategy 3)', '#00ff88');
          humanTapSync(onclickEls[k]);
          return true;
        }
      }

      return false;
    }

    function clickClaveCard(keyword) {
      var candidates = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,b,strong,p,span,div,a,li,td'));
      for (var i = 0; i < candidates.length; i++) {
        var el = candidates[i];
        var t = (el.textContent || '').trim();
        if (t.length > 120) continue;
        if (t.toLowerCase().includes(keyword.toLowerCase())) {
          L('Clave card heading click: "' + t.substring(0,60) + '"', '#00ff88');
          var clickTarget = el;
          var parent = el.parentElement;
          var depth = 0;
          while (parent && depth < 5) {
            var tag = parent.tagName;
            if (tag === 'A' || tag === 'BUTTON' || parent.onclick ||
                parent.getAttribute('role') === 'button' ||
                parent.getAttribute('tabindex') !== null) {
              clickTarget = parent; break;
            }
            var cs = window.getComputedStyle ? window.getComputedStyle(parent) : null;
            if (cs && (cs.cursor === 'pointer' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)')) {
              clickTarget = parent; break;
            }
            parent = parent.parentElement;
            depth++;
          }
          humanTapSync(clickTarget);
          /* humanTapSync already fired */
          humanTapSync(el);
          return true;
        }
      }
      return false;
    }

    var attempts = 0;
    function tryStep3() {
      attempts++;
      var bodyT = document.body.innerText.toLowerCase();

      // \u2500\u2500 PATH-BASED: acInfo URL = always show Entrar page first \u2500\u2500
      // Screenshot shows: info text + big red Entrar + white Volver
      // This is the FIRST thing on acInfo \u2014 click Entrar immediately.
      if (window.location.pathname.includes('acInfo')) {
        // Check if this is a pure info page (has Entrar but NOT a Clave card page)
        var isClaveSelectPage =
          bodyT.includes('presentaci\u00f3n con') || bodyT.includes('presentacion con') ||
          bodyT.includes('presentaci\u00f3n sin') || bodyT.includes('presentacion sin');

        if (!isClaveSelectPage) {
          // Pure info page \u2014 click Entrar directly
          var clicked = directEntrarClick();
          if (clicked) {
            L('acInfo: Entrar auto-clicked (attempt ' + attempts + ')', '#00ff88');
            showBanner('\ud83e\udd16 Auto-click Entrar', 'linear-gradient(135deg,#006600,#004400)');
            return;
          }
          if (attempts < 10) { setTimeout(tryStep3, humanPause(400,700)); return; }
          // Entrar not found \u2014 try clave card click as last resort
          var _claveFound = false;
          if (acc === 'SIN_CLAVE') {
            _claveFound = clickClaveCard('sin cl@ve') || clickClaveCard('sin clave') ||
                          clickClaveCard('presentacion sin') || clickClaveCard('sin certificado');
          } else {
            _claveFound = clickClaveCard('con cl@ve') || clickClaveCard('con clave') ||
                          clickClaveCard('cl@ve permanente') || clickClaveCard('clave permanente') ||
                          clickClaveCard('presentacion con') || clickClaveCard('con certificado');
          }
          if (_claveFound) { L('acInfo: Clave card clicked as Entrar fallback', '#00cc66'); return; }
          L('acInfo: Entrar NOT found after ' + attempts + ' tries', '#ff4444');
          showBanner('\u26a0\ufe0f Entrar button not found \u2014 tap manually', '#884400');
          return;
        }
      }

      // \u2500\u2500 Clave/Sin Clave card selection page \u2500\u2500
      var isClaveSelectPage2 =
        bodyT.includes('presentaci\u00f3n con') || bodyT.includes('presentacion con') ||
        bodyT.includes('presentaci\u00f3n sin') || bodyT.includes('presentacion sin');

      if (isClaveSelectPage2) {
        var found = false;
        if (acc === 'SIN_CLAVE') {
          found = clickClaveCard('sin cl@ve') ||
                  clickClaveCard('sin clave') ||
                  clickClaveCard('presentaci\u00f3n sin') ||
                  clickClaveCard('presentacion sin') ||
                  clickClaveCard('sin certificado') ||
                  clickClaveCard('sin firma');
        } else {
          found = clickClaveCard('con cl@ve') ||
                  clickClaveCard('con clave') ||
                  clickClaveCard('presentaci\u00f3n con') ||
                  clickClaveCard('presentacion con') ||
                  clickClaveCard('cl@ve permanente') ||
                  clickClaveCard('clave permanente') ||
                  clickClaveCard('con certificado');
        }
        if (found) { L('Clave card clicked (try ' + attempts + ')', '#00cc66'); return; }
      }

      // \u2500\u2500 Fallback: any page with Entrar button \u2500\u2500
      if (bodyT.includes('entrar')) {
        var clicked2 = directEntrarClick();
        if (clicked2) { L('Entrar fallback clicked (try ' + attempts + ')', '#00cc66'); return; }
      }

      if (attempts < 10) setTimeout(tryStep3, humanPause(400,700));
      else L('Step3 no action found after ' + attempts + ' tries', '#ff4444');
    }

    var __s3Armed = false;
    setTimeout(function () { __s3Armed = true; tryStep3(); }, humanPause(900,1400));

    // MutationObserver backup: if Entrar button appears dynamically after JS render
    var entrarObs = new MutationObserver(function() {
      if (attempts > 0 || !__s3Armed) return; // already running / not armed yet
      var bodyT2 = (document.body || {}).innerText || '';
      if (bodyT2.toLowerCase().includes('entrar')) {
        entrarObs.disconnect();
        tryStep3();
      }
    });
    if (document.body) {
      entrarObs.observe(document.body, { childList: true, subtree: true });
      setTimeout(function(){ entrarObs.disconnect(); }, 8000);
    }
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // STEP 4 \u2014 pasarela.clave.gob.es
  // Mode (popup "Cl@ve" choice): PIN/MOVIL => "Cl@ve M\u00f3vil" (v2.29.4: accent-insensitive, sirf method-selection page par),
  // PERMANENTE => "Cl@ve permanente", CERTIFICADO (default jab mode na mile) => "Access eIdentifier".
  // After eIdentifier click, auto-selects certificate by certText name.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function step4_Pasarela() {
    if (gateStep(step4_Pasarela, 'STEP4')) return;
    // Read mode \u2014 C() may be empty on pasarela cross-domain page, so also try chrome.storage
    var cfgMode = (C().conClaveMode || C().ccmode || '').toUpperCase();
    if (!cfgMode) {
      // Fallback: read from chrome.storage directly then retry
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(['citaSettings', 'allProfiles', 'activeProfile', 'relayEnabled', 'relayRole', 'relayWCcm'], function(r) {
          var m = 'CERTIFICADO';
          var ap = r.activeProfile;
          var wcc = (r.relayEnabled === true && r.relayRole === 'R' && Array.isArray(r.relayWCcm) && ap !== null && ap !== undefined) ? String(r.relayWCcm[ap] || '').toUpperCase() : '';   // v2.29.11: R => W ka option
          if (wcc) {
            m = wcc;
          } else if (ap !== null && ap !== undefined && r.allProfiles && r.allProfiles[ap]) {
            m = (r.allProfiles[ap].ccmode || 'PIN').toUpperCase();
          } else if (r.citaSettings && r.citaSettings.conClaveMode) {
            m = r.citaSettings.conClaveMode.toUpperCase();
          }
          L('STEP4 Pasarela mode (storage fallback)=' + m + (wcc ? ' (W ka option)' : ''), '#ff00ff');
          step4_PasarelaWithMode(m);
        });
        return;
      }
    }
    var mode = cfgMode || 'CERTIFICADO';
    L('STEP4 Pasarela mode=' + mode + (C().conClaveFromW ? ' (W ka option \u2014 relay)' : ''), '#ff00ff');   // v2.29.11: R par W wala Con Cl@ve option
    step4_PasarelaWithMode(mode);
  }

  function step4_PasarelaWithMode(mode) {

    // v2.29.4: accent-insensitive \u2014 naya pasarela page "Cl@ve M\u00f3vil" (\u00f3) likhta hai, purane keywords "movil" (o) the => button kabhi nahi milta tha
    function nrm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
    function visEl(el) { try { var r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; } catch (e) { return true; } }
    function hasAny(t, arr) { for (var k = 0; k < arr.length; k++) { if (t.indexOf(arr[k]) >= 0) return true; } return false; }
    var MOVIL_KW = ['cl@ve movil', 'clave movil', 'cl@ve pin', 'clave pin'];
    var NOT_ACCESS = ['apple', 'google', 'store', 'play', 'register', 'registr', 'download', 'descarga', 'more info', 'mas informacion', 'ayuda', 'help'];
    // Method-selection page = several login methods listed together (Cl@ve Movil/PIN + eIdentifier/certificado + EU / permanente).
    // Sirf ISI page par method button dabana hai \u2014 login ke agle pages par (DNI/NIE, app approve) bot kuch nahi dabata.
    function isMethodPage() {
      var t = nrm(document.body ? document.body.innerText || document.body.textContent : '');
      var n = 0;
      if (hasAny(t, MOVIL_KW)) n++;
      if (hasAny(t, ['eidentifier', 'e-identifier', 'certificado electronico', 'electronic certificate', 'dnie'])) n++;
      if (hasAny(t, ['eu citizens', 'ciudadanos ue', 'ciudadanos de la ue', 'european citizens', 'eidas'])) n++;
      if (hasAny(t, ['cl@ve permanente', 'clave permanente', 'permanent cl@ve'])) n++;
      return n >= 2;
    }
    // Cl@ve Movil / PIN: (1) asli button jiske apne chhote text mein "Cl@ve Movil/PIN" ho; (2) warna Cl@ve Movil wale card ka "Access/Acceder" button
    function clickClaveMovil() {
      var BTN = 'button, input[type=button], input[type=submit], a, [role=button]';
      var btns = Array.from(document.querySelectorAll(BTN));
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i]; if (!visEl(b)) continue;
        var t = nrm((b.textContent || '') + ' ' + (b.value || '') + ' ' + (b.getAttribute('aria-label') || ''));
        if (t.length > 80 || !hasAny(t, MOVIL_KW) || hasAny(t, ['eidentifier', 'permanent', 'eu citizen']) || hasAny(t, NOT_ACCESS)) continue;
        L('STEP4 Cl@ve Movil button: "' + t.substring(0, 60) + '"', '#00ff88'); humanTapSync(b); return true;
      }
      var cards = Array.from(document.querySelectorAll('section, article, div, li, form')).map(function (c) { return { c: c, t: nrm(c.textContent) }; })
        .filter(function (x) { return hasAny(x.t, MOVIL_KW) && x.t.indexOf('eidentifier') < 0 && x.t.indexOf('permanent') < 0 && x.t.indexOf('eu citizen') < 0; })
        .sort(function (a, b) { return a.t.length - b.t.length; });
      for (var c = 0; c < cards.length; c++) {
        var cb = Array.from(cards[c].c.querySelectorAll(BTN)).filter(function (x) { return visEl(x) && !hasAny(nrm((x.textContent || '') + ' ' + (x.value || '')), NOT_ACCESS); });
        var pick = cb.filter(function (x) { return /access|acceder|acceso|entrar|continuar|continue|identif/.test(nrm((x.textContent || '') + ' ' + (x.value || ''))); })[0] || (cb.length === 1 ? cb[0] : null);
        if (pick) { L('STEP4 Cl@ve Movil card button: "' + nrm(pick.textContent || pick.value).substring(0, 60) + '"', '#00ff88'); humanTapSync(pick); return true; }
      }
      return false;
    }

    // Extended click with optional exclusion list
    function clickExtended(keywords, excludeKeywords) {
      excludeKeywords = excludeKeywords || [];
      var all = Array.from(document.querySelectorAll(
        'button,input[type=button],input[type=submit],a,div[role=button],li[role=button],span[role=button],div[onclick],section,article,figure'
      ));
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        var texts = [
          el.textContent || '',
          el.getAttribute('aria-label') || '',
          el.getAttribute('title') || '',
          el.getAttribute('alt') || '',
          (el.tagName === 'INPUT' ? (el.value || '') : '')
        ];
        var imgs = el.querySelectorAll('img');
        imgs.forEach(function(img){ texts.push(img.getAttribute('alt') || ''); });
        var combined = nrm(texts.join(' '));
        if (combined.length > 500) continue;
        // Skip excluded keywords
        var excluded = false;
        for (var ex = 0; ex < excludeKeywords.length; ex++) {
          if (combined.includes(nrm(excludeKeywords[ex]))) { excluded = true; break; }
        }
        if (excluded) continue;
        for (var j = 0; j < keywords.length; j++) {
          if (combined.includes(nrm(keywords[j]))) {
            L('EXTENDED CLICK: "' + combined.substring(0,60) + '"', '#00ff88');
            humanTapSync(el);
            /* humanTapSync already fired */
            return true;
          }
        }
      }
      return false;
    }

    // \u2500\u2500 Certificate auto-select (runs AFTER eIdentifier button clicked) \u2500\u2500
    var certTarget = (C().certText || C().certName || '').trim();

    function tryCertSelect(attempt) {
      attempt = attempt || 1;

      // Notify background script (native Android cert picker support)
      if (attempt === 1 && certTarget) {
        try { chrome.runtime.sendMessage({ type: 'CERT_PREFERRED', certText: certTarget }); } catch(e) {}
      }

      if (!certTarget) {
        showBanner('Selecciona tu certificado -> toca su nombre -> pulsa SELECT', '#8800cc');
        return;
      }

      var certLower = certTarget.toLowerCase();

      // Method A: Web-rendered list
      var candidates = Array.from(document.querySelectorAll(
        'li, tr, div[role=option], div[role=listitem], span, label, td, button, a, p'
      ));
      for (var i = 0; i < candidates.length; i++) {
        var el = candidates[i];
        var txt = (el.textContent || '').trim().toLowerCase();
        if (txt.includes(certLower) && txt.length < 400 && txt.length >= certLower.length) {
          L('CERT web-list: "' + txt.substring(0,80) + '"', '#ff88cc');
          humanTapSync(el);
          /* humanTapSync already fired */
          S(humanPause(1000,1500)).then(function(){
            clickKw(['aceptar','accept','ok','select','seleccionar','siguiente'], 0);
          });
          showBanner('Certificado seleccionado: "' + certTarget + '"', '#006600');
          return;
        }
      }

      // Method B: <select> dropdown
      var certSel = (
        document.querySelector('select[name*=cert]') ||
        document.querySelector('select[id*=cert]') ||
        document.querySelector('select[name*=Cert]') ||
        document.querySelector('select[id*=Cert]') ||
        (function() {
          var allSels = Array.from(document.querySelectorAll('select'));
          for (var s = 0; s < allSels.length; s++) {
            var hasLong = Array.from(allSels[s].options).some(function(o){ return o.text.length > 20; });
            if (hasLong) return allSels[s];
          }
          return null;
        })()
      );
      if (certSel) {
        var opts = Array.from(certSel.options);
        for (var o = 0; o < opts.length; o++) {
          if (opts[o].text.toLowerCase().includes(certLower)) {
            L('CERT select: "' + opts[o].text + '"', '#ff88cc');
            setSelectValue(certSel, o);
            S(humanPause(1000,1500)).then(function(){
              clickKw(['aceptar','accept','ok','select','seleccionar','siguiente'], 0);
            });
            showBanner('Certificado seleccionado: "' + certTarget + '"', '#006600');
            return;
          }
        }
      }

      // Method C: native OS dialog \u2014 show persistent banner with cert name
      if (attempt >= 10) {
        showBanner(
          'SELECCIONA: "' + certTarget + '" -> toca su nombre -> pulsa SELECT',
          'linear-gradient(135deg,#6600cc,#3300aa)'
        );
        L('CERT native OS dialog \u2014 banner shown for: ' + certTarget, '#ff8800');
        return;
      }
      setTimeout(function(){ tryCertSelect(attempt + 1); }, humanPause(800,1200));
    }

    // \u2500\u2500 v2.29.11: eIdentifier \u2014 ASLI "Access eIdentifier" BUTTON (W aur R dono) \u2500\u2500
    //  Pehle kabhi card / section / article par click lag jata tha (wahan click se kuch nahi hota) aur bot ise "clicked" maan leta tha.
    //  Ab: 1) button / link jiska apna chhota text eIdentifier ho ("Access / Acceder" wala pehle)  2) eIdentifier card ka Access button
    //      3) Cl@ve ka certificate IdP code "AFIRMA" (onclick / value / data-*)  \u2014 open shadow-DOM ke andar bhi dhoondta hai.
    //  Ek hi click; EID_CHECK_MS baad dekho page aage gaya ya nahi. Nahi gaya (button wahin, koi navigation nahi) => dobara, zyada se zyada EID_MAX_CLICKS.
    var EID_KW = ['eidentifier', 'e-identifier', 'eidentificador', 'e-identificador', 'identificador electronico', 'certificado electronico', 'electronic certificate', 'certificado digital', 'dni electronico', 'dni-e', 'dnie'];
    var EID_NOT = MOVIL_KW.concat(['permanent', 'eu citizen', 'ciudadanos', 'eidas', 'european']);
    var EID_ACC_RE = /(^|\s)(access|acceder|acceso|accede|entrar|continuar|continue|identificarse|identificar)(\s|$)/;
    var EID_MAX_CLICKS = 3, EID_CHECK_MS = 5000;
    var eidClicks = 0;
    function eidDeepAll(sel) {
      var out = [];
      (function walk(root, depth) {
        try { Array.prototype.push.apply(out, Array.from(root.querySelectorAll(sel))); } catch (e) {}
        if (depth >= 3) return;
        try { var all = root.querySelectorAll('*'); for (var i = 0; i < all.length; i++) { if (all[i].shadowRoot) walk(all[i].shadowRoot, depth + 1); } } catch (e) {}
      })(document, 0);
      return out;
    }
    function eidTxt(el) { return nrm((el.textContent || '') + ' ' + (el.value || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '')); }
    function eidUsable(el) { return visEl(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true'; }
    function eidButton() {
      var BTN = 'button, input[type=button], input[type=submit], a, [role=button]';
      var els = eidDeepAll(BTN), best = null, bestSc = 0;
      for (var i = 0; i < els.length; i++) {
        var b = els[i]; if (!eidUsable(b)) continue;
        var t = eidTxt(b);
        if (!t || t.length > 80 || !hasAny(t, EID_KW) || hasAny(t, EID_NOT) || hasAny(t, NOT_ACCESS)) continue;
        var sc = (EID_ACC_RE.test(t) ? 4 : 1) + ((b.tagName === 'BUTTON' || b.tagName === 'INPUT') ? 1 : 0);
        if (sc > bestSc) { best = b; bestSc = sc; }
      }
      if (best) return { el: best, how: 'button' };
      // 2) sabse chhota dabba jisme eIdentifier ho (Cl@ve Movil / Permanente / EU nahi) => uska Access / Acceder button
      var cards = eidDeepAll('section, article, div, li, form, fieldset').map(function (c) { return { c: c, t: nrm(c.textContent) }; })
        .filter(function (x) { return x.t.length < 600 && hasAny(x.t, EID_KW) && !hasAny(x.t, EID_NOT); })
        .sort(function (a, b) { return a.t.length - b.t.length; });
      for (var c = 0; c < cards.length; c++) {
        var cb = Array.from(cards[c].c.querySelectorAll(BTN)).filter(function (x) { return eidUsable(x) && !hasAny(eidTxt(x), NOT_ACCESS); });
        var pick = cb.filter(function (x) { return EID_ACC_RE.test(eidTxt(x)); })[0] || (cb.length === 1 ? cb[0] : null);
        if (pick) return { el: pick, how: 'card' };
      }
      // 3) markup: Cl@ve mein certificate wala IdP "AFIRMA"
      var af = eidDeepAll('[onclick*="afirma" i], button[value*="afirma" i], input[value*="afirma" i], [data-idp*="afirma" i], [data-value*="afirma" i], a[href*="afirma" i]')
        .filter(function (x) { return eidUsable(x) && (/^(BUTTON|INPUT|A)$/.test(x.tagName) || x.hasAttribute('onclick') || x.getAttribute('role') === 'button'); });
      if (af.length) return { el: af[0], how: 'afirma' };
      return null;
    }
    function eidArmNavWatch() {   // click ke baad navigation shuru hui? (form submit / link / location) \u2014 hui ho to dobara click NAHI (SAML session kharab na ho)
      if (window.__CLAVE_NAVW__) return;
      window.__CLAVE_NAVW__ = true;
      var mark = function () { window.__CLAVE_NAV_AT__ = Date.now(); };
      try { window.addEventListener('beforeunload', mark, true); } catch (e) {}
      try { window.addEventListener('pagehide', mark, true); } catch (e) {}
      try { document.addEventListener('submit', mark, true); } catch (e) {}
      try { if (window.navigation && typeof window.navigation.addEventListener === 'function') window.navigation.addEventListener('navigate', mark); } catch (e) {}
    }
    function eidNet() { try { return performance.getEntriesByType('resource').filter(function (x) { return x.initiatorType === 'xmlhttprequest' || x.initiatorType === 'fetch'; }).length; } catch (e) { return 0; } }
    function eidClick(hit) {
      eidClicks++;
      eidArmNavWatch();
      var t0 = Date.now(), n0 = eidNet(), waited = false;
      L('STEP4 eIdentifier click #' + eidClicks + ' (' + hit.how + '): "' + eidTxt(hit.el).substring(0, 60) + '"', '#00ff88');
      humanTapSync(hit.el, { once: true });
      function check() {
        if ((window.__CLAVE_NAV_AT__ || 0) >= t0) { L('eIdentifier: page aage ja raha hai \u2014 certificate auto-select', '#00ff88'); tryCertSelect(1); return; }
        var again = eidButton();
        if (!again) { L('eIdentifier: button ab nahi dikhta \u2014 aage', '#00ff88'); tryCertSelect(1); return; }
        if (!waited && eidNet() > n0) { waited = true; L('eIdentifier: site request bhej rahi hai \u2014 thoda aur intezar', '#ff8800'); setTimeout(check, EID_CHECK_MS); return; }
        if (eidClicks < EID_MAX_CLICKS) { L('eIdentifier: click ke baad page wahi \u2014 dobara click', '#ff8800'); eidClick(again); return; }
        L('eIdentifier: ' + EID_MAX_CLICKS + ' click ke baad bhi page wahi', '#ff4444');
        showBanner('eIdentifier ' + EID_MAX_CLICKS + ' dafa dabaya, page aage nahi gaya \u2014 "Access eIdentifier" haath se dabao', '#cc4400');
      }
      setTimeout(check, EID_CHECK_MS);
    }

    // \u2500\u2500 tryPasarela: click eIdentifier ONLY, never Cl@ve Movil \u2500\u2500
    function tryPasarela(attempt) {
      attempt = attempt || 1;
      var found = false;

      if (mode === 'PIN' || mode === 'MOVIL') {
        // v2.29.4: sirf method-selection page par; naya page (2026): card "Cl@ve M\u00f3vil \u2014 Includes/Incluye Cl@ve PIN" + button "Access Cl@ve M\u00f3vil"
        if (!isMethodPage()) {
          if (attempt < 4) { setTimeout(function(){ tryPasarela(attempt + 1); }, humanPause(900,1300)); return; }
          L('STEP4: method-selection page nahi (Cl@ve login ka agla page) \u2014 kuch nahi dabaya', '#ff8800');
          showBanner('Cl@ve M\u00f3vil login: DNI/NIE daal kar app se approve karo (ye page khud karo)', '#006600');
          return;
        }
        found = clickClaveMovil();
        if (!found) found = clickExtended(
          ['cl@ve movil', 'clave movil', 'cl@ve pin', 'clave pin', 'pin', 'movil'],
          ['eidentifier', 'e-identifier', 'permanent', 'eu citizen', 'apple', 'google play', 'register', 'registr']
        );
      } else if (mode === 'PERMANENTE') {
        found = clickExtended(
          ['permanente', 'cl@ve permanente', 'clave permanente',
           'permanent cl@ve', 'permanent clave', 'access permanent',
           'acceso permanente', 'contrase\u00f1a'],
          ['movil', 'pin', 'eidentifier', 'eu citizen', 'certificate']
        );
        // Strategy 2: direct querySelector for "Permanent" button
        if (!found) {
          var allPerm = Array.from(document.querySelectorAll(
            'button, input[type=button], input[type=submit], a, div[role=button]'
          ));
          for (var pi = 0; pi < allPerm.length; pi++) {
            var pel = allPerm[pi];
            var pt = (pel.textContent || '').toLowerCase().trim();
            if (pt.includes('permanent') && !pt.includes('movil') && !pt.includes('pin') && !pt.includes('eidentifier')) {
              L('PERM STRAT2 click: "' + pt.substring(0,60) + '"', '#00ff88');
              humanTapSync(pel);   // v2.29.4 fix: pehle "phumanTapSync(el); p" \u2014 undefined => ReferenceError
              found = true;
              break;
            }
          }
        }
        // Strategy 3: card containing "permanent" text
        if (!found) {
          var permCards = Array.from(document.querySelectorAll('section, article, div, li'));
          for (var pci = 0; pci < permCards.length; pci++) {
            var pc = permCards[pci];
            var pct = (pc.textContent || '').toLowerCase();
            if (pct.includes('permanent') && !pct.includes('movil') && !pct.includes('eidentifier')) {
              var pcBtn = pc.querySelector('button, input[type=button], input[type=submit], a[role=button], a');
              if (pcBtn && (pcBtn.textContent || '').toLowerCase().includes('permanent')) {
                L('PERM STRAT3 card click: "' + (pcBtn.textContent||'').substring(0,60) + '"', '#00ff88');
                humanTapSync(pcBtn);
                /* humanTapSync already fired */
                found = true;
                break;
              }
            }
          }
        }
      } else {
        // CERTIFICADO / eIdentifier \u2014 DEFAULT
        // v2.29.5.1: SIRF v2.29.11 wala logic \u2014 asli "Access eIdentifier" button (eidButton), ek click, phir check.
        //   eidClick khud sambhalta hai: page aage gaya => certificate auto-select; page wahi => dobara (max EID_MAX_CLICKS).
        //   Purani v2.29.5 strategies (clickExtended / text match / sabse chhota card \u2014 card / section / article par click) HATA di.
        var eHit = eidButton();
        if (eHit) { eidClick(eHit); return; }
        // button abhi nahi mila (page ban raha ho) => found = false => neeche retry (max 10 koshish), phir banner
      }

      if (!found && attempt < 10) {
        L('Pasarela eIdentifier not found \u2014 retry ' + attempt, '#ff8800');
        setTimeout(function(){ tryPasarela(attempt + 1); }, humanPause(900,1300));
      } else if (!found) {
        var modeLabel = (mode === 'PIN' || mode === 'MOVIL') ? 'Cl@ve M\u00f3vil/PIN' : (mode === 'PERMANENTE') ? 'Permanent Cl@ve' : 'eIdentifier';
        showBanner('Boton ' + modeLabel + ' no encontrado. Pulsa manualmente.', '#cc4400');
      } else if (mode === 'PIN' || mode === 'MOVIL' || mode === 'PERMANENTE') {
        // v2.29.4: Cl@ve Movil / Permanente ke baad certificate wala auto-select nahi (pehle galat "Selecciona tu certificado" banner aata tha)
        L('STEP4 ' + mode + ' clicked \u2014 ab login khud karo', '#00ff88');
        showBanner(mode === 'PERMANENTE' ? 'Cl@ve Permanente: user / password daal kar login karo' : 'Cl@ve M\u00f3vil: DNI/NIE daal kar app se approve karo', '#006600');
      }
      // v2.29.5.1: purana "eIdentifier clicked \u2014 cert auto-select" wala hissa hata diya \u2014 eIdentifier ka certificate auto-select ab eidClick() karta hai
    }

    S(humanPause(1200,1800)).then(function(){ tryPasarela(1); });
  }

  // STEP 5 \u2014 acEntrada: autofill NIE, Nombre, Pa\u00eds \u2192 Aceptar
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function step5_Autofill() {
    if (gateStep(step5_Autofill, 'STEP5')) return;
    L('STEP5 acEntrada \u2192 Autofill', '#0088ff');
    // v2.9.0 relay roles
    if (relayRole() === 'R') { relayR_step5(); return; }
    var _W = relayRole() === 'W';
    if (_W) { ssDel('__NIE_BOOK_RELOAD__'); window.__NIE_VOICE_DONE__ = true; }   // v2.22: W bhi random-NIE probe karta hai
    ssDel('__BOOK_REACHED__'); ssDel('__OF2__');      // v2.29.5.12 / v2.29.5.13: nayi pass shuru \u2014 pichli pass ka "booking page tak pahuncha" nishan khatam

    // \u2500\u2500 v103: NIE page (Con Cl@ve ke baad) = PKT RELOAD yahan hai \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
    // "No hay citas" text ho \u2192 NIE page PKT seconds par reload hota rahe jab tak office open na ho.
    // Text hat jaye (office open) \u2192 VOICE alert \u2192 data auto-fill \u2192 1000ms baad Aceptar \u2192 aage.
    // v110: random-NIE probe office open/band se beparwah \u2014 NIE form maujood ho to seedha aage (loop nahi)
    var _probeGo = ssGet('__PROBE_NEXT__') === '1' && !!(document.querySelector('input[name*=IdCitado]') || document.querySelector('input[id*=IdCitado]'));
    if (noCitaTextOnPage() && !_probeGo && !_W) {
      if (window.__NIE_PKT_LOCK__) return;
      window.__NIE_PKT_LOCK__ = true;
      try { sessionStorage.removeItem('__NIE_BOOK_RELOAD__'); } catch (e) {} // v107: reload ke baad office band => flag saaf, HOME IP + PKT reload
      // v106: NIE page par refresh hamesha HOME IP se (agar booking IP par reh gaya ho to wapas; same IP rehti hai)
      proxySwitch('HOME', 2500);
      var _nieWait = pktMsUntilNext();
      var _nieSecs = (window.__PKT_SECONDS__ || []).join(',');
      L('STEP5: No hay citas on NIE page \u2014 PKT reload in ' + _nieWait + 'ms [' + _nieSecs + ']', '#ff8800');
      showBanner('\ud83d\udd04 No hay citas \u2014 NIE page PKT second par reload hoga (office open hone tak)...', 'linear-gradient(135deg,#884400,#442200)');
      var _nieReloadTimer = setTimeout(function() {
        clearInterval(_nieWatch);
        L('STEP5: PKT reload now', '#888888');
        window.location.reload();
      }, _nieWait);
      // Agar page reload ke bina "no hay citas" hat jaye (page dynamically badle) \u2192 reload cancel, aage chalo
      var _nieWatch = setInterval(function() {
        if (noCitaTextOnPage()) return;
        clearInterval(_nieWatch);
        clearTimeout(_nieReloadTimer);
        window.__NIE_PKT_LOCK__ = false;
        L('STEP5: No hay citas gone \u2014 office open, proceeding', '#00ff88');
        step5_Autofill();
      }, 250);
      return;
    }
    // v107 FLOW: office open (no hay citas text gaya)
    //   1) nayi IP connect + VERIFY (jab tak connect na ho kuch nahi hota)
    //   2) NIE page FORAN reload (nayi IP se)
    //   3) reload ke baad office open => NIE foran fill, 1000ms baad Aceptar
    //      reload ke baad office band ("no hay citas") => upar wali branch: HOME (reload) IP wapas + PKT reload dobara shuru
    var _bookReloadAt = 0;
    try { _bookReloadAt = parseInt(sessionStorage.getItem('__NIE_BOOK_RELOAD__') || '0', 10) || 0; } catch (e) {}
    var _afterBookReload = _bookReloadAt && (Date.now() - _bookReloadAt) < 90000;
    if (ssGet('__PROBE_NEXT__') === '1' && !window.__NIE_VOICE_DONE__) {
      // v109: random-NIE probe \u2014 usi booking IP se, koi reload nahi, seedha fill \u2192 Salir/no-hay-citas page tak
      window.__NIE_VOICE_DONE__ = true; window.__NIE_BOOK_WAIT__ = true; window.__NIE_FAST_FILL__ = true;
      showBanner('\ud83e\uddea Probe: IP confirm ho rahi hai, phir random NIE (reload nahi)...', 'linear-gradient(135deg,#004488,#002244)');
      proxyBookUntilConnected(1).then(function () { window.__NIE_BOOK_WAIT__ = false; step5_Autofill(); });
      return;
    }
    if (_afterBookReload && !window.__NIE_VOICE_DONE__) {
      try { sessionStorage.removeItem('__NIE_BOOK_RELOAD__'); sessionStorage.removeItem('__BOOK_WAF_TRIES__'); } catch (e) {}
      window.__NIE_VOICE_DONE__ = true;
      window.__NIE_FAST_FILL__ = true;
      L('STEP5: nayi IP se reload ke baad bhi office OPEN \u2192 NIE foran fill', '#00ff88');
      showBanner('\u2705 Office open (nayi IP) \u2014 NIE fill ho raha hai...', 'linear-gradient(135deg,#006633,#003318)');
      step5_Autofill();
      return;
    }
    if (!window.__NIE_VOICE_DONE__) {
      window.__NIE_VOICE_DONE__ = true;
      window.__NIE_BOOK_WAIT__ = true;
      // v108: voice alert hata diya (reload late karta tha)
      L('STEP5: office open \u2192 nayi IP connect + verify (NIE fill ruka hua)...', '#00ff88');
      showBanner('\u23f3 Office open \u2014 nayi IP connect ho rahi hai, confirm hone par reload...', 'linear-gradient(135deg,#004488,#002244)');
      proxyBookUntilConnected(1).then(function (ok) {
        L('STEP5: booking IP ' + (ok ? 'CONNECTED' : 'verify nahi hui') + ' \u2192 foran NIE page reload', '#00ff88');
        try { sessionStorage.setItem('__NIE_BOOK_RELOAD__', String(Date.now())); } catch (e) {}
        window.location.reload();
      });
      return;
    }
    if (window.__NIE_BOOK_WAIT__) return; // IP connect + reload ka intezar

    var c = C();
    var nie    = c.nie || c.f_nie || '';
    // v108: random-NIE probe (sirf IP bar bar "no hay citas" de to) \u2014 NIE badal kar sirf Solicitar cita tak dekhte hain
    try {
      if (ssGet('__PROBE_ACTIVE__') === '1') {
        if (ssGet('__PROBE_FILLED__') === '1' && !window.__PROBE_FILL_PAGE__) {
          clearProbe();
          L('PROBE: random NIE par NIE-page error / wapas aa gaye \u2014 probe inconclusive, asli data se chalte hain', '#ff8800');
          showBanner('\u26a0\ufe0f Random NIE par NIE error aaya \u2014 probe cancel', 'linear-gradient(135deg,#884400,#442200)');
        } else { nie = ssGet('__PROBE_NIE__') || nie; ssSet('__PROBE_FILLED__', '1'); window.__PROBE_FILL_PAGE__ = true; }
      } else if (ssGet('__PROBE_NEXT__') === '1') {
        ssDel('__PROBE_NEXT__');
        nie = genRandomNie();
        ssSet('__PROBE_ACTIVE__', '1'); ssSet('__PROBE_NIE__', nie); ssSet('__PROBE_FILLED__', '1'); window.__PROBE_FILL_PAGE__ = true;
        L('PROBE: random NIE laga raha hoon', '#00aaff');
        showBanner('\ud83e\uddea Probe: IP check chal raha hai', 'linear-gradient(135deg,#004488,#002244)');
      }
    } catch (e) {}
    var nombre = [c.nombre||'', c.apellido1||'', c.apellido2||''].filter(Boolean).join(' ');
    var pais   = c.pais || '';
    var fnac   = c.fnac || c.fechaNacimiento || '';

    // \u2500\u2500 Detect document type by regex pattern \u2500\u2500
    // NIE:      [A-Z][0-9]{7}[A-Z]   e.g. X1234567L  (starts X/Y/Z + 7 digits + letter)
    // DNI:      [0-9]{8}[A-Z]         e.g. 87654321H  (8 digits + letter)
    // Passport: [A-Z0-9]{6,9}         everything else (e.g. P9876543, AB123456)
    function detectDocType(doc) {
      if (!doc) return 'DNI';
      var d = doc.trim().toUpperCase();
      if (/^[XYZ][0-9]{7}[A-Z]$/.test(d)) return 'NIE';
      if (/^[0-9]{8}[A-Z]$/.test(d))       return 'DNI';
      return 'PASSPORT';
    }

    // \u2500\u2500 Extract year from fnac field \u2500\u2500
    // fnac may be: "2003", "01/01/2003", "2003-01-01"
    function extractYear(raw) {
      if (!raw) return '';
      raw = raw.trim();
      // Already a 4-digit year
      if (/^\d{4}$/.test(raw)) return raw;
      // DD/MM/YYYY
      var m1 = raw.match(/\d{2}\/\d{2}\/(\d{4})/);
      if (m1) return m1[1];
      // YYYY-MM-DD
      var m2 = raw.match(/^(\d{4})-\d{2}-\d{2}/);
      if (m2) return m2[1];
      // Last 4 digits fallback
      var m3 = raw.match(/(\d{4})/);
      if (m3) return m3[1];
      return '';
    }

    var docType   = detectDocType(nie);
    var birthYear = extractYear(fnac);
    L('Doc type detected: ' + docType + ' for: ' + nie, '#00aaff');

    // \u2500\u2500 clickDocRadio: find and double-click radio by matching keyword in its label \u2500\u2500
    function clickDocRadio(keywords) {
      var allRadios = Array.from(document.querySelectorAll('input[type=radio]'));
      for (var ri = 0; ri < allRadios.length; ri++) {
        var rLabel = (
          (document.querySelector('label[for="'+allRadios[ri].id+'"]') || {}).textContent ||
          (allRadios[ri].closest('label') || {}).textContent ||
          (allRadios[ri].parentElement || {}).textContent || ''
        ).toLowerCase().trim();
        for (var ki = 0; ki < keywords.length; ki++) {
          if (rLabel.includes(keywords[ki].toLowerCase())) {
            var radioEl = allRadios[ri];
            var rLblEl = document.querySelector('label[for="'+radioEl.id+'"]') ||
                         radioEl.closest('label');
            // First tap
            radioEl.checked = true;
            radioEl.dispatchEvent(new Event('change', {bubbles:true}));
            humanTapSync(radioEl);
            if (rLblEl) humanTapSync(rLblEl);
            // Second tap after 120ms (double tap for mobile reliability)
            setTimeout(function(el, lbl) {
              el.checked = true;
              el.dispatchEvent(new Event('change', {bubbles:true}));
              humanTapSync(el);
              if (lbl) humanTapSync(lbl);
            }.bind(null, radioEl, rLblEl), 120);
            L('Doc radio double-tapped: "' + rLabel.substring(0,40) + '" (keyword: ' + keywords[ki] + ')', '#00ff88');
            return true;
          }
        }
      }
      return false;
    }

    // Fill immediately on page load (v14.0: 0ms)
    S(window.__NIE_FAST_FILL__ ? 0 : humanPause(1000,1600)).then(function() {

      // \u2500\u2500 STEP A: Select document type radio \u2014 NIE / DNI / PASAPORTE \u2500\u2500
      // Page shows 3 radio options. Must pick the right one by docType.
      var radioSwitched = false;
      if (docType === 'NIE') {
        radioSwitched = clickDocRadio(['nie', 'n.i.e', 'n.i.e.', 'nie/tfn']);
        if (!radioSwitched) radioSwitched = clickRadioByText('nie') || clickRadioByText('N.I.E');
        L(radioSwitched ? 'NIE radio selected' : 'NIE radio NOT found \u2014 proceeding', radioSwitched ? '#00ff88' : '#ff8800');
      } else if (docType === 'PASSPORT') {
        radioSwitched = clickDocRadio(['pasaporte', 'passport']);
        if (!radioSwitched) radioSwitched = clickRadioByText('pasaporte') || clickRadioByText('PASAPORTE');
        L(radioSwitched ? 'PASAPORTE radio selected' : 'PASAPORTE radio NOT found \u2014 proceeding', radioSwitched ? '#00ff88' : '#ff8800');
      } else {
        // DNI \u2014 usually default, but explicitly click to be sure
        radioSwitched = clickDocRadio(['d.n.i', 'dni']);
        if (!radioSwitched) radioSwitched = clickRadioByText('D.N.I') || clickRadioByText('dni');
        L(radioSwitched ? 'DNI radio selected' : 'DNI radio NOT found \u2014 proceeding', radioSwitched ? '#00ff88' : '#ff8800');
      }

      // \u2500\u2500 "Copiar a datos solicitante" button (copies cert identity) \u2500\u2500
      var copiar = false;   // v2.19.7: "Copiar a datos solicitante" KABHI nahi dabana \u2014 Clave ka data form mein nahi aana chahiye

      // Short wait after radio switch for DOM update
      S(copiar ? humanPause(800,1200) : humanPause(500,900)).then(function() {

        // \u2500\u2500 Single shared list of all visible inputs (used for NIE, Nombre, A\u00f1o chain) \u2500\u2500
        var allVisInputs = Array.from(document.querySelectorAll('input'))
          .filter(function(el){
            var t = (el.type || '').toLowerCase();
            return t !== 'hidden' && t !== 'checkbox' && t !== 'radio' &&
                   t !== 'submit' && t !== 'button' && t !== 'reset' &&
                   !el.readOnly && el.offsetParent !== null;
          });
        L('Visible inputs on page: ' + allVisInputs.length + ' \u2014 ' +
          allVisInputs.map(function(e){ return (e.name||e.id||'?'); }).join(', '), '#888');

        // \u2500\u2500 NIE / Pasaporte field \u2500\u2500
        var nieEl = (
          document.querySelector('input[name*=IdCitado]') ||
          document.querySelector('input[id*=IdCitado]') ||
          document.querySelector('input[name*=txtIdCitado]') ||
          document.querySelector('input[id*=txtIdCitado]') ||
          document.querySelector('input[name*="nie" i]') ||
          document.querySelector('input[id*="nie" i]') ||
          document.querySelector('input[name*="passport" i]') ||
          document.querySelector('input[id*="passport" i]') ||
          findInputAfterLabel('D.N.I') ||
          findInputAfterLabel('Pasaporte') ||
          findInputAfterLabel('N.I.E') ||
          findInputAfterLabel('NIE') ||
          allVisInputs[0] || null
        );

        // For Pasaporte: only fill the numeric digits (skip letters/prefix)
        // e.g. "AB1234567" \u2192 fill "1234567" only
        var nieValToFill = nie;
        if (docType === 'PASAPORTE' && nie) {
          var digitsOnly = nie.replace(/[^0-9]/g, '');
          if (digitsOnly.length >= 5) {
            nieValToFill = digitsOnly;
            L('Passport: filling digits only \u2192 ' + digitsOnly, '#00aaff');
          }
        }

        // \u2500\u2500 NIE/DNI/Pasaporte: type char-by-char (human simulation) \u2500\u2500
        var nieRaw = nieValToFill ? nieValToFill.toUpperCase() : '';
        if (!nieEl) {
          L('Doc input NOT found', '#ff4444');
        }
        // typeNieChar: types nieRaw one character at a time, 80ms apart
        // After all chars typed \u2192 300ms pause \u2192 remove last 3 \u2192 retype at 150ms \u2192 600ms \u2192 Aceptar
        // (defined as named fn so retype block below can reference nieRaw safely)

        // \u2500\u2500 Nombre y apellidos \u2014 ALWAYS UPPERCASE, never paste passport number \u2500\u2500
        var nombreUpper = nombre.toUpperCase();
        var nomEl = (
          document.querySelector('input[name*=DesCitado]') ||
          document.querySelector('input[id*=DesCitado]') ||
          document.querySelector('input[name*=txtDesCitado]') ||
          document.querySelector('input[id*=txtDesCitado]') ||
          document.querySelector('input[name*="nombre" i]') ||
          document.querySelector('input[id*="nombre" i]') ||
          findInputAfterLabel('Nombre y apellidos') ||
          findInputAfterLabel('Nombre')
        );
        // Fallback: input right after NIE in shared list \u2014 but ONLY if it's not same as nieEl
        if (!nomEl && nieEl) {
          var nieIdxN = allVisInputs.indexOf(nieEl);
          if (nieIdxN >= 0 && nieIdxN + 1 < allVisInputs.length) {
            var candidate = allVisInputs[nieIdxN + 1];
            // Safety: don't use candidate if it looks like a doc/passport field
            var candName = (candidate.name + candidate.id + (candidate.placeholder||'')).toLowerCase();
            if (!/(nie|passport|pasaporte|nif|dni|doc|id)/i.test(candName)) {
              nomEl = candidate;
            }
          }
        }
        // Guard: if nomEl is same element as nieEl, skip to avoid overwriting doc number
        if (nomEl && nomEl === nieEl) {
          nomEl = null;
          L('Nombre field == NIE field \u2014 skipping nombre fill to avoid overwrite', '#ff8800');
        }
        if (nomEl && nombreUpper) {
          setV(nomEl, nombreUpper);
          L('Nombre filled (UPPERCASE): ' + nombreUpper + ' (idx=' + allVisInputs.indexOf(nomEl) + ')', '#00cc66');
        } else if (!nomEl) {
          L('Nombre input NOT found', '#ff4444');
        }

        // \u2500\u2500 A\u00f1o de nacimiento \u2014 NIE[0] \u2192 Nombre[1] \u2192 A\u00f1o[2] in same shared list \u2500\u2500
        var anoEl = null;

        // Method 1: Nombre+1 in shared list
        if (nomEl) {
          var nomIdx = allVisInputs.indexOf(nomEl);
          if (nomIdx >= 0 && nomIdx + 1 < allVisInputs.length) {
            anoEl = allVisInputs[nomIdx + 1];
            L('A\u00f1o found via Nombre+1 (idx=' + (nomIdx+1) + ')', '#00aaff');
          }
        }
        // Method 2: NIE+2 in shared list
        if (!anoEl && nieEl) {
          var nieIdxA = allVisInputs.indexOf(nieEl);
          if (nieIdxA >= 0 && nieIdxA + 2 < allVisInputs.length) {
            anoEl = allVisInputs[nieIdxA + 2];
            L('A\u00f1o found via NIE+2 (idx=' + (nieIdxA+2) + ')', '#00aaff');
          }
        }
        // Method 3: name/id/placeholder attribute
        if (!anoEl) {
          anoEl = document.querySelector('input[name*=anyo i]:not([type=hidden])') ||
                  document.querySelector('input[id*=anyo i]:not([type=hidden])') ||
                  document.querySelector('input[name*=nacimiento i]:not([type=hidden])') ||
                  document.querySelector('input[id*=nacimiento i]:not([type=hidden])') ||
                  document.querySelector('input[placeholder*=aaaa i]') ||
                  document.querySelector('input[placeholder*=yyyy i]');
          if (anoEl) L('A\u00f1o found via attribute', '#00aaff');
        }
        // Method 4: absolute 3rd in shared list
        if (!anoEl && allVisInputs[2]) {
          anoEl = allVisInputs[2];
          L('A\u00f1o found via fallback allVisInputs[2]', '#ff8800');
        }

        if (birthYear) {
          if (anoEl) {
            // Use setV then also fire keydown/keyup for Angular/React strict validators
            setV(anoEl, birthYear);
            try {
              anoEl.dispatchEvent(new KeyboardEvent('keydown', {bubbles:true}));
              anoEl.dispatchEvent(new KeyboardEvent('keyup', {bubbles:true}));
              anoEl.dispatchEvent(new Event('input', {bubbles:true}));
              anoEl.dispatchEvent(new Event('change', {bubbles:true}));
              anoEl.dispatchEvent(new Event('blur', {bubbles:true}));
            } catch(e) {}
            L('A\u00f1o de nacimiento filled: ' + birthYear, '#00cc66');
          } else {
            L('A\u00f1o de nacimiento input NOT found \u2014 fnac field may be empty in profile', '#ff4444');
          }
        } else {
          L('A\u00f1o de nacimiento skipped \u2014 fnac not set in profile', '#ff8800');
        }

        // \u2500\u2500 Pa\u00eds de nacionalidad <select> \u2500\u2500
        if (pais) {
          var paisEl = (
            document.querySelector('select[name*=pais]') ||
            document.querySelector('select[id*=pais]') ||
            document.querySelector('select[name*=Pais]') ||
            document.querySelector('select[id*=Pais]') ||
            document.querySelector('select[name*=PAIS]') ||
            document.querySelector('select[name*=nacion]') ||
            document.querySelector('select[name*=Nacion]') ||
            document.querySelector('select[name*=country]') ||
            document.querySelector('select[id*=country]') ||
            findSelectAfterLabel('Pa\u00eds de nacionalidad') ||
            findSelectAfterLabel('Pais de nacionalidad') ||
            findSelectAfterLabel('Pa\u00eds') ||
            findSelectAfterLabel('Nacionalidad') ||
            Array.from(document.querySelectorAll('select')).find(function(s) {
              var opts = Array.from(s.options).map(function(o){ return o.text; }).join(' ').toLowerCase();
              return /angola|pakistan|colombia|marruecos|nigeria|ecuador|china|rumania|senegal|espana|espa\u00f1a/i.test(opts)
                     && s.options.length > 10;
            })
          );
          if (paisEl) {
            var ok = selByTxt(paisEl, pais);
            if (ok) {
              L('Pais filled: ' + pais, '#00cc66');
            } else {
              L('Pais "' + pais + '" NOT matched. Options: ' + Array.from(paisEl.options).slice(0,5).map(function(o){return o.text;}).join(', '), '#ff4444');
            }
          } else {
            L('Pais select NOT found', '#ff4444');
          }
        }

        // \u2500\u2500 NIE: clear field, type each char at 80ms, then remove last 3, retype at 150ms, 600ms \u2192 Aceptar \u2500\u2500
        function runNieTypeAndAceptar() {
          if (!nieRaw || nieRaw.length === 0) {
            // v2.19.7: profile mein NIE/doc number nahi \u2014 Clave ka data hargiz nahi bharna: bot STOP
            L('Profile mein NIE khali \u2014 bot STOP (Clave data nahi bharega)', '#ff4444');
            showBanner('\u26d4 Profile mein NIE nahi \u2014 bot STOP', 'linear-gradient(135deg,#aa0000,#550000)');
            try { chrome.storage.local.set({ botStopped: true }); } catch (e) {}
            try { bgSend({ type: 'SHOW_NOTIFICATION', title: '\u26d4 Cita Bot STOP', message: 'Is profile mein NIE khali hai. Naya profile chuno.' }); } catch (e) {}
            return;
          }
          if (!nieEl) {
            // No NIE \u2014 just Aceptar after 600ms
            if (_W) { wNieHoldOrGo(function () { clearNonSessionCookies('NIE'); if (!clickKwSync(['siguiente', 'aceptar', 'enviar'])) clickByText('aceptar'); }); return; }
            setTimeout(function() {
              if (nomEl && nombreUpper && !nomEl.value) setV(nomEl, nombreUpper);
              clearNonSessionCookies('NIE');
              var clicked = clickKw(['siguiente', 'aceptar', 'enviar'], 0);
              if (!clicked) clicked = clickByText('siguiente');
              if (!clicked) clickByText('aceptar');
              L('Step5: Aceptar clicked (no NIE)', '#00ff88');
            }, 1000);
            return;
          }
          // Clear the field first
          setV(nieEl, '');
          L('Doc field cleared \u2014 typing char-by-char: ' + nieRaw, '#00aaff');

          // Type each character one by one \u2014 speed from panel (delayNieSpeed ms/char)
          var _nieCharSpeed = C().delayNieSpeed || 50;
          var _nieAfterDelay = 1000; // v103: data fill ke 1000ms baad Aceptar (fixed)
          var charI = 0;
          function typeNieChar() {
            if (charI >= nieRaw.length) {
              L('Doc fully typed: ' + nieEl.value, '#00cc66');
              if (_W) {
                try { nieEl.dispatchEvent(new Event('blur', {bubbles:true})); } catch(e){}
                wNieHoldOrGo(function () {
                  if (nomEl && nombreUpper && !nomEl.value) setV(nomEl, nombreUpper);
                  clearNonSessionCookies('NIE');
                  if (!clickKwSync(['siguiente', 'aceptar', 'enviar'])) clickByText('aceptar');
                });
                return;
              }
              // 1000ms then tap empty space twice, then Aceptar
              setTimeout(function() {
                // Tap empty space of page twice (blur NIE field + trigger validators)
                function tapEmptySpace() {
                  var targets = [document.body, document.querySelector('main') || document.querySelector('form') || document.body];
                  targets.forEach(function(t) {
                    if (!t) return;
                    try { t.dispatchEvent(new MouseEvent('mousedown', {bubbles:true, cancelable:true})); } catch(e){}
                    try { t.dispatchEvent(new MouseEvent('mouseup',   {bubbles:true, cancelable:true})); } catch(e){}
                    try { humanTapSync(t); } catch(e){}
                  });
                  // Also blur NIE field
                  try { nieEl.dispatchEvent(new Event('blur', {bubbles:true})); } catch(e){}
                }
                tapEmptySpace();
                setTimeout(function() {
                  tapEmptySpace();
                  L('Step5: Empty space tapped twice', '#00aaff');
                  // Now click Aceptar
                  if (nomEl && nombreUpper && !nomEl.value) setV(nomEl, nombreUpper);
                  clearNonSessionCookies('NIE');
                  var clicked = clickKw(['siguiente', 'aceptar', 'enviar'], 0);
                  if (!clicked) clicked = clickByText('siguiente');
                  if (!clicked) clickByText('aceptar');
                  L('Step5: Aceptar clicked (1000ms after fill)', '#00ff88');
                }, 80);
              }, _nieAfterDelay);
              return;
            }
            var ch = nieRaw[charI];
            var newVal = nieEl.value + ch;
            // Fire keydown
            try { nieEl.dispatchEvent(new KeyboardEvent('keydown', {key: ch, bubbles: true, cancelable: true})); } catch(e){}
            // Set value via React/Angular-safe setter
            var nd = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
            if (nd) nd.set.call(nieEl, newVal); else nieEl.value = newVal;
            // Fire keypress, input, keyup
            try { nieEl.dispatchEvent(new KeyboardEvent('keypress', {key: ch, bubbles: true, cancelable: true})); } catch(e){}
            try { nieEl.dispatchEvent(new Event('input', {bubbles: true})); } catch(e){}
            try { nieEl.dispatchEvent(new KeyboardEvent('keyup', {key: ch, bubbles: true, cancelable: true})); } catch(e){}
            try { if (window.jQuery) window.jQuery(nieEl).trigger('input').trigger('change'); } catch(e){}
            L('Doc type[' + charI + ']: ' + nieEl.value, '#00cc66');
            charI++;
            setTimeout(typeNieChar, _nieCharSpeed);
          }
          setTimeout(typeNieChar, _nieCharSpeed);
        }
        runNieTypeAndAceptar();
      });
    });
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // STEP 6 \u2014 acValidarEntrada: click "Solicitar Cita" (AUTO)
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function step6_SolicitarCita() {
    if (gateStep(step6_SolicitarCita, 'STEP6')) return;
    if (window.__STEP6_SENT__) { L('STEP6: guard \u2014 already clicked', '#888888'); return; }
    // v2.10: W mobile \u2014 R ka taaza signal na ho to Solicitar Cita button par ruko
    if (relayRole() === 'W' && !window.__RL_S6_GO__) {
      if (window.__RL_S6_HOLD__ || window.__RL_S6_CHK__) return;
      if (wSecondPass() && ssGet('__PROBE_ACTIVE__') !== '1') {     // v2.29.5.12: doosri pass \u2014 hamesha yahin R ke signal ka intezar (taaza signal ho to foran)
        window.__RL_S6_HOLD__ = true;
        L('STEP6: doosri pass \u2014 Solicitar Cita par R ke signal ka intezar', '#ff8800');
        relayW_hold(function () { step6SignalClick(); }, 'SOLICITAR');
        return;
      }
      window.__RL_S6_CHK__ = true;
      var _goAt = parseInt(ssGet('__RL_GO_AT__') || '0', 10) || 0;
      relayAsk('state', 1500).then(function (st) {
        window.__RL_S6_CHK__ = false;
        var l = (st && st.last) || {}, c = l.R_CONFIRMED, cl = l.R_CLOSED, rs = l.R_STATUS;
        // v2.13: Aceptar ke foran baad R ne "office band" bataya => Solicitar Cita click NAHI, signal ka intezar
        // v2.16: R abhi Cl@ve/NIE page par hai (R_STATUS taaza) AUR office band bata raha hai => Solicitar Cita par ruko.
        //        R NIE page par nahi (status purana/nahi) ya office open hai => foran Solicitar Cita click.
        var rOnNie = !!(rs && rs.age < 6000);
        var closed = rOnNie && rs.open === false;
        if (!closed) { window.__RL_S6_GO__ = true; step6DoClick(); return; }
        window.__RL_S6_HOLD__ = true;
        L('STEP6: office band / signal nahi \u2014 Solicitar Cita par ruka, R ke naye signal ka intezar', '#ff8800');
        relayW_hold(function () { step6SignalClick(); }, 'SOLICITAR');
      });
      return;
    }
    step6DoClick();
  }
  // v2.29.5.19: R ka signal mila (Solicitar par intezar ke baad) => FORAN click \u2014 page-ready gate NAHI.
  //   Pehle signal ke baad bhi step6 dobara "page ready?" gate se guzarta tha: asli site par lambe intezar ke baad jQuery ki koi request
  //   latki rehti (jQuery.active > 0) => bot 30 s tak "page load ka wait" karta, banner "SIGNAL mila" dikhta magar Solicitar Cita click nahi hota.
  //   NIE page par signal seedha click karta tha (gate nahi) \u2014 isi liye wahan chalta tha. Ab Solicitar par bhi bilkul waisa.
  function step6SignalClick() {
    window.__S6_SIGNAL__ = true;
    window.__RL_S6_GO__ = true; window.__RL_S6_HOLD__ = false; window.__STEP6_SENT__ = false; window.__STEP6_TRIES__ = 0;
    L('STEP6: R ka signal \u2192 Solicitar Cita FORAN (gate ke bagair)', '#00ff88');
    step6DoClick();
  }
  // asli "Solicitar Cita" button (link / menu ka text nahi)
  function solicitarBtnEl() {
    var els = Array.from(document.querySelectorAll('input[type=submit],input[type=button],button,a'));
    var txt = function (b) { return (b.value || b.textContent || b.title || '').toLowerCase().replace(/\s+/g, ' ').trim(); };
    var vis = function (b) { try { var r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; } catch (e) { return true; } };
    return els.find(function (b) { return b.tagName !== 'A' && txt(b) === 'solicitar cita' && vis(b); }) ||
           els.find(function (b) { return txt(b) === 'solicitar cita' && vis(b); }) ||
           els.find(function (b) { return b.tagName !== 'A' && txt(b).indexOf('solicitar cita') === 0 && vis(b); }) || null;
  }
  function step6DoClick() {
    if (window.__STEP6_SENT__) { L('STEP6: guard \u2014 already clicked', '#888888'); return; }
    window.__STEP6_SENT__ = true;
    L('STEP6 \u2192 Solicitar Cita (clicking...)', '#0088ff');
    // v2.29.5.20: signal wale click se pehle cookies clear NAHI (lambe intezar ke baad site ki WAF cookie zaroori \u2014 clear karke bhejne par "URL rejected" / IP block)
    if (!window.__S6_SIGNAL__) clearNonSessionCookies('SolicitarCita');
    // v108: Con Cl@ve ke baad Solicitar cita tak pahunch gaye => IP +1 aur Data +1 (fire-and-forget, click ko nahi rokta)
    if (!window.__STEP6_COUNTED__) {
      window.__STEP6_COUNTED__ = true;
      var _pr = ssGet('__PROBE_ACTIVE__') === '1';
      bgCall({ type: 'CITA_COUNT', probe: _pr }, 3000);
      if (_pr) { ssSet('__PROBE_AFTER_SOLICITAR__', '1'); ssSet('__PROBE_SOL_AT__', String(Date.now())); } else ssSet('__SOL_CLICKED__', '1');
    }
    // v2.29.5.20: EK hi click. Pehle: (1) har click 3 dafa chalta tha (touch-click + el.click + jQuery), (2) page 3.5 s mein na badle to dobara click \u2014
    //   office open hote hi site dheemi hoti hai (rush) => har 3.5 s nayi POST, har nayi POST pichli ko kaat deti => page kabhi na khulta aur
    //   6 x 3 request => WAF "IP block" => Provincia page. Ab: ek click; site ne page mangwa liya (navigation shuru) to INTEZAR \u2014 dobara click nahi.
    //   Sirf tab dobara jab 5 s mein navigation shuru hi na ho (click laga hi nahi) \u2014 zyada se zyada 2 dafa aur.
    var _sb = solicitarBtnEl(), _at = Date.now();
    var clicked = _sb ? (L('KW-CLICK: "solicitar cita" (1 click)', '#00ff88'), humanTapSync(_sb, { once: true })) : clickKwSync(['solicitar cita']);
    if (!clicked) {
      L('STEP6: button not found \u2014 retrying in 1s', '#ff8800');
      window.__STEP6_SENT__ = false;
      setTimeout(step6DoClick, 1000);
      return;
    }
    L('STEP6: Solicitar Cita clicked!', '#00ff88');
    var _try = (window.__STEP6_TRIES__ = (window.__STEP6_TRIES__ || 0) + 1);
    setTimeout(function () {
      try {
        if (location.pathname.indexOf('acValidarEntrada') < 0) return;
        if (window.__NAV_AT__ && window.__NAV_AT__ >= _at) { L('STEP6: site page la rahi hai (dheemi) \u2014 intezar, dobara click NAHI', '#00aaff'); return; }
        if (!solicitarBtnVisible() || _try >= 3) return;
        L('STEP6: 5 s mein page ne harkat nahi ki (click nahi laga) \u2014 dobara EK click (#' + (_try + 1) + ')', '#ff8800');
        window.__STEP6_SENT__ = false; window.__RL_S6_GO__ = true;
        if (_try >= 2) { var el = solicitarBtnEl(); if (el && el.form && !(window.__NAV_AT__ >= _at)) { window.__STEP6_SENT__ = true; try { el.form.requestSubmit ? el.form.requestSubmit(el) : el.form.submit(); } catch (e) { try { el.form.submit(); } catch (e2) {} } return; } }
        step6DoClick();
      } catch (e) {}
    }, 5000);
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // STEP 7 \u2014 acCitar: Select Oficina \u2192 LIBRE + S\u00cd
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550

  // \u2500\u2500 hasCitasOnPage: check if any cita radio cards exist \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function hasCitasOnPage() {
    // FIX v57: walk UP 8 levels \u2014 date may be in sibling TD or grandparent, not just closest()
    var radios = Array.from(document.querySelectorAll('input[type=radio]:not([disabled])'));
    for (var i = 0; i < radios.length; i++) {
      var node = radios[i];
      for (var up = 0; up < 8; up++) {
        node = node.parentElement;
        if (!node) break;
        if (/\d{2}\/\d{2}\/\d{4}/.test(node.textContent || '')) return true;
      }
    }
    return false;
  }

  function rapidReloadOficina(oficName) {
    if (window.__OFIC_RELOAD_LOCK__) return;

    // \u2500\u2500 GUARD v70: Never reload if LIBRE table OR cita radio cards are present \u2500\u2500
    var _hasLibreCell = Array.from(document.querySelectorAll('td')).some(function(td) {
      return td.textContent.trim().toUpperCase() === 'LIBRE' || td.textContent.trim().toUpperCase() === 'OCUPADO';
    });
    if (_hasLibreCell) {
      L('rapidReloadOficina: LIBRE table on page \u2014 NO reload, letting clickLibreAndConfirm handle', '#00ff88');
      return;
    }
    if (hasCitasOnPage()) {
      L('rapidReloadOficina: Cita radio cards on page \u2014 NO reload, letting step7_proceed handle', '#00ff88');
      return;
    }

    // \u2500\u2500 PANEL SWITCH: if auto-reload is OFF, do NOT self-reload \u2014 wait for user \u2500\u2500
    // (manual reload via panel "Reload Now" button or F5 will re-run this same
    // selection flow automatically, so prefer-oficina select + Siguiente still works)
    if (!ofAutoReloadOn()) {
      L('Oficina not found: "' + oficName + '" \u2014 AUTO RELOAD is OFF, waiting for manual reload...', '#ff8800');
      showBanner('\u23f8 Oficina "' + oficName + '" not found \u2014 Auto Reload OFF hai. Panel se "Reload Now" dabao ya F5 karo.', 'linear-gradient(135deg,#884400,#442200)');
      return;
    }

    // v103: Step 7 par PKT reload hata diya \u2014 oficina nahi mili to flow shuru se restart.
    // PKT-second reload ab sirf Con Cl@ve ke baad NIE page (Step 5) par hota hai.
    restartFromStart('Oficina "' + oficName + '" not found (Step 7)');
  }

  // \u2500\u2500 getOficinaSel: find the office <select> on page \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function getOficinaSel() {
    var s = Array.from(document.querySelectorAll('select')).find(function(s){
      return /(oficin|centro|lugar|comisaria)/i.test(
        s.id + s.name +
        (s.previousElementSibling ? s.previousElementSibling.textContent : '') +
        s.textContent.substring(0, 100)
      );
    });
    // Fallback: any visible select
    if (!s) s = Array.from(document.querySelectorAll('select')).find(function(s){
      return s.offsetParent !== null;
    });
    return s || null;
  }

  // \u2500\u2500 hasRealOptions: true if dropdown has real choices beyond placeholder \u2500\u2500\u2500\u2500\u2500
  function hasRealOptions(sel) {
    if (!sel) return false;
    return Array.from(sel.options).some(function(o){
      return o.value && o.value !== '' && o.value !== '0' &&
             o.text.trim() !== '' &&
             !o.text.toLowerCase().includes('seleccione') &&
             !o.text.toLowerCase().includes('seleccionar') &&
             !o.text.toLowerCase().includes('cualquier');
    });
  }

  function step7_Citar() {
    if (probeGuard('STEP7')) return;      // v2.28.9: random NIE (probe) se office / date select nahi hoga
    L('STEP7 acCitar', '#0088ff');
    var c = C();

    // \u2500\u2500 EARLY EXIT: If CITA date radio cards are already on this page, skip oficina logic \u2500\u2500
    // This happens when the site skips the oficina step and goes straight to date selection
    if (hasCitasOnPage()) {
      L('STEP7: CITA cards detected \u2014 proceeding', '#00ff88');
      showBanner('\u2705 Citas disponibles \u2014 seleccionando fecha autom\u00e1ticamente...', 'linear-gradient(135deg,#006600,#004400)');
      S(500).then(function() { step7_proceed(c); });
      return;
    }

    // FIX v66: If LIBRE table already on page \u2192 skip calendar logic, go straight to click
    var _hasLibreNow = Array.from(document.querySelectorAll('td')).some(function(td) {
      return td.textContent.trim().toUpperCase() === 'LIBRE';
    });
    if (_hasLibreNow) {
      L('STEP7: LIBRE table detected \u2014 skipping calendar, clicking LIBRE directly', '#00ff88');
      clickLibreAndConfirm();
      return;
    }

    // FIX v32-fix8: Calendar + LIBRE on same page \u2014 click day then LIBRE
    if (isCalendarPage()) {
      L('STEP7: Calendar page -- clicking date in range', '#00ff88');
      var calClicked = clickCalendarDateInRange();
      if (calClicked) {
        // LIBRE table may already be present OR appear after calendar click
        function checkAndClickLibre2() {
          if (__LIBRE_CLICKED__) return;
          var hasLibreNow = Array.from(document.querySelectorAll('td')).some(function(el){
            return el.textContent.trim().toUpperCase() === 'LIBRE';
          });
          if (hasLibreNow) { L('CAL->LIBRE: clicking LIBRE', '#00ff88'); clickLibreAndConfirm(); }
        }
        setTimeout(checkAndClickLibre2, 500);
        var _calIv = 0, _calTries = 0;
        _calIv = setInterval(function() {
          _calTries++;
          if (__LIBRE_CLICKED__) { clearInterval(_calIv); return; }
          checkAndClickLibre2();
          if (_calTries > 10) { clearInterval(_calIv); __CALENDAR_CLICKED__ = false; }
        }, 500);
        return;
      }
    }
    var ofic = (c.oficina || '').trim();
    var AUTO_KEYWORDS = ['cualquier', 'any', 'auto', 'primera', '*'];
    // v92 FIX: Treat literal "empty" / "vac\u00edo" / "vacio" text (case-insensitive) as TRULY empty.
    // Previously if user typed "Empty" in the panel, isEmpty was false \u2192 bot entered MODE C
    // (specific oficina), tried to find an oficina named "Empty", failed, and kept reloading.
    // Now: "empty", "Empty", "EMPTY", "vac\u00edo", "vacio" all \u2192 isEmpty = true \u2192 bot stays idle
    // and waits for user to manually select + click Siguiente (no reload).
    var _oficLower = ofic.toLowerCase();
    var _EMPTY_WORDS = ['empty', 'vac\u00edo', 'vacio', 'vac\u00eda', 'vacia', 'ninguna', 'ninguno', 'none', 'n/a', 'null'];
    var isEmpty = (ofic === '' || ofic === null || ofic === undefined || _EMPTY_WORDS.indexOf(_oficLower) !== -1);
    var isCualquier = !isEmpty && AUTO_KEYWORDS.some(function(kw){ return _oficLower.includes(kw); });

    // \u2500\u2500 FAST PATH: if oficina dropdown already has the correct value selected \u2192 200ms Siguiente \u2500\u2500
    function isAlreadySelected() {
      if (isEmpty || isCualquier) return false; // never skip for auto modes
      var oficSel = getOficinaSel();
      if (!oficSel) return false;
      var curOpt = oficSel.options[oficSel.selectedIndex];
      if (!curOpt) return false;
      var curVal  = (curOpt.value || '').trim();
      var curText = curOpt.text.trim().toLowerCase();
      // Must have a real value selected (not placeholder/empty)
      if (!curVal || curVal === '' || curVal === '0') return false;
      if (curText.includes('seleccione') || curText.includes('seleccionar') || curText === '') return false;
      // Match against desired office
      return curText.includes(ofic.toLowerCase().substring(0, 8)) || ofic.toLowerCase().includes(curText.substring(0, 8));
    }

    if (isAlreadySelected()) {
      L('STEP7: Oficina already selected \u2014 Siguiente', '#00ff88');
      S(0).then(function() { if (!__SIG_STEP7_SENT__) { __SIG_STEP7_SENT__ = true; clickSiguienteBtn(); } });
      return;
    }

    // Wait for dropdown to populate \u2014 use MutationObserver for instant reaction
    var waited = 0;
    var WAIT_STEP = 10;   // v46: 30\u219210ms for faster polling
    var WAIT_MAX = 200;   // v46: 800\u2192200ms max wait
    var _oficObserver = null;

    function doSelectOficina() {
      // Cleanup observer
      try { if (_oficObserver) { _oficObserver.disconnect(); _oficObserver = null; } } catch(e) {}

      var oficSel = getOficinaSel();
      var populated = hasRealOptions(oficSel);

      if (isEmpty) {
        L('Oficina empty \u2014 waiting for user to select manually', '#888888');
        try { var st = document.getElementById('__ofic_hide__'); if (st) st.remove(); } catch(e) {}
        return;
      }

      if (isCualquier && populated) { tryOficina(); return; }
      if (!isCualquier && populated && oficSel) { tryOficina(); return; }

      // Not populated yet \u2014 start observer + fallback poll
      _oficObserver = new MutationObserver(function() {
        var s2 = getOficinaSel();
        if (hasRealOptions(s2)) {
          try { _oficObserver.disconnect(); _oficObserver = null; } catch(e) {}
          tryOficina();
        }
      });
      try { _oficObserver.observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['value']}); } catch(e) {}
      // Fallback poll in case observer misses it
      setTimeout(tryOficina, 100);
    }

    function tryOficina() {
      // Check again in case CITA cards loaded while waiting for dropdown
      if (hasCitasOnPage()) {
        L('STEP7: CITA cards appeared \u2014 switching to step7_proceed', '#00ff88');
        showBanner('\u2705 Citas disponibles \u2014 seleccionando fecha...', 'linear-gradient(135deg,#006600,#004400)');
        try { if (_oficObserver) { _oficObserver.disconnect(); _oficObserver = null; } } catch(e) {}
        S(0).then(function() { step7_proceed(c); });
        return;
      }

      var oficSel = getOficinaSel();
      var populated = hasRealOptions(oficSel);

      // Still loading \u2014 wait a bit more
      if (!populated && waited < WAIT_MAX) {
        waited += WAIT_STEP;
        setTimeout(tryOficina, WAIT_STEP);
        return;
      }

      // \u2500\u2500 MODE B: empty \u2192 bot does NOTHING. No auto-select, no Siguiente, no reload.
      // v91 FIX (Issue 1): Previously this polled the dropdown and if the SITE auto-selected
      // an oficina (dropdown default), the bot treated it as "user selected" and clicked
      // Siguiente. Now: empty oficina = bot stays completely idle. User must explicitly
      // choose an oficina AND click Siguiente themselves. Bot only proceeds if CITA cards
      // or LIBRE table appear (which means site skipped oficina step).
      if (isEmpty) {
        L('STEP7: Oficina empty \u2014 bot IDLE. User must select oficina + click Siguiente manually.', '#888888');
        showBanner('\u23f3 Oficina field empty hai \u2014 bot kuch nahi karega. Panel mein oficina dalo ya manually select karke Siguiente dabao.', 'linear-gradient(135deg,#554400,#332200)');
        // Only watch for CITA cards / LIBRE table (site may skip oficina step entirely).
        // Do NOT auto-click Siguiente for any dropdown selection in empty mode.
        var _emptyPoll = 0;
        var _emptyIv = setInterval(function() {
          _emptyPoll++;
          if (!ON()) { clearInterval(_emptyIv); return; }
          // If CITA date cards appear \u2192 site skipped oficina, proceed to date selection
          if (hasCitasOnPage()) {
            clearInterval(_emptyIv);
            L('STEP7 empty: CITA cards appeared (site skipped oficina) \u2014 proceeding to date selection', '#00ff88');
            showBanner('\u2705 Citas disponibles \u2014 seleccionando fecha...', 'linear-gradient(135deg,#006600,#004400)');
            S(0).then(function() { step7_proceed(c); });
            return;
          }
          // If LIBRE table appears \u2192 proceed to click LIBRE
          var _hasLibreEmpty = Array.from(document.querySelectorAll('td')).some(function(td){
            return td.textContent.trim().toUpperCase() === 'LIBRE';
          });
          if (_hasLibreEmpty) {
            clearInterval(_emptyIv);
            L('STEP7 empty: LIBRE table appeared \u2014 clicking LIBRE', '#00ff88');
            clickLibreAndConfirm();
            return;
          }
          if (_emptyPoll > 10) clearInterval(_emptyIv); // v94: max 10 attempts
        }, 1000);
        return;
      }

      // \u2500\u2500 MODE A: "cualquier" \u2192 pick any available oficina (no reload needed) \u2500\u2500\u2500\u2500
      if (isCualquier) {
        if (populated) {
          // Guard: if this dropdown looks like a Provincia list, skip CUALQUIER
          var _isProvinciaSelect = (function() {
            var opts = Array.from(oficSel.options).map(function(o){ return o.text.toLowerCase(); }).join(' ');
            return /madrid|barcelona|albacete|alicante|zaragoza|sevilla|murcia|granada|valencia/.test(opts)
                   && !opts.includes('comisaria') && !opts.includes('oficina') && !opts.includes('cnp');
          })();
          if (_isProvinciaSelect) {
            L('CUALQUIER: skipping \u2014 dropdown is Provincia list, not Oficina', '#ff8800');
            return;
          }
          var _realOpts = Array.from(oficSel.options).filter(function(o){
            return o.value && o.value !== '' && o.value !== '0' &&
                   o.text.trim() !== '' &&
                   !o.text.toLowerCase().includes('seleccione') &&
                   !o.text.toLowerCase().includes('seleccionar') &&
                   !o.text.toLowerCase().includes('cualquier');
          });
          // Always pick second real option (index 1); fallback to first if only one exists
          var anyOpt = _realOpts.length >= 2 ? _realOpts[1] : _realOpts[0];
          // v2.29.5.23: relay W / M + panel mein "cualquier" => EK hi office ho to wohi (W aur M dono usi par), ek se zyada hon to har mobile RANDOM
          if (relayRole() === 'W' && _realOpts.length) {
            anyOpt = _realOpts[Math.floor(Math.random() * _realOpts.length)];
            L('CUALQUIER (W / M): ' + _realOpts.length + ' office mein se ' + (_realOpts.length > 1 ? 'random' : 'akela') + ' \u2192 "' + anyOpt.text.trim() + '"', '#00cc66');
          }
          if (anyOpt) {
            L('CUALQUIER: auto-selecting "' + anyOpt.text + '"', '#00cc66');
            // Force-set with native setter + all events
            oficSel.selectedIndex = anyOpt.index;
            try {
              var nd = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value');
              if (nd) nd.set.call(oficSel, anyOpt.value);
            } catch(e) {}
            ['input','change','click'].forEach(function(ev){
              try { oficSel.dispatchEvent(new Event(ev, {bubbles:true, cancelable:true})); } catch(e){}
            });
            try { if (window.jQuery) window.jQuery(oficSel).trigger('change'); } catch(e){}
            S(0).then(function() {
              if (oficSel.selectedIndex !== anyOpt.index) {
                oficSel.selectedIndex = anyOpt.index;
                try { oficSel.dispatchEvent(new Event('change',{bubbles:true})); } catch(e){}
              }
              S(0).then(function() { if (!__SIG_STEP7_SENT__) { __SIG_STEP7_SENT__ = true; clickSiguienteBtn(); } });
            });
            return;
          }
        }
        // Cualquier but no options yet \u2014 no reload for cualquier mode, just wait
        L('CUALQUIER: no options yet \u2014 waiting...', '#ff8800');
        return;
      }

      if (populated && oficSel) {
        // v91 FIX (Issue 2): Use STRICT matching \u2014 only select the EXACT oficina user typed.
        // Previously selByTxt used loose includes() and picked FIRST partial match, causing
        // the bot to select a WRONG oficina when multiple similar ones existed.
        // v95 FIX: Use selOficinaMulti \u2014 if user typed several oficina names (list or
        // space-separated), select whichever ONE of them appears in the dropdown first.
        var matched = selOficinaMulti(oficSel, ofic);
        if (matched) {
          L('Preferred oficina STRICTLY selected: "' + ofic + '"', '#00cc66');
          ['change','input'].forEach(function(ev){ try { oficSel.dispatchEvent(new Event(ev,{bubbles:true})); } catch(e){} });
          S(0).then(function() { if (!__SIG_STEP7_SENT__) { __SIG_STEP7_SENT__ = true; clickSiguienteBtn(); } });
          return;
        }
        // v91 FIX (Issue 2): Oficina NOT found \u2192 ALWAYS reload (continue until it appears).
        // Removed loose radio/text fallback (clickRadioByText/clickByText) which was matching
        // ANY element containing the oficina text and selecting wrong options.
        // Reload continues until the specific oficina appears in the dropdown.
        // v2.29.5.22: relay W / M (R ka signal mil chuka, office khula hai) \u2014 pasand ki oficina na ho to bhi jo oficina dikh rahi hai wohi lo
        //   aur aage chalo. Pehle (Auto Reload ON) shuru se restart => Provincia page => office khula hote hue cita haath se nikal jati.
        // v2.29.5.24: SIRF M mobile - W ko pasand ki oficina hi chahiye (na mile to pehle jaisa reload / restart), M jo dikhe us mein se random
        // v2.29.5.47 (v2.29.5.43 wala): W aur M DONO \u2014 office dikh gaya to pasand ki oficina na ho tab bhi jo dikhe wohi lo, Provincia par WAPAS NAHI
        if (relayRole() === 'W') {
          var _anyL = Array.from(oficSel.options).filter(function (o) {
            var t = (o.text || '').trim().toLowerCase();
            return o.value && o.value !== '0' && t && t.indexOf('seleccion') < 0 && t.indexOf('cualquier') < 0;
          });
          var _any = _anyL[Math.floor(Math.random() * _anyL.length)];     // v2.29.5.23: ek se zyada hon to random
          if (_any) {
            L('OFICINA: "' + ofic + '" list mein nahi \u2014 office khula hai, jo mili wohi: "' + _any.text.trim() + '" \u2192 Siguiente', '#00ff88');
            showBanner('\u27a1\ufe0f Pasand ki oficina nahi \u2014 "' + _any.text.trim() + '" le kar aage (office khula hai)', 'linear-gradient(135deg,#006633,#003318)');
            oficSel.selectedIndex = _any.index;
            try { var _nd = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value'); if (_nd) _nd.set.call(oficSel, _any.value); } catch (e) {}
            try { oficSel.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
            S(0).then(function () { if (!__SIG_STEP7_SENT__) { __SIG_STEP7_SENT__ = true; clickSiguienteBtn(); } });
            return;
          }
        }
        L('PREFER: "' + ofic + '" not found with strict match \u2014 reloading at PKT second (will retry)', '#ff8800');
        showBanner('\ud83d\udd04 Oficina "' + ofic + '" not found \u2014 reloading until it appears...', 'linear-gradient(135deg,#884400,#442200)');
        rapidReloadOficina(ofic);
        return;
      }

      // Dropdown exists but still only placeholder after max wait \u2192 reload to retry
      // v91 FIX (Issue 2): Removed loose radio/text fallback. Always reload to retry.
      if (oficSel && !populated) {
        L('Dropdown not populated yet \u2014 reloading to retry for "' + ofic + '"', '#ff8800');
        rapidReloadOficina(ofic);
        return;
      }

      // Last resort: only reload if prefer configured and no cita
      var _btLast = (document.body ? document.body.innerText : '').toLowerCase();
      var _noCitaLast = _btLast.includes('no hay citas disponibles') || _btLast.includes('en este momento no hay citas');
      if (!isCualquier && !isEmpty && _noCitaLast) {
        rapidReloadOficina(ofic);
      }
    }

    S(0).then(function() { doSelectOficina(); });
  }

  // \u2500\u2500 step7_proceed \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // \u2500\u2500 clickSiguienteBtn: robust Siguiente click \u2014 tries every selector strategy \u2500\u2500
  // Flow: click radio \u2192 3s wait \u2192 auto Siguiente \u2192 SI
  // NOTE: step7_proceed defined after clickSiguienteBtn below
  if (!window.__SIGUENTE_PAGE_LOCK__) window.__SIGUENTE_PAGE_LOCK__ = false; // master per-page lock (window-scoped v45)
  function clickSiguienteBtn() {
    if (probeLocked()) return false;     // v2.28.9: random NIE
    if (window.__SIGUENTE_PAGE_LOCK__) { L('clickSiguienteBtn: LOCKED \u2014 already clicked this page', '#888888'); return false; }
    window.__SIGUENTE_PAGE_LOCK__ = true;
    var kws = ['siguiente', 'continuar', 'aceptar', 'enviar'];
    // Strategy 1: input[type=submit] or button \u2014 direct DOM query
    var btns = Array.from(document.querySelectorAll(
      'input[type=submit],input[type=button],button,a'
    ));
    for (var i = 0; i < btns.length; i++) {
      var t = (btns[i].value || btns[i].textContent || btns[i].title || '').toLowerCase().trim();
      for (var j = 0; j < kws.length; j++) {
        if (t.includes(kws[j]) && t.length < 200) {
          L('SIG-CLICK strategy1: "' + t.substring(0,50) + '"', '#00ff88');
          btns[i].focus();
          humanTapSync(btns[i]);
          return true;
        }
      }
    }
    // Strategy 2: any element with onclick containing keyword
    var all2 = Array.from(document.querySelectorAll('[onclick]'));
    for (var k = 0; k < all2.length; k++) {
      var oc = (all2[k].getAttribute('onclick') || '').toLowerCase();
      var tc = (all2[k].textContent || '').toLowerCase().trim();
      for (var m = 0; m < kws.length; m++) {
        if (oc.includes(kws[m]) || tc.includes(kws[m])) {
          L('SIG-CLICK strategy2 onclick: "' + tc.substring(0,50) + '"', '#00ff88');
          humanTapSync(all2[k]);
          return true;
        }
      }
    }
    L('SIG-CLICK: no Siguiente button found!', '#ff4444');
    return false;
  }

  // Flow: click radio \u2192 3s wait \u2192 auto Siguiente \u2192 SI
  // \u2500\u2500 Notify: dates available on cita selection page \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  function notifyCitaDatePage() {
    if (window.__CITA_DATE_NOTIFIED__) return;
    window.__CITA_DATE_NOTIFIED__ = true;

    // Collect dates from CITA cards
    var dates = [];
    var radios = Array.from(document.querySelectorAll('input[type=radio]:not([disabled])'));
    radios.forEach(function(r) {
      var card = r.closest('div,li,tr,label') || r.parentElement;
      if (!card) return;
      var m = card.textContent.match(/(\d{2}\/\d{2}\/\d{4})/);
      var h = card.textContent.match(/(\d{2}:\d{2})/);
      if (m) dates.push(m[1] + (h ? ' ' + h[1] : ''));
    });
    var dateStr = dates.length ? dates.join(' | ') : 'Fecha disponible';

    // Play alert ringtone (urgent ascending pattern)
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      function beep(freq, start, dur) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination);
        o.frequency.value = freq;
        o.type = 'sine';
        g.gain.setValueAtTime(0.7, ctx.currentTime + start);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
        o.start(ctx.currentTime + start);
        o.stop(ctx.currentTime + start + dur + 0.05);
      }
      // Urgent pattern: ascending triple beep x2
      beep(880,  0.00, 0.10); beep(1047, 0.13, 0.10); beep(1319, 0.26, 0.18);
      beep(880,  0.55, 0.10); beep(1047, 0.68, 0.10); beep(1319, 0.81, 0.18);
    } catch(e) {}

    // Send to background for status bar notification
    try {
      chrome.runtime.sendMessage({
        type: 'CITA_DATE_FOUND',
        profile: C(),      // v2.29.5.6: pehle 'c' (kahin define nahi tha)
        dates: dateStr
      });
    } catch(e) {}
  }

  function step7_proceed(c) {
    if (probeLocked()) return;     // v2.28.9: random NIE se date select nahi hogi
    // LOCK: prevent double-call from observer + early exit both triggering
    if (window.__STEP7_RUNNING__) {
      L('STEP7: already running \u2014 skip duplicate call', '#888888');
      return;
    }
    window.__STEP7_RUNNING__ = true;

    // Notify user that date selection page is showing
    notifyCitaDatePage();

    // \u2500\u2500 Date range from config \u2014 cita cards use ONLY c4_start/c4_end.
    // v79.1 FIX: previously fell back to s4_start/s4_end (the LIBRE-table
    // range) when c4 was empty \u2014 that caused the bot to proceed on the CITA
    // card page using a range meant for a completely different page/step.
    var cfg = c || C();
    var rs = cfg.c4_start || '';
    var re = cfg.c4_end   || '';
    var useRange    = !!(rs && re);
    var rangeStartN = fahad_dateStrToNum(rs);
    var rangeEndN   = fahad_dateStrToNum(re);

    if (!useRange) {
      window.__STEP7_RUNNING__ = false;
      L('STEP7: No date range configured \u2014 waiting for manual selection', '#ff8800');
      showBanner('\u26a0\ufe0f Date range set nahi \u2014 panel mein Inicio/Fin set karo phir bot auto-select karega.', 'linear-gradient(135deg,#884400,#442200)');
      return;
    }

    // \u2500\u2500 Get all cita radio cards with date info \u2500\u2500
    function getCitaCards() {
      var radios = Array.from(document.querySelectorAll('input[type=radio]:not([disabled])'));
      var results = [];
      for (var i = 0; i < radios.length; i++) {
        var r = radios[i];
        // Walk up 8 levels to find date + time
        var node = r;
        var dateStr = null, timeStr = null;
        for (var up = 0; up < 8; up++) {
          node = node.parentElement;
          if (!node) break;
          var txt = node.textContent || '';
          if (!dateStr) { var m = txt.match(/(\d{2}\/\d{2}\/\d{4})/); if (m) dateStr = m[1]; }
          if (!timeStr) { var h = txt.match(/(\d{2}:\d{2})/); if (h) timeStr = h[1]; }
          if (dateStr && timeStr) break;
        }
        if (dateStr) results.push({ radio: r, date: dateStr, time: timeStr });
      }
      return results;
    }

    var cards = getCitaCards();
    L('STEP7: ' + cards.length + ' cita cards found (range: ' + rs + ' to ' + re + ')', '#00aaff');

    // \u2500\u2500 Filter by date range AND time-of-day preference (panel toggles) \u2500\u2500
    var rangeCards = cards.filter(function(item) {
      var n = fahad_dateStrToNum(item.date);
      var inRange = n && n >= rangeStartN && n <= rangeEndN;
      return inRange && timeMatchesPref(item.time);
    }).sort(function(a, b) {
      var na = fahad_dateStrToNum(a.date), nb = fahad_dateStrToNum(b.date);
      return na - nb;
    });

    if (rangeCards.length === 0) {
      window.__STEP7_RUNNING__ = false;
      L('STEP7: No cita card in date range ' + rs + '-' + re + ' \u2014 trying on-page calendar', '#ff8800');
      showBanner('\u26a0\ufe0f Range mein koi cita nahi (' + rs + ' to ' + re + ') \u2014 calendar se date search ho rahi hai...', 'linear-gradient(135deg,#884400,#442200)');
      // v79: this page also has a calendar (below the CITA cards) \u2014 click the
      // range date there, then "Buscar nuevas citas" (handled inside
      // clickCalendarDateInRange), so the server reloads the cards onto it.
      if (!__CALENDAR_CLICKED__) {
        var _calOnCardPage = clickCalendarDateInRange(rs, re);
        if (!_calOnCardPage) {
          showBanner('\u26a0\ufe0f Range mein koi cita nahi aur calendar mein bhi range date nahi mili \u2014 esperando.', 'linear-gradient(135deg,#884400,#442200)');
        }
      }
      return;
    }

    // \u2500\u2500 Click best (LAST / latest / akhri date) cita radio in range \u2014 v90 \u2500\u2500
    // single card only, not earliest.
    var best = rangeCards[rangeCards.length - 1];
    L('STEP7: Selecting cita ' + best.date + ' (LAST in range) \u2014 clicking radio in 0ms', '#00ff88');
    showBanner('\ud83d\udccb Cita ' + best.date + ' (akhri date) select ho rahi hai...', 'linear-gradient(135deg,#004488,#002266)');

    // Click radio \u2014 v82 FIX: previously fired a manual click/change dispatch
    // AND label.click() on the same radio \u2014 label.click() natively clicks
    // the associated radio too, so the site's handler fired TWICE per
    // selection (double S\u00cd popup / double attempt on cita1/cita2/cita3
    // cards). Use ONE method only: prefer the native label click, and only
    // fall back to manual dispatch if no label is found.
    var rLbl = document.querySelector('label[for="'+best.radio.id+'"]') || best.radio.closest('label');
    if (rLbl) {
      humanTapSync(rLbl);
    } else {
      best.radio.checked = true;
      best.radio.dispatchEvent(new Event('change', {bubbles:true}));
      humanTapSync(best.radio);
    }

    // \u2500\u2500 Siguiente IMMEDIATELY (v90) \u2014 no captcha wait. S\u00cd (if a captcha/S\u00cd
    // popup follows Siguiente) is handled by fastClickSiAfterCaptcha, which
    // polls the captcha field every 100ms and clicks S\u00cd the instant it's filled. \u2500\u2500
    window.__STEP7_RUNNING__ = false;
    if (!__SIG_STEP7_SENT__) {
      __SIG_STEP7_SENT__ = true;
      L('STEP7: Siguiente click (immediate, no captcha wait)', '#00ff88');
      clickSiguienteBtn();
    }
    fastClickSiAfterCaptcha('CITA');
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // STEP 8 \u2014 acVerFormulario: fill Tel, Email, Repite Email \u2192 Siguiente after 2s
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.29.5.3: Telefono / Email page ke times \u2014 panel (profile) se. Khali / galat = default; 0 = foran (koi wait nahi).
  var STEP8_DEF = { paste: 180, remove: 180, retype: 180, email: 160, sig: 1100 };
  function step8Ms(v, def) {
    if (v === '' || v === null || v === undefined) return def;
    var n = parseInt(v, 10);
    return (isNaN(n) || n < 0) ? def : Math.min(n, 9000);
  }
  function step8Times() {
    var c = C() || {};
    return {
      paste:  step8Ms(c.telPasteMs,   STEP8_DEF.paste),
      remove: step8Ms(c.telRemoveMs,  STEP8_DEF.remove),
      retype: step8Ms(c.telRetypeMs,  STEP8_DEF.retype),
      email:  step8Ms(c.emailPasteMs, STEP8_DEF.email),
      sig:    step8Ms(c.step8SigMs,   STEP8_DEF.sig)
    };
  }

  function step8_Formulario() {
    if (probeGuard('STEP8')) return;      // v2.28.9: random NIE (probe) se Tel / Email nahi bharega
    L('STEP8 \u2192 Fill contacts', '#0088ff');
    var c = C();
    var tel = c.telefono || c.f_tel || '';
    var eml = c.email || c.f_email || '';

    // \u2500\u2500 getAllVisibleInputs: get all visible, writable text inputs in DOM order \u2500\u2500
    function getAllVisibleInputs() {
      return Array.from(document.querySelectorAll(
        'input[type=text],input[type=email],input[type=tel],input:not([type])'
      )).filter(function(el) {
        return el.offsetParent !== null && !el.readOnly && !el.disabled;
      });
    }

    // \u2500\u2500 doFill: robust fill with persistent retry \u2014 FIX v36 email not sticking \u2500\u2500
    function doFill(el, val) {
      if (!el || !val) return false;
      setV(el, val);
      // Retry loop: some React/Angular forms clear on blur or async re-render
      var retries = 0;
      var iv = setInterval(function() {
        if (el.value === val) { clearInterval(iv); return; }
        retries++;
        setV(el, val);
        if (retries >= 10) clearInterval(iv);
      }, 150);
      return true;
    }

    // \u2500\u2500 tryFill: attempt fill, retry up to 5 times if inputs not ready \u2500\u2500
    var fillAttempt = 0;
    function tryFill() {
      fillAttempt++;

      // \u2500\u2500 Tel\u00e9fono \u2500\u2500
      var telEl = (
        document.querySelector('input[name*=Telefono]') ||
        document.querySelector('input[id*=Telefono]') ||
        document.querySelector('input[name*=telefono]') ||
        document.querySelector('input[id*=telefono]') ||
        document.querySelector('input[type=tel]') ||
        document.querySelector('input[name*=phone i]') ||
        document.querySelector('input[id*=phone i]') ||
        findInputAfterLabel('Tel\u00e9fono') ||
        findInputAfterLabel('Telefono') ||
        findInputAfterLabel('Tel\u00e8fon') ||
        // Fallback: first visible input
        getAllVisibleInputs()[0]
      );

      // \u2500\u2500 Email fields \u2500\u2500
      // This page has: Correo electr\u00f3nico + Repite Correo electr\u00f3nico
      // Both are plain input[type=text] with placeholder "correo@ejemplo.com"
      var emailEls = [];
      var byType = Array.from(document.querySelectorAll('input[type=email]'));
      if (byType.length) {
        emailEls = byType;
      } else {
        var byName = Array.from(document.querySelectorAll(
          'input[name*=Mail],input[name*=mail],input[name*=email],input[name*=Email],' +
          'input[id*=mail],input[id*=Mail],input[id*=email],input[id*=Email]'
        ));
        if (byName.length) {
          emailEls = byName;
        } else {
          // Use label-based search (most reliable for this page)
          var eLabel1 = findInputAfterLabel('Correo electr\u00f3nico') ||
                        findInputAfterLabel('Correo electronico') ||
                        findInputAfterLabel('Correo');
          var eLabel2 = findInputAfterLabel('Repite Correo') ||
                        findInputAfterLabel('Repite correo') ||
                        findInputAfterLabel('Repetir') ||
                        findInputAfterLabel('Repite');
          if (eLabel1) emailEls.push(eLabel1);
          if (eLabel2 && eLabel2 !== eLabel1) emailEls.push(eLabel2);

          // Final fallback: find inputs by placeholder text "correo@ejemplo.com"
          if (emailEls.length === 0) {
            var byPlaceholder = Array.from(document.querySelectorAll('input')).filter(function(el) {
              var ph = (el.placeholder || '').toLowerCase();
              return ph.includes('correo') || ph.includes('@') || ph.includes('email');
            });
            emailEls = byPlaceholder;
          }

          // Last resort: all visible inputs except telefono
          if (emailEls.length === 0 && telEl) {
            var allVis = getAllVisibleInputs();
            emailEls = allVis.filter(function(el) { return el !== telEl; });
          }
        }
      }

      L('STEP8 attempt ' + fillAttempt + ': tel=' + (telEl?'found':'missing') + ' emails=' + emailEls.length, '#00aaff');

      // If neither found yet, retry
      if (!telEl && emailEls.length === 0 && fillAttempt < 10) {
        setTimeout(tryFill, 300);
        return;
      }

      // \u2500\u2500 v103: NEW phone/email fill logic (from Cita Previa Autofill) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
      // Old logic (char-by-char / trim-1 / double-tap / retry loops) REMOVED.
      // Phone : set whole value \u2192 ~130-230ms \u2192 backspace last 2 \u2192 retype last 2 \u2192 change + blur
      // Email : set whole value (both email fields) \u2192 blur
      // NOTE: no synthetic "paste" event is fired (the site shows "Esta acci\u00f3n est\u00e1 prohibida" on paste).
      var telRaw = tel.trim();
      // v2.29.5.3: purane random 130\u2013230 ms waqfe HATA diye \u2014 sab time panel (\ud83d\udcde Telefono / \u2709\ufe0f Email Timing) se; khali = default, 0 = foran
      var T8 = step8Times();
      L('STEP8 timing (panel): paste ' + T8.paste + ' \u00b7 remove ' + T8.remove + '/digit \u00b7 retype ' + T8.retype + '/digit \u00b7 email ' + T8.email + ' \u00b7 Siguiente ' + T8.sig + ' ms', '#00aaff');
      var nfWait = function(ms) { return ms > 0 ? S(ms) : Promise.resolve(); };
      var nfSetNative = function(el, v) {
        var d = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
        if (d && d.set) d.set.call(el, v); else el.value = v;
      };
      var nfFire = function(el, type) { el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })); };
      var nfKey = function(el, type, k) { el.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true })); };
      function nfSetWhole(el, text) {
        el.focus();
        el.click();
        nfSetNative(el, text);
        nfFire(el, 'input');
        nfFire(el, 'change');
      }
      function nfPasteField(el, text) {
        if (!el || !text) return;
        nfSetWhole(el, text);
        el.blur();
      }
      async function nfFillPhone(el, text) {
        if (!el || !text) return;
        nfSetWhole(el, text);
        await nfWait(T8.paste);                       // panel: "Number paste ke baad"
        var nRm = Math.min(2, text.length);
        for (var bi = 0; bi < nRm; bi++) {
          nfKey(el, 'keydown', 'Backspace');
          nfSetNative(el, el.value.slice(0, -1));
          nfFire(el, 'input');
          nfKey(el, 'keyup', 'Backspace');
          await nfWait(T8.remove);                    // panel: "Remove (har digit)"
        }
        var lastTwo = text.slice(-nRm);
        for (var ci = 0; ci < lastTwo.length; ci++) {
          var ch = lastTwo[ci];
          nfKey(el, 'keydown', ch);
          nfKey(el, 'keypress', ch);
          nfSetNative(el, el.value + ch);
          nfFire(el, 'input');
          nfKey(el, 'keyup', ch);
          if (ci < lastTwo.length - 1) await nfWait(T8.retype);      // panel: "Retype (har digit)" \u2014 aakhri digit ke baad "Email paste se pehle" wala time
        }
        nfFire(el, 'change');
        el.blur();
      }

      // Checkboxes
      try {
        Array.from(document.querySelectorAll('input[type=checkbox]')).forEach(function(cb) {
          if (!cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', {bubbles:true})); }
        });
      } catch(e) {}

      function step8ClickSiguiente(tag) {
        if (__SIG_STEP8_SENT__) return;
        __SIG_STEP8_SENT__ = true;
        var _step8SigDelay = T8.sig;      // v2.29.5.3: panel "Siguiente click (email ke baad)"
        L('STEP8: ' + tag + ' \u2014 auto-Siguiente in ' + _step8SigDelay + 'ms', '#00ff88');
        showBanner('\u2705 Tel/Email rellenado \u2014 Siguiente en ' + (_step8SigDelay/1000) + 's...', '#006600');
        setTimeout(function() {
          if (!__SIG_STEP8_SENT__) return;
          // safety: if the site cleared an email field, set it again once
          emailEls.forEach(function(f) { if (eml && !f.value) nfPasteField(f, eml); });
          var sigClicked = clickKw(['siguiente','continuar','enviar','aceptar'], 0);
          L('STEP8: auto-Siguiente clicked: ' + sigClicked, sigClicked ? '#00ff88' : '#ff4444');
          if (!sigClicked) showBanner('\u26a0\ufe0f Siguiente buton nahi mila \u2014 manually click karein', '#884400');
        }, _step8SigDelay);
      }

      var _bothEmpty = (!telRaw && !eml);
      if (_bothEmpty) {
        L('STEP8: tel+email both empty in config \u2014 skipping fill, clicking Siguiente only', '#00aaff');
        showBanner('\u2705 Tel/Email khali \u2014 Siguiente click ho raha hai...', '#006600');
        step8ClickSiguiente('empty config');
      } else if (!telEl || !telRaw) {
        // no phone configured/found: fill emails only, then Siguiente (panel time)
        emailEls.forEach(function(f, idx) { if (eml) { nfPasteField(f, eml); L('Email[' + idx + '] filled: ' + eml, '#00cc66'); } });
        step8ClickSiguiente('Email filled (no tel)');
      } else {
        (async function() {
          await nfFillPhone(telEl, telRaw);
          L('Tel filled (whole \u2192 backspace 2 \u2192 retype 2): ' + telEl.value, '#00cc66');
          await nfWait(T8.email);                     // panel: "Email paste se pehle"
          emailEls.forEach(function(f, idx) { if (eml) { nfPasteField(f, eml); L('Email[' + idx + '] filled: ' + eml, '#00cc66'); } });
          step8ClickSiguiente('Tel/Email filled');
        })();
      }

      L('STEP8: Tel/Email fill started (new logic)', '#00aaff');
    }

    // Start immediately
    tryFill();
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // NO CITA DISPONIBLE \u2014 auto-refresh up to 9 times (1s apart)
  // Detects: "no hay citas disponibles" text on page
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550

  function searchModeCheck() {
    var bt = (document.body ? document.body.innerText : '').toLowerCase();
    var path = window.location.pathname;
    if (path.includes('acCitar') || path.includes('acOfertarCita')) {
      var hasLibre = Array.from(document.querySelectorAll('td,span,div,a')).some(function(el) {
        return el.textContent.trim().toUpperCase() === 'LIBRE';
      });
      var noCita = bt.includes('no hay citas disponibles') ||
                   bt.includes('en este momento no hay citas') ||
                   bt.includes('no existen citas');
      if (hasLibre && !noCita) {
        L('[SEARCH] LIBRE slot found!', '#00ff88');
        if (!__CITA_FOUND_SENT__) { __CITA_FOUND_SENT__ = true; try { chrome.runtime.sendMessage({ type: 'CITA_FOUND', profile: C() }); } catch(e) {} }
        return true;
      }
      try { chrome.runtime.sendMessage({ type: 'NO_CITA_SEARCH', profile: C() }); } catch(e) {}
      return false;
    }
    if (path.includes('acValidarEntrada')) {
      var canBook = bt.includes('solicitar cita') && !bt.includes('no hay citas');
      if (canBook) {
        L('[SEARCH] acValidarEntrada cita available!', '#00ff88');
        if (!__CITA_FOUND_SENT__) { __CITA_FOUND_SENT__ = true; try { chrome.runtime.sendMessage({ type: 'CITA_FOUND', profile: C() }); } catch(e) {} }
        return true;
      }
    }
    return false;
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // OTP PAGE DETECTION
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function checkAndHandleOTP() {
    if (probeLocked()) return false;     // v2.28.9: random NIE
    var bt = (document.body ? document.body.innerText : '').toLowerCase();
    var path = window.location.pathname;
    var isOTPPage = (
      (bt.includes('c\u00f3digo') && bt.includes('sms')) ||
      bt.includes('c\u00f3digo de verificaci\u00f3n') ||
      bt.includes('introduce el c\u00f3digo') ||
      bt.includes('c\u00f3digo recibido') ||
      bt.includes('pin recibido') ||
      bt.includes('c\u00f3digo otp') ||
      path.includes('acOTP') ||
      path.includes('acSMS') ||
      (path.includes('acVerificar') && !path.includes('acVerificarCita'))
    );
    if (!isOTPPage) return false;
    if (window.__OTP_NOTIFIED__) return true;
    window.__OTP_NOTIFIED__ = true;
    L('OTP PAGE DETECTED \u2014 notifying!', '#ff8800');
    showBanner('\ud83d\udcf1 \u00a1INTRODUCE EL C\u00d3DIGO OTP de tu SMS!', 'linear-gradient(135deg,#ff6600,#cc3300)');
    try { chrome.runtime.sendMessage({ type: 'OTP_NEEDED', profile: C() }); } catch(e) {}
    setTimeout(function() {
      Array.from(document.querySelectorAll('input[type=checkbox]')).forEach(function(cb) {
        if (!cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change',{bubbles:true})); }
      });
    }, 500);
    var otpWatcher = setInterval(function() {
      var otpInput = findOTPInput();
      if (otpInput && otpInput.value && otpInput.value.trim().length >= 4) {
        clearInterval(otpWatcher);
        L('OTP entered: ' + otpInput.value + ' \u2014 confirming', '#00ff88');
        showBanner('\u2705 C\u00f3digo OTP introducido \u2014 confirmando...', 'linear-gradient(135deg,#006600,#003300)');
        setTimeout(function() {
          Array.from(document.querySelectorAll('input[type=checkbox]')).forEach(function(cb) {
            if (!cb.checked) { cb.checked=true; cb.dispatchEvent(new Event('change',{bubbles:true})); }
          });
          clickKw(['aceptar','enviar','siguiente'], 0);
          L('OTP confirm clicked!', '#00ff88');
        }, 800);
      }
    }, 500);
    return true;
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // FINAL "Datos de la Cita" CONFIRM PAGE \u2014 checkbox auto-tick (v80.1)
  // This page (Estoy conforme... + Acepto recibir... + CONFIRMAR button) is
  // separate from the OTP page above \u2014 no C\u00f3digo field here. Bot only
  // auto-ticks the checkboxes; person still reviews and presses CONFIRMAR.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function tickConformeCheckboxesIfPresent() {
    if (probeLocked()) return false;     // v2.28.9: random NIE ki review page par checkbox tick nahi
    var bt = (document.body ? document.body.innerText : '').toLowerCase();
    var isConfirmPage = bt.includes('estoy conforme con la informaci\u00f3n mostrada') ||
                        (bt.includes('estoy conforme') && bt.includes('datos de la cita'));
    if (!isConfirmPage) return false;
    var cbs = Array.from(document.querySelectorAll('input[type=checkbox]'));
    var ticked = 0;
    cbs.forEach(function(cb) {
      if (!cb.checked && !cb.disabled) {
        cb.checked = true;
        cb.dispatchEvent(new Event('input',  {bubbles:true}));
        cb.dispatchEvent(new Event('change', {bubbles:true}));
        humanTapSync(cb);
        ticked++;
      }
    });
    if (ticked) {
      L('CONFIRM PAGE: ' + ticked + ' checkbox(es) auto-ticked', '#00cc66');
      showBanner('\u2705 Checkboxes auto-tick ho gaye \u2014 data check karke CONFIRMAR dabao.', 'linear-gradient(135deg,#006600,#003300)');
    }
    return true;
  }

  function findOTPInput() {
    return (
      document.querySelector('input[name*=otp i]') ||
      document.querySelector('input[name*=sms i]') ||
      document.querySelector('input[name*=codigo i]') ||
      document.querySelector('input[id*=otp i]') ||
      document.querySelector('input[id*=sms i]') ||
      document.querySelector('input[maxlength="6"]') ||
      document.querySelector('input[maxlength="4"]') ||
      (function() {
        return Array.from(document.querySelectorAll('input[type=text],input[type=number],input:not([type])')).find(function(el) {
          var ph=(el.placeholder||'').toLowerCase(), nm=(el.name||'').toLowerCase();
          return ph.includes('c\u00f3digo')||ph.includes('otp')||ph.includes('sms')||ph.includes('pin')||
                 nm.includes('codigo')||nm.includes('otp')||nm.includes('sms');
        });
      })()
    );
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // STEP 9 \u2014 Confirmed: notify BG + PDF + next profile
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // \u2500\u2500 acVerificarCita REVIEW page (checkbox + CONFIRMAR) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
  // v99: this page shows "Estoy conforme con la informaci\u00f3n mostrada en
  // pantalla" + "Acepto recibir informaci\u00f3n..." checkboxes and a CONFIRMAR
  // button. Bot always ticks the required first checkbox; whether it also
  // clicks CONFIRMAR depends on the Auto-Confirm panel toggle.
  var __VERIF_CHECKED__ = false;
  var __VERIF_CONFIRM_CLICKED__ = false;

  function findCheckboxByLabelText(needle) {
    var needleLower = needle.toLowerCase();
    var boxes = Array.from(document.querySelectorAll('input[type="checkbox"]'));
    for (var i = 0; i < boxes.length; i++) {
      var cb = boxes[i];
      var ctx = '';
      if (cb.id) {
        var lbl = document.querySelector('label[for="' + cb.id + '"]');
        if (lbl) ctx += ' ' + lbl.textContent;
      }
      var parentLbl = cb.closest ? cb.closest('label') : null;
      if (parentLbl) ctx += ' ' + parentLbl.textContent;
      // Site often renders "<input> Estoy conforme..." as plain siblings (no <label>)
      var sib = cb.nextSibling, hops = 0;
      while (sib && hops < 6) {
        if (sib.nodeType === 3 || sib.nodeType === 1) ctx += ' ' + (sib.textContent || '');
        sib = sib.nextSibling; hops++;
      }
      if (!ctx.trim() && cb.parentElement) ctx = cb.parentElement.textContent || '';
      if (ctx.toLowerCase().includes(needleLower)) return cb;
    }
    return null;
  }

  function findConfirmarBtn() {
    var els = Array.from(document.querySelectorAll('button, input[type="submit"], input[type="button"], a'));
    // Exact match first ("CONFIRMAR"), then fall back to "starts with" in case
    // the button wraps the text in a nested <span>/icon that adds trailing content.
    var exact = els.find(function(el) {
      var t = (el.textContent || el.value || '').trim().toLowerCase();
      return t === 'confirmar';
    });
    if (exact) return exact;
    return els.find(function(el) {
      var t = (el.textContent || el.value || '').trim().toLowerCase();
      return t.length > 0 && t.length < 40 && t.indexOf('confirmar') === 0;
    }) || null;
  }

  function isBtnDisabled(el) {
    if (!el) return true;
    if (el.disabled) return true;
    var cls = (el.className || '').toLowerCase();
    var aria = (el.getAttribute && el.getAttribute('aria-disabled')) || '';
    return cls.includes('disabled') || cls.includes('ui-state-disabled') || aria === 'true';
  }

  var __CONFIRM_TRIES__ = 0;
  function clickConfirmarIfReady() {
    if (__VERIF_CONFIRM_CLICKED__) return;
    var btn = findConfirmarBtn();
    __CONFIRM_TRIES__++;

    if (!btn) {
      if (__CONFIRM_TRIES__ > 30) { L('VERIFICAR: CONFIRMAR button never appeared \u2014 giving up, click it manually', '#ff4444'); return; }
      L('VERIFICAR: CONFIRMAR button not found \u2014 retrying (' + __CONFIRM_TRIES__ + '/30)', '#ff8800');
      setTimeout(clickConfirmarIfReady, 400);
      return;
    }

    if (isBtnDisabled(btn)) {
      if (__CONFIRM_TRIES__ > 30) { L('VERIFICAR: CONFIRMAR button stayed disabled \u2014 giving up, click it manually', '#ff4444'); return; }
      L('VERIFICAR: CONFIRMAR button found but still disabled \u2014 waiting (' + __CONFIRM_TRIES__ + '/30)', '#ff8800');
      setTimeout(clickConfirmarIfReady, 400);
      return;
    }

    __VERIF_CONFIRM_CLICKED__ = true;
    window.__AUTO_CONFIRM_CLICKED__ = true; // step9_Confirmed reads this to decide screenshot
    L('VERIFICAR: CONFIRMAR button found (<' + btn.tagName.toLowerCase() + '>, enabled) \u2014 clicking', '#00ff88');
    humanTapSync(btn);
  }

  // v100: tick a checkbox reliably (tap \u2192 verify \u2192 force-set as fallback).
  // Never taps an already-checked box (that would un-tick it).
  function _ensureTicked(cb) {
    if (!cb || cb.disabled) return false;
    if (cb.checked) return true;
    try { humanTapSync(cb); } catch (e) {}
    if (!cb.checked) {
      cb.checked = true;
      try { cb.dispatchEvent(new Event('input',  { bubbles: true })); } catch (e) {}
      try { cb.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
    }
    return cb.checked;
  }

  // v100: BOTH checkboxes ("Estoy conforme..." + "Acepto recibir...") are
  // ticked whether Auto-Confirm is ON or OFF.
  function _tickBothReviewCheckboxes() {
    var box1 = findCheckboxByLabelText('estoy conforme con la informaci\u00f3n') ||
               findCheckboxByLabelText('estoy conforme con la informacion') ||
               findCheckboxByLabelText('estoy conforme');
    var box2 = findCheckboxByLabelText('acepto recibir informaci\u00f3n') ||
               findCheckboxByLabelText('acepto recibir informacion') ||
               findCheckboxByLabelText('acepto recibir');
    var ok1 = box1 ? _ensureTicked(box1) : false;
    var ok2 = box2 ? _ensureTicked(box2) : false;
    return { box1: box1, box2: box2, ok1: ok1, ok2: ok2 };
  }

  function step_acVerificarCita_Review() {
    if (probeGuard('REVIEW')) return;     // v2.28.9: random NIE (probe) se Confirmar nahi hoga
    if (__VERIF_CHECKED__) {
      // keep both ticked (site may re-render / untick), then auto-confirm if enabled
      try { _tickBothReviewCheckboxes(); } catch (e) {}
      if (autoConfirmCitaOn() && !__VERIF_CONFIRM_CLICKED__) clickConfirmarIfReady();
      return;
    }
    var r = _tickBothReviewCheckboxes();
    if (!r.box1) { L('VERIFICAR: "Estoy conforme" checkbox not found \u2014 waiting', '#ff8800'); return; }
    __VERIF_CHECKED__ = true;
    L('VERIFICAR: checkbox ticked \u2014 conforme=' + r.ok1 + ', acepto recibir=' + (r.box2 ? r.ok2 : 'n/a (not on page)'), '#00ff88');

    if (!autoConfirmCitaOn()) {
      showBanner('\u2611\ufe0f\u2611\ufe0f Dono checkbox tick ho gaye \u2014 Auto-Confirm OFF hai, CONFIRMAR khud dabayen.', 'linear-gradient(135deg,#554400,#332200)');
      return;
    }
    showBanner('\u2611\ufe0f\u2611\ufe0f Dono checkbox tick ho gaye \u2014 CONFIRMAR auto-click ho raha hai...', 'linear-gradient(135deg,#004400,#002200)');
    // tiny delay so the site registers both ticks before CONFIRMAR
    setTimeout(clickConfirmarIfReady, 400);
  }

  // v2.11: asli confirmation page = "CITA CONFIRMADA" + "N\u00ba de Justificante de cita: XXXX" + "DATOS DE LA CITA"
  function isRealConfirmation(bt) {
    bt = (bt || (document.body ? document.body.innerText : '') || '').toLowerCase();
    return bt.indexOf('cita confirmada') >= 0 && /justificante de cita[\s:]*[a-z0-9]{5,}/.test(bt);   // v2.19: 'datos de la cita' zaroori nahi (kuch pages par 'DATOS DEL PRESENTADOR' aata hai)
  }
  function extractCitaDetails(cfg) {
    var t = (document.body ? document.body.innerText : '') || '';
    function m(re, i) { var r = t.match(re); return r && r[i || 1] ? String(r[i || 1]).replace(/\s+/g, ' ').trim() : ''; }
    function after(label) { return m(new RegExp(label + '[ \\t]*:?[ \\t]*\\n+[ \\t]*([^\\n]+)', 'i')); }
    // v3.0.1: "Etiqueta: valor" (ek hi line par) ya "Etiqueta" + agli line par valor — dono case cover
    function fld(label) { return m(new RegExp(label + '[ \\t]*:[ \\t]*([^\\n]+)', 'i')) || after(label); }
    // v3.0.6: DOM se label -> value. innerText mein <input> ki value nahi aati (Tel, Correo, Direccion, Mesa readonly boxes mein hote hain),
    // isliye document order mein tokens banate hain: visible element ka apna text, aur har input/select ki value.
    var KNOWN = /^(titular|tel[e\u00e9]fono|correo\s+electr[o\u00f3]nico|tr[a\u00e1]mite|provincia|direcci[o\u00f3]n|presentador|mesa|d[i\u00ed]a\s+de\s+la\s+cita|hora\s+(de\s+la\s+)?cita|fecha\s+(de\s+reserva\s+de\s+la\s+cita|de\s+confirmaci[o\u00f3]n|confirmaci[o\u00f3]n)|n[\u00ba\u00b0o]\.?\s*de\s*justificante(\s+de\s+cita)?|justificante\s+de\s+cita|nombre|nie|otros\s+datos|datos\s+de\s+la\s+cita|nota)\s*:?$/i;
    var toks = [];
    var all = document.body ? document.body.querySelectorAll('*') : [];
    for (var ei = 0; ei < all.length; ei++) {
      var el = all[ei], tg = el.tagName;
      if (tg === 'SCRIPT' || tg === 'STYLE' || tg === 'NOSCRIPT' || tg === 'TEMPLATE') continue;
      if (el.getClientRects && el.getClientRects().length === 0) continue; // display:none
      if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT') {
        if (tg === 'INPUT' && /^(hidden|button|submit|reset|image|checkbox|radio|file)$/i.test(el.type || '')) continue;
        var iv = tg === 'SELECT' ? (el.selectedIndex >= 0 && el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : '') : el.value;
        toks.push({ v: String(iv || '').replace(/\s+/g, ' ').trim(), inp: true });
        continue;
      }
      var own = '';
      for (var c = el.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) own += c.nodeValue + ' '; }
      own = own.replace(/\s+/g, ' ').trim();
      if (own) toks.push({ v: own, inp: false });
    }
    function isLbl(s) { return !!s && (/:\s*$/.test(s) || KNOWN.test(s)); }
    // label (regex source) -> "Label: valor" same token, ya label token ke baad (max 3 tokens) pehla non-empty valor
    function dom(label) {
      var re = new RegExp('^(?:' + label + ')\\s*(?::(.*)|$)', 'i');
      for (var i = 0; i < toks.length; i++) {
        if (toks[i].inp) continue;
        var mm = toks[i].v.match(re);
        if (!mm) continue;
        var same = mm[1] !== undefined ? String(mm[1]).trim() : '';
        if (same) return same;
        for (var j = i + 1; j < toks.length && j <= i + 3; j++) {
          var tj = toks[j];
          if (!tj.v) continue;
          if (!tj.inp && isLbl(tj.v)) break;
          return tj.v;
        }
      }
      return '';
    }
    var just = m(/justificante\s*de\s*cita[\s:\-]*([A-Z0-9\-]{5,})/i) || m(/n[\u00ba\u00b0o]\.?\s*de\s*justificante[\s:\-]*([A-Z0-9\-]{5,})/i) ||
               dom('N[\u00ba\u00b0o]\\.?\\s*de\\s*justificante(\\s*de\\s*cita)?');
    var titular = dom('Titular') || after('Titular');
    var nie = '', nombre = titular;
    var tm = titular.match(/^(.*?)\s+-\s+([A-Z0-9]{7,})$/i);
    if (tm) { nombre = tm[1].trim(); nie = tm[2].toUpperCase(); }
    return {
      nombre: nombre || [cfg.nombre, cfg.apellido1, cfg.apellido2].filter(Boolean).join(' ') || cfg.profileName || '',
      nie: nie || cfg.nie || '',
      justificante: just,
      telefono: dom('Tel[e\u00e9]fono') || after('Tel[e\u00e9]fono'),
      email: dom('Correo\\s+electr[o\u00f3]nico') || after('Correo electr[o\u00f3]nico'),
      // v3.0.6: Oficina field hata diya — office ka naam Direccion ke andar hi aata hai
      tramite: dom('Tr[a\u00e1]mite') || fld('Tr[a\u00e1]mite') || cfg.tramiteText || '',
      provincia: dom('Provincia') || fld('Provincia') || cfg.provinciaText || '',
      direccion: dom('Direcci[o\u00f3]n') || after('Direcci[o\u00f3]n'),
      presentador: dom('Presentador') || fld('Presentador'),
      // v3.0.6: "Fecha de reserva de la cita" = confirmation date (page par yahi label hai)
      fechaConfirmacion: dom('Fecha\\s+de\\s+confirmaci[o\u00f3]n') || dom('Fecha\\s+confirmaci[o\u00f3]n') || dom('Fecha\\s+de\\s+reserva\\s+de\\s+la\\s+cita') ||
                         fld('Fecha de confirmaci[o\u00f3]n') || fld('Fecha confirmaci[o\u00f3]n'),
      fecha: dom('D[i\u00ed]a\\s+de\\s+la\\s+cita') || after('D[i\u00ed]a de la cita') || m(/(\d{1,2}\/\d{1,2}\/\d{4})/),
      hora: dom('Hora\\s+(de\\s+la\\s+)?cita') || after('Hora cita') || m(/(\d{1,2}:\d{2})/),
      mesa: dom('Mesa') || after('Mesa'),
      raw: ''
    };
  }

  function step9_Confirmed() {
    if (window.__CONFIRMED_DONE__) return;
    // v2.11: jab tak asli confirmation page (justificante + datos de la cita) na aaye, confirm NA samjho
    if (!isRealConfirmation()) {
      window.__CONF_WAIT__ = (window.__CONF_WAIT__ || 0) + 1;
      if (window.__CONF_WAIT__ <= 20) { setTimeout(step9_Confirmed, 700); }
      else L('STEP9: confirmation page (justificante) nahi mila \u2014 confirm nahi maana', '#ff4444');
      return;
    }
    window.__CONFIRMED_DONE__ = true;
    window.__CONF_AT__ = Date.now();
    var cfg = C();
    showBanner('\ud83c\udf89 \u00a1CITA CONFIRMADA!', 'linear-gradient(135deg,#00cc66,#006633)');
    L('STEP9: confirmed', '#00ff88');
    try { chrome.runtime.sendMessage({ type: 'CITA_CONFIRMED', profile: cfg }); } catch(e) {}
    // v2.10: confirmation details (naam, justificante, date, time) WhatsApp par bhejo
    setTimeout(function () {
      try {
        var d = extractCitaDetails(cfg);
        L('STEP9: details \u2192 ' + JSON.stringify(d), '#00ff88');
        bgSend({ type: 'CITA_WA_NOTIFY', details: d });
        (function waitShots(n) {   // v2.19.8: screenshots poore hon AUR confirmation page dekhne ke 20 second guzar jayein, tab Salir
          var shotsOk = window.__SHOTS_DONE__ || n > 100;
          var waited = Date.now() - (window.__CONF_AT__ || Date.now());
          if (shotsOk && waited >= 20000) { L('STEP9: 20s poore \u2014 Salir dabaya', '#00ff88'); clickSalirBtn(); return; }
          setTimeout(function () { waitShots(n + 1); }, 400);
        })(0);
      } catch (e) {}
    }, 800);

    // v99: whenever this "CITA CONFIRMADA" screen appears \u2014 whether the bot
    // auto-clicked CONFIRMAR or the user clicked it manually \u2014 take a
    // screenshot and save it to phone storage/gallery, and fire a status-bar
    // "Cita Booked" notification.
    // v2.19.4: HUD/banner chhupa kar, page ke upar se neeche tak scroll karte hue kai screenshot (sab details aayein)
    // v2.28.7: ab asli nateeja: shotCall => bridge.js => background pageShot (captureVisibleTab, warna domshot.js page-render = poora page EK image).
    //          Pehle chrome.runtime.sendMessage page world mein tha => kabhi pohanchta nahi tha, aur "N screenshot ho gaye" jhoota likha jata tha.
    setTimeout(function () {
      var HIDE = ['__cita_hud__', '__cv9b__', '__rl_stat__'], saved = [], shot = 0, maxShots = 1, okShots = 0, lastErr = '', tries = 0;   // v2.29.5.9: sirf EK screenshot
      function hideOverlays() { HIDE.forEach(function (id) { var e = document.getElementById(id); if (e) { saved.push([e, e.style.display]); e.style.display = 'none'; } }); }
      function showOverlays() { saved.forEach(function (x) { try { x[0].style.display = x[1]; } catch (e) {} }); }
      function saveShot(resp) {
        if (resp && resp.ok && resp.dataUrl) {
          try {
            var a = document.createElement('a'); a.href = resp.dataUrl; a.download = resp.filename;
            a.style.display = 'none'; document.body.appendChild(a); a.click();
            setTimeout(function () { try { a.remove(); } catch (e) {} }, 1500);
            okShots++; L('STEP9: screenshot ' + shot + ' Downloads mein save \u2014 ' + resp.filename + (resp.via ? ' (' + resp.via + ')' : ''), '#00ff88');
          } catch (e) { lastErr = 'save fail: ' + e.message; L('STEP9: screenshot save fail: ' + e.message, '#ff4444'); }
        } else if (resp && resp.ok) { okShots++; L('STEP9: screenshot ' + shot + ' saved \u2014 ' + resp.filename + (resp.via ? ' (' + resp.via + ')' : ''), '#00ff88'); }
        else { lastErr = (resp && resp.error) ? resp.error : 'background se jawab nahi aaya'; L('STEP9: screenshot capture failed: ' + lastErr, '#ff4444'); }
        return !!(resp && resp.ok);
      }
      var compact = null, cropRect = null;
      function finish() {
        if (window.__SHOTS_DONE__) return;
        showOverlays(); window.__SHOTS_DONE__ = true;
        try { if (compact) compact.restore(); } catch (e) {}          // v2.29.5.7: chhupaya hua hissa wapas
        try { window.scrollTo(0, 0); } catch (e) {}
        // v2.19.9: confirm \u2014 kitne screenshot liye gaye (v2.28.7: sirf wo jo sach mein save hue)
        if (okShots > 0) {
          L('STEP9: ' + okShots + ' screenshot save ho gaye', '#00ff88');
          showBanner('\u2705 ' + okShots + ' screenshot le liye gaye (Downloads) \u2014 20s baad Salir', 'linear-gradient(135deg,#006633,#003318)');
        } else {
          L('STEP9: screenshot NAHI ho saka \u2014 ' + (lastErr || 'pata nahi'), '#ff4444');
          showBanner('\u26a0\ufe0f screenshot nahi ho saka (' + String(lastErr || '').slice(0, 80) + ') \u2014 20s baad Salir', 'linear-gradient(135deg,#884400,#442200)');
        }
      }
      function next() {
        if (window.__SHOTS_DONE__) return;
        if (tries === 0) shot++;
        tries++;
        shotCall(shot, 38000, cropRect).then(function (resp) {
          var good = saveShot(resp);
          if (window.__SHOTS_DONE__) return;                                   // safety timer pehle chal chuka \u2014 late nateeja sirf save hua
          if (!good) { if (tries < 2) { setTimeout(next, 1500); return; } finish(); return; }   // ek hi dafa dobara koshish, phir band
          tries = 0;
          if (resp.via === 'dom') { finish(); return; }                        // page-render: poora page ek hi image mein \u2014 scroll wale hisse nahi chahiye
          var el = document.scrollingElement || document.documentElement;
          var atEnd = (window.pageYOffset + window.innerHeight) >= (el.scrollHeight - 8);
          if (atEnd || shot >= maxShots) { finish(); return; }
          // v2.29.5.8: pehli tasveer ke baad doosri tasveer JUSTIFICANTE ke dabbe se shuru (number har tasveer mein; Justificante \u2192 Presentador \u2192 Titular \u2192 \u2026 \u2192 D\u00eda / Hora)
          var jb = compact && compact.jbox, jTop = -1;
          try { if (jb && document.contains(jb)) jTop = Math.floor(jb.getBoundingClientRect().top + window.pageYOffset) - 8; } catch (e) { jTop = -1; }
          if (shot === 1 && jTop > window.pageYOffset + 40) window.scrollTo(0, jTop);   // (v2.29.5.9: maxShots 1 \u2014 yahan tak nahi aata)
          else window.scrollBy(0, Math.floor(window.innerHeight * 0.85));
          setTimeout(next, 700);
        });
      }
      hideOverlays();
      try { compact = shotCompact(); try { cropRect = shotCropRect(compact.jbox); L('STEP9: crop ' + (cropRect ? cropRect.top + '..' + cropRect.bottom : 'nahi')); } catch (e2) { cropRect = null; } L('STEP9: screenshot compact \u2014 ' + (compact.n ? compact.n + ' hisse chhupaye (documents list), pehli tasveer mein Titular bhi' : (compact.why || 'kuch chhupane ki zaroorat nahi')), '#00aaff'); } catch (e) {}
      // v2.29.5.9: EK hi screenshot \u2014 "N\u00ba de Justificante" ke dabbe se shuru: Justificante \u2192 Presentador \u2192 Titular \u2192 Tel\u00e9fono \u2192 Correo \u2192 Direcci\u00f3n \u2192 D\u00eda \u2192 Hora
      try {
        var jb0 = compact && compact.jbox, y0 = 0;
        if (jb0 && document.contains(jb0)) y0 = Math.max(0, Math.floor(jb0.getBoundingClientRect().top + window.pageYOffset) - 8);
        window.scrollTo(0, y0);
        L('STEP9: screenshot Justificante se (scroll ' + y0 + ')' + (jb0 ? '' : ' \u2014 Justificante nahi mila, page ke upar se'), '#00aaff');
      } catch (e) { try { window.scrollTo(0, 0); } catch (e2) {} }
      setTimeout(next, 500);
      setTimeout(function () { if (!window.__SHOTS_DONE__) finish(); }, 38000);   // safety (waitShots 40s par Salir dabata hai)
    }, 600);

    // Beep ringtone (3 double-beep pattern)
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      function beep(freq, start, dur) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.connect(g); g.connect(ctx.destination);
        o.frequency.value = freq;
        o.type = 'sine';
        g.gain.setValueAtTime(0.5, ctx.currentTime + start);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
        o.start(ctx.currentTime + start);
        o.stop(ctx.currentTime + start + dur + 0.05);
      }
      // Double-beep x3: dee-doo dee-doo dee-doo
      beep(1047, 0.0,  0.12); beep(784, 0.15, 0.12);
      beep(1047, 0.4,  0.12); beep(784, 0.55, 0.12);
      beep(1047, 0.8,  0.12); beep(784, 0.95, 0.12);
    } catch(e) {}

    // Browser notification
    try {
      chrome.runtime.sendMessage({
        type: 'SHOW_NOTIFICATION',
        title: 'CITA CONFIRMED!',
        message: 'Mubarak! Cita successfully book ho gayi!'
      });
    } catch(e) {}

  }

  // \u2500\u2500 citaAvailable: returns true if page now shows citas \u2500\u2500
  function citaAvailable() {
    var bt = (document.body ? document.body.innerText : '').toLowerCase();
    var noCita = bt.includes('no hay citas disponibles') ||
                 bt.includes('en este momento no hay citas') ||
                 bt.includes('no existen citas') ||
                 bt.includes('no tiene citas disponibles');
    if (!noCita) {
      // If in search mode, signal result
      if (isSearchMode()) handleSearchModeResult(true, bt);
      return true;
    }
    // If in search mode, signal no-cita
    if (isSearchMode()) handleSearchModeResult(false, bt);
    // Also check if oficina dropdown appeared
    var oficSel = Array.from(document.querySelectorAll('select')).find(function(s){
      return s.options.length > 1;
    });
    return !!(oficSel && oficSel.options.length > 1);
  }

  function checkNoCitaAndRefresh() {
    var bt = (document.body ? document.body.innerText : '').toLowerCase();
    var noCita = bt.includes('no hay citas disponibles') ||
                 bt.includes('en este momento no hay citas') ||
                 bt.includes('no existen citas') ||
                 bt.includes('no tiene citas disponibles');
    if (!noCita) return false;  // cita available \u2014 let caller proceed normally
    // v2.29.5.31: page par office ki list (asli options) ya Siguiente hai => office page hai \u2014 "no hay citas" text ke bawajood office select karke aage
    //   (pehle yahan seedha Provincia page par restart ho jata tha: Solicitar ke baad office dikh raha tha + Salir, phir bhi W / M wapis).
    try {
      if (hasRealOptions(getOficinaSel()) || (clickKwSyncExists(['siguiente']) && document.querySelector('select'))) {
        L('checkNoCitaAndRefresh: "no hay citas" text hai MAGAR office list / Siguiente bhi \u2014 restart NAHI, office select karke aage', '#00ff88');
        return false;
      }
    } catch (e) {}

    // \u2500\u2500 PANEL SWITCH: if auto-reload is OFF, do NOT start/continue the reload loop \u2500\u2500
    // User must reload manually (panel "Reload Now" or F5); prefer-oficina select +
    // Siguiente still runs automatically on that reload since it's driven by page load.
    if (!ofAutoReloadOn()) {
      window.__NO_CITA_LOOP__ = false;
      L('checkNoCitaAndRefresh: No hay citas \u2014 AUTO RELOAD is OFF, waiting for manual reload.', '#ff8800');
      showBanner('\u23f8 No hay citas \u2014 Auto Reload OFF hai. Panel se "Reload Now" dabao ya F5 karo.', 'linear-gradient(135deg,#884400,#442200)');
      return true;  // handled \u2014 caller should stop (no reload)
    }
    // v108: Salir ke bina "no hay citas" => streak/probe + Aceptar \u2192 Provincia page
    if (!hasCitasOnPage() && !pageHasSalir()) { if (handleNoCitaOutcome()) return true; }
    // v93 FIX (Issue 7): If oficina field is EMPTY, do NOT reload. User wants bot to
    // stop and wait when oficina is empty. Previously this function only checked "no hay
    // citas" text and started a reload loop WITHOUT checking if oficina was empty.
    // This caused the bot to keep reloading even when the user wanted it idle.
    // Now: if oficina is empty (or "empty"/"vac\u00edo" text), bot shows a wait banner and
    // does NOT reload \u2014 user must manually select oficina.
    var c = C();
    var _oficVal = (c.oficina || '').trim();
    var _oficLower = _oficVal.toLowerCase();
    var _EMPTY_WORDS = ['empty', 'vac\u00edo', 'vacio', 'vac\u00eda', 'vacia', 'ninguna', 'ninguno', 'none', 'n/a', 'null'];
    var _oficIsEmpty = (_oficVal === '' || _oficVal === null || _oficVal === undefined || _EMPTY_WORDS.indexOf(_oficLower) !== -1);
    if (_oficIsEmpty) {
      L('checkNoCitaAndRefresh: Oficina empty + No hay citas \u2014 bot IDLE, NO reload. User must select oficina manually.', '#888888');
      showBanner('\u23f3 Oficina field khali hai \u2014 bot wait kar raha hai. Panel mein oficina dalo ya manually select karo. Reload nahi hoga.', 'linear-gradient(135deg,#554400,#332200)');
      return true;  // handled \u2014 caller should stop (no reload)
    }

    // \u2500\u2500 GUARD v70: Never reload if LIBRE table OR cita radio cards are present \u2500\u2500
    // LIBRE table page and cita card page must NEVER be reloaded by this function
    var _hasLibreCell = Array.from(document.querySelectorAll('td')).some(function(td) {
      return td.textContent.trim().toUpperCase() === 'LIBRE' || td.textContent.trim().toUpperCase() === 'OCUPADO';
    });
    if (_hasLibreCell) {
      L('checkNoCitaAndRefresh: LIBRE table on page \u2014 NO reload, letting step7 handle', '#00ff88');
      return false;
    }
    if (hasCitasOnPage()) {
      L('checkNoCitaAndRefresh: Cita radio cards on page \u2014 NO reload, letting step7_proceed handle', '#00ff88');
      return false;
    }

    // \u2500\u2500 v103: No-cita detected on Step 6/7 \u2192 NO reload here. Restart whole flow from the start.
    // (PKT-second reload now lives on the NIE page right after Con Cl@ve \u2014 see step5_Autofill.)
    restartFromStart('No hay citas (Step 7)');
    return true;  // handled \u2014 caller should stop
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // MUTATION OBSERVER \u2014 watches for LIBRE, S\u00cd dialog
  // appearing dynamically on the page
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function startObserver() {
    var obs = new MutationObserver(function() {
      // \u2500\u2500 "Por favor, selecciona un tr\u00e1mite" dialog \u2014 close it and retry tramite \u2500\u2500
      var bodyTxt2 = (document.body ? document.body.innerText : '').toLowerCase();
      if (bodyTxt2.includes('selecciona un tr') || bodyTxt2.includes('por favor, selecciona')) {
        var dlgBtns = Array.from(document.querySelectorAll('button,input[type=button],input[type=submit]'));
        var aceptarBtn = dlgBtns.find(function(b) {
          var t = (b.value || b.textContent || '').trim().toUpperCase();
          return t === 'ACEPTAR' || t === 'ACEPTAR' || t === 'OK';
        });
        if (aceptarBtn && !aceptarBtn.dataset.dlgClosed) {
          aceptarBtn.dataset.dlgClosed = '1';
          L('Tramite dialog detected \u2014 closing and retrying tramite selection', '#ff8800');
          showBanner('\u26a0\ufe0f Tramite selecto nahi \u2014 dobara try ho raha hai...', '#884400');
          humanTapSync(aceptarBtn);
          setTimeout(function() { step2_Tramite(); }, 600);
        }
        return;
      }

      // S\u00cd confirm dialog \u2014 handled ONLY by the poller below (observer does NOT click SI to avoid race)
      // Observer just logs it; poller does the actual click after captcha check

      // LIBRE slot appeared \u2014 use __LIBRE_CLICKED__ guard to prevent multiple triggers
      // FIX v57: Added __LIBRE_RUNNING__ check + debounce to prevent observer storm
      // (characterData mutations on LIBRE table fire 100s of callbacks per second)
      if (/acCitar|acOfertarCita/.test(window.location.pathname)) {
        if (probeLocked()) return;     // v2.28.9: random NIE \u2014 observer LIBRE / calendar par bhi click nahi karega
        if (!__LIBRE_CLICKED__ && !__LIBRE_RUNNING__) {
          if (!window.__LIBRE_OBS_DEBOUNCE__) {
            window.__LIBRE_OBS_DEBOUNCE__ = true;
            setTimeout(function() { window.__LIBRE_OBS_DEBOUNCE__ = false; }, 500);
            var libreEls = Array.from(document.querySelectorAll('td,span,div,a')).filter(function(el){
              return el.textContent.trim().toUpperCase() === 'LIBRE' && !el.dataset.libreClicked;
            });
            if (libreEls.length) {
              L('LIBRE detected by observer \u2014 triggering click', '#00ff88');
              clickLibreAndConfirm();
            }
          }
        }
        // FIX v32-fix8: Calendar page detected -- click day then LIBRE
        if (!__CALENDAR_CLICKED__ && isCalendarPage()) {
          L('CALENDAR PAGE detected by observer -- clicking date', '#00ff88');
          var _obsCalClicked = clickCalendarDateInRange();
          if (_obsCalClicked) {
            // After calendar click, LIBRE may already be on page
            setTimeout(function() {
              if (!__LIBRE_CLICKED__) {
                var hasL = Array.from(document.querySelectorAll('td')).some(function(el){
                  return el.textContent.trim().toUpperCase() === 'LIBRE';
                });
                if (hasL) clickLibreAndConfirm();
              }
            }, 600);
          }
        }
      }
    });

    if (document.body) {
      // FIX v57: Removed characterData:true \u2014 it caused 100s of mutations/sec on LIBRE table
      // text nodes, freezing the page. childList+subtree is sufficient for DOM changes.
      obs.observe(document.body, {childList:true, subtree:true});
    } else {
      document.addEventListener('DOMContentLoaded', function(){
        obs.observe(document.body, {childList:true, subtree:true});
      });
    }

    // \u2500\u2500 Global S\u00cd-button poller \u2014 SINGLE source of SI auto-click \u2500\u2500
    // Waits 2s after detection (v64), then clicks up to 3 S\u00cd buttons together
    setInterval(function() {
      if (!ON()) return;
      if (probeLocked()) return;     // v2.28.9: random NIE
      tickConformeCheckboxesIfPresent(); // v80.1: keep final confirm-page checkboxes ticked
      if (__SI_BANNER_SHOWN__) return;
      var siBtn = findSiButton();
      if (!siBtn) return;
      // Guard: fire S\u00cd only after cita card Siguiente was sent \u2014 LIBRE page has its own dedicated S\u00cd click
      var canClickSi = __SIG_STEP7_SENT__;
      if (!canClickSi) return;
      // Guard: captcha input must be filled (if captcha field exists)
      // v81 FIX: prefer exact name="txtCaptcha" field (same as captcha_content.js
      // fills); fallback excludes hidden inputs to avoid matching a non-empty
      // hidden token field and falsely thinking the captcha is already solved.
      var captchaInput = document.querySelector('input[name="txtCaptcha"]') ||
        document.querySelector('input[id*="captcha" i]:not([type="hidden"]), input[name*="captcha" i]:not([type="hidden"]), input[placeholder*="captcha" i]:not([type="hidden"]), input[placeholder*="texto" i]:not([type="hidden"])');
      if (captchaInput && !captchaInput.value.trim()) {
        L('S\u00cd poller: captcha field empty \u2014 waiting for user to fill...', '#ff8800');
        showBanner('\u23f3 Captcha fill karo phir S\u00cd auto-click hoga...', '#884400');
        return;  // wait \u2014 do NOT set __SI_BANNER_SHOWN__ yet
      }
      __SI_BANNER_SHOWN__ = true;
      // Cita card page \u2192 S\u00cd after 150ms (LIBRE page handled separately)
      L('S\u00cd button visible \u2014 auto-clicking in 150ms (cita card poller)', '#00ff88');
      showBanner('\u2705 S\u00cd detectado \u2014 confirmando en 150ms...', 'linear-gradient(135deg,#006600,#004400)');
      setTimeout(function() {
        var sBtns = findAllSiButtons(3);
        if (!sBtns.length) return;
        sBtns.forEach(function(s) { try { humanTapSync(s); } catch(e) {} });
        L('S\u00cd clicked (' + sBtns.length + 'x)!', '#00ff88');
      }, 150);
    }, 1500);
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // ROUTER \u2014 maps real URLs to steps
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // v2.19.7: confirmation page kabhi bhi (SPA bina reload) aaye to pakad lo \u2014 screenshot + notification
  if (window === window.top && !window.__CONF_WATCH__) {
    window.__CONF_WATCH__ = setInterval(function () {
      try { if (!window.__CONFIRMED_DONE__ && ON() && isRealConfirmation()) { L('CITA CONFIRMADA (watcher)', '#00ff88'); step9_Confirmed(); } } catch (e) {}
    }, 1000);
  }
  function route() {
    if (window.__RESUBMITTING__) return;   // v2.29.5.34: pichla POST dobara ja raha hai \u2014 is (Provincia) page par kuch nahi
    if (window.__ALL_IP_DONE__) return;   // v2.23: sab IP 5/5 \u2014 bot band
    if (!ON()) { L('Bot not active', '#888888'); return; }
    // v2.19.4: CITA CONFIRMADA + Justificante wala page kisi bhi URL par ho \u2014 foran confirm + screenshot
    try { if (isRealConfirmation()) { L('CITA CONFIRMADA page pehchana', '#00ff88'); step9_Confirmed(); return; } } catch (e) {}
    try { if (relayRole() === 'W' && ssGet('__KA_BACK__') && relayKeepAliveBack()) return; } catch (e) {}   // v2.20
    // v2.29.5.35: Anular page (asli URL acBuscarCitaAnular) par aaye magar keepalive ka nishan nahi mila (page badalte waqt kho gaya) =>
    //   Solicitar par intezar chal raha tha (__SOLW__) to bhi Volver => wapas Solicitar. Pehle yahan "Bot no reconoce esta p\u00e1gina" aa kar ruk jata tha.
    try {
      if (relayRole() === 'W' && !ssGet('__KA_BACK__') && /anular/i.test(location.pathname || '') && (ssGet('__SOLW__') || ssGet('__RL_W2__')) && kaIsAnularPage()) {
        L('KEEPALIVE: Anular page (' + location.pathname + ') \u2014 nishan nahi tha, phir bhi Volver \u2192 Solicitar', '#888888');
        ssSet('__KA_BACK__', String(Date.now()));
        if (relayKeepAliveBack()) return;
      }
    } catch (e) {}
    // Reset per-page locks on every route call
    window.__STEP7_RUNNING__ = false;
    window.__SIGUENTE_PAGE_LOCK__ = false;  // reset Siguiente lock on new page
    window.__LIBRE_RETRY_COUNT__ = 0;       // reset LIBRE retry counter on new page
    window.__LIBRE_OBS_DEBOUNCE__ = false;  // reset observer debounce
    __CALENDAR_CLICKED__ = false;
    try { sessionStorage.removeItem('__LIBRE_SI_RETRY_COUNT__'); } catch(e) {} // v94: reset captcha retry counter on new page

    // \u2500\u2500 SEARCH MODE: navigate but only check for slot, no booking \u2500\u2500
    if (isSearchMode()) {
      var path = window.location.pathname;
      var bt = (document.body ? document.body.innerText : '').toLowerCase();
      // On slot/validate page \u2014 check availability and report
      if (path.includes('acCitar') || path.includes('acOfertarCita') || path.includes('acValidarEntrada')) {
        if (searchModeCheck()) return; // cita found \u2192 BG handles it
      }
      // Otherwise proceed normally to navigate to slot page (fill provincia, tramite, etc)
      // but don't book \u2014 just get to acCitar page for the check
    }

    var url = window.location.href;
    var host = window.location.hostname;
    var path = window.location.pathname;
    L('ROUTE: ' + url, '#4444ff');

    var bodyText = (document.body ? document.body.innerText : '').toLowerCase();

    // \u2500\u2500 /TSPD/ = bot-protection gateway page \u2500\u2500
    // The site injects a /TSPD/?type=21 page before showing the real content.
    // We must wait for it to auto-redirect, OR detect what's on the page.
    if (path.includes('/TSPD/') || path.includes('/tspd/')) {
      L('TSPD gateway detected \u2014 waiting for real page...', '#ff8800');
      showBanner('\u23f3 Bot esperando p\u00e1gina real (gateway TSPD)...', 'linear-gradient(135deg,#886600,#443300)');

      // The page will auto-redirect. Watch for the actual content to appear.
      var tspd_tries = 0;
      var tspd_iv = setInterval(function() {
        tspd_tries++;
        var newPath = window.location.pathname;
        var newBody = (document.body ? document.body.innerText : '').toLowerCase();

        // If URL changed away from TSPD, re-route
        if (!newPath.includes('/TSPD/') && !newPath.includes('/tspd/')) {
          clearInterval(tspd_iv);
          L('TSPD redirect complete \u2192 ' + newPath, '#00cc66');
          setTimeout(route, 800);
          return;
        }

        // If the page redirected to actual index/provincia URL \u2014 run step1
        var newPath2 = window.location.pathname;
        if (/\/(icpplustiem|icpplustieb|icpplus|icpco|icpcotieb)\/?(?:index)?$/i.test(newPath2) ||
            newPath2.endsWith('/index') || newPath2.endsWith('/index.html')) {
          clearInterval(tspd_iv);
          L('Provincia index URL detected on TSPD page \u2014 running step1', '#00cc66');
          step1_Provincia();
          return;
        }

        if (tspd_tries > 30) { // 15s timeout
          clearInterval(tspd_iv);
          L('TSPD timeout \u2014 trying step1 anyway', '#ff4444');
          step1_Provincia();
        }
      }, 500);
      return;
    }

    // \u2500\u2500 v2.28.9: Internal Server Error (HTTP 500) => SIRF page reload. Baaqi sab handlers se PEHLE (Aceptar / restart / IP change kuch nahi); normal page par ginti 0.
    try {
      var _ise = iseDetect(bodyText);
      if (_ise) { iseReload(_ise); return; }
      ssDel('__ISE_N__');
    } catch (e) {}

    // \u2500\u2500 v2.28.8: Con Cl@ve (pasarela) error page \u2014 "Se ha producido un error / Invalid session for the SAML request". Is page par koi button nahi: generic "Aceptar" handler yahan kuch nahi karta tha.
    //    Background se: cookies (ICP + Clave) clear + Provincia page se restart; lagatar failure par IP change / nayi IP (pxFailHit). Generic handler se PEHLE.
    try {
      var _ck = claveErrorKind(host, bodyText);
      if (_ck) { claveFailRestart(_ck); return; }
    } catch (e) {}

    // \u2500\u2500 Generic Error page \u2014 "Se ha producido un error" / "Entrar button not found" \u2500\u2500
    // Just click Aceptar and continue (no reload loop)
    var isGenericError = (
      bodyText.includes('se ha producido un error') ||
      bodyText.includes('entrar button not found')
    );
    if (isGenericError) {
      L('Generic error page detected \u2014 clicking Aceptar to continue', '#ff8800');
      errBackToConClave('Se ha producido un error');
      showBanner('\u26a0\ufe0f Error page \u2014 Aceptar click ho raha hai...', '#884400');
      var errAttempts = 0;
      function clickErrAceptar() {
        errAttempts++;
        var clicked = (
          clickByText('aceptar') ||
          clickKw(['aceptar','accept','ok','continuar'], 0) ||
          (function(){
            var btn = document.querySelector('input[type=submit],button,input[type=button]');
            if (btn) { humanTapSync(btn); return true; }
            return false;
          })()
        );
        if (clicked) {
          L('Error page Aceptar clicked (attempt ' + errAttempts + ')', '#00ff88');
        } else if (errAttempts < 10) {
          setTimeout(clickErrAceptar, 200);
        }
      }
      // v2.29.0: Con Cl@ve se PEHLE ke ICP page par "Se ha producido un error" => background ginta hai (CITA_PRE_FAIL). Pehli baar: Aceptar (pehle jaisa).
      //          2 lagatar error => Aceptar NAHI \u2014 FORAN IP change + cookies clear + Provincia page se restart (proxy OFF ho to sirf cookies clear + restart).
      var _preErr = bodyText.indexOf('se ha producido un error') >= 0 && /administracionelectronica\.gob\.es$/i.test(host) && wPreNiePage();
      if (_preErr && !window.__PRE_FAIL_SENT__) {
        window.__PRE_FAIL_SENT__ = true;
        bgCall({ type: 'CITA_PRE_FAIL', r: 'error', u: 'p' + Math.round(window.performance && performance.timeOrigin || Date.now()) }, 3000).then(function (r) {
          if (r && r.ok && r.action === 'rotate') {
            var _t = 'Con Cl@ve se pehle lagatar error (#' + (r.n || 2) + ') \u2014 ' + (r.px === false ? 'cookies clear (proxy OFF \u2014 IP khud badlen)' : 'IP change + cookies clear') + ', Provincia page se start';
            L('PRE-CLAVE ERROR \u2192 ' + _t, '#ff4444');
            showBanner('\ud83d\udd01 ' + _t, 'linear-gradient(135deg,#aa0000,#550000)');
            setTimeout(function () { if (!window.__ALL_IP_DONE__) { try { window.location.href = r.base || NC_BASE(); } catch (e) {} } }, 20000);       // background se tab navigate na ho paya to khud
            return;
          }
          clickErrAceptar();
        });
        return;
      }
      clickErrAceptar();
      return;
    }

    // \u2500\u2500 Check for "no hay citas" \u2014 only AFTER path is known to be a booking page \u2500\u2500
    // Do NOT call here globally \u2014 it is called inside step6/step7 only.
    // (Global early call was causing false refresh loop on acEntrada personal data page)

    // v2.28.9: purani probe (Solicitar ko 3 min+, booking page nahi) pehle saaf \u2014 phir neeche ka W Salir rule normal chalta hai
    try { probeExpire(); } catch (e) {}
    // v2.29.5.12: booking page (Email / Tel waghaira) ke baad "no hay citas" (Aceptar wala, Salir nahi) \u2014 kisi bhi URL par => office band, probe nahi
    try {
      if (relayRole() !== 'R' && bookReachedRecent() && noCitaTextOnPage() && !pageHasSalir() && !hasCitasOnPage() && !solicitarBtnVisible() &&
          ssGet('__PROBE_ACTIVE__') !== '1' && ssGet('__PROBE_AFTER_SOLICITAR__') !== '1' && !hasRealOptions(getOficinaSel()) && !clickKwSyncExists(['siguiente'])) {
        if (handleNoCitaOutcome()) return;
      }
    } catch (e) {}
    // v2.28.6: W mobile \u2014 sirf-Salir ("no hay citas") page => W ruk jata hai: R ke naye signal ka 2 min intezar (signal par 1 reload; khud reload nahi); 2 min mein signal nahi => restart (relayW_onSalir)
    try {
      if (relayRole() === 'W' && ssGet('__PROBE_AFTER_SOLICITAR__') !== '1' && !bodyText.includes('solicitar cita') && !solicitarBtnVisible() && pageHasSalir() && noCitaTextOnPage() &&
          !hasCitasOnPage() && !hasRealOptions(getOficinaSel()) && !clickKwSyncExists(['siguiente']) &&
          !Array.from(document.querySelectorAll('td')).some(function (td) { return td.textContent.trim().toUpperCase() === 'LIBRE'; })) {
        relayW_onSalir(); return;
      }
    } catch (e) {}
    // v111: asli data ki pass ka aakhri page \u2014 SALIR button aaya => data ki 1 try add (pehle nahi)
    try {
      if (ssGet('__SOL_CLICKED__') === '1' && ssGet('__PROBE_AFTER_SOLICITAR__') !== '1' &&
          !bodyText.includes('solicitar cita') && !solicitarBtnVisible() && pageHasSalir() && !isRealConfirmation(bodyText) && !window.__DATA_TRY_SENT__) {
        window.__DATA_TRY_SENT__ = true; ssDel('__SOL_CLICKED__');
        L('Aakhri page par SALIR aaya \u2192 data try +1', '#00aaff');
        bgCall({ type: 'CITA_DATA_TRY' }, 3000);
      }
    } catch (e) {}

    // v108 / v2.28.9: random-NIE probe ka nateeja + booking guard (random NIE se kabhi koi booking step nahi) + asli data ka "theek sabit" hona
    try { if (window.__PROBE_ABORTED__) return; if (probeCheckPage()) return; } catch (e) {}
    try { dataOkWatch(); } catch (e) {}
    try { bookReachedMark(); } catch (e) {}      // v2.29.5.12

    // \u2500\u2500 WAF Block page \u2014 "The requested URL was rejected" \u2500\u2500
    // When site firewall blocks the request, auto-clear cookies and reload
    var isWafBlocked = (
      bodyText.includes('the requested url was rejected') ||
      bodyText.includes('requested url was rejected') ||
      bodyText.includes('your support id is') ||
      bodyText.includes('please consult with your administrador') ||
      bodyText.includes('consult with your admin') ||
      bodyText.includes('too many requests') ||
      bodyText.includes('demasiadas solicitudes') ||
      bodyText.includes('demasiadas peticiones')
    );
    if (isWafBlocked) {
      // v111: office-open par nayi IP se reload karte hi WAF "rejected" => wo booking IP kharab (pool mein), cookies/session
      // chhede bina FOREN agli fresh IP connect karke NIE page dobara reload (max 4 koshish) \u2014 3/8/15s wait nahi.
      try {
        var _bkAt = parseInt(ssGet('__NIE_BOOK_RELOAD__') || '0', 10) || 0;
        var _bkTries = parseInt(ssGet('__BOOK_WAF_TRIES__') || '0', 10) || 0;
        if (_bkAt && (Date.now() - _bkAt) < 90000 && _bkTries < 4) {
          ssSet('__BOOK_WAF_TRIES__', String(_bkTries + 1));
          L('WAF reject nayi booking IP par (try ' + (_bkTries + 1) + '/4) \u2192 IP flag + agli fresh IP + reload', '#ff4444');
          showBanner('\ud83d\udeab Ye booking IP block \u2014 agli fresh IP connect ho rahi hai, phir foran reload (try ' + (_bkTries + 1) + '/4)', 'linear-gradient(135deg,#aa0000,#550000)');
          bgCall({ type: 'CITA_IP_FLAG' }, 3000).then(function () {
            return proxyBookUntilConnected(1);
          }).then(function () {
            ssSet('__NIE_BOOK_RELOAD__', String(Date.now()));
            window.location.reload();
          });
          return;
        }
        if (_bkTries >= 4) { ssDel('__BOOK_WAF_TRIES__'); ssDel('__NIE_BOOK_RELOAD__'); }
      } catch (e) {}
      // Track consecutive WAF blocks using sessionStorage (survives reload, cleared on real page)
      var _wafCount = parseInt(sessionStorage.getItem('__WAF_COUNT__') || '0', 10) + 1;
      try { sessionStorage.setItem('__WAF_COUNT__', String(_wafCount)); } catch(e) {}

      var _wafWait = _wafCount >= 3 ? 15000 : (_wafCount === 2 ? 8000 : 3000);
      if (relayRole() === 'R') { relaySend({ type: 'R_ERROR', reason: 'WAF / too many requests' }); _wafWait = 2500; }
      // v2.28.2: IP-block usool \u2014 is IP par PEHLI baar: sirf cookies clear + reload (IP wahi); usi IP par DOBARA: IP change.
      // Hisaab background mein (CITA_IP_BLOCK, har IP ka alag); pehle yahan har block par seedha IP badal di jati thi.
      wafHandleBlock(_wafCount, _wafWait, false);
      return;
    }

    // \u2500\u2500 Page loaded successfully (not WAF blocked) \u2014 reset WAF counter \u2500\u2500
    try { sessionStorage.removeItem('__WAF_COUNT__'); } catch(e) {}

    // \u2500\u2500 Session expired / infogenerica page \u2500\u2500
    // URL: /icpplus/infogenerica or any page showing "sesi\u00f3n ha caducado" / "iniciar de nuevo"
    // Action: immediately click Aceptar to restart
    var isSessionExpired = (
      path.includes('infogenerica') ||
      bodyText.includes('sesi\u00f3n ha caducado') ||
      bodyText.includes('sesion ha caducado') ||
      bodyText.includes('demasiado tiempo inactiva') ||
      bodyText.includes('iniciar de nuevo la solicitud') ||
      bodyText.includes('iniciar de nuevo la')
    );
    if (isSessionExpired) {
      // v2.29.5.12: "Su sesi\u00f3n ha caducado por permanecer demasiado tiempo inactiva" box \u2014 SIRF "Volver" dabana hai (pehle Aceptar dhoondta tha, nahi milta to
      //   page ka pehla koi bhi button dab jata tha). Volver na mile to hi Aceptar.
      L('Session caducada page \u2014 Volver dabaunga', '#ff8800');
      errBackToConClave('sesion caducada');
      showBanner('\u23f3 Sesi\u00f3n caducada \u2014 Volver dab raha hai, phir shuru se...', 'linear-gradient(135deg,#884400,#442200)');
      sesCaducadaClick('route', true);
      return;
    }

    // \u2500\u2500 Pasarela Clave \u2500\u2500
    if (host.includes('pasarela.clave.gob.es') || host.includes('pasarela-ident.clave.gob.es')) {
      try { if (!window.__PRE_OK_SENT__) { window.__PRE_OK_SENT__ = true; bgCall({ type: 'CITA_PRE_OK' }, 2000); } } catch (e) {}      // v2.29.0: Con Cl@ve tak pahunch gaye \u2014 "Con Cl@ve se pehle" ke lagatar errors ki ginti 0
      step4_Pasarela(); return;
    }

    // \u2500\u2500 Main ICP pages \u2500\u2500
    if (host.includes('administracionelectronica.gob.es') || host.includes('administracionespublicas.gob.es')) {

      // \u2550\u2550 URL PATH TAKES ABSOLUTE PRIORITY \u2014 checked first, no body-text override \u2550\u2550

      // v2.11: "has superado el m\u00e1ximo de citas en vigor" => is NIE ki cita pehle se booked \u2014 nayi profile
      try {
        if (relayRole() !== 'R' && (bodyText.indexOf('superado el m\u00e1ximo de citas') >= 0 || bodyText.indexOf('superado el maximo de citas') >= 0)) {
          if (!window.__ALREADY_SENT__) {
            window.__ALREADY_SENT__ = true;
            var _idm = (document.body.innerText || '').match(/([A-Z0-9]{7,})\s*$/m);
            L('Already booked (maximo de citas en vigor) \u2192 nayi profile start', '#ff8800');
            showBanner('\u2139\ufe0f Is NIE ki cita pehle se booked hai \u2014 agli profile start ho rahi hai...', 'linear-gradient(135deg,#884400,#442200)');
            var _ab = (document.body.innerText || '').match(/Identidad del usuario de cita\s*\n+\s*(.+?)\s+-\s+([A-Z0-9]{7,})/i);
            bgSend({ type: 'CITA_ALREADY_BOOKED', nie: (_ab ? _ab[2].toUpperCase() : (C().nie || '')), nombre: (_ab ? _ab[1].trim() : (C().profileName || '')) });
            setTimeout(clickSalirBtn, 2500);
          }
          return;
        }
      } catch (e) {}
      // v2.10: W apni stage R ko bataye
      try { if (relayRole() === 'W') relayReportStage(path, bodyText); } catch (e) {}

      // v2.29.5.21: "Solicitar Cita" page KISI BHI URL par (Anular -> Volver ke baad site Solicitar page doosre URL par dikhati hai,
      //   misal acEntrada / acCitar) => step6 (intezar + 1-min / 4-min chakkar + signal par click). Pehle URL dekh kar NIE / Oficina step chalta:
      //   timer gayab, signal aata magar kuch nahi hota.
      if (path.indexOf('acValidarEntrada') < 0 && isSolicitarPageNow()) {
        L('ROUTE: Solicitar Cita page (URL: ' + path + ') \u2014 step6', '#00aaff');
        checkNoCitaAndRefresh() || step6_SolicitarCita(); return;
      }
      // Step 5: acEntrada \u2014 MUST be before provincia check (also has select + cita previa text)
      if (path.includes('acEntrada')) {
            // v2.28.8: Con Cl@ve (ya Sin Cl@ve) paar karke NIE page tak pahunch gaye => lagatar-failure ki ginti 0 (background pxFailOk)
            try { if (!window.__CL_OK_SENT__) { window.__CL_OK_SENT__ = true; bgCall({ type: 'CITA_CLAVE_OK' }, 2000); } } catch (e) {}
            step5_Autofill(); return;
      }

      // Step 6: acValidarEntrada
      if (path.includes('acValidarEntrada')) {
        checkNoCitaAndRefresh() || step6_SolicitarCita(); return;
      }

      // Step 7: acCitar / acOfertarCita
      // GUARD: if Provincia dropdown is visible on this page (no-hay-citas redirect),
      // run step1_Provincia instead of step7_Citar
      if (path.includes('acCitar') || path.includes('acOfertarCita')) {
        // GUARD: This exact URL is used by the site for TWO different pages
        // (SPA-style \u2014 URL stays the same): the Oficina/LIBRE selection page,
        // AND (sometimes) the Telefono/Email formulario. Detect which one is
        // actually rendered via body text, and route to the correct step \u2014
        // without disturbing the original acCitar (step7) behavior at all.
        var _formularioOnCitar = (
          (bodyText.includes('tel\u00e9fono') || bodyText.includes('telefono')) &&
          (bodyText.includes('correo electr\u00f3nico') || bodyText.includes('correo electronico') ||
           bodyText.includes('repite') || bodyText.includes('e-mail')) &&
          !bodyText.includes('selecciona oficina') &&
          !bodyText.includes('provincias disponibles')
        );
        if (_formularioOnCitar) {
          L('acCitar: Tel/Email formulario detected on this URL \u2014 running step8_Formulario', '#ff8800');
          step8_Formulario(); return;
        }

        var _provinciaOnCitar = (function() {
          var sels = Array.from(document.querySelectorAll('select'));
          return sels.some(function(s) {
            var opts = Array.from(s.options).map(function(o){ return o.text.toLowerCase(); }).join(' ');
            return /madrid|barcelona|albacete|alicante|zaragoza|sevilla|murcia|granada|valencia|coru\u00f1a/.test(opts)
                   && s.options.length > 3
                   && !opts.includes('comisaria') && !opts.includes('cnp');
          });
        })();
        if (_provinciaOnCitar) {
          L('acCitar: Provincia dropdown detected \u2014 running step1_Provincia', '#ff8800');
          step1_Provincia(); return;
        }
        if (checkNoCitaAndRefresh()) return;
        step7_Citar(); return;
      }

      // Step 8: acVerFormulario
      if (path.includes('acVerFormulario')) {
        step8_Formulario(); return;
      }

      // Step 9: OTP / Verification code page
      if (path.includes('acVerificarSMS') || path.includes('acValidarSMS') ||
          path.includes('acOTP') || path.includes('verificarCodigo') ||
          bodyText.includes('c\u00f3digo de verificaci\u00f3n') || bodyText.includes('codigo de verificacion') ||
          bodyText.includes('introduce el c\u00f3digo') || bodyText.includes('introduzca el c\u00f3digo') ||
          bodyText.includes('sms') && bodyText.includes('c\u00f3digo') ||
          (bodyText.includes('c\u00f3digo') && bodyText.includes('confirmar') && !bodyText.includes('solicitar cita'))) {
        step9_OTP(); return;
      }

      // Step 3: acInfo
      if (path.includes('acInfo')) {
        step3_acInfo(); return;
      }

      // Confirmation \u2014 acVerificarCita is used for TWO different screens (SPA-style,
      // same URL): (1) the review screen with "Estoy conforme" checkbox + CONFIRMAR
      // button, and (2) the actual "CITA CONFIRMADA" success screen. Detect which one
      // is rendered via body text before deciding what to do.
      if (path.includes('acVerificarCita') || path.includes('acConfirmar')) {
        var _isConfirmedPage = bodyText.includes('cita confirmada') ||
                                bodyText.includes('justificante de cita') ||
                                bodyText.includes('n\u00ba de justificante');
        var _isReviewPage = !_isConfirmedPage && (
          bodyText.includes('estoy conforme con la informaci\u00f3n') ||
          bodyText.includes('estoy conforme con la informacion') ||
          (bodyText.includes('confirmar') && bodyText.includes('otros datos'))
        );
        if (_isReviewPage) {
          step_acVerificarCita_Review();
          return;
        }
        L('CITA CONFIRMADA!', '#00ff88');
        step9_Confirmed();
        return;
      }

      // Step 1: Provincia index \u2014 URL-based OR page has the Provincia dropdown visible
      // "PROVINCIAS DISPONIBLES" heading + select with provincia options = always Provincia page
      // This covers redirect after "no hay citas" + Salir button flows
      var hasProvinciaDropdown = (function() {
        var sels = Array.from(document.querySelectorAll('select'));
        return sels.some(function(s) {
          var opts = Array.from(s.options).map(function(o){ return o.text.toLowerCase(); }).join(' ');
          return /madrid|barcelona|albacete|alicante|zaragoza|sevilla|murcia|granada|valencia|coru\u00f1a/.test(opts)
                 && s.options.length > 3;
        });
      })();

      var isProvinciaPage = (
        /\/(icpplustiem|icpplustieb|icpplus|icpco|icpcotieb)\/?(?:index)?$/i.test(path) ||
        path.endsWith('/index') ||
        path.endsWith('/index.html') ||
        // Provincia dropdown visible on page (covers Salir redirect + no-hay-citas redirect)
        (hasProvinciaDropdown && (
          bodyText.includes('provincias disponibles') ||
          bodyText.includes('selecciona provincia') ||
          bodyText.includes('seleccione provincia')
        ))
      );

      if (isProvinciaPage) {
            step1_Provincia(); return;
      }

      // Step 2: Tramite \u2014 /citar URL or body has tramite section headings
      if (path.includes('/citar') || path.includes('/acTramite') || path.includes('/tramite') ||
          bodyText.includes('tr\u00e1mites polic\u00eda nacional') ||
          bodyText.includes('tramites policia nacional') ||
          bodyText.includes('tr\u00e1mites oficinas de extranjer\u00eda') ||
          bodyText.includes('selecciona tr\u00e1mite') ||
          bodyText.includes('seleccionar tramite')) {
        step2_Tramite(); return;
      }

      // Step 3: acInfo \u2014 info page with Entrar/Volver
      // Covers: /icpplus/acInfo, /icpplustiem/acInfo, /icpplustieb/acInfo
      if (path.includes('acInfo') ||
          bodyText.includes('presentaci\u00f3n con') || bodyText.includes('presentacion con') ||
          bodyText.includes('presentaci\u00f3n sin') || bodyText.includes('presentacion sin') ||
          (bodyText.includes('entrar') && bodyText.includes('volver') &&
           !bodyText.includes('provincias') && !bodyText.includes('tramite') &&
           !bodyText.includes('n.i.e') && !bodyText.includes('solicitar cita'))) {
        step3_acInfo(); return;
      }

      // Step 5: acEntrada body detection (fallback \u2014 path already handled above)
      if (bodyText.includes('introduce los datos del solicitante') ||
          bodyText.includes('tipo de documento') ||
          (bodyText.includes('n.i.e') && bodyText.includes('nombre y apellidos'))) {
            step5_Autofill(); return;
      }

      // Step 6: acValidarEntrada body fallback
      if (bodyText.includes('solicitar cita') && bodyText.includes('consultar citas')) {
        checkNoCitaAndRefresh() || step6_SolicitarCita(); return;
      }

      // Step 7: acCitar \u2014 Oficina + slot
      if ((path.includes('acCitar') || path.includes('acOfertarCita') ||
          bodyText.includes('selecciona oficina') ||
          bodyText.includes('cita 1')) &&
          !bodyText.includes('provincias disponibles') && !bodyText.includes('selecciona provincia')) {
        step7_Citar(); return;
      }

      // Step 8: acVerFormulario \u2014 contact info
      if (path.includes('acVerFormulario') ||
          (bodyText.includes('tel\u00e9fono') && bodyText.includes('correo electr\u00f3nico'))) {
        step8_Formulario(); return;
      }

      // Confirmation page
      if (path.includes('acVerificarCita') || path.includes('acConfirmar') ||
          bodyText.includes('cita confirmada') || bodyText.includes('cita reservada')) {
        L('CITA CONFIRMADA!', '#00ff88');
        step9_Confirmed();
        return;
      }

      // Unknown \u2014 log and try to detect from page content
      L('Unknown path: ' + path + ' \u2014 detecting from body...', '#ff8800');

      // Body-based detection fallback
      if (bodyText.includes('selecciona tr\u00e1mite') || bodyText.includes('polic\u00eda nacional')) {
        step2_Tramite();
      } else if (bodyText.includes('entrar') && bodyText.includes('volver') ||
                 bodyText.includes('presentaci\u00f3n con') || bodyText.includes('presentacion con') ||
                 bodyText.includes('presentaci\u00f3n sin') || bodyText.includes('presentacion sin')) {
        step3_acInfo();
      } else if (bodyText.includes('n.i.e') || bodyText.includes('tipo de documento')) {
        step5_Autofill();
      } else if (bodyText.includes('solicitar cita')) {
        step6_SolicitarCita();
      } else if (bodyText.includes('selecciona oficina') || bodyText.includes('cita 1')) {
        step7_Citar();
      } else if (bodyText.includes('tel\u00e9fono') && bodyText.includes('correo')) {
        step8_Formulario();
      } else {
        L('Cannot detect page \u2014 no action taken', '#ff4444');
        showBanner('\u26a0\ufe0f Bot no reconoce esta p\u00e1gina: ' + path, '#884400');
      }
    }
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // COOKIE BANNER AUTO-DISMISS \u2014 runs once at boot before route()
  // Clicks Accept/Aceptar/OK on cookie consent overlays that block
  // the bot from interacting with the real page content.
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function dismissCookieBanner() {
    var COOKIE_KWS = [
      'aceptar', 'accept', 'aceptar todo', 'accept all',
      'acepto', 'i accept', 'ok', 'entendido', 'entiendo',
      'allow all', 'permitir', 'agree', 'got it',
      'aceptar cookies', 'accept cookies'
    ];
    var COOKIE_BANNER_IDS = [
      'cookie', 'cookies', 'consent', 'gdpr', 'rgpd', 'cookiebanner',
      'cookiebar', 'cookie-banner', 'cookie-bar', 'cookie-notice',
      'cookie-consent', 'onetrust', 'cookielaw', 'tarteaucitron'
    ];

    // Try clicking Accept inside a cookie overlay first
    var bannerEls = Array.from(document.querySelectorAll(
      '[id*=cookie],[class*=cookie],[id*=consent],[class*=consent],[id*=gdpr],[class*=gdpr],[id*=onetrust],[class*=onetrust]'
    )).filter(function(el){ return el.offsetParent !== null; });

    if (bannerEls.length) {
      bannerEls.forEach(function(banner) {
        var btns = Array.from(banner.querySelectorAll('button,a,input[type=button],input[type=submit],div[role=button],span[role=button]'));
        btns.forEach(function(btn) {
          var t = (btn.value || btn.textContent || btn.title || '').trim().toLowerCase();
          if (COOKIE_KWS.some(function(kw){ return t.includes(kw); })) {
            L('COOKIE: clicking accept in banner: "' + t.substring(0,40) + '"', '#00cc88');
            humanTapSync(btn);
          }
        });
      });
      return;
    }

    // Fallback: any fixed/sticky overlay with accept button
    var fixed = Array.from(document.querySelectorAll('div,section,aside,nav,footer,header')).filter(function(el) {
      var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
      return cs && (cs.position === 'fixed' || cs.position === 'sticky') && el.offsetParent !== null;
    });
    fixed.forEach(function(overlay) {
      var btns = Array.from(overlay.querySelectorAll('button,a,input[type=button],input[type=submit]'));
      btns.forEach(function(btn) {
        var t = (btn.value || btn.textContent || btn.title || '').trim().toLowerCase();
        if (COOKIE_KWS.some(function(kw){ return t.includes(kw); })) {
          L('COOKIE: clicking accept in fixed overlay: "' + t.substring(0,40) + '"', '#00cc88');
          humanTapSync(btn);
        }
      });
    });
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // STEP 9 \u2014 OTP / Verification Code page handler
  // Page shows: C\u00f3digo field + 2 checkboxes + Confirmar button
  // Auto-ticks BOTH checkboxes, notifies user, auto-confirms on OTP entry
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function step9_OTP() {
    if (probeLocked()) return;     // v2.28.9: random NIE
    var c = C();
    L('STEP9 \u2192 OTP/Verificacion page', '#ff8800');
    showBanner('\ud83d\udd11 OTP Code Enter Karo \u2014 Bot baaki sab karega!', 'linear-gradient(135deg,#884400,#441100)');

    // Auto-tick ALL checkboxes (both: "Estoy conforme" + "Acepto recibir info")
    function tickAllCheckboxes() {
      var cbs = Array.from(document.querySelectorAll('input[type=checkbox]'));
      var ticked = 0;
      cbs.forEach(function(cb) {
        if (!cb.checked && !cb.disabled) {
          cb.checked = true;
          cb.dispatchEvent(new Event('input',  {bubbles:true}));
          cb.dispatchEvent(new Event('change', {bubbles:true}));
          humanTapSync(cb);
          ticked++;
        }
      });
      if (ticked) L('OTP: ' + ticked + ' checkbox(es) ticked', '#00cc66');
      return cbs.length;
    }

    var cbCount = tickAllCheckboxes();
    // Retry tick after 500ms in case checkboxes render late
    setTimeout(tickAllCheckboxes, 500);
    setTimeout(tickAllCheckboxes, 1200);

    // Notify background \u2192 status bar notification
    try {
      chrome.runtime.sendMessage({
        type: 'OTP_PAGE_REACHED',
        profileName: c.profileName || c.nombre || 'Profile'
      });
    } catch(e) {}

    // Poll for OTP to be entered by user
    var otpPolled = 0;
    var otpIv = setInterval(function() {
      otpPolled++;

      // Keep checkboxes ticked
      if (otpPolled % 5 === 0) tickAllCheckboxes();

      // Find OTP/C\u00f3digo input
      var otpEl = (
        document.querySelector('input[name*=odigo]') ||
        document.querySelector('input[id*=odigo]') ||
        document.querySelector('input[name*=otp i]') ||
        document.querySelector('input[name*=verificacion]') ||
        document.querySelector('input[name*=sms i]') ||
        document.querySelector('input[placeholder*="digo"]') ||
        (function(){
          var inputs = Array.from(document.querySelectorAll('input[type=text],input[type=number],input:not([type])')).filter(function(el){
            return el.offsetParent !== null && !el.readOnly && !el.disabled &&
                   (el.maxLength >= 4 && el.maxLength <= 10 || el.maxLength === -1);
          });
          return inputs[0] || null;
        })()
      );

      if (!otpEl) {
        if (otpPolled > 10) { clearInterval(otpIv); L('OTP input not found after 10 attempts', '#ff4444'); }
        return;
      }

      var otpVal = (otpEl.value || '').trim();
      if (!otpVal || otpVal.length < 4) {
        if (otpPolled % 15 === 0) showBanner('\u23f3 OTP ka intezaar... Code SMS se dekho aur enter karo!', 'linear-gradient(135deg,#884400,#441100)');
        return;
      }

      // OTP entered by user \u2014 tick checkboxes one final time then confirm
      clearInterval(otpIv);
      tickAllCheckboxes();
      L('OTP entered: ' + otpVal + ' \u2014 confirming in 600ms', '#00ff88');
      showBanner('\u2705 OTP mila! Confirmar ho raha hai...', 'linear-gradient(135deg,#006600,#003300)');

      S(600).then(function() {
        tickAllCheckboxes(); // final tick
        var clicked = (
          clickKw(['enviar','aceptar'], 0) ||
          clickByText('enviar') || clickByText('aceptar')
        );
        L('OTP confirm click: ' + clicked, clicked ? '#00ff88' : '#ff4444');
      });

    }, 1000);
  }

  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  // SEARCH MODE \u2014 when bot is in background auto-search mode
  // Only checks if cita is available, then signals background
  // Does NOT book \u2014 just detects availability
  // \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  function isSearchMode() {
    return window.__CITA_SEARCH_MODE__ === true || (C().searchMode === true);
  }

  function handleSearchModeResult(available, pageText) {
    if (!isSearchMode()) return false;
    var c = C();
    if (available) {
      L('SEARCH MODE: Cita disponible! Notifying background...', '#00ff88');
      try {
        chrome.runtime.sendMessage({
          type: 'CITA_DISPONIBLE_FOUND',
          profileName: c.profileName || c.nombre || 'Profile',
          provincia: c.provinciaText || '',
          tramite: c.tramiteText || '',
          profileIdx: c.profileIdx || 0
        });
        chrome.runtime.sendMessage({ type: 'AUTO_SEARCH_LOG', text: '\u2705 CITA DISPONIBLE: ' + (c.provinciaText||'') + ' | ' + (c.tramiteText||'').substring(0,30) });
      } catch(e) {}
      // Now set this profile as active \u2014 switch from search to booking mode
      try {
        chrome.storage.local.set({
          autoSearchActive: false,
          activeProfile: c.profileIdx || 0,
          citaSettings: c
        });
        // Reload as normal booking bot
        window.__CITA_SEARCH_MODE__ = false;
        c.searchMode = false;
        window.__CITA__ = c;
        var el = document.getElementById('__cita_cfg__');
        if (el) el.setAttribute('data-cfg', JSON.stringify(c));
        setTimeout(function() { window.location.reload(); }, 500);
      } catch(e) {}
    } else {
      L('SEARCH MODE: No cita. Closing tab...', '#888888');
      try { chrome.runtime.sendMessage({ type: 'AUTO_SEARCH_LOG', text: '\u274c No cita: ' + (c.provinciaText||'') + ' | ' + (c.tramiteText||'').substring(0,25) }); } catch(e) {}
      setTimeout(function() { try { window.close(); } catch(e) {} }, 2000);
    }
    return true;
  }

  function boot() {
    startObserver();
    // Show debug banner so user knows bot loaded
    var cfg = C();
    var active = ON();
    try { document.documentElement.setAttribute('data-cita-bot', active ? 'ON' : 'OFF'); } catch (e) {}
    if (active && window === window.top) screenAwake();
    L('BOOT: ON=' + active + ' Prov="' + (cfg.provinciaText||'?') + '" Tram="' + (cfg.tramiteText||'?').substring(0,20) + '"', active ? '#00cc66' : '#ff8800');

    if (!active) {
      showBanner('\u26a0\ufe0f Bot cargado pero NO activo. Pulsa INICIAR en el popup.', 'linear-gradient(135deg,#886600,#554400)');
      // v2.29.5.12: is page par START aaya (popup ka config / loader ka naya config) => page EK dafa reload \u2014 taake poora config (relay role, Con Cl@ve ...) ke saath bot shuru ho.
      //   Pehle bot yahin (aksar Provincia page par) ruka rehta tha jab tak user khud kisi aur page par na jata.
      if (window === window.top) {
        var _actIv = setInterval(function () {
          if (!ON()) return;
          clearInterval(_actIv);
          var last = parseInt(ssGet('__ACT_RELOAD_AT__') || '0', 10) || 0;
          if (Date.now() - last < 15000) { L('START: bot ab ON \u2014 (abhi reload ho chuka) seedha route', '#00cc66'); route(); return; }
          ssSet('__ACT_RELOAD_AT__', String(Date.now()));
          L('START: bot ab ON hua \u2014 page reload (poore config ke saath shuru)', '#00cc66');
          showBanner('\u25b6\ufe0f START mila \u2014 page reload ho kar bot shuru...', 'linear-gradient(135deg,#006633,#003318)');
          setTimeout(function () { try { window.location.reload(); } catch (e) {} }, 300);
        }, 500);
      }
    }

    // Dismiss cookie banners first, then route after short delay
    dismissCookieBanner();
    if (active) { try { relayLegacyClean(); } catch (e) {} }     // v2.28.9: purane 4/6-minute ke nishan (agar is tab mein bache hon) saaf
    // v2.29.0: W \u2014 R ne abhi office OPEN bataya? (page load hote hote pooch lo; tez speed / 1300 ms rule isi se) \u2014 baad mein R_STATUS / R_CONFIRMED events isay taaza rakhte hain
    if (active && window === window.top) { try { if (relayRole() === 'W') relayAsk('state', 1500).then(function (st) { var t = rlOpenFromState(st); if (t) __rlOpenAt = Math.max(__rlOpenAt, t); }); } catch (e) {} }
    var __bootStart = Date.now();
    (function waitThenRoute() {
      if (!pageReady() && (Date.now() - __bootStart) < GATE_MAX_WAIT_MS) {
        setTimeout(waitThenRoute, wFastOn() ? W_FAST_GATE_MS : 250);
        return;
      }
      dismissCookieBanner(); // second pass in case banner appeared after JS render
      tickConformeCheckboxesIfPresent(); // v80.1: final confirm-page checkboxes
      // Check OTP page first
      if (!checkAndHandleOTP()) {
        route();
      }
    })();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  L('v9.5 loaded \u2014 waiting to route', '#0066ff');
})();
