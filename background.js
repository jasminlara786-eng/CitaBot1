// background.js v49 — OTP Notify + PDF Download + CitaGuard voice alert (Auto-Search removed)
'use strict';

try { importScripts('proxy_manager.js'); } catch (e) { console.log('[BG] proxy_manager load failed:', e && e.message); }
try { importScripts('data_manager.js'); } catch (e) { console.log('[BG] data_manager load failed:', e && e.message); }

var BASE_URL = 'https://icp.administracionelectronica.gob.es/icpplus/index.html';

try { importScripts('relay.js'); } catch (e) { console.log('[BG] relay load failed:', e && e.message); }
try { importScripts('rmarks.js'); } catch (e) { console.log('[BG] rmarks load failed:', e && e.message); }       // v2.29.0: R ke reload seconds (office open ka second yaad rakhna)
try { importScripts('certfix.js'); } catch (e) { console.log('[BG] certfix load failed:', e && e.message); }      // v2.29.0: laal cert-error page => history/cache clear + reload + Advanced/Proceed
try { importScripts('errwatch.js'); } catch (e) { console.log('[BG] errwatch load failed:', e && e.message); }     // v2.29.5.27: ERR_CACHE_MISS => 1 reload, phir Provincia; koi bhi error 1 min => bot restart

// ── Message listener ──
chrome.runtime.onMessage.addListener(function(msg, sender, reply) {
  if (msg.type === 'CLEAR_MAIN_COOKIES') {
    var targetUrl = 'https://icp.administracionelectronica.gob.es';
    chrome.cookies.getAll({ url: targetUrl }, function(cookies) {
      var pending = cookies.length;
      if (pending === 0) {
        chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
          if (tabs && tabs[0]) chrome.tabs.reload(tabs[0].id, { bypassCache: true });
          reply({ ok: true, cleared: 0 });
        });
        return;
      }
      var cleared = 0;
      cookies.forEach(function(cookie) {
        var cookieUrl = (cookie.secure ? 'https://' : 'http://') + cookie.domain.replace(/^./, '') + cookie.path;
        chrome.cookies.remove({ url: cookieUrl, name: cookie.name }, function() {
          cleared++;
          if (cleared === pending) {
            chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
              if (tabs && tabs[0]) chrome.tabs.reload(tabs[0].id, { bypassCache: true });
              reply({ ok: true, cleared: cleared });
            });
          }
        });
      });
    });
    return true;
  }
  if (msg.type === 'CLEAR_NONSESSION_COOKIES') {
    // Clear all cookies for this domain EXCEPT any whose name contains "session"
    // (case-insensitive) — keeps the portal's session alive while wiping
    // tracking/WAF cookies. No reload/navigation — bot continues forward.
    var targetUrl2 = 'https://icp.administracionelectronica.gob.es';
    chrome.cookies.getAll({ url: targetUrl2 }, function(cookies) {
      var toClear = cookies.filter(function(c) {
        return c.name.toLowerCase().indexOf('session') === -1;
      });
      var pending2 = toClear.length;
      if (pending2 === 0) { reply({ ok: true, cleared: 0, kept: cookies.length }); return; }
      var cleared2 = 0;
      toClear.forEach(function(cookie) {
        var cookieUrl = (cookie.secure ? 'https://' : 'http://') + cookie.domain.replace(/^./, '') + cookie.path;
        chrome.cookies.remove({ url: cookieUrl, name: cookie.name }, function() {
          cleared2++;
          if (cleared2 === pending2) {
            reply({ ok: true, cleared: cleared2, kept: cookies.length - cleared2 });
          }
        });
      });
    });
    return true;
  }
  if (msg.type === 'CERT_PREFERRED') {
    chrome.storage.local.set({ preferredCertText: msg.certText || '' });
    reply({ ok: true }); return true;
  }
  if (msg.type === 'GET_CERT_PREFERRED') {
    chrome.storage.local.get(['preferredCertText'], function(r) {
      reply({ certText: r.preferredCertText || '' });
    }); return true;
  }
  if (msg.type === 'CLAIM_TAB') {
    reply({ granted: true }); return true;
  }
  if (msg.type === 'GM_XHR') {
    var opts = { method: msg.method || 'GET', headers: {} };
    if (msg.data && msg.data.length) {
      var f = new URLSearchParams();
      msg.data.forEach(function(p){ f.append(p[0], p[1]); });
      opts.body = f;
    }
    fetch(msg.url, opts)
      .then(function(r){ return r.text().then(function(t){ return {t:t,s:r.status}; }); })
      .then(function(o){ reply({ text: o.t, status: o.s }); })
      .catch(function(e){ reply({ error: e.message }); });
    return true;
  }
  if (msg.type === 'CITA_VOICE') {
    // v103: CitaGuard voice alert — system TTS (page navigate hone par bhi chalti hai) + notification
    try { if (chrome.tts) chrome.tts.speak(String(msg.text || 'Office open'), { rate: 1.0, enqueue: false }); } catch (e) {}
    showNotification('cita_voice', '🟢 OFFICE OPEN!', msg.text || 'Cita available hai', true);
    reply({ ok: true }); return true;
  }
  if (msg.type === 'CITA_DATE_FOUND') {
    var p = msg.profile || {};
    var dates = msg.dates || 'Fecha disponible';
    showNotification('cita_date_found', '📅 ¡FECHA DISPONIBLE!',
      '👤 '+(p.name||'Perfil')+'\n📋 '+(p.tramiteText||'').substring(0,40)+'\n🗓 '+dates, true);
    reply({ ok: true }); return true;
  }
  if (msg.type === 'CITA_FOUND') {
    var p = msg.profile || {};
    showNotification('cita_found', '🎉 ¡CITA DISPONIBLE!',
      '👤 '+(p.name||'Perfil')+'\n📋 '+(p.provinciaText||'')+'\n🔖 '+(p.tramiteText||'').substring(0,50), true);
    reply({ ok: true }); return true;
  }
  if (msg.type === 'OTP_NEEDED') {
    notifyOTP(msg.profile);
    reply({ ok: true }); return true;
  }
  if (msg.type === 'CITA_CONFIRMED') {
    handleCitaConfirmed(msg.profile, sender.tab ? sender.tab.id : null, msg.pdfUrl || null);
    reply({ ok: true }); return true;
  }
  if (msg.type === 'CITA_WA_NOTIFY') {
    var _d = msg.details || {}, _tab = sender.tab ? sender.tab.id : null;
    chrome.storage.local.set({ botStopped: true });     // Salir ke baad purani profile dobara na chale
    sendCitaTelegram(_d).then(function () {
      // details bhejne ke BAAD: bot Salir click karta hai (~3.5s), phir NIE done mark + agli profile (screenshot/PDF ko waqt)
      setTimeout(function () { switchToNextProfile(_d.nie, 'confirmed', _tab); }, 30000);   // v2.19.8: bot 20s baad Salir dabata hai — uske baad agli profile
    });
    reply({ ok: true }); return true;
  }
  if (msg.type === 'CITA_ALREADY_BOOKED') {
    var _tab2 = sender.tab ? sender.tab.id : null;
    chrome.storage.local.set({ botStopped: true });
    // v2.16: already-booked par koi message nahi — bas Salir (bot dabata hai) aur agli profile
    setTimeout(function () { switchToNextProfile(msg.nie, 'already', _tab2); }, 4500);
    reply({ ok: true }); return true;
  }
  if (msg.type === 'RELAY_RESTART_LOCAL') {
    // v2.28: bot.js apne page ka base URL bhejta hai (icpplus / icpplustiem / icpplustieb) — sirf yehi teen URL maane jate hain, warna purana BASE_URL
    var _rsUrl = (typeof msg.url === 'string' && /^https:\/\/icp\.administracionelectronica\.gob\.es\/icpplus(tiem|tieb)?\/index\.html$/.test(msg.url)) ? msg.url : BASE_URL;
    clearSiteCookies(function () {
      chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (tabs) {
        if (tabs && tabs.length) chrome.tabs.update(tabs[0].id, { url: _rsUrl, active: true });
        else chrome.tabs.create({ url: _rsUrl, active: true });
      });
    });
    reply({ ok: true }); return true;
  }
  if (msg.type === 'RESET_DONE_NIES') {
    chrome.storage.local.set({ doneNies: [] }, function () { reply({ ok: true }); }); return true;
  }
  if (msg.type === 'WA_TEST') {
    sendCitaTelegram({ test: true })     // v3.0.1: test mein koi sample personal data nahi — sirf naya format dikhta hai
      .then(function (r) { reply(r); });
    return true;
  }
  if (msg.type === 'NO_CITA_SEARCH') {
    console.log('[BG] No cita for:', msg.profile && msg.profile.name);
    reply({ ok: true }); return true;
  }
  if (msg.type === 'SHOW_NOTIFICATION') {
    showNotification('cita_fecha', msg.title || 'Cita Bot', msg.message || '', true);
    reply({ ok: true }); return true;
  }
  if (msg.type === 'TEST_SCREENSHOT') {   // v2.19.10: popup se test — asli booking ke bina
    chrome.tabs.query({ active: true, currentWindow: true, url: ['https://*.gob.es/*'] }, function (tabs) {
      var t = tabs && tabs[0];
      if (!t) { chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (all) { go(all && all[0]); }); } else go(t);
      function go(tab) {
        if (!tab) { reply({ ok: false, error: 'gob.es ka koi tab khula nahi — pehle site kholo' }); return; }
        // v2.28.7: asli confirmation jaisa hi raasta (pageShot) — popup Kiwi mein tab hota hai, isliye gob.es tab par SWITCH nahi karte (popup screen par rehta hai)
        pageShot(tab, { full: true }, function (r) {
          if (!r.ok) { reply({ ok: false, error: r.error }); return; }
          reply({ ok: true, dataUrl: r.dataUrl, filename: 'CitaTest_' + Date.now() + '.png', via: r.via, w: r.w, h: r.h, note: r.note || '' });
        });
      }
    });
    return true;
  }
  if (msg.type === 'CAPTURE_CITA_SCREENSHOT') {
    // v2.28.7: bot.js (page world) se ab bridge.js ke raaste yahan aata hai
    // v3.0.7: msg.crop (page ki document coords) ho to poora page render karke usi hisse ka crop; screenshot Telegram par NAHI jata (sirf Downloads)
    if (sender.tab) shotFor(sender.tab); else chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (all) { if (all && all[0]) shotFor(all[0]); else reply({ ok: false, error: 'gob.es ka koi tab nahi' }); });
    function shotFor(tab) {
      pageShot(tab, { full: true, preferDom: !!msg.crop }, function (r) {
        if (!r.ok) {
          addLog('Screenshot capture failed: ' + r.error);
          reply({ ok: false, error: r.error });
          return;
        }
        var pname = (msg.profile && msg.profile.profileName) || 'Cita';
        var fname = 'CitaConfirmada_' + String(pname).replace(/[^a-zA-Z0-9]/g, '_') + '_' + Date.now() + (msg.part ? '_p' + msg.part : '') + '.png';
        function save(dataUrl) {
          function viaPage(why) {
            // Kiwi/Android par chrome.downloads kaam na kare to page khud save karega (a[download])
            addLog('📸 downloads API fail (' + why + ') — page se save');
            reply({ ok: true, filename: fname, dataUrl: dataUrl, via: r.via, saveVia: 'page', why: why });
          }
          if (!chrome.downloads || !chrome.downloads.download) { viaPage('downloads API nahi'); return; }
          try {
            chrome.downloads.download({ url: dataUrl, filename: fname, saveAs: false }, function(id) {
              var le = chrome.runtime.lastError && chrome.runtime.lastError.message;
              if (id && !le) {
                addLog('📸 Screenshot guardado: ' + fname + ' (' + r.via + ')');
                showNotification('screenshot', '📸 Screenshot Guardado', 'Downloads folder: ' + fname, false);
                reply({ ok: true, filename: fname, via: r.via, saveVia: 'downloads' });
              } else viaPage(le || 'id nahi mila');
            });
          } catch (e) { viaPage(String(e && e.message)); }
        }
        if (msg.crop && r.via === 'dom') {
          cropShot(r.dataUrl, r.cssH, msg.crop).then(function (u) {
            if (u) addLog('📸 Confirmation screenshot crop: Justificante → Mesa/Hora');
            else addLog('📸 Crop nahi ho saka — poora page save');
            save(u || r.dataUrl);
          });
        } else save(r.dataUrl);
      });
    }
    return true;
  }
});

// ─── OTP Notify ─────────────────────────────────────────────────
function notifyOTP(profile) {
  showNotification('otp', '📱 ¡INTRODUCE EL CÓDIGO OTP!',
    '👤 '+(profile&&profile.name||'Perfil')+'\n📲 Mira tu SMS e introduce el código en pantalla.\n⚡ El bot confirmará automáticamente.', true);
  addLog('📱 OTP requerido: '+(profile&&profile.name||''));
}

// ─── Cita Confirmed ─────────────────────────────────────────────
function handleCitaConfirmed(profile, fromTabId, pdfUrl) {
  addLog('🎉 CONFIRMADA: '+(profile&&profile.name||'')+' — '+(profile&&profile.provinciaText||''));
  showNotification('confirmed','✅ Cita Booked!',
    '🎉 CITA CONFIRMADA\n✅ '+(profile&&profile.name||'Perfil')+'\n📋 '+(profile&&profile.provinciaText||'')+'\n📸 Guardando screenshot...', true);

  // Try to download PDF from the confirmation tab
  if (fromTabId) {
    chrome.scripting.executeScript({
      target: { tabId: fromTabId }, world: 'MAIN',
      func: function(pname) {
        var links = Array.from(document.querySelectorAll('a'));
        var pdfLink = links.find(function(a){
          var h=(a.href||'').toLowerCase(), t=(a.textContent||'').toLowerCase();
          return h.includes('.pdf')||h.includes('imprimir')||t.includes('imprimir')||t.includes('pdf');
        });
        if (pdfLink) { pdfLink.click(); return; }
        // v2.19.8: window.print() hata diya — print dialog screenshot rok sakta tha
      },
      args: [(profile&&profile.name||'Cita')]
    }).catch(function(){});
  }

  if (pdfUrl) {
    var fname = 'Cita_' + (profile&&profile.name||'Confirmacion').replace(/[^a-zA-Z0-9]/g,'_') + '_' + Date.now() + '.pdf';
    chrome.downloads.download({ url: pdfUrl, filename: fname, saveAs: false }, function(id) {
      if (id) {
        addLog('📄 PDF: '+fname);
        showNotification('pdf','📄 PDF Guardado','Archivo: '+fname, false);
      }
    });
  }

}

// ─── Helpers ────────────────────────────────────────────────────
function showNotification(idPrefix, title, message, requireInteraction) {
  var opts = {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title: String(title || ''),
    message: String(message || ''),
    priority: 2
  };
  if (requireInteraction) opts.requireInteraction = true;
  chrome.notifications.create(idPrefix + '_' + Date.now(), opts);
}

function addLog(msg) {
  var ts = new Date().toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  console.log('[BG '+ts+']', msg);
}

// v2.28.5: tab ke <html> par data-cita-shot lagao/hatao — hud.js ki CSS HUD/banner/chip chhupati hai (sirf screenshot ke dauran).
// Inject fail ho (tab band / host permission) to bhi cb chalta hai, capture nahi rukta. 6s safety: attribute kabhi atak na jaye.
function shotClean(tabId, on, cb) {
  var done = function () { try { if (cb) cb(); } catch (e) {} };
  try {
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: function (on) {
        var r = document.documentElement; if (!r) return;
        if (on) { r.setAttribute('data-cita-shot', '1'); setTimeout(function () { try { r.removeAttribute('data-cita-shot'); } catch (e) {} }, 6000); }
        else r.removeAttribute('data-cita-shot');
      },
      args: [!!on]
    }).then(done, done);
  } catch (e) { done(); }
}

// v2.28.7: page ka screenshot — 2 raaste:
//   1) chrome.tabs.captureVisibleTab (asli pixels) — sirf tab ACTIVE ho to; iske liye 'activeTab' / '<all_urls>' chahiye jo shipped manifest mein popup / bot ke button se kabhi nahi milta
//      ("Either the '<all_urls>' or 'activeTab' permission is required" — Kiwi par "No active web contents to capture"). Ek dafa fail ho to 10 minute tak dobara koshish nahi.
//   2) domshot.js — page ko khud PNG mein render (kisi permission ke bina, background tab par bhi) — pura page ek image mein.
// cb({ ok, dataUrl, via: 'capture'|'dom', w, h, note }) ya cb({ ok: false, error })
var SHOT = { capBadAt: 0 };
function domShotTab(tabId, full, cb) {
  var fired = false, to = setTimeout(function () { fin({ ok: false, error: 'timeout (25s)' }); }, 25000);
  function fin(r) { if (fired) return; fired = true; clearTimeout(to); try { cb(r); } catch (e) {} }
  try {
    chrome.scripting.executeScript({ target: { tabId: tabId }, files: ['domshot.js'] }).then(function () {
      chrome.tabs.sendMessage(tabId, { type: 'CITA_DOM_SHOT', full: full !== false }, function (r) {
        var le = chrome.runtime.lastError && chrome.runtime.lastError.message;
        if (le) { fin({ ok: false, error: le }); return; }
        fin(r && r.ok && r.dataUrl ? r : { ok: false, error: (r && r.error) || 'khali jawab' });
      });
    }).catch(function (e) { fin({ ok: false, error: String((e && e.message) || e) }); });
  } catch (e) { fin({ ok: false, error: String((e && e.message) || e) }); }
}
function pageShot(tab, opts, cb) {
  opts = opts || {};
  var errs = [];
  function viaDom(fail) {
    domShotTab(tab.id, opts.full !== false, function (r) {
      if (r && r.ok && r.dataUrl) { cb({ ok: true, dataUrl: r.dataUrl, via: 'dom', w: r.w, h: r.h, cssH: r.cssH, note: errs.join(' | ') }); return; }
      errs.push('page-render: ' + ((r && r.error) || 'khali'));
      if (fail) fail(); else cb({ ok: false, error: 'capture fail — ' + errs.join(' | ') });
    });
  }
  function viaCapture(fail) {
    shotClean(tab.id, true, function () {                  // HUD / banner / chip chhupa kar capture (data-cita-shot)
      setTimeout(function () {
        var fired = false, to = setTimeout(function () { fin(null, 'timeout (6s)'); }, 6000);
        function fin(dataUrl, e) {
          if (fired) return; fired = true; clearTimeout(to);
          shotClean(tab.id, false);
          if (!e && dataUrl) { cb({ ok: true, dataUrl: dataUrl, via: 'capture' }); return; }
          SHOT.capBadAt = Date.now(); errs.push('captureVisibleTab: ' + (e || 'khali'));
          if (fail) fail(); else viaDom();
        }
        try { chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }, function (d) { fin(d, chrome.runtime.lastError && chrome.runtime.lastError.message); }); }
        catch (ex) { fin(null, String((ex && ex.message) || ex)); }
      }, opts.settleMs || 300);
    });
  }
  // v3.0.7: crop chahiye (confirmation screenshot) => pehle poora page (DOM render); viewport capture sirf aakhri chara
  if (opts.preferDom) {
    viaDom(function () { viaCapture(function () { cb({ ok: false, error: 'capture fail — ' + errs.join(' | ') }); }); });
    return;
  }
  var recentBad = SHOT.capBadAt && (Date.now() - SHOT.capBadAt) < 600000;
  if (recentBad || tab.active === false) { viaDom(); return; }
  viaCapture();
}

// v3.0.7: poore page ki PNG (DOM render, cssH = page ki CSS height) se Justificante -> Mesa/Hora wala hissa crop
function blobToDataUrlSW(blob) {
  return blob.arrayBuffer().then(function (ab) {
    var u8 = new Uint8Array(ab), s = '';
    for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return 'data:image/png;base64,' + btoa(s);
  });
}
function cropShot(dataUrl, cssH, crop) {
  if (typeof OffscreenCanvas === 'undefined' || !cssH || !crop) return Promise.resolve(null);
  return fetch(dataUrl).then(function (r) { return r.blob(); })
    .then(function (b) { return createImageBitmap(b); })
    .then(function (bm) {
      var k = bm.height / cssH;                              // device px per CSS px (vertical)
      var sy = Math.max(0, Math.floor(crop.top * k));
      var sh = Math.min(bm.height - sy, Math.ceil((crop.bottom - crop.top) * k));
      if (sh < 50) return null;
      var c = new OffscreenCanvas(bm.width, sh), g = c.getContext('2d');
      g.drawImage(bm, 0, sy, bm.width, sh, 0, 0, bm.width, sh);
      return c.convertToBlob({ type: 'image/png' }).then(blobToDataUrlSW);
    })
    .catch(function (e) { addLog('Crop error: ' + (e && e.message)); return null; });
}

// ══════════════════════════════════════════════════════════════════
// v2.29.0: laal "Your connection is not private" (cert error) page ka handler ab certfix.js mein hai
//   (history + cache clear -> reload -> Advanced -> Proceed; webRequest se pehchaan, zubaan se azaad).
//   Purana yahan wala handler hata diya (title English par tikta tha, error page mein executeScript chalta hi nahi,
//   aur normal page par galat link click kar deta tha).
// ══════════════════════════════════════════════════════════════════

// --- captcha_extension_v1: background handler (unchanged) ---
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.type === 'GM_xmlhttpRequest') {
        const { method, url, data } = request.details;
        
        let fetchOptions = {
            method: method,
        };

        if (data) {
            fetchOptions.body = data;
            // When sending URLSearchParams string, we need the correct content-type
            fetchOptions.headers = {
                'Content-Type': 'application/x-www-form-urlencoded'
            };
        }

        fetch(url, fetchOptions)
            .then(response => response.text())
            .then(text => {
                sendResponse({ success: true, responseText: text });
            })
            .catch(error => {
                console.error('Background fetch error:', error);
                sendResponse({ success: false, error: error.message });
            });
            
        return true; // Keep the message channel open for async response
    }
});


// ─── v2.15: Telegram bot par booking details (WhatsApp hata diya) ───────────
var TG_DEFAULT_TOKEN = '9089216628:AAGEmI7szEETb56V9fm1j7wys5eHb8tv654';
var TG_OLD_TOKEN = '8719883446:AAFlexq84IZMbWev2a8w3b9nz0Z1ubYMcuw';
var TG_DEFAULT_CHAT = '6830263206';

// 1) seedha Telegram (8s timeout)  2) Termux relay ke /tg se (browser proxy se bahar)
function tgDirect(token, method, body) {
  var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var t = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, 20000);   // v2.19.5: slow network ke liye 8s -> 20s
  return fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), cache: 'no-store', signal: ctl ? ctl.signal : undefined
  }).then(function (r) { clearTimeout(t); return r.json(); })
    .catch(function (e) { clearTimeout(t); throw new Error(e && e.name === 'AbortError' ? 'timeout (20s)' : ((e && e.message) || e)); });
}
function tgViaRelay(token, chat, text, pm) {
  if (typeof RL === 'undefined' || !RL.enabled || !RL.url) return Promise.reject(new Error('relay OFF'));
  return rlFetch('/tg', { method: 'POST', body: JSON.stringify({ token: token, chat_id: chat, text: text, parse_mode: pm || undefined }) }, 20000).catch(function (e) {
    // v2.28.7: purane relay.py (v2.9) mein /tg route hi nahi => sirf "HTTP 404" likha aata tha, wajah samajh nahi aati thi
    if (e && /HTTP 404/.test(String(e.message || e))) throw new Error('HTTP 404 — Termux ka relay.py PURANA hai (is mein /tg nahi). Zip ke termux folder wala naya relay.py Termux mein copy karke relay dobara chalao');
    throw e;
  });
}
// text bhejo: pehle direct, fail ho to relay; resolve({ok, via, err})
function tgSendText(token, chat, text, pm) {
  var errs = [];
  var body = { chat_id: chat, text: text };
  if (pm) body.parse_mode = pm;     // v3.0.1: 'HTML' => <b>, <i>, <code>, <blockquote> render hote hain
  return tgDirect(token, 'sendMessage', body).then(function (j) {
    if (j && j.ok) return { ok: true, via: 'direct' };
    return { ok: false, via: 'direct', api: true, err: (j && j.description) || 'unknown' };      // Telegram ne jawab diya (token/chat galat) — relay se bhi wohi hoga
  }).catch(function (e) {
    errs.push('direct: ' + e.message);
    return tgViaRelay(token, chat, text, pm).then(function (j) {
      if (j && j.ok) return { ok: true, via: 'relay' };
      return { ok: false, err: errs.concat(['relay: ' + ((j && j.description) || 'unknown')]).join(' | ') };
    }).catch(function (e2) {
      errs.push('relay: ' + e2.message);
      return { ok: false, err: errs.join(' | ') };
    });
  });
}

function tgFlushPending() {
  chrome.storage.local.get(['tgPending', 'tgToken', 'tgChatId', 'tgEnabled'], function (r) {
    var q = r.tgPending || [];
    if (!q.length) return;
    if (r.tgEnabled === false) { chrome.storage.local.set({ tgPending: [] }); return; }   // v2.19.6: OFF ho to purane pending bhi hata do
    var token = String((!r.tgToken || r.tgToken === TG_OLD_TOKEN) ? TG_DEFAULT_TOKEN : r.tgToken).trim();
    var chat = String(r.tgChatId || TG_DEFAULT_CHAT).trim();
    var left = [], i = 0;
    (function next() {
      if (i >= q.length) { chrome.storage.local.set({ tgPending: left }); return; }
      var it = q[i++];
      tgSendText(token, chat, it.text, it.pm).then(function (res) {
        if (res.ok) { addLog('📨 Telegram (pending) bhej diya via ' + res.via); showNotification('tg_ok2', '📨 Telegram bhej diya', 'pending message', false); }
        else { it.tries = (it.tries || 0) + 1; if (it.tries < 200) left.push(it); }
        next();
      });
    })();
  });
}
try {
  chrome.alarms.create('tg-retry', { periodInMinutes: 1 });
  chrome.alarms.onAlarm.addListener(function (a) { if (a.name === 'tg-retry') tgFlushPending(); });
} catch (e) {}


// v2.20: confirmation screenshot Telegram par bhi (photo) — direct, best-effort
function tgSendPhoto(dataUrl, caption) {
  chrome.storage.local.get(['tgToken', 'tgChatId', 'tgEnabled'], function (r) {
    if (r.tgEnabled === false) return;
    try {
      var token = String((!r.tgToken || r.tgToken === TG_OLD_TOKEN) ? TG_DEFAULT_TOKEN : r.tgToken).trim();
      var chat = String(r.tgChatId || TG_DEFAULT_CHAT).trim();
      var bin = atob(String(dataUrl).split(',')[1] || ''), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var fd = new FormData(); fd.append('chat_id', chat); fd.append('caption', caption || ''); fd.append('photo', new Blob([arr], { type: 'image/png' }), 'cita.png');
      var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var t = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, 40000);
      fetch('https://api.telegram.org/bot' + token + '/sendPhoto', { method: 'POST', body: fd, signal: ctl ? ctl.signal : undefined })
        .then(function (x) { clearTimeout(t); return x.json(); })
        .then(function (j) { addLog(j && j.ok ? '📨 Screenshot Telegram par bhej diya' : 'Telegram photo nahi gayi: ' + ((j && j.description) || '?')); })
        .catch(function (e) { clearTimeout(t); addLog('Telegram photo nahi gayi: ' + (e && e.message)); });
    } catch (e) { addLog('Telegram photo error: ' + (e && e.message)); }
  });
}

// ─── v3.0.1: Premium Telegram message (HTML parse_mode) ─────────────────────
function citaEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
// khali value => "no detectado" (koi field chhoota nahi, sab ka khana bana rahta hai)
function citaV(s) { var v = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return v ? citaEsc(v) : '<i>no detectado</i>'; }
function citaCode(s) { var v = String(s == null ? '' : s).trim(); return v ? '<code>' + citaEsc(v) + '</code>' : '<i>no detectado</i>'; }
// HTML tags hata kar plain text (fallback ke liye)
function citaStrip(h) { return String(h).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }
function citaFechaAhora() {
  try { return new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch (e) { return new Date().toISOString(); }
}
function buildCitaHTML(d) {
  var SEP = '━━━━━━━━━━━━━━━━━━━━';
  var T = !!d.test;
  var out = [];
  out.push('🇪🇸 <b>CITA JUSTIFICATION</b>');
  out.push(SEP);
  out.push('');
  out.push(T ? '🧪 <b>MENSAJE DE PRUEBA</b>' : '🟢 ✅ <b>CITA CONFIRMADA</b>');
  out.push(T ? '🔔 <b>TEST NOTIFICATION</b>' : '🎉 <b>APPOINTMENT SUCCESSFULLY BOOKED</b>');
  out.push('');
  out.push('🔷 📋 <b>INFORMACIÓN DEL TRÁMITE</b>');
  out.push(SEP);
  out.push('🔹 Trámite: ' + citaV(d.tramite));
  out.push('🔹 Provincia: ' + citaV(d.provincia));
  out.push('');
  out.push('🟨 🎫 <b>JUSTIFICANTE DE CITA</b>');
  out.push(SEP);
  out.push('🔖 Número: ' + citaCode(d.justificante));
  out.push('📅 Fecha de confirmación: ' + citaV(d.fechaConfirmacion || citaFechaAhora()));
  out.push('');
  out.push('🟪 👤 <b>DATOS COMPLETOS DEL TITULAR</b>');
  out.push(SEP);
  out.push('👤 Nombre completo: ' + citaV(d.nombre));
  if (d.presentador) out.push('🧾 Presentador: ' + citaV(d.presentador));
  out.push('🪪 NIE: ' + citaCode(d.nie));
  out.push('📞 Teléfono: ' + citaV(d.telefono));
  out.push('📧 Correo electrónico: ' + citaV(d.email));
  out.push('');
  out.push('🟦 📍 <b>DATOS DE LA OFICINA</b>');
  out.push(SEP);
  out.push('📍 Dirección: ' + citaV(d.direccion));
  out.push('🌍 Provincia: ' + citaV(d.provincia));
  if (d.mesa) out.push('🪑 Mesa: ' + citaV(d.mesa));
  out.push('');
  out.push('🟩 📅 <b>FECHA Y HORA DE LA CITA</b>');
  out.push(SEP);
  out.push('📆 Fecha: <b>' + citaV(d.fecha) + '</b>');
  out.push('⏰ Hora: <b>' + citaV(d.hora) + '</b>');
  out.push('');
  out.push(SEP);
  out.push('🎯 <b>ESTADO: ' + (T ? '🧪 PRUEBA' : '✅ CONFIRMADA') + '</b>');
  out.push('');
  out.push('<blockquote>🤖 <b>CITA JUSTIFICATION</b>\n🇪🇸 SPAIN AUTOMATED MONITORING SYSTEM\n⚡ INSTANT TELEGRAM NOTIFICATIONS</blockquote>');
  return out.join('\n');
}

// ─── v3.0.2: Cita CARD (image) — OffscreenCanvas se PNG, sendPhoto par ───────
function citaCardSections(d) {
  var s = [
    { icon: '📋', title: 'INFORMACIÓN DEL TRÁMITE', color: '#1e88e5', rows: [['Trámite', d.tramite], ['Provincia', d.provincia]] },
    { icon: '🎫', title: 'JUSTIFICANTE DE CITA', color: '#f59e0b', rows: [['Número', d.justificante], ['Fecha de confirmación', d.fechaConfirmacion || citaFechaAhora()]] },
    { icon: '👤', title: 'DATOS COMPLETOS DEL TITULAR', color: '#8e44ad', rows: [['Nombre completo', d.nombre]].concat(d.presentador ? [['Presentador', d.presentador]] : [], [['NIE', d.nie], ['Teléfono', d.telefono], ['Correo electrónico', d.email]]) },
    { icon: '📍', title: 'DATOS DE LA OFICINA', color: '#00897b', rows: [['Dirección', d.direccion], ['Provincia', d.provincia]].concat(d.mesa ? [['Mesa', d.mesa]] : []) },
    { icon: '📅', title: 'FECHA Y HORA DE LA CITA', color: '#43a047', rows: [['Fecha', d.fecha], ['Hora', d.hora]] }
  ];
  return s;
}
function citaCardCaption(d) {
  if (d.test) return '🧪 Prueba — CITA JUSTIFICATION';
  return '✅ CITA CONFIRMADA\n🔖 ' + (d.justificante || '-') + '\n👤 ' + (d.nombre || '-');
}
function citaRR(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function buildCitaCardVector(d) {
  if (typeof OffscreenCanvas === 'undefined') return Promise.resolve(null);
  try {
    var T = !!d.test, W = 1080, M = 36, IN = W - M * 2, RE = W - M - 30;
    var FNT = 'Roboto, Arial, sans-serif';
    var YEL = '#ffd21f', WHT = '#ffffff', GRY = '#8a97b5', BLU = '#2f7bff';
    var mc = new OffscreenCanvas(8, 8).getContext('2d');
    function F(w, s) { return w + ' ' + s + 'px ' + FNT; }
    function fit(g, txt, w, size, maxW) { var s = size; for (;;) { g.font = F(w, s); if (s <= 18 || g.measureText(txt).width <= maxW) return s; s -= 2; } }
    function wrap(txt, w, s, maxW) {
      mc.font = F(w, s);
      var words = String(txt).split(/\s+/), lines = [], cur = '';
      words.forEach(function (x) { var t = cur ? cur + ' ' + x : x; if (cur && mc.measureText(t).width > maxW) { lines.push(cur); cur = x; } else { cur = t; } });
      if (cur) lines.push(cur);
      return lines.length ? lines : ['-'];
    }
    function V(v) { var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return { t: s || 'no detectado', miss: !s }; }
    function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
    function rowsOf(list, x0, maxRight) {
      var lw = 0; mc.font = F('normal', 30);
      list.forEach(function (r) { lw = Math.max(lw, mc.measureText(r[0]).width); });
      var valX = x0 + 40 + lw + 26;
      var items = list.map(function (r) {
        var v = V(r[1]); var lines = wrap(v.t, 'bold', 34, maxRight - valX);
        return { label: r[0], v: v, lines: lines, h: lines.length * 44 + 22 };
      });
      return { valX: valX, items: items, h: items.reduce(function (a, it) { return a + it.h; }, 0) };
    }
    var titular = [['Nombre completo:', d.nombre]].concat(d.presentador ? [['Presentador:', d.presentador]] : [], [['NIE:', d.nie], ['Teléfono:', d.telefono], ['Correo electrónico:', d.email]]);
    var oficina = [['Provincia:', d.provincia], ['Dirección:', d.direccion]].concat(d.mesa ? [['Mesa:', d.mesa]] : []);
    var trLines = wrap(V(d.tramite).t, 'normal', 34, IN - 136 - 60);
    var trH = 96 + trLines.length * 46 + 34;
    var titL = rowsOf(titular, M + 36, RE), ofL = rowsOf(oficina, M + 36, RE);
    var HB = 84, titH = HB + 22 + titL.h + 22, ofH = HB + 22 + ofL.h + 22;
    var HDR_H = 96, HERO_H = 330, JUST_H = 270, BOT_H = 260, FOOT_H = 150, GAP = 22;
    var y0 = 30, yHero = y0 + HDR_H + GAP, yTr = yHero + HERO_H + GAP, yJu = yTr + trH + GAP;
    var yTi = yJu + JUST_H + GAP, yOf = yTi + titH + GAP, yBo = yOf + ofH + GAP, yFo = yBo + BOT_H + GAP;
    var H = yFo + FOOT_H + 24;

    var c = new OffscreenCanvas(W, H), g = c.getContext('2d');
    function lg(x0, y0, x1, y1, stops) { var k = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(function (s) { k.addColorStop(s[0], s[1]); }); return k; }
    function panel(x, y, w, h, r) {
      g.save(); g.shadowColor = 'rgba(47,123,255,0.45)'; g.shadowBlur = 22;
      g.fillStyle = lg(0, y, 0, y + h, [[0, '#0e2654'], [1, '#061334']]); rr(g, x, y, w, h, r); g.fill(); g.restore();
      g.lineWidth = 3; g.strokeStyle = 'rgba(47,123,255,0.85)'; rr(g, x, y, w, h, r); g.stroke();
    }
    function band(x, y, w, ph, hb, r, c1, c2) {
      g.save(); rr(g, x, y, w, ph, r); g.clip(); g.fillStyle = lg(x, y, x + w, y, [[0, c1], [1, c2]]); g.fillRect(x, y, w, hb); g.restore();
    }
    function txt(s, x, yb, f, col, align) { g.font = f; g.fillStyle = col; g.textAlign = align || 'left'; g.fillText(s, x, yb); g.textAlign = 'left'; }
    function icoCheck(cx, cy, r, c1, c2) {
      g.save(); g.fillStyle = lg(cx - r, cy - r, cx + r, cy + r, [[0, c1], [1, c2]]); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.restore();
      icoTick(cx, cy, r * 0.62, WHT);
    }
    function icoTick(cx, cy, r, col) {
      g.save(); g.strokeStyle = col; g.lineWidth = Math.max(3, r * 0.3); g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(cx - r * 0.55, cy + r * 0.02); g.lineTo(cx - r * 0.15, cy + r * 0.42); g.lineTo(cx + r * 0.6, cy - r * 0.4); g.stroke(); g.restore();
    }
    function icoFlag(x, y, w, h) { var s = h / 4; g.fillStyle = '#c60b1e'; g.fillRect(x, y, w, s); g.fillStyle = '#ffc400'; g.fillRect(x, y + s, w, s * 2); g.fillStyle = '#c60b1e'; g.fillRect(x, y + s * 3, w, s); }
    function icoDoc(x, y, s) { g.fillStyle = BLU; rr(g, x, y, s * 0.8, s, s * 0.12); g.fill(); g.fillStyle = WHT; for (var i = 0; i < 3; i++) g.fillRect(x + s * 0.16, y + s * (0.35 + i * 0.17), s * 0.48, s * 0.07); }
    function icoTicket(x, y, s) { g.fillStyle = YEL; rr(g, x, y + s * 0.2, s * 1.2, s * 0.6, s * 0.08); g.fill(); txt('★', x + s * 0.6, y + s * 0.6, F('bold', Math.round(s * 0.42)), '#111827', 'center'); }
    function icoCal(x, y, s, col) { g.fillStyle = WHT; rr(g, x, y, s, s * 0.9, s * 0.1); g.fill(); g.fillStyle = col; g.fillRect(x, y, s, s * 0.26); g.fillStyle = '#1e293b'; for (var r = 0; r < 2; r++) for (var k = 0; k < 3; k++) g.fillRect(x + s * (0.18 + k * 0.28), y + s * (0.42 + r * 0.24), s * 0.16, s * 0.12); }
    function icoPerson(cx, cy, s) { g.fillStyle = WHT; g.beginPath(); g.arc(cx, cy - s * 0.18, s * 0.22, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(cx, cy + s * 0.42, s * 0.42, s * 0.36, 0, Math.PI, 0); g.fill(); }
    function icoBuilding(x, y, s) { g.fillStyle = WHT; g.beginPath(); g.moveTo(x, y + s * 0.3); g.lineTo(x + s / 2, y); g.lineTo(x + s, y + s * 0.3); g.closePath(); g.fill(); for (var i = 0; i < 4; i++) g.fillRect(x + s * (0.1 + i * 0.25), y + s * 0.38, s * 0.12, s * 0.42); g.fillRect(x, y + s * 0.84, s, s * 0.1); }
    function icoClock(cx, cy, r) { g.save(); g.strokeStyle = WHT; g.lineWidth = r * 0.14; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - r * 0.55); g.moveTo(cx, cy); g.lineTo(cx + r * 0.42, cy + r * 0.2); g.stroke(); g.restore(); }
    function icoPlane(cx, cy, r) { g.fillStyle = '#2aa3e0'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.fillStyle = WHT; g.beginPath(); g.moveTo(cx - r * 0.55, cy); g.lineTo(cx + r * 0.6, cy - r * 0.45); g.lineTo(cx + r * 0.1, cy + r * 0.5); g.closePath(); g.fill(); }
    function drawRows(L, x0, y) {
      L.items.forEach(function (it) {
        g.fillStyle = WHT; g.beginPath(); g.arc(x0 + 12, y + 22, 6, 0, Math.PI * 2); g.fill();
        txt(it.label, x0 + 40, y + 30, F('normal', 30), WHT);
        g.font = F('bold', 34); g.fillStyle = it.v.miss ? GRY : YEL;
        it.lines.forEach(function (ln, i) { g.fillText(ln, L.valX, y + 30 + i * 44); });
        y += it.h;
      });
    }

    // ===== canvas =====
    c.width = W; c.height = H; g = c.getContext('2d');
    g.fillStyle = lg(0, 0, 0, H, [[0, '#040b22'], [0.5, '#0a1f4f'], [1, '#040b22']]); g.fillRect(0, 0, W, H);
    g.save(); g.strokeStyle = BLU; g.lineWidth = 4; g.shadowColor = BLU; g.shadowBlur = 26; rr(g, 14, 14, W - 28, H - 28, 40); g.stroke(); g.restore();

    // 1) header
    panel(M, y0, IN, HDR_H, 26);
    icoPlane(M + 58, y0 + HDR_H / 2, 32);
    txt('CITA JUSTIFICATION', M + 112, y0 + 60, F('bold', 40), WHT);
    g.font = F('bold', 40); icoFlag(M + 112 + g.measureText('CITA JUSTIFICATION').width + 22, y0 + 28, 60, 40);
    var pl = T ? 'PRUEBA' : 'CONFIRMADA';
    g.font = F('bold', 36); var plw = g.measureText(pl).width + 100, px = M + IN - plw - 24, py = y0 + 22;
    g.save(); g.shadowColor = 'rgba(34,197,94,0.6)'; g.shadowBlur = 18;
    g.fillStyle = T ? '#64748b' : lg(px, py, px + plw, py, [[0, '#16a34a'], [1, '#4ade80']]);
    rr(g, px, py, plw, 52, 26); g.fill(); g.restore();
    icoTick(px + 36, py + 26, 14, WHT);
    txt(pl, px + 62, py + 37, F('bold', 36), WHT);

    // 2) hero
    icoCheck(M + 130, yHero + 150, 92, '#4ade80', '#15803d');
    txt(T ? 'PRUEBA' : 'CITA', M + 250, yHero + 140, F('bold', 130), WHT);
    var conf = T ? 'NOTIFICACIÓN' : 'CONFIRMADA';
    var cs = fit(g, conf, 'bold', 110, RE - 240 - (M + 250) - 20);
    txt(conf, M + 250, yHero + 240, F('bold', cs), T ? '#94a3b8' : '#3ddc5a');
    txt('CITA PREVIA EXTRANJERÍA', M + 60, yHero + 305, F('bold', 40), WHT);
    g.fillStyle = lg(M + 60, 0, M + 520, 0, [[0, YEL], [1, 'rgba(255,210,31,0)']]); g.fillRect(M + 60, yHero + 320, 460, 5);
    icoFlag(W - M - 250, yHero + 16, 214, 132);

    // 3) tramite
    panel(M, yTr, IN, trH, 26);
    icoDoc(M + 40, yTr + 24, 58);
    txt('INFORMACIÓN DEL TRÁMITE', M + 124, yTr + 62, F('bold', 38), YEL);
    g.fillStyle = YEL; g.fillRect(M + 104, yTr + 92, 5, trH - 92 - 26);
    g.font = F('normal', 34);
    trLines.forEach(function (ln, i) { txt(ln, M + 136, yTr + 130 + i * 46, F('normal', 34), V(d.tramite).miss ? GRY : WHT); });

    // 4) justificante + fecha de confirmacion
    panel(M, yJu, IN, JUST_H, 26);
    icoTicket(M + 42, yJu + 22, 64);
    txt('JUSTIFICANTE DE CITA', M + 130, yJu + 62, F('bold', 38), YEL);
    var jt = V(d.justificante).t;
    var js = fit(g, jt, 'bold', 72, 480), jw = g.measureText(jt).width, jpw = Math.max(jw + 80, 340);
    g.save(); g.shadowColor = 'rgba(255,210,31,0.5)'; g.shadowBlur = 18;
    g.fillStyle = lg(M + 60, yJu + 96, M + 60, yJu + 216, [[0, '#ffe066'], [1, '#f5b700']]);
    rr(g, M + 60, yJu + 96, jpw, 120, 22); g.fill(); g.restore();
    txt(jt, M + 60 + jpw / 2, yJu + 96 + 60 + js * 0.36, F('bold', js), '#111827', 'center');
    var sepX = M + 60 + jpw + 40;
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(sepX, yJu + 100, 3, 116);
    icoCal(sepX + 36, yJu + 110, 70, '#2563eb');
    var dx = sepX + 130, dMax = RE - dx;
    txt('Fecha de confirmación:', dx, yJu + 132, F('normal', 28), WHT);
    var fcv = V(d.fechaConfirmacion || citaFechaAhora());
    var fs = fit(g, fcv.t, 'bold', 62, dMax);
    txt(fcv.t, dx, yJu + 200, F('bold', fs), fcv.miss ? GRY : YEL);

    // 5) titular
    panel(M, yTi, IN, titH, 26);
    band(M, yTi, IN, titH, HB, 26, '#7c3aed', '#4c1d95');
    icoPerson(M + 62, yTi + 42, 60);
    txt('DATOS COMPLETOS DEL TITULAR', M + 120, yTi + 54, F('bold', 38), WHT);
    drawRows(titL, M + 36, yTi + HB + 22);

    // 6) oficina
    panel(M, yOf, IN, ofH, 26);
    band(M, yOf, IN, ofH, HB, 26, '#0891b2', '#155e75');
    icoBuilding(M + 34, yOf + 22, 56);
    txt('DATOS DE LA OFICINA', M + 120, yOf + 54, F('bold', 38), WHT);
    drawRows(ofL, M + 36, yOf + HB + 22);

    // 7) fecha y hora + estado
    var LW = 620;
    panel(M, yBo, LW, BOT_H, 26);
    band(M, yBo, LW, BOT_H, HB, 26, '#16a34a', '#15803d');
    icoCal(M + 36, yBo + 16, 52, '#16a34a');
    txt('FECHA Y HORA DE LA CITA', M + 104, yBo + 54, F('bold', 36), WHT);
    txt('Día de la Cita:', M + 40, yBo + HB + 44, F('normal', 28), WHT);
    var dv = V(d.fecha), dfs = fit(g, dv.t, 'bold', 60, 250);
    txt(dv.t, M + 40, yBo + HB + 120, F('bold', dfs), dv.miss ? GRY : YEL);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(M + 300, yBo + HB + 26, 3, BOT_H - HB - 50);
    icoClock(M + 350, yBo + HB + 62, 30);
    txt('Hora:', M + 400, yBo + HB + 44, F('normal', 28), WHT);
    var hv = V(d.hora), hfs = fit(g, hv.t, 'bold', 60, LW - 400 + M - 24);
    txt(hv.t, M + 400, yBo + HB + 120, F('bold', hfs), hv.miss ? GRY : YEL);
    var rx = M + LW + 24, rw = IN - LW - 24;
    g.save(); g.shadowColor = T ? 'rgba(100,116,139,0.5)' : 'rgba(34,197,94,0.5)'; g.shadowBlur = 24;
    g.fillStyle = T ? lg(rx, yBo, rx, yBo + BOT_H, [[0, '#64748b'], [1, '#334155']]) : lg(rx, yBo, rx, yBo + BOT_H, [[0, '#16a34a'], [1, '#065f46']]);
    rr(g, rx, yBo, rw, BOT_H, 26); g.fill(); g.restore();
    g.fillStyle = WHT; g.beginPath(); g.arc(rx + 88, yBo + BOT_H / 2, 56, 0, Math.PI * 2); g.fill();
    icoTick(rx + 88, yBo + BOT_H / 2, 34, T ? '#64748b' : '#16a34a');
    var l1 = T ? 'TEST' : 'APPOINTMENT', l2 = T ? 'NOTIFICATION' : 'CONFIRMED';
    var ts = fit(g, l1.length > l2.length ? l1 : l2, 'bold', 54, rw - 180 - 24);
    txt(l1, rx + 170, yBo + BOT_H / 2 - 6, F('bold', ts), WHT);
    txt(l2, rx + 170, yBo + BOT_H / 2 + 52, F('bold', ts), WHT);

    // 8) footer (franjas de la bandera)
    panel(M, yFo, IN, FOOT_H, 26);
    g.save(); rr(g, M, yFo, IN, FOOT_H, 26); g.clip();
    g.fillStyle = '#c60b1e'; g.fillRect(M, yFo + FOOT_H - 34, IN, 10);
    g.fillStyle = '#ffc400'; g.fillRect(M, yFo + FOOT_H - 24, IN, 12);
    g.fillStyle = '#c60b1e'; g.fillRect(M, yFo + FOOT_H - 12, IN, 12);
    g.restore();
    txt('★  CITA JUSTIFICATION  ★', W / 2, yFo + 66, F('bold', 50), WHT, 'center');
    txt('SPAIN AUTOMATED MONITORING SYSTEM', W / 2, yFo + 106, F('normal', 28), '#bcd4f6', 'center');

    return c.convertToBlob({ type: 'image/png' }).catch(function () { return null; });
  } catch (e) {
    addLog('Cita card banane mein error: ' + (e && e.message));
    return Promise.resolve(null);
  }
}
// ─── v3.0.4: Asli design (template PNG) par asli data likhna ────────────────
var citaTplP = null;
function loadCitaTemplate() {
  if (!citaTplP) {
    citaTplP = fetch(chrome.runtime.getURL('icons/cita_card_template.png'))
      .then(function (r) { return r.blob(); })
      .then(function (b) { return createImageBitmap(b); })
      .catch(function () { return null; });
  }
  return citaTplP;
}
function buildCitaCardTemplate(d, img) {
  try {
    var W = img.width, H = img.height;
    var c = new OffscreenCanvas(W, H), g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    var FNT = 'Roboto, Arial, sans-serif', YEL = '#ffd21f', WHT = '#ffffff', GRY = '#8a97b5';
    function V(v) { var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return { t: s || 'no detectado', miss: !s }; }
    function fit(weight, size, maxW, txt) {
      var s = size;
      for (;;) { g.font = weight + ' ' + s + 'px ' + FNT; if (s <= 16 || g.measureText(txt).width <= maxW) return s; s -= 1; }
    }
    function put(v, x, yb, maxW, size, weight, col) {
      var o = V(v), s = fit(weight, size, maxW, o.t);
      g.font = weight + ' ' + s + 'px ' + FNT; g.fillStyle = o.miss ? GRY : col; g.textAlign = 'left';
      g.fillText(o.t, x, yb);
    }
    // 1) Trámite — white, max 2 lines
    var tr = V(d.tramite), lines = null, ts = 32;
    for (; ts >= 20; ts -= 1) {
      g.font = 'normal ' + ts + 'px ' + FNT;
      var words = tr.t.split(' '), out = [], cur = '';
      words.forEach(function (w) { var t = cur ? cur + ' ' + w : w; if (cur && g.measureText(t).width > 786) { out.push(cur); cur = w; } else { cur = t; } });
      if (cur) out.push(cur);
      if (out.length <= 2) { lines = out; break; }
    }
    if (!lines) return Promise.resolve(null);      // trámite fit nahi hua => vector card
    g.fillStyle = tr.miss ? GRY : WHT;
    lines.forEach(function (ln, i) { g.font = 'normal ' + ts + 'px ' + FNT; g.fillText(ln, 180, 478 + i * 42); });
    // 2) Justificante — yellow pill
    var jt = V(d.justificante).t, jx = 152, jy = 617, jw = 391, jh = 83;
    g.save(); g.shadowColor = 'rgba(255,210,31,0.45)'; g.shadowBlur = 14;
    g.fillStyle = (function () { var k = g.createLinearGradient(0, jy, 0, jy + jh); k.addColorStop(0, '#ffe066'); k.addColorStop(1, '#f5b700'); return k; })();
    g.beginPath(); g.moveTo(jx + 20, jy); g.arcTo(jx + jw, jy, jx + jw, jy + jh, 20); g.arcTo(jx + jw, jy + jh, jx, jy + jh, 20); g.arcTo(jx, jy + jh, jx, jy, 20); g.arcTo(jx, jy, jx + jw, jy, 20); g.closePath(); g.fill(); g.restore();
    var js = fit('bold', 64, jw - 40, jt);
    g.font = 'bold ' + js + 'px ' + FNT; g.fillStyle = '#111827'; g.textAlign = 'center';
    g.fillText(jt, jx + jw / 2, jy + jh / 2 + js * 0.36); g.textAlign = 'left';
    // 3) Fecha de confirmación
    g.font = 'normal 26px ' + FNT; g.fillStyle = WHT; g.fillText('Fecha de confirmación:', 685, 642);
    put(d.fechaConfirmacion || citaFechaAhora(), 685, 694, 280, 52, 'bold', YEL);
    // 4) Titular
    put(d.nombre, 375, 836, 337, 32, 'bold', YEL);
    put(d.nie, 375, 877, 337, 32, 'bold', YEL);
    put(d.telefono, 375, 918, 337, 32, 'bold', YEL);
    put(d.email, 375, 959, 337, 32, 'bold', YEL);
    // 5) Datos de la oficina (v3.0.6: Oficina row hata di; Dirección mein hi office ka naam hai)
    put(d.provincia, 278, 1093, 438, 32, 'bold', YEL);
    // Mesa — row 1 ke right side par (label + value)
    g.font = 'normal 28px ' + FNT; g.fillStyle = WHT;
    var mLbl = 'Mesa:', mLx = 430, mlw = g.measureText(mLbl).width;
    g.fillText(mLbl, mLx, 1093);
    put(d.mesa, mLx + mlw + 14, 1093, 716 - (mLx + mlw + 14), 32, 'bold', YEL);
    // Dirección — row 2 (bullet + label), value max 2 lines (baselines 1133 / 1173)
    g.beginPath(); g.arc(72, 1122, 6, 0, Math.PI * 2); g.fillStyle = WHT; g.fill();
    g.font = 'normal 28px ' + FNT; g.fillStyle = WHT; g.textAlign = 'left'; g.fillText('Dirección:', 106, 1133);
    var dv2 = V(d.direccion), dl = null;
    if (dv2.miss) { dl = { s: 30, lines: [dv2.t] }; }
    else {
      var dWords = dv2.t.split(' ');
      for (var ds = 30; ds >= 20 && !dl; ds -= 1) {
        g.font = 'bold ' + ds + 'px ' + FNT;
        var dOut = [], dCur = '';
        dWords.forEach(function (w) { var tt = dCur ? dCur + ' ' + w : w; if (dCur && g.measureText(tt).width > 438) { dOut.push(dCur); dCur = w; } else { dCur = tt; } });
        if (dCur) dOut.push(dCur);
        if (dOut.length <= 2) dl = { s: ds, lines: dOut };
      }
      if (!dl) return Promise.resolve(null);      // 2 lines mein fit nahi => vector card
    }
    g.font = 'bold ' + dl.s + 'px ' + FNT; g.fillStyle = dv2.miss ? GRY : YEL;
    dl.lines.forEach(function (ln, i) { g.fillText(ln, 278, 1133 + i * 40); });
    // 6) Fecha y hora de la cita
    put(d.fecha, 140, 1346, 214, 46, 'bold', YEL);
    put(d.hora, 478, 1346, 124, 46, 'bold', YEL);
    return c.convertToBlob({ type: 'image/png' }).catch(function () { return null; });
  } catch (e) {
    addLog('Template card error: ' + (e && e.message));
    return Promise.resolve(null);
  }
}
// Template use hota hai jab sab fields fit ho sakein; test / presentador => vector card (v3.0.6: Mesa ab template mein hai)
function buildCitaCardBlob(d) {
  if (d.test || d.presentador || typeof OffscreenCanvas === 'undefined') return buildCitaCardVector(d);
  return loadCitaTemplate().then(function (img) {
    if (!img) return buildCitaCardVector(d);
    return buildCitaCardTemplate(d, img).then(function (b) { return b || buildCitaCardVector(d); });
  });
}

// sendPhoto (blob) — sirf seedha Telegram (relay photo nahi bhejta); resolve({ok, err})
function tgSendPhotoBlob(token, chat, blob, caption) {
  return new Promise(function (resolve) {
    var fd = new FormData();
    fd.append('chat_id', chat); fd.append('caption', caption || ''); fd.append('photo', blob, 'cita_card.png');
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var t = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, 40000);
    fetch('https://api.telegram.org/bot' + token + '/sendPhoto', { method: 'POST', body: fd, signal: ctl ? ctl.signal : undefined })
      .then(function (x) { clearTimeout(t); return x.json(); })
      .then(function (j) { resolve(j && j.ok ? { ok: true } : { ok: false, err: (j && j.description) || 'unknown' }); })
      .catch(function (e) { clearTimeout(t); resolve({ ok: false, err: (e && e.message) || 'fetch error' }); });
  });
}

// Pehle CARD (image). Card na bane / na jaye => purana text message (HTML) + pending queue
function sendCitaTelegram(d) {
  if (d.note) return sendCitaTelegramText(d);
  return new Promise(function (resolve) {
    chrome.storage.local.get(['tgToken', 'tgChatId', 'tgEnabled'], function (r) {
      if (r.tgEnabled === false && !d.test) { addLog('Telegram OFF — sirf screenshot'); resolve({ ok: true, skipped: true }); return; }
      var token = String((!r.tgToken || r.tgToken === TG_OLD_TOKEN) ? TG_DEFAULT_TOKEN : r.tgToken).trim();
      var chat = String(r.tgChatId || TG_DEFAULT_CHAT).trim();
      buildCitaCardBlob(d).then(function (blob) {
        if (!blob) return { ok: false, err: 'card nahi bana (OffscreenCanvas)' };
        return tgSendPhotoBlob(token, chat, blob, citaCardCaption(d));
      }).then(function (res) {
        if (res && res.ok) {
          addLog('🖼️ Cita card Telegram par bhej diya');
          showNotification('tg_ok', '📨 Telegram bhej diya', d.justificante || d.nie || '', false);
          resolve({ ok: true, via: 'card' });
          return;
        }
        addLog('Card nahi gaya (' + (res && res.err) + ') — text message bhejta hoon');
        sendCitaTelegramText(d).then(resolve);
      });
    });
  });
}

function sendCitaTelegramText(d) {
  return new Promise(function (resolve) {
    chrome.storage.local.get(['tgToken', 'tgChatId', 'tgPending', 'tgEnabled'], function (r) {
      if (r.tgEnabled === false && !d.test) { addLog('Telegram OFF — sirf screenshot'); resolve({ ok: true, skipped: true }); return; }   // v2.19.6
      var token = String((!r.tgToken || r.tgToken === TG_OLD_TOKEN) ? TG_DEFAULT_TOKEN : r.tgToken).trim();
      var chat = String(r.tgChatId || TG_DEFAULT_CHAT).trim();
      var text, pm = '';
      if (d.note) {
        // certfix / sistem ke notes: plain text (jaisa pehle tha)
        text = [d.note, 'Titular: ' + (d.nombre || '-'), 'NIE: ' + (d.nie || '-')].join('\n');
      } else {
        text = buildCitaHTML(d);     // v3.0.1: naya premium format (HTML)
        pm = 'HTML';
      }
      tgSendText(token, chat, text, pm).then(function (res) {
        // HTML parse fail ho to (na-mumkin par) bina formatting ke ek dafa aur bhejo — message kho na jaye
        if (!res.ok && pm && /parse/i.test(String(res.err || ''))) { text = citaStrip(text); pm = ''; return tgSendText(token, chat, text, ''); }
        return res;
      }).then(function (res) {
        if (res.ok) {
          addLog('📨 Telegram bhej diya (' + res.via + ')');
          showNotification('tg_ok', '📨 Telegram bhej diya', d.justificante || d.nie || '', false);
          resolve({ ok: true, via: res.via });
          return;
        }
        addLog('Telegram nahi gaya: ' + res.err);
        if (!d.test) {
          // zaroori message: save karo, har minute dobara koshish hoti rahegi
          var q = (r.tgPending || []).slice(-19); q.push({ text: text, pm: pm, ts: Date.now(), tries: 0 });
          chrome.storage.local.set({ tgPending: q });
          showNotification('tg_fail', '⚠️ Telegram nahi gaya — dobara koshish hoti rahegi', String(res.err).slice(0, 120), true);
        }
        resolve({ ok: false, error: res.err, queued: !d.test });
      });
    });
  });
}
function sendCitaWhatsApp(d) { return sendCitaTelegram(d); }   // purane callers ke liye

// ─── v2.11: booking ke baad agli profile start ────────────────────
function normTxt(x) { return String(x || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

function clearSiteCookies(cb) {
  chrome.cookies.getAll({ url: 'https://icp.administracionelectronica.gob.es' }, function (cookies) {
    cookies = cookies || [];
    var left = cookies.length;
    if (!left) { cb(); return; }
    cookies.forEach(function (c) {
      var u = (c.secure ? 'https://' : 'http://') + c.domain.replace(/^\./, '') + c.path;
      chrome.cookies.remove({ url: u, name: c.name }, function () { if (--left === 0) cb(); });
    });
  });
}

// doneNie ko "done" mark karo, phir: same provincia+tramite wali alag-NIE profile, warna koi bhi bachi hui profile
function switchToNextProfile(doneNie, why, tabId) {
  chrome.storage.local.get(['allProfiles', 'activeProfile', 'doneNies', 'relayEnabled', 'relayRole', 'relayWActiveNie', 'relayMActiveNie'], function (r) {
    var all = r.allProfiles || [];
    var cur = (r.activeProfile !== null && r.activeProfile !== undefined) ? all[r.activeProfile] : null;
    // v2.29.5.4: 3-mobile — M kabhi W wala NIE nahi chalata (aur sirf same provincia / tramite); W pehle wo NIE chhodta hai jo M chala raha hai
    var _rr = r.relayEnabled === true ? r.relayRole : '';
    var _peerNie = String(_rr === 'M' ? (r.relayWActiveNie || '') : (_rr === 'W' ? (r.relayMActiveNie || '') : '')).toUpperCase().trim();
    var done = (r.doneNies || []).slice();
    var nieKey = String(doneNie || (cur && cur.nie) || '').toUpperCase().trim();
    if (nieKey && done.indexOf(nieKey) < 0) done.push(nieKey);
    var curNie = String((cur && cur.nie) || '').toUpperCase().trim();
    if (curNie && done.indexOf(curNie) < 0 && why === 'confirmed') done.push(curNie);

    var cands = [];
    all.forEach(function (p, i) {
      if (!p || i === r.activeProfile) return;
      var n = String(p.nie || '').toUpperCase().trim();
      if (!n) return;                                 // v2.19.7: NIE khali profile kabhi nahi chunni
      if (done.indexOf(n) >= 0) return;               // is NIE ki cita ho chuki
      cands.push({ i: i, p: p, n: n });
    });
    var same = cands.filter(function (c) {
      return cur && normTxt(c.p.provinciaText) === normTxt(cur.provinciaText) && normTxt(c.p.tramiteText) === normTxt(cur.tramiteText);
    });
    var pick = same.length ? same[0] : (cands.length ? cands[0] : null);
    if (_rr === 'M') {                                           // M: sirf same provincia / tramite, W ka NIE kabhi nahi
      var _ms = same.filter(function (c) { return c.n !== _peerNie; });
      pick = _ms.length ? _ms[0] : null;
    } else if (_rr === 'W' && _peerNie) {                        // W: M wala NIE sirf aakhri chara
      var _ws = same.filter(function (c) { return c.n !== _peerNie; }), _wa = cands.filter(function (c) { return c.n !== _peerNie; });
      pick = _ws.length ? _ws[0] : (same.length ? same[0] : (_wa.length ? _wa[0] : (cands.length ? cands[0] : null)));
    }
    try { if (_rr === 'M' && typeof rlSend === 'function') { if (nieKey) rlSend({ type: 'M_DONE', nie: nieKey }).catch(function () {}); rlSend({ type: 'M_ACTIVE', idx: pick ? pick.i : null, nie: pick ? pick.n : '' }).catch(function () {}); } } catch (e) {}
    chrome.storage.local.set({ doneNies: done }, function () {
      if (!pick) {
        addLog('Koi aur profile nahi bachi — bot ruk gaya');
        showNotification('no_more', '✅ Sab profiles ho gayin', 'Koi nayi profile nahi bachi — bot stop', true);
        chrome.storage.local.set({ activeProfile: null, citaSettings: null });
        return;
      }
      addLog('➡️ Agli profile: #' + pick.i + ' ' + (pick.p.name || '') + ' (' + pick.n + ') [' + why + ']' + (same.length ? ' — same provincia/tramite' : ' — alag provincia/tramite'));
      showNotification('next_profile', '➡️ Agli profile start', (pick.p.name || '') + ' ' + pick.n, false);
      // v2.22: W ki 5x poori IP pehle badlo (apply hone tak intezar), phir cookies saaf + tab khulna
      var _afterIp = function (cb) { try { if (typeof pxLoad === 'function') { pxLoad(function () { pxApplyPendingW(function (rot, allDone) { if (allDone) return; cb(); }); }); return; } } catch (e) {} cb(); };   // allDone => sab IP 5/5: bot+relay band, agli profile start nahi
      _afterIp(function () { clearSiteCookies(function () {
        // freshSwitch => relay is START par dusre mobile ki cookies bhi saaf karwata hai
        chrome.storage.local.set({ freshSwitch: true, botStopped: false, botStoppedOficina: '', citaSettings: null }, function () {
          chrome.storage.local.set({ activeProfile: pick.i }, function () {
            var go = function () {
              chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (tabs) {
                if (tabs && tabs.length) chrome.tabs.update(tabs[0].id, { url: BASE_URL, active: true });
                else chrome.tabs.create({ url: BASE_URL, active: true });
              });
            };
            go();
          });
        });
      }); });
    });
  });
}
