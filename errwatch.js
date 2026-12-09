// ═══════════════════════════════════════════════════════════════════════════
// errwatch.js — v2.29.5.27: Chrome ke ERROR PAGE (jahan bot.js chalta hi nahi) ka ilaaj — background.js importScripts se.
//
//   1) "Confirm Form Resubmission" / net::ERR_CACHE_MISS (gob.es tab par):
//        pehli dafa  -> usi page ka form dobara (v2.29.5.34: tabs.reload nahi — wo Cancel / Continue dialog kholta hai)
//        reload ke baad bhi wahi -> Provincia link (is mobile ka ICP base: icpplus / icpplustiem / icpplustieb) se shuru (cookies saaf)
//   2) KOI BHI error 1 minute tak saaf na ho (Chrome error page / HTTP 4xx-5xx page / proxy / network error, lagatar) ->
//        bot dobara shuru (cookies saaf + Provincia link) — SIRF error aane par: theek page load hote hi ginti khatam.
//        Laal certificate page (certfix.js) is mein nahi — wahan haath se "Proceed" chahiye, restart se kuch nahi badalta.
//
//   Pehchaan (teen raaste, jo pehle mile):
//     - chrome.webNavigation.onErrorOccurred (frameId 0) — ERR_CACHE_MISS bina network request ke bhi yahin aata hai
//     - chrome.webRequest.onErrorOccurred / onCompleted (main_frame, status >= 400)
//     - har 5 s gob.es tab par chhota executeScript: "showing error page" => Chrome error page (kisi event ke bina bhi)
//   net::ERR_ABORTED error NAHI (bot / user ne beech mein naya page khola — normal).
//   Bot band ho (koi profile chal nahi rahi) to kuch nahi karta.
// ═══════════════════════════════════════════════════════════════════════════
var EW = { tabs: {}, STUCK_MS: 60000, POLL_MS: 5000, CACHE_RELOAD_WAIT: 900 };
var EW_IGNORE_RE = /ERR_ABORTED|ERR_BLOCKED_BY_CLIENT|ERR_INVALID_REDIRECT/i;
var EW_CERT_RE = /^net::ERR_CERT_|ERR_SSL_OBSOLETE_VERSION/i;
var EW_CACHE_RE = /ERR_CACHE_MISS/i;

function ewLog(m) { try { addLog('[ERRWATCH] ' + m); } catch (e) { try { console.log('[ERRWATCH]', m); } catch (e2) {} } }
function ewIsGob(u) { return /^https:\/\/[^\/]*\.gob\.es(\/|$)/i.test(String(u || '')); }
function ewSave(o) { try { chrome.storage.local.set({ errwatchLast: Object.assign({ at: Date.now() }, o) }); } catch (e) {} }
function ewBotOn(cb) {
  try { chrome.storage.local.get(['activeProfile'], function (r) { var ap = r && r.activeProfile; cb(ap !== null && ap !== undefined); }); } catch (e) { cb(false); }
}
// Provincia link: is tab ka ICP base, warna is mobile ka aakhri base (proxy_manager LAST_ICP_BASE), warna BASE_URL
function ewBase(url) {
  var b = '';
  try { if (typeof pxIcpBaseOf === 'function') b = pxIcpBaseOf(url); } catch (e) {}
  try { if (!b && typeof LAST_ICP_BASE === 'string' && /^https:\/\/icp\.administracionelectronica\.gob\.es\/icpplus(tiem|tieb)?\/index\.html$/.test(LAST_ICP_BASE)) b = LAST_ICP_BASE; } catch (e) {}
  try { if (!b && typeof BASE_URL === 'string') b = BASE_URL; } catch (e) {}
  return b || 'https://icp.administracionelectronica.gob.es/icpplus/index.html';
}
function ewWipe(cb) {
  var done = false; function fin() { if (done) return; done = true; try { cb(); } catch (e) {} }
  setTimeout(fin, 4000);
  try { if (typeof pxWipeCookies === 'function') { pxWipeCookies(fin); return; } } catch (e) {}
  try { if (typeof clearSiteCookies === 'function') { clearSiteCookies(fin); return; } } catch (e) {}
  fin();
}
function ewSt(tabId) {
  var st = EW.tabs[tabId];
  if (!st) st = EW.tabs[tabId] = { errAt: 0, err: '', url: '', cacheN: 0, busy: false, timer: 0, restarts: 0, okAt: 0 };
  return st;
}
// theek page => silsila khatam
function ewOk(tabId) {
  var st = EW.tabs[tabId]; if (!st) return;
  if (st.errAt) ewLog('tab ' + tabId + ': theek page load — error ginti khatam (' + Math.round((Date.now() - st.errAt) / 1000) + ' s)');
  var keepRes = st.cacheReloadAt && Date.now() - st.cacheReloadAt < 15000;   // v2.29.5.34: dobara-bhejne ka Provincia page (theek) — resubmit ka natija abhi aana hai
  st.errAt = 0; st.err = ''; st.cacheN = keepRes ? 1 : 0; if (!keepRes) st.cacheReloadAt = 0; st.okAt = Date.now();
  clearTimeout(st.timer); st.timer = 0;
}
function ewGo(tabId, url, why, wipe) {
  if (url && url.indexOf('#') < 0) url += '#cita_err';     // v2.29.5.46: bot ko pata chale ye ERROR wala restart hai => Con Cl@ve par rukna
  var go = function () { try { chrome.tabs.update(tabId, { url: url }, function () { void chrome.runtime.lastError; }); } catch (e) {} };
  ewLog('tab ' + tabId + ': ' + why + ' -> ' + url);
  if (wipe) ewWipe(go); else go();
}
// error page commit hone ke baad hi reload (warna pichla page reload ho jata) — tab "complete" ho jaye ya 3 s
function ewWhenSettled(tabId, cb) {
  var t0 = Date.now();
  (function poll() {
    try {
      chrome.tabs.get(tabId, function (tab) {
        if (chrome.runtime.lastError || !tab) return;
        if (tab.status === 'complete' || Date.now() - t0 > 3000) { setTimeout(function () { cb(tab); }, EW.CACHE_RELOAD_WAIT); return; }
        setTimeout(poll, 150);
      });
    } catch (e) {}
  })();
}
function ewCacheMiss(tabId, st, url) {
  st.cacheN++;
  var n = st.cacheN;
  st.busy = true;
  ewWhenSettled(tabId, function (tab) {
    st.busy = false;
    if (EW.tabs[tabId] !== st || st.cacheN !== n || !st.errAt) return;       // is beech theek ho gaya / naya error
    if (n === 1) {
      // v2.29.5.34: chrome.tabs.reload YAHAN NAHI — Android / Kiwi par wo "Confirm Form Resubmission (Cancel / Continue)" dialog kholta hai
      //   jo extension daba nahi sakta. Is ki jagah: Provincia URL + #cita_resubmit=<path> => bot.js wahan se usi page ka form KHUD
      //   dobara bhejta hai (cookies / session wahi). Form yaad na ho => bot Provincia se normal shuru (pehle wala "phir Provincia" qaida).
      var u0 = url || (tab && tab.url) || '', path = '';
      try { path = new URL(u0).pathname; } catch (e) {}
      ewLog('tab ' + tabId + ': Confirm Form Resubmission (ERR_CACHE_MISS) — dialog ke bagair dobara bhejna (' + path + ')');
      ewSave({ stage: 'cache-resubmit', err: st.err, url: url });
      st.cacheReloadAt = Date.now();
      try { chrome.tabs.update(tabId, { url: ewBase(u0) + '#cita_resubmit=' + encodeURIComponent(path) }, function () { void chrome.runtime.lastError; }); } catch (e) {}
      return;
    }
    ewSave({ stage: 'cache-provincia', err: st.err, url: url });
    ewGo(tabId, ewBase(url || (tab && tab.url)), 'reload ke baad bhi ERR_CACHE_MISS — Provincia link se shuru', true);
  });
}
function ewArmStuck(tabId, st) {
  clearTimeout(st.timer);
  var left = Math.max(1000, EW.STUCK_MS - (Date.now() - st.errAt) + 200);
  st.timer = setTimeout(function () { ewStuck(tabId); }, left);
}
function ewStuck(tabId) {
  var st = EW.tabs[tabId]; if (!st || !st.errAt) return;
  if (Date.now() - st.errAt < EW.STUCK_MS) { ewArmStuck(tabId, st); return; }
  if (EW_CERT_RE.test(st.err)) return;                                      // laal cert page: certfix.js sambhalta hai
  ewBotOn(function (on) {
    if (!on || !st.errAt) return;
    try {
      chrome.tabs.get(tabId, function (tab) {
        if (chrome.runtime.lastError || !tab || !ewIsGob(tab.url || st.url)) return;
        st.restarts++;
        var why = 'error 1 minute se saaf nahi hua (' + (st.err || '?') + ') — bot dobara shuru';
        ewSave({ stage: 'restart', err: st.err, url: tab.url, n: st.restarts });
        st.errAt = Date.now(); st.cacheN = 0;                               // naya silsila: ye restart bhi fail ho to 1 minute baad phir
        ewArmStuck(tabId, st);
        ewGo(tabId, ewBase(tab.url || st.url), why, true);
      });
    } catch (e) {}
  });
}
// ek error event
function ewError(tabId, url, err, src) {
  if (typeof tabId !== 'number' || tabId < 0) return;
  err = String(err || '');
  if (EW_IGNORE_RE.test(err)) return;
  if (url && !ewIsGob(url)) return;
  ewBotOn(function (on) {
    if (!on) return;
    var st = ewSt(tabId), now = Date.now();
    var fresh = !st.errAt;
    if (fresh) { st.errAt = now; st.cacheN = 0; ewLog('tab ' + tabId + ': error (' + err + ', ' + src + ') — 1 minute mein saaf na hua to bot dobara shuru'); }
    st.err = err; if (url) st.url = url;
    // ERR_CACHE_MISS ka EK reload ho chuka, aur uske foran baad (15 s) phir error page (wahi ya koi aur) => seedha Provincia link
    if (st.cacheReloadAt && now - st.cacheReloadAt < 15000 && src !== 'poll' && !st.busy) {
      st.cacheReloadAt = 0; st.cacheN = 2;
      ewSave({ stage: 'cache-provincia', err: err, url: url || st.url });
      ewWhenSettled(tabId, function (tab) { if (!st.errAt) return; ewGo(tabId, ewBase(url || st.url || (tab && tab.url)), 'ERR_CACHE_MISS reload ke baad bhi error (' + err + ') — Provincia link se shuru', true); });
      ewArmStuck(tabId, st);
      return;
    }
    if (EW_CACHE_RE.test(err) && !st.busy && (fresh || src !== 'poll')) ewCacheMiss(tabId, st, url || st.url);
    ewArmStuck(tabId, st);
  });
}

try {
  if (chrome.webNavigation && chrome.webNavigation.onErrorOccurred) {
    chrome.webNavigation.onErrorOccurred.addListener(function (d) {
      if (!d || d.frameId !== 0) return;
      ewError(d.tabId, d.url, d.error, 'nav');
    }, { url: [{ hostSuffix: '.gob.es' }] });
  }
} catch (e) { ewLog('webNavigation nahi: ' + (e && e.message)); }
try {
  chrome.webRequest.onErrorOccurred.addListener(function (d) {
    if (!d || d.type !== 'main_frame') return;
    ewError(d.tabId, d.url, d.error, 'req');
  }, { urls: ['https://*.gob.es/*'] });
  chrome.webRequest.onCompleted.addListener(function (d) {
    if (!d || d.type !== 'main_frame') return;
    if (d.statusCode >= 200 && d.statusCode < 400) ewOk(d.tabId);
    else if (d.statusCode >= 400) ewError(d.tabId, d.url, 'HTTP ' + d.statusCode, 'http');
  }, { urls: ['https://*.gob.es/*'] });
  chrome.tabs.onRemoved.addListener(function (id) { var st = EW.tabs[id]; if (st) clearTimeout(st.timer); delete EW.tabs[id]; });
} catch (e) { ewLog('webRequest nahi: ' + (e && e.message)); }

// har 5 s: gob.es tab Chrome error page dikha raha hai? (executeScript wahan mana hota hai: "showing error page")
function ewPoll() {
  ewBotOn(function (on) {
    if (!on) return;
    try {
      chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (tabs) {
        (tabs || []).forEach(function (tab) {
          if (!tab || tab.status !== 'complete') return;
          try {
            chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, func: function () { return location.protocol; } }, function (res) {
              var le = chrome.runtime.lastError;
              if (le && /error page/i.test(String(le.message || le))) {
                var st = EW.tabs[tab.id];
                ewError(tab.id, tab.url, (st && st.errAt && st.err) ? st.err : 'Chrome error page', 'poll');
              }
            });
          } catch (e) {}
        });
      });
    } catch (e) {}
  });
}
try { setInterval(ewPoll, EW.POLL_MS); } catch (e) {}
try { chrome.alarms && chrome.alarms.onAlarm.addListener(function (a) { if (a && a.name === 'ewPoll') ewPoll(); }); chrome.alarms && chrome.alarms.create('ewPoll', { periodInMinutes: 0.5 }); } catch (e) {}
