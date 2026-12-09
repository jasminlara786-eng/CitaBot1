package com.example.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.domain.catalog.SpainCatalog
import com.example.domain.model.GlobalSettings
import com.example.domain.model.RelayConfigState
import com.example.domain.model.RelayRole
import com.example.ui.CitaUiState
import com.example.ui.theme.LocalPanelColors
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val PROXY_TEST_SCOPES = listOf(
    "top" to "Upar ki list (pehli N)",
    "bottom" to "Aakhri proxies (N)",
    "all" to "Sab proxies",
    "pool" to "Reload pool (5x)"
)

@Composable
fun PopupProxySection(
    state: CitaUiState,
    onSaveProxy: (enabled: Boolean, split: Boolean, reloadNum: Int, rawList: String) -> Unit,
    onRotateProxy: () -> Unit,
    onTestBatch: (rawList: String, startIdx: Int, count: Int, scopeMode: String) -> Unit
) {
    val pc = LocalPanelColors.current
    var enabled by remember(state.proxyConfig.enabled) { mutableStateOf(state.proxyConfig.enabled) }
    var splitEnabled by remember(state.proxyConfig.splitEnabled) { mutableStateOf(state.proxyConfig.splitEnabled) }
    var reloadNumText by remember(state.proxyConfig.reloadIdx) {
        mutableStateOf((state.proxyConfig.reloadIdx + 1).toString())
    }
    var rawList by remember { mutableStateOf(state.proxyConfig.rawList) }
    var testScopeKey by remember { mutableStateOf("top") }
    var scopeDropdownExpanded by remember { mutableStateOf(false) }
    var testCountText by remember { mutableStateOf("20") }

    LaunchedEffect(state.proxyConfig.rawList) {
        if (rawList.isBlank() && state.proxyConfig.rawList.isNotBlank()) {
            rawList = state.proxyConfig.rawList
        }
    }

    PanelSectionCard(borderColor = pc.emerald) {
        Text(
            text = "🌐 Proxy (Oxylabs) — auto rotate",
            color = pc.emeraldBright,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = "Har line: host:port:user:pass. Error/IP-block par agli proxy chalti hai. Username mein {rand} = har rotation par nayi session/IP.",
            color = pc.textMuted,
            fontSize = 11.sp,
            lineHeight = 14.sp
        )
        Spacer(Modifier.height(6.dp))

        PanelCheckboxRow(
            checked = enabled,
            onCheckedChange = { next ->
                enabled = next
                val rNum = (reloadNumText.toIntOrNull() ?: 1).coerceAtLeast(1)
                onSaveProxy(next, splitEnabled, rNum, rawList)
            },
            label = if (enabled) "Proxy ON — WebView traffic Oxylabs se ja raha hai" else "Proxy OFF (Direct connection)",
            labelColor = if (enabled) pc.emeraldBright else pc.textPrimary,
            testTag = "panel_proxy_enable_cb"
        )

        PanelCheckboxRow(
            checked = splitEnabled,
            onCheckedChange = { next ->
                splitEnabled = next
                val rNum = (reloadNumText.toIntOrNull() ?: 1).coerceAtLeast(1)
                onSaveProxy(enabled, next, rNum, rawList)
            },
            label = "Refresh IP alag / Booking IP alag (office open par nayi IP, restart par wapas refresh IP — {rand} wahan bhi)",
            labelColor = pc.emeraldBright,
            testTag = "panel_proxy_split_cb"
        )

        Spacer(Modifier.height(6.dp))
        Text(
            text = "Reload proxy # (list mein kaun si line, 1 = pehli):",
            color = pc.emeraldBright,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold
        )
        Spacer(Modifier.height(4.dp))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PanelDarkTextField(
                value = reloadNumText,
                onValueChange = { reloadNumText = it },
                numericOnly = true,
                placeholder = "1",
                modifier = Modifier.width(84.dp),
                testTag = "panel_proxy_reload_num"
            )
            Text(
                text = "— NIE page reload ke liye. Booking IP office-open par connect hoti hai, 5x use wali IPs reload/'too many requests' pool mein jati hain.",
                color = pc.emeraldBright.copy(alpha = 0.85f),
                fontSize = 10.sp,
                lineHeight = 13.sp,
                modifier = Modifier.weight(1f)
            )
        }

        Spacer(Modifier.height(8.dp))
        PanelDarkTextField(
            value = rawList,
            onValueChange = { rawList = it },
            singleLine = false,
            minLines = 5,
            maxLines = 7,
            monospace = true,
            placeholder = "ddc.oxylabs.io:8001:user:pass",
            modifier = Modifier.fillMaxWidth(),
            testTag = "panel_proxy_list_input"
        )

        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            PanelDarkButton(
                text = "💾 Save proxy",
                containerColor = pc.emeraldBg,
                borderColor = pc.emerald.copy(alpha = 0.7f),
                textColor = pc.emeraldBright,
                onClick = {
                    val rNum = (reloadNumText.toIntOrNull() ?: 1).coerceAtLeast(1)
                    onSaveProxy(enabled, splitEnabled, rNum, rawList)
                },
                modifier = Modifier.weight(1f),
                testTag = "panel_proxy_save_btn"
            )
            PanelDarkButton(
                text = "🔁 Rotate now",
                containerColor = pc.inputBg,
                borderColor = pc.amber.copy(alpha = 0.6f),
                onClick = onRotateProxy,
                modifier = Modifier.weight(1f),
                testTag = "panel_proxy_rotate_btn"
            )
        }

        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Box(modifier = Modifier.weight(1.45f)) {
                val scopeLabel = PROXY_TEST_SCOPES.firstOrNull { it.first == testScopeKey }?.second
                    ?: "Upar ki list (pehli N)"
                PanelPickerBox(
                    value = scopeLabel,
                    placeholder = "Scope",
                    onClick = { scopeDropdownExpanded = true },
                    testTag = "panel_proxy_scope_btn"
                )
                DropdownMenu(
                    expanded = scopeDropdownExpanded,
                    onDismissRequest = { scopeDropdownExpanded = false }
                ) {
                    PROXY_TEST_SCOPES.forEach { (key, label) ->
                        DropdownMenuItem(
                            text = { Text(label) },
                            onClick = {
                                testScopeKey = key
                                scopeDropdownExpanded = false
                            }
                        )
                    }
                }
            }
            PanelDarkTextField(
                value = testCountText,
                onValueChange = { testCountText = it },
                numericOnly = true,
                placeholder = "20",
                modifier = Modifier.width(60.dp),
                testTag = "panel_proxy_test_count"
            )
            PanelDarkButton(
                text = if (state.proxyTesting) "⏳..." else "🧪 Test",
                enabled = !state.proxyTesting,
                containerColor = pc.inputBg,
                borderColor = pc.cyan.copy(alpha = 0.7f),
                onClick = {
                    val count = (testCountText.toIntOrNull() ?: 20).coerceIn(1, 40)
                    onTestBatch(rawList, 0, count, testScopeKey)
                },
                modifier = Modifier.weight(1f),
                testTag = "panel_proxy_test_btn"
            )
        }

        Spacer(Modifier.height(4.dp))
        Text(
            text = "Test sirf tab chalta hai jab bot band ho (profile STOP). Har proxy test → exit IP check; khatam hone par asli proxy wapas lag jati hai.",
            color = pc.textDim,
            fontSize = 10.sp,
            lineHeight = 13.sp
        )

        if (state.proxyTesting) {
            Spacer(Modifier.height(6.dp))
            LinearProgressIndicator(
                color = pc.cyanBright,
                modifier = Modifier.fillMaxWidth()
            )
        }

        if (state.proxyTestResults.isNotEmpty()) {
            Spacer(Modifier.height(6.dp))
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(pc.inputBg)
                    .border(1.dp, pc.inputBorder, RoundedCornerShape(8.dp))
                    .padding(8.dp),
                verticalArrangement = Arrangement.spacedBy(3.dp)
            ) {
                state.proxyTestResults.forEach { res ->
                    val statusTxt = if (res.ok) {
                        "✅ #${res.index} ${res.hostPort} → ${res.exitIp} (ICP: ${if (res.portalOk) "OK" else "Blocked"}, ${res.latencyMs}ms)"
                    } else {
                        "❌ #${res.index} ${res.hostPort} → ${res.error}"
                    }
                    Text(
                        text = statusTxt,
                        color = if (res.ok) pc.emeraldBright else pc.red,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }
        }

        Spacer(Modifier.height(8.dp))
        val ps = state.proxyStatus
        val statusIcon = if (ps.enabled) "🟢 ON" else "⚪ OFF"
        val modeLabel = if (ps.mode == "book") "📅 BOOKING IP" else "🔁 REFRESH IP"
        val ledgerLine = if (ps.perIndexLedger.isNotEmpty()) "aaj: ${ps.perIndexLedger.joinToString(" ")}" else ""
        val fullStatus = buildString {
            append("$statusIcon · proxy ${ps.activeIndex1Based}/${ps.totalCount} · $modeLabel · ${ps.curLabel} · rotations: ${ps.rotations}")
            if (ledgerLine.isNotEmpty()) append(" · $ledgerLine")
            val reloadIpShown = ps.reloadVerifiedIp.ifBlank { ps.verifiedIp }
            if (reloadIpShown.isNotBlank()) {
                append(" · RELOAD IP: $reloadIpShown [${ps.reloadLabel}]")
            } else {
                append(" · RELOAD IP: [${ps.reloadLabel}]")
            }
            append(" · reload pool (5x used IPs): ${ps.pool}")
            if (ps.lastError.isNotBlank()) append(" · ❌ ${ps.lastError}")
        }
        Text(
            text = fullStatus,
            color = if (ps.enabled) pc.emeraldBright else pc.textMuted,
            fontSize = 11.sp,
            lineHeight = 15.sp,
            modifier = Modifier.testTag("panel_proxy_status_text")
        )
    }
}

@Composable
fun PopupMobileRelaySection(
    state: CitaUiState,
    onSaveRelay: (RelayConfigState) -> Unit,
    onTestRelayPing: (String, String) -> Unit,
    onScanLanRelay: (String) -> Unit,
    onResetMarks: () -> Unit
) {
    val pc = LocalPanelColors.current
    var relayRole by remember(state.relayConfig.role) { mutableStateOf(state.relayConfig.role) }
    var relayUrl by remember(state.relayConfig.url) { mutableStateOf(state.relayConfig.url) }
    var relayToken by remember(state.relayConfig.token) { mutableStateOf(state.relayConfig.token) }
    var autoConnect by remember(state.relayConfig.autoConnect) { mutableStateOf(state.relayConfig.autoConnect) }
    var localServer by remember(state.relayConfig.localServerEnabled) { mutableStateOf(state.relayConfig.localServerEnabled) }
    var roleMenuOpen by remember { mutableStateOf(false) }

    PanelSectionCard(borderColor = pc.violet) {
        Text(
            text = "📡 Mobile Relay (Termux) — R + W + M",
            color = pc.violetBright,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = "R = reload mobile (NIE page par refresh, office open dikhte hi W + M ko signal). W = waiter mobile (data bhar k ruka, signal par Aceptar). M = doosra waiter (W ke 8 profile copy, W START => ALAG NIE khud chalata hai). Data sirf W par bharo.",
            color = pc.textMuted,
            fontSize = 10.sp,
            lineHeight = 14.sp
        )
        Spacer(Modifier.height(8.dp))

        Box(modifier = Modifier.fillMaxWidth()) {
            val currentRoleObj = RelayRole.entries.firstOrNull { it.wire == relayRole } ?: RelayRole.NONE
            PanelPickerBox(
                value = currentRoleObj.displayLabel,
                placeholder = "Select Role",
                onClick = { roleMenuOpen = true },
                testTag = "panel_relay_role_picker"
            )
            DropdownMenu(
                expanded = roleMenuOpen,
                onDismissRequest = { roleMenuOpen = false }
            ) {
                RelayRole.entries.forEach { roleItem ->
                    DropdownMenuItem(
                        text = { Text(roleItem.displayLabel) },
                        onClick = {
                            relayRole = roleItem.wire
                            roleMenuOpen = false
                            val nextEnabled = roleItem.wire.isNotEmpty()
                            onSaveRelay(
                                state.relayConfig.copy(
                                    enabled = nextEnabled,
                                    role = roleItem.wire,
                                    url = relayUrl.trim(),
                                    token = relayToken.trim(),
                                    autoConnect = autoConnect,
                                    localServerEnabled = localServer
                                )
                            )
                        }
                    )
                }
            }
        }

        if (relayRole == "R") {
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Built-in Relay Server (Port 8787)", color = pc.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    val urls = state.relayStatus.serverLanUrls.joinToString(" | ")
                    Text(
                        text = if (state.relayStatus.serverRunning && urls.isNotEmpty()) "LAN: $urls" else "Direct Android HTTP server (no Termux needed)",
                        color = if (state.relayStatus.serverRunning) pc.emeraldBright else pc.textDim,
                        fontSize = 10.sp
                    )
                }
                Switch(
                    checked = localServer,
                    onCheckedChange = { localServer = it },
                    colors = SwitchDefaults.colors(checkedThumbColor = pc.violetBright)
                )
            }
        }

        Spacer(Modifier.height(6.dp))
        PanelDarkTextField(
            value = relayUrl,
            onValueChange = { relayUrl = it },
            placeholder = "https://...trycloudflare.com or http://192.168.x.x:8787",
            testTag = "panel_relay_url_input"
        )
        Spacer(Modifier.height(6.dp))
        PanelDarkTextField(
            value = relayToken,
            onValueChange = { relayToken = it },
            placeholder = "Secret token (Auto-Connect)",
            testTag = "panel_relay_token_input"
        )

        Spacer(Modifier.height(6.dp))
        PanelCheckboxRow(
            checked = autoConnect,
            onCheckedChange = { autoConnect = it },
            label = "🔁 Auto-connect (hamesha juda — Wi-Fi ya internet, URL khud)",
            labelColor = pc.emeraldBright,
            testTag = "panel_relay_autoconnect_cb"
        )

        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            PanelDarkButton(
                text = "💾 Save relay",
                containerColor = pc.violetBg,
                borderColor = pc.violet.copy(alpha = 0.7f),
                textColor = pc.violetBright,
                onClick = {
                    onSaveRelay(
                        state.relayConfig.copy(
                            enabled = relayRole.isNotEmpty(),
                            role = relayRole,
                            url = relayUrl.trim(),
                            token = relayToken.trim(),
                            autoConnect = autoConnect,
                            localServerEnabled = localServer
                        )
                    )
                },
                modifier = Modifier.weight(1f),
                testTag = "panel_relay_save_btn"
            )
            PanelDarkButton(
                text = "🔌 Test",
                onClick = { onTestRelayPing(relayUrl, relayToken) },
                modifier = Modifier.weight(0.85f),
                testTag = "panel_relay_test_btn"
            )
            PanelDarkButton(
                text = "🔍 Relay dhoondo",
                borderColor = pc.cyan.copy(alpha = 0.6f),
                onClick = { onScanLanRelay(relayToken) },
                modifier = Modifier.weight(1.1f),
                testTag = "panel_relay_find_btn"
            )
        }

        Spacer(Modifier.height(8.dp))
        val rl = state.relayStatus
        if (rl.mSyncSummary.isNotBlank()) {
            Text(
                text = "📤 M ko data: ${rl.mSyncSummary}",
                color = pc.emeraldBright,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
        if (rl.mActiveNie.isNotBlank()) {
            Text(
                text = "▶ M abhi NIE ${rl.mActiveNie} chala raha hai",
                color = pc.cyanBright,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
        val statusText = when {
            rl.text.isNotBlank() -> rl.text
            !state.relayConfig.enabled || relayRole.isEmpty() -> "Relay OFF (stand-alone mode)"
            else -> "Waiting for connection..."
        }
        Text(
            text = statusText,
            color = when (rl.state) {
                "ok" -> pc.emeraldBright
                "err" -> pc.red
                "connecting" -> pc.amberBright
                else -> pc.textMuted
            },
            fontSize = 11.sp,
            lineHeight = 14.sp,
            modifier = Modifier.testTag("panel_relay_status_text")
        )
        if (rl.autoConnectNote.isNotBlank()) {
            Text(
                text = rl.autoConnectNote,
                color = pc.violetBright,
                fontSize = 10.sp
            )
        }

        Spacer(Modifier.height(6.dp))
        val marksFormatted = state.relayMarks.marks.joinToString(" ") { ":${it.toString().padStart(2, '0')}" }
        val learnMode = if (state.relayMarks.log.isEmpty()) "default — seekha nahi" else "learned (${state.relayMarks.log.size})"
        Text(
            text = "R reload seconds (${state.relayMarks.marks.size}): $marksFormatted · $learnMode",
            color = pc.textMuted,
            fontSize = 11.sp,
            lineHeight = 14.sp
        )

        Spacer(Modifier.height(6.dp))
        PanelDarkButton(
            text = "♻ R ke reload seconds default par (seekha hua saaf)",
            onClick = onResetMarks,
            modifier = Modifier.fillMaxWidth(),
            testTag = "panel_reset_rmarks_btn"
        )

        Spacer(Modifier.height(6.dp))
        val latestCert = state.certFixLogs.firstOrNull()
        val certLine = if (latestCert == null) {
            "🔒 Laal page (cert error): abhi tak koi nahi aaya"
        } else {
            val tm = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date(latestCert.at))
            "🔒 Laal page (cert error): $tm · ${latestCert.reason} (${if (latestCert.recovered) "OK" else "Blocked"})"
        }
        Text(
            text = certLine,
            color = if (latestCert == null) pc.amberBright else pc.red,
            fontSize = 11.sp
        )
    }
}

@Composable
fun PopupTelegramAndToolsSection(
    state: CitaUiState,
    onUpdateGlobalSettings: ((GlobalSettings) -> GlobalSettings) -> Unit,
    onTestTelegram: () -> Unit,
    onResetDoneNies: () -> Unit,
    onTestScreenshot: () -> Unit,
    onReloadNow: () -> Unit
) {
    val pc = LocalPanelColors.current
    var tgToken by remember(state.globalSettings.tgToken) { mutableStateOf(state.globalSettings.tgToken) }
    var tgChatId by remember(state.globalSettings.tgChatId) { mutableStateOf(state.globalSettings.tgChatId) }
    var pktInput by remember(state.globalSettings.pktReloadSeconds) { mutableStateOf(state.globalSettings.pktReloadSeconds) }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // Telegram Card
        PanelSectionCard(borderColor = pc.cyan) {
            Text(
                text = "📩 Telegram — booking details",
                color = pc.cyanBright,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = "Cita confirm / already-booked hote hi details Telegram bot par jati hain. Bot ko Telegram par 1 dafa /start bhejo; Chat ID khali ho to bot khud dhoond leta hai.",
                color = pc.textMuted,
                fontSize = 11.sp,
                lineHeight = 14.sp
            )
            Spacer(Modifier.height(6.dp))

            PanelCheckboxRow(
                checked = state.globalSettings.tgEnabled,
                onCheckedChange = { checked -> onUpdateGlobalSettings { it.copy(tgEnabled = checked) } },
                label = "Telegram ON (details + screenshot bhejta hai)",
                labelColor = pc.cyanBright,
                testTag = "panel_tg_enable_cb"
            )
            Spacer(Modifier.height(6.dp))
            PanelDarkTextField(
                value = tgToken,
                onValueChange = { tgToken = it },
                placeholder = "Telegram Bot Token",
                testTag = "panel_tg_token_input"
            )
            Spacer(Modifier.height(6.dp))
            PanelDarkTextField(
                value = tgChatId,
                onValueChange = { tgChatId = it },
                placeholder = "Telegram Chat ID",
                testTag = "panel_tg_chat_input"
            )
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                PanelDarkButton(
                    text = "💾 Save",
                    borderColor = pc.cyan.copy(alpha = 0.7f),
                    onClick = {
                        onUpdateGlobalSettings {
                            it.copy(tgToken = tgToken.trim(), tgChatId = tgChatId.trim())
                        }
                    },
                    modifier = Modifier.weight(1f),
                    testTag = "panel_tg_save_btn"
                )
                PanelDarkButton(
                    text = "📩 Test message",
                    borderColor = pc.amber.copy(alpha = 0.7f),
                    onClick = onTestTelegram,
                    modifier = Modifier.weight(1f),
                    testTag = "panel_tg_test_btn"
                )
            }
            Spacer(Modifier.height(6.dp))
            PanelDarkButton(
                text = "♻ Done-NIE list reset (booked profiles dobara use hon)",
                onClick = onResetDoneNies,
                modifier = Modifier.fillMaxWidth(),
                testTag = "panel_reset_done_nies_btn"
            )
        }

        // Test Screenshot Full-width button
        PanelDarkButton(
            text = "📸 Test Screenshot (Downloads mein save)",
            containerColor = pc.emeraldBg,
            borderColor = pc.emerald.copy(alpha = 0.75f),
            textColor = pc.emeraldBright,
            onClick = onTestScreenshot,
            modifier = Modifier.fillMaxWidth(),
            testTag = "panel_test_shot_btn"
        )

        // PKT Reload Seconds Card
        PanelSectionCard(borderColor = pc.blueAccent) {
            Text(
                text = "⏱ PKT Reload Seconds",
                color = pc.blueAccent,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = "Jin seconds pe reload ho (comma separated, 0–59)",
                color = pc.textMuted,
                fontSize = 11.sp
            )
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                PanelDarkTextField(
                    value = pktInput,
                    onValueChange = { pktInput = it },
                    monospace = true,
                    placeholder = SpainCatalog.DEFAULT_PKT_SECONDS,
                    modifier = Modifier.weight(1f),
                    testTag = "panel_pkt_input"
                )
                PanelDarkButton(
                    text = "💾 Save",
                    containerColor = pc.blueAccent,
                    borderColor = pc.blueAccent,
                    textColor = Color.White,
                    onClick = {
                        val clean = pktInput.split(",")
                            .mapNotNull { it.trim().toIntOrNull() }
                            .filter { it in 0..59 }
                            .distinct()
                            .sorted()
                            .joinToString(",")
                        if (clean.isNotEmpty()) {
                            pktInput = clean
                            onUpdateGlobalSettings { it.copy(pktReloadSeconds = clean) }
                        }
                    },
                    testTag = "panel_pkt_save_btn"
                )
                PanelDarkButton(
                    text = "↺",
                    onClick = {
                        pktInput = SpainCatalog.DEFAULT_PKT_SECONDS
                        onUpdateGlobalSettings { it.copy(pktReloadSeconds = SpainCatalog.DEFAULT_PKT_SECONDS) }
                    },
                    testTag = "panel_pkt_reset_btn"
                )
            }
            Spacer(Modifier.height(6.dp))
            Text(
                text = "Active: [${state.globalSettings.pktReloadSeconds}]",
                color = pc.cyanBright,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
        }

        // Step7 Oficina Auto Reload Card
        PanelSectionCard(borderColor = pc.violet) {
            Text(
                text = "🏢 Step7 Oficina — Auto Reload",
                color = pc.violetBright,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = "ON = khud reload karke prefer oficina dhoondega. OFF = khud reload nahi karega, \"Reload Now\" se manually reload karo — prefer oficina select + continue phir bhi automatic.",
                color = pc.textMuted,
                fontSize = 11.sp,
                lineHeight = 14.sp
            )
            Spacer(Modifier.height(8.dp))
            val ofAuto = state.globalSettings.ofAutoReloadEnabled
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                PanelDarkButton(
                    text = if (ofAuto) "✅ AUTO RELOAD: ON" else "⏸ AUTO RELOAD: OFF",
                    containerColor = if (ofAuto) pc.emerald else pc.amber,
                    borderColor = Color.Transparent,
                    textColor = Color.White,
                    onClick = { onUpdateGlobalSettings { it.copy(ofAutoReloadEnabled = !ofAuto) } },
                    modifier = Modifier.weight(1.45f),
                    testTag = "panel_of_autoreload_btn"
                )
                PanelDarkButton(
                    text = "🔄 Reload Now",
                    containerColor = pc.violet,
                    borderColor = pc.violetBright.copy(alpha = 0.6f),
                    textColor = Color.White,
                    onClick = onReloadNow,
                    modifier = Modifier.weight(1f),
                    testTag = "panel_of_reload_now_btn"
                )
            }
            Spacer(Modifier.height(6.dp))
            Text(
                text = if (ofAuto) "Bot khud reload karke prefer oficina dhoondega (jaisa pehle tha)." else "Auto reload band — manual 'Reload Now' se page reload karein.",
                color = if (ofAuto) pc.violetBright else pc.amberBright,
                fontSize = 11.sp
            )
        }

        // Verificar Cita Auto-Confirmar Card
        PanelSectionCard(borderColor = pc.emerald) {
            Text(
                text = "✅ Verificar Cita — Auto-Confirmar",
                color = pc.emeraldBright,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = "Checkbox \"Estoy conforme...\" hamesha khud tick hota hai, aur \"CITA CONFIRMADA\" page aate hi screenshot + \"Cita Booked\" notification hamesha jayega (chahe manually click karein ya auto). ON = CONFIRMAR button bhi khud click hoga. OFF = sirf checkbox tick hoga, CONFIRMAR aap khud dabayen.",
                color = pc.textMuted,
                fontSize = 11.sp,
                lineHeight = 14.sp
            )
            Spacer(Modifier.height(8.dp))
            val autoConfirm = state.globalSettings.autoConfirmCitaEnabled
            PanelDarkButton(
                text = if (autoConfirm) "✅ AUTO-CONFIRMAR: ON" else "⏸ AUTO-CONFIRMAR: OFF",
                containerColor = if (autoConfirm) pc.emerald else pc.amber,
                borderColor = Color.Transparent,
                textColor = Color.White,
                onClick = { onUpdateGlobalSettings { it.copy(autoConfirmCitaEnabled = !autoConfirm) } },
                modifier = Modifier.fillMaxWidth(),
                testTag = "panel_auto_confirm_btn"
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = if (autoConfirm) "Bot checkbox tick + CONFIRMAR khud click karega. Confirm hote hi screenshot + notification hamesha jayega."
                else "Bot sirf checkbox tick karega; aap CONFIRMAR dabayen.",
                color = if (autoConfirm) pc.emeraldBright else pc.amberBright,
                fontSize = 11.sp
            )
        }

        // Time Preference Slot Time Filter Card
        PanelSectionCard(borderColor = pc.amber) {
            Text(
                text = "⏰ Time Preference — Slot Time Filter",
                color = pc.amberBright,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = "Jo bhi ON karo, bot sirf uss window ke andar wali date/LIBRE time hi pick karega. Koi ON na ho to bot kisi bhi time ko pick kar lega (jaisa pehle tha).",
                color = pc.textMuted,
                fontSize = 11.sp,
                lineHeight = 14.sp
            )
            Spacer(Modifier.height(8.dp))
            TimeSlotToggleButton(
                checked = state.globalSettings.timeMorningEnabled,
                label = "MORNING (06:00 – 11:50)",
                onClick = { onUpdateGlobalSettings { it.copy(timeMorningEnabled = !it.timeMorningEnabled) } },
                testTag = "panel_time_morning_btn"
            )
            Spacer(Modifier.height(6.dp))
            TimeSlotToggleButton(
                checked = state.globalSettings.timeEveningEnabled,
                label = "EVENING (12:30 – 16:00)",
                onClick = { onUpdateGlobalSettings { it.copy(timeEveningEnabled = !it.timeEveningEnabled) } },
                testTag = "panel_time_evening_btn"
            )
            Spacer(Modifier.height(6.dp))
            TimeSlotToggleButton(
                checked = state.globalSettings.timeNightEnabled,
                label = "NIGHT (17:00 – 20:00)",
                onClick = { onUpdateGlobalSettings { it.copy(timeNightEnabled = !it.timeNightEnabled) } },
                testTag = "panel_time_night_btn"
            )
            Spacer(Modifier.height(6.dp))
            val activeList = buildList {
                if (state.globalSettings.timeMorningEnabled) add("Morning")
                if (state.globalSettings.timeEveningEnabled) add("Evening")
                if (state.globalSettings.timeNightEnabled) add("Night")
            }
            Text(
                text = if (activeList.isEmpty()) "Koi window ON nahi — bot kisi bhi time ki date/LIBRE pick kar sakta hai."
                else "Active windows: ${activeList.joinToString(", ")}",
                color = if (activeList.isEmpty()) pc.amberBright else pc.emeraldBright,
                fontSize = 11.sp
            )
        }
    }
}

@Composable
private fun TimeSlotToggleButton(
    checked: Boolean,
    label: String,
    onClick: () -> Unit,
    testTag: String
) {
    val pc = LocalPanelColors.current
    val bg = if (checked) pc.emeraldBg else pc.inputBg
    val border = if (checked) pc.emerald else pc.inputBorder
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(bg)
            .border(1.dp, border, RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp)
            .testTag(testTag),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = "${if (checked) "✅" else "⬜"} $label: ${if (checked) "ON" else "OFF"}",
            color = if (checked) pc.emeraldBright else pc.textPrimary,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}
