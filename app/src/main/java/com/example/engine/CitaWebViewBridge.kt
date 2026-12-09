package com.example.engine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.util.Base64
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.example.data.AppPreferencesRepository
import com.example.domain.catalog.SpainCatalog
import com.example.domain.model.AutomationLogEntry
import com.example.domain.model.CitaDetails
import com.example.domain.model.CitaProfile
import com.example.domain.model.GlobalSettings
import com.example.domain.model.LogLevel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class CitaWebViewBridge(
    private val context: Context,
    private val repo: AppPreferencesRepository,
    private val proxyManager: ProxyManager,
    private val dataManager: DataManager,
    private val relayManager: RelayManager,
    private val relayMarksManager: RelayMarksManager,
    private val telegramManager: TelegramManager,
    private val notifier: NotificationVoiceManager,
    private val onLog: (AutomationLogEntry) -> Unit,
    private val onProfileSwitched: (Int) -> Unit,
    private val onBotStoppedByData: (String) -> Unit
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()

    @Volatile
    var attachedWebView: WebView? = null

    @Volatile
    private var cachedStorageSnapshotJson: String = "{}"

    private val cachedScripts = mutableMapOf<String, String>()

    fun loadAssetScript(name: String): String {
        return cachedScripts.getOrPut(name) {
            context.assets.open(name).bufferedReader().use { it.readText() }
        }
    }

    suspend fun refreshStorageSnapshot() {
        val px = proxyManager.status.value
        val activeIdx = repo.activeGlobalIdxFlow.first()
        val list = dataManager.buildHudSummaries(activeIdx)
        val dataSt = repo.dataStateFlow.first()

        val pxObj = JSONObject().apply {
            put("enabled", px.enabled)
            put("mode", px.mode)
            put("limit", px.limit)
            put("reloadLabel", px.reloadLabel)
            put("bookLabel", px.bookLabel)
            put("bookUses", px.bookUses)
            put("curLabel", px.curLabel)
            put("curUses", px.curUses)
            put("rotations", px.rotations)
            put("pool", px.pool)
            put("poolList", JSONArray(px.poolList))
        }
        val dArr = JSONArray()
        list.forEach { item ->
            dArr.put(JSONObject().apply {
                put("gi", item.globalIdx)
                put("name", item.name)
                put("nie", item.nie)
                put("uses", item.uses)
                put("pending", item.pendingUntil ?: 0L)
                put("active", item.active)
                put("prov", item.prov)
                put("tram", item.tram)
            })
        }
        val dObj = JSONObject().apply {
            put("limit", DataManager.DK_LIMIT)
            put("list", dArr)
            put("lastCount", dataSt.lastCountInfo)
        }
        val root = JSONObject().apply {
            put("proxyStatus", pxObj)
            put("dataStatus", dObj)
        }
        cachedStorageSnapshotJson = root.toString()

        withContext(Dispatchers.Main) {
            attachedWebView?.evaluateJavascript(
                "window.__citaPushStorageUpdate && window.__citaPushStorageUpdate(${JSONObject.quote(cachedStorageSnapshotJson)});",
                null
            )
        }
    }

    suspend fun pushLiveConfigUpdate() {
        refreshStorageSnapshot()
        val (cfg, isOn) = buildCfgPayload()
        withContext(Dispatchers.Main) {
            attachedWebView?.evaluateJavascript(
                "window.__citaApplyNativeConfig && window.__citaApplyNativeConfig(${JSONObject.quote(cfg.toString())}, $isOn, ${JSONObject.quote(cachedStorageSnapshotJson)});",
                null
            )
        }
    }

    suspend fun buildCfgPayload(): Pair<JSONObject, Boolean> {
        val botOn = repo.botEnabledFlow.first()
        val activeIdx = repo.activeGlobalIdxFlow.first()
        val profiles = repo.profilesFlow.first()
        val profile = profiles.getOrNull(activeIdx)
        val gs = repo.globalSettingsFlow.first()
        val relay = repo.relayConfigFlow.first()
        val marks = repo.relayMarksFlow.first()

        val cfg = buildCfgJson(profile, gs, relay.enabled, relay.role, marks.marks)
        return cfg to (botOn && profile != null)
    }

    private fun buildCfgJson(
        p: CitaProfile?,
        gs: GlobalSettings,
        relayEnabled: Boolean,
        relayRoleRaw: String,
        marks: List<Int>
    ): JSONObject {
        val cfg = JSONObject()
        if (p != null) {
            cfg.put("pi", p.pi)
            cfg.put("profileName", p.name)
            cfg.put("provinciaText", p.provinciaText)
            cfg.put("tramiteText", p.tramiteText)
            cfg.put("oficina", p.oficina)
            cfg.put("oficina2", p.oficina2)
            cfg.put("acceso", p.acceso)
            cfg.put("conClaveMode", p.ccmode)
            cfg.put("certText", p.certText)
            cfg.put("certName", p.certText)
            cfg.put("nie", p.nie)
            cfg.put("f_nie", p.nie)
            cfg.put("nombre", p.nombre)
            cfg.put("apellido1", p.ap1)
            cfg.put("apellido2", p.ap2)
            cfg.put("fechaNacimiento", p.fnac)
            cfg.put("pais", p.pais)
            cfg.put("telefono", p.tel)
            cfg.put("f_tel", p.tel)
            cfg.put("email", p.email)
            cfg.put("f_email", p.email)
            cfg.put("s4_start", p.s4s)
            cfg.put("s4_end", p.s4e)
            cfg.put("c4_start", p.c4s)
            cfg.put("c4_end", p.c4e)
            cfg.put("delayDateRange", p.delayDate)
            p.telPasteMs?.let { cfg.put("telPasteMs", it) }
            p.telRemoveMs?.let { cfg.put("telRemoveMs", it) }
            p.telRetypeMs?.let { cfg.put("telRetypeMs", it) }
            p.emailPasteMs?.let { cfg.put("emailPasteMs", it) }
            p.step8SigMs?.let { cfg.put("step8SigMs", it) }
            p.delayNieSpeed?.let { cfg.put("delayNieSpeed", it) }
            p.delayNieAfter?.let { cfg.put("delayNieAfter", it) }
        }
        cfg.put("ofAutoReloadEnabled", gs.ofAutoReloadEnabled)
        cfg.put("pktReloadSeconds", gs.pktReloadSeconds)
        cfg.put("autoConfirmCitaEnabled", gs.autoConfirmCitaEnabled)
        cfg.put("timeMorningEnabled", gs.timeMorningEnabled)
        cfg.put("timeEveningEnabled", gs.timeEveningEnabled)
        cfg.put("timeNightEnabled", gs.timeNightEnabled)
        cfg.put("rlMarks", JSONArray(marks))

        var effRole = if (relayEnabled && (relayRoleRaw == "R" || relayRoleRaw == "W")) relayRoleRaw else ""
        if (relayEnabled && relayRoleRaw == "M") {
            effRole = "W"
            cfg.put("relayM", true)
        }
        cfg.put("relayRole", effRole)
        if (effRole == "R" || effRole == "W") {
            cfg.put("acceso", "CON_CLAVE")
            if (cfg.optString("conClaveMode").isBlank()) cfg.put("conClaveMode", "PIN")
        }
        return cfg
    }

    fun injectAutomationInto(webView: WebView) {
        scope.launch {
            refreshStorageSnapshot()
            val (cfg, isOn) = buildCfgPayload()
            val shim = loadAssetScript("android_bridge_shim.js")
            val gm = loadAssetScript("gm_shim.js")
            val hud = loadAssetScript("hud.js")
            val bot = loadAssetScript("bot.js")
            val captcha = loadAssetScript("captcha_content.js")

            withContext(Dispatchers.Main) {
                webView.evaluateJavascript(shim, null)
                val applyCall = "window.__citaApplyNativeConfig(${JSONObject.quote(cfg.toString())}, $isOn, ${JSONObject.quote(cachedStorageSnapshotJson)});"
                webView.evaluateJavascript(applyCall, null)
                webView.evaluateJavascript(gm, null)
                webView.evaluateJavascript(hud, null)
                webView.evaluateJavascript(bot, null)
                webView.evaluateJavascript(captcha, null)
            }
        }
    }

    fun pushRelayEventToPage(ev: JSONObject) {
        scope.launch(Dispatchers.Main) {
            attachedWebView?.evaluateJavascript(
                "window.__citaPushRelayEvent && window.__citaPushRelayEvent(${JSONObject.quote(ev.toString())});",
                null
            )
        }
    }

    private fun replyToJs(kind: String, id: String, payload: Any?) {
        val jsonStr = when (payload) {
            null -> "null"
            is JSONObject -> payload.toString()
            else -> payload.toString()
        }
        scope.launch(Dispatchers.Main) {
            attachedWebView?.evaluateJavascript(
                "window.__citaNativeReply && window.__citaNativeReply(${JSONObject.quote(kind)}, ${JSONObject.quote(id)}, ${JSONObject.quote(jsonStr)});",
                null
            )
        }
    }

    @JavascriptInterface
    fun getStorageJson(): String = cachedStorageSnapshotJson

    @JavascriptInterface
    fun onStorageSet(json: String) {
        // Reflected locally in shim
    }

    @JavascriptInterface
    fun onVoiceAlert(text: String) {
        if (text.isNotBlank()) {
            notifier.speak(text)
            onLog(AutomationLogEntry(tag = "VOZ", message = text, level = LogLevel.INFO))
        }
    }

    @JavascriptInterface
    fun onProxyRotate(reason: String) {
        scope.launch {
            val rotated = proxyManager.flagIpBlock(reason)
            refreshStorageSnapshot()
            onLog(AutomationLogEntry(tag = "PROXY", message = "Rotación por $reason -> ${if (rotated) "OK" else "Sin pool"}", level = LogLevel.WARN))
        }
    }

    @JavascriptInterface
    fun onProxyBook() {
        scope.launch {
            val ok = proxyManager.switchToBookingIp("office open")
            refreshStorageSnapshot()
            replyToJs("proxy", "BOOK", JSONObject().put("kind", "BOOK").put("ok", ok))
        }
    }

    @JavascriptInterface
    fun onProxyHome() {
        scope.launch {
            val ok = proxyManager.switchToHomeIp("restart")
            refreshStorageSnapshot()
            replyToJs("proxy", "HOME", JSONObject().put("kind", "HOME").put("ok", ok))
        }
    }

    @JavascriptInterface
    fun onGmXhr(id: String, method: String, url: String, dataJson: String) {
        scope.launch {
            val res = executeGmRequest(method, url, dataJson)
            replyToJs("gm", id, res)
        }
    }

    @JavascriptInterface
    fun onChromeMessage(reqId: String, msgJson: String) {
        val msg = runCatching { JSONObject(msgJson) }.getOrNull() ?: return
        val type = msg.optString("type")
        when (type) {
            "GM_xmlhttpRequest" -> {
                val det = msg.optJSONObject("details") ?: JSONObject()
                val method = det.optString("method", "GET")
                val url = det.optString("url", "")
                val dataRaw = det.optString("data", "")
                scope.launch {
                    val gmRes = executeGmRawString(method, url, dataRaw)
                    val out = JSONObject().apply {
                        put("success", gmRes.optString("error").isEmpty())
                        put("responseText", gmRes.optString("text"))
                    }
                    replyToJs("chrome", reqId, out)
                }
            }
            "CLEAR_NONSESSION_COOKIES" -> {
                scope.launch(Dispatchers.Main) {
                    CookieManager.getInstance().removeAllCookies {
                        CookieManager.getInstance().flush()
                        replyToJs("chrome", reqId, JSONObject().put("ok", true))
                    }
                }
            }
            "CITA_FOUND" -> {
                notifier.vibratePattern(false)
                notifier.notify("cita_found", "✅ Cita Disponible", "Se detectaron citas disponibles en el portal.", true)
                onLog(AutomationLogEntry(tag = "BOT", message = "CITA DISPONIBLE detectada", level = LogLevel.SUCCESS))
                replyToJs("chrome", reqId, JSONObject().put("ok", true))
            }
            "OTP_NEEDED" -> {
                notifier.vibratePattern(false)
                notifier.notify("otp", "📱 ¡Introduce el código OTP!", "Revisa tu SMS e introduce el código en pantalla.", true)
                notifier.speak("Introduce el código OTP")
                onLog(AutomationLogEntry(tag = "OTP", message = "Esperando código SMS OTP", level = LogLevel.WARN))
                replyToJs("chrome", reqId, JSONObject().put("ok", true))
            }
            "CITA_CONFIRMED" -> {
                notifier.vibratePattern(confirmed = true)
                notifier.notify("confirmed", "✅ ¡Cita Confirmada!", "Cita reservada con éxito.", true)
                notifier.speak("Cita confirmada")
                onLog(AutomationLogEntry(tag = "CITA", message = "¡CITA CONFIRMADA!", level = LogLevel.SUCCESS))
                scope.launch {
                    val activeIdx = repo.activeGlobalIdxFlow.first()
                    val cur = repo.profilesFlow.first().getOrNull(activeIdx)
                    if (cur != null) dataManager.markNieDone(cur.nie)
                    refreshStorageSnapshot()
                }
                replyToJs("chrome", reqId, JSONObject().put("ok", true))
            }
            "SHOW_NOTIFICATION" -> {
                notifier.notify("bot", msg.optString("title", "Cita Bot"), msg.optString("message", ""), true)
                replyToJs("chrome", reqId, JSONObject().put("ok", true))
            }
            "AUTO_SEARCH_LOG" -> {
                onLog(AutomationLogEntry(tag = "BUSCAR", message = msg.optString("text"), level = LogLevel.INFO))
                replyToJs("chrome", reqId, JSONObject().put("ok", true))
            }
            else -> replyToJs("chrome", reqId, JSONObject().put("ok", true))
        }
    }

    @JavascriptInterface
    fun onBgCall(id: String, msgJson: String) {
        val msg = runCatching { JSONObject(msgJson) }.getOrNull() ?: return
        val type = msg.optString("type")
        scope.launch {
            val activeIdx = repo.activeGlobalIdxFlow.first()
            val relay = repo.relayConfigFlow.first()
            val out = JSONObject().put("ok", true)

            when (type) {
                "CITA_COUNT" -> {
                    val ipUses = proxyManager.countBookingUse()
                    out.put("ipUses", ipUses ?: -1)
                    refreshStorageSnapshot()
                }
                "CITA_DATA_TRY" -> {
                    val (uses, reached) = dataManager.recordDataTry(activeIdx)
                    out.put("dataUses", uses)
                    if (reached) {
                        val next = dataManager.switchToNextProfile(activeIdx, "5 intentos completados", relay.role)
                        if (next != null) onProfileSwitched(next) else onBotStoppedByData("Sin más perfiles")
                        out.put("switched", next != null)
                    }
                    refreshStorageSnapshot()
                }
                "CITA_DATA_OK" -> {
                    dataManager.recordDataOk(activeIdx)
                    refreshStorageSnapshot()
                }
                "CITA_DATA_ERROR" -> {
                    val reason = msg.optString("r", "error")
                    val parked = dataManager.recordDataErrorStrike(activeIdx, reason)
                    out.put("parked", parked)
                    if (parked) {
                        val next = dataManager.switchToNextProfile(activeIdx, "DATA ERROR ($reason)", relay.role)
                        if (next != null) onProfileSwitched(next) else onBotStoppedByData("DATA ERROR sin reemplazo")
                        out.put("switched", next != null)
                    }
                    refreshStorageSnapshot()
                }
                "CITA_IP_BLOCK" -> {
                    proxyManager.flagIpBlock("WAF HTTP ${msg.optInt("s")}")
                    refreshStorageSnapshot()
                }
                "CITA_CLAVE_FAIL" -> {
                    proxyManager.recordClaveFail()
                    refreshStorageSnapshot()
                }
                "CITA_CLAVE_OK" -> {
                    proxyManager.resetClaveFail()
                }
                "CITA_RMARK" -> {
                    val sec = msg.optInt("s", -1)
                    if (sec in 0..59) {
                        val updated = relayMarksManager.noteOpenSecond(sec)
                        out.put("sec", JSONArray(updated.marks))
                        out.put("n", updated.log.size)
                        onLog(AutomationLogEntry(tag = "RMARK", message = "Segundo aprendido :${sec.toString().padStart(2, '0')}", level = LogLevel.SUCCESS))
                    }
                }
            }
            replyToJs("bg", id, out)
        }
    }

    @JavascriptInterface
    fun onBgSend(msgJson: String) {
        val msg = runCatching { JSONObject(msgJson) }.getOrNull() ?: return
        val type = msg.optString("type")
        scope.launch {
            when (type) {
                "CITA_WA_NOTIFY" -> {
                    val d = msg.optJSONObject("details") ?: JSONObject()
                    val details = CitaDetails(
                        nombre = d.optString("nombre"),
                        nie = d.optString("nie"),
                        justificante = d.optString("justificante"),
                        telefono = d.optString("telefono"),
                        email = d.optString("email"),
                        tramite = d.optString("tramite"),
                        provincia = d.optString("provincia"),
                        direccion = d.optString("direccion"),
                        presentador = d.optString("presentador"),
                        fechaConfirmacion = d.optString("fechaConfirmacion"),
                        fecha = d.optString("fecha"),
                        hora = d.optString("hora"),
                        mesa = d.optString("mesa")
                    )
                    val relayUrl = repo.relayConfigFlow.first().url.takeIf { it.isNotBlank() }
                    val res = telegramManager.sendCita(details, isTest = false, relayFallbackUrl = relayUrl)
                    onLog(
                        AutomationLogEntry(
                            tag = "TELEGRAM",
                            message = res.getOrElse { "Error: ${it.message}" },
                            level = if (res.isSuccess) LogLevel.SUCCESS else LogLevel.ERROR
                        )
                    )
                }
                "CITA_ALREADY_BOOKED" -> {
                    val nie = msg.optString("nie")
                    if (nie.isNotBlank()) dataManager.markNieDone(nie)
                    val activeIdx = repo.activeGlobalIdxFlow.first()
                    val relay = repo.relayConfigFlow.first()
                    val next = dataManager.switchToNextProfile(activeIdx, "Cita ya existente", relay.role)
                    if (next != null) onProfileSwitched(next)
                    refreshStorageSnapshot()
                }
                "RELAY_RESTART_LOCAL" -> {
                    onLog(AutomationLogEntry(tag = "RELAY", message = "Reinicio local solicitado", level = LogLevel.INFO))
                }
            }
        }
    }

    @JavascriptInterface
    fun onCaptureShot(id: String, name: String, part: Int, cropJson: String) {
        scope.launch(Dispatchers.Main) {
            val wv = attachedWebView
            if (wv == null || wv.width <= 0 || wv.height <= 0) {
                replyToJs("shot", id, JSONObject().put("ok", false).put("error", "WebView no lista"))
                return@launch
            }
            val res = runCatching {
                val bmp = Bitmap.createBitmap(wv.width, wv.height, Bitmap.Config.ARGB_8888)
                val canvas = Canvas(bmp)
                wv.draw(canvas)
                val cleanName = name.ifBlank { "Cita" }.replace(Regex("[^a-zA-Z0-9_-]"), "_")
                val fname = "CitaConfirmada_${cleanName}_${System.currentTimeMillis()}.png"
                val savedPath = withContext(Dispatchers.IO) {
                    notifier.savePngToDownloads(bmp, fname).getOrThrow()
                }
                notifier.notify("shot", "📸 Captura Guardada", savedPath, highPriority = false)
                onLog(AutomationLogEntry(tag = "CAPTURA", message = "Guardada en $savedPath", level = LogLevel.SUCCESS))
                JSONObject().apply {
                    put("ok", true)
                    put("filename", fname)
                    put("via", "dom")
                }
            }.getOrElse { e ->
                JSONObject().put("ok", false).put("error", e.message ?: "error")
            }
            replyToJs("shot", id, res)
        }
    }

    @JavascriptInterface
    fun onRelayOp(id: String, op: String, why: String, evJson: String) {
        scope.launch {
            when (op) {
                "send" -> {
                    val ev = runCatching { JSONObject(evJson) }.getOrNull()
                    if (ev != null) relayManager.sendEvent(ev)
                }
                "state" -> {
                    val st = relayManager.fetchState()
                    replyToJs("relay", id, st)
                }
                else -> {
                    replyToJs("relay", id, JSONObject().put("ok", true))
                }
            }
        }
    }

    private suspend fun executeGmRequest(method: String, url: String, dataJson: String): JSONObject {
        val pairs = runCatching { JSONArray(dataJson) }.getOrNull()
        val encodedBody = if (pairs != null && pairs.length() > 0) {
            val customKey = activeCaptchaKey()
            (0 until pairs.length()).mapNotNull { i ->
                val pair = pairs.optJSONArray(i) ?: return@mapNotNull null
                val k = pair.optString(0)
                var v = pair.optString(1)
                if (url.contains("2captcha.com") && k == "key" && customKey.isNotBlank()) {
                    v = customKey
                }
                "${URLEncoder.encode(k, "UTF-8")}=${URLEncoder.encode(v, "UTF-8")}"
            }.joinToString("&")
        } else ""
        return executeGmRawString(method, url, encodedBody)
    }

    private suspend fun executeGmRawString(method: String, rawUrl: String, rawBody: String): JSONObject = withContext(Dispatchers.IO) {
        runCatching {
            val customKey = activeCaptchaKey()
            var targetUrl = rawUrl
            var bodyStr = rawBody
            if (targetUrl.contains("2captcha.com") && customKey.isNotBlank()) {
                targetUrl = targetUrl.replace(Regex("key=[^&]+"), "key=${URLEncoder.encode(customKey, "UTF-8")}")
                bodyStr = bodyStr.replace(Regex("key=[^&]+"), "key=${URLEncoder.encode(customKey, "UTF-8")}")
            }

            val reqBuilder = Request.Builder().url(targetUrl)
            if (method.equals("POST", ignoreCase = true)) {
                reqBuilder.post(bodyStr.toRequestBody("application/x-www-form-urlencoded".toMediaType()))
            } else {
                reqBuilder.get()
            }
            httpClient.newCall(reqBuilder.build()).execute().use { resp ->
                val txt = resp.body?.string().orEmpty()
                JSONObject().put("text", txt)
            }
        }.getOrElse { e ->
            JSONObject().put("text", "").put("error", e.message ?: "network error")
        }
    }

    private suspend fun activeCaptchaKey(): String {
        val activeIdx = repo.activeGlobalIdxFlow.first()
        val profileKey = repo.profilesFlow.first().getOrNull(activeIdx)?.captchaKey?.trim().orEmpty()
        if (profileKey.isNotBlank()) return profileKey
        return repo.globalSettingsFlow.first().captchaApiKey.trim().ifBlank { SpainCatalog.DEFAULT_CAPTCH_KEY }
    }

    fun captureCurrentPageBitmap(): Bitmap? {
        val wv = attachedWebView ?: return null
        if (wv.width <= 0 || wv.height <= 0) return null
        val bmp = Bitmap.createBitmap(wv.width, wv.height, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        wv.draw(c)
        return bmp
    }
}
