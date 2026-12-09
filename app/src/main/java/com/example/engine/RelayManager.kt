package com.example.engine

import android.content.Context
import android.net.wifi.WifiManager
import android.util.Log
import com.example.data.AppPreferencesRepository
import com.example.domain.model.RelayConfigState
import com.example.domain.model.RelayStatusSnapshot
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStream
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

class RelayManager(
    private val context: Context,
    private val repo: AppPreferencesRepository
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val shortClient = OkHttpClient.Builder()
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(6, TimeUnit.SECONDS)
        .build()

    private val pollClient = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(28, TimeUnit.SECONDS)
        .build()

    private val _status = MutableStateFlow(RelayStatusSnapshot())
    val status: StateFlow<RelayStatusSnapshot> = _status.asStateFlow()

    private val _incomingEvents = MutableSharedFlow<JSONObject>(extraBufferCapacity = 64)
    val incomingEvents: SharedFlow<JSONObject> = _incomingEvents.asSharedFlow()

    private var pollJob: Job? = null
    private var localServerJob: Job? = null
    private var localServerSocket: ServerSocket? = null

    @Volatile
    private var lastStateJson: JSONObject = JSONObject().put("seq", 0).put("last", JSONObject())

    @Volatile
    private var sinceSeq: Int = 0

    // Embedded relay server state (compatible with termux/relay.py)
    private val serverEvents = CopyOnWriteArrayList<JSONObject>()
    private val serverLast = mutableMapOf<String, JSONObject>()
    private var serverSeq = 0
    private val serverLock = Any()

    init {
        scope.launch {
            val cfg = repo.relayConfigFlow.first()
            applyConfig(cfg)
        }
    }

    suspend fun saveAndApply(cfg: RelayConfigState) {
        repo.saveRelayConfig(cfg)
        applyConfig(cfg)
    }

    fun applyConfig(cfg: RelayConfigState) {
        stopClient()
        if (cfg.localServerEnabled && cfg.role == "R") {
            startLocalServer(cfg.localServerPort, cfg.token)
        } else {
            stopLocalServer()
        }

        if (!cfg.enabled || cfg.role.isBlank()) {
            _status.value = RelayStatusSnapshot(
                state = "off",
                text = "Relay desactivado",
                role = cfg.role,
                serverRunning = cfg.localServerEnabled && cfg.role == "R",
                serverLanUrls = getLocalLanIps().map { "http://$it:${cfg.localServerPort}" }
            )
            return
        }

        if (cfg.url.isBlank() && cfg.localServerEnabled && cfg.role == "R") {
            val selfCfg = cfg.copy(url = "http://127.0.0.1:${cfg.localServerPort}")
            startClient(selfCfg)
        } else if (cfg.url.isNotBlank()) {
            startClient(cfg)
        } else if (cfg.autoConnect && cfg.token.isNotBlank()) {
            scope.launch {
                discoverViaNtfy(cfg.token)
            }
        }
    }

    fun updateMSyncSummary(summary: String) {
        _status.value = _status.value.copy(mSyncSummary = summary)
    }

    fun updateMActive(nie: String, idx: Int = -1) {
        _status.value = _status.value.copy(mActiveNie = nie.trim(), mActiveIdx = idx)
    }

    fun updateAutoConnectNote(note: String) {
        _status.value = _status.value.copy(autoConnectNote = note)
    }

    private fun startClient(cfg: RelayConfigState) {
        _status.value = _status.value.copy(
            state = "connecting",
            text = "Conectando (${cfg.role}) a ${cfg.url}...",
            role = cfg.role
        )
        pollJob = scope.launch {
            var base = cfg.url.trim().trimEnd('/')
            var errCount = 0
            while (isActive) {
                try {
                    val req = Request.Builder()
                        .url("$base/events?since=$sinceSeq&wait=20&role=${cfg.role}")
                        .apply {
                            if (cfg.token.isNotBlank()) header("X-Token", cfg.token)
                        }
                        .build()
                    pollClient.newCall(req).execute().use { resp ->
                        if (resp.isSuccessful) {
                            errCount = 0
                            val body = resp.body?.string().orEmpty()
                            val j = JSONObject(body)
                            val arr = j.optJSONArray("events") ?: JSONArray()
                            val lastSeq = j.optInt("seq", sinceSeq)
                            if (lastSeq > sinceSeq) sinceSeq = lastSeq
                            val lastObj = j.optJSONObject("last")
                            if (lastObj != null) {
                                lastStateJson = JSONObject().put("seq", sinceSeq).put("last", lastObj)
                                val mAct = lastObj.optJSONObject("M_ACTIVE")
                                if (mAct != null) {
                                    val mNie = mAct.optString("nie")
                                    if (mNie.isNotBlank()) {
                                        _status.value = _status.value.copy(
                                            mActiveNie = mNie,
                                            mActiveIdx = mAct.optInt("gi", -1)
                                        )
                                    }
                                }
                            }
                            for (i in 0 until arr.length()) {
                                val ev = arr.getJSONObject(i)
                                ev.optInt("seq", 0).let { if (it > sinceSeq) sinceSeq = it }
                                _incomingEvents.emit(ev)
                                val t = ev.optString("type")
                                if (t.isNotEmpty()) {
                                    _status.value = _status.value.copy(
                                        state = "ok",
                                        text = "🟢 Relay OK (${cfg.role}) · $base · seq #$sinceSeq",
                                        sinceSeq = sinceSeq,
                                        lastEventSummary = "$t (${ev.optString("role")})"
                                    )
                                }
                            }
                            _status.value = _status.value.copy(
                                state = "ok",
                                text = "🟢 Relay OK (${cfg.role}) · $base",
                                role = cfg.role,
                                sinceSeq = sinceSeq
                            )
                        } else {
                            errCount++
                            _status.value = _status.value.copy(
                                state = "err",
                                text = "❌ relay HTTP ${resp.code} ($base) · role ${cfg.role}"
                            )
                            delay(2500)
                        }
                    }
                } catch (e: Exception) {
                    errCount++
                    val errMsg = e.message ?: "connection error"
                    _status.value = _status.value.copy(
                        state = "err",
                        text = "❌ relay nahi mila: $errMsg · URL $base · role ${cfg.role}"
                    )
                    if (cfg.autoConnect && cfg.token.isNotBlank() && errCount >= 2) {
                        val found = discoverViaNtfy(cfg.token, saveConfig = false)
                        if (!found.isNullOrBlank() && found != base) {
                            base = found.trimEnd('/')
                            errCount = 0
                            repo.saveRelayConfig(cfg.copy(url = base))
                            continue
                        }
                    }
                    delay(3000)
                }
            }
        }
    }

    private fun stopClient() {
        pollJob?.cancel()
        pollJob = null
    }

    suspend fun ping(url: String, token: String): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val base = url.trim().trimEnd('/')
            val req = Request.Builder()
                .url("$base/ping")
                .apply { if (token.isNotBlank()) header("X-Token", token) }
                .build()
            shortClient.newCall(req).execute().use { r ->
                val txt = r.body?.string().orEmpty()
                if (!r.isSuccessful) error("HTTP ${r.code}: $txt")
                txt
            }
        }
    }

    suspend fun fetchState(): JSONObject = withContext(Dispatchers.IO) {
        val cfg = repo.relayConfigFlow.first()
        val base = cfg.url.trim().trimEnd('/').ifBlank {
            if (cfg.localServerEnabled) "http://127.0.0.1:${cfg.localServerPort}" else ""
        }
        if (base.isEmpty()) return@withContext lastStateJson
        runCatching {
            val req = Request.Builder()
                .url("$base/state")
                .apply { if (cfg.token.isNotBlank()) header("X-Token", cfg.token) }
                .build()
            shortClient.newCall(req).execute().use { r ->
                if (r.isSuccessful) {
                    val obj = JSONObject(r.body?.string().orEmpty())
                    lastStateJson = obj
                    obj
                } else lastStateJson
            }
        }.getOrDefault(lastStateJson)
    }

    suspend fun sendEvent(eventJson: JSONObject): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val cfg = repo.relayConfigFlow.first()
            if (!cfg.enabled) return@runCatching
            val base = cfg.url.trim().trimEnd('/').ifBlank {
                if (cfg.localServerEnabled) "http://127.0.0.1:${cfg.localServerPort}" else ""
            }
            if (base.isEmpty()) error("URL de Relay vacía")
            if (!eventJson.has("role")) eventJson.put("role", cfg.role)
            val req = Request.Builder()
                .url("$base/event")
                .apply { if (cfg.token.isNotBlank()) header("X-Token", cfg.token) }
                .post(eventJson.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()
            shortClient.newCall(req).execute().use { r ->
                if (!r.isSuccessful) error("HTTP ${r.code}")
            }
        }
    }

    suspend fun scanLanForRelay(port: Int = 8787, token: String = ""): String? = withContext(Dispatchers.IO) {
        val subnets = getLocalLanIps().mapNotNull { ip ->
            val parts = ip.split(".")
            if (parts.size == 4) "${parts[0]}.${parts[1]}.${parts[2]}" else null
        }.ifEmpty { listOf("192.168.1", "192.168.0", "192.168.43") }

        for (prefix in subnets.distinct()) {
            val found = coroutineScope {
                val jobs = (1..254).map { host ->
                    async {
                        val candidate = "http://$prefix.$host:$port"
                        val ok = ping(candidate, token).isSuccess
                        if (ok) candidate else null
                    }
                }
                jobs.awaitAll().firstOrNull { it != null }
            }
            if (found != null) {
                val cfg = repo.relayConfigFlow.first()
                saveAndApply(cfg.copy(url = found, enabled = true))
                return@withContext found
            }
        }
        null
    }

    suspend fun discoverViaNtfy(token: String, saveConfig: Boolean = true): String? = withContext(Dispatchers.IO) {
        if (token.isBlank()) return@withContext null
        runCatching {
            val topic = sha256Hex("citabot-relay:$token").take(24)
            val req = Request.Builder()
                .url("https://ntfy.sh/$topic/json?poll=1&since=30m")
                .build()
            val lines = shortClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@runCatching null
                resp.body?.string().orEmpty().lines().filter { it.isNotBlank() }
            }
            for (line in lines.reversed()) {
                val msg = runCatching { JSONObject(line) }.getOrNull() ?: continue
                val payloadRaw = msg.optString("message")
                val payload = runCatching { JSONObject(payloadRaw) }.getOrNull() ?: continue
                val sig = payload.optString("sig")
                val ts = payload.optString("ts")
                val urls = payload.optJSONArray("urls") ?: continue
                val candidateList = (0 until urls.length()).map { urls.getString(it) }
                val expectedSig = hmacSha256Hex(token, "$ts|${candidateList.joinToString(",")}")
                if (sig.isNotEmpty() && !sig.equals(expectedSig, ignoreCase = true)) continue
                _status.value = _status.value.copy(
                    autoConnectNote = "🔁 Auto: 🌐 internet — ${candidateList.firstOrNull().orEmpty()}"
                )
                for (u in candidateList) {
                    if (ping(u, token).isSuccess) {
                        if (saveConfig) {
                            val cfg = repo.relayConfigFlow.first()
                            saveAndApply(cfg.copy(url = u, enabled = true))
                        }
                        return@runCatching u
                    }
                }
            }
            null
        }.getOrNull()
    }

    // ── Embedded HTTP Relay Server (optional R-role self-host without Termux) ──
    fun startLocalServer(port: Int, token: String) {
        stopLocalServer()
        val lanIps = getLocalLanIps()
        localServerJob = scope.launch {
            runCatching {
                val ss = ServerSocket(port)
                localServerSocket = ss
                _status.value = _status.value.copy(
                    serverRunning = true,
                    serverLanUrls = lanIps.map { "http://$it:$port" }
                )
                val pool = Executors.newCachedThreadPool()
                while (isActive && !ss.isClosed) {
                    val sock = ss.accept()
                    pool.submit { handleClientSocket(sock, token) }
                }
            }.onFailure {
                Log.e("RelayServer", "Server stopped", it)
                _status.value = _status.value.copy(serverRunning = false)
            }
        }
    }

    fun stopLocalServer() {
        localServerJob?.cancel()
        localServerJob = null
        runCatching { localServerSocket?.close() }
        localServerSocket = null
        _status.value = _status.value.copy(serverRunning = false)
    }

    private fun handleClientSocket(sock: Socket, token: String) {
        sock.use { s ->
            val reader = BufferedReader(InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8))
            val requestLine = reader.readLine() ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 2) return
            val method = parts[0]
            val target = parts[1]
            val path = target.substringBefore("?")
            val queryStr = target.substringAfter("?", "")
            val params = queryStr.split("&").mapNotNull {
                val kv = it.split("=", limit = 2)
                if (kv.size == 2) kv[0] to kv[1] else null
            }.toMap()

            var contentLength = 0
            var reqToken = ""
            while (true) {
                val h = reader.readLine() ?: break
                if (h.isEmpty()) break
                val idx = h.indexOf(':')
                if (idx > 0) {
                    val k = h.substring(0, idx).trim().lowercase()
                    val v = h.substring(idx + 1).trim()
                    if (k == "content-length") contentLength = v.toIntOrNull() ?: 0
                    if (k == "x-token") reqToken = v
                }
            }

            if (token.isNotBlank() && reqToken != token && path != "/ping") {
                writeHttp(s.getOutputStream(), 401, """{"ok":false,"error":"unauthorized"}""")
                return
            }

            val bodyChars = if (contentLength > 0) {
                val buf = CharArray(contentLength)
                var read = 0
                while (read < contentLength) {
                    val n = reader.read(buf, read, contentLength - read)
                    if (n <= 0) break
                    read += n
                }
                String(buf, 0, read)
            } else ""

            when {
                method == "GET" && path == "/ping" -> {
                    writeHttp(s.getOutputStream(), 200, """{"ok":true,"app":"CitaBotAndroid","seq":$serverSeq}""")
                }
                method == "GET" && path == "/state" -> {
                    val payload = synchronized(serverLock) { buildServerStateJson() }
                    writeHttp(s.getOutputStream(), 200, payload.toString())
                }
                method == "GET" && path == "/events" -> {
                    val since = params["since"]?.toIntOrNull() ?: 0
                    val waitSec = (params["wait"]?.toIntOrNull() ?: 20).coerceIn(0, 25)
                    val deadline = System.currentTimeMillis() + waitSec * 1000L
                    while (System.currentTimeMillis() < deadline) {
                        val hasNew = synchronized(serverLock) { serverSeq > since }
                        if (hasNew) break
                        Thread.sleep(200)
                    }
                    val respObj = synchronized(serverLock) {
                        val evs = JSONArray()
                        val now = System.currentTimeMillis()
                        serverEvents.filter { it.optInt("seq") > since }.forEach { ev ->
                            val copy = JSONObject(ev.toString())
                            copy.put("age", now - copy.optLong("ts", now))
                            evs.put(copy)
                        }
                        JSONObject().apply {
                            put("ok", true)
                            put("seq", serverSeq)
                            put("events", evs)
                            put("last", buildServerLastJson())
                        }
                    }
                    writeHttp(s.getOutputStream(), 200, respObj.toString())
                }
                method == "POST" && path == "/event" -> {
                    val ev = runCatching { JSONObject(bodyChars) }.getOrNull()
                    if (ev == null) {
                        writeHttp(s.getOutputStream(), 400, """{"ok":false,"error":"bad json"}""")
                        return
                    }
                    synchronized(serverLock) {
                        serverSeq++
                        ev.put("seq", serverSeq)
                        ev.put("ts", System.currentTimeMillis())
                        serverEvents.add(ev)
                        while (serverEvents.size > 150) serverEvents.removeAt(0)
                        val t = ev.optString("type")
                        if (t.isNotEmpty()) serverLast[t] = ev
                    }
                    writeHttp(s.getOutputStream(), 200, """{"ok":true,"seq":$serverSeq}""")
                }
                else -> {
                    writeHttp(s.getOutputStream(), 404, """{"ok":false,"error":"not found"}""")
                }
            }
        }
    }

    private fun buildServerLastJson(): JSONObject {
        val now = System.currentTimeMillis()
        return JSONObject().apply {
            serverLast.forEach { (k, v) ->
                val copy = JSONObject(v.toString())
                copy.put("age", now - copy.optLong("ts", now))
                put(k, copy)
            }
        }
    }

    private fun buildServerStateJson(): JSONObject = JSONObject().apply {
        put("ok", true)
        put("seq", serverSeq)
        put("last", buildServerLastJson())
    }

    private fun writeHttp(out: OutputStream, code: Int, jsonBody: String) {
        val bytes = jsonBody.toByteArray(StandardCharsets.UTF_8)
        val statusText = if (code == 200) "OK" else "Error"
        val headers = "HTTP/1.1 $code $statusText\r\n" +
            "Content-Type: application/json; charset=utf-8\r\n" +
            "Content-Length: ${bytes.size}\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Connection: close\r\n\r\n"
        out.write(headers.toByteArray(StandardCharsets.US_ASCII))
        out.write(bytes)
        out.flush()
    }

    fun getLocalLanIps(): List<String> {
        val out = mutableListOf<String>()
        runCatching {
            val ifaces = NetworkInterface.getNetworkInterfaces() ?: return@runCatching
            for (iface in ifaces) {
                if (!iface.isUp || iface.isLoopback) continue
                for (addr in iface.inetAddresses) {
                    if (addr is Inet4Address && !addr.isLoopbackAddress) {
                        addr.hostAddress?.let { out.add(it) }
                    }
                }
            }
        }
        return out.distinct()
    }

    private fun sha256Hex(s: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(s.toByteArray(StandardCharsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    private fun hmacSha256Hex(key: String, msg: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(key.toByteArray(StandardCharsets.UTF_8), "HmacSHA256"))
        return mac.doFinal(msg.toByteArray(StandardCharsets.UTF_8)).joinToString("") { "%02x".format(it) }
    }
}
