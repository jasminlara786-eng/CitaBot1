// ═══════════════════════════════════════════════════════════════════════════
// v2.29.0 — LAAL PAGE ("Your connection is not private" / NET::ERR_CERT_*) gob.es par
//
//   Aap ka tareeqa, usi tarteeb mein:
//     1) laal page aaye  -> browser ki history + cache (ALL TIME) clear
//     2) usi tab ka reload (cache bypass)
//     3) reload ke baad bhi laal ho -> "Advanced" -> "Proceed to ... (unsafe)"
//
//   SACH (asli Chromium 153 mein test kiya): Chrome extension ko error page ke andar KUCH click karne hi nahi deta —
//     chrome.scripting.executeScript  -> "Frame with ID 0 is showing error page"
//     chrome.debugger.attach          -> "Cannot attach to this target."
//     content script                  -> error page mein chalta hi nahi
//   (ye Chrome ka apna security pardah hai). Isliye 1) aur 2) bot khud karta hai; 3) ke liye bot ek dafa click ki koshish karta hai
//   (jis browser mein ye allowed ho wahan chal jayega), warna notification + Telegram bhejta hai: "Advanced -> Proceed haath se dabao".
//   Test mein dekha: ek dafa Proceed dabane ke baad Chrome us host ko yaad rakhta hai aur history/cache clear us faisle ko NAHI mitata —
//   yani har host par sirf ek dafa haath se dabana padta hai. Proceed dabate hi bot ka page load hota hai aur bot khud aage chalta hai.
//
//   Pehla handler (background.js mein tab ke title par chalta tha) hata diya, kyunki:
//     - title sirf English mein milta tha (Kiwi ki zubaan alag ho to pakadta hi nahi),
//     - executeScript error page mein chalti hi nahi — click kabhi lagta hi nahi tha,
//     - reload ke baad NORMAL page par bhi "gob.es wala pehla link" / "Continuar" link click kar deta tha (galat page par).
//   Ab pehchaan webRequest.onErrorOccurred se (main_frame, https://*.gob.es/*, error net::ERR_CERT_*) — zubaan se azaad.
//
//   Har tab ki apni ginti (CF.tabs[tabId]):
//     laal page #1        : history + cache clear -> reload
//     laal page #2        : Advanced -> Proceed click ki koshish (sirf #details-button / #proceed-link ko chhoota hai)
//     click na ho sake    : ek dafa notification + Telegram; phir usi tab ka reload: PEHLA RETRY_MS (8 s) baad (agar error khud theek ho sakta ho),
//                           uske baad har RETRY_LATE_MS (30 s) — taake aap araam se Advanced -> Proceed dabayen (reload har 8 s hota to Advanced band ho jata).
//                           Aap ne beech mein haath se Proceed dabaya aur page load ho gaya to reload band — zyada se zyada MAX_RETRIES
//     gob.es ka normal page load ho jaye -> ginti wahin rukti hai, "alert ho chuka" saaf (agla laal page phir batayega)
//     120 second koi laal page na aaye -> naya silsila (agla laal page phir "clear + reload" se)
// ═══════════════════════════════════════════════════════════════════════════
var CF = { tabs: {}, WINDOW_MS: 120000, WAIT_MS: 8000, RETRY_MS: 8000, RETRY_LATE_MS: 30000, MAX_RETRIES: 60 };
var CF_ERR_RE = /^net::ERR_CERT_|ERR_SSL_OBSOLETE_VERSION/i;      // wo errors jin par Chrome laal page + "Advanced" dikhata hai

function cfLog(m) { try { addLog('[CERT] ' + m); } catch (e) { try { console.log('[CERT]', m); } catch (e2) {} } }
function cfHost(u) { try { return new URL(u).host; } catch (e) { return String(u || '').replace(/^https?:\/\//, '').split('/')[0]; } }
function cfSave(o) {
  try { chrome.storage.local.set({ certfixLast: Object.assign({ at: Date.now() }, o) }); } catch (e) {}
}
function cfTell(title, msg) {
  try { showNotification('cert', title, msg, true); } catch (e) {}
  try { sendCitaTelegram({ note: title + '\n' + msg, nombre: 'Cita Bot', nie: '-' }); } catch (e) {}
}

// Ye function error page ke andar chalta hai — sirf Chrome ke apne ids (#details-button, #proceed-link) chhoota hai.
// Promise: 'proceed' | 'advanced-no-proceed-link' | 'no-link' | 'no-interstitial'
function cfPageFn() {
  function shown(e) { return !!(e && (e.offsetWidth || e.offsetHeight || (e.getClientRects && e.getClientRects().length))); }
  var d = document.getElementById('details-button');
  var p = document.getElementById('proceed-link');
  var isErr = location.protocol === 'chrome-error:' || !!document.getElementById('error-code');     // Chrome ka laal page: chrome-error:// document ya #error-code
  if (!isErr || (!d && !p)) return Promise.resolve('no-interstitial');                              // normal page par kuch nahi chhoota
  return new Promise(function (resolve) {
    function go(q) { resolve('proceed'); setTimeout(function () { try { q.click(); } catch (e) {} }, 40); }   // pehle jawab, phir click (click se page badal jata hai)
    if (p && shown(p)) { go(p); return; }
    if (d) { try { d.click(); } catch (e) {} }                       // "Advanced"
    var tries = 0;
    (function wait() {
      var q = document.getElementById('proceed-link');
      if (q && shown(q)) { go(q); return; }
      if (++tries >= 25) { resolve(d ? 'advanced-no-proceed-link' : 'no-link'); return; }
      setTimeout(wait, 150);
    })();
  });
}

// cb(result, errText) — errText khali nahi to browser ne injection mana kar diya
function cfScriptClick(tabId, cb) {
  var once = false; function fin(r, e) { if (once) return; once = true; cb(r, e); }
  try {
    chrome.scripting.executeScript({ target: { tabId: tabId }, world: 'MAIN', func: cfPageFn }, function (res) {
      var le = chrome.runtime.lastError;
      if (le) { fin(null, String(le.message || le)); return; }
      fin(res && res[0] ? res[0].result : null, '');
    });
  } catch (e) { fin(null, String((e && e.message) || e)); }
}

// onErrorOccurred error page COMMIT hone se pehle aata hai — us waqt tab par abhi pichla (bot ka) page hota hai; foran reload karte to
// pichla page reload ho jata aur laal page wala navigation kho jata. Isliye: tab "complete" aur tab ka url = fail hua url hone tak ruko, phir 300 ms.
function cfSameUrl(a, b) {
  try { var x = new URL(a), y = new URL(b); return x.origin === y.origin && x.pathname === y.pathname && x.search === y.search; }
  catch (e) { return String(a || '').split('#')[0] === String(b || '').split('#')[0]; }
}
function cfWaitReady(tabId, url, cb) {                                 // cb(matched)
  var t0 = Date.now(), done = false;
  function fin(m) { if (done) return; done = true; setTimeout(function () { cb(m); }, 300); }
  (function poll() {
    if (done) return;
    try {
      chrome.tabs.get(tabId, function (tab) {
        if (chrome.runtime.lastError || !tab) { fin(false); return; }
        if (tab.status === 'complete' && (!url || cfSameUrl(tab.url, url))) { fin(true); return; }
        if (Date.now() - t0 > CF.WAIT_MS) { fin(false); return; }
        setTimeout(poll, 150);
      });
    } catch (e) { fin(false); }
  })();
}

function cfClearReload(tabId, st, url, err) {
  var host = cfHost(url);
  cfLog('laal page (' + err + ') ' + host + ' — history + cache (all time) clear, phir reload');
  cfSave({ stage: 'clear', err: err, host: host, n: st.n });
  cfWaitReady(tabId, url, function (matched) {
    var once = false;
    function reload() {
      if (once) return; once = true;
      var back = function () { void chrome.runtime.lastError; st.busy = false; st.last = Date.now(); };     // 120 s ki khidki aakhri kaam ke KHATAM hone se gini jati hai
      try {
        if (matched) chrome.tabs.reload(tabId, { bypassCache: true }, back);
        else chrome.tabs.update(tabId, { url: url }, back);              // error page commit nahi dikha: seedha usi URL par dobara
      } catch (e) { st.busy = false; }
    }
    var guard = setTimeout(reload, 6000);                                // clear atak jaye to bhi reload ho
    try {
      chrome.browsingData.remove({ since: 0 }, { history: true, cache: true }, function () { void chrome.runtime.lastError; clearTimeout(guard); reload(); });
    } catch (e) { clearTimeout(guard); reload(); }
  });
}

// click na ho sake: usi tab ko dheere dheere dobara reload (transient error khud theek ho sakta hai; aap ne Proceed dabaya to ruk jata hai)
//   pehla reload RETRY_MS (8 s) baad, phir har RETRY_LATE_MS (30 s) — aap ko Advanced -> Proceed dabane ka waqt mile (har reload Advanced ko band kar deta hai)
function cfRetryLater(tabId, st, url) {
  clearTimeout(st.timer);
  if (st.retries >= CF.MAX_RETRIES) { cfLog('laal page ' + st.retries + ' reload ke baad bhi — ab nahi dohra raha'); return; }
  st.timer = setTimeout(function () {
    if (CF.tabs[tabId] !== st) return;
    if (st.okAt > st.last) return;                                       // is beech koi theek page load ho chuka (haath se Proceed ho gaya)
    try {
      chrome.tabs.get(tabId, function (tab) {
        if (chrome.runtime.lastError || !tab || !cfSameUrl(tab.url, url)) return;      // tab band / kisi aur page par
        st.retries++;
        try { chrome.tabs.reload(tabId, { bypassCache: true }, function () { void chrome.runtime.lastError; }); } catch (e) {}
      });
    } catch (e) {}
  }, st.retries === 0 ? CF.RETRY_MS : CF.RETRY_LATE_MS);
}

// ek "atke hue" silsile mein sirf EK alert (jab tak koi theek page load na ho); naya laal host / naya laal silsila phir batayega
//   kind 'refused': browser ne click mana kiya (Chrome ka security pardah)  |  'nolink': Chrome "Proceed" link hi nahi dikha raha (HSTS / pakka error)
function cfManualAlert(st, host, err, kind) {
  if (st.alerted) return;
  st.alerted = true;
  if (kind === 'nolink') {
    cfTell('🔒 Laal page: Proceed link hi nahi',
      host + ' (' + err + '): Chrome is certificate error par "Proceed" dikha hi nahi raha (HSTS / pakka error) — is site par aage jana mumkin nahi. Network / IP badal kar dekho.');
    return;
  }
  cfTell('🔒 Laal page: Proceed haath se dabao',
    host + ' (' + err + '): bot ne history+cache clear + reload kar liya, magar Chrome extension ko "Advanced → Proceed" khud dabane nahi deta. '
    + 'Ek dafa Advanced → "Proceed to ... (unsafe)" dabao — Chrome us site ko yaad rakhta hai, bot phir khud aage chalega. Tab tak bot pehle ' + (CF.RETRY_MS / 1000) + ' s baad, phir har ' + (CF.RETRY_LATE_MS / 1000) + ' s mein reload karta rahega.');
}

function cfProceed(tabId, st, url, err) {
  var host = cfHost(url);
  cfLog('reload ke baad bhi laal (' + err + ') ' + host + ' — Advanced -> Proceed ki koshish');
  cfSave({ stage: 'proceed', err: err, host: host, n: st.n });
  cfWaitReady(tabId, url, function () {
    cfScriptClick(tabId, function (res, errText) {
      st.busy = false; st.last = Date.now();
      if (!errText && res === 'proceed') {                              // click ho gaya: Chrome ab asli page load karega
        cfLog('Advanced -> Proceed click ho gaya');
        cfSave({ stage: 'proceed', how: 'proceed', err: err, host: host, n: st.n });
        return;
      }
      if (!errText && res === 'no-interstitial') {                      // script chali magar laal page ab hai hi nahi (theek ho gaya / aap ne Proceed dabaya)
        cfLog('laal page ab nahi mila — theek ho gaya');
        return;
      }
      st.noClick = true;                                                 // is silsile mein dobara click ki koshish nahi (browser mana kar chuka / link hi nahi)
      var kind = errText ? 'refused' : 'nolink';
      var why = errText ? errText : 'Proceed link nahi (HSTS / pakka error)';
      cfLog('Advanced/Proceed click nahi ho saka — ' + why);
      cfSave({ stage: 'manual', err: err, host: host, n: st.n, why: why, kind: kind });
      st.kind = kind;
      cfManualAlert(st, host, err, kind);
      cfRetryLater(tabId, st, url);
    });
  });
}

// laal page ka ek event (ek navigation)
function cfHit(tabId, url, err) {
  if (typeof tabId !== 'number' || tabId < 0) return;
  var now = Date.now(), st = CF.tabs[tabId];
  if (!st || now - st.last > CF.WINDOW_MS) {
    if (st) clearTimeout(st.timer);
    st = CF.tabs[tabId] = { n: 0, last: now, busy: false, noClick: false, kind: '', alerted: false, retries: 0, okAt: 0, timer: 0 };
  }
  if (st.busy) return;                                                        // ek waqt mein ek hi kaam
  st.last = now; st.n++;
  clearTimeout(st.timer);
  if (st.n === 1) { st.busy = true; cfClearReload(tabId, st, url, err); return; }
  if (!st.noClick) { st.busy = true; cfProceed(tabId, st, url, err); return; }
  cfSave({ stage: 'manual', err: err, host: cfHost(url), n: st.n, why: 'click mana — reload dohra raha hai' });
  cfManualAlert(st, cfHost(url), err, st.kind);
  cfRetryLater(tabId, st, url);
}

try {
  chrome.webRequest.onErrorOccurred.addListener(function (d) {
    if (!d || d.type !== 'main_frame' || !CF_ERR_RE.test(d.error || '')) return;
    cfHit(d.tabId, d.url, d.error);
  }, { urls: ['https://*.gob.es/*'] });
  chrome.webRequest.onCompleted.addListener(function (d) {                   // normal page poora load: laal page guzar gaya (aap ne Proceed dabaya / theek ho gaya)
    if (!d || d.type !== 'main_frame' || !(d.statusCode >= 200 && d.statusCode < 400)) return;
    var st = CF.tabs[d.tabId];
    if (st) { st.okAt = Date.now(); st.alerted = false; clearTimeout(st.timer); }
  }, { urls: ['https://*.gob.es/*'] });
  chrome.tabs.onRemoved.addListener(function (id) { var st = CF.tabs[id]; if (st) clearTimeout(st.timer); delete CF.tabs[id]; });
} catch (e) { try { console.log('[CERT] webRequest unavailable:', e && e.message); } catch (e2) {} }
