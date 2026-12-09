package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Autorenew
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.NetworkCheck
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.VpnLock
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.ui.CitaUiState

@Composable
fun ProxyScreen(
    state: CitaUiState,
    onSaveProxy: (enabled: Boolean, split: Boolean, reloadNum: Int, rawList: String) -> Unit,
    onRotateProxy: () -> Unit,
    onTestBatch: (rawList: String, startIdx: Int, count: Int) -> Unit,
    modifier: Modifier = Modifier
) {
    var enabled by remember { mutableStateOf(state.proxyConfig.enabled) }
    var splitEnabled by remember { mutableStateOf(state.proxyConfig.splitEnabled) }
    var reloadNumText by remember { mutableStateOf((state.proxyConfig.reloadIdx + 1).toString()) }
    var rawList by remember { mutableStateOf(state.proxyConfig.rawList) }
    var testStartText by remember { mutableStateOf("1") }
    var testCountText by remember { mutableStateOf("10") }

    LaunchedEffect(state.proxyConfig.seedVer, state.proxyConfig.rawList) {
        if (rawList.isBlank() && state.proxyConfig.rawList.isNotBlank()) {
            rawList = state.proxyConfig.rawList
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Column(modifier = Modifier.widthIn(max = 600.dp)) {
            // Live Status Card
            ElevatedCard(
                colors = CardDefaults.elevatedCardColors(
                    containerColor = if (state.proxyStatus.enabled) MaterialTheme.colorScheme.primaryContainer
                    else MaterialTheme.colorScheme.surfaceVariant
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.VpnLock, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = if (state.proxyStatus.enabled) "Proxy ACTIVO (${state.proxyStatus.mode.uppercase()})"
                            else "Proxy DESACTIVADO (Conexión Directa)",
                            style = MaterialTheme.typography.titleMedium
                        )
                    }
                    Spacer(Modifier.height(6.dp))
                    Text("Conectado: ${state.proxyStatus.curLabel} (${state.proxyStatus.curUses}/${state.proxyStatus.limit})", style = MaterialTheme.typography.bodyMedium)
                    Text("Reload IP: ${state.proxyStatus.reloadLabel}", style = MaterialTheme.typography.bodyMedium)
                    if (state.proxyStatus.bookLabel.isNotBlank()) {
                        Text("Booking IP: ${state.proxyStatus.bookLabel} (${state.proxyStatus.bookUses}/${state.proxyStatus.limit})", style = MaterialTheme.typography.bodyMedium)
                    }
                    if (state.proxyStatus.verifiedIp.isNotBlank()) {
                        Text("IP Salida verificada: ${state.proxyStatus.verifiedIp}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.tertiary)
                    }
                    Text("Pool agotados (5x): ${state.proxyStatus.pool}", style = MaterialTheme.typography.bodyMedium)
                    if (state.proxyStatus.lastError.isNotBlank()) {
                        Text(state.proxyStatus.lastError, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            // Controls Card
            Card(
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Activar Proxy (Oxylabs / HTTP)", style = MaterialTheme.typography.titleMedium)
                            Text("Aplica reglas ProxyController al WebView", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Switch(
                            checked = enabled,
                            onCheckedChange = { enabled = it },
                            modifier = Modifier.testTag("proxy_enable_switch")
                        )
                    }

                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Separar IP Reload / Booking", style = MaterialTheme.typography.titleMedium)
                            Text("Usa IP # específica para recargas y reserva limpia para Solicitar", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Switch(
                            checked = splitEnabled,
                            onCheckedChange = { splitEnabled = it },
                            modifier = Modifier.testTag("proxy_split_switch")
                        )
                    }

                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = reloadNumText,
                        onValueChange = { reloadNumText = it.filter { c -> c.isDigit() } },
                        label = { Text("Índice IP Reload (#1..N)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("proxy_reload_idx_input")
                    )

                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = rawList,
                        onValueChange = { rawList = it },
                        label = { Text("Lista de Proxies (host:port:user:pass o user:pass@host:port)") },
                        minLines = 6,
                        maxLines = 10,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("proxy_list_input")
                    )

                    Spacer(Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = {
                                val rNum = (reloadNumText.toIntOrNull() ?: 1).coerceAtLeast(1)
                                onSaveProxy(enabled, splitEnabled, rNum, rawList)
                            },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("proxy_save_btn")
                        ) {
                            Icon(Icons.Default.Save, null)
                            Spacer(Modifier.width(6.dp))
                            Text("Guardar")
                        }
                        OutlinedButton(
                            onClick = onRotateProxy,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("proxy_rotate_btn")
                        ) {
                            Icon(Icons.Default.Autorenew, null)
                            Spacer(Modifier.width(6.dp))
                            Text("Rotar IP")
                        }
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            // Batch Tester Card
            Card(
                shape = MaterialTheme.shapes.medium,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text("Probador en Lote (IP + Portal ICP)", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = testStartText,
                            onValueChange = { testStartText = it.filter { c -> c.isDigit() } },
                            label = { Text("Desde #") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = testCountText,
                            onValueChange = { testCountText = it.filter { c -> c.isDigit() } },
                            label = { Text("Cantidad (1-40)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    FilledTonalButton(
                        enabled = !state.proxyTesting,
                        onClick = {
                            val start = ((testStartText.toIntOrNull() ?: 1) - 1).coerceAtLeast(0)
                            val count = (testCountText.toIntOrNull() ?: 10).coerceIn(1, 40)
                            onTestBatch(rawList, start, count)
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("proxy_test_btn")
                    ) {
                        Icon(Icons.Default.NetworkCheck, null)
                        Spacer(Modifier.width(6.dp))
                        Text(if (state.proxyTesting) "Probando..." else "Probar Proxies")
                    }

                    if (state.proxyTesting) {
                        Spacer(Modifier.height(8.dp))
                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    }

                    if (state.proxyTestResults.isNotEmpty()) {
                        Spacer(Modifier.height(10.dp))
                        state.proxyTestResults.forEach { res ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    imageVector = if (res.ok) Icons.Default.CheckCircle else Icons.Default.ErrorOutline,
                                    contentDescription = if (res.ok) "OK" else "Error",
                                    tint = if (res.ok) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.error
                                )
                                Spacer(Modifier.width(8.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("#${res.index} ${res.hostPort}", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                                    Text(
                                        text = if (res.ok) "IP: ${res.exitIp} · Portal: ${if (res.portalOk) "OK" else "Bloqueado"} · ${res.latencyMs}ms"
                                        else res.error,
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.2f))
                        }
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}
