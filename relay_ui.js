// relay_ui.js — popup 2-mobile relay settings
(function () {
  var $ = function (id) { return document.getElementById(id); };
  if (!$('rlEnabled')) return;
  // v2.29.1: "Failed to fetch" akela kuch nahi batata — Chromium ka asli net error (s.net) aur proxy-control (s.ctl) se wajah likho
  function why(s) {
    var net = String(s.net || ''), err = String(s.err || s.error || '');
    // v2.29.5.3: W / M par 127.0.0.1 = apna hi mobile — relay Termux wale mobile par chal raha hai to yahan USKA Wi-Fi IP chahiye
    if ((s.role === 'W' || s.role === 'M') && /\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(String(s.url || ''))) return ' → ' + s.role + ' par URL 127.0.0.1 hai — ye sirf Termux wale mobile par chalta hai. Yahan Termux mobile ka Wi-Fi IP likho (Termux screen: "W / M mobile ke extension mein URL")';
    // v2.29.5.11: Auto-connect — URL khud badalta hai
    if (s.auto && (s.role === 'W' || s.role === 'M') && !/HTTP 401/.test(err)) return ' → 🔄 Auto-connect R ka naya pata khud dhoond raha hai (R par start_relay_net.sh chalu rakho, R ka internet ON)';
    // v2.29.5.10: internet relay (Cloudflare tunnel) ke apne sabab
    var pub = /^https?:\/\/[^\/:]*[a-z][^\/:]*\.[a-z]{2,}(:|\/|$)/i.test(String(s.url || ''));
    if (pub) {
      if (/NAME_NOT_RESOLVED/.test(net) || /HTTP (404|530)/.test(err)) return ' → tunnel ka ye URL ab zinda nahi — R mobile par start_relay_net.sh dobara chalao (har restart par NAYA https://….trycloudflare.com aata hai) aur naya URL W / M mein daalo';
      if (/HTTP (502|503|504)/.test(err)) return ' → tunnel chal raha hai magar R mobile par relay.py band hai — Termux mein start_relay_net.sh dobara chalao';
      if (/HTTP 401/.test(err)) return ' → token galat — W / M ka Token wahi likho jo R par start_relay_net.sh mein diya';
      if (/PROXY|TUNNEL/.test(net) || /HTTP 403/.test(err)) return ' → request Oxylabs proxy se ja rahi hai — extension Save dabao / doosri proxy extension band karo';
      if (/INTERNET_DISCONNECTED|TIMED_OUT/.test(net) || (!net && /abort/i.test(err))) return ' → is mobile ka internet ya R mobile ka internet band / bahut slow';
    }
    if (s.ctl === 'controlled_by_other_extensions') return ' → ⚠️ browser ka proxy kisi DOOSRI extension ke control mein hai (wo LAN ko bypass nahi karti) — us extension ko band karo';
    if (/CONNECTION_REFUSED/.test(net)) return ' → us IP par relay nahi chal raha (Termux mein relay chalu hai? IP / port sahi?)';
    if (/ADDRESS_UNREACHABLE|NETWORK_UNREACHABLE|INTERNET_DISCONNECTED|NETWORK_CHANGED|NAME_NOT_RESOLVED|TIMED_OUT/.test(net) || (!net && /abort/i.test(err))) return ' → R tak raasta nahi: W aur R ek hi Wi-Fi par? (router mein AP isolation? W mobile data par to nahi?)';
    if (/EMPTY_RESPONSE|CONNECTION_CLOSED|CONNECTION_RESET|PROXY|TUNNEL/.test(net)) return ' → request proxy se ja rahi lagti hai — LAN ke liye proxy bypass nahi chal raha (doosri proxy extension band karo)';
    return '';
  }
  // v2.29.11: R — W ka Con Cl@ve option (R par yahi button dabta hai) status mein dikhao
  var lastS = null, wccTxt = '';
  function ccLabel(m) { return m === 'CERTIFICADO' ? '🔐 eIdentifier' : m === 'PERMANENTE' ? '🔒 Permanente' : (m === 'PIN' || m === 'MOVIL') ? '📌 Cl@ve Móvil/PIN' : ''; }
  function loadWcc() {
    chrome.storage.local.get(['relayWCcm', 'activeProfile'], function (r) {
      var a = Array.isArray(r.relayWCcm) ? r.relayWCcm : [], ap = r.activeProfile, txt = '';
      if (typeof ap === 'number' && a[ap]) txt = ccLabel(a[ap]);
      else { var u = []; a.forEach(function (m) { var l = ccLabel(m); if (l && u.indexOf(l) < 0) u.push(l); }); txt = u.join(' / '); }
      wccTxt = txt; render(lastS);
    });
  }
  // v2.29.5.11: Auto-connect ka haal
  function autoTxt(s) {
    if (!s || !s.auto) return '';
    if (s.role === 'R') return ' • 🔄 Auto: R par "bash start_relay_net.sh 8787 TOKEN" chalao';
    var d = s.disc; if (!d) return ' • 🔄 Auto: R ka pata dhoond raha hai...';
    var mins = function (ms) { return ms >= 0 ? Math.round(ms / 60000) + ' min' : '?'; };
    if (d.ok) return ' • 🔄 Auto: ' + (d.via === 'wifi' ? '📶 Wi-Fi seedha (tez)' : '🌐 internet (Cloudflare)') + ' — R ka announcement ' + mins(d.age) + ' purana';
    return ' • 🔄 Auto ❌ ' + (d.err || '') ;
  }
  function render(s) {
    lastS = s;
    var st = $('rlStatus');
    if (!s || !s.enabled) { st.textContent = 'Status: ⚪ OFF'; return; }
    // v2.29.5.10: internet relay par token zaroori (URL kisi ke haath lag jaye to bhi relay na chhede)
    var tokWarn = (((s.auto && s.role !== 'R') || /^https?:\/\/[^\/:]*[a-z][^\/:]*\.[a-z]{2,}(:|\/|$)/i.test(String(s.url || ''))) && String(($('rlToken') && $('rlToken').value) || '').trim().length < 8) ? '⚠️ internet relay par Token lazmi (kam az kam 8 akshar, R wala hi) • ' : '';
    function p(x) { return x === null || x === undefined ? '❌' : (x < 45000 ? '🟢' : '🟠'); }
    st.textContent = tokWarn + (s.ok ? '🟢 relay connected' : '❌ relay nahi mila: ' + (s.err || '') + (s.net ? ' [' + s.net + ']' : '') + why(s) + (s.url ? ' (URL ' + s.url + ')' : '')) + ' • role ' + s.role +
      (s.peers ? ' • R ' + p(s.peers.R) + ' W ' + p(s.peers.W) + ' M ' + (('M' in s.peers) ? p(s.peers.M) : '❔ (Termux relay.py purana)') : '') + (s.last ? ' • last: ' + s.last : '') + (s.peerIp ? ' • dusre mobile ki IP: ' + s.peerIp : '') +
      (s.role === 'R' ? ' • Con Cl@ve option (W se): ' + (wccTxt || 'abhi nahi aaya') : '') + autoTxt(s);
  }
  chrome.storage.local.get(['relayEnabled', 'relayRole', 'relayUrl', 'relayToken', 'relayStatus', 'relayAuto'], function (r) {
    $('rlEnabled').checked = !!r.relayEnabled; $('rlRole').value = r.relayRole || ''; if ($('rlAuto')) $('rlAuto').checked = !!r.relayAuto;
    $('rlUrl').value = r.relayUrl || ''; $('rlToken').value = r.relayToken || ''; render(r.relayStatus);
    loadWcc();
  });
  chrome.storage.onChanged.addListener(function (ch) { if (ch.relayStatus) render(ch.relayStatus.newValue); if (ch.relayWCcm || ch.activeProfile) loadWcc(); });

  // ── v2.29.5.4: W → M data status, M ka auto-start, relay dhoondo ──
  function hhmm(t) { try { var d = new Date(t); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2); } catch (e) { return ''; } }
  function renderM() {
    chrome.storage.local.get(['relayEnabled', 'relayRole', 'relayMData', 'relayMNeed', 'relayMStart', 'relayMAck', 'relayMActiveNie', 'relayScan'], function (r) {
      var el = $('rlMData'); if (!el) return;
      var t = [];
      if (r.relayEnabled && r.relayRole === 'M') {
        if (r.relayMData) t.push('📥 W se data: ✅ ' + (r.relayMData.n || 0) + ' profile mila (' + hhmm(r.relayMData.at) + ')');
        if (r.relayMNeed && (!r.relayMData || r.relayMNeed.at > r.relayMData.at)) t.push('⏳ W se data maang raha hai — koshish ' + r.relayMNeed.tries + ' (' + hhmm(r.relayMNeed.at) + ') — W ka relay ON / connected hai?');
        if (!r.relayMData && !r.relayMNeed) t.push('📥 W se data: abhi nahi aaya');
        if (r.relayMStart) t.push(r.relayMStart.txt + ' (' + hhmm(r.relayMStart.at) + ')');
      } else if (r.relayEnabled && r.relayRole === 'W') {
        t.push(r.relayMAck ? ('📤 M ko data: ✅ ' + (r.relayMAck.n || 0) + ' profile mila (' + hhmm(r.relayMAck.at) + ')') : '📤 M ko data: M ne abhi tak confirm nahi kiya (M connected nahi?)');
        if (r.relayMActiveNie) t.push('▶ M abhi NIE ' + r.relayMActiveNie + ' chala raha hai');
      }
      var sc = r.relayScan;
      if (sc && Date.now() - sc.at < 10 * 60000) {
        if (sc.busy) t.push('🔍 relay dhoond raha hai ' + (sc.base || '') + (sc.of ? ' (' + sc.i + '/' + sc.of + ')' : '') + '...');
        else if (sc.found && sc.tokenBad) t.push('🔍 relay ' + sc.found + ' par mila magar TOKEN galat');
        else if (sc.found) t.push('🔍 relay ' + sc.found + ' par mila' + (sc.changed ? ' — URL khud badal diya ✅' : ''));
        else if (sc.none) t.push('🔍 relay nahi mila (' + (sc.bases || []).join('.x, ') + '.x) — Termux chal raha hai? AP isolation?');
      }
      el.textContent = t.join('\n');
      el.style.display = t.length ? 'block' : 'none';
      if ($('rlMPull')) $('rlMPull').style.display = (r.relayEnabled && r.relayRole === 'M') ? 'block' : 'none';
    });
  }
  renderM();
  try { chrome.runtime.sendMessage({ type: 'RELAY_M_CHECK' }, function () { void chrome.runtime.lastError; }); } catch (e) {}   // M: panel khulte hi W se data check
  chrome.storage.onChanged.addListener(function (ch) {
    if (ch.relayMData || ch.relayMNeed || ch.relayMStart || ch.relayMAck || ch.relayMActiveNie || ch.relayScan || ch.relayRole || ch.relayEnabled) renderM();
    if (ch.relayUrl && $('rlUrl')) $('rlUrl').value = ch.relayUrl.newValue || '';
    // M: W ka naya data aaya aur popup khula hai => panel dobara khulo (purana data autosave se W ka data na mitaye)
    if (ch.relayMData && ch.relayMData.newValue && (!ch.relayMData.oldValue || ch.relayMData.oldValue.hash !== ch.relayMData.newValue.hash)) {
      chrome.storage.local.get(['relayRole', 'relayEnabled'], function (r) { if (r.relayEnabled && r.relayRole === 'M') { window.__CITA_SKIP_AUTOSAVE__ = true; setTimeout(function () { location.reload(); }, 300); } });
    }
  });
  // v2.29.5.5: M — "📥 W ka data lo" (sab persons ke profiles, wahi naam / number)
  function pullMsg(t, c) { var e = $('rlMPullMsg'); if (!e) return; e.textContent = t; e.style.color = c || '#004466'; e.style.display = t ? 'block' : 'none'; }
  try { var _pm = sessionStorage.getItem('__rlPullMsg'); if (_pm) { sessionStorage.removeItem('__rlPullMsg'); pullMsg(_pm.replace(' — panel dobara khul raha hai...', ''), '#006633'); } } catch (e) {}   // reload ke baad bhi dikhe
  if ($('rlMPull')) $('rlMPull').addEventListener('click', function () {
    var b = $('rlMPull'), names = ['Fahad', 'Tayyab', 'Adnan', 'Waqar'];
    b.disabled = true; b.textContent = '⏳ W se data aa raha hai...';
    pullMsg('⏳ W se poora data maang raha hai (10 s tak)...', '#665500');
    chrome.runtime.sendMessage({ type: 'RELAY_M_PULL' }, function (r) {
      void chrome.runtime.lastError;
      b.disabled = false; b.textContent = '📥 W ka data lo (sab profiles)';
      if (r && r.ok) {
        var per = (r.per || []).map(function (n, i) { return names[i] + ' ' + n; }).join(' · ');
        pullMsg('✅ W ka data M par save: ' + r.n + ' profile (' + per + ')' + (r.cached ? ' — ⚠️ W abhi offline, relay ki aakhri copy (' + Math.round((r.wAgeMs || 0) / 60000) + ' min purani)' : '') + ' — panel dobara khul raha hai...', '#006633');
        try { sessionStorage.setItem('__rlPullMsg', document.getElementById('rlMPullMsg').textContent); } catch (e) {}
        window.__CITA_SKIP_AUTOSAVE__ = true;                       // purana DOM W ka data na mitaye
        setTimeout(function () { location.reload(); }, 1800);
      } else {
        pullMsg('❌ W ka data nahi mila: ' + ((r && r.error) || 'jawab nahi'), '#aa0000');
      }
    });
  });
  if ($('rlScan')) $('rlScan').addEventListener('click', function () {
    $('rlStatus').textContent = '🔍 relay dhoond raha hai (1 subnet ~15 s)...';
    save(function () {
      chrome.runtime.sendMessage({ type: 'RELAY_SCAN' }, function (r) {
        void chrome.runtime.lastError;
        $('rlStatus').textContent = r && r.ok ? ('✅ relay mila: ' + r.url + (r.changed ? ' — URL badal diya' : ' (URL pehle se sahi)')) : ('❌ ' + ((r && r.error) || 'jawab nahi'));
        renderM();
      });
    });
  });
  function save(cb) {
    chrome.storage.local.set({ relayEnabled: $('rlEnabled').checked, relayRole: $('rlRole').value, relayUrl: $('rlUrl').value.trim(), relayToken: $('rlToken').value.trim(), relayAuto: !!($('rlAuto') && $('rlAuto').checked) }, function () {
      try { chrome.runtime.sendMessage({ type: 'RELAY_APPLY' }); } catch (e) {}
      cb && cb();
    });
  }
  $('rlSave').addEventListener('click', function () { save(); });
  $('rlEnabled').addEventListener('change', function () { save(); });
  if ($('rlAuto')) $('rlAuto').addEventListener('change', function () { save(); });
  $('rlTest').addEventListener('click', function () {
    $('rlStatus').textContent = 'Test chal raha hai...';
    save(function () {
      setTimeout(function () {
        chrome.runtime.sendMessage({ type: 'RELAY_TEST' }, function (r) {
          void chrome.runtime.lastError;
          $('rlStatus').textContent = r && r.ok ? '✅ relay mil gaya' : '❌ ' + ((r && r.error) || 'jawab nahi') + (r && r.net ? ' [' + r.net + ']' : '') + (r ? why(r) : '') + (r && r.url ? ' (URL ' + r.url + ')' : '');
        });
      }, 300);
    });
  });
})();

// v2.29.0 — R mobile ke reload seconds: office jis second par open mila wo yaad rakha jata hai (rmarks.js), aas paas (+-2 s) ke tay seconds hat jate hain.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  if (!$('rmShow') || !$('rmReset')) return;
  var DEF = [1, 3, 6, 9, 12, 17, 19, 23, 28, 34, 38, 42, 46, 51, 55];
  function fmt(a) { return a.map(function (s) { return ':' + ('0' + s).slice(-2); }).join(' '); }
  function render(m) {
    var ok = m && Array.isArray(m.sec) && m.sec.length;
    var sec = ok ? m.sec : DEF, n = ok ? (m.n || 0) : 0;
    var hits = ''; if (ok && m.hits) hits = Object.keys(m.hits).sort(function (a, b) { return m.hits[b] - m.hits[a] || a - b; }).slice(0, 6).map(function (k) { return ':' + ('0' + k).slice(-2) + '×' + m.hits[k]; }).join(' ');
    $('rmShow').textContent = 'R reload seconds (' + sec.length + '): ' + fmt(sec) + (n ? ' • office ' + n + ' dafa open mila (' + hits + ')' : ' • default — abhi kuch seekha nahi');
  }
  chrome.storage.local.get(['rlMarks'], function (r) { render(r.rlMarks); });
  chrome.storage.onChanged.addListener(function (ch) { if (ch.rlMarks) render(ch.rlMarks.newValue); });
  $('rmReset').addEventListener('click', function () { chrome.storage.local.remove('rlMarks', function () { render(null); }); });
})();

// v2.29.0 — laal page (cert error) ka aakhri haal (certfix.js "certfixLast" likhta hai)
(function () {
  var $ = function (id) { return document.getElementById(id); };
  if (!$('cfShow')) return;
  var ST = { clear: 'history + cache clear, reload', proceed: 'Advanced → Proceed ki koshish', manual: '⚠️ Proceed haath se dabao (notification / Telegram gaya)' };
  function render(c) {
    if (!c || !c.stage) { $('cfShow').textContent = '🔒 Laal page (cert error): abhi tak koi nahi aaya'; return; }
    var t = ''; try { t = new Date(c.at || Date.now()).toLocaleTimeString('en-GB'); } catch (e) {}
    $('cfShow').textContent = '🔒 Aakhri laal page ' + t + ' — ' + (c.host || '?') + ' (' + String(c.err || '').replace('net::', '') + '): ' + (c.how === 'proceed' ? '✅ Proceed ho gaya' : (ST[c.stage] || c.stage));
  }
  chrome.storage.local.get(['certfixLast'], function (r) { render(r.certfixLast); });
  chrome.storage.onChanged.addListener(function (ch) { if (ch.certfixLast) render(ch.certfixLast.newValue); });
})();

// v2.18 — Telegram settings
(function () {
  var $ = function (id) { return document.getElementById(id); };
  if (!$('tgToken')) return;
  var NEW_TOKEN = '9089216628:AAGEmI7szEETb56V9fm1j7wys5eHb8tv654', OLD_TOKEN = '8719883446:AAFlexq84IZMbWev2a8w3b9nz0Z1ubYMcuw';
  chrome.storage.local.get(['tgToken', 'tgChatId', 'tgEnabled'], function (r) {
    $('tgEnabled').checked = r.tgEnabled !== false;
    $('tgToken').value = (!r.tgToken || r.tgToken === OLD_TOKEN) ? NEW_TOKEN : r.tgToken;
    $('tgChat').value = r.tgChatId || '6830263206';
  });
  function save(cb) {
    chrome.storage.local.set({ tgEnabled: $('tgEnabled').checked, tgToken: $('tgToken').value.trim(), tgChatId: $('tgChat').value.trim() }, function () { $('waStatus').textContent = '✅ saved'; cb && cb(); });
  }
  $('waSave').addEventListener('click', function () { save(); });
  $('tgEnabled').addEventListener('change', function () { save(); });
  $('waResetDone').addEventListener('click', function () { chrome.runtime.sendMessage({ type: 'RESET_DONE_NIES' }, function () { void chrome.runtime.lastError; $('waStatus').textContent = '♻️ done list khali'; }); });
  $('waTest').addEventListener('click', function () {
    save(function () {
      $('waStatus').textContent = 'bhej raha hoon (30s tak)...';
      var done = false;
      var tm = setTimeout(function () { if (!done) $('waStatus').textContent = '⚠️ 30s mein jawab nahi aaya — extension reload karke dobara try karo'; }, 30000);
      chrome.runtime.sendMessage({ type: 'WA_TEST' }, function (r) {
        done = true; clearTimeout(tm); void chrome.runtime.lastError;
        $('waStatus').textContent = r && r.ok ? '✅ Telegram par bhej diya (' + (r.via === 'relay' ? 'Termux relay se' : 'seedha') + ')' : '⚠️ ' + ((r && r.error) || 'nahi gaya');
      });
    });
  });
})();

(function () {
  var b = document.getElementById('shotTest'); if (!b) return;
  b.addEventListener('click', function () {
    var st = document.getElementById('shotTestSt'); st.textContent = 'Screenshot le raha hoon...';
    chrome.runtime.sendMessage({ type: 'TEST_SCREENSHOT' }, function (r) {
      void chrome.runtime.lastError;
      if (!r || !r.ok) { st.textContent = '❌ ' + ((r && r.error) || 'jawab nahi'); return; }
      try {
        var a = document.createElement('a'); a.href = r.dataUrl; a.download = r.filename; a.style.display = 'none';
        document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 1500);
        st.textContent = '✅ Save hui: ' + r.filename + ' — Download folder mein dekho' + (r.via === 'dom' ? ' • page khud render hua (' + r.w + '×' + r.h + ') — browser ka captureVisibleTab is tarah chalta hi nahi' : ' • asli screenshot');
      } catch (e) { st.textContent = '❌ save fail: ' + e.message; }
    });
  });
})();
