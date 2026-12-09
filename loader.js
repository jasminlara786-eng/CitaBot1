// loader.js v9.5 — CSP-safe, race-condition-free
// Runs FIRST (listed before bridge.js in manifest).
// Stores config in <meta> element synchronously readable by bot.js.
// Fix: activeProfile=0 is valid (falsy but not null) — use !== undefined check.

(function () {
  // ── FORCE SAME-TAB: prevent site from opening new tabs/windows ──────────
  // Override window.open → navigate current tab instead of opening new one.
  try {
    var _origOpen = window.open;
    window.open = function (url) {
      if (url) {
        try { window.location.href = url; } catch (e) {}
        return window;
      }
      return _origOpen ? _origOpen.apply(window, arguments) : null;
    };
  } catch (e) {}

  // Strip target="_blank" (and similar) from links/forms so clicks stay in this tab.
  function stripTargets(root) {
    try {
      var els = (root || document).querySelectorAll('a[target], form[target], area[target]');
      els.forEach(function (el) {
        var t = (el.getAttribute('target') || '').toLowerCase();
        if (t === '_blank' || t === '_new') {
          el.removeAttribute('target');
          var rel = (el.getAttribute('rel') || '');
          el.setAttribute('rel', rel.replace(/noopener|noreferrer/gi, '').trim());
        }
      });
    } catch (e) {}
  }
  stripTargets(document);
  // Catch dynamically-added links/buttons (site renders forms via JS)
  try {
    var _targetObs = new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        m.addedNodes && m.addedNodes.forEach(function (n) {
          if (n.nodeType === 1) stripTargets(n.parentNode || document);
        });
      });
    });
    _targetObs.observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}

  function storeConfig(cfg, isOn) {
    // Remove any old element
    var old = document.getElementById('__cita_cfg__');
    if (old) old.remove();

    var el = document.createElement('meta');
    el.id = '__cita_cfg__';
    el.setAttribute('data-cfg', JSON.stringify(cfg || {}));
    el.setAttribute('data-on', isOn ? '1' : '0');
    (document.head || document.documentElement).appendChild(el);

    // Also set on window as backup (bot.js reads both)
    try {
      window.__CITA__ = cfg || {};
      window.__CITA_ON__ = !!isOn;
    } catch(e) {}

    console.log('%c[Cita v9.5] Config ready | Prov:"' + (cfg.provinciaText || '?') +
      '" | On:' + isOn + ' | NIE:' + (cfg.nie || '?'),
      'color:#aa44ff;font-weight:bold;font-size:12px;');
  }

  var CFG_KEYS = ['citaSettings', 'allProfiles', 'activeProfile', 'ofAutoReloadEnabled', 'pktReloadSeconds', 'autoConfirmCitaEnabled', 'timeMorningEnabled', 'timeEveningEnabled', 'timeNightEnabled', 'relayEnabled', 'relayRole', 'relayStartAt', 'rlMarks', 'relayWCcm'];
  // v2.29.5.12: page bot BAND (data-on 0) haalat mein khula ho aur ab START hua (activeProfile / citaSettings aaye) => poora config dobara bana do;
  //   bot.js ye dekh kar page ek dafa reload karta hai (pehle bot isi page par ruka rehta tha jab tak koi aur page na khule).
  try {
    chrome.storage.onChanged.addListener(function (ch, area) {
      if (area !== 'local' || !(ch.activeProfile || ch.citaSettings)) return;
      var el = document.getElementById('__cita_cfg__');
      if (el && el.getAttribute('data-on') === '1') return;        // chalte bot ka config beech mein nahi badalte
      chrome.storage.local.get(CFG_KEYS, function (r) { var b = buildCfg(r); if (b.isOn) storeConfig(b.cfg, true); });
    });
  } catch (e) {}

  chrome.storage.local.get(CFG_KEYS, function (r) { var b = buildCfg(r); storeConfig(b.cfg, b.isOn); });

  function buildCfg(r) {
    var cfg = {};
    var isOn = false;

    // Fix: activeProfile can be 0 (first profile) — must check !== undefined && !== null
    var ap = r.activeProfile;
    var hasActiveProfile = (ap !== null && ap !== undefined);

    if (hasActiveProfile && r.allProfiles && r.allProfiles[ap]) {
      var p = r.allProfiles[ap];
      cfg = {
        pi: p.pi,
        profileName: p.name,
        provinciaText: p.provinciaText || '',
        tramiteText:   p.tramiteText   || '',
        oficina:       p.oficina       || '',
        oficina2:      p.oficina2      || '',
        acceso:        p.acceso        || 'SIN_CLAVE',
        conClaveMode:  p.ccmode        || 'PIN',
        certText:      p.certText      || '',
        certName:      p.certText      || '',
        nie:           p.nie           || '',
        nombre:        p.nombre        || '',
        apellido1:     p.ap1           || '',
        apellido2:     p.ap2           || '',
        fechaNacimiento: p.fnac        || '',
        pais:          p.pais          || '',
        telefono:      p.tel           || '',
        email:         p.email         || '',
        s4_start:      p.s4s           || '',
        s4_end:        p.s4e           || '',
        c4_start:      p.c4s           || '',
        c4_end:        p.c4e           || '',
        f_nie:         p.nie           || '',
        f_tel:         p.tel           || '',
        f_email:       p.email         || '',
        // ── v2.29.5.3: Telefono / Email timing (panel se — khali = bot default, 0 = foran) ──
        telPasteMs:   p.telPasteMs,
        telRemoveMs:  p.telRemoveMs,
        telRetypeMs:  p.telRetypeMs,
        emailPasteMs: p.emailPasteMs,
        step8SigMs:   p.step8SigMs,
        delayDateRange:      p.delayDateRange      !== undefined ? p.delayDateRange      : (r.citaSettings ? r.citaSettings.delayDateRange      : undefined),
        delayNieSpeed:       p.delayNieSpeed       !== undefined ? p.delayNieSpeed       : (r.citaSettings ? r.citaSettings.delayNieSpeed       : undefined),
        delayNieAfter:       p.delayNieAfter       !== undefined ? p.delayNieAfter       : (r.citaSettings ? r.citaSettings.delayNieAfter       : undefined),
      };
      isOn = true;
    } else if (r.citaSettings && Object.keys(r.citaSettings).length > 0) {
      cfg = r.citaSettings;
      isOn = hasActiveProfile;
    }

    // ── Global panel settings (not per-profile) — always attach, reliable
    // channel into bot.js since bot.js runs in the page's MAIN world and
    // cannot read chrome.storage itself. ──
    cfg.ofAutoReloadEnabled = (r.ofAutoReloadEnabled === false) ? false : true; // default ON
    cfg.pktReloadSeconds    = r.pktReloadSeconds || '';
    cfg.autoConfirmCitaEnabled = (r.autoConfirmCitaEnabled === true); // default OFF
    // ── Time-of-day preference toggles (default OFF = any time accepted) ──
    cfg.timeMorningEnabled = (r.timeMorningEnabled === true);
    cfg.timeEveningEnabled = (r.timeEveningEnabled === true);
    cfg.timeNightEnabled   = (r.timeNightEnabled === true);

    cfg.relayRole = (r.relayEnabled === true && (r.relayRole === 'R' || r.relayRole === 'W')) ? r.relayRole : '';
    // v2.29.5.3: M (doosra waiter / booking mobile) — page par bilkul W jaisa (data bhar ke R ke signal par Aceptar). Relay events background mein M_* bante hain.
    if (r.relayEnabled === true && r.relayRole === 'M') { cfg.relayRole = 'W'; cfg.relayM = true; }
    cfg.rlMarks = (r.rlMarks && Array.isArray(r.rlMarks.sec)) ? r.rlMarks.sec : null;     // v2.29.0: R ke seekhe hue reload seconds (rmarks.js) — bot.js R inhi par reload karta hai
    cfg.relayStartAt = r.relayStartAt || '';     // v2.28.4: har START par naya nishan (relay.js) — R_NEED_PROFILE / PROFILE_DATA (v2.28.5) isi par chalta hai

    // v2.29.11: R => Con Cl@ve option W wala (W ke panel ka 📌 PIN/Móvil · 🔒 Permanente · 🔐 eIdentifier) — relay.js 'relayWCcm' mein rakhta hai
    if (cfg.relayRole === 'R' && hasActiveProfile && Array.isArray(r.relayWCcm)) {
      var _wcc = String(r.relayWCcm[ap] || '').trim().toUpperCase();
      if (_wcc === 'PIN' || _wcc === 'MOVIL' || _wcc === 'PERMANENTE' || _wcc === 'CERTIFICADO') { cfg.conClaveMode = _wcc; cfg.conClaveFromW = true; }
    }
    if (cfg.relayRole === 'R' || cfg.relayRole === 'W') { cfg.acceso = 'CON_CLAVE'; if (!cfg.conClaveMode) cfg.conClaveMode = 'PIN'; }   // v2.21: reload mobile sirf Con Cl@ve; v2.29.3: 2-mobile mein W bhi (W ka flow Con Cl@ve par hai — profile mein Sin reh jaye to bhi)
    return { cfg: cfg, isOn: isOn };
  }
})();
