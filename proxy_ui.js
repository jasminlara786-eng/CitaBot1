// proxy_ui.js — popup proxy section (Oxylabs list + Decodo bundle). Credentials sirf is browser ke chrome.storage.local / extension ki file mein hain.
// v2.29.2: badi list (16,000 Decodo proxies) ke liye status chhota; Decodo bundle ON/OFF; device par proxy TEST button (random N proxies: chal rahi hain ya nahi).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var en = $('pxEnabled'), list = $('pxList'), st = $('pxStatus'), sp = $('pxSplit'), rn = $('pxReloadNum'), bn = $('pxBundle'), bi = $('pxBundleInfo');
  var tb = $('pxTest'), tn = $('pxTestN'), ts = $('pxTestScope'), to = $('pxTestOut');
  if (!en || !list) return;
  var testRunning = false;

  // "aaj" hissa: chhoti list (<= 40) mein har proxy ka count (purana format); badi list mein sirf reload proxy + jo aaj use hui (baaki sab 0)
  function usedText(s) {
    if (s.used && s.used.length) return ' • aaj: ' + s.used.map(function (n, i) { return (i + 1 === s.reloadNum ? '#' + (i + 1) + '=RELOAD' : '#' + (i + 1) + '=' + n + '/' + s.limit); }).join(' ');
    var rl = s.reloadNum || 1, parts = ['#' + rl + '=RELOAD'], nz = s.usedNz || [];
    nz.forEach(function (p) { if (p[0] + 1 !== rl) parts.push('#' + (p[0] + 1) + '=' + p[1] + '/' + s.limit); });
    var more = (s.usedN || 0) - nz.length; if (more > 0) parts.push('(+' + more + ' aur)');
    return ' • aaj: ' + parts.join(' ') + (s.usedN ? ' (baaki 0/' + s.limit + ')' : ' (abhi koi proxy use nahi hui)') + (s.fullN ? ' • ' + s.fullN + ' IP 5/5 poori' : '');
  }
  function render(s) {
    if (!s) { st.textContent = 'Status: —'; return; }
    if (!s.api) { st.textContent = '❌ chrome.proxy API is browser mein available nahi — proxy extension se set nahi ho sakti'; st.style.color = '#cc1133'; return; }
    st.style.color = '#0044aa';
    st.textContent = (s.enabled ? '🟢 ON' : '⚪ OFF') + ' • proxy ' + (s.total ? (s.idx + 1) + '/' + s.total : '0') +
      (s.bundleN ? ' (list ' + (s.userN || 0) + ' + Decodo ' + s.bundleN + ')' : '') +
      (s.mode ? ' • ' + (s.mode === 'book' ? '📅 BOOKING IP' : '🔁 REFRESH IP') : '') + (s.host ? ' • ' + s.host : '') + ' • rotations: ' + (s.rotations || 0) + usedText(s) + (s.reloadLabel ? ' • RELOAD IP: ' + s.reloadLabel : '') + (s.bookLabel ? ' • BOOKING IP: ' + s.bookLabel + ' ' + (s.bookUses || 0) + '/' + s.limit : '') + (s.mode === 'book' ? ' • booking IP: ' + (s.bookUses || 0) + '/' + s.limit : '') + (s.pool ? ' • reload pool (5x used IPs): ' + s.pool : '') + (s.last ? ' • last: ' + s.last : '') + (s.note ? ' • ' + s.note : '');
    renderBundle(s);
  }
  function renderBundle(s) {
    if (!bi) return;
    if (!s) { bi.textContent = ''; return; }
    if (s.bundleOn === false) { bi.textContent = 'OFF — sirf upar ki list (' + (s.total || 0) + ' proxy) chal rahi hai'; bi.style.color = '#777'; return; }
    if (s.bundleN) { bi.textContent = '✅ ' + s.bundleN + ' Decodo proxies judi hain: upar ki list #1–#' + (s.userN || 0) + ' + Decodo #' + ((s.userN || 0) + 1) + '–#' + s.total + '. "Reload proxy #" mein koi bhi number likh sakte ho.'; bi.style.color = '#006633'; return; }
    bi.textContent = ''; bi.style.color = '#777';   // v2.29.5.27: Decodo bundle hata di — sirf upar ki list
  }

  // ── proxy TEST natija ──
  function hint(t) {
    var e = Object.keys(t.errs || {}).join(' ');
    if (/407|user\/pass/i.test(e)) return 'user/pass galat ya account/plan band — Oxylabs dashboard check karo';
    if (/TUNNEL_CONNECTION_FAILED|PROXY_CONNECTION_FAILED|CONNECTION_REFUSED/i.test(e)) return 'proxy server tak connect nahi hua — internet / Oxylabs IP-whitelist / port band';
    if (/EMPTY_RESPONSE|CONNECTION_CLOSED|CONNECTION_RESET/i.test(e)) return 'proxy ne connection foran band kar diya — proxy band / IP-whitelist / network';
    if (/timeout|TIMED_OUT/i.test(e)) return 'jawab nahi aaya — network slow ya proxy band';
    if (/NAME_NOT_RESOLVED/i.test(e)) return 'host ka naam nahi mila (DNS / internet)';
    return '';
  }
  function renderTest(t) {
    if (!to) return;
    if (!t) { to.textContent = ''; return; }
    var live = !!t.running && (Date.now() - (t.ts || 0)) < 12 * 60000;
    testRunning = live;
    if (tb) tb.textContent = live ? '⏹ Rok do' : '🧪 Test';
    var head = (live ? '⏳ Test chal raha hai ' : (t.cancelled ? '⛔ Test roka gaya ' : '🧪 Test khatam ')) + t.done + '/' + t.n +
      ' • ✅ ' + t.ok + ' chal rahi • ❌ ' + t.fail + ' nahi' +
      (t.ok ? ' • alag exit IP: ' + t.uniq + ' • speed avg ' + t.avg + 'ms (min ' + t.min + ' / max ' + t.max + ') • ICP site: ' + t.siteOk + '/' + t.ok + ' OK' : '');
    var verdict = '';
    if (!live && t.done) {
      if (t.ok === t.done) verdict = '✅ SAB chal rahin (' + t.ok + '/' + t.done + ')';
      else if (t.ok === 0) verdict = '❌ KOI nahi chali — ' + (hint(t) || 'wajah neeche dekho');
      else verdict = '⚠ ' + Math.round(100 * t.ok / t.done) + '% chal rahi' + (hint(t) ? ' — ' + hint(t) : '');
    }
    var errs = Object.keys(t.errs || {}).map(function (k) { return k + ' ×' + t.errs[k]; }).join(' • ');
    var bad = (t.rows || []).filter(function (r) { return !r.ok; }).slice(0, 8).map(function (r) { return '#' + r.i + ' ' + r.h + ' → ' + r.e; }).join('\n');
    var siteBad = (t.rows || []).filter(function (r) { return r.ok && r.site === 'err'; }).slice(0, 4).map(function (r) { return '#' + r.i + ' ' + r.h + ' → ICP site: ' + (r.se || 'error'); }).join('\n');
    to.style.whiteSpace = 'pre-wrap';
    to.style.color = (!live && t.done && t.ok === 0) ? '#cc1133' : '#222';
    to.textContent = (verdict ? verdict + '\n' : '') + head + (errs ? '\nwajah: ' + errs : '') + (bad ? '\n' + bad : '') + (siteBad ? '\n' + siteBad : '');
  }

  chrome.storage.local.get(['proxyEnabled', 'proxyList', 'proxyStatus', 'proxySplit', 'proxyReloadNum', 'proxyBundle', 'proxyTest'], function (r) {
    if (rn) rn.value = r.proxyReloadNum || 1;
    sp.checked = r.proxySplit !== false;
    if (bn) bn.checked = r.proxyBundle !== false;
    en.checked = !!r.proxyEnabled; list.value = r.proxyList || ''; render(r.proxyStatus);
    if (!r.proxyStatus) st.textContent = 'API check: ' + ((chrome.proxy && chrome.proxy.settings) ? '✅ chrome.proxy available' : '❌ chrome.proxy available nahi (popup)');
    renderTest(r.proxyTest);
  });
  chrome.storage.onChanged.addListener(function (ch) {
    if (ch.proxyStatus) render(ch.proxyStatus.newValue);
    if (ch.proxyTest) renderTest(ch.proxyTest.newValue);
  });

  function save() {
    chrome.storage.local.set({ proxyEnabled: en.checked, proxyList: list.value, proxySplit: sp.checked, proxyBundle: bn ? bn.checked : true, proxyReloadNum: Math.max(1, parseInt(rn && rn.value, 10) || 1), proxyState: null }, function () {
      try { chrome.runtime.sendMessage({ type: 'PROXY_APPLY' }); } catch (e) {}
    });
  }
  $('pxSave').addEventListener('click', save);
  en.addEventListener('change', save);
  if (bn) bn.addEventListener('change', save);
  $('pxRotate').addEventListener('click', function () {
    try { chrome.runtime.sendMessage({ type: 'PROXY_ROTATE', reason: 'manual', restart: false }); } catch (e) {}
  });

  if (tb) tb.addEventListener('click', function () {
    if (testRunning) { try { chrome.runtime.sendMessage({ type: 'PROXY_TEST_STOP' }); } catch (e) {} to.textContent = '⏹ rok raha hoon (chal rahi proxy ka jawab aane tak)…'; return; }
    var n = Math.max(1, Math.min(40, parseInt(tn && tn.value, 10) || 10));
    to.style.whiteSpace = 'pre-wrap'; to.style.color = '#222'; to.textContent = '⏳ shuru…';
    try {
      chrome.runtime.sendMessage({ type: 'PROXY_TEST', n: n, scope: ts ? ts.value : 'list' }, function (res) {
        if (chrome.runtime.lastError || !res) { to.style.color = '#cc1133'; to.textContent = '❌ background jawab nahi de raha — extension reload karo'; return; }
        if (!res.ok) { to.style.color = '#cc1133'; to.textContent = '❌ ' + res.why; }
      });
    } catch (e) { to.style.color = '#cc1133'; to.textContent = '❌ ' + (e && e.message); }
  });
})();
