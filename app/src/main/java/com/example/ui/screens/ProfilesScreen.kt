package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.material.icons.filled.Apartment
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.Cookie
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.domain.catalog.SpainCatalog
import com.example.domain.model.AccesoMode
import com.example.domain.model.CitaProfile
import com.example.domain.model.ConClaveMode
import com.example.domain.util.SmartPasteParser
import com.example.ui.CitaUiState
import com.example.ui.components.CitaDatePickerDialog
import com.example.ui.components.ConfirmActionDialog
import com.example.ui.components.SearchableListPickerDialog
import com.example.ui.components.TramitePickerDialog

private enum class ProfileDialog {
    NONE, PROVINCIA, TRAMITE, OFICINA2, PAIS, TEL, EMAIL,
    DATE_LIBRE_START, DATE_LIBRE_END, DATE_CITA_START, DATE_CITA_END,
    CONFIRM_CLEAR_PERSONAL
}

@Composable
fun ProfilesScreen(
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
    modifier: Modifier = Modifier
) {
    val activeProfile = state.profiles.getOrNull(state.activeGlobalIdx)
        ?: CitaProfile(globalIndex = state.activeGlobalIdx, pi = state.activeGlobalIdx % 8)

    var openDialog by remember { mutableStateOf(ProfileDialog.NONE) }
    var smartPasteNote by remember { mutableStateOf<String?>(null) }
    val clipboard = LocalClipboardManager.current

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Column(modifier = Modifier.widthIn(max = 600.dp)) {
            // Top Bot Status & Primary Controls
            ElevatedCard(
                colors = CardDefaults.elevatedCardColors(
                    containerColor = if (state.botEnabled) MaterialTheme.colorScheme.tertiaryContainer
                    else MaterialTheme.colorScheme.surfaceVariant
                ),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (state.botEnabled) stringResource(R.string.status_running) else stringResource(R.string.status_stopped),
                            style = MaterialTheme.typography.titleMedium,
                            color = if (state.botEnabled) MaterialTheme.colorScheme.onTertiaryContainer
                            else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = "${SpainCatalog.PERSONS[state.activePerson]} · P${(state.activeGlobalIdx % 8) + 1} · ${activeProfile.provinciaText.ifBlank { "Sin provincia" }}",
                            style = MaterialTheme.typography.bodyMedium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        IconButton(
                            onClick = onClearCookies,
                            modifier = Modifier.testTag("clear_cookies_btn")
                        ) {
                            Icon(Icons.Default.Cookie, contentDescription = stringResource(R.string.btn_clear_cookies))
                        }
                        Button(
                            onClick = onToggleBot,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = if (state.botEnabled) MaterialTheme.colorScheme.error
                                else MaterialTheme.colorScheme.tertiary
                            ),
                            modifier = Modifier.testTag("toggle_bot_btn")
                        ) {
                            Icon(
                                if (state.botEnabled) Icons.Default.Stop else Icons.Default.PlayArrow,
                                contentDescription = null
                            )
                            Spacer(Modifier.width(4.dp))
                            Text(if (state.botEnabled) "DETENER" else "INICIAR")
                        }
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            // 4 Person Tabs
            TabRow(selectedTabIndex = state.activePerson) {
                SpainCatalog.PERSONS.forEachIndexed { idx, personName ->
                    Tab(
                        selected = state.activePerson == idx,
                        onClick = { onSelectPerson(idx) },
                        text = { Text(personName, fontWeight = FontWeight.Bold) },
                        modifier = Modifier.testTag("person_tab_$idx")
                    )
                }
            }

            Spacer(Modifier.height(8.dp))

            // 8 Sub-profile chips (P1..P8)
            val baseIdx = state.activePerson * SpainCatalog.SUB_PROFILES_PER_PERSON
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                for (sub in 0 until SpainCatalog.SUB_PROFILES_PER_PERSON) {
                    val p = state.profiles.getOrNull(baseIdx + sub)
                    val isSelected = state.activeGlobalIdx == (baseIdx + sub)
                    val label = p?.summaryTitle(sub) ?: "P${sub + 1}"
                    FilterChip(
                        selected = isSelected,
                        onClick = { onSelectSubProfile(sub) },
                        label = { Text(label, maxLines = 1) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primaryContainer
                        ),
                        modifier = Modifier.testTag("subprofile_chip_$sub")
                    )
                }
            }

            Spacer(Modifier.height(10.dp))

            // Profile Header Row: Name + Clear Personal Data + Start
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = activeProfile.name,
                    onValueChange = { onUpdateProfile(activeProfile.copy(name = it)) },
                    label = { Text("Nombre del perfil") },
                    placeholder = { Text("ej: Juan García") },
                    singleLine = true,
                    modifier = Modifier
                        .weight(1f)
                        .testTag("profile_name_input")
                )
                IconButton(
                    onClick = { openDialog = ProfileDialog.CONFIRM_CLEAR_PERSONAL },
                    modifier = Modifier.testTag("clear_personal_btn")
                ) {
                    Icon(
                        Icons.Default.DeleteSweep,
                        contentDescription = "Limpiar datos personales",
                        tint = MaterialTheme.colorScheme.error
                    )
                }
            }

            Spacer(Modifier.height(12.dp))

            // Location & Tramite Card
            SectionCard(title = "Provincia, Trámite y Oficinas", icon = { Icon(Icons.Default.LocationOn, null) }) {
                PickerFieldButton(
                    label = "Provincia",
                    value = activeProfile.provinciaText,
                    placeholder = "Toca para seleccionar provincia...",
                    onClick = { openDialog = ProfileDialog.PROVINCIA },
                    testTag = "provincia_picker_btn"
                )
                Spacer(Modifier.height(8.dp))
                PickerFieldButton(
                    label = "Trámite",
                    value = activeProfile.tramiteText,
                    placeholder = "Toca para seleccionar trámite...",
                    onClick = { openDialog = ProfileDialog.TRAMITE },
                    testTag = "tramite_picker_btn"
                )
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    PickerFieldButton(
                        label = "Oficina Step 2 (opcional)",
                        value = activeProfile.oficina2,
                        placeholder = "Normal (Cualquier + Trámite)",
                        onClick = { openDialog = ProfileDialog.OFICINA2 },
                        modifier = Modifier.weight(1f),
                        testTag = "oficina2_picker_btn"
                    )
                    if (activeProfile.oficina2.isNotBlank()) {
                        IconButton(onClick = { onUpdateProfile(activeProfile.copy(oficina2 = "")) }) {
                            Icon(Icons.Default.Close, contentDescription = "Limpiar Oficina Step 2")
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedTextField(
                        value = activeProfile.oficina,
                        onValueChange = { onUpdateProfile(activeProfile.copy(oficina = it)) },
                        label = { Text("Oficina Step 7 (vacío = ninguna)") },
                        placeholder = { Text("cualquier o nombre exacto") },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("oficina_step7_input")
                    )
                    FilledTonalButton(
                        onClick = { onUpdateProfile(activeProfile.copy(oficina = "cualquier")) },
                        modifier = Modifier.testTag("cualquier_btn")
                    ) {
                        Icon(Icons.Default.Apartment, contentDescription = null)
                        Spacer(Modifier.width(4.dp))
                        Text("Cualquier")
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            // Acceso Card
            SectionCard(title = "Método de Acceso", icon = { Icon(Icons.Default.Key, null) }) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    AccesoMode.entries.forEach { mode ->
                        val selected = activeProfile.acceso == mode.wire
                        FilterChip(
                            selected = selected,
                            onClick = { onUpdateProfile(activeProfile.copy(acceso = mode.wire)) },
                            label = {
                                Text(
                                    if (mode == AccesoMode.SIN_CLAVE) "Sin Cl@ve" else "Con Cl@ve",
                                    fontWeight = FontWeight.Bold
                                )
                            },
                            modifier = Modifier
                                .weight(1f)
                                .testTag("acceso_${mode.wire.lowercase()}")
                        )
                    }
                }
                if (activeProfile.acceso == AccesoMode.CON_CLAVE.wire) {
                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        ConClaveMode.entries.forEach { cc ->
                            val selected = activeProfile.ccmode == cc.wire
                            FilterChip(
                                selected = selected,
                                onClick = { onUpdateProfile(activeProfile.copy(ccmode = cc.wire)) },
                                label = {
                                    Text(
                                        when (cc) {
                                            ConClaveMode.PIN -> "Cl@ve PIN"
                                            ConClaveMode.PERMANENTE -> "Permanente"
                                            ConClaveMode.CERTIFICADO -> "Cert. / eID"
                                        }
                                    )
                                },
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("ccmode_${cc.wire.lowercase()}")
                            )
                        }
                    }
                    if (activeProfile.ccmode == ConClaveMode.CERTIFICADO.wire) {
                        Spacer(Modifier.height(8.dp))
                        OutlinedTextField(
                            value = activeProfile.certText,
                            onValueChange = { onUpdateProfile(activeProfile.copy(certText = it)) },
                            label = { Text("Texto del Certificado") },
                            placeholder = { Text("ej: GARCIA LOPEZ") },
                            singleLine = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("cert_text_input")
                        )
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            // Personal Data Card + Smart Paste
            SectionCard(title = "Datos Personales (Smart Paste)", icon = { Icon(Icons.Default.Badge, null) }) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedTextField(
                        value = activeProfile.nie,
                        onValueChange = { raw ->
                            if (raw.length - activeProfile.nie.length > 3) {
                                val parsed = SmartPasteParser.parse(raw)
                                val nextDoc = parsed.doc ?: activeProfile.nie
                                val nextName = parsed.name ?: activeProfile.nombre
                                onUpdateProfile(activeProfile.copy(nie = nextDoc, nombre = nextName))
                                smartPasteNote = "Smart Paste: ${nextDoc.ifBlank { "-" }} · ${nextName.ifBlank { "-" }}"
                            } else {
                                onUpdateProfile(activeProfile.copy(nie = raw.uppercase()))
                            }
                        },
                        label = { Text("NIE / DNI / Pasaporte") },
                        placeholder = { Text("X1234567A") },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("nie_input")
                    )
                    FilledTonalButton(
                        onClick = {
                            val clipText = clipboard.getText()?.text.orEmpty()
                            if (clipText.isNotBlank()) {
                                val parsed = SmartPasteParser.parse(clipText)
                                val nextDoc = parsed.doc ?: activeProfile.nie
                                val nextName = parsed.name ?: activeProfile.nombre
                                onUpdateProfile(activeProfile.copy(nie = nextDoc, nombre = nextName))
                                smartPasteNote = "Pegado: ${parsed.doc ?: "sin NIE"} | ${parsed.name ?: "sin nombre"}"
                            } else {
                                smartPasteNote = "Portapapeles vacío"
                            }
                        },
                        modifier = Modifier.testTag("smart_paste_btn")
                    ) {
                        Icon(Icons.Default.ContentPaste, contentDescription = "Pegado inteligente")
                        Spacer(Modifier.width(4.dp))
                        Text("Pegar")
                    }
                }

                if (!smartPasteNote.isNullOrBlank()) {
                    Text(
                        text = smartPasteNote!!,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.tertiary,
                        modifier = Modifier.padding(top = 4.dp)
                    )
                }

                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = activeProfile.nombre,
                        onValueChange = { onUpdateProfile(activeProfile.copy(nombre = it.uppercase())) },
                        label = { Text("Nombre") },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("nombre_input")
                    )
                    OutlinedTextField(
                        value = activeProfile.ap1,
                        onValueChange = { onUpdateProfile(activeProfile.copy(ap1 = it.uppercase())) },
                        label = { Text("Apellido 1") },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("ap1_input")
                    )
                }

                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = activeProfile.ap2,
                        onValueChange = { onUpdateProfile(activeProfile.copy(ap2 = it.uppercase())) },
                        label = { Text("Apellido 2") },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("ap2_input")
                    )
                    OutlinedTextField(
                        value = activeProfile.fnac,
                        onValueChange = { onUpdateProfile(activeProfile.copy(fnac = it)) },
                        label = { Text("Año / Fecha Nac.") },
                        placeholder = { Text("2003 o DD/MM/AAAA") },
                        singleLine = true,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("fnac_input")
                    )
                }

                Spacer(Modifier.height(8.dp))
                PickerFieldButton(
                    label = "País Nacionalidad",
                    value = activeProfile.pais,
                    placeholder = "ANGOLA",
                    onClick = { openDialog = ProfileDialog.PAIS },
                    testTag = "pais_picker_btn"
                )

                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PickerFieldButton(
                        label = "Teléfono",
                        value = activeProfile.tel,
                        placeholder = "Seleccionar...",
                        onClick = { openDialog = ProfileDialog.TEL },
                        leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null) },
                        modifier = Modifier.weight(1f),
                        testTag = "tel_picker_btn"
                    )
                    PickerFieldButton(
                        label = "Email",
                        value = activeProfile.email,
                        placeholder = "Seleccionar...",
                        onClick = { openDialog = ProfileDialog.EMAIL },
                        leadingIcon = { Icon(Icons.Default.Email, contentDescription = null) },
                        modifier = Modifier.weight(1f),
                        testTag = "email_picker_btn"
                    )
                }
            }

            Spacer(Modifier.height(12.dp))

            // Date Ranges Card
            SectionCard(title = "Rango de Fechas (Libre y Cita)", icon = { Icon(Icons.Default.CalendarMonth, null) }) {
                Text("Libre (DD/MM/YYYY)", style = MaterialTheme.typography.labelLarge)
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PickerFieldButton(
                        label = "Inicio Libre",
                        value = activeProfile.s4s,
                        placeholder = "DD/MM/YYYY",
                        onClick = { openDialog = ProfileDialog.DATE_LIBRE_START },
                        modifier = Modifier.weight(1f),
                        testTag = "libre_start_btn"
                    )
                    PickerFieldButton(
                        label = "Fin Libre",
                        value = activeProfile.s4e,
                        placeholder = "DD/MM/YYYY",
                        onClick = { openDialog = ProfileDialog.DATE_LIBRE_END },
                        modifier = Modifier.weight(1f),
                        testTag = "libre_end_btn"
                    )
                }
                Spacer(Modifier.height(10.dp))
                Text("Cita Cards (DD/MM/YYYY)", style = MaterialTheme.typography.labelLarge)
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PickerFieldButton(
                        label = "Inicio Cita",
                        value = activeProfile.c4s,
                        placeholder = "DD/MM/YYYY",
                        onClick = { openDialog = ProfileDialog.DATE_CITA_START },
                        modifier = Modifier.weight(1f),
                        testTag = "cita_start_btn"
                    )
                    PickerFieldButton(
                        label = "Fin Cita",
                        value = activeProfile.c4e,
                        placeholder = "DD/MM/YYYY",
                        onClick = { openDialog = ProfileDialog.DATE_CITA_END },
                        modifier = Modifier.weight(1f),
                        testTag = "cita_end_btn"
                    )
                }
            }

            Spacer(Modifier.height(12.dp))

            // Timing & Delays Card
            SectionCard(title = "Tiempos y Captcha (ms)", icon = { Icon(Icons.Default.Schedule, null) }) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NumberField(
                        label = "Date Range ms",
                        value = activeProfile.delayDate.toString(),
                        onValueChange = { v ->
                            onUpdateProfile(activeProfile.copy(delayDate = v.toIntOrNull() ?: 3000))
                        },
                        modifier = Modifier.weight(1f)
                    )
                    NumberField(
                        label = "Sig. Email ms",
                        value = activeProfile.step8SigMs?.toString().orEmpty(),
                        placeholder = "1100",
                        onValueChange = { v ->
                            onUpdateProfile(activeProfile.copy(step8SigMs = v.toIntOrNull()))
                        },
                        modifier = Modifier.weight(1f)
                    )
                }
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NumberField(
                        label = "Tel Paste ms",
                        value = activeProfile.telPasteMs?.toString().orEmpty(),
                        placeholder = "180",
                        onValueChange = { v -> onUpdateProfile(activeProfile.copy(telPasteMs = v.toIntOrNull())) },
                        modifier = Modifier.weight(1f)
                    )
                    NumberField(
                        label = "Tel Remove ms",
                        value = activeProfile.telRemoveMs?.toString().orEmpty(),
                        placeholder = "180",
                        onValueChange = { v -> onUpdateProfile(activeProfile.copy(telRemoveMs = v.toIntOrNull())) },
                        modifier = Modifier.weight(1f)
                    )
                }
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NumberField(
                        label = "Tel Retype ms",
                        value = activeProfile.telRetypeMs?.toString().orEmpty(),
                        placeholder = "180",
                        onValueChange = { v -> onUpdateProfile(activeProfile.copy(telRetypeMs = v.toIntOrNull())) },
                        modifier = Modifier.weight(1f)
                    )
                    NumberField(
                        label = "Email Paste ms",
                        value = activeProfile.emailPasteMs?.toString().orEmpty(),
                        placeholder = "160",
                        onValueChange = { v -> onUpdateProfile(activeProfile.copy(emailPasteMs = v.toIntOrNull())) },
                        modifier = Modifier.weight(1f)
                    )
                }
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NumberField(
                        label = "NIE Speed ms",
                        value = activeProfile.delayNieSpeed?.toString().orEmpty(),
                        placeholder = "100",
                        onValueChange = { v -> onUpdateProfile(activeProfile.copy(delayNieSpeed = v.toIntOrNull())) },
                        modifier = Modifier.weight(1f)
                    )
                    NumberField(
                        label = "NIE After ms",
                        value = activeProfile.delayNieAfter?.toString().orEmpty(),
                        placeholder = "500",
                        onValueChange = { v -> onUpdateProfile(activeProfile.copy(delayNieAfter = v.toIntOrNull())) },
                        modifier = Modifier.weight(1f)
                    )
                }
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = activeProfile.captchaKey,
                    onValueChange = { onUpdateProfile(activeProfile.copy(captchaKey = it.trim())) },
                    label = { Text("2Captcha API Key") },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("captcha_key_input")
                )
            }

            Spacer(Modifier.height(14.dp))

            Button(
                onClick = onSaveAll,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
                    .testTag("save_all_profiles_btn")
            ) {
                Icon(Icons.Default.Save, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.btn_save_all), fontWeight = FontWeight.Bold)
            }

            Spacer(Modifier.height(24.dp))
        }
    }

    when (openDialog) {
        ProfileDialog.PROVINCIA -> SearchableListPickerDialog(
            title = "Selecciona Provincia",
            items = SpainCatalog.PROVINCIAS,
            selectedItem = activeProfile.provinciaText,
            onSelect = { prov ->
                onUpdateProfile(activeProfile.copy(provinciaText = prov))
                openDialog = ProfileDialog.NONE
            },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.TRAMITE -> TramitePickerDialog(
            provincia = activeProfile.provinciaText,
            selectedTramite = activeProfile.tramiteText,
            onSelect = { tram ->
                onUpdateProfile(activeProfile.copy(tramiteText = tram))
                openDialog = ProfileDialog.NONE
            },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.OFICINA2 -> SearchableListPickerDialog(
            title = if (activeProfile.provinciaText.isNotBlank()) "Oficina Step 2 — ${activeProfile.provinciaText}"
            else "Selecciona Provincia primero",
            items = state.oficinasByProv[activeProfile.provinciaText] ?: emptyList(),
            selectedItem = activeProfile.oficina2,
            emptyHint = if (activeProfile.provinciaText.isBlank()) "Selecciona una Provincia arriba primero."
            else "Sin oficinas guardadas. Toca '+ Añadir Oficina'.",
            canAdd = activeProfile.provinciaText.isNotBlank(),
            addLabel = "Añadir Oficina",
            onAdd = { v -> onAddOficina2(activeProfile.provinciaText, v) },
            onRemove = { v -> onRemoveOficina2(activeProfile.provinciaText, v) },
            onSelect = { v ->
                onUpdateProfile(activeProfile.copy(oficina2 = v))
                openDialog = ProfileDialog.NONE
            },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.PAIS -> SearchableListPickerDialog(
            title = "País Nacionalidad",
            items = SpainCatalog.COUNTRIES,
            selectedItem = activeProfile.pais,
            onSelect = { p ->
                onUpdateProfile(activeProfile.copy(pais = p))
                openDialog = ProfileDialog.NONE
            },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.TEL -> SearchableListPickerDialog(
            title = "Selecciona Teléfono",
            items = state.phoneList,
            selectedItem = activeProfile.tel,
            canAdd = true,
            addLabel = "Añadir Tel",
            onAdd = onAddPhone,
            onRemove = onRemovePhone,
            onSelect = { t ->
                onUpdateProfile(activeProfile.copy(tel = t))
                openDialog = ProfileDialog.NONE
            },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.EMAIL -> SearchableListPickerDialog(
            title = "Selecciona Email",
            items = state.emailList,
            selectedItem = activeProfile.email,
            canAdd = true,
            addLabel = "Añadir Email",
            onAdd = onAddEmail,
            onRemove = onRemoveEmail,
            onSelect = { e ->
                onUpdateProfile(activeProfile.copy(email = e))
                openDialog = ProfileDialog.NONE
            },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.DATE_LIBRE_START -> CitaDatePickerDialog(
            title = "Inicio Rango Libre",
            initialDateDdMmYyyy = activeProfile.s4s,
            onConfirmDate = { onUpdateProfile(activeProfile.copy(s4s = it)) },
            onClearDate = { onUpdateProfile(activeProfile.copy(s4s = "")) },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.DATE_LIBRE_END -> CitaDatePickerDialog(
            title = "Fin Rango Libre",
            initialDateDdMmYyyy = activeProfile.s4e,
            onConfirmDate = { onUpdateProfile(activeProfile.copy(s4e = it)) },
            onClearDate = { onUpdateProfile(activeProfile.copy(s4e = "")) },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.DATE_CITA_START -> CitaDatePickerDialog(
            title = "Inicio Rango Cita",
            initialDateDdMmYyyy = activeProfile.c4s,
            onConfirmDate = { onUpdateProfile(activeProfile.copy(c4s = it)) },
            onClearDate = { onUpdateProfile(activeProfile.copy(c4s = "")) },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.DATE_CITA_END -> CitaDatePickerDialog(
            title = "Fin Rango Cita",
            initialDateDdMmYyyy = activeProfile.c4e,
            onConfirmDate = { onUpdateProfile(activeProfile.copy(c4e = it)) },
            onClearDate = { onUpdateProfile(activeProfile.copy(c4e = "")) },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.CONFIRM_CLEAR_PERSONAL -> ConfirmActionDialog(
            title = "Limpiar datos personales",
            message = "¿Seguro que quieres borrar NIE, Nombre, Apellidos y Fecha de Nacimiento de P${(state.activeGlobalIdx % 8) + 1}?",
            confirmText = "Borrar",
            onConfirm = { onClearPersonal(state.activeGlobalIdx) },
            onDismiss = { openDialog = ProfileDialog.NONE }
        )
        ProfileDialog.NONE -> Unit
    }
}

@Composable
private fun SectionCard(
    title: String,
    icon: @Composable () -> Unit,
    content: @Composable () -> Unit
) {
    Card(
        shape = MaterialTheme.shapes.medium,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                icon()
                Spacer(Modifier.width(8.dp))
                Text(title, style = MaterialTheme.typography.titleMedium)
            }
            Spacer(Modifier.height(10.dp))
            content()
        }
    }
}

@Composable
private fun PickerFieldButton(
    label: String,
    value: String,
    placeholder: String,
    onClick: () -> Unit,
    testTag: String,
    modifier: Modifier = Modifier,
    leadingIcon: (@Composable () -> Unit)? = null
) {
    OutlinedButton(
        onClick = onClick,
        shape = MaterialTheme.shapes.small,
        modifier = modifier
            .fillMaxWidth()
            .testTag(testTag)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            if (leadingIcon != null) {
                leadingIcon()
                Spacer(Modifier.width(8.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = value.ifBlank { placeholder },
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (value.isBlank()) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Icon(Icons.Default.ExpandMore, contentDescription = null)
        }
    }
}

@Composable
private fun NumberField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = ""
) {
    OutlinedTextField(
        value = value,
        onValueChange = { next -> onValueChange(next.filter { it.isDigit() }) },
        label = { Text(label) },
        placeholder = if (placeholder.isNotEmpty()) { { Text(placeholder) } } else null,
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = modifier
    )
}
