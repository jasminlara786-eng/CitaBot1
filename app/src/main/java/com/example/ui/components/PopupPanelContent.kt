package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.domain.catalog.SpainCatalog
import com.example.domain.model.AccesoMode
import com.example.domain.model.AppThemeMode
import com.example.domain.model.CitaProfile
import com.example.domain.model.ConClaveMode
import com.example.domain.model.GlobalSettings
import com.example.domain.model.RelayConfigState
import com.example.domain.util.SmartPasteParser
import com.example.ui.CitaUiState
import com.example.ui.theme.LocalPanelColors

private enum class PanelDialog {
    NONE, PROVINCIA, TRAMITE, OFICINA2, PAIS, TEL, EMAIL,
    DATE_LIBRE_START, DATE_LIBRE_END, DATE_CITA_START, DATE_CITA_END,
    CONFIRM_CLEAR_PERSONAL
}

@Composable
fun PopupPanelContent(
    state: CitaUiState,
    onSelectPerson: (Int) -> Unit,
    onSelectSubProfile: (Int) -> Unit,
    onUpdateProfile: (CitaProfile) -> Unit,
    onSaveAll: () -> Unit,
    onClearPersonal: (Int) -> Unit,
    onToggleBot: () -> Unit,
    onSyncRelay: () -> Unit,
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
    onOpenKiwiLemur: () -> Unit,
    modifier: Modifier = Modifier
) {
    val pc = LocalPanelColors.current
    val activeProfile = state.profiles.getOrNull(state.activeGlobalIdx)
        ?: CitaProfile(globalIndex = state.activeGlobalIdx, pi = state.activeGlobalIdx % 8)

    var openDialog by remember { mutableStateOf(PanelDialog.NONE) }
    var smartPasteNote by remember { mutableStateOf<String?>(null) }
    val clipboard = LocalClipboardManager.current

    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(pc.bg)
            .imePadding(),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 600.dp)
                .fillMaxWidth()
                .weight(1f, fill = false)
                .verticalScroll(rememberScrollState())
        ) {
            PanelHeaderBanner(
                onSyncRelay = onSyncRelay,
                onToggleTheme = {
                    val nextMode = if (pc.isDark) AppThemeMode.LIGHT.wire else AppThemeMode.DARK.wire
                    onUpdateGlobalSettings { it.copy(themeMode = nextMode) }
                }
            )

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                PopupProxySection(
                    state = state,
                    onSaveProxy = onSaveProxy,
                    onRotateProxy = onRotateProxy,
                    onTestBatch = onTestProxyBatch
                )

                PopupMobileRelaySection(
                    state = state,
                    onSaveRelay = onSaveRelay,
                    onTestRelayPing = onTestRelayPing,
                    onScanLanRelay = onScanLanRelay,
                    onResetMarks = onResetRelayMarks
                )

                PopupTelegramAndToolsSection(
                    state = state,
                    onUpdateGlobalSettings = onUpdateGlobalSettings,
                    onTestTelegram = onTestTelegram,
                    onResetDoneNies = onResetDoneNies,
                    onSyncRelay = onSyncRelay,
                    onOpenKiwiLemur = onOpenKiwiLemur
                )

                // 4 Persons Tabs Row
                PersonTabsBar(
                    activePerson = state.activePerson,
                    onSelectPerson = onSelectPerson
                )

                // 8 Sub-profile Tabs Row
                val baseIdx = state.activePerson * SpainCatalog.SUB_PROFILES_PER_PERSON
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(5.dp)
                ) {
                    for (sub in 0 until SpainCatalog.SUB_PROFILES_PER_PERSON) {
                        val p = state.profiles.getOrNull(baseIdx + sub)
                        val selected = state.activeGlobalIdx == (baseIdx + sub)
                        val title = p?.summaryTitle(sub) ?: "P${sub + 1}"
                        Surface(
                            onClick = { onSelectSubProfile(sub) },
                            color = if (selected) pc.emeraldBg else pc.cardBg,
                            shape = RoundedCornerShape(7.dp),
                            border = BorderStroke(1.dp, if (selected) pc.emerald else pc.inputBorder),
                            modifier = Modifier.testTag("panel_subprofile_$sub")
                        ) {
                            Text(
                                text = "📋 $title",
                                color = if (selected) pc.emeraldBright else pc.textMuted,
                                fontSize = 11.sp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                                maxLines = 1,
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp)
                            )
                        }
                    }
                }

                // Active Status Pill Strip
                val personName = SpainCatalog.PERSONS.getOrElse(state.activePerson) { "Fahad" }
                val subIdx = (state.activeGlobalIdx % SpainCatalog.SUB_PROFILES_PER_PERSON)
                val subLabel = activeProfile.summaryTitle(subIdx)
                val provDisplay = activeProfile.provinciaText.ifBlank { "No province" }
                Surface(
                    color = if (state.botEnabled) pc.emeraldBg else pc.cardBg,
                    shape = RoundedCornerShape(8.dp),
                    border = BorderStroke(1.dp, if (state.botEnabled) pc.emerald else pc.inputBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "🤖 $personName > $subLabel | $provDisplay${if (state.botEnabled) " · ACTIVE" else ""}",
                        color = if (state.botEnabled) pc.emeraldBright else pc.textMuted,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 7.dp, horizontal = 8.dp)
                    )
                }

                // Profile Name + Trash Clear + Start/Stop Square Toggle Row
                key(activeProfile.globalIndex) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    PanelDarkTextField(
                        value = activeProfile.name,
                        onValueChange = { onUpdateProfile(activeProfile.copy(name = it)) },
                        placeholder = "Profile name (e.g., B4)",
                        modifier = Modifier.weight(1f),
                        testTag = "panel_profile_name_input"
                    )
                    Surface(
                        onClick = { openDialog = PanelDialog.CONFIRM_CLEAR_PERSONAL },
                        color = pc.cardBg,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, pc.inputBorder),
                        modifier = Modifier
                            .size(44.dp)
                            .testTag("panel_clear_personal_btn")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                Icons.Default.DeleteOutline,
                                contentDescription = "Clear personal data",
                                tint = pc.cyanBright,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                    }
                    Surface(
                        onClick = onToggleBot,
                        color = if (state.botEnabled) pc.red else pc.emerald,
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier
                            .width(54.dp)
                            .height(44.dp)
                            .testTag("panel_toggle_bot_btn")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = if (state.botEnabled) Icons.Default.Stop else Icons.Default.PlayArrow,
                                contentDescription = if (state.botEnabled) "STOP" else "START",
                                tint = Color.White,
                                modifier = Modifier.size(22.dp)
                            )
                        }
                    }
                }

                // Province / Procedure / Office Step2 / Office Step7
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    PanelSectionTitleWithPill("🟪 PROVINCE", pc.violetBright, "tap to select")
                    PanelPickerBox(
                        value = activeProfile.provinciaText,
                        placeholder = "Tap to select province...",
                        onClick = { openDialog = PanelDialog.PROVINCIA },
                        testTag = "panel_provincia_picker"
                    )

                    PanelSectionTitleWithPill("🟪 PROCEDURE", pc.violetBright, "Police · Immigration · Regularization")
                    PanelPickerBox(
                        value = activeProfile.tramiteText,
                        placeholder = "Tap to select procedure...",
                        onClick = { openDialog = PanelDialog.TRAMITE },
                        testTag = "panel_tramite_picker"
                    )

                    PanelSectionTitleWithPill(
                        "🟪 OFFICE STEP 2",
                        pc.violetBright,
                        "empty = normal · name = priority"
                    )
                    Text(
                        text = "SELECT FROM PROVINCE LIST — EMPTY = SELECT PROVINCE FIRST",
                        color = pc.textDim,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        PanelPickerBox(
                            value = activeProfile.oficina2,
                            placeholder = "Tap to select office...",
                            onClick = { openDialog = PanelDialog.OFICINA2 },
                            modifier = Modifier.weight(1f),
                            testTag = "panel_oficina2_picker"
                        )
                        if (activeProfile.oficina2.isNotBlank()) {
                            Surface(
                                onClick = { onUpdateProfile(activeProfile.copy(oficina2 = "")) },
                                color = pc.red,
                                shape = RoundedCornerShape(8.dp),
                                modifier = Modifier.size(42.dp)
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Default.Close, contentDescription = "Clear Office Step 2", tint = Color.White, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }

                    PanelSectionTitleWithPill(
                        "🟪 OFFICE STEP 7",
                        pc.violetBright,
                        "empty = none · \"cualquier\" = auto"
                    )
                    Text(
                        text = "OFFICE: EMPTY=NONE · \"CUALQUIER\"=ANY · EXACT NAME=ONLY THAT OFFICE",
                        color = pc.textDim,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        PanelDarkTextField(
                            value = activeProfile.oficina,
                            onValueChange = { onUpdateProfile(activeProfile.copy(oficina = it)) },
                            placeholder = "cualquier",
                            modifier = Modifier.weight(1f),
                            testTag = "panel_oficina_step7_input"
                        )
                        PanelDarkButton(
                            text = "🏢 Any (auto)",
                            containerColor = pc.blueAccent,
                            borderColor = pc.cyanBright.copy(alpha = 0.4f),
                            textColor = Color.White,
                            onClick = { onUpdateProfile(activeProfile.copy(oficina = "cualquier")) },
                            testTag = "panel_oficina_cualquier_btn"
                        )
                    }
                }

                // Access Method
                PanelSectionTitleWithPill("🔐 ACCESS METHOD", pc.violetBright)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    val sinSel = activeProfile.acceso == AccesoMode.SIN_CLAVE.wire
                    val conSel = activeProfile.acceso == AccesoMode.CON_CLAVE.wire
                    AccesoOptionCard(
                        selected = sinSel,
                        dotColor = pc.emeraldBright,
                        title = "Sin Cl@ve",
                        subtitle = "Direct access\nNo certificate",
                        onClick = { onUpdateProfile(activeProfile.copy(acceso = AccesoMode.SIN_CLAVE.wire)) },
                        modifier = Modifier.weight(1f),
                        testTag = "panel_acceso_sin_clave"
                    )
                    AccesoOptionCard(
                        selected = conSel,
                        dotColor = pc.blueAccent,
                        title = "Con Cl@ve",
                        subtitle = "PIN / Permanent\neIdentifier / Cert.",
                        onClick = { onUpdateProfile(activeProfile.copy(acceso = AccesoMode.CON_CLAVE.wire)) },
                        modifier = Modifier.weight(1f),
                        testTag = "panel_acceso_con_clave"
                    )
                }

                if (activeProfile.acceso == AccesoMode.CON_CLAVE.wire) {
                    PanelSectionCard(borderColor = pc.inputBorder) {
                        Text(
                            text = "🔑 IDENTIFICATION TYPE",
                            color = pc.amberBright,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Spacer(Modifier.height(6.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            ConClaveSubCard(
                                selected = activeProfile.ccmode == ConClaveMode.PIN.wire,
                                title = "📌 Cl@ve PIN",
                                sub = "Temporary",
                                onClick = { onUpdateProfile(activeProfile.copy(ccmode = ConClaveMode.PIN.wire)) },
                                modifier = Modifier.weight(1f),
                                testTag = "panel_cc_pin"
                            )
                            ConClaveSubCard(
                                selected = activeProfile.ccmode == ConClaveMode.PERMANENTE.wire,
                                title = "🔒 Permanent",
                                sub = "Password",
                                onClick = { onUpdateProfile(activeProfile.copy(ccmode = ConClaveMode.PERMANENTE.wire)) },
                                modifier = Modifier.weight(1f),
                                testTag = "panel_cc_perm"
                            )
                            ConClaveSubCard(
                                selected = activeProfile.ccmode == ConClaveMode.CERTIFICADO.wire,
                                title = "🔐 eIdentifier",
                                sub = "Digital/DNI-e",
                                onClick = { onUpdateProfile(activeProfile.copy(ccmode = ConClaveMode.CERTIFICADO.wire)) },
                                modifier = Modifier.weight(1f),
                                testTag = "panel_cc_cert"
                            )
                        }
                        if (activeProfile.ccmode == ConClaveMode.CERTIFICADO.wire) {
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = "🔒 CERTIFICATE TEXT",
                                color = pc.amberBright,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(Modifier.height(4.dp))
                            PanelDarkTextField(
                                value = activeProfile.certText,
                                onValueChange = { onUpdateProfile(activeProfile.copy(certText = it)) },
                                placeholder = "e.g., GARCIA LOPEZ",
                                testTag = "panel_cert_text_input"
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = "💡 Bot looks for this text in the certificate selection dialog.",
                                color = pc.amberBright,
                                fontSize = 10.sp
                            )
                        }
                    }
                }

                // Personal Details
                PanelSectionTitleWithPill("👤 PERSONAL DETAILS", pc.violetBright, "auto-fill")
                PanelFieldCaption("NIE / DNI / PASSPORT")
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    PanelDarkTextField(
                        value = activeProfile.nie,
                        onValueChange = { raw ->
                            if (raw.length - activeProfile.nie.length > 3) {
                                val parsed = SmartPasteParser.parse(raw)
                                val nextDoc = parsed.doc ?: activeProfile.nie
                                val nextName = parsed.name ?: activeProfile.nombre
                                onUpdateProfile(activeProfile.copy(nie = nextDoc, nombre = nextName))
                                smartPasteNote = "Smart Paste: ${nextDoc.ifBlank { "-" }} · ${nextName.ifBlank { "-" }}"
                            } else {
                                onUpdateProfile(activeProfile.copy(nie = raw))
                            }
                        },
                        uppercase = true,
                        placeholder = "Z5369096G",
                        modifier = Modifier.weight(1f),
                        testTag = "panel_nie_input"
                    )
                    Surface(
                        onClick = {
                            val clip = clipboard.getText()?.text.orEmpty()
                            if (clip.isNotBlank()) {
                                val parsed = SmartPasteParser.parse(clip)
                                val nextDoc = parsed.doc ?: activeProfile.nie
                                val nextName = parsed.name ?: activeProfile.nombre
                                onUpdateProfile(activeProfile.copy(nie = nextDoc, nombre = nextName))
                                smartPasteNote = "Pasted: ${parsed.doc ?: "no NIE"} | ${parsed.name ?: "no name"}"
                            } else {
                                smartPasteNote = "Clipboard is empty"
                            }
                        },
                        color = pc.cardBg,
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, pc.cyanBright.copy(alpha = 0.5f)),
                        modifier = Modifier
                            .height(40.dp)
                            .testTag("panel_smart_paste_btn")
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.ContentPaste, contentDescription = "Paste", tint = pc.cyanBright, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Paste", color = pc.textPrimary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
                if (!smartPasteNote.isNullOrBlank()) {
                    Text(smartPasteNote!!, color = pc.emeraldBright, fontSize = 11.sp)
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("FIRST NAME")
                        PanelDarkTextField(
                            value = activeProfile.nombre,
                            onValueChange = { onUpdateProfile(activeProfile.copy(nombre = it)) },
                            uppercase = true,
                            placeholder = "First name",
                            testTag = "panel_nombre_input"
                        )
                    }
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("SURNAME 1")
                        PanelDarkTextField(
                            value = activeProfile.ap1,
                            onValueChange = { onUpdateProfile(activeProfile.copy(ap1 = it)) },
                            uppercase = true,
                            placeholder = "García",
                            testTag = "panel_ap1_input"
                        )
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("SURNAME 2")
                        PanelDarkTextField(
                            value = activeProfile.ap2,
                            onValueChange = { onUpdateProfile(activeProfile.copy(ap2 = it)) },
                            uppercase = true,
                            placeholder = "López",
                            testTag = "panel_ap2_input"
                        )
                    }
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("BIRTH DATE (YYYY OR DD/MM/YYYY)")
                        PanelDarkTextField(
                            value = activeProfile.fnac,
                            onValueChange = { onUpdateProfile(activeProfile.copy(fnac = it)) },
                            placeholder = "2003 or 01/01/2003",
                            testTag = "panel_fnac_input"
                        )
                    }
                }

                PanelFieldCaption("NATIONALITY COUNTRY")
                PanelPickerBox(
                    value = activeProfile.pais,
                    placeholder = "ANGOLA",
                    onClick = { openDialog = PanelDialog.PAIS },
                    testTag = "panel_pais_picker"
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.Bottom
                ) {
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("PHONE")
                        PanelPickerBox(
                            value = activeProfile.tel,
                            placeholder = "0034...",
                            onClick = { openDialog = PanelDialog.TEL },
                            testTag = "panel_tel_picker"
                        )
                    }
                    Surface(
                        onClick = { onUpdateProfile(activeProfile.copy(tel = "")) },
                        color = pc.red,
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier
                            .size(42.dp)
                            .testTag("panel_tel_clear_btn")
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(Icons.Default.Close, contentDescription = "Clear phone", tint = Color.White, modifier = Modifier.size(18.dp))
                        }
                    }
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("EMAIL")
                        PanelPickerBox(
                            value = activeProfile.email,
                            placeholder = "email@gmail.com",
                            onClick = { openDialog = PanelDialog.EMAIL },
                            showArrow = false,
                            testTag = "panel_email_picker"
                        )
                    }
                }

                // LIBRE — DATE RANGE
                PanelSectionTitleWithPill("🟪 LIBRE — DATE RANGE", pc.violetBright)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("START")
                        PanelPickerBox(
                            value = activeProfile.s4s,
                            placeholder = "DD/MM/YYYY",
                            onClick = { openDialog = PanelDialog.DATE_LIBRE_START },
                            trailing = { Icon(Icons.Default.CalendarMonth, null, tint = pc.textPrimary, modifier = Modifier.size(16.dp)) },
                            testTag = "panel_libre_start"
                        )
                    }
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("END")
                        PanelPickerBox(
                            value = activeProfile.s4e,
                            placeholder = "DD/MM/YYYY",
                            onClick = { openDialog = PanelDialog.DATE_LIBRE_END },
                            showArrow = false,
                            testTag = "panel_libre_end"
                        )
                    }
                }

                // CITA — DATE RANGE
                PanelSectionTitleWithPill("🟪 CITA — DATE RANGE", pc.violetBright)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("START")
                        PanelPickerBox(
                            value = activeProfile.c4s,
                            placeholder = "DD/MM/YYYY",
                            onClick = { openDialog = PanelDialog.DATE_CITA_START },
                            trailing = { Icon(Icons.Default.CalendarMonth, null, tint = pc.textPrimary, modifier = Modifier.size(16.dp)) },
                            testTag = "panel_cita_start"
                        )
                    }
                    Column(Modifier.weight(1f)) {
                        PanelFieldCaption("END")
                        PanelPickerBox(
                            value = activeProfile.c4e,
                            placeholder = "DD/MM/YYYY",
                            onClick = { openDialog = PanelDialog.DATE_CITA_END },
                            showArrow = false,
                            testTag = "panel_cita_end"
                        )
                    }
                }

                // NEXT BUTTON DELAY (purple card matching design)
                PanelSectionCard(borderColor = pc.violet, containerColor = pc.violetBg.copy(alpha = 0.65f)) {
                    PanelSectionTitleWithPill("⏱ NEXT BUTTON DELAY", pc.violetBright, "milliseconds")
                    Spacer(Modifier.height(8.dp))
                    PanelFieldCaption("AFTER DATE RANGE")
                    var delayDateText by remember(activeProfile.globalIndex) {
                        mutableStateOf(activeProfile.delayDate.toString())
                    }
                    LaunchedEffect(activeProfile.delayDate) {
                        if (delayDateText.isNotEmpty() && delayDateText.toIntOrNull() != activeProfile.delayDate) {
                            delayDateText = activeProfile.delayDate.toString()
                        }
                    }
                    PanelDarkTextField(
                        value = delayDateText,
                        onValueChange = { v ->
                            delayDateText = v
                            val num = v.toIntOrNull()
                            if (num != null) {
                                onUpdateProfile(activeProfile.copy(delayDate = num))
                            }
                        },
                        numericOnly = true,
                        placeholder = "3000",
                        modifier = Modifier.fillMaxWidth(0.55f),
                        testTag = "panel_delay_date"
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "💡 Default: Date=3000ms · Increase if site is slow",
                        color = pc.amberBright,
                        fontSize = 10.sp
                    )

                    Spacer(Modifier.height(8.dp))
                    HorizontalDivider(color = pc.violet.copy(alpha = 0.35f))
                    Spacer(Modifier.height(8.dp))

                    Text(
                        text = "📞 PHONE / ✉️ EMAIL TIMING (MS)",
                        color = pc.cyanBright,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f)) {
                            PanelFieldCaption("AFTER NUMBER PASTE")
                            PanelDarkTextField(
                                value = activeProfile.telPasteMs?.toString().orEmpty(),
                                onValueChange = { v -> onUpdateProfile(activeProfile.copy(telPasteMs = v.toIntOrNull())) },
                                placeholder = "180",
                                numericOnly = true
                            )
                        }
                        Column(Modifier.weight(1f)) {
                            PanelFieldCaption("REMOVE (PER DIGIT)")
                            PanelDarkTextField(
                                value = activeProfile.telRemoveMs?.toString().orEmpty(),
                                onValueChange = { v -> onUpdateProfile(activeProfile.copy(telRemoveMs = v.toIntOrNull())) },
                                placeholder = "180",
                                numericOnly = true
                            )
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f)) {
                            PanelFieldCaption("RETYPE (PER DIGIT)")
                            PanelDarkTextField(
                                value = activeProfile.telRetypeMs?.toString().orEmpty(),
                                onValueChange = { v -> onUpdateProfile(activeProfile.copy(telRetypeMs = v.toIntOrNull())) },
                                placeholder = "180",
                                numericOnly = true
                            )
                        }
                        Column(Modifier.weight(1f)) {
                            PanelFieldCaption("BEFORE EMAIL PASTE")
                            PanelDarkTextField(
                                value = activeProfile.emailPasteMs?.toString().orEmpty(),
                                onValueChange = { v -> onUpdateProfile(activeProfile.copy(emailPasteMs = v.toIntOrNull())) },
                                placeholder = "160",
                                numericOnly = true
                            )
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    PanelFieldCaption("NEXT CLICK (AFTER EMAIL)")
                    PanelDarkTextField(
                        value = activeProfile.step8SigMs?.toString().orEmpty(),
                        onValueChange = { v -> onUpdateProfile(activeProfile.copy(step8SigMs = v.toIntOrNull())) },
                        placeholder = "1100",
                        numericOnly = true
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "💡 Empty = default (180 · 180 · 180 · 160 · 1100) · 0 = instant · Applies on next page after Save",
                        color = pc.amberBright,
                        fontSize = 10.sp
                    )

                    Spacer(Modifier.height(8.dp))
                    HorizontalDivider(color = pc.violet.copy(alpha = 0.35f))
                    Spacer(Modifier.height(8.dp))

                    Text(
                        text = "🪪 NIE/DNI/PASSPORT TYPING SPEED",
                        color = pc.cyanBright,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(Modifier.weight(1f)) {
                            PanelFieldCaption("TYPING SPEED (MS/CHAR)")
                            PanelDarkTextField(
                                value = activeProfile.delayNieSpeed?.toString().orEmpty(),
                                onValueChange = { v -> onUpdateProfile(activeProfile.copy(delayNieSpeed = v.toIntOrNull())) },
                                placeholder = "100",
                                numericOnly = true
                            )
                        }
                        Column(Modifier.weight(1f)) {
                            PanelFieldCaption("DELAY AFTER FIELD (MS)")
                            PanelDarkTextField(
                                value = activeProfile.delayNieAfter?.toString().orEmpty(),
                                onValueChange = { v -> onUpdateProfile(activeProfile.copy(delayNieAfter = v.toIntOrNull())) },
                                placeholder = "500",
                                numericOnly = true
                            )
                        }
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = "💡 Default: Speed=100ms · After=500ms",
                        color = pc.amberBright,
                        fontSize = 10.sp
                    )

                    Spacer(Modifier.height(8.dp))
                    PanelFieldCaption("🔑 2CAPTCHA API KEY")
                    PanelDarkTextField(
                        value = activeProfile.captchaKey,
                        onValueChange = { onUpdateProfile(activeProfile.copy(captchaKey = it.trim())) },
                        placeholder = SpainCatalog.DEFAULT_CAPTCH_KEY,
                        testTag = "panel_captcha_key_input"
                    )
                }
                }

                // Bottom Orange-Pink Save All CTA
                Button(
                    onClick = onSaveAll,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color.Transparent,
                        contentColor = Color.White
                    ),
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(0.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                        .testTag("panel_save_all_btn")
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                Brush.horizontalGradient(
                                    colors = listOf(pc.orangeCtaStart, pc.orangeCtaEnd)
                                )
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "💾 Save All Profiles",
                            color = Color.White,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                Spacer(Modifier.height(14.dp))
            }
        }
    }

    // Pickers & Confirmation Dialogs
    when (openDialog) {
        PanelDialog.PROVINCIA -> SearchableListPickerDialog(
            title = "Select Province",
            items = SpainCatalog.PROVINCIAS,
            selectedItem = activeProfile.provinciaText,
            onSelect = { prov ->
                onUpdateProfile(activeProfile.copy(provinciaText = prov))
                openDialog = PanelDialog.NONE
            },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.TRAMITE -> TramitePickerDialog(
            provincia = activeProfile.provinciaText,
            selectedTramite = activeProfile.tramiteText,
            onSelect = { tram ->
                onUpdateProfile(activeProfile.copy(tramiteText = tram))
                openDialog = PanelDialog.NONE
            },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.OFICINA2 -> SearchableListPickerDialog(
            title = if (activeProfile.provinciaText.isNotBlank()) "Office Step 2 — ${activeProfile.provinciaText}"
            else "Select Province first",
            items = state.oficinasByProv[activeProfile.provinciaText] ?: emptyList(),
            selectedItem = activeProfile.oficina2,
            emptyHint = if (activeProfile.provinciaText.isBlank()) "Select a Province above first."
            else "No saved offices. Tap '+ Add Office'.",
            canAdd = activeProfile.provinciaText.isNotBlank(),
            addLabel = "Add Office",
            onAdd = { v -> onAddOficina2(activeProfile.provinciaText, v) },
            onRemove = { v -> onRemoveOficina2(activeProfile.provinciaText, v) },
            onSelect = { v ->
                onUpdateProfile(activeProfile.copy(oficina2 = v))
                openDialog = PanelDialog.NONE
            },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.PAIS -> SearchableListPickerDialog(
            title = "Nationality Country",
            items = SpainCatalog.COUNTRIES,
            selectedItem = activeProfile.pais,
            onSelect = { p ->
                onUpdateProfile(activeProfile.copy(pais = p))
                openDialog = PanelDialog.NONE
            },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.TEL -> SearchableListPickerDialog(
            title = "Select Phone",
            items = state.phoneList,
            selectedItem = activeProfile.tel,
            canAdd = true,
            addLabel = "Add Phone",
            onAdd = onAddPhone,
            onRemove = onRemovePhone,
            onSelect = { t ->
                onUpdateProfile(activeProfile.copy(tel = t))
                openDialog = PanelDialog.NONE
            },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.EMAIL -> SearchableListPickerDialog(
            title = "Select Email",
            items = state.emailList,
            selectedItem = activeProfile.email,
            canAdd = true,
            addLabel = "Add Email",
            onAdd = onAddEmail,
            onRemove = onRemoveEmail,
            onSelect = { e ->
                onUpdateProfile(activeProfile.copy(email = e))
                openDialog = PanelDialog.NONE
            },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.DATE_LIBRE_START -> CitaDatePickerDialog(
            title = "Libre Range Start",
            initialDateDdMmYyyy = activeProfile.s4s,
            onConfirmDate = { onUpdateProfile(activeProfile.copy(s4s = it)) },
            onClearDate = { onUpdateProfile(activeProfile.copy(s4s = "")) },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.DATE_LIBRE_END -> CitaDatePickerDialog(
            title = "Libre Range End",
            initialDateDdMmYyyy = activeProfile.s4e,
            onConfirmDate = { onUpdateProfile(activeProfile.copy(s4e = it)) },
            onClearDate = { onUpdateProfile(activeProfile.copy(s4e = "")) },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.DATE_CITA_START -> CitaDatePickerDialog(
            title = "Cita Range Start",
            initialDateDdMmYyyy = activeProfile.c4s,
            onConfirmDate = { onUpdateProfile(activeProfile.copy(c4s = it)) },
            onClearDate = { onUpdateProfile(activeProfile.copy(c4s = "")) },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.DATE_CITA_END -> CitaDatePickerDialog(
            title = "Cita Range End",
            initialDateDdMmYyyy = activeProfile.c4e,
            onConfirmDate = { onUpdateProfile(activeProfile.copy(c4e = it)) },
            onClearDate = { onUpdateProfile(activeProfile.copy(c4e = "")) },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.CONFIRM_CLEAR_PERSONAL -> ConfirmActionDialog(
            title = "Clear personal data",
            message = "Are you sure you want to clear NIE, First Name, Surnames, and Birth Date for P${(state.activeGlobalIdx % 8) + 1}?",
            confirmText = "Clear",
            onConfirm = { onClearPersonal(state.activeGlobalIdx) },
            onDismiss = { openDialog = PanelDialog.NONE }
        )
        PanelDialog.NONE -> Unit
    }
}

@Composable
private fun PersonTabsBar(
    activePerson: Int,
    onSelectPerson: (Int) -> Unit
) {
    val pc = LocalPanelColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(pc.cardBg)
            .border(1.dp, pc.inputBorder, RoundedCornerShape(8.dp))
    ) {
        SpainCatalog.PERSONS.forEachIndexed { idx, name ->
            val selected = activePerson == idx
            Box(
                modifier = Modifier
                    .weight(1f)
                    .background(if (selected) pc.violetBg else Color.Transparent)
                    .clickable { onSelectPerson(idx) }
                    .padding(vertical = 10.dp, horizontal = 4.dp)
                    .testTag("panel_person_tab_$idx"),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "👤 $name",
                        color = if (selected) pc.violetBright else pc.textMuted,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (selected) {
                        Spacer(Modifier.height(3.dp))
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(0.7f)
                                .height(2.dp)
                                .background(pc.violetBright)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AccesoOptionCard(
    selected: Boolean,
    dotColor: Color,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
    testTag: String,
    modifier: Modifier = Modifier
) {
    val pc = LocalPanelColors.current
    Surface(
        onClick = onClick,
        color = if (selected) pc.cardBg else pc.inputBg,
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.5.dp, if (selected) dotColor else pc.inputBorder),
        modifier = modifier.testTag(testTag)
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = "● $title",
                color = if (selected) dotColor else pc.textPrimary,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = subtitle,
                color = pc.textMuted,
                fontSize = 10.sp,
                textAlign = TextAlign.Center,
                lineHeight = 13.sp
            )
        }
    }
}

@Composable
private fun ConClaveSubCard(
    selected: Boolean,
    title: String,
    sub: String,
    onClick: () -> Unit,
    testTag: String,
    modifier: Modifier = Modifier
) {
    val pc = LocalPanelColors.current
    Surface(
        onClick = onClick,
        color = if (selected) pc.violetBg else pc.inputBg,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.2.dp, if (selected) pc.orangeCtaEnd else pc.inputBorder),
        modifier = modifier.testTag(testTag)
    ) {
        Column(
            modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = title,
                color = if (selected) pc.orangeCtaEnd else pc.textPrimary,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = sub,
                color = pc.textDim,
                fontSize = 9.sp,
                maxLines = 1
            )
        }
    }
}
