// hud.js v2 — Cita Bot HUD (document_start: page reload par bhi foran wapas aata hai, kabhi gayab nahi hota)
// Reload IP / Booking IP (ip + host:port + n/5) / abhi connected / har saved profile (NIE + n/5 + pending 4:00 AM) / reload pool
// v2.28.5: CONFIRMATION page (CITA CONFIRMADA / acVerificarCita / acConfirmar) par HUD + bot ka banner + W status chip NAHI dikhte,
//          aur print (Print / Save as PDF) mein kisi bhi page par nahi — confirmation page aur uska screenshot/print bilkul saaf.
(function () {
  'use strict';
  if (window !== window.top) return;
  var CK = '__cita_hud_html__', TK = '__cita_hud_min__', el = null, head = null, body = null, styleEl = null, stat = null, T0 = Date.now();
  var VER = ''; try { VER = 'v' + chrome.runtime.getManifest().version; } catch (e) {}
  // v2.29.5.16: bot ka haal (chal raha / NAHI chala + wajah / aakhri kaam) — HUD ki 2nd line, chhota karne par bhi dikhti hai
  function statusTxt() {
    var r = document.documentElement; if (!r) return '';
    var inj = r.getAttribute('data-cita-inj'), bot = r.getAttribute('data-cita-bot'), err = r.getAttribute('data-cita-err'), last = r.getAttribute('data-cita-last') || '';
    var rr = r.getAttribute('data-cita-r'), wk = r.getAttribute('data-cita-wake');   // v2.29.5.18: R ka haal + screen lock
    var ra = r.getAttribute('data-cita-ralive');   // v2.29.5.25: R reload kar raha? (har 10 s)
    var tail = (rr ? ' | ' + rr : '') + (ra ? ' | ' + ra : '') + (wk === 'on' ? ' | 🔆 screen ON' : (wk ? ' | ⚠️ screen lock nahi (' + wk + ')' : ''));
    if (err) return '❌ BOT BAND — error: ' + err;
    if (bot === 'ON') return '✅ bot ON — ' + last + tail;
    if (bot === 'OFF') return '⚪ bot OFF (START nahi hua) — ' + last;
    if (bot === 'loaded') return '⏳ bot shuru ho raha... ' + last;
    if (inj) return (Date.now() - Number(inj) > 5000) ? '❌ bot.js page par nahi chala (koi error nahi mila) — extension reload karo' : '⏳ bot load ho raha...';
    return (Date.now() - T0 > 6000) ? '❌ bot inject hi nahi hua (config nahi mila) — extension reload karo' : '⏳ ...';
  }
  // Bot ke teeno on-page overlay: HUD (yahan), banner __cv9b__ (bot.js showBanner), W status chip __rl_stat__ (bot.js relayRenderStatus).
  // Stylesheet rule (!important) isliye — bot.js ka hideOverlays/showOverlays inline display badalta hai, usse takrao nahi hota,
  // aur banner/chip dobara ban jayein to bhi rule lagta rehta hai.
  var SELS = ['#__cita_hud__', '#__cv9b__', '#__rl_stat__'];
  var CSS = '@media print{' + SELS.join(',') + '{display:none!important}}' +
    ['html[data-cita-conf]', 'html[data-cita-shot]'].map(function (a) {
      return SELS.map(function (s) { return a + ' ' + s; }).join(',');
    }).join(',') + '{display:none!important}';
  var CONF_RE = /cita\s+confirmada/;
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) {} return null; }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }

  // "Confirmation page" ki pehchaan bot.js showBanner jaisi hi: URL mein acVerificarCita / acConfirmar, ya page text mein "cita confirmada"
  function isConfirmPage() {
    try {
      var p = location.pathname || '';
      if (p.indexOf('acVerificarCita') >= 0 || p.indexOf('acConfirmar') >= 0) return true;
      var b = document.body;
      return !!(b && CONF_RE.test(String(b.textContent || '').toLowerCase()));
    } catch (e) { return false; }
  }
  // <html data-cita-conf> lagao/hatao — CSS rule (upar) HUD/banner/chip ko chhupati hai
  function syncConf() {
    var root = document.documentElement;
    if (!root) return false;
    var on = isConfirmPage(), has = root.hasAttribute('data-cita-conf');
    if (on && !has) root.setAttribute('data-cita-conf', '1');
    else if (!on && has) root.removeAttribute('data-cita-conf');
    return on;
  }
  function ensureStyle() {
    var root = document.documentElement;
    if (!root) return;
    if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = '__cita_hud_css__'; styleEl.textContent = CSS; }
    if (styleEl.parentNode !== root) root.appendChild(styleEl);
  }

  function ensure() {
    var root = document.documentElement;
    if (!root) return false;
    ensureStyle(); syncConf();
    if (!el) {
      el = document.createElement('div'); el.id = '__cita_hud__';
      el.style.cssText = 'position:fixed!important;left:0!important;right:0!important;bottom:0!important;z-index:2147483647!important;background:rgba(0,16,34,.93)!important;color:#d8f3ff!important;font:13px/1.45 monospace!important;padding:6px 9px 8px!important;max-height:46vh!important;overflow:auto!important;pointer-events:none!important;white-space:pre-wrap!important;word-break:break-all!important;border-top:2px solid #00a2ff!important;box-sizing:border-box!important;text-align:left!important;direction:ltr!important';
      head = document.createElement('div');
      head.style.cssText = 'pointer-events:auto!important;font-weight:bold!important;color:#7fd4ff!important;padding:2px 0 4px!important;cursor:pointer!important';
      head.addEventListener('click', function () { ls(TK, ls(TK) === '1' ? '0' : '1'); applyMin(); });
      body = document.createElement('div');
      stat = document.createElement('div');
      stat.style.cssText = 'font-weight:bold!important;padding:0 0 4px!important;color:#ffd36d!important';
      el.appendChild(head); el.appendChild(stat); el.appendChild(body);
      var c = ss(CK); if (c) { body.innerHTML = c; }
      head.textContent = '📊 CITA BOT ' + VER + ' — tap = chhota/bada';
      applyMin();
    }
    if (el.parentNode !== root) root.appendChild(el);
    return true;
  }
  function applyMin() { if (body) body.style.display = ls(TK) === '1' ? 'none' : 'block'; }

  function hhmm(ts) { var d = new Date(ts); var h = d.getHours(), m = ('0' + d.getMinutes()).slice(-2); return (h % 12 || 12) + ':' + m + ' ' + (h < 12 ? 'AM' : 'PM'); }

  function build(p, d) {
    if (!p || !p.enabled) return '<span style="color:#ffb84d">Proxy OFF (popup mein proxy ON + Save karein)</span>';
    var lim = p.limit || 5, book = p.mode === 'book', h = '';
    h += '<b style="color:#7fd4ff">━━ IP ━━</b>\n';
    h += '🔁 <b>RELOAD IP</b>: <span style="color:#fff">' + esc(p.reloadLabel || '-') + '</span>\n';
    h += '📅 <b>BOOKING IP</b>: <span style="color:#fff">' + esc(p.bookLabel || '— (office open par lagegi)') + '</span>' + (p.bookLabel ? ' → <b>' + (p.bookUses || 0) + '/' + lim + '</b>' : '') + '\n';
    h += '▶ <b>Abhi connected</b>: <span style="color:' + (book ? '#6dff9c' : '#ffd36d') + '">' + (book ? 'BOOKING' : 'RELOAD') + '</span> ' + esc(p.curLabel || '') + ' (' + (p.curUses || 0) + '/' + lim + ')\n';
    h += '♻ <b>Reload pool (5x used)</b>: ' + (p.pool || 0);
    (p.poolList || []).forEach(function (x) { h += '\n    • ' + esc(x); });
    h += '\n<b style="color:#7fd4ff">━━ DATA (saved profiles) ━━</b>\n';
    var list = (d && d.list) || [];
    if (!list.length) h += '(koi profile NIE ke saath saved nahi)\n';
    list.forEach(function (x) {
      var full = x.uses >= (d.limit || 5), col = x.pending ? '#ff8f8f' : (x.active ? '#6dff9c' : '#d8f3ff');
      h += '<span style="color:' + col + '">' + (x.active ? '▶ ' : '  ') + esc(x.name) + ' | ' + esc(x.nie) + ' | <b>' + x.uses + '/' + (d.limit || 5) + '</b>' +
           (x.pending ? ' ⏳ PENDING — ' + hhmm(x.pending) + ' ke baad' : (full ? ' ⏳' : '')) + '</span>\n';
      h += '<span style="color:#8fb4c8">     ' + esc(x.prov) + ' / ' + esc(x.tram) + '</span>\n';
    });
    if (d && d.lastCount) h += 'ℹ ' + esc(d.lastCount);
    return h;
  }

  function pull() {
    if (!ensure()) return;
    try {
      chrome.storage.local.get(['proxyStatus', 'dataStatus'], function (r) {
        if (!ensure()) return;
        var html = build(r.proxyStatus, r.dataStatus);
        body.innerHTML = html; ss(CK, html);
      });
    } catch (e) {}
  }

  // page reload / DOM replace par HUD hat jaye to foran wapas
  function guard() {
    try { new MutationObserver(function () { if (el && el.parentNode !== document.documentElement) ensure(); }).observe(document.documentElement, { childList: true }); } catch (e) {}
  }
  ensure(); guard(); pull();
  try { chrome.storage.onChanged.addListener(function (ch, area) { if (area === 'local' && (ch.proxyStatus || ch.dataStatus)) pull(); }); } catch (e) {}
  setInterval(function () { ensure(); try { if (stat) { var t = statusTxt(); if (stat.textContent !== t) stat.textContent = t; } } catch (e) {} }, 1000);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pull);
})();
