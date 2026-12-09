// domshot.js v1 (v2.28.7) \u2014 page ka PNG, captureVisibleTab ke BAGHAIR: DOM ko SVG <foreignObject> mein daal kar canvas par.
// Kyun: captureVisibleTab ko 'activeTab' ya '<all_urls>' chahiye (popup / bot ke button se nahi milta) aur Kiwi par
//       "No active web contents to capture" bhi deta hai. Ye raasta kisi permission ke bina, kisi bhi tab par chalta hai.
// background.js: chrome.scripting.executeScript({ files: ['domshot.js'] }) se inject, phir chrome.tabs.sendMessage({ type: 'CITA_DOM_SHOT' }).
// Bot ke apne overlay (HUD / banner / W chip) screenshot mein shamil NAHI hote.
(function () {
  'use strict';
  if (window.__citaDomShotLoaded) return;
  window.__citaDomShotLoaded = true;

  var SKIP_IDS = { '__cita_hud__': 1, '__cv9b__': 1, '__rl_stat__': 1, '__cita_hud_css__': 1, '__cita_cfg__': 1 };
  var SKIP_TAGS = { script: 1, noscript: 1, style: 1, link: 1, meta: 1, template: 1, title: 1, head: 1, base: 1 };
  var PLACEHOLDER_TAGS = { iframe: 1, object: 1, embed: 1, video: 1, audio: 1 };
  var MAX_NODES = 6000, MAX_H = 12000, MAX_W = 4000, MAX_PIXELS = 12e6, MAX_SCALE = 2, TIMEOUT_MS = 20000;
  var BLANK_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

  function blobToDataUrl(blob) {
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result)); }; fr.onerror = function () { rej(new Error('read')); }; fr.readAsDataURL(blob); });
  }
  var urlCache = {};
  function inlineUrl(u) {
    if (/^data:/i.test(u)) return Promise.resolve(u);
    if (!urlCache[u]) urlCache[u] = fetch(u, { credentials: 'include', cache: 'force-cache' }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.blob(); }).then(blobToDataUrl).catch(function () { return null; });
    return urlCache[u];
  }
  function imgToDataUrl(img) {
    try {
      var c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL('image/png');
    } catch (e) { return null; }       // cross-origin => canvas tainted
  }

  // computed style ko inline 'style' attribute mein (har property: clone ka layout bilkul asli jaisa)
  function styleString(cs, tokens, fixedBox) {
    var s = '';
    for (var i = 0; i < cs.length; i++) {
      var p = cs[i], v = cs.getPropertyValue(p);
      if (!v) continue;
      if (fixedBox && /^(position|top|left|right|bottom|inset|inset-block|inset-inline|inset-block-start|inset-block-end|inset-inline-start|inset-inline-end)/.test(p)) continue;
      if (v.indexOf('url(') >= 0) {
        if (p !== 'background-image') continue;                       // list-style-image, border-image, mask, cursor ... \u2014 page se bahar ke resource, chhod do
        v = v.replace(/url\((["']?)(.*?)\1\)/g, function (m, q, u) { var k = '@@U' + tokens.length + '@@'; tokens.push(u); return 'url(' + k + ')'; });
      }
      s += p + ':' + v + ';';
    }
    return s;
  }

  function render(opts) {
    var t0 = Date.now(), tokens = [], tasks = [], nodes = 0, fixedFix = [];
    var doc = document, root = doc.documentElement, body = doc.body;
    if (!root || !body) return Promise.reject(new Error('page khali hai'));
    var sx = window.pageXOffset || 0, sy = window.pageYOffset || 0;

    function cloneNode(src) {
      if (src.nodeType === 3) return doc.createTextNode(String(src.nodeValue || '').replace(BAD_XML, ''));
      if (src.nodeType !== 1) return null;
      var tag = src.tagName.toLowerCase();
      if (SKIP_TAGS[tag]) return null;
      if (src.id && SKIP_IDS[src.id]) return null;
      var cs = getComputedStyle(src);
      if (cs.display === 'none') return null;
      if (++nodes > MAX_NODES) throw new Error('page bahut bada (' + MAX_NODES + '+ elements)');
      var dst, i;
      if (PLACEHOLDER_TAGS[tag]) {                                      // iframe / video ... \u2014 khali dibba, wahi size
        dst = doc.createElement('div');
        dst.setAttribute('style', styleString(cs, tokens, false) + 'background-color:#eeeeee;' + (cs.display === 'inline' ? 'display:inline-block;' : ''));   // replaced element inline hota hai par width/height maanta hai \u2014 div ko inline-block
        return dst;
      }
      if (tag === 'canvas') {
        dst = doc.createElement('img'); var cu = null; try { cu = src.toDataURL('image/png'); } catch (e) {}
        dst.setAttribute('src', cu || BLANK_GIF); dst.setAttribute('style', styleString(cs, tokens, false)); return dst;
      }
      dst = src.cloneNode(false);
      // events / purane attribute hatao (SVG image mein vaise bhi chalte nahi, par XML saaf rahe)
      for (i = dst.attributes.length - 1; i >= 0; i--) { var an = dst.attributes[i].name; if (/^on/i.test(an) || an === 'style' || an === 'srcset' || an === 'loading' || an === 'autofocus') dst.removeAttribute(an); }
      var fixed = cs.position === 'fixed';
      dst.setAttribute('style', styleString(cs, tokens, fixed));
      if (fixed) { var r = src.getBoundingClientRect(); fixedFix.push([dst, r.left + sx, r.top + sy]); }
      if (tag === 'img') {
        var du = (src.complete && src.naturalWidth) ? imgToDataUrl(src) : null;
        if (du) dst.setAttribute('src', du);
        else {
          dst.setAttribute('src', BLANK_GIF);
          if (src.currentSrc || src.src) tasks.push(inlineUrl(src.currentSrc || src.src).then(function (d) { if (d) dst.setAttribute('src', d); }));
        }
      } else if (tag === 'input') {
        var ty = (src.type || '').toLowerCase();
        if (ty === 'checkbox' || ty === 'radio') { if (src.checked) dst.setAttribute('checked', 'checked'); else dst.removeAttribute('checked'); }
        else if (ty !== 'password' && ty !== 'file') dst.setAttribute('value', String(src.value || '').replace(BAD_XML, ''));
        else dst.setAttribute('value', src.value ? '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022' : '');
        return dst;
      } else if (tag === 'textarea') {
        dst.appendChild(doc.createTextNode(String(src.value || '').replace(BAD_XML, ''))); return dst;
      } else if (tag === 'select') {
        var opts2 = src.options || [];
        for (i = 0; i < src.childNodes.length; i++) { var cc = cloneNode(src.childNodes[i]); if (cc) dst.appendChild(cc); }
        var ds = dst.querySelectorAll('option');
        for (i = 0; i < ds.length; i++) { if (opts2[i] && opts2[i].selected) ds[i].setAttribute('selected', 'selected'); else ds[i].removeAttribute('selected'); }
        return dst;
      }
      for (i = 0; i < src.childNodes.length; i++) { var ch = cloneNode(src.childNodes[i]); if (ch) dst.appendChild(ch); }
      return dst;
    }

    // page ka size + background
    var W = Math.min(MAX_W, Math.max(root.scrollWidth || 0, root.clientWidth || 0, window.innerWidth || 0));
    var Hfull = Math.max(root.scrollHeight || 0, body.scrollHeight || 0, Math.ceil(body.getBoundingClientRect().bottom + sy));
    var full = opts.full !== false;
    var H = Math.max(1, Math.min(MAX_H, full ? Hfull : (window.innerHeight || Hfull)));
    var offY = full ? 0 : sy, offX = full ? 0 : sx;
    var bg = 'rgb(255, 255, 255)', rb = getComputedStyle(root).backgroundColor, bb = getComputedStyle(body).backgroundColor;
    function opaque(c) { return c && c !== 'transparent' && !/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)/.test(c); }
    if (opaque(rb)) bg = rb; else if (opaque(bb)) bg = bb;              // page canvas ka rang: pehle html, warna body (jaisa browser karta hai)

    var bodyClone = cloneNode(body);
    if (!bodyClone) return Promise.reject(new Error('body clone nahi hua'));
    // body ko <div> bana do (foreignObject ke andar <body> nahi chalta)
    var wrap = doc.createElement('div');
    wrap.setAttribute('style', 'position:relative;margin:0;padding:0;border:0;overflow:hidden;box-sizing:border-box;width:' + W + 'px;height:' + H + 'px;background:' + bg + ';');
    var holder = doc.createElement('div');
    holder.setAttribute('style', 'position:absolute;left:' + (-offX) + 'px;top:' + (-offY) + 'px;width:' + W + 'px;margin:0;padding:0;');
    var bdiv = doc.createElement('div');
    bdiv.setAttribute('style', bodyClone.getAttribute('style') || '');
    while (bodyClone.firstChild) bdiv.appendChild(bodyClone.firstChild);
    // position:fixed => absolute (page ke asli viewport position par, document coordinates mein)
    fixedFix.forEach(function (f) {
      var st = f[0].getAttribute('style') || '';
      f[0].setAttribute('style', st + 'position:absolute;left:' + f[1] + 'px;top:' + f[2] + 'px;right:auto;bottom:auto;');
    });
    holder.appendChild(bdiv); wrap.appendChild(holder);
    // documentElement ka bhi koi child (HUD jaise) bahar hi rehta hai \u2014 hum sirf body clone karte hain

    return Promise.all(tasks).then(function () {
      // background-image tokens -> data URL (na mile to none)
      return Promise.all(tokens.map(function (u) { return inlineUrl(u); }));
    }).then(function (datas) {
      var html = new XMLSerializer().serializeToString(wrap);
      html = html.replace(/@@U(\d+)@@/g, function (m, n) { return datas[+n] || BLANK_GIF; });
      html = html.replace(BAD_XML, '');
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><foreignObject x="0" y="0" width="100%" height="100%">' + html + '</foreignObject></svg>';
      return new Promise(function (res, rej) {
        var img = new Image();
        img.onload = function () { res(img); };
        img.onerror = function () { rej(new Error('SVG image load fail (xml)')); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      }).then(function (img) {
        var dpr = Math.max(1, Math.min(MAX_SCALE, window.devicePixelRatio || 1));
        var scale = Math.min(dpr, Math.sqrt(MAX_PIXELS / (W * H)));
        if (!(scale > 0)) scale = 1;
        var c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(W * scale)); c.height = Math.max(1, Math.round(H * scale));
        var ctx = c.getContext('2d');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height);
        ctx.scale(c.width / W, c.height / H);
        ctx.drawImage(img, 0, 0, W, H);
        var dataUrl = c.toDataURL('image/png');   // tainted ho to yahan SecurityError
        if (!dataUrl || dataUrl.length < 200) throw new Error('khali PNG');
        return { ok: true, dataUrl: dataUrl, w: c.width, h: c.height, cssW: W, cssH: H, nodes: nodes, ms: Date.now() - t0, truncated: full && Hfull > H };
      });
    });
  }

  function renderWithTimeout(opts) {
    return new Promise(function (res) {
      var done = false;
      var to = setTimeout(function () { if (!done) { done = true; res({ ok: false, error: 'render timeout (' + (TIMEOUT_MS / 1000) + 's)' }); } }, TIMEOUT_MS);
      var p; try { p = render(opts || {}); } catch (e) { p = Promise.reject(e); }
      p.then(function (r) { if (!done) { done = true; clearTimeout(to); res(r); } },
             function (e) { if (!done) { done = true; clearTimeout(to); res({ ok: false, error: String((e && e.message) || e) }); } });
    });
  }
  window.__citaDomShot = renderWithTimeout;      // isolated world \u2014 page ka JS ise dekh nahi sakta

  try {
    chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
      if (!msg || msg.type !== 'CITA_DOM_SHOT') return;
      renderWithTimeout({ full: msg.full !== false }).then(function (r) { try { reply(r); } catch (e) {} });
      return true;
    });
  } catch (e) {}
})();
