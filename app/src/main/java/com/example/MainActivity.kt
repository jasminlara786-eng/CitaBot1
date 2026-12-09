package com.example

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.DashboardCustomize
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.VpnLock
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.example.domain.model.AppThemeMode
import com.example.ui.CitaBotViewModel
import com.example.ui.CitaUiState
import com.example.ui.screens.BrowserScreen
import com.example.ui.screens.PanelScreen
import com.example.ui.screens.ProxyScreen
import com.example.ui.screens.RelaySettingsScreen
import com.example.ui.theme.CitaBotTheme
import kotlinx.serialization.Serializable

@Serializable data object PanelRoute
@Serializable data object BrowserRoute
@Serializable data object ProxyRoute
@Serializable data object RelaySettingsRoute

private data class NavDest(
    val route: Any,
    val labelRes: Int,
    val icon: ImageVector,
    val tag: String
)

class MainActivity : ComponentActivity() {
    private val viewModel: CitaBotViewModel by viewModels()

    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val windowSize = calculateWindowSizeClass(this)
            val state by viewModel.uiState.collectAsStateWithLifecycle()
            val systemDark = isSystemInDarkTheme()
            val isDarkTheme = when (state.globalSettings.themeMode) {
                AppThemeMode.LIGHT.wire -> false
                AppThemeMode.SYSTEM.wire -> systemDark
                else -> true
            }
            SideEffect {
                val style = if (isDarkTheme) {
                    SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                } else {
                    SystemBarStyle.light(
                        android.graphics.Color.TRANSPARENT,
                        android.graphics.Color.TRANSPARENT
                    )
                }
                enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
            }
            CitaBotTheme(darkTheme = isDarkTheme) {
                CitaBotApp(
                    viewModel = viewModel,
                    state = state,
                    isDarkTheme = isDarkTheme,
                    useNavRail = windowSize.widthSizeClass != WindowWidthSizeClass.Compact
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CitaBotApp(
    viewModel: CitaBotViewModel,
    state: CitaUiState,
    isDarkTheme: Boolean,
    useNavRail: Boolean
) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val snackbarHost = remember { SnackbarHostState() }
    val context = LocalContext.current

    val notifLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {}

    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context, Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notifLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    LaunchedEffect(Unit) {
        viewModel.toastEvents.collect { msg ->
            snackbarHost.showSnackbar(msg)
        }
    }

    val destinations = remember {
        listOf(
            NavDest(PanelRoute, R.string.nav_panel, Icons.Default.DashboardCustomize, "nav_panel"),
            NavDest(BrowserRoute, R.string.nav_browser, Icons.Default.Language, "nav_browser"),
            NavDest(ProxyRoute, R.string.nav_proxy, Icons.Default.VpnLock, "nav_proxy"),
            NavDest(RelaySettingsRoute, R.string.nav_relay, Icons.Default.Tune, "nav_relay")
        )
    }

    fun navigateTo(route: Any) {
        navController.navigate(route) {
            popUpTo(navController.graph.startDestinationId) { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    Scaffold(
        contentWindowInsets = WindowInsets.safeDrawing,
        snackbarHost = { SnackbarHost(snackbarHost) },
        topBar = {
            CenterAlignedTopAppBar(
                title = { Text(stringResource(R.string.app_name)) },
                actions = {
                    IconButton(
                        onClick = {
                            val nextMode = if (isDarkTheme) AppThemeMode.LIGHT.wire else AppThemeMode.DARK.wire
                            viewModel.updateGlobalSettings { it.copy(themeMode = nextMode) }
                        },
                        modifier = Modifier.testTag("topbar_theme_toggle_btn")
                    ) {
                        Icon(
                            imageVector = if (isDarkTheme) Icons.Default.LightMode else Icons.Default.DarkMode,
                            contentDescription = if (isDarkTheme) "Cambiar a tema claro" else "Cambiar a tema oscuro"
                        )
                    }
                },
                colors = TopAppBarDefaults.centerAlignedTopAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        },
        bottomBar = {
            if (!useNavRail) {
                NavigationBar {
                    destinations.forEach { dest ->
                        val selected = backStackEntry?.destination?.hasRoute(dest.route::class) == true
                        NavigationBarItem(
                            selected = selected,
                            onClick = { navigateTo(dest.route) },
                            icon = { Icon(dest.icon, contentDescription = stringResource(dest.labelRes)) },
                            label = { Text(stringResource(dest.labelRes), maxLines = 1) },
                            modifier = Modifier.testTag(dest.tag)
                        )
                    }
                }
            }
        }
    ) { innerPadding ->
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            if (useNavRail) {
                NavigationRail {
                    destinations.forEach { dest ->
                        val selected = backStackEntry?.destination?.hasRoute(dest.route::class) == true
                        NavigationRailItem(
                            selected = selected,
                            onClick = { navigateTo(dest.route) },
                            icon = { Icon(dest.icon, contentDescription = stringResource(dest.labelRes)) },
                            label = { Text(stringResource(dest.labelRes), maxLines = 1) },
                            modifier = Modifier.testTag(dest.tag)
                        )
                    }
                }
            }

            NavHost(
                navController = navController,
                startDestination = PanelRoute,
                modifier = Modifier.weight(1f)
            ) {
                composable<PanelRoute> {
                    PanelScreen(
                        state = state,
                        onSelectPerson = viewModel::selectPerson,
                        onSelectSubProfile = viewModel::selectSubProfile,
                        onUpdateProfile = { p -> viewModel.saveProfile(p, showToast = false) },
                        onSaveAll = viewModel::saveAllNotice,
                        onClearPersonal = viewModel::clearPersonalData,
                        onToggleBot = {
                            viewModel.toggleBot { navigateTo(BrowserRoute) }
                        },
                        onClearCookies = viewModel::clearCookiesAndReload,
                        onAddPhone = viewModel::addPhone,
                        onRemovePhone = viewModel::removePhone,
                        onAddEmail = viewModel::addEmail,
                        onRemoveEmail = viewModel::removeEmail,
                        onAddOficina2 = viewModel::addOficinaForProv,
                        onRemoveOficina2 = viewModel::removeOficinaForProv,
                        onSaveProxy = viewModel::saveProxySettings,
                        onRotateProxy = viewModel::rotateProxyNow,
                        onTestProxyBatch = viewModel::runProxyBatchTest,
                        onSaveRelay = viewModel::saveRelayConfig,
                        onTestRelayPing = viewModel::testRelayPing,
                        onScanLanRelay = viewModel::scanLanRelay,
                        onResetRelayMarks = viewModel::resetRelayMarks,
                        onUpdateGlobalSettings = viewModel::updateGlobalSettings,
                        onTestTelegram = viewModel::sendTestTelegramCard,
                        onResetDoneNies = viewModel::resetDoneNies,
                        onTestScreenshot = viewModel::captureTestScreenshot,
                        onReloadNow = {
                            viewModel.reloadCurrentWeb()
                            navigateTo(BrowserRoute)
                        }
                    )
                }
                composable<BrowserRoute> {
                    BrowserScreen(
                        state = state,
                        bridge = viewModel.bridge,
                        proxyManager = viewModel.proxyManager,
                        reloadCommands = viewModel.reloadWebCommand,
                        onUrlChanged = viewModel::updateWebUrl,
                        onLog = viewModel::appendLog,
                        onCertErrorLogged = viewModel::recordCertFixLog,
                        onToggleBot = { viewModel.toggleBot() },
                        onReload = viewModel::reloadCurrentWeb,
                        onGoHome = viewModel::goHomeIcp,
                        onClearCookies = viewModel::clearCookiesAndReload,
                        onTestShot = viewModel::captureTestScreenshot,
                        onResetDoneNies = viewModel::resetDoneNies,
                        onSelectPerson = viewModel::selectPerson,
                        onSelectSubProfile = viewModel::selectSubProfile,
                        onUpdateProfile = { p -> viewModel.saveProfile(p, showToast = false) },
                        onSaveAll = viewModel::saveAllNotice,
                        onClearPersonal = viewModel::clearPersonalData,
                        onAddPhone = viewModel::addPhone,
                        onRemovePhone = viewModel::removePhone,
                        onAddEmail = viewModel::addEmail,
                        onRemoveEmail = viewModel::removeEmail,
                        onAddOficina2 = viewModel::addOficinaForProv,
                        onRemoveOficina2 = viewModel::removeOficinaForProv,
                        onSaveProxy = viewModel::saveProxySettings,
                        onRotateProxy = viewModel::rotateProxyNow,
                        onTestProxyBatch = viewModel::runProxyBatchTest,
                        onSaveRelay = viewModel::saveRelayConfig,
                        onTestRelayPing = viewModel::testRelayPing,
                        onScanLanRelay = viewModel::scanLanRelay,
                        onResetRelayMarks = viewModel::resetRelayMarks,
                        onUpdateGlobalSettings = viewModel::updateGlobalSettings,
                        onTestTelegram = viewModel::sendTestTelegramCard
                    )
                }
                composable<ProxyRoute> {
                    ProxyScreen(
                        state = state,
                        onSaveProxy = viewModel::saveProxySettings,
                        onRotateProxy = viewModel::rotateProxyNow,
                        onTestBatch = { raw, start, count ->
                            viewModel.runProxyBatchTest(raw, start, count, "top")
                        }
                    )
                }
                composable<RelaySettingsRoute> {
                    RelaySettingsScreen(
                        state = state,
                        onSaveRelay = viewModel::saveRelayConfig,
                        onTestRelayPing = viewModel::testRelayPing,
                        onScanLanRelay = viewModel::scanLanRelay,
                        onDiscoverNtfy = viewModel::discoverRelayNtfy,
                        onResetMarks = viewModel::resetRelayMarks,
                        onUpdateGlobalSettings = viewModel::updateGlobalSettings,
                        onReloadNow = {
                            viewModel.reloadCurrentWeb()
                            navigateTo(BrowserRoute)
                        },
                        onTestTelegram = viewModel::sendTestTelegramCard,
                        onResetDoneNies = viewModel::resetDoneNies
                    )
                }
            }
        }
    }
}

