// data_manager.js v2 — data (profile) use count, daily limit, "data error" park + same-provincia/tramite profile switch
// v2.28.9: (1) profile ka data (NIE / naam / mulk / janam / provincia / tramite) badalte hi uska count + PENDING + DATA ERROR foran saaf (dataSig)
//          (2) DATA ERROR ek hi baar ke natije par nahi: 2 baar saboot (asli data par Aceptar-only + random NIE par Salir / cita) — agar asli data aaj email / office page tak
//              pahunch chuka ho (CITA_DATA_OK) to 3 baar. Pehle ek baar mein poora din ke liye band ho jata tha.
// (loaded by background.js via importScripts; PX / pxLoad / pxCountUse / pxFlagIp proxy_manager.js se aate hain)
'use strict';

var DK_LIMIT = 5; // ek profile (data) din mein max itni baar "Solicitar cita" tak pahunchega
var DK_N = 8;     // popup.js ke N (sub-profiles per person) — globalIdx = person*8 + sub
var DK_STRIKES = 2;          // v2.28.9: DATA ERROR ke liye itni baar saboot (din ke andar)
var DK_STRIKES_PROOF = 3;    // v2.28.9: asli data aaj email / office page tak pahunch chuka ho to itni baar
var DK_MIG = '2.28.9';       // v2.28.9: pehli baar chalne par purane DATA ERROR band (park) ek baar saaf

function dkDay(offset) {
  var d = new Date(Date.now() - 4 * 3600 * 1000 + (offset || 0) * 86400000); // din 04:00 AM par badalta hai
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
// data error ke baad data agle 04:00 AM (local) tak band
function dkNext4am() {
  var n = new Date(), t = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 4, 0, 0, 0);
  if (n.getTime() >= t.getTime()) t = new Date(t.getTime() + 86400000);
  return t.getTime();
}
function dkNorm(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }

// v2.28.9: profile ki "pehchan" — wohi cheezein jo site par jati hain (NIE, naam, mulk, janam) + kahan (provincia / tramite).
// tel / email / office / dates / delays badalne se count saaf NAHI hota (wo site ke pehchan-check ka hissa nahi).
function dkSig(p) {
  if (!p) return '';
  var f = function (v) { return String(v == null ? '' : v).trim().toUpperCase().replace(/\s+/g, ' '); };
  var nie = f(p.nie || p.f_nie), nom = f(p.nombre);
  if (!nie && !nom) return '';
  return [nie, nom, f(p.ap1 || p.apellido1), f(p.ap2 || p.apellido2), f(p.fnac || p.fechaNacimiento), f(p.pais), f(p.provinciaText), f(p.tramiteText)].join('|');
}

// v2.29.5.6: agla profile chuno.
//   Har jagah: NIE bhara ho, mojooda NIE se alag, aaj DATA ERROR band / 5 try poore nahi, done list (cita ho chuki) mein nahi.
//   opt.peerNie: doosre waiter ka NIE — opt.strictPeer (M) => kabhi nahi; warna (W) => sirf aakhri chara.
//   opt.anyProv: same provincia / tramite na mile to koi aur provincia / tramite (W / akela mobile). M par nahi (M sirf W wali provincia / tramite).
//   Return { j, same } ya { j: -1 }
function dkPick(all, gi, use, park, done, opt) {
  opt = opt || {};
  var cur = all[gi], today = dkDay(), peer = String(opt.peerNie || '').toUpperCase().trim(), dn = done || [];
  if (!cur) return { j: -1 };
  var curN = String(cur.nie || '').toUpperCase().trim();
  var lists = { sameA: [], sameB: [], otherA: [], otherB: [] };
  for (var step = 1; step < all.length; step++) {
    var j = (gi + step) % all.length, d = all[j];
    if (!d || !d.nie) continue;
    var n = String(d.nie).toUpperCase().trim();
    if (n === curN || dn.indexOf(n) >= 0) continue;
    if (opt.bad && opt.bad[n] && Number(opt.bad[n]) > Date.now()) continue;   // v2.29.5.6: is NIE ka DATA ERROR (kisi bhi mobile par) — 04:00 AM tak nahi
    if (park[j] && Number(park[j]) > Date.now()) continue;             // data error — 04:00 AM tak band
    var u = use[j]; if (u && u.d === today && u.n >= DK_LIMIT) continue; // aaj 5 baar ho chuka
    var isPeer = !!peer && n === peer;
    if (isPeer && opt.strictPeer) continue;
    var same = dkNorm(d.provinciaText) === dkNorm(cur.provinciaText) && dkNorm(d.tramiteText) === dkNorm(cur.tramiteText);
    if (!same && (!opt.anyProv || !String(d.provinciaText || '').trim() || !String(d.tramiteText || '').trim())) continue;
    lists[(same ? 'same' : 'other') + (isPeer ? 'B' : 'A')].push(j);
  }
  var order = ['sameA', 'sameB', 'otherA', 'otherB'];
  for (var k = 0; k < order.length; k++) if (lists[order[k]].length) return { j: lists[order[k]][0], same: order[k].indexOf('same') === 0 };
  return { j: -1 };
}
// purana naam (sirf same provincia / tramite) — pehle jaisa
function dkFindAlternative(all, gi, use, park) { return dkPick(all, gi, use, park, [], {}).j; }
// v2.28.9: jis profile ke saath count / park / strike / saboot likha hai, uska data badal gaya ho to wo sab bhool jao.
// Purani entry (sig nahi likhi thi) par abhi ka data sig ban jata hai. Return { dirty, forgot: [index...] }
function dkSweep(all, use, park, sig, strikes, okm) {
  var dirty = false, forgot = [], keys = {};
  [use, park, strikes, okm, sig].forEach(function (m) { Object.keys(m).forEach(function (k) { keys[k] = 1; }); });
  Object.keys(keys).forEach(function (k) {
    var cur = dkSig(all[k]);
    if (!sig[k]) { if (cur && (use[k] !== undefined || park[k] !== undefined || strikes[k] !== undefined || okm[k] !== undefined)) { sig[k] = cur; dirty = true; } return; }
    if (sig[k] === cur) return;
    var had = use[k] !== undefined || park[k] !== undefined || strikes[k] !== undefined || okm[k] !== undefined;
    delete use[k]; delete park[k]; delete strikes[k]; delete okm[k]; delete sig[k]; dirty = true;
    if (had) forgot.push(Number(k));
  });
  return { dirty: dirty, forgot: forgot };
}

var DK_KEYS = ['allProfiles', 'activeProfile', 'dataUse', 'dataPark', 'dataSig', 'dataStrike', 'dataOk'];
// storage parho + (data badla ho to) purani entries saaf karke wapas likho; phir cb(r) (r.dataUse / dataPark / dataSig / dataStrike / dataOk saaf shuda)
function dkLoad(cb) {
  chrome.storage.local.get(DK_KEYS, function (r) {
    r = r || {};
    var all = r.allProfiles || [];
    r.dataUse = r.dataUse || {}; r.dataPark = r.dataPark || {}; r.dataSig = r.dataSig || {}; r.dataStrike = r.dataStrike || {}; r.dataOk = r.dataOk || {};
    var sw = dkSweep(all, r.dataUse, r.dataPark, r.dataSig, r.dataStrike, r.dataOk);
    if (sw.forgot.length) {
      var names = sw.forgot.map(function (i) { var p = all[i]; return (p && (p.name || p.nie)) || ('P' + (i + 1)); }).join(', ');
      DK_LAST = 'Data badal gaya — ' + names + ': count / PENDING / DATA ERROR saaf (naya data abhi check nahi hua, foran use ho sakta hai)';
    }
    if (!sw.dirty) { cb(r); return; }
    chrome.storage.local.set({ dataUse: r.dataUse, dataPark: r.dataPark, dataSig: r.dataSig, dataStrike: r.dataStrike, dataOk: r.dataOk }, function () { cb(r); });
  });
}

// current profile OFF, phir naya profile ON (storage; loader.js har page load par allProfiles[activeProfile] se config banata hai)
// v2.29.5.6: same provincia / tramite ka alag-data profile; na ho to (W / akela) koi aur provincia / tramite — R W ke START se khud wahi.
//   M: sirf W wali provincia / tramite, W ka NIE kabhi nahi; na ho => M band (W doosri provincia start kare to M khud us ka alag-NIE profile).
function dkSwitch(reason, cb) {
  dkLoad(function (r) {
    var all = r.allProfiles || [], gi = r.activeProfile;
    if (gi === null || gi === undefined || !all[gi]) { cb && cb(-1); return; }
    chrome.storage.local.get(['relayEnabled', 'relayRole', 'relayWActiveNie', 'relayMActiveNie', 'doneNies', 'badNies'], function (x) {
      var role = x.relayEnabled === true ? (x.relayRole || '') : '';
      var done = (x.doneNies || []).map(function (v) { return String(v || '').toUpperCase().trim(); });
      var opt = role === 'M' ? { peerNie: x.relayWActiveNie, strictPeer: true, anyProv: false }
              : { peerNie: role === 'W' ? x.relayMActiveNie : '', strictPeer: false, anyProv: true };
      opt.bad = x.badNies || {};
      var pk = dkPick(all, gi, r.dataUse || {}, r.dataPark || {}, done, opt), j = pk.j;
      if (j < 0) {
        try { if (role === 'M' && typeof rlSend === 'function') rlSend({ type: 'M_ACTIVE', idx: null, nie: '' }).catch(function () {}); } catch (e) {}
        cb && cb(-1); return;
      }
      var d = all[j];
      var cs = (typeof rlSettingsOf === 'function') ? rlSettingsOf(d) : { pi: d.pi, profileName: d.name, provinciaText: d.provinciaText, tramiteText: d.tramiteText, nie: d.nie, f_nie: d.nie, nombre: d.nombre };
      chrome.storage.local.set({ activeProfile: null }, function () {                     // 1) purana OFF
        chrome.storage.local.set({                                                        // 2) naya ON
          activeProfile: j, activePerson: Math.floor(j / DK_N), botStopped: false, botStoppedOficina: '', citaSettings: cs
        }, function () {
          var how = pk.same ? 'same provincia / tramite' : ('DOOSRI provincia / tramite: ' + (d.provinciaText || '') + ' / ' + String(d.tramiteText || '').slice(0, 30));
          console.log('[DATA] profile switch ' + gi + ' → ' + j + ' (' + reason + ') — ' + how);
          DK_LAST_SWITCH = { from: gi, to: j, same: !!pk.same, at: Date.now() };
          try { showNotification('cita_switch', '🔁 Profile badal diya', (all[gi].name || ('P' + gi)) + ' → ' + (d.name || ('P' + j)) + ' (' + how + ')\n' + reason, true); } catch (e) {}
          try { if (role === 'M' && typeof rlSend === 'function') rlSend({ type: 'M_ACTIVE', idx: j, nie: String(d.nie || '').toUpperCase().trim() }).catch(function () {}); } catch (e) {}
          cb && cb(j, !!pk.same);
        });
      });
    });
  });
}
var DK_LAST_SWITCH = null;
// v2.29.5.6: DATA ERROR wala NIE (banday ka data kharab) — W aur M dono par 04:00 AM tak koi nahi chunega. { NIE: until }
function dkMarkBad(nie, until) {
  var n = String(nie || '').toUpperCase().trim(); if (!n) return;
  chrome.storage.local.get(['badNies'], function (r) {
    var b = r.badNies || {}, now = Date.now();
    Object.keys(b).forEach(function (k) { if (!(Number(b[k]) > now)) delete b[k]; });
    b[n] = until; chrome.storage.local.set({ badNies: b });
    try { if (typeof rlSend === 'function' && typeof RL !== 'undefined' && RL.enabled && (RL.role === 'W' || RL.role === 'M')) rlSend({ type: 'W_BAD', nie: n, until: until }).catch(function () {}); } catch (e) {}   // M se M_BAD ban kar jata hai
  });
}

var DK_LAST = '';
// HUD ke liye: har saved profile (NIE ke saath) ki aaj ki try-ginti + pending (04:00 AM tak) status
function dkPublish(extra) {
  if (extra && extra.lastCount) DK_LAST = extra.lastCount;
  dkLoad(function (r) {
    var gi = r.activeProfile, all = r.allProfiles || [], use = r.dataUse || {}, park = r.dataPark || {}, day = dkDay(), now = Date.now();
    var list = [];
    all.forEach(function (p, i) {
      if (!p || !p.nie) return;
      var u = use[i], n = (u && u.d === day) ? u.n : 0;
      var pending = (park[i] && Number(park[i]) > now) ? Number(park[i]) : 0;
      if (pending) n = DK_LIMIT;
      list.push({ gi: i, name: p.name || ('P' + (i + 1)), nie: p.nie, prov: p.provinciaText || '', tram: String(p.tramiteText || '').slice(0, 28),
                  uses: n, active: i === gi, pending: pending || (n >= DK_LIMIT ? dkNext4am() : 0) });
    });
    var d = (gi !== null && gi !== undefined) ? all[gi] : null;
    var cu = (use[gi] && use[gi].d === day) ? use[gi].n : 0;
    var st = { gi: gi, name: d ? (d.name || ('P' + gi)) : '', nie: d ? d.nie : '', uses: cu, limit: DK_LIMIT, list: list, lastCount: DK_LAST, ts: Date.now() };
    for (var k in (extra || {})) st[k] = extra[k];
    chrome.storage.local.set({ dataStatus: st });
  });
}

// 04:00 AM par pending tamam IP + data saaf (counts, park, reload pool, booking IP)
function dkResetAll(why) {
  chrome.storage.local.set({ dataUse: {}, dataPark: {}, dataSig: {}, dataStrike: {}, dataOk: {}, ncStreak: {}, proxyDaily: {}, badNies: {}, resetDay: dkDay() }, function () {
    pxLoad(function () {
      PX.daily = {}; PX.exhausted = []; PX.exPtr = 0; PX.book = null;
      pxPublish('04:00 AM reset: pending IP + data saaf');
      dkPublish({ lastCount: '04:00 AM reset — pending IP aur data hata diye (' + why + ')' });
    });
  });
}
function dkCheckReset() {
  chrome.storage.local.get(['resetDay'], function (r) { if (r.resetDay !== dkDay()) dkResetAll('naya din'); else dkPublish(); });
}
// v2.28.9: pehli baar (is version par) chalne par purane DATA ERROR band (park) + unki 5/5 ginti ek baar saaf — jis profile ka data aap pehle hi badal chuke the (sig likha hi nahi tha)
function dkMigrate(cb) {
  chrome.storage.local.get(['dkMig', 'dataPark', 'dataUse'], function (r) {
    r = r || {};
    if (r.dkMig === DK_MIG) { cb(); return; }
    var park = r.dataPark || {}, use = r.dataUse || {}, n = 0;
    Object.keys(park).forEach(function (k) { delete park[k]; delete use[k]; n++; });
    chrome.storage.local.set({ dkMig: DK_MIG, dataPark: park, dataUse: use }, function () {
      if (n) DK_LAST = 'Update ' + DK_MIG + ': purane DATA ERROR band (' + n + ') saaf kar diye — jis profile ka data aap badal chuke hain wo ab foran use ho sakta hai';
      cb();
    });
  });
}
function dkScheduleReset() { try { chrome.alarms.create('cita_reset4', { when: dkNext4am() + 3000 }); } catch (e) {} }
try {
  chrome.alarms.onAlarm.addListener(function (a) { if (a && a.name === 'cita_reset4') { dkResetAll('04:00 AM'); dkScheduleReset(); } });
  chrome.storage.onChanged.addListener(function (ch, area) {
    if (area === 'local' && (ch.allProfiles || ch.activeProfile || ch.dataUse || ch.dataPark)) dkPublish();
  });
} catch (e) {}
dkScheduleReset();
setTimeout(function () { dkMigrate(dkCheckReset); }, 1500);

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  if (!msg) return;

  // Con Cl@ve ke baad "Solicitar cita" tak pahunche => sirf IP +1 (data ka count ab Salir page par: CITA_DATA_TRY)
  if (msg.type === 'CITA_COUNT') {
    pxLoad(function () {
      var ipN = pxCountUse();
      dkPublish({ lastCount: 'IP ' + (ipN === null ? '-' : ipN + '/' + PX_DAILY_LIMIT) + (msg.probe ? ' (random-NIE probe)' : '') });
      reply({ ok: true, ipUses: ipN });
    });
    return true;
  }

  // Aakhri page par SALIR button aaya => is data ki 1 try poori (asli data, probe nahi)
  if (msg.type === 'CITA_DATA_TRY') {
    dkLoad(function (r) {
      var gi = r.activeProfile, use = r.dataUse, n = 0;
      if (gi === null || gi === undefined) { reply({ ok: true }); return; }
      var u = use[gi]; n = ((u && u.d === dkDay()) ? u.n : 0) + 1;
      use[gi] = { d: dkDay(), n: n };
      var sg = dkSig((r.allProfiles || [])[gi]); if (sg) r.dataSig[gi] = sg;
      chrome.storage.local.set({ dataUse: use, dataSig: r.dataSig }, function () {
        dkPublish({ lastCount: 'Salir page — data try ' + n + '/' + DK_LIMIT });
        if (n >= DK_LIMIT) dkSwitch('data ' + DK_LIMIT + ' try poori', function () { reply({ ok: true, switched: true, dataUses: n }); });
        else reply({ ok: true, dataUses: n });
      });
    });
    return true;
  }

  // v2.28.9: asli data (random NIE nahi) Solicitar ke baad office / date / email / review page tak pahunch gaya => is profile ka data aaj THEEK sabit hua.
  // Purane shak (strikes) saaf; agar profile DATA ERROR se band tha to wo bhi khul jata hai (data khud sabit kar chuka).
  if (msg.type === 'CITA_DATA_OK') {
    dkLoad(function (r) {
      var gi = r.activeProfile, all = r.allProfiles || [], sg = (gi !== null && gi !== undefined) ? dkSig(all[gi]) : '';
      if (!sg) { reply({ ok: true, tracked: false }); return; }
      r.dataOk[gi] = { d: dkDay(), at: Date.now() }; r.dataSig[gi] = sg;
      var hadStrikes = r.dataStrike[gi] !== undefined, hadPark = r.dataPark[gi] !== undefined;
      delete r.dataStrike[gi];
      if (hadPark) { delete r.dataPark[gi]; delete r.dataUse[gi]; }
      chrome.storage.local.set({ dataOk: r.dataOk, dataSig: r.dataSig, dataStrike: r.dataStrike, dataPark: r.dataPark, dataUse: r.dataUse }, function () {
        if (hadStrikes || hadPark) dkPublish({ lastCount: 'Data theek sabit hua (asli data office / email page tak pahunch gaya) — shak / DATA ERROR saaf' });
        reply({ ok: true, tracked: true, cleared: hadStrikes || hadPark });
      });
    });
    return true;
  }

  // current booking IP kitni baar use ho chuki (probe se pehle check: 5/5 ho to probe nahi, IP badlo)
  if (msg.type === 'CITA_IPSTATE') {
    pxLoad(function () {
      if (pxRelayRole() === 'W') { var wu = pxUsesOf(PX.cur.idx, PX.cur.sess); reply({ ok: true, uses: wu, limit: PX_DAILY_LIMIT, exhausted: wu >= PX_DAILY_LIMIT }); return; }
      if (PX.mode !== 'book' || !pxSlotValid(PX.book)) { reply({ ok: true, uses: 0, limit: PX_DAILY_LIMIT, exhausted: false }); return; }
      var u = pxUsesOf(PX.book.idx, PX.book.sess);
      reply({ ok: true, uses: u, limit: PX_DAILY_LIMIT, exhausted: u >= PX_DAILY_LIMIT });
    });
    return true;
  }

  // "no hay citas" (Salir ke bina) 2-3 baar => ye booking IP aage booking ke liye nahi
  if (msg.type === 'CITA_IP_FLAG') {
    pxLoad(function () {
      if (pxRelayRole() === 'W') { pxWRotateNow(true, function (rot, all) { reply({ ok: true, rotated: rot !== false, allDone: !!all }); }); return; }   // v2.22: W foran nayi IP
      pxFlagIp(msg.reason || 'no hay citas repeat'); reply({ ok: true });
    });
    return true;
  }
  // v2.29.5.6: data error check — nayi IP (purani IP ko 5/5 NAHI kiya; bas agli IP). W / M: agli allowed IP; akela mobile: booking IP badli.
  if (msg.type === 'CITA_IP_NEW') {
    pxLoad(function () {
      if (!PX.enabled || !PX.list.length) { reply({ ok: true, rotated: false, noProxy: true }); return; }
      if (pxRelayRole() === 'W') {
        PX.wPending = true;
        pxApplyPendingW(function (rot, all) {
          if (all) { reply({ ok: true, rotated: false, allDone: true }); return; }
          try { clearSiteCookies(function () { reply({ ok: true, rotated: rot !== false }); }); } catch (e) { reply({ ok: true, rotated: rot !== false }); }
        });
        return;
      }
      pxFlagIp('data error check — nayi IP'); reply({ ok: true, rotated: true });
    });
    return true;
  }
  // v2.22: W ki IP 5/5 poori => ab nayi IP connect (cookies saaf), bot phir shuru se start
  if (msg.type === 'CITA_W_ROTATE') {
    pxLoad(function () { pxWRotateNow(false, function (rot, all) { reply({ ok: true, rotated: rot !== false, allDone: !!all }); }); });
    return true;
  }

  // Random NIE par Salir page / cita aayi (asli data par Aceptar-only page ke baad) => data par SHAK.
  // v2.28.9: ek baar mein poora din band nahi — pehle strike (DK_STRIKES, asli data aaj email / office page tak pahunch chuka ho to DK_STRIKES_PROOF) poore hon.
  // Strike poore => data 5/5 complete + 04:00 AM tak band; same provincia+tramite wala dusra profile ON (IP theek hai — uska +1 try step6 par ho chuka).
  // Dusra profile na ho to bot ruk jata hai. Jawab: { parked: false, strikes, need, proof } ya { parked: true, switchedTo }
  if (msg.type === 'CITA_DATA_ERROR') {
    dkLoad(function (r) {
      var all = r.allProfiles || [], gi = r.activeProfile, park = r.dataPark, use = r.dataUse, strikes = r.dataStrike;
      var hasGi = (gi !== null && gi !== undefined), nm = (hasGi && all[gi]) ? (all[gi].name || ('P' + gi)) : 'profile';
      var day = dkDay(), sg = hasGi ? dkSig(all[gi]) : '';
      var proof = !!(hasGi && r.dataOk[gi] && r.dataOk[gi].d === day), need = proof ? DK_STRIKES_PROOF : DK_STRIKES;
      if (hasGi && sg) {
        var st = strikes[gi]; if (!st || st.d !== day) st = { d: day, n: 0 };
        st.n++; strikes[gi] = st; r.dataSig[gi] = sg;
        // v2.29.5.6: saboot poore — magar PEHLE ek dafa IP badal ke asli data se dobara (IP ka masla na ho). Usi din dobara yahi natija => DATA ERROR pakka.
        if (st.n >= need && !st.ipr) {
          st.ipr = Date.now(); st.n = need - 1; strikes[gi] = st;
          chrome.storage.local.set({ dataStrike: strikes, dataSig: r.dataSig }, function () {
            dkPublish({ lastCount: 'Data par shak ' + need + '/' + need + ' — ' + nm + ': PEHLE IP badal ke ek dafa asli data se check (phir bhi error => DATA ERROR pakka)' });
            reply({ ok: true, parked: false, ipRetry: true, strikes: need, need: need, proof: proof });
          });
          return;
        }
        if (st.n < need) {
          chrome.storage.local.set({ dataStrike: strikes, dataSig: r.dataSig }, function () {
            dkPublish({ lastCount: 'Data par shak ' + st.n + '/' + need + (msg.r ? ' (' + String(msg.r).slice(0, 20) + ')' : '') + ' — ' + nm + ' abhi band NAHI' +
                        (proof ? ' (asli data aaj email / office page tak pahunch chuka)' : '') + '; asli data se dobara try' });
            reply({ ok: true, parked: false, strikes: st.n, need: need, proof: proof });
          });
          return;
        }
        delete strikes[gi];
      }
      var until = dkNext4am();
      if (hasGi) { park[gi] = until; use[gi] = { d: day, n: DK_LIMIT }; if (sg) r.dataSig[gi] = sg; }
      if (hasGi && all[gi] && all[gi].nie) dkMarkBad(all[gi].nie, until);      // v2.29.5.6: doosre waiter (W / M) ko bhi — wo is NIE ko nahi chunega
      chrome.storage.local.set({ dataPark: park, dataUse: use, dataSig: r.dataSig, dataStrike: strikes }, function () {
        var hhmm = new Date(until).toLocaleString();
        try { showNotification('cita_data_error', '⚠️ DATA ERROR', nm + ' ka data error aa raha hai — 5/5 complete, ' + hhmm + ' (4:00 AM) ke baad dobara use hoga.', true); } catch (e) {}
        try { if (chrome.tts) chrome.tts.speak('Data error aa raha hai', { rate: 1.0, enqueue: false }); } catch (e) {}
        dkSwitch('data error (IP badal ke bhi) — ' + nm + ' 4:00 AM tak band', function (j, same) {
          var finish = function () {
            dkPublish({ lastCount: 'DATA ERROR pakka (IP badal ke bhi) — ' + nm + ' 5/5, ' + hhmm + ' tak band' + (j >= 0 ? (same ? ' • same provincia / tramite ka naya profile ON' : ' • same provincia / tramite mein koi nahi — DOOSRI provincia / tramite ka profile ON') : ' • koi aur profile nahi — bot ruka, 4:00 AM ke baad START karein') });
            reply({ ok: true, parked: true, switchedTo: j, same: !!same });
          };
          if (j < 0) chrome.storage.local.set({ activeProfile: null, citaSettings: null }, finish); else finish();
        });
      });
    });
    return true;
  }
});
