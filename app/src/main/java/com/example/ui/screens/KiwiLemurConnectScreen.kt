package com.example.ui.screens

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Extension
import androidx.compose.material.icons.filled.Hub
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.domain.model.LogLevel
import com.example.domain.model.RelayConfigState
import com.example.domain.model.RelayRole
import com.example.ui.CitaBotViewModel
import com.example.ui.CitaUiState

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun KiwiLemurConnectScreen(
    state: CitaUiState,
    onToggleLocalServer: (Boolean) -> Unit,
    onSaveRelay: (RelayConfigState) -> Unit,
    onSyncToRelay: () -> Unit,
    onSendRelaySignal: (String) -> Unit,
    onTestPing: (String, String) -> Unit,
    onShowNotice: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current

    val kiwiInstalled = remember(context) { isPackageInstalled(context, CitaBotViewModel.KIWI_PACKAGE) }
    val lemurInstalled = remember(context) { isPackageInstalled(context, CitaBotViewModel.LEMUR_PACKAGE) }

    val localRelayUrl = "http://127.0.0.1:${state.relayConfig.localServerPort}"
    val lanUrl = state.relayStatus.serverLanUrls.firstOrNull().orEmpty()
    val effectiveToken = state.relayConfig.token

    fun copyText(label: String, value: String) {
        clipboard.setText(AnnotatedString(value))
        onShowNotice("$label copied: $value")
    }

    fun launchBrowserUrl(pkg: String, browserName: String) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(CitaBotViewModel.ICP_HOME_URL)).apply {
            setPackage(pkg)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val ok = runCatching { context.startActivity(intent) }.isSuccess
        if (!ok) {
            openStoreFallback(context, pkg, browserName, onShowNotice)
        }
    }

    fun launchBrowserExtensions(pkg: String, extUrl: String, browserName: String) {
        clipboard.setText(AnnotatedString(extUrl))
        val launch = context.packageManager.getLaunchIntentForPackage(pkg)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (launch != null) {
            runCatching { context.startActivity(launch) }
            onShowNotice("Copied $extUrl — paste it in $browserName address bar")
        } else {
            openStoreFallback(context, pkg, browserName, onShowNotice)
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Column(
            modifier = Modifier.widthIn(max = 600.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // 1. Built-in Zero-Termux Relay Server Hero Card
            ElevatedCard(
                colors = CardDefaults.elevatedCardColors(
                    containerColor = if (state.relayStatus.serverRunning) {
                        MaterialTheme.colorScheme.tertiaryContainer
                    } else {
                        MaterialTheme.colorScheme.surfaceVariant
                    }
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.Hub, contentDescription = null)
                            Spacer(Modifier.width(8.dp))
                            Column {
                                Text(
                                    text = "Android Relay Server (No Termux)",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = if (state.relayStatus.serverRunning) {
                                        "Running in background (Port ${state.relayConfig.localServerPort})"
                                    } else {
                                        "Local server stopped"
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                        Switch(
                            checked = state.relayConfig.localServerEnabled,
                            onCheckedChange = onToggleLocalServer,
                            modifier = Modifier.testTag("kiwi_relay_server_switch")
                        )
                    }

                    Spacer(Modifier.height(10.dp))
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.25f))
                    Spacer(Modifier.height(8.dp))

                    RelayCopyRow(
                        label = "Same Device URL (Kiwi / Lemur)",
                        value = localRelayUrl,
                        onCopy = { copyText("Local URL", localRelayUrl) },
                        testTag = "copy_local_relay_url_btn"
                    )
                    if (lanUrl.isNotBlank()) {
                        Spacer(Modifier.height(6.dp))
                        RelayCopyRow(
                            label = "Other Devices URL (Wi-Fi / LAN)",
                            value = lanUrl,
                            onCopy = { copyText("LAN URL", lanUrl) },
                            testTag = "copy_lan_relay_url_btn"
                        )
                    }
                    if (effectiveToken.isNotBlank()) {
                        Spacer(Modifier.height(6.dp))
                        RelayCopyRow(
                            label = "Secret Token (X-Token)",
                            value = effectiveToken,
                            onCopy = { copyText("Token", effectiveToken) },
                            testTag = "copy_relay_token_btn"
                        )
                    }
                }
            }

            // 2. Kiwi Browser & Lemur Browser Cards
            BrowserBridgeCard(
                name = "Kiwi Browser",
                packageName = CitaBotViewModel.KIWI_PACKAGE,
                installed = kiwiInstalled,
                extensionScheme = "kiwi://extensions",
                onOpenIcp = { launchBrowserUrl(CitaBotViewModel.KIWI_PACKAGE, "Kiwi Browser") },
                onOpenExtensions = { launchBrowserExtensions(CitaBotViewModel.KIWI_PACKAGE, "kiwi://extensions", "Kiwi Browser") },
                openIcpTag = "open_kiwi_icp_btn",
                openExtTag = "open_kiwi_ext_btn"
            )

            BrowserBridgeCard(
                name = "Lemur Browser",
                packageName = CitaBotViewModel.LEMUR_PACKAGE,
                installed = lemurInstalled,
                extensionScheme = "lemur://extensions",
                onOpenIcp = { launchBrowserUrl(CitaBotViewModel.LEMUR_PACKAGE, "Lemur Browser") },
                onOpenExtensions = { launchBrowserExtensions(CitaBotViewModel.LEMUR_PACKAGE, "lemur://extensions", "Lemur Browser") },
                openIcpTag = "open_lemur_icp_btn",
                openExtTag = "open_lemur_ext_btn"
            )

            // 3. R / W / M Relay Role & Live Sync Controls
            Card(
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.45f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        text = "R / W / M Relay Extension Control",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = state.relayStatus.text.ifBlank { "Connect the CitaBot1 extension in Kiwi or Lemur using the Relay URL above." },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(8.dp))

                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        RelayRole.entries.forEach { role ->
                            FilterChip(
                                selected = state.relayConfig.role == role.wire,
                                onClick = {
                                    onSaveRelay(
                                        state.relayConfig.copy(
                                            enabled = role.wire.isNotEmpty(),
                                            role = role.wire
                                        )
                                    )
                                },
                                label = { Text(if (role.wire.isEmpty()) "Host Only" else role.displayLabel) },
                                modifier = Modifier.testTag("kiwi_role_${role.wire.lowercase().ifEmpty { "host" }}")
                            )
                        }
                    }

                    Spacer(Modifier.height(10.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = onSyncToRelay,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("sync_to_relay_btn")
                        ) {
                            Icon(Icons.Default.Sync, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text("Sync Profiles + Proxy")
                        }
                        OutlinedButton(
                            onClick = {
                                val target = state.relayConfig.url.ifBlank { localRelayUrl }
                                onTestPing(target, effectiveToken)
                            },
                            modifier = Modifier.testTag("kiwi_ping_relay_btn")
                        ) {
                            Text("Ping")
                        }
                    }

                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = { onSendRelaySignal("START") },
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.tertiary),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("relay_send_start_btn")
                        ) {
                            Icon(Icons.Default.PlayArrow, contentDescription = null)
                            Spacer(Modifier.width(4.dp))
                            Text("Send START")
                        }
                        Button(
                            onClick = { onSendRelaySignal("STOP") },
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                            modifier = Modifier
                                .weight(1f)
                                .testTag("relay_send_stop_btn")
                        ) {
                            Icon(Icons.Default.Stop, contentDescription = null)
                            Spacer(Modifier.width(4.dp))
                            Text("Send STOP")
                        }
                    }

                    Spacer(Modifier.height(12.dp))
                    Text(
                        text = "Connected Extensions / Devices (${state.relayStatus.connectedPeers.size})",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(Modifier.height(6.dp))
                    if (state.relayStatus.connectedPeers.isEmpty()) {
                        Text(
                            text = "No extension connected yet — open CitaBot1 extension in Kiwi or Lemur, enable Relay, and paste $localRelayUrl",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            state.relayStatus.connectedPeers.forEach { peer ->
                                val ageSec = ((System.currentTimeMillis() - peer.lastSeenAt) / 1000L).coerceAtLeast(0)
                                AssistChip(
                                    onClick = {},
                                    label = { Text("🟢 ${peer.role} · ${peer.clientIp} (${ageSec}s)") }
                                )
                            }
                        }
                    }
                }
            }

            // 4. Live R/W/M Activity Stream
            Card(
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.45f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        text = "Live Relay Event Feed (R / W / M)",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(6.dp))
                    if (state.logs.isEmpty()) {
                        Text(
                            text = "No events yet. W_FULL, START, STOP, R_OPEN, R_MARKS, M_ACTIVE, and CITA_OK will appear here in real time.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            state.logs.take(15).forEach { entry ->
                                Text(
                                    text = "[${entry.tag}] ${entry.message}",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = when (entry.level) {
                                        LogLevel.SUCCESS -> MaterialTheme.colorScheme.tertiary
                                        LogLevel.ERROR -> MaterialTheme.colorScheme.error
                                        LogLevel.WARN -> MaterialTheme.colorScheme.secondary
                                        LogLevel.INFO -> MaterialTheme.colorScheme.onSurfaceVariant
                                    }
                                )
                            }
                        }
                    }
                }
            }

            // 5. Setup Steps Card
            Card(
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = "How to connect Kiwi / Lemur with R·W·M Relay",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "1. Turn ON the Android Relay Server above (port 8787) — no Termux required.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        text = "2. Open the CitaBot1 extension in Kiwi Browser or Lemur Browser, enable Relay, select R, W, or M, and paste $localRelayUrl (or the Wi-Fi LAN URL on your other phones).",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text(
                        text = "3. Tap 'Open ICP' above to launch the appointment site in Kiwi or Lemur and control everything over R/W/M Relay.",
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }

            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
private fun RelayCopyRow(
    label: String,
    value: String,
    onCopy: () -> Unit,
    testTag: String
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = value,
                style = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace),
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        IconButton(onClick = onCopy, modifier = Modifier.testTag(testTag)) {
            Icon(Icons.Default.ContentCopy, contentDescription = "Copy $label")
        }
    }
}

@Composable
private fun BrowserBridgeCard(
    name: String,
    packageName: String,
    installed: Boolean,
    extensionScheme: String,
    onOpenIcp: () -> Unit,
    onOpenExtensions: () -> Unit,
    openIcpTag: String,
    openExtTag: String
) {
    Card(
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.45f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Public, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Column {
                        Text(name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(
                            text = packageName,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
                Surface(
                    shape = MaterialTheme.shapes.small,
                    color = if (installed) MaterialTheme.colorScheme.tertiaryContainer else MaterialTheme.colorScheme.secondaryContainer
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = if (installed) Icons.Default.CheckCircle else Icons.Default.Warning,
                            contentDescription = null,
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (installed) "Installed" else "Not installed",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }

            Spacer(Modifier.height(10.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(
                    onClick = onOpenIcp,
                    modifier = Modifier
                        .weight(1f)
                        .testTag(openIcpTag)
                ) {
                    Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(if (installed) "Open ICP" else "Install")
                }
                OutlinedButton(
                    onClick = onOpenExtensions,
                    modifier = Modifier
                        .weight(1f)
                        .testTag(openExtTag)
                ) {
                    Icon(Icons.Default.Extension, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Extensions")
                }
            }
            Spacer(Modifier.height(4.dp))
            Text(
                text = "Extensions page: $extensionScheme (copied to clipboard on tap)",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

private fun isPackageInstalled(context: Context, pkg: String): Boolean = runCatching {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        context.packageManager.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
    } else {
        @Suppress("DEPRECATION")
        context.packageManager.getPackageInfo(pkg, 0)
    }
    true
}.getOrDefault(false)

private fun openStoreFallback(
    context: Context,
    pkg: String,
    browserName: String,
    onShowNotice: (String) -> Unit
) {
    val market = Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$pkg")).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    val ok = runCatching { context.startActivity(market) }.isSuccess
    if (!ok) {
        onShowNotice("$browserName ($pkg) is not installed on this device")
    } else {
        onShowNotice("$browserName not found — opening store page")
    }
}
