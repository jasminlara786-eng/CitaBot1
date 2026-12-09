// popup.js v93 — Issue 6 fix: collectSafe GUARDED removed (DOM=source of truth),
//                _domBelongsTo guard added to saveAll/startBot.
//                Previous fixes: v92 (Empty text/field save), v91 (oficina strict/empty),
//                v48 (_domBelongsTo anti-merge guard).

const N = 8;           // sub-profiles per person
const PERSONS = ['Fahad','Tayyab','Adnan','Waqar'];
const NP = PERSONS.length; // 4 persons

// Active person index (0-3)
let activePerson = 0;
let _domBelongsTo = 0; // tracks which person's data is currently shown in DOM (anti-merge guard)

// ── Default delay settings (milliseconds) ──
// v2.29.5.3: ms wala box — khali => '' (bot apna default lega), warna 0..9000 (0 = foran)
function msField(id){
  var el = document.getElementById(id); if (!el) return '';
  var v = String(el.value == null ? '' : el.value).trim(); if (v === '') return '';
  var n = parseInt(v, 10); if (isNaN(n)) return '';
  return Math.max(0, Math.min(9000, n));
}
const DEFAULT_DELAY_DATE      = 3000;

// ── Default values pre-filled in every new profile ──
const DEFAULT_PAIS  = 'ANGOLA';
const DEFAULT_TEL   = '+34672395482';
const DEFAULT_EMAIL = 'elsa22448@gmail.com';

// ── Quick-select lists for Teléfono and Email ──
const PHONE_LIST = [
  '+34672395482',
  '0034672395482',
  '672395482',
  '+34671886226',
  '0034671886226',
  '671886226',
  '+34671886221',
  '0034671886221',
  '671886221',
  '+34678879528',
  '0034678879528',
  '678879528',
  '+34600591562',
  '0034600591562',
  '600591562',
  '+34678442433',
  '0034678442433',
  '678442433',
];
const EMAIL_LIST = [
  'jasminlara786@gmail.com',
  'cd6458253@gmail.com',
  'bryanluis245@gmail.com',
  'daniel7869012@gmail.com',
  'jaatony689@gmail.com',
  'elsa22448@gmail.com',
  'natalia6351510@gmail.com',
];
window.PHONE_LIST = PHONE_LIST;
window.EMAIL_LIST = EMAIL_LIST;

// ── Oficina list, province-wise (Step 2 — Oficina2 picker) ──
// { "Barcelona": ["Oficina X", "Oficina Y"], "Madrid": [...] }
// Starts empty — Fahad adds oficinas per provincia from the picker's ➕ Add button.
let OFICINAS_BY_PROV = {};
window.OFICINAS_BY_PROV = OFICINAS_BY_PROV;

// Case-insensitive key lookup — returns the exact stored key matching `prov`, or null
function findOficinaProvKey(prov) {
  if (!prov) return null;
  const needle = prov.trim().toLowerCase();
  const keys = Object.keys(OFICINAS_BY_PROV);
  for (let k = 0; k < keys.length; k++) {
    if (keys[k].trim().toLowerCase() === needle) return keys[k];
  }
  return null;
}
function getOficinasForProv(prov) {
  const key = findOficinaProvKey(prov);
  return key ? OFICINAS_BY_PROV[key] : [];
}
function persistOficinasByProv() {
  chrome.storage.local.set({ oficinasByProvincia: OFICINAS_BY_PROV });
}

// ── PKT Reload Seconds ──────────────────────────────────────────────
var PKT_DEFAULT_SECONDS = '1,3,5,6,12,15,18,22,28,41,47,51,57';

function pktSecondsInit() {
  var input   = document.getElementById('pktSecondsInput');
  var saveBtn = document.getElementById('pktSecondsSave');
  var rstBtn  = document.getElementById('pktSecondsReset');
  var display = document.getElementById('pktSecondsCurrent');
  if (!input) return;

  function parseSecs(str) {
    return str.split(',').map(function(s){ return parseInt(s.trim(),10); })
      .filter(function(n){ return !isNaN(n) && n>=0 && n<=59; })
      .sort(function(a,b){return a-b;});
  }
  function showCurrent(val) {
    display.textContent = 'Active: [' + val + ']';
  }

  // Load saved value
  chrome.storage.local.get(['pktReloadSeconds'], function(r) {
    var val = r.pktReloadSeconds || PKT_DEFAULT_SECONDS;
    input.value = val;
    showCurrent(val);
  });

  saveBtn.addEventListener('click', function() {
    var raw = input.value.trim();
    var parsed = parseSecs(raw);
    if (!parsed.length) { alert('Invalid — enter numbers 0-59 comma separated'); return; }
    var joined = parsed.join(',');
    chrome.storage.local.set({ pktReloadSeconds: joined }, function() {
      input.value = joined;
      showCurrent(joined);
      saveBtn.textContent = '✅';
      setTimeout(function(){ saveBtn.textContent = '💾 Save'; }, 1200);
    });
  });

  rstBtn.addEventListener('click', function() {
    chrome.storage.local.set({ pktReloadSeconds: PKT_DEFAULT_SECONDS }, function() {
      input.value = PKT_DEFAULT_SECONDS;
      showCurrent(PKT_DEFAULT_SECONDS);
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', pktSecondsInit);
} else {
  pktSecondsInit();
}

// ── Step7 Oficina Auto Reload Toggle ────────────────────────────────
function ofReloadInit() {
  var toggle = document.getElementById('ofReloadToggle');
  var nowBtn = document.getElementById('ofReloadNowBtn');
  var status = document.getElementById('ofReloadStatus');
  if (!toggle) return;

  function paint(enabled) {
    if (enabled) {
      toggle.textContent = '✅ AUTO RELOAD: ON';
      toggle.style.background = 'linear-gradient(135deg,#00cc66,#00aa44)';
      toggle.style.color = '#fff';
      status.textContent = 'Bot khud reload karke prefer oficina dhoondega (jaisa pehle tha).';
    } else {
      toggle.textContent = '⏸ AUTO RELOAD: OFF';
      toggle.style.background = 'linear-gradient(135deg,#ff8800,#dd6600)';
      toggle.style.color = '#fff';
      status.textContent = 'Auto reload band hai. "Reload Now" dabao — reload k baad prefer oficina khud select ho kar continue ho jayega.';
    }
  }

  // Load saved value (default ON, matches original always-reload behavior)
  chrome.storage.local.get(['ofAutoReloadEnabled'], function(r) {
    var enabled = (r.ofAutoReloadEnabled !== false); // default true
    paint(enabled);
  });

  toggle.addEventListener('click', function() {
    chrome.storage.local.get(['ofAutoReloadEnabled'], function(r) {
      var cur = (r.ofAutoReloadEnabled !== false);
      var next = !cur;
      chrome.storage.local.set({ ofAutoReloadEnabled: next }, function() {
        paint(next);
        // Push the new setting live to any open bot tab immediately —
        // both the window override (used instantly) and the meta cfg element
        // (so C()/cfg-based reads, e.g. after the live tab reloads, stay in sync too)
        chrome.tabs.query({url:['https://icp.administracionelectronica.gob.es/*','https://*.gob.es/*']}, function(tabs) {
          (tabs||[]).forEach(function(tab){
            chrome.scripting.executeScript({
              target:{tabId:tab.id},
              world:'MAIN',
              func:function(v){
                window.__OFIC_AUTO_RELOAD__ = v;
                try {
                  var el = document.getElementById('__cita_cfg__');
                  if (el) {
                    var cfg = JSON.parse(el.getAttribute('data-cfg') || '{}');
                    cfg.ofAutoReloadEnabled = v;
                    el.setAttribute('data-cfg', JSON.stringify(cfg));
                  }
                } catch(e) {}
              },
              args:[next]
            }).catch(function(){});
          });
        });
      });
    });
  });

  nowBtn.addEventListener('click', function() {
    nowBtn.textContent = '⏳...';
    nowBtn.disabled = true;
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
      if (tabs && tabs[0]) chrome.tabs.reload(tabs[0].id, { bypassCache: true });
      setTimeout(function(){ nowBtn.textContent = '🔄 Reload Now'; nowBtn.disabled = false; }, 1200);
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', ofReloadInit);
} else {
  ofReloadInit();
}

// ── Time-of-Day Preference Toggles (Morning/Evening/Night) ─────────
function timePrefInit() {
  var DEFS = [
    { key: 'timeMorningEnabled', btnId: 'timeMorningToggle', label: 'MORNING', window: '06:00 – 11:50', color: '#ffaa00' },
    { key: 'timeEveningEnabled', btnId: 'timeEveningToggle', label: 'EVENING', window: '12:30 – 16:00', color: '#ff7733' },
    { key: 'timeNightEnabled',   btnId: 'timeNightToggle',   label: 'NIGHT',   window: '17:00 – 20:00', color: '#7755cc' }
  ];
  var status = document.getElementById('timePrefStatus');

  function paintOne(def, enabled) {
    var btn = document.getElementById(def.btnId);
    if (!btn) return;
    if (enabled) {
      btn.textContent = '✅ ' + def.label + ' (' + def.window + '): ON';
      btn.style.background = def.color;
      btn.style.color = '#fff';
    } else {
      btn.textContent = '⬜ ' + def.label + ' (' + def.window + '): OFF';
      btn.style.background = '#eee';
      btn.style.color = '#555';
    }
  }

  function paintStatus() {
    chrome.storage.local.get(DEFS.map(function(d){ return d.key; }), function(r) {
      var anyOn = DEFS.some(function(d){ return r[d.key] === true; });
      status.textContent = anyOn
        ? 'Bot sirf ON kiye gaye window(s) ke andar wala time pick karega.'
        : 'Koi window ON nahi — bot kisi bhi time ki date/LIBRE pick kar sakta hai.';
    });
  }

  function pushLive(key, val) {
    chrome.tabs.query({url:['https://icp.administracionelectronica.gob.es/*','https://*.gob.es/*']}, function(tabs) {
      (tabs||[]).forEach(function(tab){
        chrome.scripting.executeScript({
          target:{tabId:tab.id},
          world:'MAIN',
          func:function(k, v) {
            try {
              var el = document.getElementById('__cita_cfg__');
              if (el) {
                var cfg = JSON.parse(el.getAttribute('data-cfg') || '{}');
                cfg[k] = v;
                el.setAttribute('data-cfg', JSON.stringify(cfg));
              }
            } catch(e) {}
          },
          args:[key, val]
        }).catch(function(){});
      });
    });
  }

  DEFS.forEach(function(def) {
    var btn = document.getElementById(def.btnId);
    if (!btn) return;
    chrome.storage.local.get([def.key], function(r) { paintOne(def, r[def.key] === true); });
    btn.addEventListener('click', function() {
      chrome.storage.local.get([def.key], function(r) {
        var next = !(r[def.key] === true);
        var set = {};
        set[def.key] = next;
        chrome.storage.local.set(set, function() {
          paintOne(def, next);
          paintStatus();
          pushLive(def.key, next);
        });
      });
    });
  });

  paintStatus();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', timePrefInit);
} else {
  timePrefInit();
}

// ── acVerificarCita Auto-Confirm Toggle ─────────────────────────────
function confirmCitaInit() {
  var toggle = document.getElementById('confirmCitaToggle');
  var status = document.getElementById('confirmCitaStatus');
  if (!toggle) return;

  function paint(enabled) {
    if (enabled) {
      toggle.textContent = '✅ AUTO-CONFIRMAR: ON';
      toggle.style.background = 'linear-gradient(135deg,#00cc66,#00aa44)';
      toggle.style.color = '#fff';
      status.textContent = 'Bot checkbox tick + CONFIRMAR khud click karega. Confirm hote hi screenshot + notification hamesha jayega.';
    } else {
      toggle.textContent = '⏸ AUTO-CONFIRMAR: OFF';
      toggle.style.background = 'linear-gradient(135deg,#888,#666)';
      toggle.style.color = '#fff';
      status.textContent = 'Bot sirf checkbox tick karega, CONFIRMAR aap khud dabayen. Confirm hote hi screenshot + notification hamesha jayega.';
    }
  }

  // Load saved value (default OFF)
  chrome.storage.local.get(['autoConfirmCitaEnabled'], function(r) {
    paint(r.autoConfirmCitaEnabled === true);
  });

  toggle.addEventListener('click', function() {
    chrome.storage.local.get(['autoConfirmCitaEnabled'], function(r) {
      var cur = (r.autoConfirmCitaEnabled === true);
      var next = !cur;
      chrome.storage.local.set({ autoConfirmCitaEnabled: next }, function() {
        paint(next);
        // Push live override to any open bot tab immediately
        chrome.tabs.query({url:['https://icp.administracionelectronica.gob.es/*','https://*.gob.es/*']}, function(tabs) {
          (tabs||[]).forEach(function(tab){
            chrome.scripting.executeScript({
              target:{tabId:tab.id},
              world:'MAIN',
              func:function(v){
                window.__AUTO_CONFIRM_CITA__ = v;
                try {
                  var el = document.getElementById('__cita_cfg__');
                  if (el) {
                    var cfg = JSON.parse(el.getAttribute('data-cfg') || '{}');
                    cfg.autoConfirmCitaEnabled = v;
                    el.setAttribute('data-cfg', JSON.stringify(cfg));
                  }
                } catch(e) {}
              },
              args:[next]
            }).catch(function(){});
          });
        });
      });
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', confirmCitaInit);
} else {
  confirmCitaInit();
}

chrome.storage.local.get(['savedPhoneList','savedEmailList'], function(r){
  if (r.savedPhoneList && Array.isArray(r.savedPhoneList)) {
    r.savedPhoneList.forEach(function(v){ if (v && !PHONE_LIST.includes(v)) PHONE_LIST.push(v); });
    window.PHONE_LIST = PHONE_LIST;
  }
  if (r.savedEmailList && Array.isArray(r.savedEmailList)) {
    r.savedEmailList.forEach(function(v){ if (v && !EMAIL_LIST.includes(v)) EMAIL_LIST.push(v); });
    window.EMAIL_LIST = EMAIL_LIST;
  }
});

chrome.storage.local.get(['oficinasByProvincia'], function(r){
  if (r.oficinasByProvincia && typeof r.oficinasByProvincia === 'object') {
    OFICINAS_BY_PROV = r.oficinasByProvincia;
    window.OFICINAS_BY_PROV = OFICINAS_BY_PROV;
  }
});


// ── All 52 provinces ──
const PROVINCIAS = [
  'A Coruña','Albacete','Alicante','Almería','Araba','Asturias','Ávila',
  'Badajoz','Barcelona','Bizkaia','Burgos','Cáceres','Cádiz','Cantabria',
  'Castellón','Ceuta','Ciudad Real','Córdoba','Cuenca','Gipuzkoa','Girona',
  'Granada','Guadalajara','Huelva','Huesca','Illes Balears','Jaén',
  'La Rioja','Las Palmas','León','Lleida','Lugo','Madrid','Málaga',
  'Melilla','Murcia','Navarra','Ourense','Palencia','Pontevedra',
  'Salamanca','S.C. Tenerife','Segovia','Sevilla','Soria','Tarragona',
  'Teruel','Toledo','Valencia','Valladolid','Zamora','Zaragoza'
];

// ── Tramites by category ──
const TRAMITES_POLICIA = [
  'POLICÍA-TOMA DE HUELLAS (EXPEDICIÓN DE TARJETA) INICIAL, RENOVACIÓN, DUPLICADO Y LEY 14/2013',
  'POLICIA - RECOGIDA DE TARJETA DE IDENTIDAD DE EXTRANJERO (TIE)',
  'POLICIA- EXPEDICIÓN/RENOVACIÓN DE DOCUMENTOS DE SOLICITANTES DE ASILO',
  'POLICIA- SOLICITUD ASILO',
  'POLICIA-ASIGNACIÓN DE NIE',
  'POLICIA-ASILO INFORMACION',
  'POLICIA-AUTORIZACIÓN DE REGRESO',
  'POLICÍA-RECOGIDA CERTIFICADO Y AUTORIZACIÓN DE REGRESO',
  'POLICIA-CARTA DE INVITACIÓN',
  'POLICIA-CERTIFICADO DE REGISTRO DE CIUDADANO DE LA U.E.',
  'POLICIA-CERTIFICADOS (DE RESIDENCIA, DE NO RESIDENCIA Y DE CONCORDANCIA)',
  'POLICIA-CERTIFICADOS UE',
  'POLICIA-CERTIFICADOS Y ASIGNACION NIE',
  'POLICIA-CERTIFICADOS Y ASIGNACION NIE (NO COMUNITARIOS)',
  'POLICIA-INFORMACION DE TRÁMITES DE LA COMISARÍA DE POLICIA',
  'POLICÍA - CÉDULA DE INSCRIPCIÓN',
  'POLICÍA - SOLICITUD DE APATRIDA',
  'POLICÍA - TÍTULOS DE VIAJE',
  'POLICÍA - UCRANIA : SOLICITUD PROTECCIÓN TEMPORAL DESPLAZADOS',
  'POLICÍA TARJETA CONFLICTO UCRANIA–ПОЛІЦІЯ -КАРТКА ДЛЯ ПЕРЕМІЩЕНИХ ОСІБ ВНАСЛІДОК КОНФЛІКТУ В УКРАЇНІ',
  'POLICÍA-EXPEDICIÓN/RENOVACIÓN DE DOCUMENTOS DE SOLICITUD DE APATRIDIA',
  'Expedición de Carta de Invitación',
  'POLICÍA-EXPEDICIÓN DE TARJETAS CUYA AUTORIZACIÓN RESUELVE LA DIRECCIÓN GENERAL DE GESTIÓN MIGRATORIA',
  'POLICÍA-PRORROGA DE ESTANCIA',
  'POLICÍA-RECOGIDA DE TARJETA ROJA (PROTECCIÓN INTERNACIONAL)',
  'POLICÍA-SOLICITUD TARJETA ROJA',
  'POLICÍA-RECOGIDA DE LA TIE CUYA AUTORIZACIÓN RESUELVE LA DIRECCIÓN GENERAL DE GESTIÓN MIGRATORIA',
  'Policía-Documento acreditativo solicitante,en tramitación,de protección internacional (tarjeta roja)',
  'POLICÍA-EXP.TARJETA ASOCIADA AL ACUERDO DE RETIRADA CIUDADANOS BRITÁNICOS Y SUS FAMILIARES (BREXIT)',
  'POLICIA - OTROS TRÁMITES COMISARIA',
  'POLICIA - COMUNICACIÓN DE CAMBIO DE DOMICILIO',
  'POLICIA - CERTIFICADOS CONCORDANCIA',
  'POLICÍA-ASIGNACIÓN NIE NO RESIDENTE NO COMUNITARIO',
  'POLICÍA-CERTIFICADOS (RESIDENCIA Y CONCORDANCIA)',
  'POLICÍA-SOLICITUD ASILO',
  'Asignación de N.I.E.',
  'Certificado de residente o no residente',
  'CERTIFICADOS UE',
  // Illes Balears specific
  'ASILO - PRIMERA CITA-provincia de Madrid',
  // Murcia specific
  'POLICIA-Asignación de NIE - Murcia',
  'POLICIA-Autorización de Regreso - Murcia',
  'POLICIA-Expedición de Carta de Invitación - Murcia',
  // Cádiz specific
  'POLICIA-CERTIFICADOS Y ASIGNACION NIE',
  'POLICIA-CERTIFICADOS Y ASIGNACION NIE (NO COMUNITARIOS)',
  'POLICÍA-CONSULTA N.º DE NIE ASIGNADO',
  'POLICÍA-DECLARACIÓN DE ENTRADA',
  'POLICÍA - PRORROGA DE ESTANCIA CON VISADO',
  'POLICÍA - PRORROGA DE ESTANCIA SIN VISADO',
];

const TRAMITES_EXTRANJERIA = [
  'ACCESO A 1ª AUT. DE RESIDENCIA DE LARGA DURACIÓN Y LARGA DURACIÓN UE',
  'ASIGNACION NIE CIUDADANOS COMUNITARIOS',
  'AUT. DE RESIDENCIA TEMPORAL POR CIRCUNS. EXCEPCIONALES POR ARRAIGO',
  'AUTORIZACIONES DE TRABAJO POR ESTUDIOS',
  'AUTORIZACIONES DE RESIDENCIA TEMPORAL Y PERMANENTE DE FAMILIAR DE CIUDADANO DE LA UNION EUROPEA',
  'AUTORIZACIONES DE RESIDENCIA TEMPORAL POR MOTIVOS DE ARRAIGO Y OTRAS CIRCUNSTANCIAS EXCEPCIONALES',
  'AUTORIZACIONES DE TRABAJO, RENOVACIONES, PRÓRROGAS Y MODIFICACIONES',
  'AUTORIZACIÓN DE REGRESO',
  'AUTORIZACIÓN DE RESIDENCIA DE MENORES O INCAPACITADOS NACIDOS EN ESPAÑA',
  'AUTORIZACIÓN DE RESIDENCIA DE MENORES O INCAPACITADOS NO NACIDOS EN ESPAÑA',
  'AUTORIZACIÓN DE RESIDENCIA TEMPORAL POR REAGRUPACIÓN FAMILIAR',
  'ESTANCIA POR ESTUDIOS',
  'FAMILIARES DE RESIDENTES COMUNITARIOS',
  'INFORMACIÓN',
  'MODIFICACIÓN de las SITUACIONES (sujeto legitimado EXTRANJERO)',
  'REAGRUPACIÓN FAMILIAR',
  'REGISTRO',
  'RENOVACIONES DE AUT. DE RESIDENCIA y/o AUT. DE RESIDENCIA Y TRABAJO',
  'RENOVACIONES DE RESIDENCIA',
  'RENOVACIÓN AUTORIZACIÓN RESIDENCIA POR REAGRUPACIÓN FAMILIAR',
  'Recuperación de la autorización de larga duración',
  'Renovaciones, Prórrogas y Modificaciones',
  'RESIDENCIA TEMPORAL DE FAMILIARES DE PERSONAS CON NACIONALIDAD ESPAÑOLA',
  'SOLICITUD DE AUTORIZACIONES INICIALES',
  'SOLICITUD DE AUTORIZACIONES',
  // Illes Balears specific
  'INFORMACIÓN GENERAL - IBIZA',
  'RENOVACIONES, PRÓRROGAS Y MODIFICACIONES',
  'RENOVACIONES, PRÓRROGAS O MODIFICACIONES',
  'SOLICITUD AUTORIZACIONES - IBIZA',
  'SOLICITUD AUTORIZACIONES - MALLORCA',
];

const TRAMITES_REGULARIZACION = [
  'AUTORIZACIONES EXTRAORDINARIAS: RESIDENCIA CIR. EXC. POR RAZÓN DE ARRAIGO Y ARRAIGO EXTRAORDINARIO',
];

// ── Provincia → tramite mapping (based on real icp.administracionelectronica.gob.es) ──
// Each provincia lists ONLY the tramites shown on the real website for that province.
// "_default" covers all provinces not explicitly listed.

const PT = {
  // Shorthand references
  HUELLAS: 'POLICÍA-TOMA DE HUELLAS (EXPEDICIÓN DE TARJETA) INICIAL, RENOVACIÓN, DUPLICADO Y LEY 14/2013',
  TIE: 'POLICIA - RECOGIDA DE TARJETA DE IDENTIDAD DE EXTRANJERO (TIE)',
  TIE_DGM: 'POLICÍA-RECOGIDA DE LA TIE CUYA AUTORIZACIÓN RESUELVE LA DIRECCIÓN GENERAL DE GESTIÓN MIGRATORIA',
  NIE: 'POLICIA-ASIGNACIÓN DE NIE',
  ASIGNACION_NIE: 'Asignación de N.I.E.',
  CERT_RESIDENTE: 'Certificado de residente o no residente',
  CERTS_UE_PLAIN: 'CERTIFICADOS UE',
  CARTA: 'POLICIA-CARTA DE INVITACIÓN',
  CERT_UE: 'POLICIA-CERTIFICADO DE REGISTRO DE CIUDADANO DE LA U.E.',
  CERTS: 'POLICIA-CERTIFICADOS (DE RESIDENCIA, DE NO RESIDENCIA Y DE CONCORDANCIA)',
  CERTS_UE: 'POLICIA-CERTIFICADOS UE',
  CERTS_NIE: 'POLICIA-CERTIFICADOS Y ASIGNACION NIE',
  CERTS_NIE_NC: 'POLICIA-CERTIFICADOS Y ASIGNACION NIE (NO COMUNITARIOS)',
  CEDULA: 'POLICÍA - CÉDULA DE INSCRIPCIÓN',
  PRORROGA: 'POLICÍA-PRORROGA DE ESTANCIA',
  TARJ_ROJA: 'POLICÍA-RECOGIDA DE TARJETA ROJA (PROTECCIÓN INTERNACIONAL)',
  SOL_TARJ_ROJA: 'POLICÍA-SOLICITUD TARJETA ROJA',
  DOC_ROJA: 'Policía-Documento acreditativo solicitante,en tramitación,de protección internacional (tarjeta roja)',
  BREXIT: 'POLICÍA-EXP.TARJETA ASOCIADA AL ACUERDO DE RETIRADA CIUDADANOS BRITÁNICOS Y SUS FAMILIARES (BREXIT)',
  TARJ_DGM: 'POLICÍA-EXPEDICIÓN DE TARJETAS CUYA AUTORIZACIÓN RESUELVE LA DIRECCIÓN GENERAL DE GESTIÓN MIGRATORIA',
  APATRIDIA: 'POLICÍA-EXPEDICIÓN/RENOVACIÓN DE DOCUMENTOS DE SOLICITUD DE APATRIDIA',
  EXP_CARTA_INV: 'Expedición de Carta de Invitación',
  EX_RENOV_O_MOD: 'RENOVACIONES, PRÓRROGAS O MODIFICACIONES',
  UCRANIA: 'POLICÍA TARJETA CONFLICTO UCRANIA–ПОЛІЦІЯ -КАРТКА ДЛЯ ПЕРЕМІЩЕНИХ ОСІБ ВНАСЛІДОК КОНФЛІКТУ В УКРАЇНІ',
  UCRANIA_SOL: 'POLICÍA - UCRANIA : SOLICITUD PROTECCIÓN TEMPORAL DESPLAZADOS',
  AUTOREG: 'POLICIA-AUTORIZACIÓN DE REGRESO',
  RECOG_CERT_AUTOREG: 'POLICÍA-RECOGIDA CERTIFICADO Y AUTORIZACIÓN DE REGRESO',
  INFO: 'POLICIA-INFORMACION DE TRÁMITES DE LA COMISARÍA DE POLICIA',
  ASILO_SOL: 'POLICIA- SOLICITUD ASILO',
  ASILO_EXP: 'POLICIA- EXPEDICIÓN/RENOVACIÓN DE DOCUMENTOS DE SOLICITANTES DE ASILO',
  ASILO_INFO: 'POLICIA-ASILO INFORMACION',
  ASILO_MADRID: 'ASILO - PRIMERA CITA-provincia de Madrid',
  OTROS: 'POLICIA - OTROS TRÁMITES COMISARIA',
  CAMBIO_DOM: 'POLICIA - COMUNICACIÓN DE CAMBIO DE DOMICILIO',
  TITULOS: 'POLICÍA - TÍTULOS DE VIAJE',
  SOL_APATRIDA: 'POLICÍA - SOLICITUD DE APATRIDA',
  CERT_CONC: 'POLICIA - CERTIFICADOS CONCORDANCIA',
  NIE_NO_RES: 'POLICÍA-ASIGNACIÓN NIE NO RESIDENTE NO COMUNITARIO',
  CERTS_RES_CONC: 'POLICÍA-CERTIFICADOS (RESIDENCIA Y CONCORDANCIA)',
  POL_ASILO_SOL: 'POLICÍA-SOLICITUD ASILO',
  CERT_NIE: 'POLICIA-CERTIFICADOS Y ASIGNACION NIE',
  CERT_NIE_NO_COM: 'POLICIA-CERTIFICADOS Y ASIGNACION NIE (NO COMUNITARIOS)',
  CONSULTA_NIE: 'POLICÍA-CONSULTA N.º DE NIE ASIGNADO',
  DECL_ENTRADA: 'POLICÍA-DECLARACIÓN DE ENTRADA',
  PRORROGA_CON: 'POLICÍA - PRORROGA DE ESTANCIA CON VISADO',
  PRORROGA_SIN: 'POLICÍA - PRORROGA DE ESTANCIA SIN VISADO',
  EX_ASIG_NIE_COM: 'ASIGNACION NIE CIUDADANOS COMUNITARIOS',
  // Extranjeria
  EX_ARRAIGO: 'AUT. DE RESIDENCIA TEMPORAL POR CIRCUNS. EXCEPCIONALES POR ARRAIGO',
  EX_ARRAIGO2: 'AUTORIZACIONES DE RESIDENCIA TEMPORAL POR MOTIVOS DE ARRAIGO Y OTRAS CIRCUNSTANCIAS EXCEPCIONALES',
  EX_TRABAJO_EST: 'AUTORIZACIONES DE TRABAJO POR ESTUDIOS',
  EX_FAM_UE: 'AUTORIZACIONES DE RESIDENCIA TEMPORAL Y PERMANENTE DE FAMILIAR DE CIUDADANO DE LA UNION EUROPEA',
  EX_TRABAJO: 'AUTORIZACIONES DE TRABAJO, RENOVACIONES, PRÓRROGAS Y MODIFICACIONES',
  EX_AUTOREG: 'AUTORIZACIÓN DE REGRESO',
  EX_MEN_ESP: 'AUTORIZACIÓN DE RESIDENCIA DE MENORES O INCAPACITADOS NACIDOS EN ESPAÑA',
  EX_MEN_NOESP: 'AUTORIZACIÓN DE RESIDENCIA DE MENORES O INCAPACITADOS NO NACIDOS EN ESPAÑA',
  EX_FAM_REAG: 'AUTORIZACIÓN DE RESIDENCIA TEMPORAL POR REAGRUPACIÓN FAMILIAR',
  EX_ESTUDIO: 'ESTANCIA POR ESTUDIOS',
  EX_FAM_COM: 'FAMILIARES DE RESIDENTES COMUNITARIOS',
  EX_INFO: 'INFORMACIÓN',
  EX_MOD: 'MODIFICACIÓN de las SITUACIONES (sujeto legitimado EXTRANJERO)',
  EX_REAG: 'REAGRUPACIÓN FAMILIAR',
  EX_REG: 'REGISTRO',
  EX_RENOV: 'RENOVACIONES DE AUT. DE RESIDENCIA y/o AUT. DE RESIDENCIA Y TRABAJO',
  EX_RENOV2: 'RENOVACIONES DE RESIDENCIA',
  EX_RENOV_REAG: 'RENOVACIÓN AUTORIZACIÓN RESIDENCIA POR REAGRUPACIÓN FAMILIAR',
  EX_LARGA: 'Recuperación de la autorización de larga duración',
  EX_RENOVPP: 'Renovaciones, Prórrogas y Modificaciones',
  EX_FAM_ESP: 'RESIDENCIA TEMPORAL DE FAMILIARES DE PERSONAS CON NACIONALIDAD ESPAÑOLA',
  EX_LARGA_ACC: 'ACCESO A 1ª AUT. DE RESIDENCIA DE LARGA DURACIÓN Y LARGA DURACIÓN UE',
  EX_SOL_INIC: 'SOLICITUD DE AUTORIZACIONES INICIALES',
  EX_SOL: 'SOLICITUD DE AUTORIZACIONES',
  EX_IBIZA_INFO: 'INFORMACIÓN GENERAL - IBIZA',
  EX_IBIZA_RENOV: 'RENOVACIONES, PRÓRROGAS Y MODIFICACIONES',
  EX_IBIZA_SOL: 'SOLICITUD AUTORIZACIONES - IBIZA',
  EX_MALL_SOL: 'SOLICITUD AUTORIZACIONES - MALLORCA',
  // Regularizacion
  REG: 'AUTORIZACIONES EXTRAORDINARIAS: RESIDENCIA CIR. EXC. POR RAZÓN DE ARRAIGO Y ARRAIGO EXTRAORDINARIO',
};

// Common policia tramites for most provinces
const POL_COMUN = [
  PT.HUELLAS, PT.TIE, PT.NIE, PT.CARTA, PT.CERT_UE, PT.CERTS, PT.CEDULA,
  PT.UCRANIA, PT.DOC_ROJA, PT.BREXIT, PT.TARJ_DGM, PT.PRORROGA, PT.TIE_DGM,
  PT.APATRIDIA, PT.AUTOREG, PT.INFO,
];

const EX_COMUN = [
  PT.EX_ARRAIGO, PT.EX_FAM_UE, PT.EX_TRABAJO, PT.EX_AUTOREG,
  PT.EX_FAM_REAG, PT.EX_INFO, PT.EX_MOD, PT.EX_REAG,
  PT.EX_RENOV, PT.EX_RENOV_REAG, PT.EX_FAM_ESP, PT.EX_SOL_INIC,
];

const PROVINCIA_TRAMITE_MAP = {
  'A Coruña': {
    extranjeria: [
      PT.EX_LARGA_ACC,
      PT.EX_ARRAIGO,
      PT.EX_TRABAJO_EST,
      PT.EX_ESTUDIO,
      PT.EX_FAM_COM,
      PT.EX_INFO,
      PT.EX_REAG,
      PT.EX_RENOV,
      PT.EX_RENOV_REAG,
      PT.EX_FAM_ESP,
    ],
    policia: [
      PT.TIE,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      PT.NIE,
      PT.ASILO_INFO,
      PT.AUTOREG,
      PT.CARTA,
      PT.CERT_UE,
      PT.CERTS,
      PT.CERTS_UE,
      PT.CERTS_NIE,
      PT.INFO,
      PT.CEDULA,
      PT.UCRANIA_SOL,
      PT.UCRANIA,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  'Alicante': {
    extranjeria: [
      PT.EX_FAM_UE,
      PT.EX_ARRAIGO2,
      PT.EX_TRABAJO,
      PT.EX_AUTOREG,
      PT.EX_MEN_ESP,
      PT.EX_MEN_NOESP,
      PT.EX_FAM_REAG,
      PT.EX_ESTUDIO,
      PT.EX_INFO,
      PT.EX_MOD,
      PT.EX_LARGA,
      PT.EX_REG,
      PT.EX_RENOV2,
      PT.EX_RENOVPP,
      PT.EX_FAM_ESP,
    ],
    policia: [
      PT.ASIGNACION_NIE,
      PT.CERT_RESIDENTE,
      PT.CERTS_UE_PLAIN,
      PT.CERT_CONC,
      PT.TIE,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      PT.CARTA,
      PT.CERT_UE,
      PT.UCRANIA_SOL,
      PT.UCRANIA,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  'Madrid': {
    policia: [...POL_COMUN, PT.ASILO_MADRID, PT.TARJ_ROJA, PT.ASILO_SOL, PT.ASILO_EXP, PT.ASILO_INFO],
    extranjeria: [...EX_COMUN, PT.EX_ARRAIGO2, PT.EX_LARGA, PT.EX_LARGA_ACC],
    regularizacion: [PT.REG],
  },
  'Barcelona': {
    extranjeria: [],
    policia: [
      PT.EX_AUTOREG,
      PT.CERT_CONC,
      PT.TIE,
      PT.TITULOS,
      PT.ASILO_EXP,
      PT.NIE,
      PT.CARTA,
      PT.CERT_UE,
      PT.CERTS,
      PT.CERTS_NIE,
      PT.CERTS_NIE_NC,
      PT.UCRANIA,
      PT.NIE_NO_RES,
      PT.CERTS_RES_CONC,
      PT.BREXIT,
      PT.TARJ_DGM,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  'Illes Balears': {
    policia: [PT.HUELLAS, PT.TIE, PT.NIE, PT.CERTS, PT.CEDULA, PT.UCRANIA, PT.TARJ_DGM, PT.TIE_DGM, PT.APATRIDIA],
    extranjeria: [PT.EX_IBIZA_INFO, PT.EX_IBIZA_RENOV, PT.EX_IBIZA_SOL, PT.EX_MALL_SOL],
    regularizacion: [],
  },
  'Valencia': {
    policia: [...POL_COMUN, PT.TARJ_ROJA],
    extranjeria: [...EX_COMUN, PT.EX_LARGA, PT.EX_LARGA_ACC],
    regularizacion: [PT.REG],
  },
  'Sevilla': {
    policia: [...POL_COMUN],
    extranjeria: [...EX_COMUN, PT.EX_LARGA_ACC],
    regularizacion: [PT.REG],
  },
  'Málaga': {
    policia: [...POL_COMUN, PT.TARJ_ROJA],
    extranjeria: [...EX_COMUN, PT.EX_LARGA_ACC],
    regularizacion: [PT.REG],
  },

  'Murcia': {
    policia: [
      PT.TIE,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      'POLICIA-Asignación de NIE - Murcia',
      'POLICIA-Autorización de Regreso - Murcia',
      PT.CERT_UE,
      PT.CERTS,
      'POLICIA-Expedición de Carta de Invitación - Murcia',
      PT.CEDULA,
      PT.SOL_APATRIDA,
      PT.UCRANIA_SOL,
      PT.UCRANIA,
      PT.HUELLAS,
    ],
    extranjeria: [PT.EX_SOL],
    regularizacion: [PT.REG],
  },
  'Albacete': {
    extranjeria: [],
    policia: [
      PT.CERT_CONC,
      PT.TIE,
      PT.TITULOS,
      PT.ASILO_EXP,
      PT.CARTA,
      PT.CERTS_NIE_NC,
      PT.INFO,
      PT.CEDULA,
      PT.SOL_APATRIDA,
      PT.UCRANIA_SOL,
      PT.UCRANIA,
      PT.APATRIDIA,
      PT.TARJ_ROJA,
      PT.POL_ASILO_SOL,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  'Almería': {
    extranjeria: [
      PT.EX_ARRAIGO,
      PT.EX_FAM_COM,
    ],
    policia: [
      PT.TIE,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      PT.NIE,
      PT.CARTA,
      PT.CERT_UE,
      PT.CERTS,
      PT.UCRANIA,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  'León': {
    policia: [PT.HUELLAS, PT.TIE, PT.NIE, PT.CARTA, PT.CERT_UE, PT.CERTS, PT.CEDULA, PT.UCRANIA, PT.TARJ_DGM, PT.TIE_DGM, PT.PRORROGA, PT.AUTOREG],
    extranjeria: [PT.EX_ARRAIGO, PT.EX_FAM_REAG, PT.EX_RENOV, PT.EX_SOL_INIC],
    regularizacion: [PT.REG],
  },
  'Bizkaia': {
    extranjeria: [PT.EX_RENOV_O_MOD, PT.EX_SOL_INIC],
    policia: [
      PT.EXP_CARTA_INV,
      PT.TIE,
      PT.TITULOS,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      PT.NIE,
      PT.AUTOREG,
      PT.CERT_UE,
      PT.CERTS,
      PT.UCRANIA_SOL,
      PT.UCRANIA,
      PT.APATRIDIA,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  'Badajoz': {
    extranjeria: [PT.EX_INFO, PT.EX_SOL],
    policia: [
      PT.TIE,
      PT.TITULOS,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      PT.ASILO_INFO,
      PT.CARTA,
      PT.CERT_UE,
      PT.CERTS_NIE,
      PT.INFO,
      PT.CEDULA,
      PT.UCRANIA,
      PT.PRORROGA,
      PT.RECOG_CERT_AUTOREG,
      PT.TARJ_ROJA,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  'Ávila': {
    extranjeria: [PT.EX_SOL],
    policia: [
      PT.CAMBIO_DOM,
      PT.TIE,
      PT.TITULOS,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      PT.CARTA,
      PT.CERT_UE,
      PT.CERTS_NIE,
      PT.INFO,
      PT.CEDULA,
      PT.SOL_APATRIDA,
      PT.UCRANIA_SOL,
      PT.UCRANIA,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  'Asturias': {
    extranjeria: [PT.EX_ARRAIGO, PT.EX_FAM_COM, PT.EX_INFO, PT.EX_SOL],
    policia: [
      PT.CAMBIO_DOM,
      PT.TIE,
      PT.TITULOS,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      PT.AUTOREG,
      PT.CARTA,
      PT.CERT_UE,
      PT.CERTS,
      PT.CERTS_NIE,
      PT.INFO,
      PT.CEDULA,
      PT.UCRANIA,
      PT.PRORROGA,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  'Araba': {
    extranjeria: [PT.EX_INFO, PT.EX_SOL_INIC],
    policia: [
      PT.OTROS,
      PT.TIE,
      PT.ASILO_SOL,
      PT.CARTA,
      PT.SOL_APATRIDA,
      PT.UCRANIA_SOL,
      PT.UCRANIA,
      PT.HUELLAS,
    ],
    regularizacion: [PT.REG],
  },
  // Default for all other provinces
  'Burgos': {
    policia: [
      PT.TIE,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      PT.NIE,
      PT.AUTOREG,
      PT.CARTA,
      PT.CERT_UE,
      PT.CERTS,
      PT.INFO,
      PT.UCRANIA,
      PT.HUELLAS,
    ],
    extranjeria: [PT.EX_SOL],
    regularizacion: [PT.REG],
  },
  'Cáceres': {
    policia: [
      PT.TIE,
      PT.ASILO_SOL,
      PT.NIE,
      PT.CARTA,
      PT.CERT_UE,
      PT.CERTS,
      PT.CEDULA,
      PT.UCRANIA_SOL,
      PT.UCRANIA,
      PT.PRORROGA,
      PT.SOL_TARJ_ROJA,
      PT.HUELLAS,
    ],
    extranjeria: [PT.EX_SOL],
    regularizacion: [PT.REG],
  },
  'Cádiz': {
    policia: [
      PT.CERT_CONC,
      PT.CAMBIO_DOM,
      PT.OTROS,
      PT.TIE,
      PT.TITULOS,
      PT.ASILO_EXP,
      PT.ASILO_SOL,
      PT.NIE,
      PT.AUTOREG,
      PT.CARTA,
      PT.CERT_UE,
      PT.CERTS,
      PT.CERT_NIE,
      PT.CERT_NIE_NO_COM,
      PT.INFO,
      PT.CEDULA,
      PT.PRORROGA_CON,
      PT.PRORROGA_SIN,
      PT.UCRANIA,
      PT.NIE_NO_RES,
      PT.CERTS_RES_CONC,
      PT.CONSULTA_NIE,
      PT.DECL_ENTRADA,
      PT.BREXIT,
      PT.APATRIDIA,
      PT.PRORROGA,
      PT.RECOG_CERT_AUTOREG,
      PT.HUELLAS,
    ],
    extranjeria: [PT.EX_ASIG_NIE_COM, PT.EX_INFO, PT.EX_REAG, PT.EX_SOL],
    regularizacion: [PT.REG],
  },
  _default: {
    policia: [...POL_COMUN],
    extranjeria: [...EX_COMUN],
    regularizacion: [PT.REG],
  },
};

function getTramitesForProvincia(provincia) {
  return PROVINCIA_TRAMITE_MAP[provincia] || PROVINCIA_TRAMITE_MAP['_default'];
}

// Flat list for backward compat
const TRAMITES = [...new Set([...TRAMITES_POLICIA, ...TRAMITES_EXTRANJERIA, ...TRAMITES_REGULARIZACION])];


// ── Picker state ──
let pickerTarget = null;  // { profileIdx, field: 'prov'|'tram' }
let pickerItems = [];
let pickerSelected = '';
let tramiteCategory = 'policia'; // 'policia'|'extranjeria'|'regularizacion'
let currentProvincia = {}; // { [profileIdx]: string }

// ── Build panel HTML ──
function mkPanel(i) {
  return `
<div class="panel" id="pan${i}">
  <div class="topbar">
    <input class="pname" id="p${i}nm" type="text" placeholder="Nombre del perfil (ej: Juan García)"/>
    <button class="clearpanel-btn" id="clearPanelBtn${i}" data-pi="${i}" title="Is profile ka sirf personal data clear karo (NIE, Nombre, Apellidos, Fecha, Pais)">🗑</button>
    <button class="startbtn" id="sb${i}">▶ INICIAR</button>
  </div>

  <!-- Provincia Picker -->
  <div class="sec">
    <div class="stl">🇪🇸 Provincia <span>toca para seleccionar</span></div>
    <div class="fg">
      <button class="picker-btn" id="p${i}provBtn" data-pi="${i}" data-field="prov">
        <span class="pval placeholder" id="p${i}provVal">Toca para seleccionar provincia...</span>
        <span class="arr">▾</span>
      </button>
      <input type="hidden" id="p${i}prov"/>
    </div>
  </div>

  <!-- Tramite Picker -->
  <div class="sec" style="margin-top:6px">
    <div class="stl">📋 Trámite <span>Policía · Extranjería · Regularización</span></div>
    <div class="fg">
      <button class="picker-btn" id="p${i}tramBtn" data-pi="${i}" data-field="tram">
        <span class="pval placeholder" id="p${i}tramVal">Toca para seleccionar trámite...</span>
        <span class="arr">▾</span>
      </button>
      <input type="hidden" id="p${i}tram"/>
    </div>
  </div>

  <!-- Oficina Step 2 (antes de Trámite) — provincia-wise picker -->
  <div class="sec" style="margin-top:6px">
    <div class="stl">🏢 Oficina Step2 <span>vacío = normal (cualquier+trámite) · nombre = oficina PRIMERO</span></div>
    <div class="fg">
      <label>Provincia ki list se select karo — vacío = pehle Provincia select karo</label>
      <input type="hidden" id="p${i}ofic2"/>
      <div style="display:flex;gap:4px;align-items:center">
        <button class="picker-btn" data-pi="${i}" data-field="ofic2" style="flex:1">
          <span class="pval placeholder" id="p${i}ofic2Val">Toca para seleccionar oficina...</span>
          <span class="arr">▼</span>
        </button>
        <button class="clear-field-btn" data-pi="${i}" data-field="ofic2" title="Oficina2 khali karo" style="padding:6px 8px;border:none;border-radius:6px;background:#cc3333;color:#fff;font-size:11px;font-weight:800;cursor:pointer;flex-shrink:0">✕</button>
      </div>
    </div>
  </div>

  <!-- Oficina (Step 7 — acCitar) -->
  <div class="sec" style="margin-top:6px">
    <div class="stl">🏢 Oficina <span>vacío = sin selección · "cualquier" = auto</span></div>
    <div class="fg">
      <label>Oficina: vacío=ninguna · "cualquier"=cualquiera · nombre exacto=solo esa</label>
      <div style="display:flex;gap:6px;align-items:center">
        <input type="text" id="p${i}ofic" placeholder="ej: Paseo de Chopera 44" style="flex:1"/>
        <button type="button" class="cualquier-btn" data-pi="${i}" style="padding:6px 10px;border:none;border-radius:6px;background:linear-gradient(135deg,#2266cc,#0044aa);color:#ffffff;font-size:9px;font-weight:800;cursor:pointer;white-space:nowrap;flex-shrink:0">🏢 Cualquier</button>
      </div>
    </div>
  </div>

  <div class="div"></div>

  <!-- Acceso -->
  <div class="sec">
    <div class="stl">🔐 Método de Acceso</div>
    <div class="acg">
      <div class="acb asin" id="p${i}bsin">
        <span class="dot sdot"></span>Sin Cl@ve
        <small>Acceso directo<br/>Sin certificado</small>
      </div>
      <div class="acb" id="p${i}bcon">
        <span class="dot cdot"></span>Con Cl@ve
        <small>PIN / Permanente<br/>eIdentifier / Cert.</small>
      </div>
    </div>
    <input type="hidden" id="p${i}acc" value="SIN_CLAVE"/>
    <div class="ccpan" id="p${i}ccp">
      <div class="psub">🔑 Tipo de identificación</div>
      <div class="eidg">
        <div class="eb epin" id="p${i}epin">📌 Cl@ve PIN<small>Temporal</small></div>
        <div class="eb" id="p${i}eperm">🔒 Permanente<small>Contraseña</small></div>
        <div class="eb" id="p${i}ecert">🔐 eIdentifier<br/>Cert.<small>Digital/DNI-e</small></div>
      </div>
      <input type="hidden" id="p${i}ccm" value="PIN"/>
      <div class="csec" id="p${i}cs">
        <div class="ctitle">🔐 Texto del Certificado</div>
        <input class="cfield" type="text" id="p${i}ctxt" placeholder="ej: GARCIA LOPEZ"/>
        <p class="tipp o">💡 Bot busca este texto en el diálogo de certificados.</p>
      </div>
      <p class="tipp b" id="p${i}ptip">💡 Bot clickeará Cl@ve PIN automáticamente.</p>
      <p class="tipp b" style="display:none" id="p${i}rmtip">💡 Bot clickeará Permanente automáticamente.</p>
    </div>
  </div>

  <div class="div"></div>

  <!-- Personal data -->
  <div class="sec">
    <div class="stl">👤 Datos Personales <span>autofill automático</span></div>
    <div class="fg">
      <label>NIE / DNI / Pasaporte</label>
      <input type="text" id="p${i}nie" placeholder="X1234567A"/>
    </div>
    <div class="r2" style="margin-top:3px">
      <div class="fg"><label>Nombre</label><input type="text" id="p${i}nom" placeholder="Juan"/></div>
      <div class="fg"><label>Apellido 1</label><input type="text" id="p${i}ap1" placeholder="García"/></div>
    </div>
    <div class="r2" style="margin-top:3px">
      <div class="fg"><label>Apellido 2</label><input type="text" id="p${i}ap2" placeholder="López"/></div>
      <div class="fg"><label>Fecha Nac. (YYYY o DD/MM/YYYY)</label><input type="text" id="p${i}fnac" placeholder="2003 o 01/01/2003"/></div>
    </div>
    <div class="fg" style="margin-top:3px">
      <label>País Nacionalidad</label>
      <select id="p${i}pais" style="width:100%;padding:4px 6px;border-radius:6px;border:1px solid #444;background:#1e1e2e;color:#cdd6f4;font-size:12px">
        <option value="">-- vacío = no cambiar --</option>
        <option value="AFGANISTAN">AFGANISTAN</option>
        <option value="ALBANIA">ALBANIA</option>
        <option value="ALEMANIA">ALEMANIA</option>
        <option value="ANDORRA">ANDORRA</option>
        <option value="ANGOLA">ANGOLA</option>
        <option value="ANTIGUA Y BARBUDA">ANTIGUA Y BARBUDA</option>
        <option value="ARABIA SAUDITA">ARABIA SAUDITA</option>
        <option value="ARGELIA">ARGELIA</option>
        <option value="ARGENTINA">ARGENTINA</option>
        <option value="ARMENIA">ARMENIA</option>
        <option value="AUSTRALIA">AUSTRALIA</option>
        <option value="AUSTRIA">AUSTRIA</option>
        <option value="AZERBAIYAN">AZERBAIYAN</option>
        <option value="BAHAMAS">BAHAMAS</option>
        <option value="BANGLADES">BANGLADES</option>
        <option value="BARBADOS">BARBADOS</option>
        <option value="BAHREIN">BAHREIN</option>
        <option value="BELGICA">BELGICA</option>
        <option value="BELICE">BELICE</option>
        <option value="BENIN">BENIN</option>
        <option value="BIELORRUSIA">BIELORRUSIA</option>
        <option value="BIRMANIA">BIRMANIA</option>
        <option value="BOLIVIA">BOLIVIA</option>
        <option value="BOSNIA-HERZEGOVINA">BOSNIA-HERZEGOVINA</option>
        <option value="BOTSUANA">BOTSUANA</option>
        <option value="BRASIL">BRASIL</option>
        <option value="BRUNEI">BRUNEI</option>
        <option value="BULGARIA">BULGARIA</option>
        <option value="BURKINA FASO">BURKINA FASO</option>
        <option value="BURUNDI">BURUNDI</option>
        <option value="BUTAN">BUTAN</option>
        <option value="CABO VERDE">CABO VERDE</option>
        <option value="CAMBOYA">CAMBOYA</option>
        <option value="CAMERUN">CAMERUN</option>
        <option value="CANADA">CANADA</option>
        <option value="CATAR">CATAR</option>
        <option value="CHAD">CHAD</option>
        <option value="CHILE">CHILE</option>
        <option value="CHINA">CHINA</option>
        <option value="CHIPRE">CHIPRE</option>
        <option value="COLOMBIA">COLOMBIA</option>
        <option value="COMORAS">COMORAS</option>
        <option value="CONGO">CONGO</option>
        <option value="COREA DEL NORTE">COREA DEL NORTE</option>
        <option value="COREA DEL SUR">COREA DEL SUR</option>
        <option value="COSTA DE MARFIL">COSTA DE MARFIL</option>
        <option value="COSTA RICA">COSTA RICA</option>
        <option value="CROACIA">CROACIA</option>
        <option value="CUBA">CUBA</option>
        <option value="DINAMARCA">DINAMARCA</option>
        <option value="DJIBOUTI">DJIBOUTI</option>
        <option value="DOMINICA">DOMINICA</option>
        <option value="ECUADOR">ECUADOR</option>
        <option value="EGIPTO">EGIPTO</option>
        <option value="EL SALVADOR">EL SALVADOR</option>
        <option value="EMIRATOS ARABES UNIDOS">EMIRATOS ARABES UNIDOS</option>
        <option value="ERITREA">ERITREA</option>
        <option value="ESLOVAQUIA">ESLOVAQUIA</option>
        <option value="ESLOVENIA">ESLOVENIA</option>
        <option value="ESPAÑA">ESPAÑA</option>
        <option value="ESTADOS UNIDOS">ESTADOS UNIDOS</option>
        <option value="ESTONIA">ESTONIA</option>
        <option value="ETIOPIA">ETIOPIA</option>
        <option value="FILIPINAS">FILIPINAS</option>
        <option value="FINLANDIA">FINLANDIA</option>
        <option value="FIJI">FIJI</option>
        <option value="FRANCIA">FRANCIA</option>
        <option value="GABON">GABON</option>
        <option value="GAMBIA">GAMBIA</option>
        <option value="GEORGIA">GEORGIA</option>
        <option value="GHANA">GHANA</option>
        <option value="GRANADA">GRANADA</option>
        <option value="GRECIA">GRECIA</option>
        <option value="GUATEMALA">GUATEMALA</option>
        <option value="GUINEA">GUINEA</option>
        <option value="GUINEA ECUATORIAL">GUINEA ECUATORIAL</option>
        <option value="GUINEA-BISAU">GUINEA-BISAU</option>
        <option value="GUYANA">GUYANA</option>
        <option value="HAITI">HAITI</option>
        <option value="HONDURAS">HONDURAS</option>
        <option value="HUNGRIA">HUNGRIA</option>
        <option value="INDIA">INDIA</option>
        <option value="INDONESIA">INDONESIA</option>
        <option value="IRAK">IRAK</option>
        <option value="IRAN">IRAN</option>
        <option value="IRLANDA">IRLANDA</option>
        <option value="ISLANDIA">ISLANDIA</option>
        <option value="ISLAS MARSHALL">ISLAS MARSHALL</option>
        <option value="ISLAS SALOMON">ISLAS SALOMON</option>
        <option value="ISRAEL">ISRAEL</option>
        <option value="ITALIA">ITALIA</option>
        <option value="JAMAICA">JAMAICA</option>
        <option value="JAPON">JAPON</option>
        <option value="JORDANIA">JORDANIA</option>
        <option value="KAZAJISTAN">KAZAJISTAN</option>
        <option value="KENIA">KENIA</option>
        <option value="KIRGUISTAN">KIRGUISTAN</option>
        <option value="KIRIBATI">KIRIBATI</option>
        <option value="KOSOVO">KOSOVO</option>
        <option value="KUWAIT">KUWAIT</option>
        <option value="LAOS">LAOS</option>
        <option value="LESOTO">LESOTO</option>
        <option value="LETONIA">LETONIA</option>
        <option value="LIBANO">LIBANO</option>
        <option value="LIBERIA">LIBERIA</option>
        <option value="LIBIA">LIBIA</option>
        <option value="LIECHTENSTEIN">LIECHTENSTEIN</option>
        <option value="LITUANIA">LITUANIA</option>
        <option value="LUXEMBURGO">LUXEMBURGO</option>
        <option value="MADAGASCAR">MADAGASCAR</option>
        <option value="MALASIA">MALASIA</option>
        <option value="MALAUI">MALAUI</option>
        <option value="MALDIVAS">MALDIVAS</option>
        <option value="MALI">MALI</option>
        <option value="MALTA">MALTA</option>
        <option value="MARRUECOS">MARRUECOS</option>
        <option value="MAURICIO">MAURICIO</option>
        <option value="MAURITANIA">MAURITANIA</option>
        <option value="MEXICO">MEXICO</option>
        <option value="MICRONESIA">MICRONESIA</option>
        <option value="MOLDAVIA">MOLDAVIA</option>
        <option value="MONACO">MONACO</option>
        <option value="MONGOLIA">MONGOLIA</option>
        <option value="MONTENEGRO">MONTENEGRO</option>
        <option value="MOZAMBIQUE">MOZAMBIQUE</option>
        <option value="NAMIBIA">NAMIBIA</option>
        <option value="NAURU">NAURU</option>
        <option value="NEPAL">NEPAL</option>
        <option value="NICARAGUA">NICARAGUA</option>
        <option value="NIGER">NIGER</option>
        <option value="NIGERIA">NIGERIA</option>
        <option value="NORUEGA">NORUEGA</option>
        <option value="NUEVA ZELANDA">NUEVA ZELANDA</option>
        <option value="OMAN">OMAN</option>
        <option value="PAKISTAN">PAKISTAN</option>
        <option value="PALAOS">PALAOS</option>
        <option value="PALESTINA">PALESTINA</option>
        <option value="PANAMA">PANAMA</option>
        <option value="PAPUA NUEVA GUINEA">PAPUA NUEVA GUINEA</option>
        <option value="PARAGUAY">PARAGUAY</option>
        <option value="PERU">PERU</option>
        <option value="POLONIA">POLONIA</option>
        <option value="PORTUGAL">PORTUGAL</option>
        <option value="REINO UNIDO">REINO UNIDO</option>
        <option value="REPUBLICA CENTROAFRICANA">REPUBLICA CENTROAFRICANA</option>
        <option value="REPUBLICA CHECA">REPUBLICA CHECA</option>
        <option value="REPUBLICA DEMOCRATICA DEL CONGO">REPUBLICA DEMOCRATICA DEL CONGO</option>
        <option value="REPUBLICA DOMINICANA">REPUBLICA DOMINICANA</option>
        <option value="RUANDA">RUANDA</option>
        <option value="RUMANIA">RUMANIA</option>
        <option value="RUSIA">RUSIA</option>
        <option value="SAMOA">SAMOA</option>
        <option value="SAN CRISTOBAL Y NIEVES">SAN CRISTOBAL Y NIEVES</option>
        <option value="SAN MARINO">SAN MARINO</option>
        <option value="SAN VICENTE Y LAS GRANADINAS">SAN VICENTE Y LAS GRANADINAS</option>
        <option value="SANTA LUCIA">SANTA LUCIA</option>
        <option value="SANTO TOME Y PRINCIPE">SANTO TOME Y PRINCIPE</option>
        <option value="SENEGAL">SENEGAL</option>
        <option value="SERBIA">SERBIA</option>
        <option value="SEYCHELLES">SEYCHELLES</option>
        <option value="SIERRA LEONA">SIERRA LEONA</option>
        <option value="SINGAPUR">SINGAPUR</option>
        <option value="SIRIA">SIRIA</option>
        <option value="SOMALIA">SOMALIA</option>
        <option value="SRI LANKA">SRI LANKA</option>
        <option value="SUAZILANDIA">SUAZILANDIA</option>
        <option value="SUDAN">SUDAN</option>
        <option value="SUDAN DEL SUR">SUDAN DEL SUR</option>
        <option value="SUECIA">SUECIA</option>
        <option value="SUIZA">SUIZA</option>
        <option value="SURINAM">SURINAM</option>
        <option value="TAILANDIA">TAILANDIA</option>
        <option value="TANZANIA">TANZANIA</option>
        <option value="TAYIKISTAN">TAYIKISTAN</option>
        <option value="TIMOR ORIENTAL">TIMOR ORIENTAL</option>
        <option value="TOGO">TOGO</option>
        <option value="TONGA">TONGA</option>
        <option value="TRINIDAD Y TOBAGO">TRINIDAD Y TOBAGO</option>
        <option value="TUNEZ">TUNEZ</option>
        <option value="TURKMENISTAN">TURKMENISTAN</option>
        <option value="TURQUIA">TURQUIA</option>
        <option value="TUVALU">TUVALU</option>
        <option value="UCRANIA">UCRANIA</option>
        <option value="UGANDA">UGANDA</option>
        <option value="URUGUAY">URUGUAY</option>
        <option value="UZBEKISTAN">UZBEKISTAN</option>
        <option value="VANUATU">VANUATU</option>
        <option value="VATICANO">VATICANO</option>
        <option value="VENEZUELA">VENEZUELA</option>
        <option value="VIETNAM">VIETNAM</option>
        <option value="YEMEN">YEMEN</option>
        <option value="YIBUTI">YIBUTI</option>
        <option value="ZAMBIA">ZAMBIA</option>
        <option value="ZIMBABUE">ZIMBABUE</option>
      </select>
    </div>
    <div class="r2" style="margin-top:3px">
      <div class="fg">
        <label>Teléfono</label>
        <input type="hidden" id="p${i}tel"/>
        <div style="display:flex;gap:4px;align-items:center">
          <button class="picker-btn" data-pi="${i}" data-field="tel" style="flex:1">
            <span class="pval placeholder" id="p${i}telVal">Toca para seleccionar...</span>
            <span class="arr">▼</span>
          </button>
          <button class="clear-field-btn" data-pi="${i}" data-field="tel" title="Tel khali karo" style="padding:6px 8px;border:none;border-radius:6px;background:#cc3333;color:#fff;font-size:11px;font-weight:800;cursor:pointer;flex-shrink:0">✕</button>
        </div>
      </div>
      <div class="fg">
        <label>Email</label>
        <input type="hidden" id="p${i}eml"/>
        <div style="display:flex;gap:4px;align-items:center">
          <button class="picker-btn" data-pi="${i}" data-field="eml" style="flex:1">
            <span class="pval placeholder" id="p${i}emlVal">Toca para seleccionar...</span>
            <span class="arr">▼</span>
          </button>
          <button class="clear-field-btn" data-pi="${i}" data-field="eml" title="Email khali karo" style="padding:6px 8px;border:none;border-radius:6px;background:#cc3333;color:#fff;font-size:11px;font-weight:800;cursor:pointer;flex-shrink:0">✕</button>
        </div>
      </div>
    </div>
  </div>

  <div class="div"></div>

  <!-- Date ranges -->
  <div class="sec" style="margin-top:6px">
    <div class="stl">📅 Libre — Rango de Fechas</div>
    <div class="r2">
      <div class="fg">
        <label>Inicio</label>
        <button class="cal-input-btn" data-pi="${i}" data-type="libre" data-which="start">
          <span class="cv ph" id="p${i}libreStartVal">DD/MM/YYYY</span>
          <span class="ci">📅</span>
        </button>
        <input type="hidden" id="p${i}s4s"/>
      </div>
      <div class="fg">
        <label>Fin</label>
        <button class="cal-input-btn" data-pi="${i}" data-type="libre" data-which="end">
          <span class="cv ph" id="p${i}libreEndVal">DD/MM/YYYY</span>
          <span class="ci">📅</span>
        </button>
        <input type="hidden" id="p${i}s4e"/>
      </div>
    </div>
  </div>

  <!-- CITA — Rango de Fechas (Cita 1/2/3 radio cards) -->
  <div class="sec" style="margin-top:6px">
    <div class="stl">📋 Cita — Rango de Fechas</div>
    <div class="r2">
      <div class="fg">
        <label>Inicio</label>
        <button class="cal-input-btn" data-pi="${i}" data-type="cita" data-which="start">
          <span class="cv ph" id="p${i}citaStartVal">DD/MM/YYYY</span>
          <span class="ci">📅</span>
        </button>
        <input type="hidden" id="p${i}c4s"/>
      </div>
      <div class="fg">
        <label>Fin</label>
        <button class="cal-input-btn" data-pi="${i}" data-type="cita" data-which="end">
          <span class="cv ph" id="p${i}citaEndVal">DD/MM/YYYY</span>
          <span class="ci">📅</span>
        </button>
        <input type="hidden" id="p${i}c4e"/>
      </div>
    </div>
  </div>

  <!-- ⏱ Siguiente Button Delays -->
  <div class="sec" style="margin-top:6px;border:1.5px solid #9966cc;border-radius:8px;padding:8px;background:#f5f0ff">
    <div class="stl" style="">⏱ Siguiente Button Delay <span style="color:#9966cc">milliseconds</span></div>
    <div class="r2" style="margin-top:5px">
      <div class="fg">
        <label style="color:#334466">Date Range ke baad</label>
        <input type="number" id="p${i}delayDate" min="500" max="9000" step="100" placeholder="3000" style="width:100%;box-sizing:border-box" title="Delay after selecting date range before Siguiente click"/>
      </div>
    </div>
    <div style="font-size:8.5px;color:#7755aa;margin-top:4px">💡 Default: Date=3000ms · Badha do agar site slow ho</div>

    <!-- ⏱ v2.29.5.3: Telefono / Email page timing (sab panel se — 0 = foran) -->
    <div style="border-top:1px dashed #ccaaee;margin-top:8px;padding-top:7px">
      <div style="font-size:8.5px;font-weight:800;color:#9900cc;text-transform:uppercase;letter-spacing:.8px;margin-bottom:5px">📞 Telefono / ✉️ Email Timing (ms)</div>
      <div class="r2">
        <div class="fg">
          <label style="color:#334466">Number paste ke baad</label>
          <input type="number" id="p${i}telPasteMs" min="0" max="5000" step="10" placeholder="180" style="width:100%;box-sizing:border-box" title="Poora number paste hone ke baad, pehla digit remove karne se pehle wait"/>
        </div>
        <div class="fg">
          <label style="color:#334466">Remove (har digit)</label>
          <input type="number" id="p${i}telRemoveMs" min="0" max="5000" step="10" placeholder="180" style="width:100%;box-sizing:border-box" title="Aakhri 2 digit — har digit remove hone ke baad wait"/>
        </div>
      </div>
      <div class="r2" style="margin-top:4px">
        <div class="fg">
          <label style="color:#334466">Retype (har digit)</label>
          <input type="number" id="p${i}telRetypeMs" min="0" max="5000" step="10" placeholder="180" style="width:100%;box-sizing:border-box" title="Aakhri 2 digit — har digit dobara type hone ke baad wait"/>
        </div>
        <div class="fg">
          <label style="color:#334466">Email paste se pehle</label>
          <input type="number" id="p${i}emailPasteMs" min="0" max="5000" step="10" placeholder="160" style="width:100%;box-sizing:border-box" title="Number mukammal hone ke baad email (dono box) paste karne se pehle wait"/>
        </div>
      </div>
      <div class="fg" style="margin-top:4px">
        <label style="color:#334466">Siguiente click (email ke baad)</label>
        <input type="number" id="p${i}step8SigMs" min="0" max="9000" step="50" placeholder="1100" style="width:100%;box-sizing:border-box" title="Email paste ke baad Siguiente click se pehle wait"/>
      </div>
      <div style="font-size:8px;color:#9966cc;margin-top:3px">💡 Khali = default (180 · 180 · 180 · 160 · 1100) · 0 = foran · Save ke baad agle page se lagta hai</div>
    </div>

    <!-- ⏱ NIE/DNI/Pasaporte Typing Delay -->
    <div style="border-top:1px dashed #ccaaee;margin-top:8px;padding-top:7px">
      <div style="font-size:8.5px;font-weight:800;color:#9900cc;text-transform:uppercase;letter-spacing:.8px;margin-bottom:5px">🪪 NIE/DNI/Pasaporte Typing Speed</div>
      <div class="r2">
        <div class="fg">
          <label style="color:#334466">Typing speed (ms/char)</label>
          <input type="number" id="p${i}delayNieSpeed" min="20" max="1000" step="10" placeholder="100" style="width:100%;box-sizing:border-box" title="NIE/DNI/Pasaporte har character type hone ke beech delay"/>
        </div>
        <div class="fg">
          <label style="color:#334466">Field ke baad delay (ms)</label>
          <input type="number" id="p${i}delayNieAfter" min="100" max="5000" step="100" placeholder="500" style="width:100%;box-sizing:border-box" title="NIE/DNI/Pasaporte fill hone ke baad agle step se pehle wait"/>
        </div>
      </div>
      <div style="font-size:8px;color:#9966cc;margin-top:3px">💡 Default: Speed=100ms · After=500ms</div>
    </div>
  </div>
</div>`;
}

// ── Render panels ──
document.getElementById('panels').innerHTML = Array.from({length:N},(_,i)=>mkPanel(i)).join('');
document.getElementById('pan0').classList.add('on');

// ── Smart Paste — NIE/DNI/Pasaporte + Nombre fields ──────────────────────────
// Android/Kiwi compatible: uses input event fallback if clipboardData unavailable.
(function setupSmartPaste() {
  const SKIP_WORDS = [
    // All 52 Spanish provinces (lowercase)
    'alava','albacete','alicante','almeria','asturias','avila','badajoz',
    'barcelona','bizkaia','burgos','caceres','cadiz','cantabria','castellon',
    'ceuta','ciudad','cordoba','cuenca','gipuzkoa','girona','granada',
    'guadalajara','huelva','huesca','jaen','leon','lleida','lugo',
    'madrid','malaga','melilla','murcia','navarra','ourense','palencia',
    'palmas','pontevedra','rioja','salamanca','segovia','sevilla','soria',
    'tarragona','tenerife','teruel','toledo','valencia','valladolid',
    'zamora','zaragoza','palma','bilbao','illes','balears','santa',
    // Tramite / appointment / instruction keywords
    'huella','huellas','cualquier','cualquiera','any','office','siguiente',
    'oficina','cita','nie','dni','pasaporte','passport','fecha','start',
    'proximo','proxima','next','week','first','primera','auto','tramite',
    'extranjeria','policia','renovacion','asignacion','certificado',
    'permiso','residencia','trabajo','comunitario','prorroga','tarjeta',
    'date','expedicion','inicial','toma','tomas','barce','close','open',
    'last','end','from','to','all','the','and','for','with','not','but',
    // Urdu/Hindi words
    'ki','koi','ho','kar','tak','main','se','ka','ke','ko','or','aur',
    'skip','paste','add','fill','bot','new','old','yes','no','ok',
    // Single letters (e.g. "B" at end of line)
    'b','c','d','e','f','g','h','j','k','l','m','n','p','q','r','s',
    't','u','v','w','x','y','z',
    // Spanish filler words + location prefixes (to avoid "Provincia de BARCELONA" being parsed as name)
    'para','por','con','sin','una','uno','los','las','del','que','hay',
    'como','cuando','donde','este','esta','esto','pero','porque','sobre',
    'tipo','solo','bien','mal','muy','mas','menos','aqui','alla',
    'provincia','de','la','en','al','le','les','du','des','von','van'
  ];


  function extractDoc(text) {
    // Valid NIE end letters (officially assigned by Spain)
    const NIE_END = 'TRWAGMYFPDXBNJZSQVHLCKE';
    // Strip special chars — keep alphanumeric + whitespace
    const u = text.toUpperCase().replace(/[^A-Z0-9 \n\r]/g,' ').replace(/\s+/g,' ').trim();

    // ── NIE: starts with X, Y, or Z — 7 digits — 1 letter ──
    // Try all XYZ matches and return first valid one
    const nieMatches = u.matchAll(/([XYZ][0-9]{7}[A-Z])/g);
    for (const m of nieMatches) {
      const candidate = m[1];
      // Validate: end letter must be a valid NIE letter
      if (NIE_END.includes(candidate[8])) return candidate;
    }

    // ── DNI: 8 digits + letter ──
    const dniMatches = u.matchAll(/([0-9]{8}[A-Z])/g);
    for (const m of dniMatches) {
      if (NIE_END.includes(m[1][8])) return m[1];
    }

    // ── Passport: 1-2 letters + 5-8 digits ──
    const pas = u.match(/(?:^|\s)([A-Z]{1,2}[0-9]{5,8})(?:\s|$)/);
    if (pas) return pas[1].trim();

    return null;
  }

  function extractName(text) {
    const DOC_RE = /\b([XYZ][0-9]{7}[A-Z]|[0-9]{8}[A-Z]|[A-Z]{1,2}[0-9]{5,8})\b/i;

    // Strategy 0: same line as NIE
    // PRIORITY 1: words BEFORE the doc number  e.g. "DAVID ALONSO Z0139313F TOLEDO..." → "DAVID ALONSO"
    // PRIORITY 2: words AFTER the doc number   e.g. "Z0139313F DAVID ALONSO TEMPLE..."  → "DAVID ALONSO TEMPLE"
    const lines = text.split(/[\n\r]+/).map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      const m = line.match(DOC_RE);
      if (!m) continue;
      const docIdx = line.indexOf(m[0]);

      // PRIORITY 1: words BEFORE the doc number
      const beforeDoc = line.slice(0, docIdx).trim();
      if (beforeDoc) {
        const words = beforeDoc.split(/\s+/).filter(Boolean);
        const nameWords = [];
        for (const w of words) {
          const wl = w.toLowerCase().replace(/[^a-záéíóúüñ]/gi,'');
          if (wl.length < 2) continue;
          if (SKIP_WORDS.includes(wl)) continue;
          if (/\d/.test(w)) continue;
          nameWords.push(w.toUpperCase());
          if (nameWords.length === 4) break;
        }
        if (nameWords.length >= 1) return nameWords.join(' ');
      }

      // PRIORITY 2: words AFTER the doc number
      const afterDoc = line.slice(docIdx + m[0].length).trim();
      if (afterDoc) {
        const words = afterDoc.split(/\s+/).filter(Boolean);
        const nameWords = [];
        for (const w of words) {
          const wl = w.toLowerCase().replace(/[^a-záéíóúüñ]/gi,'');
          if (wl.length < 2) break;
          if (SKIP_WORDS.includes(wl)) break;
          if (/\d/.test(w)) break;
          nameWords.push(w.toUpperCase());
          if (nameWords.length === 4) break;
        }
        if (nameWords.length >= 1) return nameWords.join(' ');
      }
    }

    // Strategy 1: multi-line — NIE alag line par hai
    // PRIORITY 1: line BEFORE NIE   e.g. "Abdelhak azzi\nZO739241A\nProvincia de BARCELONA" → "ABDELHAK AZZI"
    // PRIORITY 2: line AFTER NIE    e.g. "ZO739241A\nABDELHAK AZZI\nProvincia de BARCELONA" → "ABDELHAK AZZI"
    let docLineIdx = -1;
    for (let li = 0; li < lines.length; li++) {
      if (DOC_RE.test(lines[li])) { docLineIdx = li; break; }
    }
    if (docLineIdx >= 0) {
      // PRIORITY 1: line BEFORE NIE
      if (docLineIdx - 1 >= 0) {
        const prevLine = lines[docLineIdx - 1];
        if (!/\d/.test(prevLine)) {
          const name = cleanNameLine(prevLine);
          if (name) return name;
        }
      }
      // PRIORITY 2: line AFTER NIE
      if (docLineIdx + 1 < lines.length) {
        const nextLine = lines[docLineIdx + 1];
        if (!/\d/.test(nextLine)) {
          const name = cleanNameLine(nextLine);
          if (name) return name;
        }
      }
    }

    // Strategy 2: scan all lines — first valid name line
    for (const line of lines) {
      if (/\d/.test(line)) continue;
      const name = cleanNameLine(line);
      if (name) return name;
    }
    return null;
  }

  // cleanNameLine: return UPPERCASE name if line looks like a person's name, else null
  function cleanNameLine(line) {
    // Reject if line contains any doc number pattern (NIE/DNI/Pasaporte)
    if (/\b[XYZ][0-9]{7}[A-Z]\b|\b[0-9]{8}[A-Z]\b|\b[A-Z]{1,2}[0-9]{5,8}\b/i.test(line)) return null;
    // Reject any line with digits
    if (/\d/.test(line)) return null;
    const words = line.trim().split(/\s+/).filter(Boolean);
    // Filter skip words first — then check remaining count
    // e.g. "Provincia de BARCELONA" → valid=["BARCELONA"] but BARCELONA is a province → filtered → 0 valid → null
    const valid = words.filter(w => {
      const wl = w.toLowerCase().replace(/[^a-záéíóúüñ]/gi,'');
      return wl.length >= 2 && !SKIP_WORDS.includes(wl);
    });
    // Need at least 1 valid name word, max 4
    if (valid.length < 1 || valid.length > 4) return null;
    // ALL original words must survive the filter (no garbage allowed)
    if (valid.length !== words.length) return null;
    return valid.join(' ').toUpperCase();
  }

  // Works on both desktop (clipboardData) and Android (input event fallback)
  function hookField(el, processFn) {
    if (!el) return;
    let gotClipboard = false;

    el.addEventListener('paste', function(e) {
      gotClipboard = false;
      try {
        const cd = e.clipboardData || window.clipboardData;
        const raw = cd ? cd.getData('text') : '';
        if (raw) {
          e.preventDefault();
          gotClipboard = true;
          processFn(el, raw);
          return;
        }
      } catch(err) {}
      // Android fallback: browser will paste, catch it in input event
    });

    el.addEventListener('input', function() {
      if (gotClipboard) { gotClipboard = false; return; }
      // Android: browser pasted the full text into value already
      const val = el.value;
      const prev = el._prevLen || 0;
      // Detect paste = sudden jump of more than 1 char
      if ((val.length - prev) > 1) {
        processFn(el, val);
      }
      el._prevLen = val.length;
    });

    el.addEventListener('focus', function() {
      el._prevLen = el.value.length;
    });
    el.addEventListener('keydown', function() {
      el._prevLen = el.value.length;
      gotClipboard = false;
    });

    el.addEventListener('keyup', function() {
      const pos = this.selectionStart;
      const up = this.value.toUpperCase();
      if (this.value !== up) { this.value = up; try { this.setSelectionRange(pos,pos); } catch(e){} }
    });
  }

  for (let i = 0; i < N; i++) {
    // NIE / DNI / Pasaporte — paste se NIE fill karo + naam bhi auto-fill karo
    (function(pi) {
      hookField(document.getElementById('p'+pi+'nie'), function(el, raw) {
        // Only accept if a valid NIE/DNI/Passport number is found — reject everything else
        const doc = extractDoc(raw);
        if (doc) {
          el.value = doc;
          el.style.outline = '2px solid #00cc66';
          setTimeout(function(){ el.style.outline=''; }, 2000);
        }
        // If no doc number found, do NOT paste anything (leave field as-is)

        // Auto-fill name from same pasted text
        const name = extractName(raw);
        if (name) {
          const nomEl = document.getElementById('p'+pi+'nom');
          if (nomEl) {
            nomEl.value = name;
            nomEl.style.outline = '2px solid #00aaff';
            setTimeout(function(){ nomEl.style.outline=''; }, 2000);
          }
        }
      });
    })(i);

    // Nombre
    const pi = i;
    hookField(document.getElementById('p'+i+'nom'), function(el, raw) {
      const name = extractName(raw);
      if (name) {
        const parts = name.split(' ');
        el.value = name; // full name in NOMBRE field
      }
      // If no valid name found — do NOT paste raw text (leave field as-is)
    });

    // Apellidos — just auto-uppercase
    ['ap1','ap2'].forEach(function(f) {
      const apEl = document.getElementById('p'+i+f);
      if (!apEl) return;
      apEl.addEventListener('keyup', function() {
        const pos = this.selectionStart;
        const up = this.value.toUpperCase();
        if (this.value !== up) { this.value = up; try { this.setSelectionRange(pos,pos); } catch(e){} }
      });
    });

    // Provincia hidden input — extract only a valid province name from pasted text
    (function(pi) {
      const provEl = document.getElementById('p'+pi+'prov');
      if (!provEl) return;
      provEl.addEventListener('input', function() {
        const raw = this.value.trim();
        if (!raw) return;
        // Try to match against known provinces (case-insensitive)
        const rawLower = raw.toLowerCase();
        const match = PROVINCIAS.find(function(p) {
          return rawLower.includes(p.toLowerCase());
        });
        if (match) {
          this.value = match;
          currentProvincia[pi] = match;
          const vEl = document.getElementById('p'+pi+'provVal');
          if (vEl) { vEl.textContent = match; vEl.classList.remove('placeholder'); }
        } else {
          // Not a valid province — clear the field
          this.value = '';
          currentProvincia[pi] = '';
          const vEl = document.getElementById('p'+pi+'provVal');
          if (vEl) { vEl.textContent = 'Toca para seleccionar provincia...'; vEl.classList.add('placeholder'); }
        }
      });
    })(i);
  }
})();

// ── Global key helpers: person*N + sub ──
function globalIdx(person, sub){ return person * N + sub; }
function personOfGlobal(g){ return Math.floor(g / N); }
function subOfGlobal(g){ return g % N; }

// ── Save current person's 8 panels into allProfiles ──
function savePersonPanels(person, allProfiles, cb){
  for(let i=0;i<N;i++){
    const gi = globalIdx(person, i);
    allProfiles[gi] = collectSafe(i, allProfiles[gi]);
  }
  chrome.storage.local.set({allProfiles}, cb||null);
}

// ── Load a person's 8 profiles into panels ──
function loadPersonPanels(person, allProfiles){
  for(let i=0;i<N;i++){
    const gi = globalIdx(person, i);
    const d  = allProfiles[gi];
    // v91 FIX (Issue 3): ALWAYS clearUI first, THEN applyUI. Previously applyUI was
    // called without clearing, and applyUI only sets fields with non-null values —
    // so undefined fields kept the PREVIOUS person's data in DOM, causing data merge
    // across profiles. Now: clear all fields, then fill from this person's saved data.
    clearUI(i);
    if(d != null) {
      applyUI(i, d);
    }
  }
}

// ── Switch to a different person ──
function switchPerson(newPerson){
  if (newPerson === activePerson) return; // already on this person
  const oldPerson = activePerson;

  // Step 1: Read storage once
  chrome.storage.local.get(['allProfiles','activeSubTab_'+newPerson], r=>{
    const all = r.allProfiles || new Array(NP*N).fill(null);

    // Step 2: Save OLD person's DOM — ONLY if DOM still belongs to oldPerson (race guard)
    if (_domBelongsTo === oldPerson) {
      for(let i=0;i<N;i++) all[globalIdx(oldPerson,i)] = collectSafe(i, all[globalIdx(oldPerson,i)]);
    }

    // Step 3: Switch activePerson + DOM ownership immediately (before any async)
    activePerson = newPerson;
    _domBelongsTo = newPerson;

    // Step 4: Update person tab highlight
    document.querySelectorAll('.person-tab').forEach((t,idx)=>{
      t.classList.toggle('on', idx===newPerson);
    });

    // Step 5: Load NEW person's data into DOM directly from the all array we already have
    loadPersonPanels(newPerson, all);

    // Step 6: Restore sub-tab for new person
    const savedTab = r['activeSubTab_'+newPerson] || 0;
    document.querySelectorAll('.tab').forEach(x=>x.classList.remove('on'));
    document.querySelectorAll('.panel').forEach(x=>x.classList.remove('on'));
    const tabEl = document.querySelector('.tab[data-p="'+savedTab+'"]');
    if (tabEl) tabEl.classList.add('on');
    else document.querySelector('.tab[data-p="0"]').classList.add('on');
    const panEl = document.getElementById('pan'+savedTab);
    if (panEl) panEl.classList.add('on');
    else document.getElementById('pan0').classList.add('on');

    // Step 7: Persist to storage (fire and forget — UI already updated)
    chrome.storage.local.set({allProfiles: all, activePerson: newPerson});
    updatePersonTabRunningState();
  });
}

// ── Mark person tab as running if active profile belongs to them ──
function updatePersonTabRunningState(){
  document.querySelectorAll('.person-tab').forEach((t,idx)=>{
    if(idx===activePerson && t.classList.contains('on')) return;
    t.classList.remove('running');
  });
  if(activeP!==null){
    const runPerson = personOfGlobal(activeP);
    document.querySelectorAll('.person-tab').forEach((t,idx)=>{
      t.classList.toggle('running', idx===runPerson && idx!==activePerson);
    });
  }
}

// ── Person tab click ──
document.getElementById('personTabs').addEventListener('click', e=>{
  const t=e.target.closest('.person-tab'); if(!t) return;
  const p=+t.dataset.person;
  if(p===activePerson) return;
  switchPerson(p);
});

// ── Sub-profile tab click ──
document.getElementById('tabs').addEventListener('click', e=>{
  const t=e.target.closest('.tab'); if(!t) return;
  const i=+t.dataset.p;
  document.querySelectorAll('.tab').forEach(x=>x.classList.remove('on'));
  document.querySelectorAll('.panel').forEach(x=>x.classList.remove('on'));
  t.classList.add('on');
  document.getElementById('pan'+i).classList.add('on');
  // Save current person's all panels + active sub-tab on every tab switch
  // GUARD: only save if DOM ownership matches activePerson
  const _sp = activePerson;
    chrome.storage.local.get(['allProfiles'], function(r){
      const all = r.allProfiles || new Array(NP*N).fill(null);
      // GUARD: only write DOM into _sp's slots if DOM still belongs to _sp
      if (_domBelongsTo === _sp) {
        for(let si=0;si<N;si++) all[globalIdx(_sp,si)] = collectSafe(si, all[globalIdx(_sp,si)]);
      }
      chrome.storage.local.set({allProfiles: all, ['activeSubTab_'+_sp]: i});
    });
});

// ── Picker logic ──
function openPicker(pi, field) {
  // Tel / Email — use PHONE_LIST / EMAIL_LIST
  if (field === 'tel') {
    pickerTarget = { pi, field };
    pickerSelected = document.getElementById(`p${pi}tel`).value || '';
    pickerItems = PHONE_LIST;
    document.getElementById('pickerTitle').textContent = '📞 Selecciona Teléfono';
    document.getElementById('pickerSearch').value = '';
    // Show Add button for phone
    const addBtn = document.getElementById('pickerAddBtn');
    addBtn.style.display = '';
    addBtn.textContent = '➕ Add Number';
    const addPanel = document.getElementById('pickerAddPanel');
    addPanel.classList.remove('open','eml-mode');
    document.getElementById('pickerAddInput').placeholder = 'Naya number yahan likho...';
    renderPickerList('');
    document.getElementById('pickerOverlay').classList.add('open');
    document.getElementById('pickerSearch').focus();
    return;
  }
  if (field === 'eml') {
    pickerTarget = { pi, field };
    pickerSelected = document.getElementById(`p${pi}eml`).value || '';
    pickerItems = EMAIL_LIST;
    document.getElementById('pickerTitle').textContent = '📧 Selecciona Email';
    document.getElementById('pickerSearch').value = '';
    // Show Add button for email
    const addBtn = document.getElementById('pickerAddBtn');
    addBtn.style.display = '';
    addBtn.textContent = '➕ Add Email';
    const addPanel = document.getElementById('pickerAddPanel');
    addPanel.classList.remove('open');
    addPanel.classList.add('eml-mode');
    document.getElementById('pickerAddInput').placeholder = 'Naya email yahan likho...';
    renderPickerList('');
    document.getElementById('pickerOverlay').classList.add('open');
    document.getElementById('pickerSearch').focus();
    return;
  }
  if (field === 'ofic2') {
    const prov = (currentProvincia[pi] || document.getElementById(`p${pi}prov`).value || '').trim();
    pickerTarget = { pi, field, prov };
    pickerSelected = document.getElementById(`p${pi}ofic2`).value || '';
    pickerItems = getOficinasForProv(prov);
    document.getElementById('pickerTitle').textContent = prov
      ? '🏢 Oficina Step2 — ' + prov
      : '🏢 Oficina Step2 — pehle Provincia select karo';
    document.getElementById('pickerSearch').value = '';
    document.getElementById('tramCatTabs').style.display = 'none';
    // Show Add button — but only if a provincia is selected (oficinas are province-scoped)
    const ofAddBtn = document.getElementById('pickerAddBtn');
    if (prov) {
      ofAddBtn.style.display = '';
      ofAddBtn.textContent = '➕ Add Oficina';
    } else {
      ofAddBtn.style.display = 'none';
    }
    const ofAddPanel = document.getElementById('pickerAddPanel');
    ofAddPanel.classList.remove('open','eml-mode');
    document.getElementById('pickerAddInput').placeholder = prov ? ('Nayi oficina ' + prov + ' ke liye...') : '';
    renderPickerList('');
    document.getElementById('pickerOverlay').classList.add('open');
    document.getElementById('pickerSearch').focus();
    return;
  }
  pickerTarget = { pi, field };
  const isProv = field === 'prov';
  pickerSelected = document.getElementById(`p${pi}${field}`).value || '';
  // Hide Add button for non-tel/eml pickers
  document.getElementById('pickerAddBtn').style.display = 'none';
  document.getElementById('pickerAddPanel').classList.remove('open');

  if (isProv) {
    pickerItems = PROVINCIAS;
    document.getElementById('pickerTitle').textContent = '🇪🇸 Selecciona Provincia';
    document.getElementById('tramCatTabs').style.display = 'none';
  } else {
    // Get tramites filtered by selected provincia
    const prov = currentProvincia[pi] || document.getElementById(`p${pi}prov`).value || '';
    const cats = getTramitesForProvincia(prov);
    // Set initial category
    tramiteCategory = 'policia';
    pickerItems = cats.policia;
    document.getElementById('pickerTitle').textContent = '📋 Selecciona Trámite';
    document.getElementById('tramCatTabs').style.display = 'flex';
    // Highlight active tab
    updateCatTabs(pi, prov);
  }

  document.getElementById('pickerSearch').value = '';
  renderPickerList('');
  document.getElementById('pickerOverlay').classList.add('open');
  document.getElementById('pickerSearch').focus();
}

function updateCatTabs(pi, prov) {
  const cats = getTramitesForProvincia(prov || '');
  ['policia','extranjeria','regularizacion'].forEach(cat => {
    const tab = document.getElementById('catTab_' + cat);
    if (tab) {
      tab.classList.toggle('cat-active', cat === tramiteCategory);
      tab.onclick = () => {
        tramiteCategory = cat;
        pickerItems = cats[cat];
        updateCatTabs(pi, prov);
        renderPickerList(document.getElementById('pickerSearch').value);
      };
    }
  });
}

function renderPickerList(q) {
  const list = document.getElementById('pickerList');
  const filtered = q
    ? pickerItems.filter(x => x.toLowerCase().includes(q.toLowerCase()))
    : pickerItems;

  if (!filtered.length) {
    if (pickerTarget && pickerTarget.field === 'ofic2' && !pickerTarget.prov) {
      list.innerHTML = '<div class="picker-empty">Pehle upar "Provincia" select karo — phir yahan uski oficinas dikhengi.</div>';
    } else if (pickerTarget && pickerTarget.field === 'ofic2') {
      list.innerHTML = '<div class="picker-empty">"' + pickerTarget.prov + '" ke liye abhi koi oficina saved nahi — ➕ Add Oficina se add karo.</div>';
    } else {
      list.innerHTML = '<div class="picker-empty">Sin resultados para "' + q + '"</div>';
    }
    return;
  }

  const isAddable = pickerTarget && (pickerTarget.field === 'tel' || pickerTarget.field === 'eml' || pickerTarget.field === 'ofic2');
  list.innerHTML = filtered.map(item => {
    const sel = item === pickerSelected;
    const removeBtn = isAddable
      ? `<button class="picker-remove-btn" data-remove="${item.replace(/"/g,'&quot;')}" title="Delete">🗑</button>`
      : '';
    return `<div class="picker-item${sel?' selected':''}" data-val="${item.replace(/"/g,'&quot;')}">
      <div class="radio"></div>
      <div class="label">${item}</div>
      ${removeBtn}
    </div>`;
  }).join('');
}

function closePicker() {
  document.getElementById('pickerOverlay').classList.remove('open');
  document.getElementById('pickerAddPanel').classList.remove('open');
  document.getElementById('pickerAddBtn').style.display = 'none';
  pickerTarget = null;
}

function selectPickerItem(val) {
  if (!pickerTarget) return;
  const { pi, field } = pickerTarget;
  pickerSelected = val;

  // Save to hidden input
  document.getElementById(`p${pi}${field}`).value = val;

  // Track provincia selection for tramite filtering
  if (field === 'prov') {
    currentProvincia[pi] = val;
  }

  // Update button display
  const valEl = document.getElementById(`p${pi}${field}Val`);
  if (val) {
    valEl.textContent = val;
    valEl.classList.remove('placeholder');
  } else {
    if (field === 'prov') valEl.textContent = 'Toca para seleccionar provincia...';
    else if (field === 'tram') valEl.textContent = 'Toca para seleccionar trámite...';
    else if (field === 'tel') valEl.textContent = 'Toca para seleccionar...';
    else if (field === 'eml') valEl.textContent = 'Toca para seleccionar...';
    else if (field === 'ofic2') valEl.textContent = 'Toca para seleccionar oficina...';
    valEl.classList.add('placeholder');
  }

  closePicker();

  // ── AUTO-SAVE: provincia/tramite selection saved immediately ──
  if (field === 'prov' || field === 'tram') {
    saveAll(function(){
      var t = document.getElementById('toast');
      t.style.display = 'block';
      t.textContent = (field === 'prov' ? '📍 Provincia' : '📄 Trámite') + ' guardado!';
      setTimeout(function(){ t.style.display = 'none'; }, 1500);
    });
  }

  // ── Per-profile only: Tel/Email/Oficina2 sirf is profile mein save hoga ──
  if (field === 'tel' || field === 'eml' || field === 'ofic2') {
    saveAll(function(){
      var t = document.getElementById('toast');
      t.style.display = 'block';
      t.textContent = (field === 'tel' ? '📞 Tel' : field === 'eml' ? '📧 Email' : '🏢 Oficina Step2') + ' saved!';
      setTimeout(function(){ t.style.display = 'none'; }, 1200);
    });
  }
}

// Picker events
document.getElementById('pickerClose').onclick = closePicker;
document.getElementById('pickerOverlay').addEventListener('click', e => {
  if (e.target === document.getElementById('pickerOverlay')) closePicker();
});
document.getElementById('pickerSearch').addEventListener('input', e => {
  renderPickerList(e.target.value);
});
document.getElementById('pickerList').addEventListener('click', e => {
  // Remove button
  const removeBtn = e.target.closest('.picker-remove-btn');
  if (removeBtn) {
    e.stopPropagation();
    const val = removeBtn.dataset.remove;
    if (!pickerTarget) return;
    const field = pickerTarget.field;
    let list = field === 'tel' ? PHONE_LIST : field === 'eml' ? EMAIL_LIST : getOficinasForProv(pickerTarget.prov);
    const idx = list.indexOf(val);
    if (idx !== -1) list.splice(idx, 1);
    // If removed item was selected, clear the hidden input
    if (pickerTarget && document.getElementById(`p${pickerTarget.pi}${field}`).value === val) {
      document.getElementById(`p${pickerTarget.pi}${field}`).value = '';
      const valEl = document.getElementById(`p${pickerTarget.pi}${field}Val`);
      valEl.textContent = field === 'ofic2' ? 'Toca para seleccionar oficina...' : 'Toca para seleccionar...';
      valEl.classList.add('placeholder');
      pickerSelected = '';
    }
    pickerItems = list;
    // Persist updated list to storage
    if (field === 'tel') chrome.storage.local.set({ savedPhoneList: PHONE_LIST.slice() });
    else if (field === 'eml') chrome.storage.local.set({ savedEmailList: EMAIL_LIST.slice() });
    else if (field === 'ofic2') persistOficinasByProv();
    renderPickerList(document.getElementById('pickerSearch').value);
    return;
  }
  // Select item
  const item = e.target.closest('.picker-item');
  if (item) selectPickerItem(item.dataset.val);
});

// ── Add Number / Email handlers ──
document.getElementById('pickerAddBtn').addEventListener('click', () => {
  const panel = document.getElementById('pickerAddPanel');
  panel.classList.toggle('open');
  if (panel.classList.contains('open')) {
    document.getElementById('pickerAddInput').value = '';
    document.getElementById('pickerAddInput').focus();
  }
});

document.getElementById('pickerAddCancel').addEventListener('click', () => {
  document.getElementById('pickerAddPanel').classList.remove('open');
});

document.getElementById('pickerAddSubmit').addEventListener('click', () => {
  const input = document.getElementById('pickerAddInput');
  const val = input.value.trim();
  if (!val) { input.focus(); return; }
  if (!pickerTarget) return;
  const field = pickerTarget.field;
  if (field === 'tel') {
    if (!PHONE_LIST.includes(val)) {
      PHONE_LIST.push(val); window.PHONE_LIST = PHONE_LIST;
      chrome.storage.local.set({ savedPhoneList: PHONE_LIST.slice() });
    }
    pickerItems = PHONE_LIST;
  } else if (field === 'eml') {
    if (!EMAIL_LIST.includes(val)) {
      EMAIL_LIST.push(val); window.EMAIL_LIST = EMAIL_LIST;
      chrome.storage.local.set({ savedEmailList: EMAIL_LIST.slice() });
    }
    pickerItems = EMAIL_LIST;
  } else if (field === 'ofic2') {
    const prov = pickerTarget.prov;
    if (!prov) { document.getElementById('pickerAddPanel').classList.remove('open'); return; }
    let key = findOficinaProvKey(prov);
    if (!key) { key = prov; OFICINAS_BY_PROV[key] = []; }
    if (!OFICINAS_BY_PROV[key].includes(val)) {
      OFICINAS_BY_PROV[key].push(val);
      persistOficinasByProv();
    }
    pickerItems = OFICINAS_BY_PROV[key];
  }
  document.getElementById('pickerAddPanel').classList.remove('open');
  document.getElementById('pickerSearch').value = '';
  renderPickerList('');
  // Auto-select the newly added value
  selectPickerItem(val);
});

document.getElementById('pickerAddInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('pickerAddSubmit').click();
  if (e.key === 'Escape') document.getElementById('pickerAddCancel').click();
});

// Open picker on button click
document.addEventListener('click', e => {
  const btn = e.target.closest('.picker-btn');
  if (!btn) return;
  openPicker(+btn.dataset.pi, btn.dataset.field);
});

// ── Wire acceso + clave buttons ──
for(let i=0;i<N;i++){
  const setAcc = v => {
    document.getElementById(`p${i}acc`).value=v;
    document.getElementById(`p${i}bsin`).className='acb'+(v==='SIN_CLAVE'?' asin':'');
    document.getElementById(`p${i}bcon`).className='acb'+(v==='CON_CLAVE'?' acon':'');
    document.getElementById(`p${i}ccp`).classList.toggle('vis',v==='CON_CLAVE');
  };
  document.getElementById(`p${i}bsin`).onclick=()=>setAcc('SIN_CLAVE');
  document.getElementById(`p${i}bcon`).onclick=()=>setAcc('CON_CLAVE');

  const setMode = m => {
    document.getElementById(`p${i}ccm`).value=m;
    ['epin','eperm','ecert'].forEach(x=>document.getElementById(`p${i}${x}`).className='eb');
    if(m==='PIN')         document.getElementById(`p${i}epin`).className='eb epin';
    if(m==='PERMANENTE')  document.getElementById(`p${i}eperm`).className='eb eperm';
    if(m==='CERTIFICADO') document.getElementById(`p${i}ecert`).className='eb ecert';
    document.getElementById(`p${i}cs`).classList.toggle('vis',m==='CERTIFICADO');
    document.getElementById(`p${i}ptip`).style.display  =m==='PIN'?'':'none';
    document.getElementById(`p${i}rmtip`).style.display =m==='PERMANENTE'?'':'none';
  };
  document.getElementById(`p${i}epin`).onclick  =()=>setMode('PIN');
  document.getElementById(`p${i}eperm`).onclick =()=>setMode('PERMANENTE');
  document.getElementById(`p${i}ecert`).onclick =()=>setMode('CERTIFICADO');

  document.getElementById(`sb${i}`).onclick=()=>startBot(i);
}

function collect(i){
  const g=id=>(document.getElementById(id)||{}).value||'';
  // v92 FIX: Normalize "empty"/"vacío"/"vacio"/"none" text in oficina field → save as truly empty ''.
  // This prevents the literal string "Empty" from being saved in storage, which would cause the
  // bot to enter MODE C and reload forever trying to find an oficina named "Empty".
  const _normalizeEmpty = (v) => {
    const lv = (v||'').trim().toLowerCase();
    if (lv === 'empty' || lv === 'vacío' || lv === 'vacio' || lv === 'vacía' || lv === 'vacia'
        || lv === 'ninguna' || lv === 'ninguno' || lv === 'none' || lv === 'n/a' || lv === 'null') {
      return '';
    }
    return (v||'').trim();
  };
  return {
    pi:i, name:g(`p${i}nm`).trim(),
    provinciaText: g(`p${i}prov`).trim(),
    tramiteText:   g(`p${i}tram`).trim(),
    oficina:       _normalizeEmpty(g(`p${i}ofic`)),
    oficina2:      g(`p${i}ofic2`).trim(),
    tramite2:      g(`p${i}tram2`).trim(),
    acceso:        g(`p${i}acc`),
    ccmode:        g(`p${i}ccm`),
    certText:      g(`p${i}ctxt`).trim(),
    nie:           g(`p${i}nie`).trim(),
    nombre:        g(`p${i}nom`).trim(),
    ap1:           g(`p${i}ap1`).trim(),
    ap2:           g(`p${i}ap2`).trim(),
    fnac:          g(`p${i}fnac`).trim(),
    pais:          g(`p${i}pais`).trim(),
    tel:           g(`p${i}tel`).trim(),
    email:         g(`p${i}eml`).trim(),
    s4s: g(`p${i}s4s`).trim(), s4e: g(`p${i}s4e`).trim(),
    c4s: g(`p${i}c4s`).trim(), c4e: g(`p${i}c4e`).trim(),
    captchaKey: g(`p${i}ckey`).trim(),
    delayDate: parseInt(document.getElementById(`p${i}delayDate`)?.value||'') || DEFAULT_DELAY_DATE,
    // v2.29.5.3: Telefono / Email timing — khali = '' (bot default), 0 bhi chalta hai (foran)
    telPasteMs:   msField(`p${i}telPasteMs`),
    telRemoveMs:  msField(`p${i}telRemoveMs`),
    telRetypeMs:  msField(`p${i}telRetypeMs`),
    emailPasteMs: msField(`p${i}emailPasteMs`),
    step8SigMs:   msField(`p${i}step8SigMs`),
    delayNieSpeed:       parseInt(document.getElementById(`p${i}delayNieSpeed`)?.value||'')       || undefined,
    delayNieAfter:       parseInt(document.getElementById(`p${i}delayNieAfter`)?.value||'')       || undefined,
  };
}

// ── Safe collect: DOM values ALWAYS take precedence over storage ──
// v93 FIX (Issue 6): GUARDED logic REMOVED entirely.
//
// ROOT CAUSE of cross-person contamination:
//   Pehle GUARDED list mein sare fields the. Logic ye tha:
//     if (DOM blank && storage has value) → keep storage value
//   Yani jab ek profile ka DOM blank tha (user ne clear kiya ya kabhi data
//   enter nahi kiya), collectSafe storage ka purana value rakh deta tha.
//   Lekin agar storage mein CONTAMINATED data tha (purane bug version se,
//   jab Tayyab P1 ka data Adnan/Waqar/Fahad P1 mein leak ho gaya tha),
//   to collectSafe us contaminated value ko bar bar preserve karta raha —
//   user clear kare, save kare, reload kare → contaminated data wapas!
//
// FIX:
//   GUARDED list EMPTY kar di. Ab collectSafe = collect (DOM se read)
//   with only null-safety. DOM ki value hamesha storage ko overwrite karegi:
//     - User data edit kare → DOM value save hogi ✓
//     - User field clear kare → '' save hoga ✓ (contaminated data overwritten!)
//     - User field khali chhor de → '' save hoga ✓
//   Popup init (line ~2307) already allProfiles se restore karta hai,
//   aur _domBelongsTo guard switchPerson/tab-switch/autoSave mein race
//   conditions handle karta hai. Isliye GUARDED logic ki zarurat nahi.
function collectSafe(i, existingData){
  const fresh = collect(i);
  if (!existingData) return fresh;
  // v93: No GUARDED merge — DOM is source of truth.
  // Only preserve fields that are genuinely missing from fresh (defensive null-safety)
  // but NEVER overwrite a DOM value (even blank '') with a storage value.
  return fresh;
}

// ── Apply saved data to UI ──

// ── Clear all fields of panel i (empty profile) ──
function clearUI(i){
  // v91 FIX (Issue 3): Added 'prov','tram','acc','ccm' to cleared IDs. Previously
  // these hidden inputs were NOT cleared by clearUI, so when switching persons,
  // the previous person's provincia/tramite/acceso/ccmode values persisted in the
  // hidden inputs and got saved into the new person's profile (data merge bug).
  const ids = ['nm','ofic','ofic2','tram2','ctxt','nie','nom','ap1','ap2','fnac','tel','eml',
                's4s','s4e','c4s','c4e','ckey',
                'prov','tram','acc','ccm',
                'delayDate','telPasteMs','telRemoveMs','telRetypeMs','emailPasteMs','step8SigMs',
                'delayNieSpeed','delayNieAfter'];
  ids.forEach(function(k){
    var el = document.getElementById('p'+i+k);
    if(el) el.value = '';
  });
  // Set pais to ANGOLA by default
  var paisEl = document.getElementById('p'+i+'pais');
  if(paisEl) paisEl.value = DEFAULT_PAIS;
  // Clear tel/email/oficina2 picker buttons
  var tb=document.getElementById('p'+i+'telVal'), eb=document.getElementById('p'+i+'emlVal'), ob=document.getElementById('p'+i+'ofic2Val');
  if(tb){tb.textContent='Toca para seleccionar...';tb.classList.add('placeholder');}
  if(eb){eb.textContent='Toca para seleccionar...';eb.classList.add('placeholder');}
  if(ob){ob.textContent='Toca para seleccionar oficina...';ob.classList.add('placeholder');}
  // Clear calendar buttons
  ['libreStartVal','libreEndVal','citaStartVal','citaEndVal'].forEach(function(k){
    var el=document.getElementById('p'+i+k);
    if(el){el.textContent='';el.classList.add('ph');}
  });
  // Clear provincia
  currentProvincia[i]='';
  var pvEl=document.getElementById('p'+i+'provVal');
  if(pvEl){pvEl.textContent='toca para seleccionar';pvEl.classList.add('placeholder');}
  var pvInput=document.getElementById('p'+i+'prov');
  if(pvInput) pvInput.value='';
  // Clear tramite
  var trEl=document.getElementById('p'+i+'tramVal');
  if(trEl){trEl.textContent='toca para seleccionar';trEl.classList.add('placeholder');}
  // Clear acceso/ccmode buttons to default (Sin Cl@ve + PIN — wahi jo khali value ka matlab hai)
  // v2.29.3 FIX: pehle yahan galat IDs (sinClave/conClave — exist hi nahi karte) the: khali profile par PICHLI person ka "Con Cl@ve"
  // button roshan rehta tha jab ke andar value khali (= Sin Cl@ve) save hoti thi => bot Sin Cl@ve chunta tha.
  var bs=document.getElementById('p'+i+'bsin'), bc=document.getElementById('p'+i+'bcon'), ccp=document.getElementById('p'+i+'ccp');
  if(bs) bs.className='acb asin'; if(bc) bc.className='acb'; if(ccp) ccp.classList.remove('vis');
  ['epin','eperm','ecert'].forEach(function(x){ var e=document.getElementById('p'+i+x); if(e) e.className='eb'+(x==='epin'?' epin':''); });
  // Clear tab label
  var t=document.querySelector('.tab[data-p="'+i+'"]');
  if(t){t.textContent='📋 P'+(i+1);t.classList.remove('has');}
}

function applyUI(i,d){
  if(!d) return;
  // v91 FIX (Issue 3): s() now ALWAYS sets value (even if empty string) to ensure
  // old person's data is overwritten. Previously `if(e&&v!=null)` skipped undefined
  // values, leaving previous person's data in the field → data merge across profiles.
  const s=(id,v)=>{const e=document.getElementById(id);if(e)e.value=(v!=null?v:'');};
  // v92 FIX (Issue 5): Normalize oficina on load too — if storage somehow has "Empty"/"empty"
  // string (from older versions), show field as truly empty in UI instead of literal "Empty".
  const _normOfic = (v) => {
    const lv = (v||'').trim().toLowerCase();
    if (lv === 'empty' || lv === 'vacío' || lv === 'vacio' || lv === 'vacía' || lv === 'vacia'
        || lv === 'ninguna' || lv === 'ninguno' || lv === 'none' || lv === 'n/a' || lv === 'null') {
      return '';
    }
    return v || '';
  };
  s(`p${i}nm`,d.name||'');
  s(`p${i}ofic`,_normOfic(d.oficina));
  s(`p${i}ofic2`,d.oficina2||'');
  s(`p${i}tram2`,d.tramite2||'');
  s(`p${i}ctxt`,d.certText||'');
  s(`p${i}nie`,d.nie||''); s(`p${i}nom`,d.nombre||''); s(`p${i}ap1`,d.ap1||''); s(`p${i}ap2`,d.ap2||'');
  s(`p${i}fnac`,d.fnac||'');
  // Only fill País, Teléfono, Email if data already exists — never auto-fill blank profiles
  s(`p${i}pais`, d.pais || DEFAULT_PAIS);
  s(`p${i}tel`,  d.tel  || '');
  s(`p${i}eml`,  d.email|| '');
  // Update picker button display for tel/eml/oficina2
  (function(){
    var tv=d.tel||'', ev=d.email||'', ov=d.oficina2||'';
    var tb=document.getElementById('p'+i+'telVal'), eb=document.getElementById('p'+i+'emlVal'), ob=document.getElementById('p'+i+'ofic2Val');
    if(tb){if(tv){tb.textContent=tv;tb.classList.remove('placeholder');}else{tb.textContent='Toca para seleccionar...';tb.classList.add('placeholder');}}
    if(eb){if(ev){eb.textContent=ev;eb.classList.remove('placeholder');}else{eb.textContent='Toca para seleccionar...';eb.classList.add('placeholder');}}
    if(ob){if(ov){ob.textContent=ov;ob.classList.remove('placeholder');}else{ob.textContent='Toca para seleccionar oficina...';ob.classList.add('placeholder');}}
  })();
  s(`p${i}s4s`,d.s4s); s(`p${i}s4e`,d.s4e);
  s(`p${i}c4s`,d.c4s); s(`p${i}c4e`,d.c4e);
  s(`p${i}ckey`,d.captchaKey);
  // Restore delay settings
  (function(){
    var ddEl=document.getElementById('p'+i+'delayDate');
    if(ddEl && d.delayDate) ddEl.value=d.delayDate;
    ['telPasteMs','telRemoveMs','telRetypeMs','emailPasteMs','step8SigMs'].forEach(function(k){      // v2.29.5.3 (0 bhi wapas dikhe)
      var el=document.getElementById('p'+i+k);
      if(el) el.value=(d[k]===0||d[k]) ? d[k] : '';
    });
    var nsEl=document.getElementById('p'+i+'delayNieSpeed'), naEl=document.getElementById('p'+i+'delayNieAfter');
    if(nsEl && d.delayNieSpeed) nsEl.value=d.delayNieSpeed;
    if(naEl && d.delayNieAfter) naEl.value=d.delayNieAfter;
  })();
  // Restore calendar button labels
  const setCalBtn = (id, val) => {
    const el = document.getElementById(id);
    if (el && val) { el.textContent = val; el.classList.remove('ph'); }
  };
  setCalBtn(`p${i}libreStartVal`, d.s4s);
  setCalBtn(`p${i}libreEndVal`,   d.s4e);
  setCalBtn(`p${i}citaStartVal`,  d.c4s);
  setCalBtn(`p${i}citaEndVal`,    d.c4e);

  // Provincia picker restore
  if (d.provinciaText) {
    s(`p${i}prov`, d.provinciaText);
    currentProvincia[i] = d.provinciaText;
    const vEl = document.getElementById(`p${i}provVal`);
    if (vEl) { vEl.textContent = d.provinciaText; vEl.classList.remove('placeholder'); }
  }

  // Tramite picker restore
  if (d.tramiteText) {
    s(`p${i}tram`, d.tramiteText);
    const tEl = document.getElementById(`p${i}tramVal`);
    if (tEl) { tEl.textContent = d.tramiteText; tEl.classList.remove('placeholder'); }
  }

  const acc=d.acceso||'SIN_CLAVE';
  document.getElementById(`p${i}acc`).value=acc;
  document.getElementById(`p${i}bsin`).className='acb'+(acc==='SIN_CLAVE'?' asin':'');
  document.getElementById(`p${i}bcon`).className='acb'+(acc==='CON_CLAVE'?' acon':'');
  document.getElementById(`p${i}ccp`).classList.toggle('vis',acc==='CON_CLAVE');

  const m=d.ccmode||'PIN';
  document.getElementById(`p${i}ccm`).value=m;
  ['epin','eperm','ecert'].forEach(x=>document.getElementById(`p${i}${x}`).className='eb');
  if(m==='PIN')         document.getElementById(`p${i}epin`).className='eb epin';
  if(m==='PERMANENTE')  document.getElementById(`p${i}eperm`).className='eb eperm';
  if(m==='CERTIFICADO') document.getElementById(`p${i}ecert`).className='eb ecert';
  document.getElementById(`p${i}cs`).classList.toggle('vis',m==='CERTIFICADO');
  document.getElementById(`p${i}ptip`).style.display  =m==='PIN'?'':'none';
  document.getElementById(`p${i}rmtip`).style.display =m==='PERMANENTE'?'':'none';

  const tab=document.querySelector(`.tab[data-p="${i}"]`);
  if(tab){
    tab.textContent='📋 '+(d.name||`P${i+1}`).substring(0,6);
    if(d.nie||d.nombre) tab.classList.add('has');
  }
}

// ── Build bot settings ──
function mkSettings(d){
  return {
    pi:d.pi, profileName:d.name,
    provinciaText:d.provinciaText, tramiteText:d.tramiteText,
    oficina:d.oficina, oficina2:d.oficina2, acceso:d.acceso, conClaveMode:d.ccmode,
    captchaKey:d.captchaKey,
    certText:d.certText,
    nie:d.nie, nombre:d.nombre, apellido1:d.ap1, apellido2:d.ap2,
    fechaNacimiento:d.fnac, pais:d.pais, telefono:d.tel, email:d.email,
    s4_start:d.s4s, s4_end:d.s4e,
    c4_start:d.c4s, c4_end:d.c4e,
    f_nie:d.nie, f_tel:d.tel, f_email:d.email,
    f_acceso:d.acceso, f_conClaveMode:d.ccmode, certName:d.certText,
    delayDateRange: d.delayDate || DEFAULT_DELAY_DATE,
    telPasteMs: d.telPasteMs, telRemoveMs: d.telRemoveMs, telRetypeMs: d.telRetypeMs,      // v2.29.5.3
    emailPasteMs: d.emailPasteMs, step8SigMs: d.step8SigMs,
    delayNieSpeed:       d.delayNieSpeed       || undefined,
    delayNieAfter:       d.delayNieAfter       || undefined,
  };
}

let activeP=null;

// ── Reset all buttons to default state ──
function resetAllBtns(){
  for(let x=0;x<N;x++){
    const b=document.getElementById(`sb${x}`);
    if(b){b.className='startbtn';b.textContent='▶ INICIAR';}
  }
  document.getElementById('aind').style.display='none';
  document.getElementById('sind').style.display='none';
}

// ── Inject config into open bot tabs ──
function injectConfig(cfg){
  chrome.tabs.query({url:['https://icp.administracionelectronica.gob.es/*','https://*.gob.es/*']},tabs=>{
    tabs.forEach(tab=>{
      chrome.scripting.executeScript({
        target:{tabId:tab.id},
        world:'MAIN',
        func:s=>{
          window.__CITA__=s; window.__CITA_ON__=true;
          var el=document.getElementById('__cita_cfg__');
          if(el){el.setAttribute('data-cfg',JSON.stringify(s));el.setAttribute('data-on','1');}
          else{
            var m=document.createElement('meta');
            m.id='__cita_cfg__';
            m.setAttribute('data-cfg',JSON.stringify(s));
            m.setAttribute('data-on','1');
            (document.head||document.documentElement).appendChild(m);
          }
          console.log('%c[Cita] Config injected | Prov:'+s.provinciaText+' | Tram:'+s.tramiteText.substring(0,25),'color:#00cc66;font-weight:bold;');
        },
        args:[cfg]
      }).catch(e=>console.error('[Cita] executeScript error:',e));
    });
  });
}

function startBot(i){
  // i = sub-profile index (0-7) within current person
  const gi = globalIdx(activePerson, i);  // global profile index
  const btn=document.getElementById(`sb${i}`);

  // If this exact global profile is running → STOP it
  if(activeP===gi){
    activeP=null;
    resetAllBtns();
    document.querySelectorAll('.person-tab').forEach(t=>t.classList.remove('running'));
    chrome.storage.local.set({activeProfile:null,citaSettings:null,botStopped:false,botStoppedOficina:''});
    return;
  }

  // FIX v37: Stop ALL running profiles across ALL persons before starting new one
  activeP=null;
  resetAllBtns();
  document.querySelectorAll('.person-tab').forEach(t=>t.classList.remove('running'));
  // Kill any previously running bot in storage
  chrome.storage.local.set({botStopped:false,botStoppedOficina:'',activeProfile:null,citaSettings:null});

  // FIX v37: Snapshot activePerson now — prevents race if user taps tabs quickly
  const savingPerson = activePerson;

  // FIX v42: Save ONLY the currently visible person's DOM panels (savingPerson === activePerson)
  // then read TARGET person's profile from storage — never from DOM of wrong person.
  // saveAll() was writing DOM (which belongs to activePerson) into wrong person's slots.
  chrome.storage.local.get(['allProfiles'], r=>{
    const all = r.allProfiles || new Array(NP*N).fill(null);
    // v93 FIX (Issue 6): Save only the currently displayed person's DOM into their own slots
    // GUARD: only write if DOM still belongs to savingPerson (prevents cross-person contamination)
    if (_domBelongsTo === savingPerson) {
      for(let si=0;si<N;si++) all[globalIdx(savingPerson,si)] = collectSafe(si, all[globalIdx(savingPerson,si)]);
    }
    chrome.storage.local.set({allProfiles: all}, ()=>{
    chrome.storage.local.get(['allProfiles'], r=>{
      const all = r.allProfiles || new Array(NP*N).fill(null);
      // Read TARGET person's profile from storage (never from DOM)
      const d = all[gi];
      if(!d){
        console.error('[Cita v37] startBot: allProfiles[gi='+gi+'] is null — profile not saved?');
        return;
      }
      const cfg = mkSettings(d);
      cfg.activePerson = savingPerson;
      cfg.activePersonName = PERSONS[savingPerson];

      activeP=gi;
      btn.className='startbtn run';
      btn.textContent='⏹ DETENER';

      chrome.storage.local.set({citaSettings:cfg, activeProfile:gi, activePerson:savingPerson}, ()=>{
        injectConfig(cfg);
        const ind=document.getElementById('aind');
        const personName=PERSONS[savingPerson];
        ind.textContent=`🤖 ${personName} › ${d.name||'P'+(i+1)} | ${d.provinciaText||'?'} | ${(d.tramiteText||'?').substring(0,22)}`;
        ind.style.display='block';
        document.getElementById('sind').style.display='none';
        updatePersonTabRunningState();
        // v2.21: relay ON ho to START par foran pehla (provincia) page khul jaye
        chrome.storage.local.get(['relayEnabled'], x=>{ if(x.relayEnabled) setTimeout(()=>{ try{ chrome.runtime.sendMessage({type:'RELAY_OPEN_TAB'}); }catch(e){} }, 700); });
      });
    });
    }); // close set allProfiles
  });   // close get allProfiles
}

function saveAll(cb){
  // Always snapshot activePerson at call time — DOM always belongs to activePerson
  const savingPerson = activePerson;
  // v93 FIX (Issue 6): GUARD — only save if DOM still belongs to savingPerson.
  // Prevents cross-person contamination if saveAll is called during/after a person switch.
  if (_domBelongsTo !== savingPerson) {
    // DOM belongs to a different person now — do NOT write DOM into savingPerson's slots.
    // Just update tab labels from existing storage and return.
    chrome.storage.local.get(['allProfiles'], r=>{
      const all = r.allProfiles || new Array(NP*N).fill(null);
      for(let i=0;i<N;i++){
        const d = all[globalIdx(savingPerson,i)] || {};
        const t=document.querySelector(`.tab[data-p="${i}"]`);
        if(t){t.textContent='📋 '+(d.name||`P${i+1}`).substring(0,6);if(d.nie||d.nombre)t.classList.add('has');}
      }
      if(cb) cb();
    });
    return;
  }
  chrome.storage.local.get(['allProfiles'], r=>{
    const all = r.allProfiles || new Array(NP*N).fill(null);
    for(let i=0;i<N;i++){
      // v93: collectSafe = DOM is source of truth (no GUARDED merge)
      const existing = all[globalIdx(savingPerson,i)];
      const d = collectSafe(i, existing);
      // ONLY write to savingPerson's own slots — never touch other persons' data
      all[globalIdx(savingPerson,i)] = d;
      const t=document.querySelector(`.tab[data-p="${i}"]`);
      if(t){t.textContent='📋 '+(d.name||`P${i+1}`).substring(0,6);if(d.nie||d.nombre)t.classList.add('has');}
    }
    chrome.storage.local.set({allProfiles:all}, cb||null);
  });
}

document.getElementById('svbtn').onclick=()=>{
  saveAll(()=>{
    const t=document.getElementById('toast');
    t.style.display='block'; t.textContent='✅ Todos los perfiles guardados!';
    setTimeout(()=>t.style.display='none',2500);

    // v93 FIX (Issue 7): If bot is running, re-inject updated config so the running
    // bot picks up the new oficina value immediately (e.g. user cleared field + saved).
    // Without this, the running bot keeps using the OLD config (with old oficina value)
    // and keeps reloading even though the user cleared the field.
    chrome.storage.local.get(['activeProfile','allProfiles'], function(r) {
      if (r.activeProfile != null && r.allProfiles && r.allProfiles[r.activeProfile]) {
        const d = r.allProfiles[r.activeProfile];
        const cfg = mkSettings(d);
        cfg.activePerson = activePerson;
        cfg.activePersonName = PERSONS[activePerson];
        injectConfig(cfg);
        console.log('[Cita v93] Config re-injected after save — running bot updated.');
      }
    });
  });
};

// ── Clear Cookies Button ──
document.getElementById('clearCookiesBtn').addEventListener('click', function() {
  var btn = this;
  btn.textContent = '⏳ Clearing...';
  btn.style.opacity = '0.6';
  btn.disabled = true;
  chrome.runtime.sendMessage({ type: 'CLEAR_MAIN_COOKIES' }, function(resp) {
    var t = document.getElementById('toast');
    if (resp && resp.ok) {
      t.style.display='block';
      t.textContent = '🍪 Cookies clear! (' + (resp.cleared||0) + ') — Tab reload ho raha hai...';
      setTimeout(()=>{ t.style.display='none'; }, 3000);
    } else {
      t.style.display='block';
      t.textContent = '❌ Cookie clear fail — try again';
      setTimeout(()=>{ t.style.display='none'; }, 3000);
    }
    btn.textContent = '🍪 Clear Cookies';
    btn.style.opacity = '';
    btn.disabled = false;
  });
});

// Load saved data — person-aware
chrome.storage.local.get(['allProfiles','activeProfile','activePerson','botStopped','botStoppedOficina'],r=>{
  // Restore activePerson
  activePerson = (r.activePerson!=null) ? r.activePerson : 0;
  _domBelongsTo = activePerson; // DOM starts with activePerson's data
  // Highlight correct person tab
  document.querySelectorAll('.person-tab').forEach((t,idx)=>{
    t.classList.toggle('on', idx===activePerson);
  });
  // Clear all panels first (no defaults, truly empty)
  for(let di=0; di<N; di++) clearUI(di);
  // Load current person's profiles into panels
  const all = r.allProfiles || new Array(NP*N).fill(null);

  // v93 FIX (Issue 6): Cross-person contamination prevention.
  // The root cause was collectSafe()'s GUARDED logic which preserved contaminated
  // storage data when DOM was blank. Now collectSafe = DOM is source of truth (v93),
  // so when user clears a contaminated profile and saves, the blank DOM overwrites
  // the contaminated storage value — contamination is permanently resolved.
  //
  // No automatic one-time cleanup is performed because we cannot reliably determine
  // which person owns the "real" data when multiple persons have identical data.
  // Instead, the user can manually clear any contaminated profile (via Clear button
  // or by editing fields), and with v93 collectSafe, those clears now persist.
  // The _domBelongsTo guard in switchPerson/saveAll/startBot/autoSave ensures
  // DOM data is only ever written to the correct person's storage slots.

  for(let i=0;i<N;i++){
    const d = all[globalIdx(activePerson,i)];
    if(d) applyUI(i, d);
  }
  // FIX v36: Restore last active sub-tab for this person
  chrome.storage.local.get(['activeSubTab_'+activePerson], function(rt){
    const savedTab = rt['activeSubTab_'+activePerson];
    if (savedTab != null && savedTab >= 0 && savedTab < N) {
      document.querySelectorAll('.tab').forEach(x=>x.classList.remove('on'));
      document.querySelectorAll('.panel').forEach(x=>x.classList.remove('on'));
      const tabEl = document.querySelector('.tab[data-p="'+savedTab+'"]');
      if (tabEl) tabEl.classList.add('on');
      const panEl = document.getElementById('pan'+savedTab);
      if (panEl) panEl.classList.add('on');
    }
  });

  if(r.botStopped){
    activeP=null;
    const sind=document.getElementById('sind');
    const ofName=r.botStoppedOficina||'oficina preferida';
    sind.textContent='🛑 BOT DETENIDO — Sin citas en: "'+ofName+'". Pulsa INICIAR para reintentar.';
    sind.style.display='block';
    document.getElementById('aind').style.display='none';
  } else {
    const ap=r.activeProfile;
    if(ap!=null){
      activeP=ap;
      // ap is a global index; show button only if on correct person
      const runPerson=personOfGlobal(ap);
      const runSub=subOfGlobal(ap);
      if(runPerson===activePerson){
        const b=document.getElementById('sb'+runSub);
        if(b){b.className='startbtn run';b.textContent='⏹ DETENER';}
      }
      const d=all[ap];
      if(d){
        const ind=document.getElementById('aind');
        const pName=PERSONS[runPerson]||('P'+(runPerson+1));
        ind.textContent='🤖 '+pName+' › '+(d.name||'P'+(runSub+1))+' | '+(d.provinciaText||'?');
        ind.style.display='block';
      }
      updatePersonTabRunningState();
    }
  }
});



// ══════════════════════════════════════════════════════
// CALENDAR — Single date picker (tap start btn → pick, tap end btn → pick)
// ══════════════════════════════════════════════════════
(function(){
  const MONTHS = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                  'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  const DAYS   = ['Lu','Ma','Mi','Ju','Vi','Sa','Do'];

  // calTarget: { pi, type:'cita'|'libre', which:'start'|'end' }
  let calTarget = null;
  let calYear = 0, calMonth = 0;
  // Store current range values per profile+type so we can highlight them
  // We read directly from hidden inputs

  function fmt(d) {
    return String(d.getDate()).padStart(2,'0') + '/' +
           String(d.getMonth()+1).padStart(2,'0') + '/' + d.getFullYear();
  }
  function parseDD(s) {
    if (!s) return null;
    var m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!m) return null;
    return new Date(+m[3], +m[2]-1, +m[1]);
  }
  function sameDay(a,b) {
    return a && b && a.getFullYear()===b.getFullYear() &&
           a.getMonth()===b.getMonth() && a.getDate()===b.getDate();
  }

  function getCalIds(pi, type) {
    return type === 'cita'
      ? { startId: `p${pi}c4s`, endId: `p${pi}c4e`, sLblId: `p${pi}citaStartVal`, eLblId: `p${pi}citaEndVal` }
      : { startId: `p${pi}s4s`, endId: `p${pi}s4e`, sLblId: `p${pi}libreStartVal`, eLblId: `p${pi}libreEndVal` };
  }

  function renderCal() {
    const { pi, type, which } = calTarget;
    const { startId, endId } = getCalIds(pi, type);
    const rS = parseDD((document.getElementById(startId)||{}).value);
    const rE = parseDD((document.getElementById(endId)||{}).value);

    const typeLabel = type === 'cita' ? 'Cita' : 'Libre';
    const label = (which==='start' ? '📅 Selecciona Inicio' : '📅 Selecciona Fin') + ' (' + typeLabel + ')';
    document.getElementById('calTitle').textContent = label;
    document.getElementById('calMonth').textContent = MONTHS[calMonth] + ' ' + calYear;

    const grid = document.getElementById('calGrid');
    let html = DAYS.map(d=>`<div class="cal-day-name">${d}</div>`).join('');

    const first = new Date(calYear, calMonth, 1);
    let offset = first.getDay()-1; if(offset<0) offset=6;
    for(let i=0;i<offset;i++) html+='<div class="cal-day empty"></div>';

    const daysInMonth = new Date(calYear, calMonth+1, 0).getDate();
    const today = new Date(); today.setHours(0,0,0,0);

    for(let d=1;d<=daysInMonth;d++){
      const dt = new Date(calYear, calMonth, d);
      const isPast = dt < today;
      let cls = 'cal-day';
      if(isPast) cls+=' disabled';
      if(sameDay(dt,rS)) cls+=' range-start';
      else if(sameDay(dt,rE)) cls+=' range-end';
      else if(rS && rE && dt>rS && dt<rE) cls+=' in-range';
      if(sameDay(dt,today)) cls+=' today';
      html+=`<div class="${cls}" data-d="${d}">${d}</div>`;
    }
    grid.innerHTML = html;

    // Update badges
    document.getElementById('calStartVal').textContent = rS ? fmt(rS) : '—';
    document.getElementById('calEndVal').textContent   = rE ? fmt(rE) : '—';
    document.getElementById('calStartBadge').classList.toggle('active', !!rS);
    document.getElementById('calEndBadge').classList.toggle('active', !!rE);
  }

  function openCal(pi, type, which) {
    calTarget = { pi, type, which };
    const { startId, endId } = getCalIds(pi, type);
    const refId = which==='start' ? startId : endId;
    const existing = parseDD((document.getElementById(refId)||{}).value);
    const now = new Date();
    calYear  = existing ? existing.getFullYear() : now.getFullYear();
    calMonth = existing ? existing.getMonth()    : now.getMonth();
    renderCal();
    document.getElementById('calOverlay').classList.add('open');
  }

  function closeCal() {
    document.getElementById('calOverlay').classList.remove('open');
    calTarget = null;
  }

  // Day click — just pick single date
  document.getElementById('calGrid').addEventListener('click', e => {
    const day = e.target.closest('.cal-day');
    if(!day || day.classList.contains('empty') || day.classList.contains('disabled')) return;
    if(!calTarget) return;
    const { pi, type, which } = calTarget;
    const { startId, endId, sLblId, eLblId } = getCalIds(pi, type);
    const picked = new Date(calYear, calMonth, parseInt(day.dataset.d));
    const pickedStr = fmt(picked);

    if(which==='start') {
      document.getElementById(startId).value = pickedStr;
      // If end is before new start, clear end
      const rE = parseDD((document.getElementById(endId)||{}).value);
      if(rE && picked > rE) document.getElementById(endId).value = '';
    } else {
      // end must be >= start
      const rS = parseDD((document.getElementById(startId)||{}).value);
      if(rS && picked < rS) {
        // swap: put picked as start, old start as end
        document.getElementById(endId).value   = (document.getElementById(startId)||{}).value;
        document.getElementById(startId).value = pickedStr;
      } else {
        document.getElementById(endId).value = pickedStr;
      }
    }

    // Update individual start/end label buttons
    const sVal = (document.getElementById(startId)||{}).value;
    const eVal = (document.getElementById(endId)||{}).value;
    const sLbl = document.getElementById(sLblId);
    const eLbl = document.getElementById(eLblId);
    if(sLbl && sVal){ sLbl.textContent=sVal; sLbl.classList.remove('ph'); }
    if(eLbl && eVal){ eLbl.textContent=eVal; eLbl.classList.remove('ph'); }

    closeCal();
  });

  document.getElementById('calPrev').onclick = () => {
    calMonth--; if(calMonth<0){calMonth=11;calYear--;} renderCal();
  };
  document.getElementById('calNext').onclick = () => {
    calMonth++; if(calMonth>11){calMonth=0;calYear++;} renderCal();
  };
  document.getElementById('calClose').onclick = closeCal;
  // Hide "Confirmar" button — not needed, click selects directly
  document.getElementById('calDone').style.display = 'none';
  document.getElementById('calOverlay').addEventListener('click', e=>{
    if(e.target===document.getElementById('calOverlay')) closeCal();
  });

  // Open calendar on button click
  document.addEventListener('click', e=>{
    const btn = e.target.closest('.cal-input-btn');
    if(!btn) return;
    openCal(+btn.dataset.pi, btn.dataset.type, btn.dataset.which);
  });

  // ── Cualquier button handler ──
  document.addEventListener('click', e=>{
    const btn = e.target.closest('.cualquier-btn');
    if(!btn) return;
    const pi = btn.dataset.pi;
    const inp = document.getElementById('p' + pi + 'ofic');
    if(inp) {
      inp.value = 'cualquier';
      inp.dispatchEvent(new Event('input', {bubbles:true}));
      btn.textContent = '✅ Cualquier';
      setTimeout(()=>{ btn.textContent = '🏢 Cualquier'; }, 1200);
    }
  });

  // ── Clear Tel/Email/Oficina2 button handler ──
  document.addEventListener('click', e=>{
    const btn = e.target.closest('.clear-field-btn');
    if(!btn) return;
    const pi = btn.dataset.pi;
    const field = btn.dataset.field; // 'tel' | 'eml' | 'ofic2'
    const hidId  = `p${pi}${field}`;
    const valId  = `p${pi}${field}Val`;
    const hidEl  = document.getElementById(hidId);
    const valEl  = document.getElementById(valId);
    if(hidEl) hidEl.value = '';
    if(valEl){ valEl.textContent = field === 'ofic2' ? 'Toca para seleccionar oficina...' : 'Toca para seleccionar...'; valEl.classList.add('placeholder'); }
    // Save cleared value to storage immediately
    saveAll(function(){
      const t = document.getElementById('toast');
      t.style.display = 'block';
      t.textContent = (field === 'tel' ? '📞 Tel' : field === 'eml' ? '📧 Email' : '🏢 Oficina Step2') + ' khali ho gaya!';
      setTimeout(()=>{ t.style.display='none'; }, 1200);
    });
  });
})();

// 🗑 Clear personal data button — with confirmation
document.getElementById('panels').addEventListener('click', e => {
  const btn = e.target.closest('.clearpanel-btn'); if (!btn) return;
  e.stopPropagation();
  const pi = parseInt(btn.dataset.pi);
  const pname = document.getElementById('p'+pi+'nm').value || 'Profile '+(pi+1);
  if (!confirm('⚠️ "' + pname + '" ka personal data delete karna chahte ho?\n\n(NIE, Nombre, Apellidos, Fecha, País)\n\nYe action undo nahi hoga.')) return;
  ['nie','nom','ap1','ap2','fnac','pais'].forEach(f => {
    const el = document.getElementById('p'+pi+f);
    if (el) el.value = f === 'pais' ? DEFAULT_PAIS : '';
  });
  chrome.storage.local.get(['allProfiles'], r => {
    const all = r.allProfiles || new Array(NP*N).fill(null);
    const gi = globalIdx(activePerson, pi);
    const existing = all[gi] || {};
    existing.nie = ''; existing.nombre = ''; existing.ap1 = ''; existing.ap2 = '';
    existing.fnac = ''; existing.pais = DEFAULT_PAIS;
    all[gi] = existing;
    chrome.storage.local.set({allProfiles: all}, () => {
      console.log('[ClearPanel] Profile ' + pname + ' personal data cleared');
    });
  });
});

// ── Auto-save current person's data when popup closes or hides ──
function autoSaveCurrentPerson() {
  if (window.__CITA_SKIP_AUTOSAVE__) return;      // v2.29.5.4: M par W ka naya data aate hi panel reload — purana DOM save nahi
  const savingPerson = activePerson;
  chrome.storage.local.get(['allProfiles'], function(r) {
    const all = r.allProfiles || new Array(NP*N).fill(null);
    if (_domBelongsTo === savingPerson) { for(let i=0;i<N;i++) all[globalIdx(savingPerson,i)] = collectSafe(i, all[globalIdx(savingPerson,i)]); }
    chrome.storage.local.set({allProfiles: all, activePerson: savingPerson});
  });
}
window.addEventListener('beforeunload', autoSaveCurrentPerson);
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'hidden') autoSaveCurrentPerson();
});
