(function () {
  'use strict';
  if (window.__CITA_ANDROID_SHIM__) return;
  window.__CITA_ANDROID_SHIM__ = true;

  var pendingChrome = {};
  var storageListeners = [];
  var cbSeq = 1;

  function safeParse(s, def) {
    try { return JSON.parse(s); } catch (e) { return def; }
  }

  window.__citaApplyNativeConfig = function (cfgJson, isOn, storageJson) {
    try {
      var cfg = typeof cfgJson === 'string' ? safeParse(cfgJson, {}) : (cfgJson || {});
      var st = typeof storageJson === 'string' ? safeParse(storageJson, {}) : (storageJson || {});
      window.__CITA__ = cfg;
      window.__CITA_ON__ = !!isOn;
      window.__OFIC_AUTO_RELOAD__ = cfg.ofAutoReloadEnabled !== false;
      window.__AUTO_CONFIRM_CITA__ = cfg.autoConfirmCitaEnabled === true;
      window.__CITA_STORAGE__ = st;
      if (cfg.pktReloadSeconds) {
        var parsedPkt = String(cfg.pktReloadSeconds).split(',')
          .map(function (s) { return parseInt(s.trim(), 10); })
          .filter(function (n) { return !isNaN(n) && n >= 0 && n <= 59; })
          .sort(function (a, b) { return a - b; });
        if (parsedPkt.length) window.__PKT_SECONDS__ = parsedPkt;
      }

      var head = document.head || document.documentElement;
      if (head) {
        var meta = document.getElementById('__cita_cfg__');
        if (!meta) {
          meta = document.createElement('meta');
          meta.id = '__cita_cfg__';
          head.appendChild(meta);
        }
        meta.setAttribute('data-cfg', JSON.stringify(cfg));
        meta.setAttribute('data-on', isOn ? '1' : '0');
      }
      if (document.documentElement) {
        document.documentElement.setAttribute('data-cita-inj', String(Date.now()));
      }
      window.dispatchEvent(new CustomEvent('__CITA_CFG_UPDATED__', { detail: { cfg: cfg, on: !!isOn } }));
    } catch (e) {}
  };

  // Callback router invoked from Kotlin
  window.__citaNativeReply = function (kind, id, payloadJson) {
    var payload = typeof payloadJson === 'string' ? safeParse(payloadJson, null) : payloadJson;
    if (kind === 'chrome') {
      var fn = pendingChrome[id];
      if (fn) {
        delete pendingChrome[id];
        try { fn(payload); } catch (e) {}
      }
      return;
    }
    if (kind === 'gm') {
      var p = payload || {};
      window.dispatchEvent(new CustomEvent('__GM_RES__', {
        detail: { id: id, text: p.text || '', error: p.error || null }
      }));
      return;
    }
    if (kind === 'bg') {
      window.dispatchEvent(new CustomEvent('__CITA_BG_RES__', {
        detail: { id: id, r: payload }
      }));
      return;
    }
    if (kind === 'shot') {
      window.dispatchEvent(new CustomEvent('__CITA_SHOT_RES__', {
        detail: { id: id, r: payload }
      }));
      return;
    }
    if (kind === 'relay') {
      window.dispatchEvent(new CustomEvent('__CITA_RELAY_RES__', {
        detail: { id: id, r: payload }
      }));
      return;
    }
    if (kind === 'proxy') {
      var px = payload || {};
      window.dispatchEvent(new CustomEvent('__CITA_PROXY_ACK__', {
        detail: { kind: px.kind || id, ok: px.ok !== false }
      }));
      return;
    }
  };

  window.__citaPushRelayEvent = function (evJson) {
    var ev = typeof evJson === 'string' ? safeParse(evJson, null) : evJson;
    if (ev) {
      window.dispatchEvent(new CustomEvent('__CITA_RELAY_EVT__', { detail: { ev: ev } }));
    }
  };

  window.__citaPushStorageUpdate = function (partialJson) {
    var partial = typeof partialJson === 'string' ? safeParse(partialJson, {}) : (partialJson || {});
    window.__CITA_STORAGE__ = window.__CITA_STORAGE__ || {};
    var changes = {};
    Object.keys(partial).forEach(function (k) {
      var oldVal = window.__CITA_STORAGE__[k];
      window.__CITA_STORAGE__[k] = partial[k];
      changes[k] = { oldValue: oldVal, newValue: partial[k] };
    });
    storageListeners.forEach(function (fn) {
      try { fn(changes, 'local'); } catch (e) {}
    });
  };

  // Chrome extension API shim
  window.chrome = window.chrome || {};
  window.chrome.runtime = window.chrome.runtime || {
    lastError: null,
    getManifest: function () { return { version: '3.0.9' }; },
    getURL: function (path) { return 'file:///android_asset/' + String(path || ''); },
    onMessage: { addListener: function () {} },
    sendMessage: function (msg, cb) {
      var reqId = 'cr_' + (cbSeq++);
      if (typeof cb === 'function') pendingChrome[reqId] = cb;
      try {
        if (window.CitaAndroid && window.CitaAndroid.onChromeMessage) {
          window.CitaAndroid.onChromeMessage(reqId, JSON.stringify(msg || {}));
        } else if (cb) {
          delete pendingChrome[reqId];
          cb(null);
        }
      } catch (e) {
        if (cb) {
          delete pendingChrome[reqId];
          cb(null);
        }
      }
    }
  };

  window.chrome.storage = window.chrome.storage || {
    local: {
      get: function (keys, cb) {
        var store = window.__CITA_STORAGE__ || {};
        try {
          if (window.CitaAndroid && window.CitaAndroid.getStorageJson) {
            var fresh = safeParse(window.CitaAndroid.getStorageJson(), null);
            if (fresh) {
              store = fresh;
              window.__CITA_STORAGE__ = fresh;
            }
          }
        } catch (e) {}
        var out = {};
        if (Array.isArray(keys)) {
          keys.forEach(function (k) { if (store[k] !== undefined) out[k] = store[k]; });
        } else if (typeof keys === 'string') {
          if (store[keys] !== undefined) out[keys] = store[keys];
        } else if (keys && typeof keys === 'object') {
          Object.keys(keys).forEach(function (k) { out[k] = store[k] !== undefined ? store[k] : keys[k]; });
        } else {
          out = Object.assign({}, store);
        }
        if (typeof cb === 'function') cb(out);
      },
      set: function (obj, cb) {
        window.__CITA_STORAGE__ = Object.assign(window.__CITA_STORAGE__ || {}, obj || {});
        if (typeof cb === 'function') cb();
      }
    },
    onChanged: {
      addListener: function (fn) { if (typeof fn === 'function') storageListeners.push(fn); }
    }
  };

  // Page-world custom events -> CitaAndroid @JavascriptInterface
  window.addEventListener('__GM_REQ__', function (e) {
    var d = (e && e.detail) || {};
    try { window.CitaAndroid.onGmXhr(String(d.id || ''), String(d.method || 'GET'), String(d.url || ''), JSON.stringify(d.data || [])); } catch (err) {}
  });

  window.addEventListener('__CITA_ALERT__', function (e) {
    var txt = (e && e.detail && e.detail.text) || '';
    try { window.CitaAndroid.onVoiceAlert(String(txt)); } catch (err) {}
  });

  window.addEventListener('__CITA_PROXY_ROTATE__', function (e) {
    var reason = (e && e.detail && e.detail.reason) || 'WAF block';
    try { window.CitaAndroid.onProxyRotate(String(reason)); } catch (err) {}
  });

  window.addEventListener('__CITA_PROXY_BOOK__', function () {
    try { window.CitaAndroid.onProxyBook(); } catch (err) {}
  });

  window.addEventListener('__CITA_PROXY_HOME__', function () {
    try { window.CitaAndroid.onProxyHome(); } catch (err) {}
  });

  window.addEventListener('__CITA_BG__', function (e) {
    var d = (e && e.detail) || {};
    try { window.CitaAndroid.onBgCall(String(d.id || ''), JSON.stringify(d.msg || {})); } catch (err) {}
  });

  window.addEventListener('__CITA_BG2__', function (e) {
    var msg = (e && e.detail && e.detail.msg) || {};
    try { window.CitaAndroid.onBgSend(JSON.stringify(msg)); } catch (err) {}
  });

  window.addEventListener('__CITA_SHOT__', function (e) {
    var d = (e && e.detail) || {};
    try {
      window.CitaAndroid.onCaptureShot(
        String(d.id || ''),
        String(d.name || ''),
        parseInt(d.part || 0, 10) || 0,
        JSON.stringify(d.crop || null)
      );
    } catch (err) {}
  });

  window.addEventListener('__CITA_RELAY__', function (e) {
    var d = (e && e.detail) || {};
    try {
      window.CitaAndroid.onRelayOp(
        String(d.id || ''),
        String(d.op || ''),
        String(d.why || ''),
        JSON.stringify(d.ev || null)
      );
    } catch (err) {}
  });
})();
