package com.example.ui.screens

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.http.SslError
import android.webkit.CookieManager
import android.webkit.HttpAuthHandler
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Cookie
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.RestartAlt
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Terminal
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.example.R
import com.example.domain.model.AutomationLogEntry
import com.example.domain.model.CitaProfile
import com.example.domain.model.GlobalSettings
import com.example.domain.model.LogLevel
import com.example.domain.model.RelayConfigState
import com.example.engine.CitaWebViewBridge
import com.example.engine.ProxyManager
import com.example.ui.CitaBotViewModel
import com.example.ui.CitaUiState
import com.example.ui.components.PopupPanelContent
import com.example.ui.theme.LocalPanelColors
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.launch

private data class PendingSslPrompt(
    val url: String,
    val handler: SslErrorHandler
)

@OptIn(ExperimentalMaterial3Api::class)
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun BrowserScreen(
    state: CitaUiState,
    bridge: CitaWebViewBridge,
    proxyManager: ProxyManager,
    reloadCommands: SharedFlow<String?>,
    onUrlChanged: (String) -> Unit,
    onLog: (AutomationLogEntry) -> Unit,
    onCertErrorLogged: (String, String, Boolean) -> Unit,
    onToggleBot: () -> Unit,
    onReload: () -> Unit,
    onGoHome: () -> Unit,
    onClearCookies: () -> Unit,
    onTestShot: () -> Unit,
    onResetDoneNies: () -> Unit,
    onSelectPerson: (Int) -> Unit,
    onSelectSubProfile: (Int) -> Unit,
    onUpdateProfile: (CitaProfile) -> Unit,
    onSaveAll: () -> Unit,
    onClearPersonal: (Int) -> Unit,
    onAddPhone: (String) -> Unit,
    onRemovePhone: (String) -> Unit,
    onAddEmail: (String) -> Unit,
    onRemoveEmail: (String) -> Unit,
    onAddOficina2: (String, String) -> Unit,
    onRemoveOficina2: (String, String) -> Unit,
    onSaveProxy: (enabled: Boolean, split: Boolean, reloadNum: Int, rawList: String) -> Unit,
    onRotateProxy: () -> Unit,
    onTestProxyBatch: (rawList: String, startIdx: Int, count: Int, scopeMode: String) -> Unit,
    onSaveRelay: (RelayConfigState) -> Unit,
    onTestRelayPing: (String, String) -> Unit,
    onScanLanRelay: (String) -> Unit,
    onResetRelayMarks: () -> Unit,
    onUpdateGlobalSettings: ((GlobalSettings) -> GlobalSettings) -> Unit,
    onTestTelegram: () -> Unit,
    modifier: Modifier = Modifier
) {
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var pageLoading by remember { mutableStateOf(false) }
    var showLogs by remember { mutableStateOf(false) }
    var showPopupPanelSheet by remember { mutableStateOf(false) }
    var pendingSsl by remember { mutableStateOf<PendingSslPrompt?>(null) }
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    val pc = LocalPanelColors.current

    LaunchedEffect(reloadCommands) {
        reloadCommands.collect { url ->
            val wv = webViewRef ?: return@collect
            if (url != null) wv.loadUrl(url) else wv.reload()
        }
    }

    Column(modifier = modifier.fillMaxSize()) {
        // Live Automation Top Strip + Extension "C" Panel Button
        Surface(
            tonalElevation = 3.dp,
            color = MaterialTheme.colorScheme.surface,
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(2.dp)
                ) {
                    Button(
                        onClick = onToggleBot,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (state.botEnabled) MaterialTheme.colorScheme.error
                            else MaterialTheme.colorScheme.tertiary
                        ),
                        modifier = Modifier.testTag("browser_toggle_bot_btn")
                    ) {
                        Icon(if (state.botEnabled) Icons.Default.Stop else Icons.Default.PlayArrow, null)
                        Spacer(Modifier.width(4.dp))
                        Text(if (state.botEnabled) "STOP" else "START", fontWeight = FontWeight.Bold)
                    }
                    IconButton(onClick = onReload, modifier = Modifier.testTag("browser_reload_btn")) {
                        Icon(Icons.Default.Refresh, contentDescription = "Recargar")
                    }
                    IconButton(onClick = onGoHome, modifier = Modifier.testTag("browser_home_btn")) {
                        Icon(Icons.Default.Home, contentDescription = "Ir a Inicio ICP")
                    }
                    IconButton(onClick = onClearCookies, modifier = Modifier.testTag("browser_cookies_btn")) {
                        Icon(Icons.Default.Cookie, contentDescription = "Borrar cookies")
                    }
                    IconButton(onClick = onTestShot, modifier = Modifier.testTag("browser_shot_btn")) {
                        Icon(Icons.Default.CameraAlt, contentDescription = "Test captura")
                    }
                    IconButton(onClick = { showLogs = !showLogs }, modifier = Modifier.testTag("browser_logs_toggle_btn")) {
                        Icon(Icons.Default.Terminal, contentDescription = "Ver logs")
                    }
                    Spacer(Modifier.weight(1f))
                    // Circular "C" popup.html Panel Button (matching screenshot top-right icon)
                    Surface(
                        onClick = { showPopupPanelSheet = true },
                        shape = CircleShape,
                        color = pc.headerStart,
                        border = BorderStroke(1.5.dp, pc.violetBright),
                        modifier = Modifier
                            .size(48.dp)
                            .testTag("browser_open_panel_btn")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = "C",
                                color = pc.cyanBright,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 15.sp
                            )
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = state.currentWebUrl,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = state.proxyStatus.curLabel,
                        style = MaterialTheme.typography.labelMedium,
                        color = if (state.proxyStatus.enabled) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        if (pageLoading) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        }

        if (showLogs) {
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 180.dp)
            ) {
                LazyColumn(modifier = Modifier.padding(8.dp)) {
                    items(state.logs) { log ->
                        Text(
                            text = "[${log.tag}] ${log.message}",
                            style = MaterialTheme.typography.labelMedium,
                            color = when (log.level) {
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

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            AndroidView(
                modifier = Modifier
                    .fillMaxSize()
                    .testTag("cita_webview"),
                factory = { ctx ->
                    WebView(ctx).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.databaseEnabled = true
                        settings.javaScriptCanOpenWindowsAutomatically = false
                        settings.setSupportMultipleWindows(false)
                        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                        settings.useWideViewPort = true
                        settings.loadWithOverviewMode = true
                        CookieManager.getInstance().setAcceptCookie(true)
                        CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

                        addJavascriptInterface(bridge, "CitaAndroid")
                        bridge.attachedWebView = this

                        webChromeClient = WebChromeClient()
                        webViewClient = object : WebViewClient() {
                            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                                pageLoading = true
                                if (url != null) onUrlChanged(url)
                            }

                            override fun onPageFinished(view: WebView, url: String?) {
                                pageLoading = false
                                if (url != null) {
                                    onUrlChanged(url)
                                    if (url.contains("gob.es") || url.contains("clave.gob.es")) {
                                        bridge.injectAutomationInto(view)
                                    }
                                }
                            }

                            override fun onReceivedHttpAuthRequest(
                                view: WebView?,
                                handler: HttpAuthHandler?,
                                host: String?,
                                realm: String?
                            ) {
                                val active = proxyManager.activeProxyEntry
                                if (active != null && active.user.isNotEmpty() && handler != null) {
                                    handler.proceed(active.user, active.pass)
                                } else {
                                    super.onReceivedHttpAuthRequest(view, handler, host, realm)
                                }
                            }

                            override fun onReceivedHttpError(
                                view: WebView?,
                                request: WebResourceRequest?,
                                errorResponse: WebResourceResponse?
                            ) {
                                if (request?.isForMainFrame == true) {
                                    val code = errorResponse?.statusCode ?: 0
                                    onLog(AutomationLogEntry(tag = "HTTP", message = "HTTP $code en ${request.url}", level = LogLevel.WARN))
                                    if (code == 429 || code == 407 || code == 502 || code == 503 || code == 504) {
                                        scope.launch {
                                            proxyManager.flagIpBlock("HTTP $code")
                                        }
                                    }
                                }
                            }

                            override fun onReceivedError(
                                view: WebView?,
                                request: WebResourceRequest?,
                                error: WebResourceError?
                            ) {
                                if (request?.isForMainFrame == true) {
                                    onLog(
                                        AutomationLogEntry(
                                            tag = "NET",
                                            message = "Error carga: ${error?.description}",
                                            level = LogLevel.ERROR
                                        )
                                    )
                                }
                            }

                            override fun onReceivedSslError(
                                view: WebView?,
                                handler: SslErrorHandler?,
                                error: SslError?
                            ) {
                                if (handler != null) {
                                    pendingSsl = PendingSslPrompt(error?.url ?: "", handler)
                                }
                            }
                        }

                        webViewRef = this
                        loadUrl(CitaBotViewModel.ICP_HOME_URL)
                    }
                },
                update = { wv ->
                    bridge.attachedWebView = wv
                }
            )
        }
    }

    // popup.html BottomSheet Overlay directly above the live WebView
    if (showPopupPanelSheet) {
        ModalBottomSheet(
            onDismissRequest = { showPopupPanelSheet = false },
            sheetState = sheetState,
            containerColor = pc.bg,
            contentColor = pc.textPrimary,
            dragHandle = {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Tune, contentDescription = null, tint = pc.cyanBright, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Panel Cita Bot (popup.html)", color = pc.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                    BottomSheetDefaults.DragHandle(color = pc.violetBright)
                    IconButton(
                        onClick = { showPopupPanelSheet = false },
                        modifier = Modifier
                            .size(48.dp)
                            .testTag("panel_sheet_close_btn")
                    ) {
                        Icon(Icons.Default.Close, contentDescription = "Cerrar panel", tint = pc.textPrimary)
                    }
                }
            }
        ) {
            PopupPanelContent(
                state = state,
                onSelectPerson = onSelectPerson,
                onSelectSubProfile = onSelectSubProfile,
                onUpdateProfile = onUpdateProfile,
                onSaveAll = onSaveAll,
                onClearPersonal = onClearPersonal,
                onToggleBot = {
                    onToggleBot()
                    showPopupPanelSheet = false
                },
                onClearCookies = onClearCookies,
                onAddPhone = onAddPhone,
                onRemovePhone = onRemovePhone,
                onAddEmail = onAddEmail,
                onRemoveEmail = onRemoveEmail,
                onAddOficina2 = onAddOficina2,
                onRemoveOficina2 = onRemoveOficina2,
                onSaveProxy = onSaveProxy,
                onRotateProxy = onRotateProxy,
                onTestProxyBatch = onTestProxyBatch,
                onSaveRelay = onSaveRelay,
                onTestRelayPing = onTestRelayPing,
                onScanLanRelay = onScanLanRelay,
                onResetRelayMarks = onResetRelayMarks,
                onUpdateGlobalSettings = onUpdateGlobalSettings,
                onTestTelegram = onTestTelegram,
                onResetDoneNies = onResetDoneNies,
                onTestScreenshot = onTestShot,
                onReloadNow = {
                    onReload()
                    showPopupPanelSheet = false
                },
                modifier = Modifier.fillMaxHeight(0.92f)
            )
        }
    }

    pendingSsl?.let { prompt ->
        AlertDialog(
            onDismissRequest = {
                prompt.handler.cancel()
                onCertErrorLogged(prompt.url, "SSL Cancel", false)
                pendingSsl = null
            },
            title = { Text(stringResource(R.string.ssl_warning_title)) },
            text = { Text("${stringResource(R.string.ssl_warning_body)}\n${prompt.url}") },
            confirmButton = {
                TextButton(onClick = {
                    prompt.handler.proceed()
                    onCertErrorLogged(prompt.url, "SSL Proceed", true)
                    pendingSsl = null
                }) { Text(stringResource(R.string.ssl_proceed)) }
            },
            dismissButton = {
                TextButton(onClick = {
                    prompt.handler.cancel()
                    onCertErrorLogged(prompt.url, "SSL Cancel", false)
                    pendingSsl = null
                }) { Text(stringResource(R.string.ssl_cancel)) }
            }
        )
    }
}

