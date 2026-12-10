package com.example.ui

import android.app.Application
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
import com.example.engine.DataManager
import com.example.engine.NotificationVoiceManager
import com.example.engine.ProxyManager
import com.example.engine.RelayManager
import com.example.engine.RelayMarksManager
import com.example.engine.TelegramManager
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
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
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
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
    val proxyTestResults: List<ProxyTestItemResult> = emptyList()
)

class CitaBotViewModel(application: Application) : AndroidViewModel(application) {

    companion object {
        const val ICP_HOME_URL = "https://icp.administracionelectronica.gob.es/icpplus/index.html"
        const val KIWI_PACKAGE = "com.kiwibrowser.browser"
        const val LEMUR_PACKAGE = "com.lemurbrowser.exts"
    }

    val repo = AppPreferencesRepository(application)
    val notifier = NotificationVoiceManager(application)
    val proxyManager = ProxyManager(application, repo)
    val dataManager = DataManager(repo, notifier)
    val relayManager = RelayManager(application, repo)
    val relayMarksManager = RelayMarksManager(repo)
    val telegramManager = TelegramManager(application, repo)

    private val _liveProfiles = MutableStateFlow(
        List(SpainCatalog.TOTAL_PROFILES) { g ->
            CitaProfile(globalIndex = g, pi = g % SpainCatalog.SUB_PROFILES_PER_PERSON)
        }
    )
    private val _liveActivePerson = MutableStateFlow(0)
    private val _liveActiveGlobalIdx = MutableStateFlow(0)
    private val _liveBotEnabled = MutableStateFlow(false)
    private val profilePersistMutex = Mutex()
    private var profileSaveJob: Job? = null
    @Volatile private var hasLocalProfileEdits = false

    private val _logs = MutableStateFlow<List<AutomationLogEntry>>(emptyList())
    private val _proxyTesting = MutableStateFlow(false)
    private val _proxyTestResults = MutableStateFlow<List<ProxyTestItemResult>>(emptyList())

    private val _toastEvents = MutableSharedFlow<String>(extraBufferCapacity = 16)
    val toastEvents: SharedFlow<String> = _toastEvents.asSharedFlow()

    val uiState: StateFlow<CitaUiState> = combine(
        _liveProfiles,
        _liveActivePerson,
        _liveActiveGlobalIdx,
        _liveBotEnabled,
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
        combine(_proxyTesting, _proxyTestResults) { testing, results ->
            testing to results
        }
    ) { base, extra ->
        base.copy(
            proxyTesting = extra.first,
            proxyTestResults = extra.second
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = CitaUiState()
    )

    init {
        viewModelScope.launch {
            repo.profilesFlow.collect { stored ->
                if (!hasLocalProfileEdits) {
                    _liveProfiles.value = stored
                }
            }
        }
        viewModelScope.launch {
            repo.activePersonFlow.collect { _liveActivePerson.value = it }
        }
        viewModelScope.launch {
            repo.activeGlobalIdxFlow.collect { _liveActiveGlobalIdx.value = it }
        }
        viewModelScope.launch {
            repo.botEnabledFlow.collect { _liveBotEnabled.value = it }
        }
        viewModelScope.launch {
            dataManager.checkAndResetIfNewDay()
            telegramManager.flushPending(repo.relayConfigFlow.first().url.takeIf { it.isNotBlank() })
        }
        viewModelScope.launch {
            relayManager.incomingEvents.collect { ev ->
                handleIncomingRelayEvent(ev)
            }
        }
    }

    private suspend fun handleIncomingRelayEvent(ev: JSONObject) {
        val type = ev.optString("type")
        val fromRole = ev.optString("role")
        val myCfg = repo.relayConfigFlow.first()
        if (type.isNotBlank()) {
            val level = when (type) {
                "R_OPEN", "R_FOUND", "CITA_OK" -> LogLevel.SUCCESS
                "R_ERROR" -> LogLevel.WARN
                else -> LogLevel.INFO
            }
            val detail = listOf(
                ev.optString("nie"),
                ev.optString("prov"),
                ev.optString("reason")
            ).filter { it.isNotBlank() }.joinToString(" · ")
            appendLog(
                AutomationLogEntry(
                    tag = "RELAY",
                    message = "$type (${fromRole.ifBlank { "?" }})${if (detail.isNotBlank()) " — $detail" else ""}",
                    level = level
                )
            )
        }

        when (type) {
            "R_OPEN", "R_FOUND" -> {
                notifier.notify(
                    "open",
                    "🟢 Office Open ($fromRole)",
                    "$type signal received for Kiwi / Lemur Relay",
                    highPriority = true
                )
            }
            "CITA_OK" -> {
                val nie = ev.optString("nie")
                if (nie.isNotBlank()) dataManager.markNieDone(nie)
                notifier.notify(
                    "booked",
                    "✅ Appointment Confirmed",
                    "NIE ${nie.ifBlank { "-" }} confirmed from extension",
                    highPriority = true
                )
            }
            "M_ACTIVE" -> {
                val mNie = ev.optString("nie")
                if (mNie.isNotBlank()) {
                    relayManager.updateMActive(mNie, ev.optInt("gi", -1))
                }
            }
            "M_GOT_FULL" -> {
                val cnt = ev.optInt("count", 8)
                val ts = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
                relayManager.updateMSyncSummary("✅ $cnt profiles received ($ts)")
            }
            "M_DONE" -> {
                val nie = ev.optString("nie")
                if (nie.isNotBlank()) {
                    dataManager.markNieDone(nie)
                }
            }
            "R_MARKS" -> {
                val arr = ev.optJSONArray("marks")
                if (arr != null && arr.length() > 0) {
                    val parsed = (0 until arr.length()).map { arr.optInt(it, -1) }.filter { it in 0..59 }.distinct().sorted()
                    if (parsed.isNotEmpty()) {
                        val cur = repo.relayMarksFlow.first()
                        repo.saveRelayMarks(cur.copy(marks = parsed))
                    }
                }
            }
            "W_PROXY" -> {
                if (myCfg.enabled && (myCfg.role == "M" || myCfg.role == "R")) {
                    val rawList = ev.optString("rawList")
                    if (rawList.isNotBlank()) {
                        proxyManager.saveConfig(
                            enabled = ev.optBoolean("enabled", false),
                            splitEnabled = ev.optBoolean("splitEnabled", true),
                            reloadNumberOneBased = ev.optInt("reloadNum", 1),
                            rawList = rawList
                        )
                    }
                }
            }
            "W_FULL" -> {
                if (myCfg.enabled && myCfg.role == "M") {
                    val personIdx = ev.optInt("person", 0).coerceIn(0, SpainCatalog.PERSONS.lastIndex)
                    val profArr = ev.optJSONArray("profiles")
                    if (profArr != null && profArr.length() > 0) {
                        profileSaveJob?.cancel()
                        var copied = 0
                        profilePersistMutex.withLock {
                            val current = _liveProfiles.value.ifEmpty { repo.profilesFlow.first() }.toMutableList()
                            val base = personIdx * SpainCatalog.SUB_PROFILES_PER_PERSON
                            for (i in 0 until profArr.length().coerceAtMost(SpainCatalog.SUB_PROFILES_PER_PERSON)) {
                                val obj = profArr.optJSONObject(i) ?: continue
                                val gIdx = base + i
                                val decoded = runCatching {
                                    repo.json.decodeFromString<CitaProfile>(obj.toString()).copy(globalIndex = gIdx, pi = i)
                                }.getOrNull()
                                if (decoded != null && gIdx in current.indices) {
                                    current[gIdx] = decoded
                                    copied++
                                }
                            }
                            _liveProfiles.value = current
                            hasLocalProfileEdits = true
                            repo.saveProfiles(current)
                        }
                        _liveActivePerson.value = personIdx
                        repo.setActivePerson(personIdx)
                        val ts = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
                        relayManager.updateMSyncSummary("✅ $copied profiles received ($ts)")
                        relayManager.sendEvent(JSONObject().put("type", "M_GOT_FULL").put("role", "M").put("count", copied))
                    }
                    ev.optJSONObject("globalSettings")?.let { gsObj ->
                        runCatching { repo.json.decodeFromString<GlobalSettings>(gsObj.toString()) }
                            .getOrNull()?.let { repo.saveGlobalSettings(it) }
                    }
                }
            }
            "START" -> {
                if (myCfg.enabled && myCfg.role == "M" && fromRole == "W") {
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
                    }
                } else if (myCfg.enabled && myCfg.role == "R" && fromRole == "W") {
                    repo.setBotEnabled(true)
                }
            }
            "STOP" -> {
                if (myCfg.enabled && (myCfg.role == "M" || myCfg.role == "R") && fromRole == "W") {
                    repo.setBotEnabled(false)
                    if (myCfg.role == "M") relayManager.updateMActive("")
                }
            }
        }
    }

    private suspend fun broadcastWFullToRelay(): Boolean {
        val cfg = repo.relayConfigFlow.first()
        if (!cfg.enabled && !cfg.localServerEnabled) return false
        val personIdx = _liveActivePerson.value
        val all = _liveProfiles.value.ifEmpty { repo.profilesFlow.first() }
        val base = personIdx * SpainCatalog.SUB_PROFILES_PER_PERSON
        val arr = JSONArray()
        for (i in 0 until SpainCatalog.SUB_PROFILES_PER_PERSON) {
            val p = all.getOrNull(base + i) ?: continue
            arr.put(JSONObject(repo.json.encodeToString(p)))
        }
        val gsJson = JSONObject(repo.json.encodeToString(repo.globalSettingsFlow.first()))
        val role = cfg.role.ifBlank { "W" }
        val ev = JSONObject().apply {
            put("type", "W_FULL")
            put("role", role)
            put("person", personIdx)
            put("profiles", arr)
            put("globalSettings", gsJson)
        }
        val res = relayManager.sendEvent(ev)
        val ts = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
        if (res.isSuccess) {
            relayManager.updateMSyncSummary("📤 8 profiles sent ($ts)")
        }
        return res.isSuccess
    }

    fun appendLog(entry: AutomationLogEntry) {
        val cur = _logs.value
        _logs.value = (listOf(entry) + cur).take(80)
    }

    fun showNotice(message: String) {
        _toastEvents.tryEmit(message)
    }

    private suspend fun flushProfilesToDisk() {
        profilePersistMutex.withLock {
            val snapshot = _liveProfiles.value
            if (snapshot.isNotEmpty()) {
                repo.saveProfiles(snapshot)
            }
        }
    }

    fun selectPerson(personIdx: Int) {
        val safePerson = personIdx.coerceIn(0, SpainCatalog.PERSONS.lastIndex)
        val curSub = _liveActiveGlobalIdx.value % SpainCatalog.SUB_PROFILES_PER_PERSON
        val nextGlobal = safePerson * SpainCatalog.SUB_PROFILES_PER_PERSON + curSub
        _liveActivePerson.value = safePerson
        _liveActiveGlobalIdx.value = nextGlobal
        viewModelScope.launch {
            repo.setActivePerson(safePerson)
            repo.setActiveGlobalIdx(nextGlobal)
        }
    }

    fun selectSubProfile(subIdx: Int) {
        val safeSub = subIdx.coerceIn(0, SpainCatalog.SUB_PROFILES_PER_PERSON - 1)
        val gIdx = _liveActivePerson.value * SpainCatalog.SUB_PROFILES_PER_PERSON + safeSub
        _liveActiveGlobalIdx.value = gIdx
        viewModelScope.launch {
            repo.setActiveGlobalIdx(gIdx)
        }
    }

    fun saveProfile(updated: CitaProfile, showToast: Boolean = false) {
        val cleaned = updated.copy(
            oficina = SmartPasteParser.normalizeEmptyOficina(updated.oficina)
        )
        val curList = _liveProfiles.value
        if (cleaned.globalIndex in curList.indices) {
            val nextList = curList.toMutableList()
            nextList[cleaned.globalIndex] = cleaned
            _liveProfiles.value = nextList
            hasLocalProfileEdits = true
        }
        profileSaveJob?.cancel()
        profileSaveJob = viewModelScope.launch {
            delay(150)
            flushProfilesToDisk()
        }
        if (showToast) {
            _toastEvents.tryEmit("Profile P${(cleaned.globalIndex % 8) + 1} saved")
        }
    }

    fun saveAllNotice() {
        viewModelScope.launch {
            profileSaveJob?.cancel()
            flushProfilesToDisk()
            val sent = broadcastWFullToRelay()
            _toastEvents.emit(
                if (sent) "Profiles saved and sent to Relay (Kiwi/Lemur)"
                else "All profiles saved"
            )
        }
    }

    fun clearPersonalData(globalIdx: Int) {
        val curList = _liveProfiles.value
        val cur = curList.getOrNull(globalIdx) ?: return
        val cleared = cur.copy(
            nie = "",
            nombre = "",
            ap1 = "",
            ap2 = "",
            fnac = "",
            pais = SpainCatalog.DEFAULT_PAIS
        )
        val nextList = curList.toMutableList()
        nextList[globalIdx] = cleared
        _liveProfiles.value = nextList
        hasLocalProfileEdits = true
        viewModelScope.launch {
            profileSaveJob?.cancel()
            flushProfilesToDisk()
            _toastEvents.emit("Personal data cleared")
        }
    }

    fun toggleBot(onAfterStart: (() -> Unit)? = null) {
        viewModelScope.launch {
            profileSaveJob?.cancel()
            flushProfilesToDisk()
            val next = !_liveBotEnabled.value
            val cur = _liveProfiles.value.getOrNull(_liveActiveGlobalIdx.value)
            if (next && (cur == null || cur.provinciaText.isBlank() || cur.tramiteText.isBlank())) {
                _toastEvents.emit("Select Province and Procedure before starting")
                return@launch
            }
            _liveBotEnabled.value = next
            repo.setBotEnabled(next)

            val rl = repo.relayConfigFlow.first()
            val role = rl.role.ifBlank { "W" }
            if (rl.enabled || rl.localServerEnabled) {
                if (next && cur != null) {
                    broadcastWFullToRelay()
                    relayManager.sendEvent(
                        JSONObject().put("type", "START").put("role", role)
                            .put("prov", cur.provinciaText).put("tram", cur.tramiteText)
                            .put("nie", cur.nie).put("gi", cur.globalIndex)
                    )
                } else if (!next) {
                    relayManager.sendEvent(JSONObject().put("type", "STOP").put("role", role))
                }
            }

            appendLog(
                AutomationLogEntry(
                    tag = "RELAY",
                    message = if (next) "START signal sent via Relay ($role) — open Kiwi/Lemur" else "STOP signal sent via Relay",
                    level = if (next) LogLevel.SUCCESS else LogLevel.WARN
                )
            )
            if (next) {
                onAfterStart?.invoke()
            }
        }
    }

    fun syncProfilesAndProxyToRelay() {
        viewModelScope.launch {
            profileSaveJob?.cancel()
            flushProfilesToDisk()
            val sent = broadcastWFullToRelay()
            val px = repo.proxyStateFlow.first()
            val rl = repo.relayConfigFlow.first()
            if (rl.enabled || rl.localServerEnabled) {
                relayManager.sendEvent(
                    JSONObject().put("type", "W_PROXY").put("role", rl.role.ifBlank { "W" })
                        .put("enabled", px.enabled).put("splitEnabled", px.splitEnabled)
                        .put("reloadNum", px.reloadIdx + 1).put("rawList", px.rawList)
                )
            }
            _toastEvents.emit(
                if (sent) "Synced with Kiwi / Lemur via Relay"
                else "Enable Relay Server or connect a Relay first"
            )
        }
    }

    fun sendQuickRelaySignal(type: String) {
        viewModelScope.launch {
            val cur = uiState.value.profiles.getOrNull(uiState.value.activeGlobalIdx)
            val rl = repo.relayConfigFlow.first()
            val role = rl.role.ifBlank { "W" }
            val ev = JSONObject().put("type", type).put("role", role)
            if (cur != null) {
                ev.put("prov", cur.provinciaText)
                ev.put("tram", cur.tramiteText)
                ev.put("nie", cur.nie)
                ev.put("gi", cur.globalIndex)
            }
            val res = relayManager.sendEvent(ev)
            _toastEvents.emit(
                if (res.isSuccess) "$type signal sent ($role)"
                else "Error sending $type: ${res.exceptionOrNull()?.message}"
            )
        }
    }

    fun toggleLocalRelayServer(enabled: Boolean) {
        viewModelScope.launch {
            val cur = repo.relayConfigFlow.first()
            val next = cur.copy(localServerEnabled = enabled)
            relayManager.saveAndApply(next)
            _toastEvents.emit(
                if (enabled) "Relay Server active on port ${next.localServerPort} (Kiwi/Lemur)"
                else "Local Relay Server stopped"
            )
        }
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
            val rl = repo.relayConfigFlow.first()
            if (rl.enabled || rl.localServerEnabled) {
                relayManager.sendEvent(
                    JSONObject().put("type", "W_PROXY").put("role", rl.role.ifBlank { "W" })
                        .put("enabled", enabled).put("splitEnabled", split)
                        .put("reloadNum", reloadNum).put("rawList", rawList)
                )
            }
            _toastEvents.emit(if (enabled) "Proxy saved and sent to Relay" else "Proxy disabled")
        }
    }

    fun rotateProxyNow() {
        viewModelScope.launch {
            val ok = proxyManager.rotateNow("Manual rotation")
            _toastEvents.emit(if (ok) "Proxy rotated" else "No eligible proxies")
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
            if (cfg.enabled && cfg.role == "W") {
                broadcastWFullToRelay()
            }
            _toastEvents.emit("Relay settings applied")
        }
    }

    fun testRelayPing(url: String, token: String) {
        viewModelScope.launch {
            val target = url.trim().ifBlank {
                if (uiState.value.relayConfig.localServerEnabled) {
                    "http://127.0.0.1:${uiState.value.relayConfig.localServerPort}"
                } else ""
            }
            if (target.isEmpty()) {
                _toastEvents.emit("Enter Relay URL first")
                return@launch
            }
            val res = relayManager.ping(target, token)
            _toastEvents.emit(if (res.isSuccess) "Relay Ping OK ($target)" else "Ping Error: ${res.exceptionOrNull()?.message}")
        }
    }

    fun scanLanRelay(token: String) {
        viewModelScope.launch {
            _toastEvents.emit("Scanning local network / Relay...")
            val found = relayManager.scanLanForRelay(8787, token)
            if (found == null && token.isNotBlank()) {
                val ntfy = relayManager.discoverViaNtfy(token)
                _toastEvents.emit(if (ntfy != null) "Relay found: $ntfy" else "Relay not found on LAN / internet")
            } else {
                _toastEvents.emit(if (found != null) "Relay found: $found" else "Relay server not found")
            }
        }
    }

    fun discoverRelayNtfy(token: String) {
        viewModelScope.launch {
            val found = relayManager.discoverViaNtfy(token)
            _toastEvents.emit(if (found != null) "Connected via Auto-Connect: $found" else "No tunnel announced yet")
        }
    }

    fun resetRelayMarks() {
        viewModelScope.launch {
            relayMarksManager.resetToDefault()
            _toastEvents.emit("R-Marks seconds reset to default")
        }
    }

    fun updateGlobalSettings(transform: (GlobalSettings) -> GlobalSettings) {
        viewModelScope.launch {
            val next = transform(uiState.value.globalSettings)
            repo.saveGlobalSettings(next)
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
            _toastEvents.emit(res.getOrElse { "Telegram error: ${it.message}" })
        }
    }

    fun resetDoneNies() {
        viewModelScope.launch {
            dataManager.resetDoneAndBadNies()
            _toastEvents.emit("Done-NIE list reset")
        }
    }

    override fun onCleared() {
        super.onCleared()
        notifier.shutdown()
    }

    private data class Tuple5<A, B, C, D, E>(val a: A, val b: B, val c: C, val d: D, val e: E)
}
