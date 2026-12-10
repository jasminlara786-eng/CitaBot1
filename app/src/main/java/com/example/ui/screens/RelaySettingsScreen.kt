package com.example.ui.screens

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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CloudSync
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.domain.catalog.SpainCatalog
import com.example.domain.model.AppThemeMode
import com.example.domain.model.GlobalSettings
import com.example.domain.model.RelayConfigState
import com.example.domain.model.RelayRole
import com.example.ui.CitaUiState

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RelaySettingsScreen(
    state: CitaUiState,
    onSaveRelay: (RelayConfigState) -> Unit,
    onTestRelayPing: (String, String) -> Unit,
    onScanLanRelay: (String) -> Unit,
    onDiscoverNtfy: (String) -> Unit,
    onResetMarks: () -> Unit,
    onUpdateGlobalSettings: ((GlobalSettings) -> GlobalSettings) -> Unit,
    onOpenKiwiLemur: () -> Unit,
    onTestTelegram: () -> Unit,
    onResetDoneNies: () -> Unit,
    modifier: Modifier = Modifier
) {
    var relayEnabled by remember(state.relayConfig.enabled) { mutableStateOf(state.relayConfig.enabled) }
    var relayRole by remember(state.relayConfig.role) { mutableStateOf(state.relayConfig.role) }
    var relayUrl by remember(state.relayConfig.url) { mutableStateOf(state.relayConfig.url) }
    var relayToken by remember(state.relayConfig.token) { mutableStateOf(state.relayConfig.token) }
    var autoConnect by remember(state.relayConfig.autoConnect) { mutableStateOf(state.relayConfig.autoConnect) }
    var localServer by remember(state.relayConfig.localServerEnabled) { mutableStateOf(state.relayConfig.localServerEnabled) }

    var pktInput by remember(state.globalSettings.pktReloadSeconds) { mutableStateOf(state.globalSettings.pktReloadSeconds) }
    var tgToken by remember(state.globalSettings.tgToken) { mutableStateOf(state.globalSettings.tgToken) }
    var tgChatId by remember(state.globalSettings.tgChatId) { mutableStateOf(state.globalSettings.tgChatId) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Column(modifier = Modifier.widthIn(max = 600.dp)) {
            // 1. Relay Status & 3-Mobile Sync Card
            ElevatedCard(
                colors = CardDefaults.elevatedCardColors(
                    containerColor = when (state.relayStatus.state) {
                        "ok" -> MaterialTheme.colorScheme.tertiaryContainer
                        "err" -> MaterialTheme.colorScheme.errorContainer
                        else -> MaterialTheme.colorScheme.surfaceVariant
                    }
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.CloudSync, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("3-Mobile Relay (R / W / M)", style = MaterialTheme.typography.titleMedium)
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(state.relayStatus.text.ifBlank { "Disconnected" }, style = MaterialTheme.typography.bodyMedium)
                    if (state.relayStatus.serverRunning && state.relayStatus.serverLanUrls.isNotEmpty()) {
                        Text(
                            text = "Local Relay Server active: ${state.relayStatus.serverLanUrls.joinToString(" | ")}",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }

            Spacer(Modifier.height(10.dp))

            Card(
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Enable Multi-Device Relay", style = MaterialTheme.typography.titleMedium)
                        Switch(
                            checked = relayEnabled,
                            onCheckedChange = { relayEnabled = it },
                            modifier = Modifier.testTag("relay_enable_switch")
                        )
                    }

                    Spacer(Modifier.height(8.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        RelayRole.entries.forEach { r ->
                            FilterChip(
                                selected = relayRole == r.wire,
                                onClick = { relayRole = r.wire },
                                label = { Text(r.displayLabel) },
                                modifier = Modifier.testTag("relay_role_${r.wire.lowercase().ifEmpty { "none" }}")
                            )
                        }
                    }

                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Built-in Relay Server (Port 8787)", style = MaterialTheme.typography.titleMedium)
                            Text("Hosts the Relay directly on this Android device without Termux for Kiwi and Lemur", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Switch(
                            checked = localServer,
                            onCheckedChange = { localServer = it },
                            modifier = Modifier.testTag("relay_local_server_switch")
                        )
                    }

                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = relayUrl,
                        onValueChange = { relayUrl = it },
                        label = { Text("Relay Server URL") },
                        placeholder = { Text("http://192.168.1.50:8787 or tunnel URL") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("relay_url_input")
                    )

                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = relayToken,
                        onValueChange = { relayToken = it },
                        label = { Text("Secret Relay Token (Auto-Connect)") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("relay_token_input")
                    )

                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Auto-Connect (ntfy.sh)", style = MaterialTheme.typography.bodyLarge)
                        Switch(
                            checked = autoConnect,
                            onCheckedChange = { autoConnect = it },
                            modifier = Modifier.testTag("relay_autoconnect_switch")
                        )
                    }

                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                onSaveRelay(
                                    state.relayConfig.copy(
                                        enabled = relayEnabled,
                                        role = relayRole,
                                        url = relayUrl.trim(),
                                        token = relayToken.trim(),
                                        autoConnect = autoConnect,
                                        localServerEnabled = localServer
                                    )
                                )
                            },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("relay_save_btn")
                        ) {
                            Icon(Icons.Default.Save, null)
                            Spacer(Modifier.width(4.dp))
                            Text("Save")
                        }
                        OutlinedButton(
                            onClick = { onTestRelayPing(relayUrl, relayToken) },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("relay_ping_btn")
                        ) {
                            Text("Test Ping")
                        }
                    }

                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { onScanLanRelay(relayToken) },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("relay_scan_btn")
                        ) {
                            Icon(Icons.Default.Search, null)
                            Spacer(Modifier.width(4.dp))
                            Text("Scan LAN")
                        }
                        OutlinedButton(
                            onClick = { onDiscoverNtfy(relayToken) },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("relay_ntfy_btn")
                        ) {
                            Icon(Icons.Default.AutoAwesome, null)
                            Spacer(Modifier.width(4.dp))
                            Text("Auto-Connect")
                        }
                    }

                    Spacer(Modifier.height(12.dp))
                    Text("Learned R-Marks Reload Seconds:", style = MaterialTheme.typography.labelLarge)
                    Spacer(Modifier.height(4.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        state.relayMarks.marks.forEach { sec ->
                            AssistChip(
                                onClick = {},
                                label = { Text(":${sec.toString().padStart(2, '0')}") }
                            )
                        }
                    }
                    TextButtonRow(
                        label = "Reset reload seconds to default",
                        onClick = onResetMarks,
                        testTag = "reset_rmarks_btn"
                    )
                }
            }

            Spacer(Modifier.height(12.dp))

            // 2. Global Automation Settings
            Card(
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Settings, null)
                        Spacer(Modifier.width(8.dp))
                        Text("Global Bot Settings", style = MaterialTheme.typography.titleMedium)
                    }

                    Spacer(Modifier.height(10.dp))
                    Text("App Theme (Dark / Light / System)", style = MaterialTheme.typography.labelLarge)
                    Spacer(Modifier.height(6.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        AppThemeMode.entries.forEach { mode ->
                            FilterChip(
                                selected = state.globalSettings.themeMode == mode.wire,
                                onClick = {
                                    onUpdateGlobalSettings { it.copy(themeMode = mode.wire) }
                                },
                                label = { Text(mode.label) },
                                modifier = Modifier.testTag("theme_mode_${mode.wire.lowercase()}")
                            )
                        }
                    }

                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = pktInput,
                        onValueChange = { pktInput = it },
                        label = { Text("Reload seconds (0-59, comma separated)") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("pkt_seconds_input")
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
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
                            modifier = Modifier
                                .weight(1f)
                                .testTag("pkt_save_btn")
                        ) { Text("Save Seconds") }
                        OutlinedButton(
                            onClick = {
                                pktInput = SpainCatalog.DEFAULT_PKT_SECONDS
                                onUpdateGlobalSettings { it.copy(pktReloadSeconds = SpainCatalog.DEFAULT_PKT_SECONDS) }
                            },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("pkt_reset_btn")
                        ) { Text("Default") }
                    }

                    Spacer(Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Office Auto-Reload (Step 7)", style = MaterialTheme.typography.titleMedium)
                            Text("Automatically reloads when the preferred office is unavailable", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Switch(
                            checked = state.globalSettings.ofAutoReloadEnabled,
                            onCheckedChange = { v -> onUpdateGlobalSettings { it.copy(ofAutoReloadEnabled = v) } },
                            modifier = Modifier.testTag("of_autoreload_switch")
                        )
                    }
                    OutlinedButton(
                        onClick = onOpenKiwiLemur,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 4.dp)
                            .testTag("of_open_kiwi_lemur_btn")
                    ) {
                        Icon(Icons.Default.Refresh, null)
                        Spacer(Modifier.width(6.dp))
                        Text("Go to Kiwi / Lemur Connection")
                    }

                    Spacer(Modifier.height(10.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Auto-Confirm Appointment", style = MaterialTheme.typography.titleMedium)
                            Text("OFF = checks consent box and waits for your manual CONFIRM click", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Switch(
                            checked = state.globalSettings.autoConfirmCitaEnabled,
                            onCheckedChange = { v -> onUpdateGlobalSettings { it.copy(autoConfirmCitaEnabled = v) } },
                            modifier = Modifier.testTag("auto_confirm_switch")
                        )
                    }

                    Spacer(Modifier.height(10.dp))
                    Text("Appointment Time Filter (none = any time)", style = MaterialTheme.typography.labelLarge)
                    Spacer(Modifier.height(6.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = state.globalSettings.timeMorningEnabled,
                            onClick = { onUpdateGlobalSettings { it.copy(timeMorningEnabled = !it.timeMorningEnabled) } },
                            label = { Text("Morning (06:00–11:50)") },
                            modifier = Modifier.testTag("time_morning_chip")
                        )
                        FilterChip(
                            selected = state.globalSettings.timeEveningEnabled,
                            onClick = { onUpdateGlobalSettings { it.copy(timeEveningEnabled = !it.timeEveningEnabled) } },
                            label = { Text("Evening (12:30–16:00)") },
                            modifier = Modifier.testTag("time_evening_chip")
                        )
                        FilterChip(
                            selected = state.globalSettings.timeNightEnabled,
                            onClick = { onUpdateGlobalSettings { it.copy(timeNightEnabled = !it.timeNightEnabled) } },
                            label = { Text("Night (17:00–20:00)") },
                            modifier = Modifier.testTag("time_night_chip")
                        )
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            // 3. Telegram Alerts Card
            Card(
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.NotificationsActive, null)
                            Spacer(Modifier.width(8.dp))
                            Text("Telegram Notifications", style = MaterialTheme.typography.titleMedium)
                        }
                        Switch(
                            checked = state.globalSettings.tgEnabled,
                            onCheckedChange = { v -> onUpdateGlobalSettings { it.copy(tgEnabled = v) } },
                            modifier = Modifier.testTag("tg_enable_switch")
                        )
                    }

                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = tgToken,
                        onValueChange = { tgToken = it },
                        label = { Text("Telegram Bot Token") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("tg_token_input")
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = tgChatId,
                        onValueChange = { tgChatId = it },
                        label = { Text("Telegram Chat ID") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("tg_chat_input")
                    )

                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                onUpdateGlobalSettings {
                                    it.copy(tgToken = tgToken.trim(), tgChatId = tgChatId.trim())
                                }
                            },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("tg_save_btn")
                        ) {
                            Icon(Icons.Default.Save, null)
                            Spacer(Modifier.width(4.dp))
                            Text("Save")
                        }
                        OutlinedButton(
                            onClick = onTestTelegram,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("tg_test_btn")
                        ) {
                            Icon(Icons.Default.Send, null)
                            Spacer(Modifier.width(4.dp))
                            Text("Test Card")
                        }
                    }

                    Spacer(Modifier.height(8.dp))
                    OutlinedButton(
                        onClick = onResetDoneNies,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("reset_done_nies_btn")
                    ) {
                        Icon(Icons.Default.RestartAlt, null)
                        Spacer(Modifier.width(6.dp))
                        Text("Reset Completed NIEs List")
                    }
                }
            }

            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun TextButtonRow(
    label: String,
    onClick: () -> Unit,
    testTag: String
) {
    androidx.compose.material3.TextButton(
        onClick = onClick,
        modifier = Modifier.testTag(testTag)
    ) {
        Icon(Icons.Default.RestartAlt, contentDescription = null)
        Spacer(Modifier.width(4.dp))
        Text(label, fontWeight = FontWeight.SemiBold)
    }
}
