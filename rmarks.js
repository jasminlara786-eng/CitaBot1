// rmarks.js — v2.29.0: R mobile ke reload seconds ka "seekhna" (PERMANENT).
//   Tay seconds (default, har minute): :01 :03 :06 :09 :12 :17 :19 :23 :28 :34 :38 :42 :46 :51 :55.
//   R jab office pehli baar OPEN dekhta hai (pichla page band tha) to us reload ka second S yahan aata hai (CITA_RMARK):
//     - S ke RM_NEAR (2) second ke andar ke tay seconds HATA diye jate hain, S daal diya jata hai (pehle se ho to wahi rehta hai) — list sorted rehti hai;
//     - chrome.storage.local 'rlMarks' = { sec: [...], n: kul notes, hits: { "17": 3 }, log: [ { s, at, rm: [hataye gaye seconds] } ] (aakhri 40) }
//       => browser band ho / extension update ho — list YAHI rehti hai. Popup ka "default par" button hi isay saaf karta hai.
//   bot.js (R) apna agla reload isi list ke seconds par karta hai (loader.js list ko har page ke config mein deta hai).
var RM_DEFAULT = [1, 3, 6, 9, 12, 17, 19, 23, 28, 34, 38, 42, 46, 51, 55];
var RM_NEAR = 2;          // "aas paas" = S se is qadar second (gol: :59 aur :01 do second ke fasle par hain)
var RM_LOG_MAX = 40;
function rmDist(a, b) { var d = Math.abs(a - b) % 60; return Math.min(d, 60 - d); }
function rmIsSec(x) { return typeof x === 'number' && x === Math.floor(x) && x >= 0 && x < 60; }
// stored value => saaf object (kharab / khali ho to default)
function rmFix(m) {
  var out = { sec: RM_DEFAULT.slice(), n: 0, hits: {}, log: [] };
  try {
    if (m && Array.isArray(m.sec) && m.sec.length && m.sec.length <= 60 && m.sec.every(rmIsSec)) {
      var seen = {}, a = [];
      m.sec.forEach(function (x) { if (!seen[x]) { seen[x] = 1; a.push(x); } });
      out.sec = a.sort(function (p, q) { return p - q; });
    }
    if (m && typeof m.n === 'number' && m.n >= 0) out.n = Math.floor(m.n);
    if (m && m.hits && typeof m.hits === 'object') Object.keys(m.hits).forEach(function (k) { var v = m.hits[k]; if (rmIsSec(+k) && typeof v === 'number' && v > 0) out.hits[k] = Math.floor(v); });
    if (m && Array.isArray(m.log)) out.log = m.log.filter(function (e) { return e && rmIsSec(e.s); }).slice(-RM_LOG_MAX);
  } catch (e) {}
  return out;
}
// S par office open mila => { m: naya object, rm: hataye gaye seconds, added: S naya tha }
function rmNote(stored, s, now) {
  var m = rmFix(stored), rm = [], had = m.sec.indexOf(s) >= 0;
  var keep = m.sec.filter(function (x) {
    if (x === s) return false;
    if (rmDist(x, s) <= RM_NEAR) { rm.push(x); return false; }
    return true;
  });
  keep.push(s); keep.sort(function (p, q) { return p - q; });
  m.sec = keep; m.n++; m.hits[s] = (m.hits[s] || 0) + 1;
  m.log.push({ s: s, at: now, rm: rm }); if (m.log.length > RM_LOG_MAX) m.log = m.log.slice(-RM_LOG_MAX);
  return { m: m, rm: rm, added: !had };
}
// background ki doosri files (relay.js: HTTP 500 par R ka reload) bhi YAHI seekhi hui list use karein — service worker ki memory mein ek copy: shuru par storage se, phir har badlav par (naya note / popup ka reset) taza.
var RM_CUR = RM_DEFAULT.slice();
function rmSetCur(v) { try { RM_CUR = rmFix(v).sec; } catch (e) { RM_CUR = RM_DEFAULT.slice(); } }
// v2.29.5.26: :01 aur :03 naye tay seconds. Jis mobile mein pehle se seekhi hui list (rlMarks) hai usmein bhi EK dafa jod do —
//   magar agar seekha hua (office-open) second unke +-2 s ke andar ho to wo nahi judta (seekha hua second ahem hai).
var RM_ADD_V26 = [1, 3];
function rmAddNew(stored) {
  var m = rmFix(stored), hit = Object.keys(m.hits).map(Number), added = [];
  RM_ADD_V26.forEach(function (x) {
    if (m.sec.indexOf(x) >= 0) return;
    if (hit.some(function (h) { return h !== x && rmDist(h, x) <= RM_NEAR; })) return;
    m.sec.push(x); added.push(x);
  });
  m.sec.sort(function (p, q) { return p - q; });
  return { m: m, added: added };
}
try {
  chrome.storage.local.get(['rlMarks', 'rlMarksAdd26'], function (r) {
    if (r && r.rlMarks && !r.rlMarksAdd26) {
      var res = rmAddNew(r.rlMarks);
      chrome.storage.local.set({ rlMarks: res.m, rlMarksAdd26: true }, function () { rmSetCur(res.m); });
      if (res.added.length) console.log('[RMARK] v2.29.5.26: naye tay seconds jode: ' + res.added.join(',') + ' → ' + res.m.sec.join(','));
    } else {
      rmSetCur(r && r.rlMarks);
    }
  });
} catch (e) {}
try { chrome.storage.onChanged.addListener(function (ch, area) { if (area === 'local' && ch && ch.rlMarks) rmSetCur(ch.rlMarks.newValue); }); } catch (e) {}
chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  if (!msg || typeof msg.type !== 'string') return;
  if (msg.type === 'CITA_RMARK') {                           // bot.js (R): office pehli baar open mila — us reload ka second
    var s = msg.s;
    if (!rmIsSec(s)) { reply({ ok: false, error: 'bad second' }); return; }
    chrome.storage.local.get(['rlMarks'], function (r) {
      var res = rmNote(r && r.rlMarks, s, Date.now());
      chrome.storage.local.set({ rlMarks: res.m }, function () {
        console.log('[RMARK] office open :' + ('0' + s).slice(-2) + (res.rm.length ? ' — hataye: ' + res.rm.join(',') : '') + ' → tay seconds: ' + res.m.sec.join(','));
        reply({ ok: true, s: s, sec: res.m.sec, rm: res.rm, added: res.added, n: res.m.n });
      });
    });
    return true;
  }
  if (msg.type === 'CITA_RMARKS_GET') {
    chrome.storage.local.get(['rlMarks'], function (r) { var m = rmFix(r && r.rlMarks); reply({ ok: true, sec: m.sec, n: m.n, hits: m.hits }); });
    return true;
  }
});
