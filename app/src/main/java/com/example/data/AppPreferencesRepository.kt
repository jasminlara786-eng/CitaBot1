package com.example.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.example.domain.catalog.SpainCatalog
import com.example.domain.model.CertFixLogEntry
import com.example.domain.model.CitaProfile
import com.example.domain.model.DataManagerState
import com.example.domain.model.GlobalSettings
import com.example.domain.model.PendingTelegramPhoto
import com.example.domain.model.ProxyConfigState
import com.example.domain.model.RelayConfigState
import com.example.domain.model.RelayMarksState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json

private val Context.citaDataStore: DataStore<Preferences> by preferencesDataStore(name = "citabot_prefs")

class AppPreferencesRepository(private val context: Context) {

    val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        coerceInputValues = true
    }

    private object Keys {
        val PROFILES = stringPreferencesKey("all_profiles_json")
        val ACTIVE_PERSON = intPreferencesKey("active_person")
        val ACTIVE_GLOBAL_IDX = intPreferencesKey("active_profile_idx")
        val BOT_ENABLED = booleanPreferencesKey("bot_enabled")
        val GLOBAL_SETTINGS = stringPreferencesKey("global_settings_json")
        val PHONE_LIST = stringPreferencesKey("saved_phone_list_json")
        val EMAIL_LIST = stringPreferencesKey("saved_email_list_json")
        val OFICINAS_BY_PROV = stringPreferencesKey("oficinas_by_prov_json")
        val PROXY_STATE = stringPreferencesKey("proxy_state_json")
        val RELAY_CONFIG = stringPreferencesKey("relay_config_json")
        val RELAY_MARKS = stringPreferencesKey("relay_marks_json")
        val DATA_STATE = stringPreferencesKey("data_manager_json")
        val TG_PENDING = stringPreferencesKey("tg_pending_json")
        val CERT_FIX_LOG = stringPreferencesKey("cert_fix_log_json")
    }

    private fun defaultProfiles(): List<CitaProfile> =
        List(SpainCatalog.TOTAL_PROFILES) { g ->
            CitaProfile(globalIndex = g, pi = g % SpainCatalog.SUB_PROFILES_PER_PERSON)
        }

    private fun defaultProxyState(): ProxyConfigState = ProxyConfigState(
        enabled = false,
        splitEnabled = true,
        reloadIdx = 0,
        rawList = SpainCatalog.DEFAULT_OXYLABS_PROXIES.joinToString("\n"),
        seedVer = SpainCatalog.DEFAULT_PROXY_SEED_VER
    )

    val profilesFlow: Flow<List<CitaProfile>> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.PROFILES]
        if (raw.isNullOrBlank()) defaultProfiles()
        else runCatching {
            val decoded = json.decodeFromString<List<CitaProfile>>(raw)
            if (decoded.size == SpainCatalog.TOTAL_PROFILES) decoded else defaultProfiles().mapIndexed { idx, def ->
                decoded.getOrNull(idx)?.copy(globalIndex = idx, pi = idx % SpainCatalog.SUB_PROFILES_PER_PERSON) ?: def
            }
        }.getOrElse { defaultProfiles() }
    }

    val activePersonFlow: Flow<Int> = context.citaDataStore.data.map {
        (it[Keys.ACTIVE_PERSON] ?: 0).coerceIn(0, SpainCatalog.PERSONS.lastIndex)
    }

    val activeGlobalIdxFlow: Flow<Int> = context.citaDataStore.data.map {
        (it[Keys.ACTIVE_GLOBAL_IDX] ?: 0).coerceIn(0, SpainCatalog.TOTAL_PROFILES - 1)
    }

    val botEnabledFlow: Flow<Boolean> = context.citaDataStore.data.map {
        it[Keys.BOT_ENABLED] ?: false
    }

    val globalSettingsFlow: Flow<GlobalSettings> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.GLOBAL_SETTINGS]
        if (raw.isNullOrBlank()) GlobalSettings()
        else runCatching { json.decodeFromString<GlobalSettings>(raw) }.getOrElse { GlobalSettings() }
    }

    val phoneListFlow: Flow<List<String>> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.PHONE_LIST]
        if (raw.isNullOrBlank()) SpainCatalog.DEFAULT_PHONE_LIST
        else runCatching { json.decodeFromString<List<String>>(raw) }.getOrElse { SpainCatalog.DEFAULT_PHONE_LIST }
    }

    val emailListFlow: Flow<List<String>> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.EMAIL_LIST]
        if (raw.isNullOrBlank()) SpainCatalog.DEFAULT_EMAIL_LIST
        else runCatching { json.decodeFromString<List<String>>(raw) }.getOrElse { SpainCatalog.DEFAULT_EMAIL_LIST }
    }

    val oficinasByProvFlow: Flow<Map<String, List<String>>> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.OFICINAS_BY_PROV]
        if (raw.isNullOrBlank()) emptyMap()
        else runCatching { json.decodeFromString<Map<String, List<String>>>(raw) }.getOrElse { emptyMap() }
    }

    val proxyStateFlow: Flow<ProxyConfigState> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.PROXY_STATE]
        if (raw.isNullOrBlank()) defaultProxyState()
        else runCatching {
            val st = json.decodeFromString<ProxyConfigState>(raw)
            if (st.seedVer != SpainCatalog.DEFAULT_PROXY_SEED_VER && st.rawList.isBlank()) {
                st.copy(
                    rawList = SpainCatalog.DEFAULT_OXYLABS_PROXIES.joinToString("\n"),
                    seedVer = SpainCatalog.DEFAULT_PROXY_SEED_VER
                )
            } else st
        }.getOrElse { defaultProxyState() }
    }

    val relayConfigFlow: Flow<RelayConfigState> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.RELAY_CONFIG]
        if (raw.isNullOrBlank()) RelayConfigState()
        else runCatching { json.decodeFromString<RelayConfigState>(raw) }.getOrElse { RelayConfigState() }
    }

    val relayMarksFlow: Flow<RelayMarksState> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.RELAY_MARKS]
        if (raw.isNullOrBlank()) RelayMarksState()
        else runCatching { json.decodeFromString<RelayMarksState>(raw) }.getOrElse { RelayMarksState() }
    }

    val dataStateFlow: Flow<DataManagerState> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.DATA_STATE]
        if (raw.isNullOrBlank()) DataManagerState()
        else runCatching { json.decodeFromString<DataManagerState>(raw) }.getOrElse { DataManagerState() }
    }

    val pendingTelegramFlow: Flow<List<PendingTelegramPhoto>> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.TG_PENDING]
        if (raw.isNullOrBlank()) emptyList()
        else runCatching { json.decodeFromString<List<PendingTelegramPhoto>>(raw) }.getOrElse { emptyList() }
    }

    val certFixLogFlow: Flow<List<CertFixLogEntry>> = context.citaDataStore.data.map { prefs ->
        val raw = prefs[Keys.CERT_FIX_LOG]
        if (raw.isNullOrBlank()) emptyList()
        else runCatching { json.decodeFromString<List<CertFixLogEntry>>(raw) }.getOrElse { emptyList() }
    }

    suspend fun saveProfiles(profiles: List<CitaProfile>) {
        context.citaDataStore.edit { prefs ->
            prefs[Keys.PROFILES] = json.encodeToString(profiles)
        }
    }

    suspend fun updateProfile(profile: CitaProfile) {
        val current = profilesFlow.first().toMutableList()
        if (profile.globalIndex in current.indices) {
            current[profile.globalIndex] = profile
            saveProfiles(current)
        }
    }

    suspend fun setActivePerson(personIdx: Int) {
        context.citaDataStore.edit { it[Keys.ACTIVE_PERSON] = personIdx.coerceIn(0, 3) }
    }

    suspend fun setActiveGlobalIdx(idx: Int) {
        context.citaDataStore.edit { it[Keys.ACTIVE_GLOBAL_IDX] = idx.coerceIn(0, SpainCatalog.TOTAL_PROFILES - 1) }
    }

    suspend fun setBotEnabled(enabled: Boolean) {
        context.citaDataStore.edit { it[Keys.BOT_ENABLED] = enabled }
    }

    suspend fun saveGlobalSettings(settings: GlobalSettings) {
        context.citaDataStore.edit { it[Keys.GLOBAL_SETTINGS] = json.encodeToString(settings) }
    }

    suspend fun savePhoneList(list: List<String>) {
        context.citaDataStore.edit { it[Keys.PHONE_LIST] = json.encodeToString(list) }
    }

    suspend fun saveEmailList(list: List<String>) {
        context.citaDataStore.edit { it[Keys.EMAIL_LIST] = json.encodeToString(list) }
    }

    suspend fun saveOficinasByProv(map: Map<String, List<String>>) {
        context.citaDataStore.edit { it[Keys.OFICINAS_BY_PROV] = json.encodeToString(map) }
    }

    suspend fun saveProxyState(state: ProxyConfigState) {
        context.citaDataStore.edit { it[Keys.PROXY_STATE] = json.encodeToString(state) }
    }

    suspend fun saveRelayConfig(config: RelayConfigState) {
        context.citaDataStore.edit { it[Keys.RELAY_CONFIG] = json.encodeToString(config) }
    }

    suspend fun saveRelayMarks(marks: RelayMarksState) {
        context.citaDataStore.edit { it[Keys.RELAY_MARKS] = json.encodeToString(marks) }
    }

    suspend fun saveDataState(state: DataManagerState) {
        context.citaDataStore.edit { it[Keys.DATA_STATE] = json.encodeToString(state) }
    }

    suspend fun savePendingTelegram(list: List<PendingTelegramPhoto>) {
        context.citaDataStore.edit { it[Keys.TG_PENDING] = json.encodeToString(list) }
    }

    suspend fun appendCertFixLog(entry: CertFixLogEntry) {
        val current = certFixLogFlow.first().toMutableList()
        current.add(0, entry)
        val trimmed = current.take(20)
        context.citaDataStore.edit { it[Keys.CERT_FIX_LOG] = json.encodeToString(trimmed) }
    }
}
