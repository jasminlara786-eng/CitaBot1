package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.example.domain.model.CitaProfile
import com.example.domain.model.GlobalSettings
import com.example.domain.model.RelayConfigState
import com.example.ui.CitaUiState
import com.example.ui.components.PopupPanelContent
import com.example.ui.theme.LocalPanelColors

@Composable
fun PanelScreen(
    state: CitaUiState,
    onSelectPerson: (Int) -> Unit,
    onSelectSubProfile: (Int) -> Unit,
    onUpdateProfile: (CitaProfile) -> Unit,
    onSaveAll: () -> Unit,
    onClearPersonal: (Int) -> Unit,
    onToggleBot: () -> Unit,
    onClearCookies: () -> Unit,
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
    onResetDoneNies: () -> Unit,
    onTestScreenshot: () -> Unit,
    onReloadNow: () -> Unit,
    modifier: Modifier = Modifier
) {
    val pc = LocalPanelColors.current
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(pc.bg)
    ) {
        PopupPanelContent(
            state = state,
            onSelectPerson = onSelectPerson,
            onSelectSubProfile = onSelectSubProfile,
            onUpdateProfile = onUpdateProfile,
            onSaveAll = onSaveAll,
            onClearPersonal = onClearPersonal,
            onToggleBot = onToggleBot,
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
            onTestScreenshot = onTestScreenshot,
            onReloadNow = onReloadNow,
            modifier = Modifier.fillMaxSize()
        )
    }
}
