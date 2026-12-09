// relay.js v1 — 2-mobile relay (R = reload mobile, W = waiter mobile). background.js importScripts se load karta hai.
// Termux relay.py se baat karta hai: long-poll events, signal bhejna, profile START/STOP sync.
'use strict';

var RL = { enabled: false, url: '', role: '', token: '', seq: null, running: false, loopId: 0, applyingRemote: false, rOpenAt: 0,
           peers: null, lastErr: '', lastOk: 0, lastEvt: '', startTimer: null, netErr: '', netErrAt: 0, ctl: '', ctlAt: 0,
           need: { key: '', n: 0, last: 0, reloads: 0, touch: 0 }, needWait: false, verifyTimer: null, holdTimer: null, startId: '' };

function rlWhenLoaded(fn) { if (RL.loaded) fn(); else rlLoad(fn); }
function rlSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function rlLoad(cb) {
  chrome.storage.local.get(['relayEnabled', 'relayUrl', 'relayRole', 'relayToken', 'relaySeq', 'relayAuto', 'relayDiscBase'], function (r) {
    // v2.29.5.11: announcement server (default ntfy.sh) — R par CITA_DISC_BASE ke saath badal sakte ho, W / M par storage relayDiscBase
    RL_DISC_BASE = /^https?:\/\/[^\s]+$/i.test(String(r.relayDiscBase || '')) ? String(r.relayDiscBase).replace(/\/+$/, '') : 'https://ntfy.sh';
    if (RL.seq === null && typeof r.relaySeq === 'number') RL.seq = r.relaySeq;   // SW so kar jaage to miss hue events (START) wapas milen
    var u = String(r.relayUrl || '').trim().replace(/\/+$/, '');
    if (u && !/^https?:\/\//i.test(u)) u = 'http://' + u;
    RL.url = u;
    RL.role = (r.relayRole === 'R' || r.relayRole === 'W' || r.relayRole === 'M') ? r.relayRole : '';   // v2.29.5.3: M = doosra waiter
    RL.token = String(r.relayToken || '').trim();
    // v2.29.5.11: Auto-connect — W / M ko URL R ke announcement se khud milta hai (Wi-Fi seedha ya internet tunnel); R ka hamesha 127.0.0.1
    RL.auto = !!r.relayAuto && !!RL.role;
    if (RL.auto && RL.role === 'R' && !RL.url) RL.url = 'http://127.0.0.1:8787';
    RL.enabled = !!r.relayEnabled && !!RL.role && (!!RL.url || (RL.auto && rlIsWaiter(RL.role)));
    RL.loaded = true;
    try { if (typeof pxRelayHostChanged === 'function') pxRelayHostChanged(); } catch (e) {}   // v2.29.5.10: internet relay ka domain proxy se bahar
    cb && cb();
  });
}

function rlFetch(path, opts, timeoutMs) {
  opts = opts || {};
  var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var t = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, timeoutMs || 5000);
  var h = { 'Content-Type': 'application/json' };
  if (RL.token) h['X-Token'] = RL.token;
  return fetch(RL.url + path, { method: opts.method || 'GET', body: opts.body, headers: h, cache: 'no-store', credentials: 'omit', signal: ctl ? ctl.signal : undefined })
    .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .catch(function (e) { clearTimeout(t); throw e; });
}

// v2.29.1: relay fetch fail ho to Chromium ka asli sabab (net::ERR_*) pakdo (SW ki apni request: tabId -1, url = relay URL). ERR_ABORTED = hamara apna 4 s / 27 s timeout — network ki galti nahi.
try {
  chrome.webRequest.onErrorOccurred.addListener(function (d) {
    try {
      if (!RL.url || d.tabId !== -1 || String(d.url || '').indexOf(RL.url + '/') !== 0) return;
      var e = String(d.error || '');
      if (!e || /ERR_ABORTED/.test(e)) return;
      RL.netErr = e.replace(/^net::/, ''); RL.netErrAt = Date.now();
    } catch (x) {}
  }, { urls: ['http://*/*', 'https://*/*'] });
} catch (e) {}

// v2.29.1: browser ka proxy kis ke control mein hai (controlled_by_this_extension / controlled_by_other_extensions ...). Doosri extension control mein ho to hamari bypass list (LAN) kaam nahi karti.
function rlCheckCtl(force, cb) {
  var now = Date.now();
  if (!force && now - RL.ctlAt < 15000) { cb && cb(); return; }
  RL.ctlAt = now;
  try {
    if (!(chrome.proxy && chrome.proxy.settings)) { cb && cb(); return; }
    chrome.proxy.settings.get({ incognito: false }, function (d) { try { RL.ctl = (d && d.levelOfControl) || ''; } catch (e) {} cb && cb(); });
  } catch (e) { cb && cb(); }
}

function rlSend(ev) {
  if (!RL.enabled) return Promise.resolve(null);
  // v2.29.0: R ka taaza "office OPEN" (R_STATUS open / R_CONFIRMED) yaad rakho — R ko 500 error aaye to bhi reload 2 s par (office open tha), band ho to tay seconds par (iseDelayMs)
  try { if (RL.role === 'R' && ev) { if (ev.type === 'R_STATUS') RL.rOpenAt = ev.open ? Date.now() : 0; else if (ev.type === 'R_CONFIRMED') RL.rOpenAt = Date.now(); else if (ev.type === 'R_CLOSED') RL.rOpenAt = 0; } } catch (e) {}
  var o = {}; Object.keys(ev || {}).forEach(function (k) { o[k] = ev[k]; });
  o.from = RL.role;
  // v2.29.5.3: M (doosra waiter) — W jaisa page, magar R / W ko START / STOP / RESTART / profiles NAHI bhejta (M apna profile khud START karta hai).
  //   M ke W_* events M_* ban kar jate hain (M_STAGE, M_IP, M_GO ...) taake R / W unhein W ka na samjhein.
  if (RL.role === 'M') {
    if (RL_M_LOCAL[o.type] || /^R_/.test(o.type || '')) return Promise.resolve(null);
    if (/^W_/.test(o.type || '')) o.type = 'M_' + o.type.slice(2);
  }
  return rlFetch('/event', { method: 'POST', body: JSON.stringify(o) }, 4000);
}
var RL_M_LOCAL = { START: 1, STOP: 1, RESTART: 1, PROFILES: 1, PROFILE_DATA: 1, R_NEED_PROFILE: 1, ALL_IP_DONE: 1 };   // M se bahar nahi jate
function rlIsWaiter(role) { return role === 'W' || role === 'M'; }

function rlStatus() {
  try {
    chrome.storage.local.set({ relayStatus: { auto: !!RL.auto, disc: RL.auto ? (RL.disc || null) : null, enabled: RL.enabled, role: RL.role, ok: !RL.lastErr && !!RL.lastOk, err: RL.lastErr,
      peers: RL.peers, last: RL.lastEvt, peerIp: (typeof PXL !== 'undefined' && PXL.peerCur) ? pxShortKey(PXL.peerCur) : '', ts: Date.now(),
      // v2.29.1: fail hone par asli sabab (Chromium net error), URL jo try hua, aur proxy kis ke control mein hai — popup "Failed to fetch" ke saath wajah bhi dikhata hai
      net: (RL.lastErr && Date.now() - RL.netErrAt < 30000) ? RL.netErr : '', url: RL.url, ctl: RL.lastErr ? RL.ctl : '' } });
  } catch (e) {}
}

function rlBroadcast(ev) {
  chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (tabs) {
    (tabs || []).forEach(function (t) {
      try { chrome.tabs.sendMessage(t.id, { type: 'RELAY_EVT', ev: ev }, function () { void chrome.runtime.lastError; }); } catch (e) {}
    });
  });
}

// v2.23: W ki SAB IP aaj (04:00 AM tak) 5/5 use => W aur R dono ruk jayen, awaaz se batao, profile band, relay automatic band.
var RL_ALLIP_TEXT = 'Alert! Sab IP 5 baar use ho chuki hain. Bot aur relay band. Subah 4 baje ke baad dobara start karein.';
function rlAllIpDone(fromPeer, text) {
  var now = Date.now();
  if (RL.allDoneAt && now - RL.allDoneAt < 90000) return;
  RL.allDoneAt = now;
  text = text || RL_ALLIP_TEXT;
  try { chrome.storage.local.set({ allIpDone: { ts: now, day: (typeof pxDay === 'function' ? pxDay() : '') } }); } catch (e) {}
  var local = function () {
    // 1) awaaz + notification: system TTS 3 dafa (0s, 14s, 28s); page (bot.js) beep + awaaz beech mein (7s, 21s)
    var speak = function () { try { if (chrome.tts) chrome.tts.speak(text, { rate: 1.0, enqueue: false }); } catch (e) {} };
    speak(); setTimeout(speak, 14000); setTimeout(speak, 28000);
    try { if (typeof showNotification === 'function') showNotification('cita_allip', '⛔ SAB IP 5x USE — BOT BAND', 'Sab IP aaj ke liye 5/5 use ho chuki hain. Bot aur relay band. Subah 4:00 AM ke baad dobara START karein.', true); } catch (e) {}
    var bc = function () { try { rlBroadcast({ type: 'ALL_IP_DONE', text: text }); } catch (e) {} };
    bc(); setTimeout(bc, 4000); setTimeout(bc, 12000);
    // 2) is mobile par profile band (applyingRemote => dusre mobile ko dobara STOP nahi jata)
    RL.applyingRemote = true;
    chrome.storage.local.set({ activeProfile: null, citaSettings: null }, function () { setTimeout(function () { RL.applyingRemote = false; }, 1500); });
    // 3) relay automatic band (event/awaaz dene ke baad)
    setTimeout(function () { try { chrome.storage.local.set({ relayEnabled: false }); } catch (e) {} }, 6000);
  };
  if (fromPeer) { local(); return; }
  try { rlSend({ type: 'ALL_IP_DONE', text: text }).then(local, local); } catch (e) { local(); }   // W: pehle R ko batao, phir apna band
}

function rlOpenTab() {
  var opened = false;
  var open = function () {
    if (opened) return; opened = true;
    chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (tabs) {
      if (tabs && tabs.length) chrome.tabs.update(tabs[0].id, { url: BASE_URL, active: true });
      else chrome.tabs.create({ url: BASE_URL, active: true });
    });
  };
  // v2.22: tab kholne se PEHLE IP theek karo (W ki 5x poori IP badlo, START par R/W IP-clash hatao)
  try {
    if (typeof pxLoad === 'function' && typeof pxApplyPendingW === 'function' && typeof pxResolveStartClash === 'function') {
      setTimeout(open, 7000);
      pxLoad(function () {
        pxApplyPendingW(function (rot, allDone) {
          if (allDone) { opened = true; return; }          // sab IP 5/5 — tab nahi khulega, bot + relay band
          pxResolveStartClash(function () {
            try { if (RL.enabled && rlIsWaiter(RL.role) && typeof pxAllExhausted === 'function' && pxAllExhausted()) { opened = true; rlAllIpDone(false); return; } } catch (e) {}
            open();
          });
        });
      });
      return;
    }
  } catch (e) {}
  open();
}

function rlClearCookies(cb) {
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

function rlApplyStart(ev) {
  if (ev.fresh) { rlClearCookies(function () { ev.fresh = false; rlApplyStart(ev); }); return; }
  rlHoldRemote(5000);
  var gi = ev.profileIdx;
  chrome.storage.local.get(['allProfiles', 'relayWCcm'], function (r) {
    var all = r.allProfiles || [];
    var evp = ev.profile ? Object.assign({}, ev.profile) : null;
    // v2.29.11: Con Cl@ve OPTION (PIN / Permanente / eIdentifier) — R par W wala; W apna hi rakhta hai (R ka option W par nahi jata)
    var wcm = (RL.role === 'R' && evp && evp.ccmode !== undefined) ? (rlCcmNorm(evp.ccmode) || 'PIN') : '';
    if (evp) { delete evp.acceso; delete evp.ccmode; delete evp.certText; }   // v2.21: har mobile ki apni Cl@ve settings (certificate text apna); option upar wcm se
    if (evp && typeof gi === 'number') {
      while (all.length <= gi) all.push(null);
      // apni details (NIE/naam/tel/email/dates) mehfooz; sirf provincia/tramite/Cl@ve option update
      var base = all[gi] || { nie: '', nombre: '', ap1: '', ap2: '', fnac: '', pais: '', tel: '', email: '', s4s: '', s4e: '', c4s: '', c4e: '' };
      // v2.28.5: dusre mobile ka khali provincia / tramite is mobile ke maujooda (bhare hue) provincia / tramite ko KHALI na kare
      ['provinciaText', 'tramiteText'].forEach(function (k) { if (!String(evp[k] || '').trim() && String(base[k] || '').trim()) evp[k] = base[k]; });
      all[gi] = Object.assign({}, base, evp);
      if (wcm) all[gi].ccmode = wcm;
      if (RL.role === 'R' || RL.role === 'W') { all[gi].acceso = 'CON_CLAVE'; if (!all[gi].ccmode) all[gi].ccmode = 'PIN'; }   // R hamesha Con Cl@ve; v2.29.3: W bhi
    }
    var set = { allProfiles: all, activeProfile: (typeof gi === 'number') ? gi : null, botStopped: false, botStoppedOficina: '' };
    var wcc = (wcm && typeof gi === 'number') ? rlWccMerge(r.relayWCcm, [[gi, wcm]]) : null;
    if (wcc) set.relayWCcm = wcc;
    set.relayStartAt = (ev.seq && ev.ts) ? ('S' + ev.seq + ':' + ev.ts) : ('R' + Date.now());     // v2.28.4: har START ka naya nishan (usi event ka dobara aana nishan nahi badalta); R_NEED_PROFILE / PROFILE_DATA isi se chalta hai (v2.28.9: 4/6-minute ka hisaab ab hai hi nahi)
    if (RL.role === 'R' && ev.startId) set.relayWStartId = ev.startId;                          // v2.28.5: R yaad rakhta hai ke W ka kaun sa START is par lag chuka hai (PROFILE_DATA se missed START pehchanta hai)
    if (ev.profile) {
      var q = Object.assign({}, ev.profile, (typeof gi === 'number' && all[gi]) ? { provinciaText: all[gi].provinciaText, tramiteText: all[gi].tramiteText, acceso: all[gi].acceso, ccmode: all[gi].ccmode, certText: all[gi].certText } : {});
      if (RL.role === 'R' || RL.role === 'W') { q.acceso = 'CON_CLAVE'; if (!q.ccmode) q.ccmode = 'PIN'; }   // v2.29.3: 2-mobile mein dono Con Cl@ve
      set.citaSettings = { pi: q.pi, profileName: q.name, provinciaText: q.provinciaText || '', tramiteText: q.tramiteText || '', acceso: q.acceso || 'SIN_CLAVE', conClaveMode: q.ccmode || 'PIN', certText: q.certText || '', certName: q.certText || '' };
    }
    if (typeof ev.activePerson === 'number') set.activePerson = ev.activePerson;
    chrome.storage.local.set(set, function () {
      rlHoldRemote(900);
      rlOpenTab();
      rlScheduleVerify();                                  // v2.28.5: R — START ke kuch der baad storage dobara parh kar confirm (khali ho to W se maange)
    });
  });
}

function rlApplyStop() {
  rlHoldRemote(5000);
  chrome.storage.local.set({ activeProfile: null, citaSettings: null }, function () {
    rlHoldRemote(900);
    chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (tabs) {
      (tabs || []).forEach(function (t) { try { chrome.tabs.reload(t.id); } catch (e) {} });
    });
  });
}

// ── v2.18: dusre mobile ko SIRF provincia / tramite / Cl@ve option jata hai (NIE, naam, tel, email, dates NAHI) ──
var RL_LIGHT_KEYS = ['pi', 'name', 'provinciaText', 'tramiteText', 'acceso', 'ccmode', 'certText'];
function rlLightProfile(p) {
  if (!p) return null;
  var o = {};
  RL_LIGHT_KEYS.forEach(function (k) { if (p[k] !== undefined) o[k] = p[k]; });
  o.ccmode = rlCcmNorm(p.ccmode) || 'PIN';   // v2.29.11: wohi option jo is mobile par asal mein chalta hai (khali = PIN, jaisa loader.js)
  return o;
}

function rlLightFromSettings(c) {
  if (!c) return null;
  return { pi: c.pi, name: c.profileName, provinciaText: c.provinciaText, tramiteText: c.tramiteText, acceso: c.acceso, ccmode: rlCcmNorm(c.conClaveMode) || 'PIN', certText: c.certText };
}

// ── v2.29.11: W ka Con Cl@ve OPTION R par bhi ──
//  W ke panel mein Con Cl@ve ka jo option chuna hai (📌 PIN/Móvil · 🔒 Permanente · 🔐 eIdentifier) wahi R dabata hai.
//  R par 'relayWCcm' = [profile index => W ka option]. loader.js R ke page ko yahi deta hai (R ke popup ka purana / autosave value beech mein na aaye).
//  Certificate text (certText) har mobile ka apna rehta hai.
function rlCcmNorm(v) {
  v = String(v || '').trim().toUpperCase();
  return (v === 'PIN' || v === 'MOVIL' || v === 'PERMANENTE' || v === 'CERTIFICADO') ? v : '';
}
function rlWccMerge(cur, pairs) {   // pairs: [[profileIdx, option], ...] => badla ho to naya array, warna null
  var a = Array.isArray(cur) ? cur.slice() : [], ch = false;
  (pairs || []).forEach(function (pr) {
    var i = pr && pr[0], m = rlCcmNorm(pr && pr[1]);
    if (typeof i !== 'number' || i < 0 || i > 500 || !m) return;
    while (a.length <= i) a.push(null);
    if (a[i] !== m) { a[i] = m; ch = true; }
  });
  return ch ? a : null;
}

// v2.20: dusre mobile ka IP-ledger (W_IP / R_IP) — state se taaza le lo
function rlApplyPeerFromState(st) {
  try {
    var l = st && st.last; if (!l || typeof pxApplyPeer !== 'function') return;
    var evs = RL.role === 'R' ? [l.W_IP, l.M_IP] : (RL.role === 'W' ? [l.R_IP, l.M_IP] : (RL.role === 'M' ? [l.R_IP, l.W_IP] : []));   // v2.29.5.3: M bhi
    evs.forEach(function (ev) { if (ev) pxApplyPeer(ev); });
    if (RL.role === 'R' && l.PROFILES) rlApplyProfiles(l.PROFILES);
  } catch (e) {}
}
function rlRefreshPeer(cb) {
  var done = false; function fin() { if (done) return; done = true; try { cb && cb(); } catch (e) {} }
  setTimeout(fin, 2800);
  if (!RL.enabled) { fin(); return; }
  rlFetch('/state?role=' + RL.role, {}, 2500).then(function (st) { rlApplyPeerFromState(st); fin(); }).catch(fin);
}


// ── v2.21: W mobile mein profile (naam/provincia/tramite) badle => R ke profiles mein foran wahi; R ke profiles hamesha CON_CLAVE ──
var RL_SYNC_KEYS = ['pi', 'name', 'provinciaText', 'tramiteText'];   // v2.29.5.2: v2.29.6 wala 'oficina2' sync nahi (v2.29.5 base)
function rlSyncProfiles() {
  if (!RL.enabled || RL.role !== 'W' || RL.applyingRemote) return;
  chrome.storage.local.get(['allProfiles'], function (r) {
    var list = rlSyncList(r.allProfiles);
    var h = JSON.stringify(list); if (h === RL.lastSyncHash) return; RL.lastSyncHash = h;
    rlSend({ type: 'PROFILES', list: list }).catch(function () { RL.lastSyncHash = ''; });
  });
}
function rlForceConClave() {   // v2.29.3: R aur W dono (2-mobile ka flow Con Cl@ve par hai) — popup mein bhi Con Cl@ve dikhe
  if (!RL.enabled || (RL.role !== 'R' && !rlIsWaiter(RL.role))) return;      // v2.29.5.3: M bhi Con Cl@ve
  chrome.storage.local.get(['allProfiles', 'relayWCcm'], function (r) {
    var all = r.allProfiles || [], ch = false;
    var wcc = (RL.role === 'R' && Array.isArray(r.relayWCcm)) ? r.relayWCcm : [];   // v2.29.11: R par Cl@ve option W wala (R ka popup purana option autosave kar de to bhi wapas W wala)
    all.forEach(function (p, i) {
      if (!p) return;
      if (p.acceso !== 'CON_CLAVE') { p.acceso = 'CON_CLAVE'; if (!p.ccmode) p.ccmode = 'PIN'; ch = true; }
      var w = rlCcmNorm(wcc[i]);
      if (w && p.ccmode !== w) { p.ccmode = w; ch = true; }
    });
    if (ch) chrome.storage.local.set({ allProfiles: all });
  });
}
function rlApplyProfiles(ev) {
  if (!ev || !ev.list || RL.role !== 'R') return;
  var h = JSON.stringify(ev.list); if (h === RL.lastProfHash) return; RL.lastProfHash = h;
  chrome.storage.local.get(['allProfiles', 'activeProfile', 'citaSettings', 'relayWCcm'], function (r) {
    var all = r.allProfiles || [], set = {}, changed = false, wp = [];
    ev.list.forEach(function (o, i) {
      if (!o) return;
      while (all.length <= i) all.push(null);
      var base = all[i] || { nie: '', nombre: '', ap1: '', ap2: '', fnac: '', pais: '', tel: '', email: '', s4s: '', s4e: '', c4s: '', c4e: '' };
      var m = Object.assign({}, base, o); m.acceso = 'CON_CLAVE';
      if (o.ccmode !== undefined) { m.ccmode = rlCcmNorm(o.ccmode) || 'PIN'; wp.push([i, m.ccmode]); }   // v2.29.11: W ka Con Cl@ve option
      if (!m.ccmode) m.ccmode = 'PIN';
      if (JSON.stringify(m) !== JSON.stringify(all[i])) { all[i] = m; changed = true; }
      var ccDiff = (o.ccmode !== undefined && r.citaSettings && r.citaSettings.conClaveMode !== m.ccmode);
      if (r.activeProfile === i && r.citaSettings && (r.citaSettings.provinciaText !== (o.provinciaText || '') || r.citaSettings.tramiteText !== (o.tramiteText || '') || ccDiff)) {
        set.citaSettings = Object.assign({}, r.citaSettings, { provinciaText: o.provinciaText || '', tramiteText: o.tramiteText || '' });
        if (o.ccmode !== undefined) set.citaSettings.conClaveMode = m.ccmode;
      }
    });
    var wcc = rlWccMerge(r.relayWCcm, wp);
    if (changed) set.allProfiles = all;
    if (wcc) set.relayWCcm = wcc;
    if (changed || set.citaSettings) {
      rlHoldRemote(5000);                                  // v2.28.5: R ka apna badlav W ko START bankar wapas na jaye (echo) — isse W ka asli START nigla jata aur W ka tab / profile badal sakta tha
      chrome.storage.local.set(set, function () { rlHoldRemote(400); rlProfilesLanded(); });     // sirf apne likhe badlav ke onChanged events guzarne tak — is mobile ka asli (popup) START na nigla jaye
    } else if (wcc) {
      chrome.storage.local.set({ relayWCcm: wcc });        // sirf W ka option naya (profiles pehle se wahi) — START trigger ka sawal nahi
    }
  });
}

// ══ v2.28.5: R ka profile (provincia / tramite / Con Cl@ve) W se milna pakka karo ══
//  W   : profile save / START par PROFILES + START khud bhejta hai (pehle se). R_NEED_PROFILE aaye to PROFILE_DATA se jawab deta hai (sirf provincia / tramite / Cl@ve option — NIE, naam, tel, email NAHI).
//  R   : START apply ke RL_VERIFY_MS baad (aur R ke allProfiles badalne par bhi — jaise R ka popup khali provincia ke saath autosave kar de) storage DOBARA parh kar confirm karta hai.
//        provincia / tramite khali nikle => W ko R_NEED_PROFILE (zyada se zyada 5 baar, beech mein badhta waqfa); PROFILE_DATA aane par apply, dobara parh kar confirm, phir tab reload.
//        Page (bot.js) bhi Provincia / Tramite step par khali dekhe to RELAY_PROFILE_CHECK se yahi karwata hai.
var RL_NEED_GAPS = [0, 8000, 16000, 32000, 64000];     // R: n-wi request se pehle pichli request ke baad itni der (ms) — kul 5 koshish
var RL_NEED_DECAY = 600000;                             // itni der shaanti rahe to R ki ginti dobara 0 (lambe chalne wale START mein baad ki koi galti bhi theek ho sake)
var RL_VERIFY_MS = 3000;                                // START apply / allProfiles badalne ke itni der baad R storage dobara parhta hai
var RL_NEED_FRESH = 300000;                             // R sirf itni purani request ka jawab maanta hai
function RL_EMPTY_PROFILE() { return { nie: '', nombre: '', ap1: '', ap2: '', fnac: '', pais: '', tel: '', email: '', s4s: '', s4e: '', c4s: '', c4e: '' }; }

// dusre mobile se aaye badlav likhte waqt apna START trigger band (ek hi timer — window badhti hai, ek doosre ko kaat'ti nahi)
function rlHoldRemote(ms) {
  RL.applyingRemote = true; clearTimeout(RL.holdTimer);
  RL.holdTimer = setTimeout(function () { RL.applyingRemote = false; }, ms || 900);
}
function rlProfMiss(p) {
  var m = [];
  if (!p || !String(p.provinciaText || '').trim()) m.push('provincia');
  if (!p || !String(p.tramiteText || '').trim()) m.push('tramite');
  return m;
}
function rlSyncList(all) {
  return (all || []).map(function (p) {
    if (!p) return null;
    var o = {}; RL_SYNC_KEYS.forEach(function (k) { if (p[k] !== undefined) o[k] = p[k]; });
    o.ccmode = rlCcmNorm(p.ccmode) || 'PIN';   // v2.29.11: W ka Con Cl@ve option (W par jo asal mein chalta hai) — R wahi button dabata hai
    return o;
  });
}
function rlNavTabs() {
  chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (tabs) {
    if (tabs && tabs.length) chrome.tabs.update(tabs[0].id, { url: BASE_URL, active: true });
    else chrome.tabs.create({ url: BASE_URL, active: true });
  });
}
// R: storage se wohi parho jo loader.js page ko dega (allProfiles[activeProfile], na ho to citaSettings) — ok = chal raha profile + provincia + tramite bhare hue
function rlProfCheck(cb) {
  chrome.storage.local.get(['activeProfile', 'allProfiles', 'citaSettings'], function (r) {
    var gi = r.activeProfile, run = (typeof gi === 'number');
    var p = run ? ((r.allProfiles || [])[gi] || r.citaSettings || null) : null;
    var miss = run ? rlProfMiss(p) : ['active'];
    try { cb({ ok: run && !miss.length, run: run, gi: run ? gi : null, miss: miss }); } catch (e) {}
  });
}
// R ki "maangne ki ginti" (har START ke nishan ke hisaab se, 10 minute shaanti par dobara 0)
function rlNeedRef(cb) {
  chrome.storage.local.get(['relayStartAt'], function (s) {
    var key = String((s && s.relayStartAt) || ''), now = Date.now(), nd = RL.need;
    if (nd.key !== key || (nd.touch && now - nd.touch > RL_NEED_DECAY)) { nd.key = key; nd.n = 0; nd.last = 0; nd.reloads = 0; nd.touch = 0; }
    cb(nd, now);
  });
}
function rlNeedProfile(why, cb) {
  var done = function (x) { try { cb && cb(x); } catch (e) {} };
  if (!RL.enabled || RL.role !== 'R') { done({ sent: false, state: 'off' }); return; }
  rlNeedRef(function (nd, now) {
    var max = RL_NEED_GAPS.length;
    if (nd.n >= max) { rlBroadcast({ type: 'R_PROFILE_STATE', state: 'exhausted', n: nd.n, max: max }); done({ sent: false, state: 'exhausted', n: nd.n, max: max }); return; }
    var left = nd.last + RL_NEED_GAPS[nd.n] - now;
    if (left > 0) { done({ sent: false, state: 'waiting', n: nd.n, max: max, retryIn: left }); return; }
    nd.n++; nd.last = now; nd.touch = now; RL.needWait = true;
    try { chrome.storage.local.set({ relayNeedAt: now }); } catch (e) {}
    var n = nd.n;
    rlSend({ type: 'R_NEED_PROFILE', why: String(why || '').slice(0, 60), n: n }).then(function () {
      RL.lastEvt = 'R → W: profile maangi (' + n + '/' + max + ') ' + String(why || '').slice(0, 30);
      rlBroadcast({ type: 'R_PROFILE_STATE', state: 'asked', n: n, max: max });
      done({ sent: true, state: 'asked', n: n, max: max });
    }).catch(function () { nd.n = Math.max(0, nd.n - 1); done({ sent: false, state: 'relay_down', n: nd.n, max: max }); });
  });
}
// R: START apply ke baad / allProfiles badalne ke baad — thodi der ruk kar confirm (PROFILES / popup autosave ki race nikal jaye)
function rlScheduleVerify() {
  if (!RL.enabled || RL.role !== 'R') return;
  clearTimeout(RL.verifyTimer);
  RL.verifyTimer = setTimeout(rlVerifyStart, RL_VERIFY_MS);
}
function rlVerifyStart() {
  if (!RL.enabled || RL.role !== 'R') return;
  rlProfCheck(function (c) {
    if (!c.run || c.ok) return;
    RL.lastProfHash = '';                                   // PROFILES ki purani hash ki wajah se W ka dobara bheja data ignore na ho
    RL.lastEvt = 'R confirm: ' + c.miss.join('+') + ' khali → W se maang raha hai';
    rlBroadcast({ type: 'R_PROFILE_STATE', state: 'verify_bad', miss: c.miss });
    rlNeedProfile('verify:' + c.miss.join('+'));
  });
}
// R: W ki PROFILES se data pahunch gaya — R pehle maang chuka tha (W ke paas tab khali tha) to ab foran tab reload
function rlProfilesLanded() {
  if (RL.role !== 'R' || !RL.needWait) return;
  rlProfCheck(function (c) {
    if (!c.run || !c.ok || !RL.needWait) return;
    RL.needWait = false;
    RL.lastEvt = 'W se PROFILES aaye — provincia / tramite mil gaya';
    rlBroadcast({ type: 'R_PROFILE_STATE', state: 'ok', missed: false });
    setTimeout(rlNavTabs, 600);
  });
}
// W: R ne profile maangi => light profile ke saath jawab (ok:false = W ke paas bhi khali / START nahi hua)
function rlAnswerNeed(ev) {
  if (!RL.enabled || RL.role !== 'W') return;
  if (typeof ev.age === 'number' && ev.age > 120000) return;           // bahut purani request
  chrome.storage.local.get(['activeProfile', 'allProfiles', 'activePerson', 'citaSettings', 'relayStartId'], function (r) {
    var ap = r.activeProfile, run = (typeof ap === 'number'), all = r.allProfiles || [];
    var prof = run ? (rlLightProfile(all[ap]) || rlLightFromSettings(r.citaSettings)) : null;
    var miss = run ? rlProfMiss(prof) : ['active'];
    RL.lastEvt = 'R_NEED_PROFILE (R) n=' + (ev.n || 0) + ' → ' + (run && !miss.length ? 'PROFILE_DATA bheja' : 'W khali: ' + miss.join('+'));
    rlSend({ type: 'PROFILE_DATA', ok: run && !miss.length, reason: !run ? 'W_NOT_STARTED' : (miss.length ? 'W_EMPTY' : ''), miss: miss,
             profileIdx: run ? ap : null, profile: prof, list: rlSyncList(all), activePerson: r.activePerson, startId: r.relayStartId || RL.startId || '', req: ev.n || 0 }).catch(function () {});
  });
}
// R: W ka PROFILE_DATA — apply, storage dobara parh kar confirm, phir tab reload (W ka START R tak na pahuncha ho to naye START ki tarah)
function rlApplyProfileData(ev) {
  if (RL.role !== 'R') return;
  if (typeof ev.age === 'number' && ev.age > RL_NEED_FRESH) return;
  chrome.storage.local.get(['allProfiles', 'relayWStartId', 'relayNeedAt', 'relayWCcm'], function (r) {
    if (!(Date.now() - (r.relayNeedAt || 0) < RL_NEED_FRESH)) return;     // R ne maanga hi nahi tha / bahut purana jawab
    if (!ev.ok) {
      RL.lastEvt = 'PROFILE_DATA (W): W ke paas bhi khali (' + (ev.reason || '') + ')';
      rlBroadcast({ type: 'R_PROFILE_STATE', state: 'w_empty', reason: ev.reason || '', miss: ev.miss || [] });
      return;
    }
    var gi = ev.profileIdx;
    if (typeof gi !== 'number' || !ev.profile) return;
    var all = r.allProfiles || [], wp = [];
    (ev.list || []).forEach(function (o, i) {
      if (!o) return;
      while (all.length <= i) all.push(null);
      var m = Object.assign({}, all[i] || RL_EMPTY_PROFILE(), o); m.acceso = 'CON_CLAVE';
      if (o.ccmode !== undefined) { m.ccmode = rlCcmNorm(o.ccmode) || 'PIN'; wp.push([i, m.ccmode]); }   // v2.29.11: W ka Con Cl@ve option
      if (!m.ccmode) m.ccmode = 'PIN';
      all[i] = m;
    });
    var evp = Object.assign({}, ev.profile);
    var wcm = (evp.ccmode !== undefined) ? (rlCcmNorm(evp.ccmode) || 'PIN') : '';             // v2.29.11: Cl@ve option R par W wala
    delete evp.acceso; delete evp.ccmode; delete evp.certText;      // har mobile ki apni certificate text (R hamesha Con Cl@ve)
    while (all.length <= gi) all.push(null);
    all[gi] = Object.assign({}, all[gi] || RL_EMPTY_PROFILE(), evp); all[gi].acceso = 'CON_CLAVE';
    if (wcm) { all[gi].ccmode = wcm; wp.push([gi, wcm]); }
    if (!all[gi].ccmode) all[gi].ccmode = 'PIN';
    var a = all[gi];
    var set = { allProfiles: all, activeProfile: gi, botStopped: false, botStoppedOficina: '',
                citaSettings: { pi: a.pi, profileName: a.name, provinciaText: a.provinciaText || '', tramiteText: a.tramiteText || '', acceso: 'CON_CLAVE', conClaveMode: a.ccmode || 'PIN', certText: a.certText || '', certName: a.certText || '' } };
    var wcc = rlWccMerge(r.relayWCcm, wp); if (wcc) set.relayWCcm = wcc;
    if (typeof ev.activePerson === 'number') set.activePerson = ev.activePerson;
    var missed = !!(ev.startId && r.relayWStartId !== ev.startId);          // W ka yeh START R tak pahuncha hi nahi tha => naye START ki tarah (naya relayStartAt)
    if (missed) { set.relayWStartId = ev.startId; set.relayStartAt = 'P' + (ev.seq || 0) + ':' + (ev.ts || Date.now()); }
    rlHoldRemote(5000);
    RL.lastProfHash = JSON.stringify(ev.list || []);
    chrome.storage.local.set(set, function () {
      rlHoldRemote(400);
      rlProfCheck(function (c) {                                             // "reload kar ke confirm": likha hua dobara parho
        if (c.ok) {
          RL.needWait = false;
          RL.lastEvt = 'PROFILE_DATA (W) mila — prov=' + a.provinciaText + (missed ? ' (naya START)' : '');
          rlBroadcast({ type: 'R_PROFILE_STATE', state: 'ok', missed: missed });
          setTimeout(missed ? rlOpenTab : rlNavTabs, 600);                  // page ko "ok" banner dikhane ka mauqa; phir reload (naya config)
        } else {
          rlBroadcast({ type: 'R_PROFILE_STATE', state: 'verify_bad', miss: c.miss });
          rlNeedProfile('apply-bad:' + c.miss.join('+'));
        }
      });
    });
  });
}

function rlHandle(ev) {
  if (!ev || ev.from === RL.role) return;
  // v2.29.5.3: M sirf R ke signals (R_CONFIRMED / R_STATUS / R_CLOSED / R_ERROR / R_IP) aur W ki IP (W_IP) leta hai — W / R ka START / STOP / RESTART / profiles nahi.
  if (RL.role === 'M') {
    if (ev.type === 'W_IP' || ev.type === 'R_IP') { try { pxApplyPeer(ev); } catch (e) {} return; }
    // v2.29.5.4: W ka poora profile data, aur W / R ka START / STOP => M bhi (apna alag-NIE wala profile)
    var mStale = (typeof ev.age === 'number' && ev.age > 90000);
    if (ev.type === 'W_FULL' && ev.from === 'W') { rlMApplyFull(ev); return; }
    if (ev.type === 'W_PROXY' && ev.from === 'W') { rlApplyWPx(ev, 'event'); return; }       // v2.29.5.28: W ki nayi proxy M par bhi
    if (ev.type === 'W_BAD' && ev.from === 'W') { rlAddBad(ev.nie, ev.until); return; }      // v2.29.5.6: W par is NIE ka DATA ERROR
    if (ev.type === 'START' && (ev.from === 'W' || ev.from === 'R')) { if (!mStale) rlMApplyStart(ev); return; }
    if (ev.type === 'STOP' && (ev.from === 'W' || ev.from === 'R')) { if (!mStale) { RL.lastEvt = 'STOP (' + ev.from + ') → M bhi band'; rlMStatus('⏹ ' + ev.from + ' band hua → M bhi band'); rlApplyStop(); } return; }
    if (ev.from !== 'R' || RL_M_LOCAL[ev.type]) return;
  }
  if (ev.type === 'W_FULL') return;     // R / W: M ka data — tabs tak nahi
  if (ev.type === 'W_PROXY') { if (ev.from === 'W' && RL.role === 'R') rlApplyWPx(ev, 'event'); return; }   // v2.29.5.28: W ki nayi proxy R par bhi
  if (ev.from === 'M') {                // W / R par: M ki IP ledger mein; baqi M events sirf relay state mein (R M_STAGE wahan se padhta hai)
    if (ev.type === 'M_IP') { try { pxApplyPeer(ev); } catch (e) {} }
    if (RL.role === 'W') rlWFromM(ev);  // v2.29.5.4: data maangna / mil gaya / M ka NIE / M ki booking
    return;
  }
  if (ev.type === 'PROFILES') { rlApplyProfiles(ev); return; }
  if (ev.type === 'W_IP' || ev.type === 'R_IP') { try { pxApplyPeer(ev); } catch (e) {} return; }
  if (ev.type === 'R_NEED_PROFILE') { rlAnswerNeed(ev); return; }          // v2.28.5
  if (ev.type === 'PROFILE_DATA') { rlApplyProfileData(ev); return; }      // v2.28.5
  if (ev.type === 'ALL_IP_DONE') { if (!(typeof ev.age === 'number' && ev.age > 300000)) rlAllIpDone(true, ev.text); return; }   // v2.23
  RL.lastEvt = ev.type + ' (' + ev.from + ')' + (ev.type === 'START' ? ' prov=' + ((ev.profile && ev.profile.provinciaText) || 'KHALI') : '');
  var stale = (typeof ev.age === 'number' && ev.age > 90000);        // purane START/STOP/RESTART dobara na chalayen
  if (ev.type === 'START') { if (!stale) rlApplyStart(ev); return; }
  if (ev.type === 'STOP') { if (!stale) rlApplyStop(); return; }
  if (ev.type === 'RESTART') { if (!stale) rlClearCookies(rlOpenTab); return; }
  rlBroadcast(ev);
}

function rlEnsure() {
  if (!RL.enabled) { RL.running = false; return; }
  if (RL.running) return;
  RL.running = true;
  var id = ++RL.loopId;
  (async function () {
    while (RL.enabled && RL.loopId === id) {
      try {
        if (!RL.url) {   // v2.29.5.11: Auto-connect, abhi URL nahi — R ka announcement dhoondo (mila to relayUrl badlega => naya loop)
          await rlDiscoverP('start');
          if (RL.loopId !== id) break;
          if (!RL.url) { RL.discMiss = (RL.discMiss || 0) + 1; RL.lastErr = 'Auto-connect: ' + ((RL.disc && RL.disc.err) || 'R ka pata abhi nahi mila'); rlStatus(); await rlSleep(RL.discMiss <= 3 ? 4000 : 15000); continue; }
          RL.discMiss = 0;
        }
        if (RL.seq === null) {
          var st = await rlFetch('/state?role=' + RL.role, {}, 4000);
          RL.seq = st.seq; RL.peers = st.peers;
        }
        if (!RL.profInit) { RL.profInit = true; rlForceConClave(); rlSyncProfiles(); if (RL.role === 'W') rlWSendFull('connect'); if (RL.role === 'M') rlMNeedLoop('connect'); }
        if (!RL.peerInit) { RL.peerInit = true; try { var st0 = await rlFetch('/state?role=' + RL.role, {}, 3000); rlApplyPeerFromState(st0); } catch (e) {} }
        if (RL.lastErr || !RL.lastOk) {   // v2.29.5.25: naya URL / nakami ke baad pehle chhota /state — juda to FORAN "connected" (20 s long-poll ka intezar nahi)
          var st1 = await rlFetch('/state?role=' + RL.role, {}, 4000);
          RL.lastOk = Date.now(); RL.lastErr = ''; RL.failN = 0; RL.peers = st1.peers || RL.peers;
          try { rlApplyPeerFromState(st1); } catch (e) {}
          try { rlPxOnConnect(st1); } catch (e) {}       // v2.29.5.28: proxy list W -> R / M
          rlStatus();
        }
        var j = await rlFetch('/events?since=' + RL.seq + '&wait=20&role=' + RL.role, {}, 27000);
        RL.lastOk = Date.now(); RL.lastErr = ''; RL.failN = 0;
        if (RL.auto && rlIsWaiter(RL.role) && !rlUrlParts(RL.url) && Date.now() - (RL.discAt || 0) > 600000) rlDiscover('wifi-check');   // internet par hain => 10 min mein ek dafa dekho Wi-Fi ka seedha (tez) raasta khula hai?
        RL.seq = j.seq; RL.peers = j.peers;
        try { chrome.storage.local.set({ relaySeq: RL.seq }); } catch (e) {}
        (j.events || []).forEach(rlHandle);
      } catch (e) {
        RL.lastErr = String((e && e.message) || e);
        rlCheckCtl(false);
        RL.failN = (RL.failN || 0) + 1;
        if (RL.auto && rlIsWaiter(RL.role)) { if (RL.failN >= 1) rlDiscover('fail'); }   // v2.29.5.25: pehli nakami par hi R ka naya pata dekho   // v2.29.5.11: R ka naya pata (naya tunnel / nayi Wi-Fi IP)
        else if (RL.failN >= 4) rlAutoFind();   // v2.29.5.4: relay ka IP badla ho (router ne naya diya) => usi subnet mein dhoondo
        await rlSleep(1500);
      }
      rlStatus();
    }
    if (RL.loopId === id) RL.running = false;
  })();
}

function rlRestart() {
  RL.loopId++; RL.running = false; RL.seq = null;
  chrome.storage.local.remove('relaySeq', function () { rlLoad(function () { rlStatus(); rlEnsure(); }); });
}

// local profile start/stop => dusre mobile ko bhejo (debounced)
chrome.storage.onChanged.addListener(function (ch, area) {
  if (area !== 'local') return;
  if (ch.relayToken || ch.relayAuto || ch.relayRole || ch.relayDiscBase) { RL.discAt = 0; RL.disc = null; }   // v2.29.5.11: naya token / mode => announcement foran dobara padho
  if (ch.relayEnabled || ch.relayUrl || ch.relayRole || ch.relayToken || ch.relayAuto || ch.relayDiscBase) { rlRestart(); return; }
  if (ch.proxyList) { rlWhenLoaded(function () { if (RL.role === 'W' && RL.enabled) { clearTimeout(RL.pxTimer); RL.pxTimer = setTimeout(function () { rlWSendPx('change'); }, 1500); } }); }   // v2.29.5.28
  if (RL_M_GLOB.some(function (k) { return ch[k]; })) { rlWhenLoaded(function () { if (RL.role === 'W') { clearTimeout(RL.globTimer); RL.globTimer = setTimeout(function () { rlWSendFull('change'); }, 1500); } }); }   // v2.29.5.21
  if (ch.allProfiles) { rlWhenLoaded(function () { if (RL.role === 'W') { rlForceConClave(); clearTimeout(RL.syncTimer); RL.syncTimer = setTimeout(function () { rlSyncProfiles(); rlWSendFull('change'); }, 1500); } else if (RL.role === 'M') { rlMGuardCopy(); } else if (RL.role === 'R') { rlForceConClave(); rlScheduleVerify(); } }); }
  // v2.17: popup START hamesha citaSettings set karta hai — activeProfile wohi (same index) ho tab bhi dusre mobile ko START jaye
  var startTrig = ch.activeProfile || (ch.citaSettings && ch.citaSettings.newValue);
  if (!startTrig || RL.applyingRemote) return;
  clearTimeout(RL.startTimer);
  // v2.19: SW so raha ho to RL.enabled abhi false hota hai — pehle settings load karo (isi se "pehli dafa START nahi jata" tha)
  RL.startTimer = setTimeout(function () { rlWhenLoaded(function () {
    if (!RL.enabled || RL.applyingRemote) return;
    if (RL.role === 'M') return;        // v2.29.5.3: M ka START / STOP sirf apne mobile par (R / W par nahi jata)
    chrome.storage.local.get(['activeProfile', 'allProfiles', 'activePerson', 'citaSettings', 'doneNies', 'badNies'], function (r) {
      var ap = r.activeProfile;
      if (ap === null || ap === undefined) { rlSend({ type: 'STOP' }).catch(function () {}); return; }
      var prof = rlLightProfile((r.allProfiles || [])[ap]) || rlLightFromSettings(r.citaSettings);
      // v2.28.5: R apne khali provincia / tramite ke saath START na bheje (W ka data khali ho jata) — W se maange
      if (RL.role === 'R' && rlProfMiss(prof).length) { RL.lastEvt = 'R START nahi bheja: ' + rlProfMiss(prof).join('+') + ' khali → W se maang raha hai'; rlNeedProfile('r-start-empty'); return; }
      chrome.storage.local.get(['freshSwitch'], function (f) {
        var fresh = !!f.freshSwitch;
        if (fresh) chrome.storage.local.set({ freshSwitch: false });
        var sid = RL.role + Date.now(); RL.startId = sid;                 // v2.28.5: is START ka nishan — R missed START pehchanta hai
        try { chrome.storage.local.set({ relayStartId: sid }); } catch (e) {}
        var stEv = { type: 'START', profileIdx: ap, profile: prof, activePerson: r.activePerson, fresh: fresh, startId: sid };
        if (RL.role === 'W') { stEv.wNie = rlNieKey((r.allProfiles || [])[ap]); stEv.doneNies = r.doneNies || []; stEv.badNies = r.badNies || {}; }   // v2.29.5.4: M isi NIE se bachta hai (v2.29.5.6: + DATA ERROR wale NIE)
        rlSend(stEv).catch(function () {});
      });
    });
  }); }, 400);
});

// R mobile: main_frame network error / 429 / 5xx => W ko error signal (W aage nahi jayega), aur proxy OFF ho to tab restart
(function () {
  function rErr(d, why) {
    if (!RL.enabled || RL.role !== 'R' || d.type !== 'main_frame') return;
    rlSend({ type: 'R_ERROR', reason: why }).catch(function () {});
    // v2.29.0: laal cert-error page (net::ERR_CERT_*) ko certfix.js sambhalta hai (history/cache clear -> reload -> Advanced/Proceed) — yahan tab ko BASE_URL par mat bhejo (wo usi laal page par wapas laata)
    if (/ERR_CERT_|ERR_SSL_OBSOLETE_VERSION/i.test(String(why || ''))) return;
    if (!(typeof PX !== 'undefined' && PX.enabled) && d.tabId >= 0) {
      setTimeout(function () { try { chrome.tabs.update(d.tabId, { url: BASE_URL }); } catch (e) {} }, 3000);
    }
  }
  try {
    chrome.webRequest.onErrorOccurred.addListener(function (d) {
      var e = d.error || '';
      if (/ERR_/.test(e) && !/ERR_ABORTED/.test(e)) rErr(d, e);
    }, { urls: ['https://*.gob.es/*'] });
    chrome.webRequest.onCompleted.addListener(function (d) {
      var s = d.statusCode;
      if (s === 429 || s === 403 || s === 407 || s === 502 || s === 503 || s === 504) rErr(d, 'HTTP ' + s);
    }, { urls: ['https://*.gob.es/*'] });
  } catch (e) {}
})();

// ═══════════════════════════════════════════════════════════════════
// v2.28.9: INTERNAL SERVER ERROR (HTTP 500) => SIRF us tab ka reload. Koi restart / IP change / cookies clear / R_ERROR nahi.
//   Chrome khali body wale 500 par apna "HTTP ERROR 500" page dikhata hai jahan bot.js chalta hi nahi (429 ke hook jaisa) — isliye webRequest (main_frame, statusCode 500) se background reload karta hai.
//   Server ka apna 500 page (body mein "Internal Server Error") bot.js bhi dekhta hai, lekin asli 500 par wo sirf der se pichla sahara hai (iseReload).
//   R mobile: reload sirf tay seconds par — bot.js RL_R_SECONDS ki wahi list (ISE_R_SECONDS; t_ise.js dono ka barabar hona check karta hai); v2.29.0: R ki SEEKHI hui list ho to wo (RM_CUR, rmarks.js); office abhi (8 s) open tha to 2 s. W / akela mobile: lagatar 500 par 1s, 2s, 3s, 4s, 4s...
//   Reload tabhi jab bot chal raha ho (activeProfile) aur is dauran kisi aur ne us tab ko naya request na diya ho. 200..399 page aate hi ginti 0.
// ═══════════════════════════════════════════════════════════════════
var ISE_R_SECONDS = [1, 3, 6, 9, 12, 17, 19, 23, 28, 34, 38, 42, 46, 51, 55];
var ISE_R_LEAD_MS = 40;
var ISE_STEP_MS = 1000, ISE_MAX_MS = 4000;
var ISE_OPEN_MS = 2000, ISE_OPEN_FRESH_MS = 8000;     // v2.29.0: R ne aakhri 8 s mein office OPEN dekha tha => 500 par bhi 2 s mein reload (bot.js RL_OPEN_RELOAD_MS / RL_OPEN_FRESH_MS jaisa)
var ISE = { tabs: {}, req: {}, reloads: 0 };       // tabs[tabId] = { n, at, timer, token } ; req[tabId] = us tab ke aakhri main_frame request ka waqt
// v2.29.0: R ki SEEKHI hui tay seconds ki list (rmarks.js: RM_CUR) — na mile / kharab ho to default ISE_R_SECONDS. bot.js rMarks() ke barabar.
function iseMarks() {
  try { var a = (typeof RM_CUR !== 'undefined') ? RM_CUR : null; if (a && a.length && a.length <= 60) return a; } catch (e) {}
  return ISE_R_SECONDS;
}
function iseNextMarkMs(nowMs) {
  var M = iseMarks(), sm = nowMs % 60000, tgt = -1, i, m;
  for (i = 0; i < M.length; i++) { m = M[i] * 1000 + ISE_R_LEAD_MS; if (m > sm) { tgt = m; break; } }
  if (tgt < 0) tgt = 60000 + M[0] * 1000 + ISE_R_LEAD_MS;
  return tgt - sm;
}
function iseDelayMs(role, n, nowMs, openAt) {
  if (role === 'R') return (openAt && (nowMs - openAt) >= 0 && (nowMs - openAt) <= ISE_OPEN_FRESH_MS) ? ISE_OPEN_MS : iseNextMarkMs(nowMs);
  return Math.min(ISE_STEP_MS * n, ISE_MAX_MS);
}
// v2.29.0: "Con Cl@ve se PEHLE" ka ICP page? (Provincia / Tramite / acInfo / Entrar) — NIE page (acEntrada) aur uske baad ke pages nahi
function isePreUrl(u) {
  var m = /^https:\/\/icp\.administracionelectronica\.gob\.es(\/[^?#]*)?/i.exec(String(u || ''));
  if (!m) return false;
  return !/acEntrada|acValidarEntrada|acCitar|acOfertarCita|acVerFormulario|acVerificarCita|acConfirmar|acVerificarSMS|acValidarSMS|acOTP|verificarCodigo/i.test(m[1] || '');
}
function iseBotOn(cb) { try { chrome.storage.local.get(['activeProfile'], function (r) { var ap = r && r.activeProfile; cb(ap !== null && ap !== undefined); }); } catch (e) { cb(false); } }
function iseFire(tabId, token) {
  var t = ISE.tabs[tabId]; if (!t || t.token !== token) return;
  t.timer = null;
  if ((ISE.req[tabId] || 0) > t.at) return;           // is beech kisi aur (bot.js / R ka apna schedule) ne tab ko naya request de diya — dobara reload nahi
  iseBotOn(function (on) {
    if (!on) return;
    if ((ISE.req[tabId] || 0) > t.at) return;
    ISE.reloads++;
    try { chrome.tabs.reload(tabId, {}, function () { void chrome.runtime.lastError; }); } catch (e) {}
  });
}
(function () {
  try {
    chrome.webRequest.onBeforeRequest.addListener(function (d) {
      if (d.type === 'main_frame' && d.tabId >= 0) ISE.req[d.tabId] = Date.now();
    }, { urls: ['https://*.gob.es/*'], types: ['main_frame'] });
    chrome.webRequest.onCompleted.addListener(function (d) {
      if (d.type !== 'main_frame' || d.tabId < 0) return;
      var s = d.statusCode, tabId = d.tabId, t = ISE.tabs[tabId];
      if (s !== 500) {
        if (s >= 200 && s < 400 && t) { if (t.timer) clearTimeout(t.timer); delete ISE.tabs[tabId]; }     // theek page aa gaya — ginti 0
        return;
      }
      iseBotOn(function (on) {
        if (!on) return;
        rlWhenLoaded(function () {
          var role = RL.enabled ? RL.role : '';
          var go = function () {
            var cur = ISE.tabs[tabId] || { n: 0 };
            if (cur.timer) clearTimeout(cur.timer);
            cur.n++; cur.at = Date.now(); cur.token = Date.now() + ':' + cur.n;
            var rOpen = (role === 'R' && RL.rOpenAt && (cur.at - RL.rOpenAt) <= ISE_OPEN_FRESH_MS);
            var dl = iseDelayMs(role, cur.n, cur.at, RL.rOpenAt), tok = cur.token;
            if (rOpen) RL.rOpenAt = cur.at;                 // error ke dauran bhi "office open tha" yaad rahe — jab tak koi theek page band na bataye
            cur.timer = setTimeout(function () { iseFire(tabId, tok); }, dl);
            ISE.tabs[tabId] = cur;
            RL.lastEvt = 'HTTP 500 (Internal Server Error) #' + cur.n + ' — sirf reload ' + Math.round(dl / 100) / 10 + 's baad' + (role === 'R' ? (rOpen ? ' (office open tha — 2 s)' : ' (tay second)') : '');
          };
          // v2.29.0: Con Cl@ve se PEHLE ke ICP page par lagatar 500 (2 baar) => reload nahi, FORAN IP change + cookies clear + Provincia se restart (pxPreHit); pehla 500 => pehle jaisa sirf reload
          if (isePreUrl(d.url) && typeof pxPreHit === 'function' && typeof pxLoad === 'function') {
            pxLoad(function () {
              pxPreHit(tabId, 'ise', d.requestId, function (res) {
                if (res && res.action === 'rotate') {
                  var t0 = ISE.tabs[tabId]; if (t0 && t0.timer) clearTimeout(t0.timer); delete ISE.tabs[tabId];
                  ISE.rotations = (ISE.rotations || 0) + 1;
                  RL.lastEvt = 'HTTP 500 Con Cl@ve se pehle #' + res.n + ' — IP change + cookies clear + Provincia se restart';
                  return;
                }
                go();
              });
            });
            return;
          }
          go();
        });
      });
    }, { urls: ['https://*.gob.es/*'] });
    chrome.tabs.onRemoved.addListener(function (id) { var t = ISE.tabs[id]; if (t && t.timer) clearTimeout(t.timer); delete ISE.tabs[id]; delete ISE.req[id]; });
  } catch (e) {}
})();

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  if (!msg || typeof msg.type !== 'string' || msg.type.indexOf('RELAY_') !== 0) return;
  if (msg.type === 'RELAY_OPEN_TAB') {   // v2.24: popup START => R tab khulta hai (v2.28.4: naya START nishan bhi; v2.28.9: CD_RESET ab bot.js nahi sunta — harmless)
    var _openNow = function () { try { rlBroadcast({ type: 'CD_RESET' }); } catch (e) {} rlOpenTab(); };
    try { chrome.storage.local.set({ relayStartAt: 'L' + Date.now() }, _openNow); } catch (e) { _openNow(); }
    reply({ ok: true }); return;
  }
  if (msg.type === 'RELAY_PROFILE_CHECK') {   // v2.28.5: R ka page Provincia / Tramite par khali config dekhe => yahan; storage mein data ho to tab reload, warna W se maango
    rlWhenLoaded(function () {
      if (!RL.enabled || RL.role !== 'R') { reply({ state: 'off' }); return; }
      rlProfCheck(function (c) {
        if (!c.run) { reply({ state: 'not_running' }); return; }
        var why = String(msg.why || '').slice(0, 30);
        if (c.ok) {                                                    // storage mein data hai, page ka config purana — tab reload (bar bar nahi: 2 baar), phir bhi khali to W se maango
          rlNeedRef(function (nd, now) {
            if (nd.reloads < 2) { nd.reloads++; nd.touch = now; RL.lastEvt = 'R page khali tha, storage mein data hai — tab reload'; reply({ state: 'stale', action: 'reload' }); setTimeout(rlNavTabs, 800); return; }
            rlNeedProfile('page-' + why + '-storage-ok', function (x) { x = x || {}; x.storageOk = true; reply(x); });
          });
          return;
        }
        rlNeedProfile('page-' + why, function (x) { x = x || {}; x.miss = c.miss; reply(x); });
      });
    });
    return true;
  }
  if (msg.type === 'RELAY_PING') { if (!RL.url) rlLoad(rlEnsure); else rlEnsure(); reply({ ok: true }); return; }
  if (msg.type === 'RELAY_M_CHECK') { rlWhenLoaded(function () { if (RL.enabled && RL.role === 'M') rlMNeedLoop('popup'); if (RL.enabled && RL.role === 'W') rlWSendFull('popup'); }); reply({ ok: true }); return; }
  if (msg.type === 'RELAY_M_PULL') { rlLoad(function () { rlMPull(function (res) { reply(res); }); }); return true; }
  if (msg.type === 'RELAY_SCAN') {
    rlWhenLoaded(function () {
      if (RL.auto && rlIsWaiter(RL.role)) {   // v2.29.5.11: pehle R ka announcement, na mile to purana Wi-Fi scan
        RL.discAt = 0;
        rlDiscover('button', function (d) { if (d && d.ok) reply({ ok: true, url: d.url, changed: d.changed, via: d.via }); else rlFindRelay(true, function (res) { if (!res.ok && d && d.err) res.error = 'Auto: ' + d.err + ' • Wi-Fi scan: ' + (res.error || ''); reply(res); }); });
      } else rlFindRelay(true, function (res) { reply(res); });
    });
    return true;
  }
  if (msg.type === 'RELAY_APPLY') { rlRestart(); reply({ ok: true }); return; }
  if (msg.type === 'RELAY_SEND') {
    rlSend(msg.ev).then(function () { reply({ ok: true }); }).catch(function (e) { reply({ ok: false, error: String(e && e.message) }); });
    return true;
  }
  if (msg.type === 'RELAY_STATE') {
    if (!RL.enabled) { reply(null); return; }
    rlFetch('/state?role=' + RL.role, {}, 2500).then(reply).catch(function () { reply(null); });
    return true;
  }
  if (msg.type === 'RELAY_R_USE') {
    try { reply(typeof pxRCountUse === 'function' ? pxRCountUse() : null); } catch (e) { reply(null); }
    return;
  }
  if (msg.type === 'RELAY_TEST') {
    rlLoad(function () {
      if (!RL.url) { reply({ ok: false, error: 'URL khali hai' }); return; }
      rlFetch('/ping?role=' + (RL.role || ''), {}, 4000).then(function (j) { reply({ ok: true, peers: j.peers }); })
        .catch(function (e) {
          var msg = String(e && e.message);
          // v2.29.1: net error listener thoda baad fire hota hai — 200 ms ruk kar asli sabab aur proxy-control saath bhejo
          setTimeout(function () { rlCheckCtl(true, function () { reply({ ok: false, error: msg, net: (Date.now() - RL.netErrAt < 6000) ? RL.netErr : '', url: RL.url, ctl: RL.ctl }); }); }, 200);
        });
    });
    return true;
  }
});

// SW dobara jaag jaye to loop wapas chalu (alarm watchdog)
try {
  chrome.alarms.create('relay-watch', { periodInMinutes: 0.5 });
  chrome.alarms.onAlarm.addListener(function (a) { if (a.name === 'relay-watch') { if (!RL.url) rlLoad(rlEnsure); else rlEnsure(); try { rlRefreshPeer(function () { try { pxPublishLedger(); } catch (e) {} }); } catch (e) {} } });
} catch (e) {}

rlLoad(rlEnsure);


// ═══════════════════════════════════════════════════════════════════════════════
// v2.29.5.4: W → M POORA PROFILE DATA + M ka AUTO START (alag NIE, same provincia / tramite)
//   - W master hai: W ke sab profiles (wahi number, wahi naam, NIE / naam / tel / email / dates / office / Con Cl@ve option sab) relay se M par copy.
//     Sirf certificate text M ka apna rehta hai (M par bhara ho to); khali ho to W wala.
//   - M: relay judte hi aur popup khulte hi check — W se data aaya? Nahi to har 8 s "M_NEED_DATA" (W foran W_FULL bhejta hai). Mil jaye to "M_DATA_OK".
//   - W / R par START => M par USI provincia + tramite wala profile jiska NIE W se ALAG ho (aur done list mein na ho) — W wale number ke baad wala pehla.
//     M pehle se aisa profile chala raha ho to restart nahi. Aisa profile na ho => M nahi chalta (popup mein wajah).
//   - W / R STOP => M bhi band. M ka apna START / STOP bahar nahi jata.
//   - M ki booking ho jaye => M_DONE (W ki done list mein bhi), agla profile sirf same provincia / tramite + W ke NIE ke ilawa.
// ═══════════════════════════════════════════════════════════════════════════════
RL.mNeedTimer = null; RL.mNeedSince = 0; RL.mGotAt = 0; RL.mPendingStart = null; RL.mApplyingAt = 0; RL.mGuardTimer = null; RL.wFullHash = '';
function rlHash(str) { var h = 5381; for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + '.' + str.length; }
function rlNorm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
function rlNieKey(p) { return String((p && p.nie) || '').toUpperCase().replace(/\s+/g, '').trim(); }
function rlUpList(a) { return (Array.isArray(a) ? a : []).map(function (x) { return String(x || '').toUpperCase().replace(/\s+/g, '').trim(); }).filter(Boolean); }
function rlMStatus(txt, extra) { try { var o = { txt: txt, at: Date.now() }; if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; }); chrome.storage.local.set({ relayMStart: o }); } catch (e) {} }

// ── W ──
// v2.29.5.21: profiles ke saath W ki "global" settings bhi M ko — M date page par atakta tha / confirm nahi karta tha kyunke
//   ye settings (Auto-Confirmar, subah/dopahar/shaam ka filter, Oficina auto-reload, Telegram) M par alag / band thin.
var RL_M_GLOB = ['autoConfirmCitaEnabled', 'timeMorningEnabled', 'timeEveningEnabled', 'timeNightEnabled', 'ofAutoReloadEnabled', 'tgEnabled', 'tgToken', 'tgChatId'];
function rlWSendFull(why) {
  if (!RL.enabled || RL.role !== 'W') return;
  chrome.storage.local.get(['allProfiles', 'activeProfile', 'doneNies', 'badNies'].concat(RL_M_GLOB), function (r) {
    var list = r.allProfiles || [];
    var glob = {}; RL_M_GLOB.forEach(function (k) { if (r[k] !== undefined) glob[k] = r[k]; });
    var h = rlHash(JSON.stringify(list) + JSON.stringify(glob));
    if (why === 'change' && h === RL.wFullHash) return;          // kuch badla hi nahi
    RL.wFullHash = h;
    var ap = r.activeProfile;
    rlSend({ type: 'W_FULL', list: list, glob: glob, hash: h, n: list.filter(Boolean).length, doneNies: r.doneNies || [], badNies: r.badNies || {},
             wActive: (typeof ap === 'number') ? ap : null, wNie: (typeof ap === 'number') ? rlNieKey(list[ap]) : '', why: why || '' }).catch(function () {});
  });
}
function rlWFromM(ev) {
  if (typeof ev.age === 'number' && ev.age > 60000) return;     // purana
  if (ev.type === 'M_NEED_DATA') { RL.lastEvt = 'M ne data maanga (try ' + (ev.n || 1) + ') → W_FULL bheja'; rlWSendFull('m-need'); return; }
  if (ev.type === 'M_DATA_OK') { chrome.storage.local.set({ relayMAck: { hash: ev.hash, n: ev.n, at: Date.now(), same: ev.hash === RL.wFullHash } }); return; }
  if (ev.type === 'M_ACTIVE') { chrome.storage.local.set({ relayMActiveNie: String(ev.nie || ''), relayMActiveIdx: (typeof ev.idx === 'number') ? ev.idx : null }); return; }
  if (ev.type === 'M_BAD') { rlAddBad(ev.nie, ev.until); return; }       // v2.29.5.6: M par is NIE ka DATA ERROR
  if (ev.type === 'M_DONE') {
    var n = String(ev.nie || '').toUpperCase().trim(); if (!n) return;
    chrome.storage.local.get(['doneNies'], function (r) { var d = r.doneNies || []; if (d.indexOf(n) < 0) { d.push(n); chrome.storage.local.set({ doneNies: d }); } });
  }
}

// ── M ──
function rlMCopyOf(wList, mine) {
  return (wList || []).map(function (p, i) {
    if (!p) return null;
    var q = JSON.parse(JSON.stringify(p));
    var m = (mine || [])[i];
    if (m && String(m.certText || '').trim()) q.certText = m.certText;      // certificate text M ka apna
    q.acceso = 'CON_CLAVE'; if (!q.ccmode) q.ccmode = 'PIN';
    return q;
  });
}
function rlMApplyFull(ev, src) {
  src = src || 'evt';
  if (RL.role !== 'M' || !ev || !Array.isArray(ev.list)) return;
  chrome.storage.local.get(['allProfiles', 'doneNies'], function (r) {
    var out = rlMCopyOf(ev.list, r.allProfiles || []);
    var done = rlUpList(r.doneNies); rlUpList(ev.doneNies).forEach(function (x) { if (done.indexOf(x) < 0) done.push(x); });
    RL.mApplyingAt = Date.now(); RL.mGotAt = Date.now();
    clearTimeout(RL.mNeedTimer); RL.mNeedTimer = null;
    var info = { hash: ev.hash, n: ev.n, at: Date.now(), wAt: Date.now() - (ev.age || 0) };
    var set = { allProfiles: out, relayMWList: ev.list, relayMData: info, relayMNeed: null, doneNies: done };
    if (ev.glob && typeof ev.glob === 'object') RL_M_GLOB.forEach(function (k) {       // v2.29.5.21: W ki settings M par bhi (Telegram sirf jab W par bhara ho)
      if (!(k in ev.glob)) return;
      if ((k === 'tgToken' || k === 'tgChatId') && !String(ev.glob[k] || '').trim()) return;
      set[k] = ev.glob[k];
    });
    if (typeof ev.wNie === 'string') set.relayWActiveNie = ev.wNie;
    if (ev.badNies) rlAddBadMap(ev.badNies);
    chrome.storage.local.set(set, function () {
      RL.lastEvt = 'W se data mila: ' + (ev.n || 0) + ' profile';
      rlSend({ type: 'M_DATA_OK', hash: ev.hash, n: ev.n }).catch(function () {});
      if (RL.mPullCb && (src === 'evt' || src === 'pull-cache')) { var cb = RL.mPullCb; RL.mPullCb = null; clearTimeout(RL.mPullTimer); cb(rlMPullResult(ev, src)); }
      if (RL.mPendingStart) { var st = RL.mPendingStart; RL.mPendingStart = null; rlMApplyStart(st); }
    });
  });
}
// M ka data W se check / maango — har 8 s jab tak taaza W_FULL na mil jaye
function rlMNeedLoop(why) {
  if (!RL.enabled || RL.role !== 'M') return;
  RL.mNeedSince = Date.now();
  if (RL.mNeedTimer) return;
  var tries = 0;
  var tick = function () {
    RL.mNeedTimer = null;
    if (!RL.enabled || RL.role !== 'M') return;
    if (RL.mGotAt > RL.mNeedSince) return;                         // is check ke baad W ka data aa gaya
    var gap = Date.now() - (RL.mLastNeedAt || 0);
    if (gap < 3000) { RL.mNeedTimer = setTimeout(tick, 3000 - gap); return; }   // kabhi bhi 3 s se jaldi dobara nahi
    RL.mLastNeedAt = Date.now();
    tries++;
    chrome.storage.local.set({ relayMNeed: { tries: tries, at: Date.now(), why: why || '' } });
    // relay ke paas W ka aakhri data pehle se ho to wo bhi le lo (W abhi offline ho tab bhi) — magar maangna jaari (taaza data)
    rlFetch('/state?role=M', {}, 3000).then(function (st) {
      var f = st && st.last && st.last.W_FULL;
      chrome.storage.local.get(['relayMData'], function (r) { if (f && f.hash && (!r.relayMData || r.relayMData.hash !== f.hash)) rlMApplyFull(f, 'state'); });
    }).catch(function () {});
    rlSend({ type: 'M_NEED_DATA', n: tries, why: why || '' }).catch(function () {});
    RL.mNeedTimer = setTimeout(tick, 8000);
  };
  tick();
}
// M par popup / kuch aur profiles badal de => W wali copy wapas (W master) — certificate text M ka rehta hai
function rlMGuardCopy() {
  if (!RL.enabled || RL.role !== 'M') return;
  if (Date.now() - RL.mApplyingAt < 2500) return;
  clearTimeout(RL.mGuardTimer);
  RL.mGuardTimer = setTimeout(function () {
    chrome.storage.local.get(['allProfiles', 'relayMWList'], function (r) {
      if (!Array.isArray(r.relayMWList)) { rlForceConClave(); return; }
      var want = rlMCopyOf(r.relayMWList, r.allProfiles || []);
      if (JSON.stringify(want) === JSON.stringify(r.allProfiles || [])) return;
      RL.mApplyingAt = Date.now();
      RL.lastEvt = 'M par profile badla tha — W wala data wapas (W master)';
      chrome.storage.local.set({ allProfiles: want });
    });
  }, 1500);
}
function rlSettingsOf(d) {
  return { pi: d.pi, profileName: d.name, provinciaText: d.provinciaText, tramiteText: d.tramiteText, oficina: d.oficina, oficina2: d.oficina2,
    acceso: 'CON_CLAVE', conClaveMode: d.ccmode || 'PIN', captchaKey: d.captchaKey, certText: d.certText, nie: d.nie, nombre: d.nombre,
    apellido1: d.ap1, apellido2: d.ap2, fechaNacimiento: d.fnac, pais: d.pais, telefono: d.tel, email: d.email, s4_start: d.s4s, s4_end: d.s4e,
    c4_start: d.c4s, c4_end: d.c4e, f_nie: d.nie, f_tel: d.tel, f_email: d.email, f_acceso: 'CON_CLAVE', f_conClaveMode: d.ccmode || 'PIN', certName: d.certText,
    delayDateRange: d.delayDate, telPasteMs: d.telPasteMs, telRemoveMs: d.telRemoveMs, telRetypeMs: d.telRetypeMs, emailPasteMs: d.emailPasteMs, step8SigMs: d.step8SigMs,
    delayNieSpeed: d.delayNieSpeed, delayNieAfter: d.delayNieAfter };
}
// W / R ne START kiya => M apna profile chune: same provincia + tramite, NIE W se alag, done nahi
function rlMApplyStart(ev) {
  if (RL.role !== 'M') return;
  if (ev.badNies) rlAddBadMap(ev.badNies);
  chrome.storage.local.get(['allProfiles', 'activeProfile', 'doneNies', 'relayMData', 'dataPark', 'dataUse', 'badNies'], function (r) {
    var all = r.allProfiles || [];
    var mPark = r.dataPark || {}, mUse = r.dataUse || {}, mDay = (typeof dkDay === 'function') ? dkDay() : '', mLim = (typeof DK_LIMIT === 'number') ? DK_LIMIT : 5;
    // v2.29.5.6: M par DATA ERROR (04:00 AM tak band) ya aaj 5/5 try wala profile nahi chunna
    var mBad = Object.assign({}, r.badNies || {}, ev.badNies || {});
    var mBlocked = function (i) { if (mPark[i] && Number(mPark[i]) > Date.now()) return true; var u = mUse[i]; if (u && mDay && u.d === mDay && u.n >= mLim) return true; var bn = rlNieKey(all[i]); return !!(bn && mBad[bn] && Number(mBad[bn]) > Date.now()); };
    if (!r.relayMData) {
      RL.mPendingStart = ev; rlMStatus('⏳ ' + ev.from + ' START hua — M ke paas W ka data abhi nahi, pehle maang raha hai...'); rlMNeedLoop('start'); return;
    }
    if (!all.some(Boolean)) { rlMStatus('⚠️ W ke data mein koi profile nahi — W par profiles bhar ke Save karo'); return; }   // dobara maangne ka loop nahi
    var gi = (typeof ev.profileIdx === 'number') ? ev.profileIdx : -1;
    var wp = ev.profile || {}, wRow = gi >= 0 ? all[gi] : null;
    var prov = rlNorm(wp.provinciaText || (wRow && wRow.provinciaText)), tram = rlNorm(wp.tramiteText || (wRow && wRow.tramiteText));
    var wNie = String(ev.wNie || rlNieKey(wRow) || '').toUpperCase().trim();
    var done = rlUpList(r.doneNies); rlUpList(ev.doneNies).forEach(function (x) { if (done.indexOf(x) < 0) done.push(x); });
    var ok = function (p, i) { var n = rlNieKey(p); return !!p && !!n && n !== wNie && done.indexOf(n) < 0 && !mBlocked(i) && rlNorm(p.provinciaText) === prov && rlNorm(p.tramiteText) === tram; };
    var cur = (typeof r.activeProfile === 'number') ? all[r.activeProfile] : null;
    chrome.storage.local.set({ relayWActiveNie: wNie, doneNies: done });
    if (!prov || !tram) { rlMStatus('⚠️ ' + ev.from + ' ke START mein provincia / tramite khali — M nahi chala'); return; }
    if (cur && ok(cur, r.activeProfile)) {
      RL.lastEvt = ev.from + ' START → M pehle se #' + (r.activeProfile + 1) + ' (' + rlNieKey(cur) + ') chala raha hai — wahi';
      rlMStatus('▶ M: #' + (r.activeProfile + 1) + ' ' + (cur.name || '') + ' (' + rlNieKey(cur) + ') — W: ' + wNie + ' (same provincia / tramite, restart nahi)', { idx: r.activeProfile });
      return;
    }
    var pick = -1;
    for (var s2 = 1; s2 <= all.length; s2++) { var i = ((gi >= 0 ? gi : -1) + s2 + all.length) % all.length; if (ok(all[i], i)) { pick = i; break; } }
    if (pick < 0) {
      rlMStatus('⚠️ M: "' + (wp.provinciaText || '') + ' / ' + String(wp.tramiteText || '').slice(0, 40) + '" mein W (' + wNie + ') ke ilawa koi NIE wala profile nahi (ya sab done / DATA ERROR / 5/5) — M band; W doosri provincia start kare to M khud');
      RL.lastEvt = ev.from + ' START → M ke liye alag NIE wala profile nahi';
      if (cur) rlApplyStop();      // M ka purana profile (alag provincia / tramite ya W wala NIE) band — R ab W wale office ke liye reload kar raha hai
      rlSend({ type: 'M_ACTIVE', idx: null, nie: '' }).catch(function () {});
      return;
    }
    var p = all[pick];
    var set = { activeProfile: pick, activePerson: Math.floor(pick / 8), botStopped: false, botStoppedOficina: '', citaSettings: rlSettingsOf(p),
                relayStartAt: (ev.seq && ev.ts) ? ('S' + ev.seq + ':' + ev.ts) : ('M' + Date.now()) };
    RL.lastEvt = ev.from + ' START (' + wNie + ') → M #' + (pick + 1) + ' ' + (p.name || '') + ' (' + rlNieKey(p) + ')';
    rlMStatus('▶ M: #' + (pick + 1) + ' ' + (p.name || '') + ' (' + rlNieKey(p) + ') — W: ' + wNie + ' — same provincia / tramite', { idx: pick });
    var go = function () {
      rlHoldRemote(5000);
      chrome.storage.local.set(set, function () {
        rlHoldRemote(900); rlOpenTab();
        rlSend({ type: 'M_ACTIVE', idx: pick, nie: rlNieKey(p) }).catch(function () {});
      });
    };
    if (ev.fresh) rlClearCookies(go); else go();
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// v2.29.5.4: RELAY KHUD DHOONDO — "Failed to fetch" jab Termux mobile ka IP badal jaye (PTCL / koi bhi router Wi-Fi dobara judne par naya IP de deta hai)
//   4 lagatar fail => saved URL wale subnet (192.168.1.x) ke 254 address par /ping (24 ek saath, 1.2 s timeout). Relay mila => URL khud badal deta hai.
//   Popup "🔍 Relay dhoondo" => pehle saved subnet, phir aam subnet (192.168.1 / 0 / 10 / 18 / 100 / 43, 10.0.0).
// ═══════════════════════════════════════════════════════════════════════════════
RL.scanBusy = false; RL.lastScanAt = 0;
var RL_SCAN_COMMON = ['192.168.1', '192.168.0', '192.168.10', '192.168.18', '192.168.100', '192.168.43', '10.0.0'];
function rlUrlParts(u) {
  var m = /^https?:\/\/(\d+)\.(\d+)\.(\d+)\.(\d+)(?::(\d+))?/i.exec(String(u || ''));
  if (!m) return null;
  return { base: m[1] + '.' + m[2] + '.' + m[3], host: m[1] + '.' + m[2] + '.' + m[3] + '.' + m[4], port: m[5] || '80', loop: m[1] === '127' };
}
function rlProbe(url, ms) {
  var ctl = new AbortController(), t = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms);
  var h = {}; if (RL.token) h['X-Token'] = RL.token;
  return fetch(url + '/ping?role=' + (RL.role || '') + (RL.token ? '&t=' + encodeURIComponent(RL.token) : ''), { headers: h, cache: 'no-store', credentials: 'omit', signal: ctl.signal })
    .then(function (r) { clearTimeout(t); if (r.status === 401) return { url: url, token: false }; return r.json().then(function (j) { return (j && j.ok === true && j.peers) ? { url: url, token: true } : null; }); })
    .catch(function () { clearTimeout(t); return null; });
}
function rlScanBase(base, port, skipHost) {
  var hosts = []; for (var i = 1; i <= 254; i++) { var h = base + '.' + i; if (h !== skipHost) hosts.push(h); }
  var found = null, idx = 0;
  return new Promise(function (res) {
    var active = 0;
    var next = function () {
      if (found) { if (active === 0) res(found); return; }
      if (idx >= hosts.length) { if (active === 0) res(null); return; }
      var h = hosts[idx++]; active++;
      rlProbe('http://' + h + ':' + port, 1200).then(function (x) { active--; if (x && !found) found = x; next(); });
    };
    for (var k = 0; k < 24; k++) next();
  });
}
function rlFindRelay(manual, done) {
  if (RL.scanBusy) { done && done({ ok: false, busy: true }); return; }
  var pp = rlUrlParts(RL.url), port = pp ? pp.port : '8787';
  var bases = [];
  if (pp && !pp.loop) bases.push(pp.base);
  if (manual) RL_SCAN_COMMON.forEach(function (b) { if (bases.indexOf(b) < 0) bases.push(b); });
  if (!bases.length) { done && done({ ok: false, error: 'URL 127.0.0.1 hai (sirf Termux wala mobile) — dhoondne ke liye subnet nahi' }); return; }
  RL.scanBusy = true; RL.lastScanAt = Date.now();
  chrome.storage.local.set({ relayScan: { busy: true, at: Date.now(), bases: bases } });
  (async function () {
    var res = null;
    for (var b = 0; b < bases.length && !res; b++) {
      chrome.storage.local.set({ relayScan: { busy: true, at: Date.now(), base: bases[b] + '.x', i: b + 1, of: bases.length } });
      res = await rlScanBase(bases[b], port, '');
    }
    RL.scanBusy = false;
    if (res && res.token) {
      var cur = String(RL.url || '').replace(/\/+$/, '');
      chrome.storage.local.set({ relayScan: { busy: false, at: Date.now(), found: res.url, changed: res.url !== cur } });
      if (res.url !== cur) chrome.storage.local.set({ relayUrl: res.url });       // rlRestart khud chalega
      done && done({ ok: true, url: res.url, changed: res.url !== cur });
    } else if (res && !res.token) {
      chrome.storage.local.set({ relayScan: { busy: false, at: Date.now(), found: res.url, tokenBad: true } });
      done && done({ ok: false, url: res.url, error: 'relay mila magar TOKEN galat' });
    } else {
      chrome.storage.local.set({ relayScan: { busy: false, at: Date.now(), none: true, bases: bases } });
      done && done({ ok: false, error: 'relay nahi mila (' + bases.map(function (x) { return x + '.x'; }).join(', ') + ')' });
    }
  })();
}
function rlAutoFind() {
  if (RL.scanBusy || Date.now() - RL.lastScanAt < 120000) return;     // 2 minute mein ek dafa
  var pp = rlUrlParts(RL.url); if (!pp || pp.loop) return;
  RL.lastEvt = 'relay ' + pp.host + ' par nahi mil raha — ' + pp.base + '.x mein dhoond raha hai...';
  rlFindRelay(false, function (r) { if (r && r.ok && r.changed) RL.lastEvt = 'relay naye IP par mila: ' + r.url; });
}

// ═══════════════════════════════════════════════════════════════════════════════
// v2.29.5.5: M panel ka "📥 W ka data lo" button — dabate hi W se TAAZA poora data (sab persons: Fahad / Tayyab / Adnan / Waqar, wahi number + naam).
//   W 10 s mein jawab na de (offline) => relay ke paas W ki aakhri copy ho to wo (waqt ke saath batata hai), warna wajah.
// ═══════════════════════════════════════════════════════════════════════════════
function rlMPullResult(ev, src) {
  var per = [0, 0, 0, 0];
  (ev.list || []).forEach(function (p, i) { if (p && (String(p.nie || '').trim() || String(p.provinciaText || '').trim())) { var k = Math.floor(i / 8); if (k < 4) per[k]++; } });
  return { ok: true, n: ev.n || 0, per: per, cached: src === 'pull-cache', wAgeMs: (typeof ev.age === 'number') ? ev.age : 0 };
}
function rlMPull(done) {
  if (!RL.enabled || RL.role !== 'M') { done({ ok: false, error: 'Pehle relay ON aur role "M" Save karo' }); return; }
  if (RL.mPullCb) { var old = RL.mPullCb; RL.mPullCb = null; try { old({ ok: false, error: 'naya button press' }); } catch (e) {} }
  RL.mPullCb = done; RL.mPullAt = Date.now();
  rlEnsure();
  rlSend({ type: 'M_NEED_DATA', n: 1, why: 'button', pull: true }).then(function (j) {
    if (!j) throw new Error('relay jawab nahi');
  }).catch(function (e) {
    if (!RL.mPullCb) return; var cb = RL.mPullCb; RL.mPullCb = null; clearTimeout(RL.mPullTimer);
    cb({ ok: false, error: 'relay tak nahi pahuncha (' + String((e && e.message) || e) + ') — popup mein "🔍 Relay dhoondo" / Test dabao' });
  });
  clearTimeout(RL.mPullTimer);
  RL.mPullTimer = setTimeout(function () {
    if (!RL.mPullCb) return;
    rlFetch('/state?role=M', {}, 3000).then(function (st) {
      var f = st && st.last && st.last.W_FULL, w = st && st.peers ? st.peers.W : null;
      if (!RL.mPullCb) return;
      if (f && Array.isArray(f.list)) { rlMApplyFull(f, 'pull-cache'); return; }
      var cb = RL.mPullCb; RL.mPullCb = null;
      cb({ ok: false, error: (w === null || w === undefined || w > 45000) ? 'W relay se juda nahi (W par relay ON / role W / Save?)' : 'W ne 10 s mein data nahi bheja (W par naya version?)' });
    }).catch(function (e) { if (!RL.mPullCb) return; var cb = RL.mPullCb; RL.mPullCb = null; cb({ ok: false, error: 'relay se rabta nahi: ' + String((e && e.message) || e) }); });
  }, 10000);
}

// v2.29.5.6: DATA ERROR wale NIE (W ya M par) — dono mobile ki "badNies" list { NIE: until(ms) }
function rlAddBadMap(m) {
  if (!m) return;
  chrome.storage.local.get(['badNies'], function (r) {
    var b = r.badNies || {}, now = Date.now(), ch = false;
    Object.keys(m).forEach(function (k) { var n = String(k || '').toUpperCase().trim(), u = Number(m[k]) || 0; if (n && u > now && !(Number(b[n]) >= u)) { b[n] = u; ch = true; } });
    if (ch) chrome.storage.local.set({ badNies: b });
  });
}
function rlAddBad(nie, until) { var o = {}; o[String(nie || '').toUpperCase().trim()] = until; rlAddBadMap(o); }

// ═══════════════════════════════════════════════════════════════════════════════
// v2.29.5.11: AUTO-CONNECT — R ka relay_net.py har naya pata (internet tunnel + Wi-Fi IP) ntfy.sh par announce karta hai
//   (topic = token se bana khufiya naam, HMAC-SHA256 sign). W / M yahan se padh ke dono raaste aazmate hain: Wi-Fi seedha chale to wo, warna internet.
//   Fail par khud dobara (naya tunnel / nayi IP) — URL kabhi haath se nahi badalna.
// ═══════════════════════════════════════════════════════════════════════════════
var RL_DISC_BASE = 'https://ntfy.sh';
function rlHex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
async function rlDiscTopic(token) {
  var h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('citabot-relay:' + token));
  return 'cb' + rlHex(h).slice(0, 24);
}
async function rlDiscSig(token, a) {
  var k = await crypto.subtle.importKey('raw', new TextEncoder().encode(token), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  var msg = String(a.tun || '') + '|' + (Array.isArray(a.lan) ? a.lan.join(',') : '') + '|' + parseInt(a.port, 10) + '|' + Math.floor(a.ts);   // relay_net.py sign() jaisa
  return rlHex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)));
}
async function rlDiscFetch() {
  if (!RL.token || RL.token.length < 8) throw new Error('Auto-connect ke liye Token chahiye (kam az kam 8 akshar, R wala hi)');
  var topic = await rlDiscTopic(RL.token);
  var ctl = new AbortController(), t = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 10000);
  var r;
  try { r = await fetch(RL_DISC_BASE + '/' + topic + '/json?poll=1&since=12h', { cache: 'no-store', credentials: 'omit', signal: ctl.signal }); }
  catch (e) { clearTimeout(t); throw new Error('announcement server (ntfy.sh) tak nahi pahuncha — is mobile ka internet?'); }
  clearTimeout(t);
  if (!r.ok) throw new Error('announcement server HTTP ' + r.status);
  var lines = String(await r.text()).split('\n'), best = null;
  for (var i = 0; i < lines.length; i++) {
    var m; try { m = JSON.parse(lines[i]); } catch (e) { continue; }
    if (!m || m.event !== 'message' || !m.message) continue;
    var a; try { a = JSON.parse(m.message); } catch (e) { continue; }
    if (!a || a.v !== 1 || typeof a.ts !== 'number' || !a.sig) continue;
    if (a.tun && !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(a.tun)) continue;
    if (!Array.isArray(a.lan) || a.lan.some(function (x) { return !/^\d{1,3}(\.\d{1,3}){3}$/.test(String(x)); })) continue;
    if (!(parseInt(a.port, 10) > 0)) continue;
    var sig = await rlDiscSig(RL.token, a);
    if (sig !== String(a.sig)) continue;                    // galat token / kisi aur ka message
    if (!best || a.ts > best.ts) best = a;
  }
  if (!best) throw new Error('R ka announcement nahi mila — R par "bash start_relay_net.sh 8787 TOKEN" chal raha hai? Token teeno par WAHI?');
  return best;
}
function rlDiscoverP(why) { return new Promise(function (res) { rlDiscover(why, res); }); }
function rlDiscover(why, done) {
  var cb = function (x) { try { done && done(x); } catch (e) {} };
  if (RL.discBusy) { (RL.discQ = RL.discQ || []).push(cb); return; }
  if (why !== 'button' && why !== 'start' && Date.now() - (RL.discAt || 0) < 4000) { cb(RL.disc || null); return; }   // v2.29.5.25: 4 s mein ek dafa (pehle 15 s) — naya tunnel ~10 s mein
  RL.discBusy = true; RL.discAt = Date.now();
  var fin = function (d) {
    RL.disc = d; RL.discBusy = false; rlStatus();
    cb(d); var q = RL.discQ || []; RL.discQ = []; q.forEach(function (f) { f(d); });
  };
  (async function () {
    try {
      var a = await rlDiscFetch();
      var lan = a.lan.map(function (ip) { return 'http://' + ip + ':' + parseInt(a.port, 10); });
      var cands = lan.concat(a.tun ? [a.tun] : []);
      var res = await Promise.all(cands.map(function (u) { return rlProbe(u, u.indexOf('https://') === 0 ? 6000 : 3000); }));
      var pick = '', via = '', tokenBad = false;
      for (var i = 0; i < cands.length; i++) { if (res[i] && res[i].token) { pick = cands[i]; via = i < lan.length ? 'wifi' : 'internet'; break; } if (res[i] && !res[i].token) tokenBad = true; }
      if (!pick && tokenBad) { fin({ ok: false, at: Date.now(), err: 'relay mila magar TOKEN galat', age: Date.now() - a.ts }); return; }
      if (!pick && a.tun) { pick = a.tun; via = 'internet?'; }     // naya tunnel kabhi 10-30 s baad zinda hota hai — phir bhi wahi lo
      if (!pick) { fin({ ok: false, at: Date.now(), err: 'R ki Wi-Fi IP par raasta nahi aur tunnel abhi nahi bana (R ka internet?)', age: Date.now() - a.ts }); return; }
      var cur = String(RL.url || '').replace(/\/+$/, ''), changed = pick !== cur;
      fin({ ok: true, at: Date.now(), url: pick, via: via, changed: changed, age: Date.now() - a.ts, why: why });
      if (changed) { RL.lastEvt = 'Auto-connect: ' + (via === 'wifi' ? 'Wi-Fi seedha' : 'internet') + ' ' + pick; chrome.storage.local.set({ relayUrl: pick }); }   // rlRestart khud
    } catch (e) {
      fin({ ok: false, at: Date.now(), err: String((e && e.message) || e) });
    }
  })();
}


// ═══════════════════════════════════════════════════════════════════════════
// v2.29.5.28: W ke popup mein nayi proxy add ki => R aur M ki list mein bhi khud jud jati hai.
//   W: proxyList badalte hi (1.5 s baad) W_PROXY bhejta hai; relay judte waqt bhi ek dafa (taake band R / M baad mein bhi le lein).
//   R / M: W ki har line jo apni list mein nahi (host:port:user) => aakhir mein jod do; wahi proxy naye password ke saath => password badal do.
//   Hatana sync NAHI hota (R / M ki apni proxies W se hatane par nahi hat-ti) — sirf jodna / password.
// ═══════════════════════════════════════════════════════════════════════════
function rlPxKey(line) {
  var p = String(line || '').trim().split(':');
  if (p.length < 2 || !p[0] || !/^\d+$/.test(p[1])) return '';
  return (p[0] + ':' + p[1] + ':' + (p[2] || '')).toLowerCase();
}
function rlPxHash(t) { var h = 0; t = String(t || ''); for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return String(h); }
function rlWSendPx(why) {
  if (RL.role !== 'W') return;
  chrome.storage.local.get(['proxyList'], function (r) {
    var list = String((r && r.proxyList) || '').split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return rlPxKey(x); }).join('\n');
    if (!list) return;
    var h = rlPxHash(list);
    if (why === 'connect' && RL.pxSentHash === h && Date.now() - (RL.pxSentAt || 0) < 10 * 60000) return;
    RL.pxSentHash = h; RL.pxSentAt = Date.now();
    rlSend({ type: 'W_PROXY', list: list, hash: h, n: list.split('\n').length }).then(function () {
      RL.lastEvt = 'proxy list (' + list.split('\n').length + ') R + M ko bheji (' + why + ')'; rlStatus();
    }, function () {});
  });
}
function rlApplyWPx(ev, src) {
  if (!ev || typeof ev.list !== 'string' || RL.role === 'W') return;
  if (ev.hash && RL.pxGotHash === ev.hash && src !== 'event') return;
  chrome.storage.local.get(['proxyList'], function (r) {
    var own = String((r && r.proxyList) || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    var idx = {}; own.forEach(function (l, i) { var k = rlPxKey(l); if (k && idx[k] === undefined) idx[k] = i; });
    var add = 0, upd = 0;
    ev.list.split('\n').forEach(function (l) {
      l = l.trim(); var k = rlPxKey(l); if (!k) return;
      if (idx[k] === undefined) { idx[k] = own.length; own.push(l); add++; }
      else if (own[idx[k]] !== l) { own[idx[k]] = l; upd++; }
    });
    RL.pxGotHash = ev.hash || '';
    if (!add && !upd) return;
    chrome.storage.local.set({ proxyList: own.join('\n') }, function () {
      RL.lastEvt = 'W se proxy: +' + add + ' nayi' + (upd ? ', ' + upd + ' password badla' : '') + ' (kul ' + own.length + ')';
      try { addLog('[RELAY] ' + RL.lastEvt); } catch (e) {}
      rlStatus();
    });
  });
}
function rlPxOnConnect(st) {
  if (RL.role === 'W') { rlWSendPx('connect'); return; }
  var w = st && st.last && st.last.W_PROXY;
  if (w && w.from === 'W') rlApplyWPx(w, 'state');
}
