package com.example.ui

import android.app.Application
import android.webkit.CookieManager
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.AppPreferencesRepository
import com.example.domain.catalog.SpainCatalog
import com.example.domain.model.AutomationLogEntry
import com.example.domain.model.CertFixLogEntry
import com.example.domain.model.CitaDetails
import com.example.domain.model.CitaProfile
import com.example.domain.model.GlobalSettings
import com.example.domain.model.LogLevel
import com.example.domain.model.ProxyConfigState
import com.example.domain.model.ProxyStatusSnapshot
import com.example.domain.model.ProxyTestItemResult
import com.example.domain.model.RelayConfigState
import com.example.domain.model.RelayMarksState
import com.example.domain.model.RelayStatusSnapshot
import com.example.domain.util.SmartPasteParser
import com.example.engine.CitaWebViewBridge
import com.example.engine.DataManager
import com.example.engine.NotificationVoiceManager
import com.example.engine.ProxyManager
import com.example.engine.RelayManager
import com.example.engine.RelayMarksManager
import com.example.engine.TelegramManager
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class CitaUiState(
    val profiles: List<CitaProfile> = emptyList(),
    val activePerson: Int = 0,
    val activeGlobalIdx: Int = 0,
    val botEnabled: Boolean = false,
    val globalSettings: GlobalSettings = GlobalSettings(),
    val phoneList: List<String> = SpainCatalog.DEFAULT_PHONE_LIST,
    val emailList: List<String> = SpainCatalog.DEFAULT_EMAIL_LIST,
    val oficinasByProv: Map<String, List<String>> = emptyMap(),
    val proxyConfig: ProxyConfigState = ProxyConfigState(),
    val proxyStatus: ProxyStatusSnapshot = ProxyStatusSnapshot(),
    val relayConfig: RelayConfigState = RelayConfigState(),
    val relayStatus: RelayStatusSnapshot = RelayStatusSnapshot(),
    val relayMarks: RelayMarksState = RelayMarksState(),
    val certFixLogs: List<CertFixLogEntry> = emptyList(),
    val logs: List<AutomationLogEntry> = emptyList(),
    val proxyTesting: Boolean = false,
    val proxyTestResults: List<ProxyTestItemResult> = emptyList(),
    val currentWebUrl: String = "https://icp.administracionelectronica.gob.es/icpplus/index.html"
)

class CitaBotViewModel(application: Application) : AndroidViewModel(application) {

    companion object {
        const val ICP_HOME_URL = "https://icp.administracionelectronica.gob.es/icpplus/index.html"
    }

    val repo = AppPreferencesRepository(application)
    val notifier = NotificationVoiceManager(application)
    val proxyManager = ProxyManager(application, repo)
    val dataManager = DataManager(repo, notifier)
    val relayManager = RelayManager(application, repo)
    val relayMarksManager = RelayMarksManager(repo)
    val telegramManager = TelegramManager(application, repo)

    private val _logs = MutableStateFlow<List<AutomationLogEntry>>(emptyList())
    private val _proxyTesting = MutableStateFlow(false)
    private val _proxyTestResults = MutableStateFlow<List<ProxyTestItemResult>>(emptyList())
    private val _currentWebUrl = MutableStateFlow(ICP_HOME_URL)

    private val _toastEvents = MutableSharedFlow<String>(extraBufferCapacity = 16)
    val toastEvents: SharedFlow<String> = _toastEvents.asSharedFlow()

    private val _reloadWebCommand = MutableSharedFlow<String?>(extraBufferCapacity = 8)
    val reloadWebCommand: SharedFlow<String?> = _reloadWebCommand.asSharedFlow()

    val bridge = CitaWebViewBridge(
        context = application,
        repo = repo,
        proxyManager = proxyManager,
        dataManager = dataManager,
        relayManager = relayManager,
        relayMarksManager = relayMarksManager,
        telegramManager = telegramManager,
        notifier = notifier,
        onLog = { entry -> appendLog(entry) },
        onProfileSwitched = { nextIdx ->
            appendLog(AutomationLogEntry(tag = "PERFIL", message = "Cambiado automáticamente a P${nextIdx + 1}", level = LogLevel.INFO))
            _reloadWebCommand.tryEmit(ICP_HOME_URL)
        },
        onBotStoppedByData = { reason ->
            viewModelScope.launch {
                repo.setBotEnabled(false)
                appendLog(AutomationLogEntry(tag = "BOT", message = "Detenido: $reason", level = LogLevel.WARN))
            }
        }
    )

    val uiState: StateFlow<CitaUiState> = combine(
        repo.profilesFlow,
        repo.activePersonFlow,
        repo.activeGlobalIdxFlow,
        repo.botEnabledFlow,
        repo.globalSettingsFlow
    ) { profiles, person, activeIdx, botOn, gs ->
        CitaUiState(
            profiles = profiles,
            activePerson = person,
            activeGlobalIdx = activeIdx,
            botEnabled = botOn,
            globalSettings = gs
        )
    }.combine(
        combine(
            repo.phoneListFlow,
            repo.emailListFlow,
            repo.oficinasByProvFlow,
            repo.proxyStateFlow,
            proxyManager.status
        ) { phones, emails, ofics, pxCfg, pxStat ->
            Tuple5(phones, emails, ofics, pxCfg, pxStat)
        }
    ) { base, extra ->
        base.copy(
            phoneList = extra.a,
            emailList = extra.b,
            oficinasByProv = extra.c,
            proxyConfig = extra.d,
            proxyStatus = extra.e
        )
    }.combine(
        combine(
            repo.relayConfigFlow,
            relayManager.status,
            repo.relayMarksFlow,
            repo.certFixLogFlow,
            _logs
        ) { rlCfg, rlStat, marks, certLogs, logs ->
            Tuple5(rlCfg, rlStat, marks, certLogs, logs)
        }
    ) { base, extra ->
        base.copy(
            relayConfig = extra.a,
            relayStatus = extra.b,
            relayMarks = extra.c,
            certFixLogs = extra.d,
            logs = extra.e
        )
    }.combine(
        combine(_currentWebUrl, _proxyTesting, _proxyTestResults) { url, testing, results ->
            Triple(url, testing, results)
        }
    ) { base, extra ->
        base.copy(
            currentWebUrl = extra.first,
            proxyTesting = extra.second,
            proxyTestResults = extra.third
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = CitaUiState()
    )

    init {
        viewModelScope.launch {
            dataManager.checkAndResetIfNewDay()
            telegramManager.flushPending(repo.relayConfigFlow.first().url.takeIf { it.isNotBlank() })
        }
        viewModelScope.launch {
            relayManager.incomingEvents.collect { ev ->
                bridge.pushRelayEventToPage(ev)
                handleIncomingRelayEvent(ev)
            }
        }
    }

    private suspend fun handleIncomingRelayEvent(ev: JSONObject) {
        val type = ev.optString("type")
        val fromRole = ev.optString("role")
        val myCfg = repo.relayConfigFlow.first()
        if (type.isNotBlank()) {
            appendLog(AutomationLogEntry(tag = "RELAY", message = "Evento recibido: $type ($fromRole)", level = LogLevel.INFO))
        }
        if (!myCfg.enabled) return

        when (type) {
            "M_ACTIVE" -> {
                val mNie = ev.optString("nie")
                if (mNie.isNotBlank()) {
                    relayManager.updateMActive(mNie, ev.optInt("gi", -1))
                }
            }
            "M_GOT_FULL" -> {
                val cnt = ev.optInt("count", 8)
                val ts = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
                relayManager.updateMSyncSummary("✅ $cnt profile mila ($ts)")
            }
            "M_DONE" -> {
                val nie = ev.optString("nie")
                if (nie.isNotBlank()) {
                    dataManager.markNieDone(nie)
                    bridge.refreshStorageSnapshot()
                }
            }
            "R_MARKS" -> {
                val arr = ev.optJSONArray("marks")
                if (arr != null && arr.length() > 0) {
                    val parsed = (0 until arr.length()).map { arr.optInt(it, -1) }.filter { it in 0..59 }.distinct().sorted()
                    if (parsed.isNotEmpty()) {
                        val cur = repo.relayMarksFlow.first()
                        repo.saveRelayMarks(cur.copy(marks = parsed))
                        bridge.pushLiveConfigUpdate()
                    }
                }
            }
            "W_PROXY" -> {
                if (myCfg.role == "M" || myCfg.role == "R") {
                    val rawList = ev.optString("rawList")
                    if (rawList.isNotBlank()) {
                        proxyManager.saveConfig(
                            enabled = ev.optBoolean("enabled", false),
                            splitEnabled = ev.optBoolean("splitEnabled", true),
                            reloadNumberOneBased = ev.optInt("reloadNum", 1),
                            rawList = rawList
                        )
                        bridge.pushLiveConfigUpdate()
                    }
                }
            }
            "W_FULL" -> {
                if (myCfg.role == "M") {
                    val personIdx = ev.optInt("person", 0).coerceIn(0, SpainCatalog.PERSONS.lastIndex)
                    val profArr = ev.optJSONArray("profiles")
                    if (profArr != null && profArr.length() > 0) {
                        val all = repo.profilesFlow.first().toMutableList()
                        val base = personIdx * SpainCatalog.SUB_PROFILES_PER_PERSON
                        var copied = 0
                        for (i in 0 until profArr.length().coerceAtMost(SpainCatalog.SUB_PROFILES_PER_PERSON)) {
                            val obj = profArr.optJSONObject(i) ?: continue
                            val gIdx = base + i
                            val decoded = runCatching {
                                repo.json.decodeFromString<CitaProfile>(obj.toString()).copy(globalIndex = gIdx, pi = i)
                            }.getOrNull()
                            if (decoded != null && gIdx in all.indices) {
                                all[gIdx] = decoded
                                copied++
                            }
                        }
                        repo.saveProfiles(all)
                        repo.setActivePerson(personIdx)
                        val ts = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
                        relayManager.updateMSyncSummary("✅ $copied profile mila ($ts)")
                        relayManager.sendEvent(JSONObject().put("type", "M_GOT_FULL").put("role", "M").put("count", copied))
                    }
                    ev.optJSONObject("globalSettings")?.let { gsObj ->
                        runCatching { repo.json.decodeFromString<GlobalSettings>(gsObj.toString()) }
                            .getOrNull()?.let { repo.saveGlobalSettings(it) }
                    }
                    bridge.pushLiveConfigUpdate()
                }
            }
            "START" -> {
                if (myCfg.role == "M" && fromRole == "W") {
                    val peerNie = ev.optString("nie")
                    val curIdx = repo.activeGlobalIdxFlow.first()
                    val picked = dataManager.switchToNextProfile(
                        currentIdx = curIdx,
                        reason = "Relay M sync",
                        role = "M",
                        peerNie = peerNie
                    )
                    if (picked != null) {
                        val pickedProf = repo.profilesFlow.first().getOrNull(picked)
                        relayManager.updateMActive(pickedProf?.nie.orEmpty(), picked)
                        relayManager.sendEvent(
                            JSONObject().put("type", "M_ACTIVE").put("role", "M")
                                .put("nie", pickedProf?.nie.orEmpty()).put("gi", picked)
                        )
                        repo.setBotEnabled(true)
                        bridge.pushLiveConfigUpdate()
                        _reloadWebCommand.emit(ICP_HOME_URL)
                    }
                } else if (myCfg.role == "R" && fromRole == "W") {
                    repo.setBotEnabled(true)
                    bridge.pushLiveConfigUpdate()
                    _reloadWebCommand.emit(ICP_HOME_URL)
                }
            }
            "STOP" -> {
                if ((myCfg.role == "M" || myCfg.role == "R") && fromRole == "W") {
                    repo.setBotEnabled(false)
                    bridge.pushLiveConfigUpdate()
                    if (myCfg.role == "M") relayManager.updateMActive("")
                }
            }
        }
    }

    private suspend fun broadcastWFullToRelay() {
        val cfg = repo.relayConfigFlow.first()
        if (!cfg.enabled || cfg.role != "W") return
        val personIdx = repo.activePersonFlow.first()
        val all = repo.profilesFlow.first()
        val base = personIdx * SpainCatalog.SUB_PROFILES_PER_PERSON
        val arr = JSONArray()
        for (i in 0 until SpainCatalog.SUB_PROFILES_PER_PERSON) {
            val p = all.getOrNull(base + i) ?: continue
            arr.put(JSONObject(repo.json.encodeToString(p)))
        }
        val gsJson = JSONObject(repo.json.encodeToString(repo.globalSettingsFlow.first()))
        val ev = JSONObject().apply {
            put("type", "W_FULL")
            put("role", "W")
            put("person", personIdx)
            put("profiles", arr)
            put("globalSettings", gsJson)
        }
        val res = relayManager.sendEvent(ev)
        val ts = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        if (res.isSuccess) {
            relayManager.updateMSyncSummary("📤 8 profiles bheje ($ts)")
        }
    }

    fun appendLog(entry: AutomationLogEntry) {
        val cur = _logs.value
        _logs.value = (listOf(entry) + cur).take(80)
    }

    fun recordCertFixLog(url: String, reason: String, recovered: Boolean) {
        viewModelScope.launch {
            repo.appendCertFixLog(
                CertFixLogEntry(
                    at = System.currentTimeMillis(),
                    url = url,
                    reason = reason,
                    recovered = recovered
                )
            )
        }
    }

    fun updateWebUrl(url: String) {
        _currentWebUrl.value = url
    }

    fun selectPerson(personIdx: Int) {
        viewModelScope.launch {
            repo.setActivePerson(personIdx)
            val curSub = uiState.value.activeGlobalIdx % SpainCatalog.SUB_PROFILES_PER_PERSON
            repo.setActiveGlobalIdx(personIdx * SpainCatalog.SUB_PROFILES_PER_PERSON + curSub)
            bridge.pushLiveConfigUpdate()
        }
    }

    fun selectSubProfile(subIdx: Int) {
        viewModelScope.launch {
            val gIdx = uiState.value.activePerson * SpainCatalog.SUB_PROFILES_PER_PERSON + subIdx
            repo.setActiveGlobalIdx(gIdx)
            bridge.pushLiveConfigUpdate()
        }
    }

    fun saveProfile(updated: CitaProfile, showToast: Boolean = false) {
        viewModelScope.launch {
            val cleaned = updated.copy(
                oficina = SmartPasteParser.normalizeEmptyOficina(updated.oficina)
            )
            repo.updateProfile(cleaned)
            bridge.pushLiveConfigUpdate()
            if (showToast) _toastEvents.emit("Perfil P${(cleaned.globalIndex % 8) + 1} guardado")
        }
    }

    fun saveAllNotice() {
        viewModelScope.launch {
            bridge.pushLiveConfigUpdate()
            broadcastWFullToRelay()
            _toastEvents.emit("Todos los perfiles guardados")
        }
    }

    fun clearPersonalData(globalIdx: Int) {
        viewModelScope.launch {
            val cur = uiState.value.profiles.getOrNull(globalIdx) ?: return@launch
            repo.updateProfile(
                cur.copy(
                    nie = "",
                    nombre = "",
                    ap1 = "",
                    ap2 = "",
                    fnac = "",
                    pais = SpainCatalog.DEFAULT_PAIS
                )
            )
            bridge.pushLiveConfigUpdate()
            _toastEvents.emit("Datos personales borrados")
        }
    }

    fun toggleBot(onNavigateToBrowser: (() -> Unit)? = null) {
        viewModelScope.launch {
            val next = !uiState.value.botEnabled
            val cur = uiState.value.profiles.getOrNull(uiState.value.activeGlobalIdx)
            if (next) {
                if (cur == null || cur.provinciaText.isBlank() || cur.tramiteText.isBlank()) {
                    _toastEvents.emit("Selecciona Provincia y Trámite antes de iniciar")
                    return@launch
                }
            }
            repo.setBotEnabled(next)
            bridge.pushLiveConfigUpdate()

            val rl = repo.relayConfigFlow.first()
            if (rl.enabled && rl.role == "W") {
                if (next && cur != null) {
                    broadcastWFullToRelay()
                    relayManager.sendEvent(
                        JSONObject().put("type", "START").put("role", "W")
                            .put("prov", cur.provinciaText).put("tram", cur.tramiteText)
                            .put("nie", cur.nie).put("gi", cur.globalIndex)
                    )
                } else if (!next) {
                    relayManager.sendEvent(JSONObject().put("type", "STOP").put("role", "W"))
                }
            }

            appendLog(
                AutomationLogEntry(
                    tag = "BOT",
                    message = if (next) "Bot INICIADO para P${uiState.value.activeGlobalIdx + 1}" else "Bot DETENIDO",
                    level = if (next) LogLevel.SUCCESS else LogLevel.WARN
                )
            )
            if (next) {
                _reloadWebCommand.emit(ICP_HOME_URL)
                onNavigateToBrowser?.invoke()
            } else {
                _reloadWebCommand.emit(null)
            }
        }
    }

    fun clearCookiesAndReload() {
        CookieManager.getInstance().removeAllCookies {
            CookieManager.getInstance().flush()
            appendLog(AutomationLogEntry(tag = "COOKIES", message = "Cookies borradas y página recargada", level = LogLevel.INFO))
            _reloadWebCommand.tryEmit(ICP_HOME_URL)
            _toastEvents.tryEmit("Cookies borradas")
        }
    }

    fun reloadCurrentWeb() {
        _reloadWebCommand.tryEmit(null)
    }

    fun goHomeIcp() {
        _reloadWebCommand.tryEmit(ICP_HOME_URL)
    }

    fun addPhone(number: String) {
        val clean = number.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            val list = uiState.value.phoneList
            if (clean !in list) repo.savePhoneList(list + clean)
        }
    }

    fun removePhone(number: String) {
        viewModelScope.launch {
            repo.savePhoneList(uiState.value.phoneList.filterNot { it == number })
        }
    }

    fun addEmail(email: String) {
        val clean = email.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch {
            val list = uiState.value.emailList
            if (clean !in list) repo.saveEmailList(list + clean)
        }
    }

    fun removeEmail(email: String) {
        viewModelScope.launch {
            repo.saveEmailList(uiState.value.emailList.filterNot { it == email })
        }
    }

    fun addOficinaForProv(prov: String, oficina: String) {
        val p = prov.trim()
        val o = oficina.trim()
        if (p.isEmpty() || o.isEmpty()) return
        viewModelScope.launch {
            val cur = uiState.value.oficinasByProv.toMutableMap()
            val list = (cur[p] ?: emptyList()).toMutableList()
            if (o !in list) {
                list.add(o)
                cur[p] = list
                repo.saveOficinasByProv(cur)
            }
        }
    }

    fun removeOficinaForProv(prov: String, oficina: String) {
        val p = prov.trim()
        viewModelScope.launch {
            val cur = uiState.value.oficinasByProv.toMutableMap()
            val list = (cur[p] ?: emptyList()).filterNot { it == oficina }
            cur[p] = list
            repo.saveOficinasByProv(cur)
        }
    }

    fun saveProxySettings(enabled: Boolean, split: Boolean, reloadNum: Int, rawList: String) {
        viewModelScope.launch {
            proxyManager.saveConfig(enabled, split, reloadNum, rawList)
            bridge.pushLiveConfigUpdate()
            val rl = repo.relayConfigFlow.first()
            if (rl.enabled && rl.role == "W") {
                relayManager.sendEvent(
                    JSONObject().put("type", "W_PROXY").put("role", "W")
                        .put("enabled", enabled).put("splitEnabled", split)
                        .put("reloadNum", reloadNum).put("rawList", rawList)
                )
            }
            _toastEvents.emit(if (enabled) "Proxy guardado y aplicado" else "Proxy desactivado")
        }
    }

    fun rotateProxyNow() {
        viewModelScope.launch {
            val ok = proxyManager.rotateNow("Rotación manual")
            bridge.pushLiveConfigUpdate()
            _toastEvents.emit(if (ok) "Proxy rotado" else "No hay proxies elegibles")
        }
    }

    fun runProxyBatchTest(rawList: String, startIndex: Int, count: Int, scopeMode: String = "top") {
        if (_proxyTesting.value) return
        viewModelScope.launch {
            _proxyTesting.value = true
            _proxyTestResults.value = emptyList()
            proxyManager.testBatch(rawList, startIndex, count, scopeMode) { item ->
                _proxyTestResults.value = _proxyTestResults.value + item
            }
            _proxyTesting.value = false
        }
    }

    fun saveRelayConfig(cfg: RelayConfigState) {
        viewModelScope.launch {
            relayManager.saveAndApply(cfg)
            bridge.pushLiveConfigUpdate()
            if (cfg.enabled && cfg.role == "W") {
                broadcastWFullToRelay()
            }
            _toastEvents.emit("Configuración Relay aplicada")
        }
    }

    fun testRelayPing(url: String, token: String) {
        viewModelScope.launch {
            val res = relayManager.ping(url, token)
            _toastEvents.emit(if (res.isSuccess) "Ping Relay OK" else "Error Ping: ${res.exceptionOrNull()?.message}")
        }
    }

    fun scanLanRelay(token: String) {
        viewModelScope.launch {
            _toastEvents.emit("Escaneando red local / Relay...")
            val found = relayManager.scanLanForRelay(8787, token)
            if (found == null && token.isNotBlank()) {
                val ntfy = relayManager.discoverViaNtfy(token)
                _toastEvents.emit(if (ntfy != null) "Relay encontrado: $ntfy" else "Relay nahi mila LAN / internet")
            } else {
                _toastEvents.emit(if (found != null) "Relay encontrado: $found" else "No se encontró servidor Relay")
            }
        }
    }

    fun discoverRelayNtfy(token: String) {
        viewModelScope.launch {
            val found = relayManager.discoverViaNtfy(token)
            _toastEvents.emit(if (found != null) "Conectado vía Auto-Connect: $found" else "No hay túnel anunciado aún")
        }
    }

    fun resetRelayMarks() {
        viewModelScope.launch {
            relayMarksManager.resetToDefault()
            bridge.pushLiveConfigUpdate()
            _toastEvents.emit("Segundos R-Marks restaurados por defecto")
        }
    }

    fun updateGlobalSettings(transform: (GlobalSettings) -> GlobalSettings) {
        viewModelScope.launch {
            val next = transform(uiState.value.globalSettings)
            repo.saveGlobalSettings(next)
            bridge.pushLiveConfigUpdate()
        }
    }

    fun sendTestTelegramCard() {
        viewModelScope.launch {
            val sample = CitaDetails(
                nombre = "JUAN GARCIA LOPEZ",
                nie = "X1234567A",
                justificante = "CITA-TEST-908",
                telefono = "+34672395482",
                email = "elsa22448@gmail.com",
                tramite = "POLICÍA-TOMA DE HUELLAS (EXPEDICIÓN DE TARJETA)",
                provincia = "Madrid",
                direccion = "C/ Padre Piquer 18, Madrid",
                fechaConfirmacion = "09/12/2026 14:30",
                fecha = "18/12/2026",
                hora = "10:15",
                mesa = "Mesa 4"
            )
            val res = telegramManager.sendCita(
                sample,
                isTest = true,
                relayFallbackUrl = uiState.value.relayConfig.url.takeIf { it.isNotBlank() }
            )
            _toastEvents.emit(res.getOrElse { "Error Telegram: ${it.message}" })
        }
    }

    fun captureTestScreenshot() {
        viewModelScope.launch {
            val bmp = bridge.captureCurrentPageBitmap()
            if (bmp == null) {
                _toastEvents.emit("Abre la pestaña Bot Web primero para capturar")
                return@launch
            }
            val res = notifier.savePngToDownloads(bmp, "CitaTest_${System.currentTimeMillis()}.png")
            _toastEvents.emit(res.fold(onSuccess = { "Captura guardada en $it" }, onFailure = { "Error captura: ${it.message}" }))
        }
    }

    fun resetDoneNies() {
        viewModelScope.launch {
            dataManager.resetDoneAndBadNies()
            bridge.pushLiveConfigUpdate()
            _toastEvents.emit("Lista de NIEs completados reiniciada")
        }
    }

    override fun onCleared() {
        super.onCleared()
        relayManager.stopLocalServer()
        notifier.shutdown()
    }

    private data class Tuple5<A, B, C, D, E>(val a: A, val b: B, val c: C, val d: D, val e: E)
}
