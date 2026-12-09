package com.example.engine

import android.content.Context
import android.util.Log
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import com.example.data.AppPreferencesRepository
import com.example.domain.catalog.SpainCatalog
import com.example.domain.model.ProxyConfigState
import com.example.domain.model.ProxyEntry
import com.example.domain.model.ProxyStatusSnapshot
import com.example.domain.model.ProxyTestItemResult
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Authenticator
import okhttp3.Credentials
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route
import java.net.InetSocketAddress
import java.net.Proxy
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.random.Random

class ProxyManager(
    private val context: Context,
    private val repo: AppPreferencesRepository
) {
    companion object {
        const val PX_DAILY_LIMIT = 5
        const val BLOCK_TTL_MS = 30 * 60_000L
        const val FAIL_LIMIT = 2
        const val PRE_LIMIT = 3
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val executor: Executor = Executors.newSingleThreadExecutor()

    private val _status = MutableStateFlow(ProxyStatusSnapshot())
    val status: StateFlow<ProxyStatusSnapshot> = _status.asStateFlow()

    @Volatile
    var activeProxyEntry: ProxyEntry? = null
        private set

    init {
        scope.launch {
            val st = repo.proxyStateFlow.first()
            applyStateAndPublish(st, reason = "Inicio", verifyIp = false)
        }
    }

    private fun todayKey(): String {
        val cal = Calendar.getInstance()
        cal.add(Calendar.HOUR_OF_DAY, -4)
        return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.time)
    }

    fun parseList(raw: String): List<ProxyEntry> {
        return raw.lines()
            .map { it.trim() }
            .filter { it.isNotEmpty() && !it.startsWith("#") }
            .mapNotNull { line -> parseSingle(line) }
    }

    fun parseSingle(lineRaw: String): ProxyEntry? {
        var s = lineRaw.trim()
        s = s.removePrefix("http://").removePrefix("https://").removePrefix("socks5://")
        if (s.isEmpty()) return null

        // user:pass@host:port
        if ("@" in s) {
            val parts = s.split("@", limit = 2)
            val creds = parts[0].split(":", limit = 2)
            val hostPort = parts[1].split(":", limit = 2)
            val host = hostPort.getOrNull(0)?.trim().orEmpty()
            val port = hostPort.getOrNull(1)?.trim()?.toIntOrNull() ?: return null
            if (host.isEmpty()) return null
            return ProxyEntry(
                raw = lineRaw,
                host = host,
                port = port,
                user = resolveRand(creds.getOrNull(0).orEmpty()),
                pass = creds.getOrNull(1).orEmpty()
            )
        }

        // host:port:user:pass OR host:port
        val segs = s.split(":")
        val host = segs.getOrNull(0)?.trim().orEmpty()
        val port = segs.getOrNull(1)?.trim()?.toIntOrNull() ?: return null
        if (host.isEmpty()) return null
        val user = if (segs.size >= 3) resolveRand(segs[2]) else ""
        val pass = if (segs.size >= 4) segs.drop(3).joinToString(":") else ""
        return ProxyEntry(raw = lineRaw, host = host, port = port, user = user, pass = pass)
    }

    private fun resolveRand(s: String): String {
        return if ("{rand}" in s) {
            val rnd = Random.nextInt(100000, 999999).toString()
            s.replace("{rand}", rnd)
        } else s
    }

    private fun isEligibleBookProxy(st: ProxyConfigState, entry: ProxyEntry, idx: Int, listSize: Int): Boolean {
        val now = System.currentTimeMillis()
        if (idx == st.reloadIdx && listSize > 1) return false
        val id = entry.id
        if (id in st.exhausted) return false
        val blk = st.blocked[id] ?: 0L
        if (blk > now) return false
        val uses = st.counts[id] ?: 0
        if (uses >= PX_DAILY_LIMIT) return false
        return true
    }

    suspend fun saveConfig(
        enabled: Boolean,
        splitEnabled: Boolean,
        reloadNumberOneBased: Int,
        rawList: String
    ) {
        val list = parseList(rawList)
        val relIdx = (reloadNumberOneBased - 1).coerceIn(0, (list.size - 1).coerceAtLeast(0))
        val cur = repo.proxyStateFlow.first()
        val resetDay = if (cur.countsDay != todayKey()) {
            cur.copy(
                counts = emptyMap(),
                exhausted = emptyList(),
                blocked = emptyMap(),
                fails = emptyMap(),
                preFails = emptyMap(),
                countsDay = todayKey()
            )
        } else cur

        val updated = resetDay.copy(
            enabled = enabled,
            splitEnabled = splitEnabled,
            reloadIdx = relIdx,
            rawList = rawList,
            mode = "home",
            seedVer = SpainCatalog.DEFAULT_PROXY_SEED_VER
        )
        repo.saveProxyState(updated)
        applyStateAndPublish(updated, reason = if (enabled) "Guardado" else "Proxy OFF", verifyIp = enabled)
    }

    suspend fun rotateNow(reason: String = "Rotación manual"): Boolean {
        val cur = ensureDayFresh(repo.proxyStateFlow.first())
        val list = parseList(cur.rawList)
        if (!cur.enabled || list.isEmpty()) return false

        val nextIdx = findNextBookIndex(cur, list)
        val updated = if (nextIdx != null) {
            cur.copy(mode = "book", bookIdx = nextIdx, idx = nextIdx, rotations = cur.rotations + 1)
        } else {
            val alt = ((cur.idx + 1) % list.size)
            cur.copy(mode = "home", rIdx = alt, idx = alt, rotations = cur.rotations + 1)
        }
        repo.saveProxyState(updated)
        applyStateAndPublish(updated, reason = reason, verifyIp = true)
        return true
    }

    suspend fun switchToBookingIp(reason: String = "office open"): Boolean {
        val cur = ensureDayFresh(repo.proxyStateFlow.first())
        if (!cur.enabled) return true
        val list = parseList(cur.rawList)
        if (list.isEmpty()) return false

        if (!cur.splitEnabled) {
            applyStateAndPublish(cur, reason = reason, verifyIp = true)
            return true
        }

        val currentBook = cur.bookIdx.takeIf { it in list.indices }
        val chosen = if (currentBook != null && isEligibleBookProxy(cur, list[currentBook], currentBook, list.size)) {
            currentBook
        } else {
            findNextBookIndex(cur, list)
        } ?: return false

        val updated = cur.copy(mode = "book", bookIdx = chosen, idx = chosen)
        repo.saveProxyState(updated)
        return applyStateAndPublish(updated, reason = reason, verifyIp = true)
    }

    suspend fun switchToHomeIp(reason: String = "restart"): Boolean {
        val cur = ensureDayFresh(repo.proxyStateFlow.first())
        if (!cur.enabled) return true
        val list = parseList(cur.rawList)
        if (list.isEmpty()) return true
        val relIdx = cur.reloadIdx.coerceIn(0, list.lastIndex)
        val updated = cur.copy(mode = "home", rIdx = relIdx, idx = relIdx)
        repo.saveProxyState(updated)
        return applyStateAndPublish(updated, reason = reason, verifyIp = false)
    }

    suspend fun countBookingUse(): Int? {
        val cur = ensureDayFresh(repo.proxyStateFlow.first())
        if (!cur.enabled) return null
        val list = parseList(cur.rawList)
        val activeIdx = if (cur.mode == "book") cur.bookIdx else cur.reloadIdx
        val entry = list.getOrNull(activeIdx) ?: return null
        val id = entry.id
        val newCounts = cur.counts.toMutableMap()
        val n = (newCounts[id] ?: 0) + 1
        newCounts[id] = n

        val exhausted = cur.exhausted.toMutableList()
        var nextBook = cur.bookIdx
        if (n >= PX_DAILY_LIMIT && cur.mode == "book") {
            if (id !in exhausted) exhausted.add(id)
            nextBook = findNextBookIndex(cur.copy(counts = newCounts, exhausted = exhausted), list) ?: -1
        }
        val updated = cur.copy(counts = newCounts, exhausted = exhausted, bookIdx = nextBook)
        repo.saveProxyState(updated)
        applyStateAndPublish(updated, reason = "Uso IP $n/$PX_DAILY_LIMIT", verifyIp = false)
        return n
    }

    suspend fun flagIpBlock(reason: String = "429/WAF"): Boolean {
        val cur = ensureDayFresh(repo.proxyStateFlow.first())
        if (!cur.enabled) return false
        val list = parseList(cur.rawList)
        val activeIdx = if (cur.mode == "book") cur.bookIdx else cur.reloadIdx
        val entry = list.getOrNull(activeIdx) ?: return false
        val blocked = cur.blocked.toMutableMap()
        blocked[entry.id] = System.currentTimeMillis() + BLOCK_TTL_MS
        val updated = cur.copy(blocked = blocked)
        repo.saveProxyState(updated)
        return rotateNow("Bloqueo ($reason)")
    }

    suspend fun recordClaveFail(): Boolean {
        val cur = ensureDayFresh(repo.proxyStateFlow.first())
        if (!cur.enabled) return false
        val list = parseList(cur.rawList)
        val activeIdx = if (cur.mode == "book") cur.bookIdx else cur.reloadIdx
        val entry = list.getOrNull(activeIdx) ?: return false
        val fails = cur.fails.toMutableMap()
        val n = (fails[entry.id] ?: 0) + 1
        fails[entry.id] = n
        val updated = cur.copy(fails = fails)
        repo.saveProxyState(updated)
        return if (n >= FAIL_LIMIT) {
            flagIpBlock("Cl@ve fail x$n")
        } else {
            false
        }
    }

    suspend fun resetClaveFail() {
        val cur = repo.proxyStateFlow.first()
        val list = parseList(cur.rawList)
        val activeIdx = if (cur.mode == "book") cur.bookIdx else cur.reloadIdx
        val entry = list.getOrNull(activeIdx) ?: return
        val fails = cur.fails.toMutableMap().apply { remove(entry.id) }
        repo.saveProxyState(cur.copy(fails = fails))
    }

    private fun findNextBookIndex(st: ProxyConfigState, list: List<ProxyEntry>): Int? {
        if (list.isEmpty()) return null
        val start = (st.bookIdx + 1).coerceAtLeast(0)
        for (offset in list.indices) {
            val idx = (start + offset) % list.size
            if (isEligibleBookProxy(st, list[idx], idx, list.size)) return idx
        }
        return null
    }

    private suspend fun ensureDayFresh(st: ProxyConfigState): ProxyConfigState {
        val today = todayKey()
        if (st.countsDay == today) return st
        val clean = st.copy(
            counts = emptyMap(),
            exhausted = emptyList(),
            blocked = emptyMap(),
            fails = emptyMap(),
            preFails = emptyMap(),
            rotations = 0,
            countsDay = today
        )
        repo.saveProxyState(clean)
        return clean
    }

    private suspend fun applyStateAndPublish(
        st: ProxyConfigState,
        reason: String,
        verifyIp: Boolean
    ): Boolean = withContext(Dispatchers.Main) {
        val list = parseList(st.rawList)
        val safeReloadIdx = st.reloadIdx.coerceIn(0, (list.size - 1).coerceAtLeast(0))
        val reloadEntry = list.getOrNull(safeReloadIdx)
        val bookEntry = st.bookIdx.takeIf { it in list.indices }?.let { list[it] }
        val activeIdx0 = when {
            !st.enabled || list.isEmpty() -> -1
            st.mode == "book" && bookEntry != null -> st.bookIdx
            else -> safeReloadIdx
        }
        val active = activeIdx0.takeIf { it in list.indices }?.let { list[it] }

        activeProxyEntry = active
        var proxyOk = true

        if (WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) {
            val controller = ProxyController.getInstance()
            if (active != null) {
                val cfg = ProxyConfig.Builder()
                    .addProxyRule("http://${active.host}:${active.port}")
                    .addDirect()
                    .bypassSimpleHostnames()
                    .build()
                runCatching {
                    controller.setProxyOverride(cfg, executor) {}
                }.onFailure {
                    Log.e("ProxyManager", "setProxyOverride failed", it)
                    proxyOk = false
                }
            } else {
                runCatching {
                    controller.clearProxyOverride(executor) {}
                }
            }
        }

        val verified = if (verifyIp && active != null) {
            withContext(Dispatchers.IO) { checkExitIp(active).getOrElse { "" } }
        } else ""

        if (verifyIp && active != null && verified.isEmpty()) {
            proxyOk = false
        }

        val reloadVerified = when {
            st.mode == "home" && verified.isNotBlank() -> verified
            reloadEntry != null && _status.value.reloadLabel == reloadEntry.label -> _status.value.reloadVerifiedIp
            else -> ""
        }

        val curUses = active?.let { st.counts[it.id] ?: 0 } ?: 0
        val bookUses = bookEntry?.let { st.counts[it.id] ?: 0 } ?: 0
        val exhaustedLabels = st.exhausted.map { it.substringBefore("|") }
        val ledger = list.mapIndexed { idx, entry ->
            if (idx == safeReloadIdx && list.size > 1) {
                "#${idx + 1}=RELOAD"
            } else {
                "#${idx + 1}=${st.counts[entry.id] ?: 0}/$PX_DAILY_LIMIT"
            }
        }

        _status.value = ProxyStatusSnapshot(
            enabled = st.enabled,
            mode = st.mode,
            limit = PX_DAILY_LIMIT,
            reloadLabel = reloadEntry?.label ?: "—",
            bookLabel = bookEntry?.label ?: "",
            bookUses = bookUses,
            curLabel = active?.label ?: "Direct (Proxy OFF)",
            curUses = curUses,
            activeIndex1Based = if (activeIdx0 >= 0) activeIdx0 + 1 else 0,
            totalCount = list.size,
            rotations = st.rotations,
            perIndexLedger = ledger,
            pool = st.exhausted.size,
            poolList = exhaustedLabels,
            verifiedIp = verified,
            reloadVerifiedIp = reloadVerified,
            lastError = if (proxyOk) "" else "IP verify failed ($reason)"
        )
        proxyOk
    }

    fun buildOkHttpClientForProxy(entry: ProxyEntry?): OkHttpClient {
        val builder = OkHttpClient.Builder()
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
        if (entry != null) {
            builder.proxy(Proxy(Proxy.Type.HTTP, InetSocketAddress(entry.host, entry.port)))
            if (entry.user.isNotEmpty()) {
                builder.proxyAuthenticator(Authenticator { _: Route?, response: Response ->
                    if (response.request.header("Proxy-Authorization") != null) return@Authenticator null
                    val credential = Credentials.basic(entry.user, entry.pass)
                    response.request.newBuilder().header("Proxy-Authorization", credential).build()
                })
            }
        }
        return builder.build()
    }

    private fun checkExitIp(entry: ProxyEntry): Result<String> = runCatching {
        val c = buildOkHttpClientForProxy(entry)
        val req = Request.Builder().url("https://api.ipify.org").build()
        c.newCall(req).execute().use { resp ->
            val ip = resp.body?.string()?.trim().orEmpty()
            if (!resp.isSuccessful || ip.isEmpty()) error("HTTP ${resp.code}")
            ip
        }
    }

    suspend fun testBatch(
        rawList: String,
        scopeIdxStart: Int = 0,
        maxCount: Int = 10,
        scopeMode: String = "top",
        onProgress: (ProxyTestItemResult) -> Unit
    ): List<ProxyTestItemResult> = withContext(Dispatchers.IO) {
        val all = parseList(rawList)
        val cur = repo.proxyStateFlow.first()
        val indexedSlice: List<Pair<Int, ProxyEntry>> = when (scopeMode) {
            "all" -> all.mapIndexed { i, e -> i to e }
            "bottom" -> {
                val start = (all.size - maxCount).coerceAtLeast(0)
                all.mapIndexed { i, e -> i to e }.drop(start)
            }
            "pool" -> {
                val poolSet = cur.exhausted.toSet()
                all.mapIndexed { i, e -> i to e }.filter { (_, e) -> e.id in poolSet }.take(maxCount.coerceIn(1, 40))
            }
            else -> {
                all.mapIndexed { i, e -> i to e }
                    .drop(scopeIdxStart.coerceAtLeast(0))
                    .take(maxCount.coerceIn(1, 40))
            }
        }
        val results = mutableListOf<ProxyTestItemResult>()
        indexedSlice.forEach { (origIdx, entry) ->
            val t0 = System.currentTimeMillis()
            val c = buildOkHttpClientForProxy(entry)
            val ipRes = runCatching {
                c.newCall(Request.Builder().url("https://api.ipify.org").build()).execute().use { r ->
                    if (!r.isSuccessful) error("IP HTTP ${r.code}")
                    r.body?.string()?.trim().orEmpty()
                }
            }
            val portalRes = if (ipRes.isSuccess) {
                runCatching {
                    c.newCall(Request.Builder().url("https://icp.administracionelectronica.gob.es/icpplus/index.html").head().build()).execute().use { r ->
                        r.code in 200..399
                    }
                }.getOrDefault(false)
            } else false

            val elapsed = System.currentTimeMillis() - t0
            val item = ProxyTestItemResult(
                index = origIdx + 1,
                hostPort = entry.label,
                ok = ipRes.isSuccess,
                exitIp = ipRes.getOrDefault(""),
                portalOk = portalRes,
                latencyMs = elapsed,
                error = ipRes.exceptionOrNull()?.message.orEmpty()
            )
            results.add(item)
            onProgress(item)
        }
        results
    }
}
