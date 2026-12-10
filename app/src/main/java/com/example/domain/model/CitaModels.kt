package com.example.domain.model

import kotlinx.serialization.Serializable

@Serializable
enum class AccesoMode(val wire: String) {
    SIN_CLAVE("SIN_CLAVE"),
    CON_CLAVE("CON_CLAVE")
}

@Serializable
enum class ConClaveMode(val wire: String) {
    PIN("PIN"),
    PERMANENTE("PERMANENTE"),
    CERTIFICADO("CERTIFICADO")
}

@Serializable
enum class RelayRole(val wire: String, val displayLabel: String) {
    NONE("", "OFF — Local / Host Only"),
    W("W", "W — Waiter mobile"),
    R("R", "R — Reload mobile"),
    M("M", "M — Second waiter")
}

@Serializable
enum class TramiteCategory(val key: String, val label: String) {
    POLICIA("policia", "Police"),
    EXTRANJERIA("extranjeria", "Immigration"),
    REGULARIZACION("regularizacion", "Regularization")
}

@Serializable
data class CitaProfile(
    val globalIndex: Int, // 0..31 (personIdx * 8 + subIdx)
    val pi: Int,          // 0..7 within person
    val name: String = "",
    val provinciaText: String = "",
    val tramiteText: String = "",
    val oficina: String = "",
    val oficina2: String = "",
    val tramite2: String = "",
    val acceso: String = AccesoMode.SIN_CLAVE.wire,
    val ccmode: String = ConClaveMode.PIN.wire,
    val certText: String = "",
    val nie: String = "",
    val nombre: String = "",
    val ap1: String = "",
    val ap2: String = "",
    val fnac: String = "",
    val pais: String = "ANGOLA",
    val tel: String = "",
    val email: String = "",
    val s4s: String = "",
    val s4e: String = "",
    val c4s: String = "",
    val c4e: String = "",
    val captchaKey: String = "38a90e803b1bb00340af0138264dd8aa",
    val delayDate: Int = 3000,
    val telPasteMs: Int? = null,
    val telRemoveMs: Int? = null,
    val telRetypeMs: Int? = null,
    val emailPasteMs: Int? = null,
    val step8SigMs: Int? = null,
    val delayNieSpeed: Int? = null,
    val delayNieAfter: Int? = null
) {
    val hasConfiguredContent: Boolean
        get() = name.isNotBlank() ||
            nie.isNotBlank() ||
            provinciaText.isNotBlank() ||
            tramiteText.isNotBlank()

    fun summaryTitle(subIdx: Int): String {
        val clean = name.trim()
        return if (clean.isNotEmpty()) clean else "P${subIdx + 1}"
    }
}

@Serializable
enum class AppThemeMode(val wire: String, val label: String) {
    DARK("DARK", "Dark"),
    LIGHT("LIGHT", "Light"),
    SYSTEM("SYSTEM", "System")
}

@Serializable
data class GlobalSettings(
    val pktReloadSeconds: String = "1,3,5,6,12,15,18,22,28,41,47,51,57",
    val ofAutoReloadEnabled: Boolean = true,
    val autoConfirmCitaEnabled: Boolean = false,
    val timeMorningEnabled: Boolean = false,
    val timeEveningEnabled: Boolean = false,
    val timeNightEnabled: Boolean = false,
    val tgEnabled: Boolean = true,
    val tgToken: String = "9089216628:AAGEmI7szEETb56V9fm1j7wys5eHb8tv654",
    val tgChatId: String = "6830263206",
    val captchaApiKey: String = "38a90e803b1bb00340af0138264dd8aa",
    val themeMode: String = AppThemeMode.DARK.wire
)

@Serializable
data class ProxyEntry(
    val raw: String,
    val host: String,
    val port: Int,
    val user: String = "",
    val pass: String = ""
) {
    val id: String get() = "$host:$port|$user"
    val label: String get() = "$host:$port"
}

@Serializable
data class ProxyConfigState(
    val enabled: Boolean = false,
    val splitEnabled: Boolean = true,
    val reloadIdx: Int = 0, // 0-based index (UI displays 1-based #1..)
    val rawList: String = "",
    val idx: Int = 0,
    val mode: String = "home", // "home" | "book"
    val bookIdx: Int = -1,
    val counts: Map<String, Int> = emptyMap(),
    val bookOrder: List<Int> = emptyList(),
    val exhausted: List<String> = emptyList(),
    val blocked: Map<String, Long> = emptyMap(),
    val countsDay: String = "",
    val rIdx: Int = 0,
    val fails: Map<String, Int> = emptyMap(),
    val preFails: Map<String, Int> = emptyMap(),
    val usedSlots: List<Int> = emptyList(),
    val rotations: Int = 0,
    val seedVer: String = ""
)

@Serializable
data class ProxyStatusSnapshot(
    val enabled: Boolean = false,
    val mode: String = "home",
    val limit: Int = 5,
    val reloadLabel: String = "—",
    val bookLabel: String = "",
    val bookUses: Int = 0,
    val curLabel: String = "Direct (Proxy OFF)",
    val curUses: Int = 0,
    val activeIndex1Based: Int = 0,
    val totalCount: Int = 0,
    val rotations: Int = 0,
    val perIndexLedger: List<String> = emptyList(),
    val pool: Int = 0,
    val poolList: List<String> = emptyList(),
    val verifiedIp: String = "",
    val reloadVerifiedIp: String = "",
    val lastError: String = "",
    val activeRole: String = ""
)

@Serializable
data class ProxyTestItemResult(
    val index: Int,
    val hostPort: String,
    val ok: Boolean,
    val exitIp: String = "",
    val portalOk: Boolean = false,
    val latencyMs: Long = 0,
    val error: String = ""
)

@Serializable
data class RelayConfigState(
    val enabled: Boolean = false,
    val role: String = "", // "", "R", "W", "M"
    val url: String = "",
    val token: String = "",
    val autoConnect: Boolean = true,
    val localServerEnabled: Boolean = true,
    val localServerPort: Int = 8787,
    val tunnelUrl: String = ""
)

@Serializable
data class RelayPeerInfo(
    val role: String,
    val clientIp: String,
    val lastEndpoint: String,
    val lastSeenAt: Long
)

@Serializable
data class RelayStatusSnapshot(
    val state: String = "off", // off | connecting | ok | err
    val text: String = "",
    val role: String = "",
    val sinceSeq: Int = 0,
    val lastEventSummary: String = "",
    val mSyncSummary: String = "",
    val mActiveNie: String = "",
    val mActiveIdx: Int = -1,
    val autoConnectNote: String = "",
    val serverRunning: Boolean = false,
    val serverLanUrls: List<String> = emptyList(),
    val connectedPeers: List<RelayPeerInfo> = emptyList()
)

@Serializable
data class RelayMarksState(
    val marks: List<Int> = listOf(1, 3, 6, 9, 12, 17, 19, 23, 28, 34, 38, 42, 46, 51, 55),
    val log: List<RelayMarkLogEntry> = emptyList()
)

@Serializable
data class RelayMarkLogEntry(
    val at: Long,
    val s: Int,
    val added: Boolean
)

@Serializable
data class DataProfileSummary(
    val globalIdx: Int,
    val name: String,
    val nie: String,
    val uses: Int,
    val pendingUntil: Long?,
    val active: Boolean,
    val prov: String,
    val tram: String
)

@Serializable
data class DataManagerState(
    val dayKey: String = "",
    val uses: Map<String, Int> = emptyMap(),
    val park: Map<String, Long> = emptyMap(),
    val sig: Map<String, String> = emptyMap(),
    val strike: Map<String, Int> = emptyMap(),
    val okMarks: Map<String, Long> = emptyMap(),
    val doneNies: List<String> = emptyList(),
    val badNies: List<String> = emptyList(),
    val lastCountInfo: String = ""
)

@Serializable
data class CitaDetails(
    val nombre: String = "",
    val nie: String = "",
    val justificante: String = "",
    val telefono: String = "",
    val email: String = "",
    val tramite: String = "",
    val provincia: String = "",
    val direccion: String = "",
    val presentador: String = "",
    val fechaConfirmacion: String = "",
    val fecha: String = "",
    val hora: String = "",
    val mesa: String = ""
)

@Serializable
data class PendingTelegramPhoto(
    val id: String,
    val details: CitaDetails,
    val createdAt: Long
)

@Serializable
data class CertFixLogEntry(
    val at: Long,
    val url: String,
    val reason: String,
    val recovered: Boolean
)

data class AutomationLogEntry(
    val timestamp: Long = System.currentTimeMillis(),
    val tag: String,
    val message: String,
    val level: LogLevel = LogLevel.INFO
)

enum class LogLevel { INFO, SUCCESS, WARN, ERROR }
