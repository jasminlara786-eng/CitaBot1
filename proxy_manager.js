// proxy_manager.js v5 (v2.29.2: Decodo bundle proxies_decodo.txt 16,000 proxies + badi list ke liye status/usage + device par proxy TEST) — v4: STICKY booking IP: same IP 5 office-opens, phir nayi IP; IP VERIFY hone ke baad hi ACK; 5x use wali IPs = reload pool — proxy list + auto-rotate on proxy errors (loaded by background.js via importScripts)
// Proxy lines:  host:port:user:pass   (ya)   user:pass@host:port   (ya)   host:port
// Oxylabs sticky session: username mein {rand} likho (e.g. customer-USER-cc-ES-sessid-{rand}-sesstime-10);
// har rotation par {rand} naye random text se replace hota hai => nayi IP.
//
// v2 HOME / BOOKING split:
//   HOME IP    = NIE page par PKT refresh isi fixed IP par hota rehta hai (home = {idx, sess}, storage mein save).
//   Office open => BOOK: nayi IP (agli proxy, ya same proxy + naya {rand}) par booking aage chalti hai.
//   Bot restart (no hay citas / Step 7 restart) => HOME: wapas wahi purani refresh IP.
//   Refresh IP tabhi badalti hai jab HOME IP khud error/IP-block de.
//   NOTE: ek hi IP wapas tabhi milti hai jab username mein {rand} ho (sticky session) ya list mein 2+ fixed proxies hon.
'use strict';

// v2.29.5.27: purani saari IPs (purani Oxylabs 10 + Decodo 16,000) HATA di — sirf ye 20 naye Oxylabs (ddc_ea6e7ae1, port 8001-8020).
//   PX_SEED_ID badla => har mobile par update ke baad EK dafa popup ki list in 20 se badal jati hai (aaj ki ginti / purani IP halat saaf).
// v2.29.5.51: purani 20 (ddc_ea6e7ae1) HATAYI — ab 30 naye Oxylabs (ddc_c16d85a0, port 8001-8030), IP ki jagah ddc.oxylabs.io
var PX_SEED_ID = 'v2.29.5.51-a';
var PX_SEED_LIST = Array.apply(null, Array(30)).map(function (x, i) { return 'ddc.oxylabs.io:' + (8001 + i) + ':ddc_c16d85a0:Hv+5DeP=vTdF'; }).join('\n');
var PX_DAILY_LIMIT = 5; // ek booking proxy din mein max itni baar (office-open ke baad) use hoga
var PX = { badGw: {}, ips: {}, reloadIdx: 0, daily: {}, book: null, exhausted: [], exPtr: 0, bookBusy: false, bookWaiters: [], list: [], cur: { idx: 0, sess: '' }, home: { idx: 0, sess: '' }, mode: 'home', split: true, bookCount: 0, enabled: false, lastRotate: 0, lastBook: 0, rotations: 0, lastReason: '', authFails: 0, authFailAt: 0 };
var PX_ERR_RE = /ERR_PROXY|ERR_TUNNEL|ERR_NO_SUPPORTED_PROXIES|ERR_SOCKS|ERR_CONNECTION_(RESET|REFUSED|TIMED_OUT|CLOSED|FAILED)|ERR_TIMED_OUT|ERR_EMPTY_RESPONSE|ERR_ADDRESS_UNREACHABLE/i;

// ─── v2.29.2: DECODO BUNDLE — proxies_decodo.txt (16,000 lines, host:port:user:pass) ───────────────────────────────────────────────
//  Bundle storage mein NAHI rakhi jati (1 MB) — extension ki apni file se padhi jati hai (fetch chrome.runtime.getURL) aur memory mein cache hoti hai.
//  PX.list = popup ki list (pehle) + bundle (baad mein): popup ki lines ke index (#1..#N) wahi rehte hain, bundle #N+1 se shuru. Storage key proxyBundle (default ON): false => sirf popup ki list.
//  Seed / proxyState / proxyDaily ko haath nahi lagta (update par aaj ki 5/5 ginti nahi mitti).
var PX_BUNDLE_FILE = '';        // v2.29.5.27: Decodo bundle HATA di (file bhi nahi) — sirf popup ki list
var PX_USED_FULL_MAX = 40;      // itni (ya kam) proxies ho to status mein har proxy ka "aaj" count jata hai (purana format); isse zyada par sirf use hui proxies (usedNz)
var PX_IPS_MAX = 200;           // PX.ips (exit-IP label cache) isse badi ho to sirf kaam ki IPs rakho
var PXB = { state: 'idle', list: [], err: '', waiters: [] };                                     // state: idle | loading | ready | none (chrome.runtime.getURL hi nahi — test harness)
var PXC = { text: null, bundle: null, list: [], userN: 0, kiList: null, ki: {} };                 // PX.list cache (popup text + bundle wahi => wahi array) + { 'host:port:user': [idx..] }
var PXT = { running: false, cancel: false, idx: -1, sess: '', authN: 0, netErr: '', seq: 0 };  // proxy TEST (device par) ki halat
function pxBundleGet(cb) {
  if (PXB.state === 'ready' || PXB.state === 'none') { cb(); return; }
  PXB.waiters.push(cb);
  if (PXB.state === 'loading') return;
  var fin = function (state, list, err) {
    PXB.state = state; PXB.list = list || []; PXB.err = err || '';
    var w = PXB.waiters.splice(0); w.forEach(function (f) { try { f(); } catch (e) {} });
  };
  if (!PX_BUNDLE_FILE || !(chrome.runtime && typeof chrome.runtime.getURL === 'function') || typeof fetch !== 'function') { fin('none', [], ''); return; }
  PXB.state = 'loading';
  try {
    fetch(chrome.runtime.getURL(PX_BUNDLE_FILE), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (t) { var l = pxParse(t); fin(l.length ? 'ready' : 'idle', l, l.length ? '' : PX_BUNDLE_FILE + ' khali / format galat'); })
      .catch(function (e) { fin('idle', [], String((e && e.message) || e).slice(0, 80)); });         // 'idle' => agli pxLoad par dobara koshish
  } catch (e) { fin('idle', [], String((e && e.message) || e).slice(0, 80)); }
}
function pxBuildList(text, on) {
  var b = (on && PXB.list.length) ? PXB.list : null;
  if (PXC.list.length && PXC.text === text && PXC.bundle === b) return PXC.list;                  // kuch nahi badla — wahi array (16k naya array har pxLoad par nahi)
  var u = pxParse(text);
  PXC.text = text; PXC.bundle = b; PXC.userN = u.length; PXC.list = b ? u.concat(b) : u;
  return PXC.list;
}

// v2.28.8: Con Cl@ve tak na pahunchne ka LAGATAR-failure hisaab (pxFailHit) + is mobile ka aakhri ICP province base (pasarela / error page se restart sahi Provincia par jaye)
var PX_FAIL_STALE_MS = 20 * 60000;      // itni der koi failure na aaye => zanjeer toot gayi (agla failure phir "pehla")
var PX_FAIL_DEDUP_MS = 3000;            // ek hi tab se ek hi wajah ka dobara report itne ms ke andar => dobara gina nahi jata
var LAST_ICP_BASE = '';
var PXF = { n: 0, loaded: false, lastAt: 0, lastKey: '', lastRes: null };
var PX_FAIL_URLS = ['https://icp.administracionelectronica.gob.es', 'https://pasarela.clave.gob.es', 'https://pasarela-ident.clave.gob.es'];   // restart par in sab ki cookies saaf

function pxHasApi() { return !!(chrome.proxy && chrome.proxy.settings); }
function pxRand() { return Math.random().toString(36).slice(2, 10); }
function pxDay() { var d = new Date(Date.now() - 4 * 3600 * 1000); // din 04:00 AM par badalta hai
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function pxKey(p) { return p ? (p.host + ':' + p.port + ':' + (p.user || '')) : ''; }
function pxHasRand(p) { return !!p && /\{rand\}/.test(p.user || ''); }
// "IP slot" = (proxy idx, session). {rand} wali proxy mein har naya sess = nayi IP; fixed proxy mein proxy khud IP hai.
function pxSlotKey(idx, sess) { var p = PX.list[idx]; return pxKey(p) + (pxHasRand(p) ? '#' + sess : ''); }
function pxUsesOf(idx, sess) { var e = PX.daily[pxSlotKey(idx, sess)]; return (e && e.d === pxDay()) ? (e.n || 0) : 0; }
function pxSetUses(idx, sess, n) { PX.daily[pxSlotKey(idx, sess)] = { d: pxDay(), n: n }; pxSaveDaily(); }
// v2.29.2: { 'host:port:user': [idx, ...] } — sirf PX.list badalne par dobara banta hai (16k proxies par har publish par nahi)
function pxKeyIndex() {
  if (PXC.kiList === PX.list) return PXC.ki;
  var m = {};
  for (var i = 0; i < PX.list.length; i++) { var k = pxKey(PX.list[i]); (m[k] || (m[k] = [])).push(i); }
  PXC.kiList = PX.list; PXC.ki = m;
  return m;
}
// v2.29.2: { idx: aaj ki sabse zyada slot-use } sirf n>0 wali proxies — PX.daily par EK guzar (pehle har proxy x poora daily = 16k x daily)
function pxUsedNz() {
  var day = pxDay(), ki = pxKeyIndex(), out = {};
  Object.keys(PX.daily).forEach(function (k) {
    var e = PX.daily[k]; if (!e || e.d !== day || !(e.n > 0)) return;
    var arr = ki[k];
    if (!arr) { var h = k.lastIndexOf('#'); if (h > 0) arr = ki[k.slice(0, h)]; }      // {rand} proxy: key = proxyKey + '#' + sess
    if (arr) arr.forEach(function (i) { if ((out[i] || 0) < e.n) out[i] = e.n; });
  });
  return out;
}
function pxUsedToday(i) { return pxUsedNz()[i] || 0; }   // popup display: is proxy ki aaj ki sabse zyada slot-use
function pxSaveDaily() {
  try { // purane din ki entries saaf
    Object.keys(PX.daily).forEach(function (k) { if (!PX.daily[k] || PX.daily[k].d !== pxDay()) delete PX.daily[k]; });
    chrome.storage.local.set({ proxyDaily: PX.daily });
  } catch (e) {}
}
function pxLabel(o) {
  if (!pxSlotValid(o)) return '';
  var p = PX.list[o.idx], ip = PX.ips[pxSlotKey(o.idx, o.sess)];
  return (ip ? ip + '  ' : '') + '[' + p.host + ':' + p.port + (pxHasRand(p) && o.sess ? ' #' + String(o.sess).slice(0, 4) : '') + ']';
}
function pxSlotValid(o) { return o && typeof o.idx === 'number' && o.idx >= 0 && o.idx < PX.list.length; }
// Agli FRESH booking IP: list mein booking book.idx ke BAAD wali proxy se aage barho (cycle).
// Reload proxy (fixed, {rand} ke bina) booking ke liye nahi. {rand} wali proxy = hamesha naya sess.
function pxNextFresh() {
  var n = PX.list.length, start = pxSlotValid(PX.book) ? PX.book.idx : PX.reloadIdx;
  for (var step = 1; step <= n; step++) {
    var i = (start + step) % n, p = PX.list[i];
    if (pxHasRand(p)) return { idx: i, sess: pxRand() };
    if (i === PX.reloadIdx) continue;
    if (pxGwBad(i)) continue;                                  // v2.29.2: connect na hone wali / bad-gateway proxy 5 min skip (badi list mein 1 mari hui proxy par bar bar na ruko)
    if (pxUsesOf(i, '') >= PX_DAILY_LIMIT) continue;
    return { idx: i, sess: '' };
  }
  return null;
}
// 5 baar use ho chuki IP => reload pool mein (too many requests / IP block par refresh ke liye)
function pxMarkExhausted(slot) {
  var k = pxSlotKey(slot.idx, slot.sess);
  PX.exhausted = PX.exhausted.filter(function (e) { return e.d === pxDay(); });
  for (var i = 0; i < PX.exhausted.length; i++) if (pxSlotKey(PX.exhausted[i].idx, PX.exhausted[i].sess) === k) return;
  PX.exhausted.push({ idx: slot.idx, sess: slot.sess, d: pxDay() });
}
function pxNextExhausted() {
  var pool = PX.exhausted.filter(function (e) { return e.d === pxDay() && pxSlotValid(e) && !pxGwBad(e.idx); });
  if (!pool.length) return null;
  PX.exPtr = (PX.exPtr + 1) % pool.length;
  return pool[PX.exPtr];
}

// ═══ v2.20: 2-MOBILE IP LEDGER ═══════════════════════════════════════════════
// W: jis IP par Con Cl@ve se aage (Solicitar cita) gaya uska count (5 tak). R: sirf wohi IP lagata hai jis par W kabhi nahi gaya (0)
// ya jo W ki 5x poori ho chuki. Dono mobile apni current IP aur W ka count relay se ek dusre ko batate rehte hain.
var PXL = { peerCur: '', peerUses: {}, peerAt: 0, xCur: '', xUses: {}, xAt: 0 };
// v2.29.5.3: 3-mobile — peer* = R par W ki / W aur M par R ki IP; x* = doosra waiter (R par M, W par M, M par W)
// pxRelayRole(): M (doosra waiter) apni IP ka kaam bilkul W jaisa karta hai => 'W'. pxRealRole(): asli role (event ka naam M_IP).
function pxRealRole() { try { return (typeof RL !== 'undefined' && RL.enabled) ? RL.role : ''; } catch (e) { return ''; } }
function pxRelayRole() { var r = pxRealRole(); return r === 'M' ? 'W' : r; }
function pxCurKey() { return PX.list.length ? pxSlotKey(PX.cur.idx, PX.cur.sess) : ''; }
function pxMyLedger() { var m = {}; Object.keys(PX.daily).forEach(function (k) { var e = PX.daily[k]; if (e && e.d === pxDay()) m[k] = e.n || 0; }); return m; }
function pxShortKey(k) { return String(k || '').split(':').slice(0, 2).join(':') + (String(k).indexOf('#') >= 0 ? ' #' + String(k).split('#')[1].slice(0, 4) : ''); }
function pxPublishLedger() {
  var role = pxRealRole(); if (!role || typeof rlSend !== 'function' || !PX.enabled || !PX.list.length) return;
  try {
    var ev = { type: role === 'R' ? 'R_IP' : 'W_IP', cur: pxCurKey() };      // M ka W_IP relay.js mein M_IP ban jata hai
    if (role === 'W' || role === 'M') ev.uses = pxMyLedger();
    rlSend(ev).catch(function () {});
  } catch (e) {}
}
// v2.22: Bad Gateway (502/503/504/tunnel) wala gateway (host:port) 5 minute ke liye skip; 5 min baad dobara check ho sakta hai
var PX_BADGW_MS = 5 * 60 * 1000;
function pxGwBad(i) { return (PX.badGw[i] || 0) > Date.now(); }
function pxMarkBadGw(i) { PX.badGw[i] = Date.now() + PX_BADGW_MS; }
function pxApplyPeer(ev) {
  if (!ev) return;
  var me = pxRealRole(), t = ev.type;
  var other = (me === 'R' && t === 'M_IP') || (me === 'W' && t === 'M_IP') || (me === 'M' && t === 'W_IP');      // doosra waiter
  var peer = (me === 'R' && t === 'W_IP') || ((me === 'W' || me === 'M') && t === 'R_IP');
  if (other) { PXL.xCur = ev.cur || ''; PXL.xUses = ev.uses || {}; PXL.xAt = Date.now(); }
  else if (peer) { PXL.peerCur = ev.cur || ''; if (t !== 'R_IP') PXL.peerUses = ev.uses || {}; PXL.peerAt = Date.now(); }
}
function pxPeerUses(k) { return PXL.peerUses[k] || 0; }
function pxXUses(k) { return PXL.xUses[k] || 0; }
// R: IP tab chalegi jab W aur M DONO ne us par Cl@ve paar nahi kiya (0) ya 5x poori kar li — aur dono mein se kisi ki current IP nahi
function pxWaiterUsesOk(k) { var a = pxPeerUses(k), b = pxXUses(k); return (a === 0 || a >= PX_DAILY_LIMIT) && (b === 0 || b >= PX_DAILY_LIMIT); }
function pxRAllowedKey(k) { if (!k || k === PXL.peerCur || k === PXL.xCur) return false; return pxWaiterUsesOk(k); }
// R ke liye agli refresh IP: {rand} proxy = hamesha nayi (W ne kabhi use nahi ki); fixed proxy = W-count 0 ya >=5 aur W ki current nahi
function pxRPick() {
  var n = PX.list.length, start = PX.home.idx, myKey = pxCurKey(), fresh = null;
  for (var s = 1; s <= n; s++) {
    var i = (start + s) % n, p = PX.list[i];
    if (pxGwBad(i)) continue;
    if (pxHasRand(p)) { if (!fresh) fresh = { idx: i, sess: pxRand(), why: 'nayi session — W ne kabhi use nahi ki' }; continue; }
    var k = pxSlotKey(i, '');
    if (k === myKey || !pxRAllowedKey(k)) continue;
    if (pxPeerUses(k) >= PX_DAILY_LIMIT || pxXUses(k) >= PX_DAILY_LIMIT) return { idx: i, sess: '', why: 'W / M ki 5x poori IP (reload pool)' };   // pehle reload pool (W ke kaam ki nahi)
    if (!fresh) fresh = { idx: i, sess: '', why: 'W ne abhi tak is IP se Cl@ve paar nahi kiya' };
  }
  return fresh;
}
// W ke liye agli IP: apni 5 se kam use wali, R ki current nahi
function pxWPick() {
  var n = PX.list.length, start = PX.home.idx, myKey = pxCurKey();
  for (var s = 1; s <= n; s++) {
    var i = (start + s) % n, p = PX.list[i];
    if (pxGwBad(i)) continue;
    if (pxHasRand(p)) return { idx: i, sess: pxRand() };
    var k = pxSlotKey(i, '');
    if (k === myKey || k === PXL.peerCur || k === PXL.xCur) continue;                 // v2.29.5.3: R ki aur doosre waiter (W / M) ki current IP nahi
    if (pxUsesOf(i, '') + pxXUses(k) >= PX_DAILY_LIMIT) continue;                     // W + M ki mili-juli ginti 5 se kam
    return { idx: i, sess: '' };
  }
  return null;
}
// W: Cl@ve ke baad Solicitar cita tak pahunch gaya => current IP +1. 5 poori => R ko batao; asli switch agle restart par (session beech mein na toote)
function pxWCountUse() {
  if (!PX.enabled || !PX.list.length) return null;
  var c = PX.cur, n = pxUsesOf(c.idx, c.sess) + 1;
  pxSetUses(c.idx, c.sess, n);
  if (n >= PX_DAILY_LIMIT) { pxMarkExhausted({ idx: c.idx, sess: c.sess }); PX.wPending = true; }
  pxPublish('W IP ' + n + '/' + PX_DAILY_LIMIT + (PX.wPending ? ' — agle restart par nayi IP' : ''));
  pxPublishLedger();
  return n;
}
// v2.22: W — abhi foran nayi IP (flag=true => current IP 5/5 + reload pool mein, R use kar sakta hai). Cookies bhi saaf.
function pxWRotateNow(flag, done) {
  // done(rotated, allDone)
  var go = function () {
    if (pxRelayRole() === 'W' && PX.enabled && PX.list.length) {
      var c = PX.cur;
      if (flag) { pxSetUses(c.idx, c.sess, PX_DAILY_LIMIT); pxMarkExhausted({ idx: c.idx, sess: c.sess }); PX.wPending = true; pxPublishLedger(); }
      else if (pxUsesOf(c.idx, c.sess) >= PX_DAILY_LIMIT) { pxMarkExhausted({ idx: c.idx, sess: c.sess }); PX.wPending = true; }
      if (PX.wPending) {
        pxApplyPendingW(function (rotated, allDone) {
          if (allDone) { done && done(false, true); return; }          // bot + relay band (rlAllIpDone chal chuka)
          try { if (typeof clearSiteCookies === 'function') clearSiteCookies(function () { done && done(rotated, false); }); else done && done(rotated, false); } catch (e) { done && done(rotated, false); }
        });
        return;
      }
    }
    done && done(false, false);
  };
  if (typeof rlRefreshPeer === 'function') rlRefreshPeer(go); else go();
}
// v2.22: START par IP-clash hatao. W: R ki current IP par ho to alag IP. R: IP W ki 1-4 baar use wali ho to alag IP (W-unused ya W-5x hi chalegi).
function pxResolveStartClash(done) {
  var role = pxRelayRole();
  var finish = function () { try { done && done(); } catch (e) {} };
  if (!role || !PX.enabled || !PX.list.length) { finish(); return; }
  var run = function () {
    try {
      var k = pxCurKey(), bad = false;
      if (role === 'W') bad = (!!PXL.peerCur && k === PXL.peerCur) || (!!PXL.xCur && k === PXL.xCur);      // v2.29.5.3: W / M — R ya doosre waiter wali IP nahi
      else bad = !pxWaiterUsesOk(k) && k !== PXL.peerCur && k !== PXL.xCur;
      if (!bad) { finish(); return; }
      var pk = role === 'W' ? pxWPick() : pxRPick();
      if (!pk) { finish(); return; }
      PX.home = { idx: pk.idx, sess: pk.sess }; PX.cur = { idx: pk.idx, sess: pk.sess }; PX.mode = 'home'; PX.rotations++;
      PX.lastReason = role === 'W' ? 'START: W ki IP R wali thi → alag IP' : 'START: R ki IP W ki 1-4 baar use wali thi → alag IP';
      pxApply(finish);
    } catch (e) { finish(); }
  };
  if (typeof rlRefreshPeer === 'function') rlRefreshPeer(run); else run();
}
function pxApplyPendingW(done) {
  // done(rotated, allDone): rotated = nayi IP lag gayi; allDone = SAB IP 5/5 (bot + relay band ho rahe hain)
  if (pxRelayRole() !== 'W' || !PX.wPending) { done && done(false, false); return; }
  var pk = pxWPick(); PX.wPending = false;
  if (!pk) {
    var all = pxAllExhausted();
    PX.lastReason = all ? 'W: SAB IP 5/5 use — bot band, 04:00 AM ke baad dobara' : 'W: koi nayi IP nahi bachi — wahi IP';
    pxPublish(PX.lastReason);
    if (all) { try { if (typeof rlAllIpDone === 'function') rlAllIpDone(false); } catch (e) {} }
    done && done(false, all); return;
  }
  PX.home = { idx: pk.idx, sess: pk.sess }; PX.cur = { idx: pk.idx, sess: pk.sess }; PX.mode = 'home'; PX.rotations++;
  PX.lastReason = 'W IP 5/5 poori → nayi IP (R ab purani use kar sakta hai)';
  pxApply(function () { done && done(true, false); });
}
// v2.23: W ki SAB IP aaj (04:00 AM se) 5/5 use ho chuki? ({rand} wali proxy mein nayi session hamesha mil sakti hai => kabhi "sab" nahi)
function pxAllExhausted() {
  if (!PX.enabled || !PX.list.length) return false;
  for (var i = 0; i < PX.list.length; i++) {
    if (pxHasRand(PX.list[i])) return false;
    if (pxUsesOf(i, '') < PX_DAILY_LIMIT) return false;
  }
  return true;
}

function pxParse(text) {
  var out = [];
  String(text || '').split(/\r?\n/).forEach(function (raw) {
    var line = raw.trim();
    if (!line || line[0] === '#') return;
    var host, port, user = '', pass = '', m;
    if ((m = line.match(/^(?:[a-z0-9]+:\/\/)?([^:@]+):([^@]*)@([^:@\/]+):(\d+)\/?$/i))) {
      user = m[1]; pass = m[2]; host = m[3]; port = m[4];
    } else {
      var p = line.replace(/^[a-z0-9]+:\/\//i, '').split(':');
      if (p.length < 2) return;
      host = p[0]; port = p[1]; user = p[2] || ''; pass = p.slice(3).join(':');
    }
    if (!host || !/^\d+$/.test(String(port))) return;
    out.push({ host: host, port: parseInt(port, 10), user: user, pass: pass });
  });
  return out;
}

function pxCreds(p, sess) {   // sess: {rand} ki jagah (proxy TEST apni session deta hai); warna PX.cur.sess
  return { username: String(p.user || '').replace(/\{rand\}/g, sess !== undefined ? sess : PX.cur.sess), password: p.pass || '' };
}

// v2.29.2: badi list par state phulna band — guzri hui bad-gateway marks aur bahut badi IP-label cache saaf
function pxPrune() {
  var now = Date.now();
  Object.keys(PX.badGw).forEach(function (k) { if (!(PX.badGw[k] > now)) delete PX.badGw[k]; });
  var ks = Object.keys(PX.ips);
  if (ks.length > PX_IPS_MAX) {
    var keep = {};
    [PX.cur, PX.home, PX.book].forEach(function (o) { if (pxSlotValid(o)) keep[pxSlotKey(o.idx, o.sess)] = 1; });
    PX.exhausted.forEach(function (e) { if (pxSlotValid(e)) keep[pxSlotKey(e.idx, e.sess)] = 1; });
    var ni = {}; ks.forEach(function (k) { if (keep[k]) ni[k] = PX.ips[k]; });
    PX.ips = ni;
  }
}

function pxPublish(note) {
  var p = PX.list[PX.cur.idx];
  try {
    pxPrune();
    var nz = pxUsedNz(), nzIdx = Object.keys(nz).map(Number).sort(function (a, b) { return a - b; });
    var poolToday = PX.exhausted.filter(function (e) { return e.d === pxDay() && pxSlotValid(e); });
    chrome.storage.local.set({ proxyStatus: {
      api: pxHasApi(), enabled: PX.enabled, total: PX.list.length, idx: PX.cur.idx, mode: PX.mode, split: PX.split,
      host: p ? (p.host + ':' + p.port) : '', rotations: PX.rotations, reloadNum: PX.reloadIdx + 1,
      // v2.29.2: chhoti list (<= 40) => har proxy ka count (purana format); badi list => sirf use hui proxies [idx, n] (16k numbers har publish par nahi)
      used: PX.list.length <= PX_USED_FULL_MAX ? PX.list.map(function (_, i) { return nz[i] || 0; }) : [], limit: PX_DAILY_LIMIT,
      usedNz: nzIdx.slice(0, 40).map(function (i) { return [i, nz[i]]; }), usedN: nzIdx.length, fullN: nzIdx.filter(function (i) { return nz[i] >= PX_DAILY_LIMIT; }).length,
      userN: PX.userN || 0, bundleN: PX.bundleN || 0, bundleOn: PX.bundleOn !== false, bundleErr: (PX.bundleOn !== false && !PX.bundleN) ? (PXB.err || '') : '',
      bookUses: pxSlotValid(PX.book) ? pxUsesOf(PX.book.idx, PX.book.sess) : 0,
      reloadLabel: pxLabel(PX.home), bookLabel: pxSlotValid(PX.book) ? pxLabel(PX.book) : '', curLabel: pxLabel(PX.cur),
      curUses: pxSlotValid(PX.cur) ? pxUsesOf(PX.cur.idx, PX.cur.sess) : 0,
      poolList: poolToday.slice(-30).map(function (e) { return pxLabel(e); }), pool: PX.exhausted.filter(function (e) { return e.d === pxDay(); }).length,
      last: PX.lastReason || '', note: note || '', ts: Date.now()
    }, proxyState: { homeBase: PX.reloadIdx, wPending: !!PX.wPending, cur: PX.cur, home: PX.home, mode: PX.mode, bookCount: PX.bookCount, book: PX.book, exhausted: PX.exhausted, exPtr: PX.exPtr, ips: PX.ips, badGw: PX.badGw } });
  } catch (e) {}
}

// v2.29.2: chrome.proxy config ek jagah (pxApply + proxy TEST dono isi se)
// v2.29.5.10: internet relay (Cloudflare tunnel / apna domain) ka host bhi proxy se BAHAR — warna Oxylabs 403 "administrative rules" deta hai
function pxRelayHost() {
  // v2.29.5.11: relay URL ka host + (agar badla gaya ho) announcement server ka host — "a,b" string (pxRelayHostChanged isi ko compare karta hai)
  var out = [];
  var add = function (u) {
    try {
      var h = new URL(u).hostname.toLowerCase();
      if (!h || /^(\d+\.){3}\d+$/.test(h) || h === 'localhost' || h === 'ntfy.sh' || /\.trycloudflare\.com$/.test(h)) return;   // IP => upar wale ranges / trycloudflare + ntfy.sh => list mein pehle se
      if (out.indexOf(h) < 0) out.push(h);
    } catch (e) {}
  };
  if (typeof RL !== 'undefined' && RL && RL.url) add(RL.url);
  if (typeof RL_DISC_BASE !== 'undefined' && RL_DISC_BASE) add(RL_DISC_BASE);
  return out.join(',');
}
function pxCfg(p) {
  var bl = ['<local>', 'localhost', '127.0.0.1', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10', 'api.telegram.org', '*.trycloudflare.com', 'ntfy.sh'];   // v2.29.5.11: ntfy.sh = R ka announcement (Auto-connect)
  var rh = pxRelayHost(); if (rh) rh.split(',').forEach(function (h) { if (bl.indexOf(h) < 0) bl.push(h); });
  PX.bypassHost = rh;
  return { mode: 'fixed_servers', rules: {
    singleProxy: { scheme: 'http', host: p.host, port: p.port },
    bypassList: bl
  } };
}
// relay URL badla (naya domain) => proxy bypass dobara lagao (sirf jab proxy ON ho aur host sach mein badla)
function pxRelayHostChanged() {
  if (!pxHasApi()) return;
  if (PX.bypassHost === undefined) return;            // proxy abhi laga hi nahi — jab lagega pxCfg naya host khud daal dega
  if (pxRelayHost() === PX.bypassHost) return;
  pxLoad(function () { if (PX.enabled && PX.list.length) pxApply(); });
}

function pxApply(done) {
  var fin = function () { try { done && done(); } catch (e) {} };
  if (!pxHasApi()) { pxPublish('chrome.proxy API is browser mein available nahi'); fin(); return; }
  if (!PX.enabled || !PX.list.length) {
    chrome.proxy.settings.clear({ scope: 'regular' }, function () { pxPublish('proxy OFF'); fin(); });
    return;
  }
  var p = PX.list[PX.cur.idx % PX.list.length];
  var cfg = pxCfg(p);
  chrome.proxy.settings.set({ value: cfg, scope: 'regular' }, function () {
    var err = chrome.runtime.lastError && chrome.runtime.lastError.message;
    pxPublish(err ? ('proxy set error: ' + err) : 'proxy ON');
    if (!err && PX.mode === 'home') pxFetchIp();
    if (!err) pxPublishLedger();
    fin();
  });
}

// v2.29.2: pehli baar ka seed (10 Oxylabs lines) SW start par FORAN — bundle ke intezar se PEHLE — taake timing bilkul v2.29.1 jaisi rahe
// (bundle ka intezar seed ko peeche dhakel deta tha: usi dauran ka koi storage write seed se overwrite ho sakta tha). st: 0 = shuru nahi, 1 = check chal raha hai, 2 = ho gaya
var PX_SEED = { st: 0, q: [] };
function pxSeedOnce(next) {
  if (PX_SEED.st === 2) { next(); return; }
  PX_SEED.q.push(next);
  if (PX_SEED.st === 1) return;
  PX_SEED.st = 1;
  var done = function () {
    PX_SEED.st = 2; var q = PX_SEED.q; PX_SEED.q = [];
    q.forEach(function (f) { try { f(); } catch (e) { try { console.error('pxSeedOnce cb', e); } catch (e2) {} } });
  };
  try {
    chrome.storage.local.get(['proxySeed'], function (r0) {
      if (!r0 || r0.proxySeed !== PX_SEED_ID) {
        try { chrome.storage.local.set({ proxyList: PX_SEED_LIST, proxyEnabled: true, proxySeed: PX_SEED_ID, proxyState: {}, proxyDaily: {} }); } catch (e) {}
      }
      done();
    });
  } catch (e) { done(); }
}
function pxLoad(cb) {
  // v2.29.2: seed (upar) -> bundle (proxies_decodo.txt: pehli baar file padhi jati hai, baad mein foran) -> storage padhna -> lagu karna. Storage padhne aur lagu karne ke beech koi intezar nahi
  // (warna popup ke Save ke dauran purani storage par naya state ban jata)
  pxSeedOnce(function () {
    pxBundleGet(function () {
      chrome.storage.local.get(['proxyEnabled', 'proxyList', 'proxyState', 'proxySplit', 'proxyReloadNum', 'proxyDaily', 'relayEnabled', 'relayRole', 'proxySeed', 'proxyBundle', 'lastIcpBase', 'rlFail'], function (r) { pxLoadWith(r, cb); });
    });
  });
}
function pxLoadWith(r, cb) {
  {
    if (!LAST_ICP_BASE && pxValidBase(r.lastIcpBase)) LAST_ICP_BASE = r.lastIcpBase;       // v2.28.8: memory mein jo ho wahi taaza (tab listener); storage sirf SW restart ke baad
    if (!PXF.loaded) { PXF.loaded = true; PXF.n = (r.rlFail && r.rlFail.n > 0) ? r.rlFail.n : 0; PXF.lastAt = (r.rlFail && r.rlFail.at) || 0; }
    // v2.20: naye 10 proxies ek dafa list mein daal do (popup mein dikhengi); baad mein aap badlo to wo rahegi
    if (r.proxySeed !== PX_SEED_ID) {
      r.proxyList = PX_SEED_LIST; r.proxyEnabled = true; r.proxyState = {};
      try { chrome.storage.local.set({ proxyList: PX_SEED_LIST, proxyEnabled: true, proxySeed: PX_SEED_ID, proxyState: {}, proxyDaily: {} }); } catch (e) {}
    }
    PX.enabled = !!r.proxyEnabled;
    PX.split = r.proxySplit !== false;
    PX.bundleOn = r.proxyBundle !== false;                       // v2.29.2: Decodo bundle default ON
    PX.list = pxBuildList(r.proxyList, PX.bundleOn);             // popup ki list + bundle (index: popup ki lines pehle)
    PX.userN = PXC.userN;
    PX.bundleN = (PX.bundleOn && PXB.list.length && PX.list.length > PXC.userN) ? PXB.list.length : 0;
    PX.daily = r.proxyDaily || {};
    var rn = parseInt(r.proxyReloadNum, 10); if (!(rn >= 1)) rn = 1;
    PX.reloadIdx = Math.min(rn - 1, Math.max(PX.list.length - 1, 0));
    var st = r.proxyState || {};
    var ok = function (o) { return o && typeof o.idx === 'number' && o.idx >= 0 && o.idx < PX.list.length && typeof o.sess === 'string'; };
    // HOME = hamesha chuna hua reload proxy (permanent); sirf session purani rakho agar wahi proxy ho
    var rRole = !!r.relayEnabled && (r.relayRole === 'R' || r.relayRole === 'W' || r.relayRole === 'M');
    PX.wPending = !!st.wPending;
    // R/W mobile: IP badalne ke baad saved home yaad rakho (jab tak popup mein "Reload proxy #" na badla ho); pehli dafa = reload proxy #
    PX.home = (rRole && ok(st.home) && st.homeBase === PX.reloadIdx) ? { idx: st.home.idx, sess: st.home.sess }
      : { idx: PX.reloadIdx, sess: (ok(st.home) && st.home.idx === PX.reloadIdx) ? st.home.sess : pxRand() };
    PX.mode = (!rRole && st.mode === 'book' && ok(st.cur) && (st.cur.idx !== PX.home.idx || st.cur.sess !== PX.home.sess)) ? 'book' : 'home';
    PX.cur = PX.mode === 'book' ? st.cur : { idx: PX.home.idx, sess: PX.home.sess };
    PX.bookCount = st.bookCount || 0;
    PX.book = pxSlotValid(st.book) ? st.book : null;
    PX.exhausted = (st.exhausted || []).filter(function (e) { return e && e.d === pxDay() && pxSlotValid(e); });
    PX.exPtr = st.exPtr || 0;
    if (st.ips) PX.ips = st.ips;
    PX.badGw = st.badGw || {};
    cb && cb();
  }
}

// error / IP-block => next proxy (+ new session). HOME mode mein ho to home IP bhi yahi ban jati hai.
function pxRotate(reason, tabId, restart, badGw, restartUrl) {   // v2.28.2: restartUrl (optional) = tab restart ka URL (warna BASE_URL)
  if (!PX.enabled || !PX.list.length) return;
  var now = Date.now();
  if (now - PX.lastRotate < 4000) return; // debounce
  PX.lastRotate = now;
  if (badGw && PX.cur && PX.list[PX.cur.idx]) { pxMarkBadGw(PX.cur.idx); reason += ' [BAD GATEWAY — ye gateway 5 min skip]'; }
  var role = pxRelayRole();
  // v2.20: 2-mobile — pehle dusre mobile ka taaza IP-ledger lo (2.5s tak), phir IP chuno
  if (role && typeof rlRefreshPeer === 'function') { rlRefreshPeer(function () { pxRotateCore(reason, tabId, restart, role, restartUrl); }); return; }
  pxRotateCore(reason, tabId, restart, '', restartUrl);
}
function pxRotateCore(reason, tabId, restart, role, restartUrl) {
  var tag;
  if (PX.mode === 'home') {
    if (role === 'R') {
      var pk = pxRPick();
      if (pk) { PX.cur = { idx: pk.idx, sess: pk.sess }; tag = ' [R IP badli: ' + pk.why + ']'; }
      else tag = ' [R: koi allowed IP nahi (sab W ki use mein) — IP nahi badli]';
    } else if (role === 'W') {
      var wk = pxWPick();
      if (wk) { PX.cur = { idx: wk.idx, sess: wk.sess }; tag = ' [W IP badli]'; } else tag = ' [W: koi nayi IP nahi]';
    } else {
    // Refresh IP block / too many requests => pehle 5x-use wali (exhausted) IP par reload; na ho to same proxy + naya {rand}
    var ex = pxNextExhausted();
    if (ex) {
      PX.cur = { idx: ex.idx, sess: ex.sess };
      tag = ' [home IP → used-5x pool IP]';
    } else {
      var _gi = PX.reloadIdx;
      if (pxGwBad(_gi)) { for (var _s = 1; _s <= PX.list.length; _s++) { var _j = (PX.cur.idx + _s) % PX.list.length; if (!pxGwBad(_j)) { _gi = _j; break; } } }
      PX.cur = { idx: _gi, sess: pxHasRand(PX.list[_gi]) ? pxRand() : '' };
      tag = ' [home IP changed]';
    }
    }
    PX.home = { idx: PX.cur.idx, sess: PX.cur.sess };
  } else {
    // booking IP block => ye IP chhod do (reuse nahi), agli fresh IP
    var fr = pxNextFresh();
    PX.book = null;
    PX.cur = fr ? { idx: fr.idx, sess: fr.sess } : { idx: PX.cur.idx, sess: pxRand() };
    PX.book = { idx: PX.cur.idx, sess: PX.cur.sess, uses: pxUsesOf(PX.cur.idx, PX.cur.sess) };
    tag = ' [booking IP dropped → fresh]';
  }
  PX.rotations++;
  PX.lastReason = reason + tag;
  console.log('[PROXY] rotate #' + PX.rotations + ' → ' + PX.list[PX.cur.idx].host + ' (' + reason + ', mode=' + PX.mode + ')');
  pxApply();
  if (tabId && restart) {
    setTimeout(function () {
      try { chrome.tabs.update(tabId, { url: restartUrl || (typeof BASE_URL !== 'undefined' ? BASE_URL : 'https://icp.administracionelectronica.gob.es/icpplus/index.html') }); } catch (e) {}
    }, 500);
  }
}

// ─── v2.28.2: IP BLOCK usool (har IP ke hisaab se) ───────────────────────────────────────────────────────────
//  1. Is IP par PEHLA block (aaj): SIRF cookies clear + reload — IP NAHI badli; website chal pade to usi IP par chalte raho.
//  2. Usi IP par DOBARA block (cookies clear ke baad bhi, ya baad mein): tab IP change (pxRotate); naye IP par phir se "pehla" (sirf cookies).
// Hisaab: storage.pxBlk = { d: din (04:00 AM par badalta), m: { <ip id>: block count } }. ip id = proxy idx + session ({rand} wali proxy mein har naya sess = nayi IP);
// proxy OFF ho to 'direct' (IP khud badli nahi ja sakti — page ko px:false batate hain).
// Do jagah se aata hai: (a) page — bot.js WAF/"too many requests" page (message CITA_IP_BLOCK); (b) HTTP 429 — webRequest hook (Chrome ke error page par bot.js chalta hi nahi).
function pxIpId() { return (PX.enabled && PX.list.length && PX.cur) ? pxSlotKey(PX.cur.idx, PX.cur.sess) : 'direct'; }   // pxSlotKey: fixed proxy mein proxy hi IP hai (sess ignore), {rand} wali mein har sess alag IP
function pxBaseFor(u) {   // 429 wale page ke URL se sahi index.html (icpplus / icpplustiem / icpplustieb); pasarela jaise baaki URL par BASE_URL
  u = String(u || '');
  return /\/icpplustiem\//i.test(u) ? 'https://icp.administracionelectronica.gob.es/icpplustiem/index.html'
       : /\/icpplustieb\//i.test(u) ? 'https://icp.administracionelectronica.gob.es/icpplustieb/index.html'
       : (typeof BASE_URL !== 'undefined' ? BASE_URL : 'https://icp.administracionelectronica.gob.es/icpplus/index.html');
}
// tabId + restartUrl (sirf 429 hook deta hai: background khud tab restart kare); page wale raaste mein page khud navigate karta hai (restartUrl null).
// cb(res) — res = { ok, action: 'clear' | 'rotate', n: is IP par block number, px: IP badli ja sakti hai (proxy ON) }
function pxBlockHit(tabId, restartUrl, reason, cb) {
  chrome.storage.local.get(['pxBlk'], function (r) {
    var day = pxDay(), b = (r && r.pxBlk && r.pxBlk.d === day && r.pxBlk.m) ? r.pxBlk : { d: day, m: {} };
    var id = pxIpId(), n = (parseInt(b.m[id], 10) || 0) + 1, canRot = !!(PX.enabled && PX.list.length), rotate = n >= 2;
    b.m[id] = n;
    try { chrome.storage.local.set({ pxBlk: b }); } catch (e) {}
    var res = { ok: true, action: rotate ? 'rotate' : 'clear', n: n, px: canRot };
    PX.lastReason = 'IP block #' + n + ' (' + reason + ') — ' + (rotate ? 'cookies ke baad bhi block: IP change' : 'sirf cookies clear + reload, IP wahi');
    try { pxPublish(rotate ? 'IP block dobara — IP change' : 'IP block — sirf cookies clear'); } catch (e) {}
    var fin = function () {
      var now = Date.now();
      if (rotate && canRot) {
        // pichli rotate abhi apply ho rahi ho (3s) to dobara nahi — warna ek block par do IP kharch
        if (now >= (PX.blkRotUntil || 0)) {
          PX.blkRotUntil = now + 3000; PX.lastRotate = 0;
          pxRotate(reason + ' [is IP par block #' + n + ' — cookies clear ke baad bhi — IP change]', tabId, !!restartUrl, false, restartUrl || undefined);
        }
      } else if (restartUrl && tabId !== null && tabId !== undefined) {
        setTimeout(function () { try { chrome.tabs.update(tabId, { url: restartUrl }); } catch (e) {} }, 500);
      }
      cb && cb(res);
    };
    if (typeof clearSiteCookies === 'function') clearSiteCookies(fin); else fin();
  });
}

// ─── v2.28.8: CON CL@VE tak na pahunchne ka LAGATAR-failure hisaab ───────────────────────────────────────────────────
//  Page (bot.js) pasarela.clave.gob.es ka error page dekhe ("Se ha producido un error / Invalid session for the SAML request") => CITA_CLAVE_FAIL. Background gaadi chalata hai:
//    failure #1          : cookies (ICP + Clave dono) clear + Provincia page se restart — IP WAHI
//    failure #2          : IP change (role ke hisaab se: W pxWPick, R pxRPick) + cookies clear + Provincia se restart
//    failure #3, #4, ... : har baar nayi IP connect (pxRotate) + cookies clear + restart
//  Ginti tab 0 hoti hai jab NIE page (acEntrada) tak pahunch kar CITA_CLAVE_OK aaye; ya PX_FAIL_STALE_MS (20 min) koi failure na aaye. Ek hi tab / wajah ka dobara report 3 s mein nahi ginta.
//  Restart ka URL = is mobile ka aakhri ICP base (icpplus / icpplustiem / icpplustieb): pasarela ke URL se province pata nahi chalta. (v2.28.9: R ka 4 / 6 minute ka hisaab ab hai hi nahi — R lagatar reload karta hai.)
function pxValidBase(u) { return /^https:\/\/icp\.administracionelectronica\.gob\.es\/icpplus(tiem|tieb)?\/index\.html$/.test(String(u || '')); }
function pxIcpBaseOf(u) {
  var m = /^https:\/\/icp\.administracionelectronica\.gob\.es\/(icpplus|icpplustiem|icpplustieb)\//i.exec(String(u || ''));
  return m ? ('https://icp.administracionelectronica.gob.es/' + m[1].toLowerCase() + '/index.html') : '';
}
try {
  chrome.tabs.onUpdated.addListener(function (tabId, ch) {
    var b = pxIcpBaseOf(ch && ch.url);
    if (b && b !== LAST_ICP_BASE) { LAST_ICP_BASE = b; try { chrome.storage.local.set({ lastIcpBase: b }); } catch (e) {} }
  });
} catch (e) {}
// ICP + Con Cl@ve (pasarela) ki saari cookies — Clave ki purani / adhoori session "Invalid session for the SAML request" ki ek wajah hai
function pxWipeCookies(cb) {
  var pending = PX_FAIL_URLS.length, fin = function () { if (--pending === 0) { try { cb && cb(); } catch (e) {} } };
  PX_FAIL_URLS.forEach(function (u) {
    try {
      chrome.cookies.getAll({ url: u }, function (cookies) {
        cookies = cookies || [];
        var left = cookies.length;
        if (!left) { fin(); return; }
        cookies.forEach(function (c) {
          var cu = (c.secure ? 'https://' : 'http://') + String(c.domain || '').replace(/^\./, '') + c.path;
          chrome.cookies.remove({ url: cu, name: c.name }, function () { void chrome.runtime.lastError; if (--left === 0) fin(); });
        });
      });
    } catch (e) { fin(); }
  });
}
function pxFailTab(tabId, cb) {   // sender.tab na ho to koi bhi gob.es tab
  if (typeof tabId === 'number' && tabId >= 0) { cb(tabId); return; }
  try { chrome.tabs.query({ url: ['https://*.gob.es/*'] }, function (tabs) { cb(tabs && tabs.length ? tabs[0].id : null); }); } catch (e) { cb(null); }
}
// cb(res) — res = { ok, action: 'restart' | 'rotate', n: lagatar failure number, px: IP badli ja sakti hai (proxy ON), base: restart URL }. Page ko FORAN jawab; kaam (home IP -> cookies -> IP change -> tab restart) uske baad.
function pxFailHit(tabId, reason, cb) {
  var now = Date.now();
  if (PXF.lastAt && now - PXF.lastAt > PX_FAIL_STALE_MS) PXF.n = 0;                          // zanjeer toot gayi — agla failure "pehla"
  var key = String(tabId) + ':' + reason;
  if (PXF.lastRes && key === PXF.lastKey && now - PXF.lastAt < PX_FAIL_DEDUP_MS) { cb && cb(PXF.lastRes); return; }   // ek hi page ka double report — dobara nahi gina
  PXF.n++; PXF.lastAt = now; PXF.lastKey = key;
  var n = PXF.n, canRot = !!(PX.enabled && PX.list.length), rotate = n >= 2 && canRot;
  var base = pxValidBase(LAST_ICP_BASE) ? LAST_ICP_BASE : (typeof BASE_URL !== 'undefined' ? BASE_URL : 'https://icp.administracionelectronica.gob.es/icpplus/index.html');
  var res = { ok: true, action: n >= 2 ? 'rotate' : 'restart', n: n, px: canRot, base: base };
  PXF.lastRes = res;
  try { chrome.storage.local.set({ rlFail: { n: n, at: now } }); } catch (e) {}
  var why = 'Con Cl@ve error #' + n + ' (' + reason + ')';
  PX.lastReason = why + ' — ' + (rotate ? 'IP change + cookies clear + Provincia se restart' : (n >= 2 ? 'proxy OFF: sirf cookies clear + restart' : 'cookies clear + Provincia se restart, IP wahi'));
  try { pxPublish('Con Cl@ve error #' + n); } catch (e) {}
  cb && cb(res);
  var work = function () {
    pxWipeCookies(function () {
      if (rotate) { PX.lastRotate = 0; pxRotate(why + ' — lagatar error, IP change', tabId, true, false, base); }      // pxRotate: IP badal kar 500 ms baad tab ko base URL par
      else setTimeout(function () { try { if (typeof tabId === 'number') chrome.tabs.update(tabId, { url: base, active: true }); } catch (e) {} }, 600);
    });
  };
  if (PX.enabled && PX.list.length && PX.mode !== 'home' && typeof pxGoHome === 'function') pxGoHome('Con Cl@ve error', work); else work();    // booking IP par ho to pehle home IP
}
function pxFailOk() {
  var had = PXF.n > 0 || !PXF.loaded;
  PXF.n = 0; PXF.lastAt = 0; PXF.lastKey = ''; PXF.lastRes = null;
  if (had) { try { chrome.storage.local.remove('rlFail'); } catch (e) {} }
}

// ─── v2.29.0: CON CL@VE SE PEHLE ke pages (Provincia / Tramite / acInfo / Entrar) par LAGATAR errors ────────────────────────────
//  Errors jo pehle sirf reload / Aceptar karte the: Internal Server Error (HTTP 500 — relay.js) aur ICP ka "Se ha producido un error" page (bot.js, CITA_PRE_FAIL).
//    error #1                  : pehle jaisa (500: sirf page reload; error page: Aceptar) — IP wahi
//    error #PX_PRE_LIMIT (2)   : FORAN IP change (W: pxWPick, R: pxRPick; proxy OFF ho to sirf cookies clear) + cookies clear + Provincia page se restart; phir ginti 0
//  Ginti 0 tab hoti hai jab Con Cl@ve (pasarela) page ya NIE page tak pahunch jayen (CITA_PRE_OK / CITA_CLAVE_OK), IP badalne ke baad, ya PX_FAIL_STALE_MS (20 min) koi error na aaye.
//  Har error ek hi baar ginta hai: uid (webRequest requestId / page ka timeOrigin) wahi ho to dobara nahi (waqt ki khidki NAHI — warna 1 s ke reload ke baad ka dusra 500 nigal liya jata).
//  Jo errors pehle se IP badalte hain (ERR_* network / HTTP 407 / 502 / 503 / 504 / 429 / WAF page) unka apna hisaab hai — yahan nahi ginte (double rotate na ho).
var PX_PRE_LIMIT = 2;
var PXP = { n: 0, lastAt: 0, lastUid: '', lastRes: null };
function pxPreHit(tabId, reason, uid, cb) {
  var now = Date.now();
  if (PXP.lastAt && now - PXP.lastAt > PX_FAIL_STALE_MS) PXP.n = 0;                          // zanjeer toot gayi — agla error "pehla"
  if (uid && PXP.lastRes && PXP.lastUid === uid) { cb && cb(PXP.lastRes); return; }          // wahi event dobara report hua — dobara nahi gina
  PXP.n++; PXP.lastAt = now; PXP.lastUid = uid || '';
  var n = PXP.n, canRot = !!(PX.enabled && PX.list.length), hit = n >= PX_PRE_LIMIT;
  var base = pxValidBase(LAST_ICP_BASE) ? LAST_ICP_BASE : (typeof BASE_URL !== 'undefined' ? BASE_URL : 'https://icp.administracionelectronica.gob.es/icpplus/index.html');
  var res = { ok: true, action: hit ? 'rotate' : 'count', n: n, px: canRot, base: base };
  PXP.lastRes = res;
  var why = 'Con Cl@ve se pehle error #' + n + ' (' + reason + ')';
  PX.lastReason = why + (hit ? ' — lagatar error: ' + (canRot ? 'IP change + cookies clear + Provincia se restart' : 'proxy OFF: sirf cookies clear + Provincia se restart') : ' — pehli baar: pehle jaisa (reload / Aceptar)');
  try { pxPublish(why); } catch (e) {}
  cb && cb(res);
  if (!hit) return;
  PXP.n = 0;                                                                                 // naye IP / restart ke baad ginti 0 se (lastRes dedup ke liye rehta hai)
  var work = function () {
    pxWipeCookies(function () {
      if (canRot) { PX.lastRotate = 0; pxRotate(why + ' — lagatar error, IP change', tabId, true, false, base); }      // pxRotate: IP badal kar 500 ms baad tab ko base URL par
      else setTimeout(function () { try { if (typeof tabId === 'number') chrome.tabs.update(tabId, { url: base, active: true }); } catch (e) {} }, 600);
    });
  };
  if (PX.enabled && PX.list.length && PX.mode !== 'home' && typeof pxGoHome === 'function') pxGoHome('Con Cl@ve se pehle error', work); else work();    // booking IP par ho to pehle home IP
}
function pxPreOk() { PXP.n = 0; PXP.lastAt = 0; PXP.lastUid = ''; PXP.lastRes = null; }

// IP sach mein connect hui? (naya proxy apply hone ke baad site tak ek chhoti request nikal kar dekho)
// ok = server se koi bhi HTTP response aaya (proxy auth + tunnel + TLS sab chal gaya). 3 koshish x 7s.
function pxVerify(cb) {
  var url = (typeof BASE_URL !== 'undefined' ? BASE_URL : 'https://icp.administracionelectronica.gob.es/icpplus/index.html');
  var tries = 0;
  (function attempt() {
    tries++;
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var t = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, 7000);
    fetch(url, { method: 'HEAD', cache: 'no-store', credentials: 'omit', signal: ctl ? ctl.signal : undefined })
      .then(function () { clearTimeout(t); cb(true); })
      .catch(function (err) {
        clearTimeout(t);
        console.log('[PROXY] verify try ' + tries + ' failed: ' + (err && err.message));
        if (tries >= 3) cb(false); else setTimeout(attempt, 700);
      });
  })();
}

// office open => BOOKING IP.
// v108: count office-open par NAHI — IP ka count tab hota hai jab flow Con Cl@ve ke baad "Solicitar cita" tak pahunchta hai (pxCountUse).
// Jo booking IP 5 se kam use hui hai wahi dobara lagti hai (sticky); 5 poori ho gayi / flag ho gayi to agli FRESH IP.
// done(ok): ok=true sirf tab jab nayi IP VERIFY ho chuki ho (ya proxy OFF/skip). bot.js ok=false par aage nahi barhta.
function pxBook(reason, done) {
  if (!PX.enabled || !PX.list.length || !PX.split) { done && done(true); return; }
  if (PX.bookBusy) { done && PX.bookWaiters.push(done); return; }
  PX.bookBusy = true;
  PX.lastBook = Date.now();
  var finish = function (ok) {
    PX.bookBusy = false;
    var w = PX.bookWaiters.splice(0); w.unshift(done);
    w.forEach(function (f) { try { f && f(ok); } catch (e) {} });
  };
  var attempt = 0;
  (function go() {
    attempt++;
    var slot, reused = false;
    if (pxSlotValid(PX.book) && pxUsesOf(PX.book.idx, PX.book.sess) < PX_DAILY_LIMIT) {
      slot = PX.book; reused = true;
    } else {
      slot = pxNextFresh();
    }
    if (!slot) {
      PX.lastReason = 'booking ke liye koi fresh IP nahi (sirf 1 fixed proxy / sab ka limit poora) — IP nahi badli';
      console.log('[PROXY] BOOK skipped: ' + PX.lastReason);
      pxPublish(PX.lastReason); finish(true); return;
    }
    var uses = pxUsesOf(slot.idx, slot.sess);
    PX.book = { idx: slot.idx, sess: slot.sess, uses: uses };
    PX.bookCount++;
    PX.mode = 'book';
    PX.cur = { idx: slot.idx, sess: slot.sess };
    PX.rotations++;
    PX.lastReason = (reason || 'office open') + ' → booking IP ' + (reused ? '(same IP) ' : '(NAYI IP) ') + uses + '/' + PX_DAILY_LIMIT + ' used';
    console.log('[PROXY] BOOK → ' + PX.list[slot.idx].host + ' (' + PX.lastReason + ')');
    pxApply(function () {
      pxPublish('IP connect ho rahi hai — verify...');
      pxVerify(function (ok) {
        if (ok) { pxPublish('booking IP connected ✅ ' + uses + '/' + PX_DAILY_LIMIT); pxFetchIp(); finish(true); return; }
        PX.book = null; // connect nahi hui => ye IP chhodo, agli fresh IP try karo
        if (!pxHasRand(PX.list[slot.idx])) pxMarkBadGw(slot.idx);   // v2.29.2: fixed proxy connect nahi hui => 5 min skip (warna pxNextFresh wahi dobara deta, 3 koshish ek hi mari hui proxy par)
        if (attempt < 3) { PX.lastReason = 'IP connect nahi hui — agli IP try'; go(); }
        else {
          PX.lastReason = 'booking IP connect NAHI hui (3 koshish) — reload IP par wapas';
          PX.mode = 'home'; PX.cur = { idx: PX.home.idx, sess: PX.home.sess };
          pxApply(function () { finish(false); });
        }
      });
    });
  })();
}

// Flow Con Cl@ve ke baad "Solicitar cita" tak pahunch gaya => current booking IP ka +1 (5 par reload pool mein)
function pxCountUse() {
  if (pxRelayRole() === 'W') return pxWCountUse();   // v2.20
  if (!PX.enabled || !PX.list.length || PX.mode !== 'book' || !pxSlotValid(PX.book)) return null;
  var n = pxUsesOf(PX.book.idx, PX.book.sess) + 1;
  pxSetUses(PX.book.idx, PX.book.sess, n);
  PX.book.uses = n;
  if (n >= PX_DAILY_LIMIT) pxMarkExhausted(PX.book);
  pxPublish(n >= PX_DAILY_LIMIT ? 'IP ' + n + '/' + PX_DAILY_LIMIT + ' poori — ab reload pool mein jayegi' : '');
  return n;
}

// "no hay citas" (Salir ke bina) bar bar aaye => ye booking IP kharab: ab booking mein nahi, reload pool mein
function pxFlagIp(reason) {
  if (pxRelayRole() === 'W') { pxWRotateNow(true); return; }
  if (!PX.enabled || !PX.list.length || !pxSlotValid(PX.book)) return;
  var s = PX.book;
  pxSetUses(s.idx, s.sess, PX_DAILY_LIMIT);
  pxMarkExhausted(s);
  PX.book = null;
  PX.lastReason = (reason || 'IP flagged') + ' → booking se hata di, reload pool mein';
  pxPublish(PX.lastReason);
}


// R mobile (2-mobile relay): office-open CONFIRM hone par refresh IP ka +1. 5 poori => nayi refresh IP (purani 5x pool mein).
function pxRCountUse() {
  if (!PX.enabled || !PX.list.length) return null;
  var h = PX.home, n = pxUsesOf(h.idx, h.sess) + 1;
  pxSetUses(h.idx, h.sess, n);
  if (n < PX_DAILY_LIMIT) { pxPublish('R refresh IP ' + n + '/' + PX_DAILY_LIMIT); return { uses: n, rotated: false }; }
  pxMarkExhausted(h);
  var pk = pxRPick(), fr = pk ? { idx: pk.idx, sess: pk.sess } : { idx: h.idx, sess: pxHasRand(PX.list[h.idx]) ? pxRand() : '' };
  PX.home = fr; PX.cur = { idx: fr.idx, sess: fr.sess }; PX.mode = 'home'; PX.rotations++;
  PX.lastReason = 'R refresh IP ' + n + '/' + PX_DAILY_LIMIT + ' poori → ' + (pk ? 'nayi refresh IP (' + pk.why + ')' : 'koi allowed IP nahi — wahi');
  pxApply();
  return { uses: n, rotated: true };
}

// asli exit IP address (display ke liye, best-effort, kabhi block nahi karta). 3 endpoints x retry.
function pxFetchIp() {
  if (!PX.enabled || !PX.list.length) return;
  var key = pxSlotKey(PX.cur.idx, PX.cur.sess);
  var eps = [['https://api.ipify.org?format=json', 'json'], ['https://api64.ipify.org?format=json', 'json'], ['https://icanhazip.com', 'text']];
  var i = 0;
  (function next() {
    if (i >= eps.length || pxSlotKey(PX.cur.idx, PX.cur.sess) !== key) return;
    var ep = eps[i++], ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var t = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, 6000);
    fetch(ep[0], { cache: 'no-store', credentials: 'omit', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return ep[1] === 'json' ? r.json().then(function (j) { return j && j.ip; }) : r.text().then(function (x) { return String(x).trim(); }); })
      .then(function (ip) { clearTimeout(t); if (ip && /^[0-9a-f.:]+$/i.test(ip)) { PX.ips[key] = ip; pxPublish(''); } else next(); })
      .catch(function () { clearTimeout(t); next(); });
  })();
}

// restart => wapas wahi purani refresh (HOME) IP
function pxGoHome(reason, done) {
  if (pxRelayRole() === 'W' && PX.wPending) { pxApplyPendingW(done); return; }   // v2.20
  if (!PX.enabled || !PX.list.length || !PX.split) { done && done(); return; }
  if (PX.mode === 'home') { done && done(); return; }
  PX.mode = 'home';
  PX.cur = { idx: PX.home.idx, sess: PX.home.sess };
  PX.lastReason = (reason || 'restart') + ' → refresh (home) IP';
  console.log('[PROXY] HOME → ' + PX.list[PX.cur.idx].host + ' (' + PX.lastReason + ')');
  pxApply(done);
}

// ─── v2.29.2: PROXY TEST (device par) ─────────────────────────────────────────────────────────────────────────────────────────────
//  Popup "🧪 Test" => n proxies chuno (bundle se random / apni list ki pehli n / sab mein se random). Har ek: browser mein lagao → api.ipify.org (exit IP) → ICP site HEAD → natija storage.proxyTest.
//  Sirf tab jab bot band ho (activeProfile null): test ke dauran browser-wide proxy badalti rehti hai. Khatam / cancel / watchdog par pxApply() asli proxy wapas lagata hai (SW restart par pxLoad→pxApply bhi wahi karta hai).
//  Proxy ki user/pass result mein NAHI jati (sirf host:port).
var PX_TEST_MAX = 40, PX_TEST_TMO = 8000;
function pxTestPick(n, scope) {
  var total = PX.list.length, userN = PX.userN || 0, hasB = !!(PX.bundleN && PX.bundleOn);
  n = parseInt(n, 10); if (!(n >= 1)) n = 10; n = Math.min(n, PX_TEST_MAX);
  if (scope !== 'list' && scope !== 'all' && scope !== 'bundle') scope = hasB ? 'bundle' : 'all';
  if (scope === 'bundle' && !hasB) scope = 'all';
  var lo = scope === 'bundle' ? userN : 0, hi = scope === 'list' ? userN : total, span = Math.max(hi - lo, 0), out = [];
  if (!span) return { idxs: [], scope: scope };
  n = Math.min(n, span);
  if (scope === 'list') { for (var i = 0; i < n; i++) out.push(lo + i); return { idxs: out, scope: scope }; }
  var seen = {};
  while (out.length < n) { var j = lo + Math.floor(Math.random() * span); if (!seen[j]) { seen[j] = 1; out.push(j); } }
  out.sort(function (a, b) { return a - b; });
  return { idxs: out, scope: scope };
}
function pxTestFetch(url, head, cb) {
  PXT.netErr = '';
  var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null, done = false, t0 = Date.now();
  var t = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, PX_TEST_TMO);
  var fin = function (o) { if (done) return; done = true; clearTimeout(t); o.ms = Date.now() - t0; cb(o); };
  var why = function (e) {
    if (PXT.authN >= 2) return 'user/pass reject (407)';              // 2nd challenge = pehli dafa di hui creds bhi reject
    if (e && e.name === 'AbortError') return 'timeout ' + (PX_TEST_TMO / 1000) + 's';
    return PXT.netErr ? PXT.netErr.replace(/^net::/, '') : String((e && e.message) || e).slice(0, 60);
  };
  try {
    fetch(url, { method: head ? 'HEAD' : 'GET', cache: 'no-store', credentials: 'omit', signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (r.status === 407) { fin({ ok: false, err: 'user/pass reject (407)' }); return; }              // auth cancel hone par browser proxy ka 407 jawab hi de deta hai
        if (head) { fin({ ok: true, status: r.status }); return; }
        return r.json().then(function (j) { var ip = String((j && j.ip) || ''); fin(ip && /^[0-9a-f.:]+$/i.test(ip) ? { ok: true, ip: ip } : { ok: false, err: 'jawab mein IP nahi' }); },
                             function () { fin({ ok: false, err: 'jawab JSON nahi (HTTP ' + r.status + ' — proxy ne kuch aur page diya)' }); });
      })
      .catch(function (e) {
        // net::ERR_* wala event (onErrorOccurred) fetch ke reject se kuch ms BAAD aa sakta hai — timeout / auth ke alawa 150 ms ruk kar padho
        if (!PXT.netErr && !(e && e.name === 'AbortError') && PXT.authN < 2) setTimeout(function () { fin({ ok: false, err: why(e) }); }, 150);
        else fin({ ok: false, err: why(e) });
      });
  } catch (e) { fin({ ok: false, err: why(e) }); }
}
function pxTestOne(idx, cb) {
  var p = PX.list[idx], sess = pxHasRand(p) ? pxRand() : '';
  PXT.idx = idx; PXT.sess = sess; PXT.authN = 0;
  var row = { i: idx + 1, h: p.host + ':' + p.port, ok: false, ms: 0, ip: '', site: '', sms: 0, e: '' };
  chrome.proxy.settings.set({ value: pxCfg(p), scope: 'regular' }, function () {
    var err = chrome.runtime.lastError && chrome.runtime.lastError.message;
    if (err) { row.e = 'proxy set: ' + String(err).slice(0, 50); cb(row); return; }
    setTimeout(function () {   // 200 ms: browser ka network hissa nayi proxy config utha le (set ka callback config pahunchne se pehle aa sakta hai)
      pxTestFetch('https://api.ipify.org?format=json', false, function (a) {
        row.ms = a.ms;
        if (!a.ok) { row.e = a.err; cb(row); return; }
        row.ok = true; row.ip = a.ip;
        pxTestFetch(pxBaseFor(''), true, function (b) { row.sms = b.ms; row.site = b.ok ? 'ok' : 'err'; if (!b.ok) row.se = b.err; cb(row); });
      });
    }, 200);
  });
}
function pxTestStart(n, scope, cb) {
  if (PXT.running) { cb({ ok: false, why: 'test pehle se chal raha hai' }); return; }
  if (!pxHasApi()) { cb({ ok: false, why: 'chrome.proxy API is browser mein nahi' }); return; }
  if (!PX.list.length) { cb({ ok: false, why: 'proxy list khali hai' }); return; }
  chrome.storage.local.get(['activeProfile'], function (r) {
    if (PXT.running) { cb({ ok: false, why: 'test pehle se chal raha hai' }); return; }
    if (r && r.activeProfile !== null && r.activeProfile !== undefined) { cb({ ok: false, why: 'bot chal raha hai — pehle profile STOP karo (test mein browser ki proxy badalti rehti hai)' }); return; }
    var pick = pxTestPick(n, scope);
    if (!pick.idxs.length) { cb({ ok: false, why: 'is hisse mein koi proxy nahi' }); return; }
    var idxs = pick.idxs, k = 0, rows = [], ips = {}, errs = {}, ms = [], okN = 0, siteOk = 0, startedAt = Date.now(), token = ++PXT.seq;
    PXT.running = true; PXT.cancel = false; PXT.idx = -1; PXT.authN = 0; PXT.netErr = '';
    var put = function (running) {
      var avg = ms.length ? Math.round(ms.reduce(function (a, b) { return a + b; }, 0) / ms.length) : 0;
      try {
        chrome.storage.local.set({ proxyTest: { running: running, cancelled: !!PXT.cancel, ts: startedAt, scope: pick.scope, n: idxs.length, done: rows.length, ok: okN, fail: rows.length - okN,
          siteOk: siteOk, uniq: Object.keys(ips).length, avg: avg, min: ms.length ? Math.min.apply(null, ms) : 0, max: ms.length ? Math.max.apply(null, ms) : 0, errs: errs, rows: rows.slice(-PX_TEST_MAX), userN: PX.userN || 0 } });
      } catch (e) {}
    };
    var finish = function () {
      if (!PXT.running || PXT.seq !== token) return;
      PXT.running = false; PXT.idx = -1;
      put(false);
      pxApply(function () { pxPublish('proxy test khatam — asli proxy wapas'); });
    };
    setTimeout(function () { if (PXT.running && PXT.seq === token) { PXT.cancel = true; finish(); } }, idxs.length * (2 * PX_TEST_TMO + 600) + 10000);   // watchdog: kuch atak jaye to bhi proxy / auth wapas theek
    cb({ ok: true, started: true, n: idxs.length, scope: pick.scope });
    put(true);
    (function next() {
      if (!PXT.running || PXT.seq !== token) return;
      if (PXT.cancel || k >= idxs.length) { finish(); return; }
      try {
        pxTestOne(idxs[k++], function (row) {
          if (!PXT.running || PXT.seq !== token) return;
          rows.push(row);
          if (row.ok) { okN++; ms.push(row.ms); ips[row.ip] = 1; if (row.site === 'ok') siteOk++; }
          else { var key = String(row.e || 'error'); errs[key] = (errs[key] || 0) + 1; }
          put(true);
          setTimeout(next, 120);
        });
      } catch (e) { rows.push({ i: idxs[k - 1] + 1, h: '', ok: false, ms: 0, ip: '', site: '', sms: 0, e: 'test error: ' + String((e && e.message) || e).slice(0, 50) }); setTimeout(next, 120); }
    })();
  });
}

// ── credentials for the proxy ──
try {
  chrome.webRequest.onAuthRequired.addListener(function (d, cb) {
    var tp = PXT.running ? PX.list[PXT.idx] : null;
    if (tp && d.isProxy && d.challenger && String(d.challenger.host) === String(tp.host) && Number(d.challenger.port) === Number(tp.port)) {
      // v2.29.2: proxy TEST — jo proxy abhi test ho rahi hai (host:port wahi) uski creds, PX.cur ki nahi; 3rd baar bhi maange => user/pass galat, cancel
      PXT.authN++;
      if (PXT.authN > 2) { cb({ cancel: true }); return; }
      cb({ authCredentials: pxCreds(tp, PXT.sess) }); return;
    }
    if (!d.isProxy || !PX.enabled || !PX.list.length) { cb({}); return; }
    var now = Date.now();
    if (now - PX.authFailAt > 15000) PX.authFails = 0;
    PX.authFails++; PX.authFailAt = now;
    if (PX.authFails > 3) { cb({ cancel: true }); pxRotate('proxy auth rejected (user/pass?)', d.tabId, true); return; }
    cb({ authCredentials: pxCreds(PX.list[PX.cur.idx]) });
  }, { urls: ['<all_urls>'] }, ['asyncBlocking']);
} catch (e) { console.log('[PROXY] onAuthRequired unavailable:', e && e.message); }

// ── errors → rotate ──
try {
  chrome.webRequest.onErrorOccurred.addListener(function (d) {
    if (d.type !== 'main_frame' || !PX_ERR_RE.test(d.error || '')) return;
    pxRotate(d.error, d.tabId, true, /ERR_TUNNEL|ERR_PROXY/i.test(d.error || ''));
  }, { urls: ['https://*.gob.es/*'] });
  chrome.webRequest.onCompleted.addListener(function (d) {
    if (d.type === 'main_frame' && d.statusCode === 407) pxRotate('HTTP 407 proxy auth', d.tabId, true);
    if (d.type === 'main_frame' && (d.statusCode === 502 || d.statusCode === 503 || d.statusCode === 504)) pxRotate('HTTP ' + d.statusCode + ' (too many requests / page not working)', d.tabId, true, true);
    // v2.28.2: HTTP 429 = IP block — IP par pehli baar sirf cookies clear + reload (IP wahi); usi IP par dobara to IP change (pxBlockHit). Proxy OFF ho to pehle jaisa (kuch nahi).
    if (d.type === 'main_frame' && d.statusCode === 429) { var _u429 = d.url, _t429 = d.tabId; pxLoad(function () { if (PX.enabled && PX.list.length) pxBlockHit(_t429, pxBaseFor(_u429), 'HTTP 429 (too many requests)'); }); }
  }, { urls: ['https://*.gob.es/*'] });
} catch (e) { console.log('[PROXY] webRequest unavailable:', e && e.message); }
// v2.29.2: proxy TEST ke fetch ka asli net::ERR_* code (fetch sirf "Failed to fetch" deta hai); sirf test ke dauran, ERR_ABORTED (hamara apna timeout) nahi
try {
  chrome.webRequest.onErrorOccurred.addListener(function (d) {
    if (!PXT.running || !d.error || /ERR_ABORTED/.test(d.error)) return;
    PXT.netErr = d.error;
  }, { urls: ['https://api.ipify.org/*', 'https://icp.administracionelectronica.gob.es/*'] });
} catch (e) {}

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  if (!msg) return;
  if (msg.type === 'PROXY_TEST') { pxLoad(function () { pxTestStart(msg.n, msg.scope, function (res) { reply(res); }); }); return true; }   // v2.29.2
  if (msg.type === 'PROXY_TEST_STOP') { PXT.cancel = true; reply({ ok: true }); return; }                                                    // v2.29.2
  if (msg.type === 'PROXY_APPLY') { pxLoad(function () { pxApply(); reply({ ok: true }); }); return true; }
  if (msg.type === 'PROXY_BOOK') { pxLoad(function () { pxBook(msg.reason, function (ok) { reply({ ok: ok !== false }); }); }); return true; }
  if (msg.type === 'PROXY_HOME') { pxLoad(function () { pxGoHome(msg.reason, function () { reply({ ok: true }); }); }); return true; }
  if (msg.type === 'PROXY_FLAG') { pxLoad(function () { pxFlagIp(msg.reason); reply({ ok: true }); }); return true; }
  if (msg.type === 'CITA_IP_BLOCK') {
    // bot.js WAF / "too many requests" page. msg.s = page ka HTTP status. HTTP 429 par background ka webRequest hook khud kaam karta hai (proxy ON ho to) — dobara na ginein.
    var _bt = (sender && sender.tab) ? sender.tab.id : null;
    pxLoad(function () {
      if (msg.s === 429 && PX.enabled && PX.list.length) { reply({ ok: true, action: 'sw' }); return; }
      pxBlockHit(_bt, null, 'WAF block page', function (res) { reply(res); });
    });
    return true;
  }
  if (msg.type === 'CITA_CLAVE_FAIL') {                 // v2.28.8: bot.js — pasarela (Con Cl@ve) error page
    var _ct = (sender && sender.tab) ? sender.tab.id : null;
    pxLoad(function () { pxFailTab(_ct, function (tid) { pxFailHit(tid, String(msg.r || 'error').slice(0, 20), function (res) { reply(res); }); }); });
    return true;
  }
  if (msg.type === 'CITA_CLAVE_OK') { pxFailOk(); pxPreOk(); reply({ ok: true }); return; }          // v2.28.8: NIE page (acEntrada) tak pahunch gaye — lagatar-failure ginti 0 (v2.29.0: Con Cl@ve se pehle ki ginti bhi 0)
  if (msg.type === 'CITA_PRE_FAIL') {                   // v2.29.0: bot.js — Con Cl@ve se pehle ke ICP page par error ("Se ha producido un error")
    var _pt = (sender && sender.tab) ? sender.tab.id : null;
    pxLoad(function () { pxFailTab(_pt, function (tid) { pxPreHit(tid, String(msg.r || 'error').slice(0, 20), String(msg.u || '').slice(0, 40), function (res) { reply(res); }); }); });
    return true;
  }
  if (msg.type === 'CITA_PRE_OK') { pxPreOk(); reply({ ok: true }); return; }             // v2.29.0: Con Cl@ve (pasarela) page tak pahunch gaye — Con Cl@ve se pehle ki ginti 0
  if (msg.type === 'PROXY_ROTATE') {
    // bot.js (WAF/IP-block page) ya popup "Rotate now". Bot WAF handler khud navigate karta hai => restart=false
    pxLoad(function () { PX.lastRotate = 0; pxRotate(msg.reason || 'manual', sender.tab ? sender.tab.id : null, !!msg.restart); reply({ ok: true }); });
    return true;
  }
});

chrome.storage.onChanged.addListener(function (ch, area) {
  if (area === 'local' && (ch.proxyEnabled || ch.proxyList || ch.proxySplit || ch.proxyReloadNum || ch.proxyBundle)) pxLoad(function () { pxApply(); });
});

pxLoad(function () { pxApply(); }); // service worker start / browser start
