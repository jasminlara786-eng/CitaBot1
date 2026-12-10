package com.example.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.ui.theme.LocalPanelColors

@Composable
fun PanelHeaderBanner(
    onSyncRelay: () -> Unit,
    onToggleTheme: () -> Unit,
    modifier: Modifier = Modifier
) {
    val pc = LocalPanelColors.current
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(
                Brush.horizontalGradient(
                    colors = listOf(pc.headerStart, pc.headerEnd)
                )
            )
            .padding(horizontal = 12.dp, vertical = 10.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = "🇪🇸 Cita Bot v3.0 — Police · Immigration · Regularization",
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            Spacer(Modifier.width(6.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Surface(
                    onClick = onToggleTheme,
                    color = Color.Black.copy(alpha = 0.28f),
                    shape = RoundedCornerShape(8.dp),
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.25f)),
                    modifier = Modifier.testTag("panel_theme_toggle_btn")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = if (pc.isDark) Icons.Default.LightMode else Icons.Default.DarkMode,
                            contentDescription = if (pc.isDark) "Switch to Light theme" else "Switch to Dark theme",
                            tint = Color(0xFFFDE047),
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(Modifier.width(4.dp))
                        Text(
                            text = if (pc.isDark) "Light" else "Dark",
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
                Surface(
                    onClick = onSyncRelay,
                    color = Color.Black.copy(alpha = 0.28f),
                    shape = RoundedCornerShape(8.dp),
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.25f)),
                    modifier = Modifier.testTag("panel_sync_relay_btn")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.Sync,
                            contentDescription = "Sync with Kiwi / Lemur Relay",
                            tint = Color(0xFF34D399),
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(Modifier.width(4.dp))
                        Text("Sync", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
        Spacer(Modifier.height(3.dp))
        Text(
            text = "8 Profiles — 4 Persons (Fahad·Tayyab·Adnan·Waqar) × 8 Profiles Each · Next Delay",
            color = Color.White.copy(alpha = 0.85f),
            fontSize = 11.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
        Spacer(Modifier.height(7.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            HeaderBadgePill("🚓 POLICE", pc.emerald)
            HeaderBadgePill("🏛 IMMIGRATION", pc.blueAccent)
            HeaderBadgePill("📜 REGULAR.", pc.violet)
            HeaderBadgePill("✓ CAPTCHA", pc.amber)
            HeaderBadgePill("✓ LIBRE+YES", pc.red)
        }
    }
}

@Composable
private fun HeaderBadgePill(text: String, bgColor: Color) {
    Surface(
        color = bgColor,
        shape = RoundedCornerShape(999.dp)
    ) {
        Text(
            text = text,
            color = Color.White,
            fontSize = 10.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
        )
    }
}

@Composable
fun PanelSectionCard(
    borderColor: Color,
    modifier: Modifier = Modifier,
    containerColor: Color = LocalPanelColors.current.cardBg,
    content: @Composable ColumnScope.() -> Unit
) {
    Surface(
        color = containerColor,
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.dp, borderColor.copy(alpha = 0.6f)),
        modifier = modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            content = content
        )
    }
}

@Composable
fun PanelCheckboxRow(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    label: String,
    labelColor: Color = LocalPanelColors.current.textPrimary,
    testTag: String,
    modifier: Modifier = Modifier
) {
    val pc = LocalPanelColors.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(6.dp))
            .clickable { onCheckedChange(!checked) }
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Checkbox(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = CheckboxDefaults.colors(
                checkedColor = pc.blueAccent,
                uncheckedColor = pc.textMuted,
                checkmarkColor = Color.White
            ),
            modifier = Modifier
                .size(28.dp)
                .testTag(testTag)
        )
        Spacer(Modifier.width(6.dp))
        Text(
            text = label,
            color = labelColor,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            lineHeight = 15.sp
        )
    }
}

@Composable
fun PanelDarkTextField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    singleLine: Boolean = true,
    minLines: Int = 1,
    maxLines: Int = if (singleLine) 1 else 6,
    numericOnly: Boolean = false,
    uppercase: Boolean = false,
    monospace: Boolean = false,
    keyboardType: KeyboardType = if (numericOnly) KeyboardType.Number else KeyboardType.Text,
    testTag: String = ""
) {
    val pc = LocalPanelColors.current
    val shape = RoundedCornerShape(8.dp)
    val focusRequester = remember { FocusRequester() }
    var textFieldValue by remember {
        mutableStateOf(TextFieldValue(text = value, selection = TextRange(value.length)))
    }
    var lastEmitted by remember { mutableStateOf(value) }

    LaunchedEffect(value) {
        if (value != textFieldValue.text && value != lastEmitted) {
            lastEmitted = value
            textFieldValue = TextFieldValue(
                text = value,
                selection = TextRange(value.length)
            )
        } else if (value == lastEmitted && textFieldValue.text != value) {
            textFieldValue = textFieldValue.copy(
                text = value,
                selection = TextRange(
                    textFieldValue.selection.start.coerceIn(0, value.length),
                    textFieldValue.selection.end.coerceIn(0, value.length)
                )
            )
        }
    }

    val effectiveKeyboardOptions = when {
        numericOnly -> KeyboardOptions(keyboardType = KeyboardType.Number)
        uppercase -> KeyboardOptions(
            keyboardType = keyboardType,
            capitalization = KeyboardCapitalization.Characters
        )
        else -> KeyboardOptions(keyboardType = keyboardType)
    }

    BasicTextField(
        value = textFieldValue,
        onValueChange = { next ->
            val filtered = if (numericOnly) next.text.filter { it.isDigit() } else next.text
            val normalized = if (uppercase) filtered.uppercase() else filtered
            val adjustedSelection = if (normalized.length != next.text.length) {
                val clamped = normalized.length.coerceAtLeast(0)
                TextRange(
                    next.selection.start.coerceIn(0, clamped),
                    next.selection.end.coerceIn(0, clamped)
                )
            } else {
                next.selection
            }
            textFieldValue = next.copy(
                text = normalized,
                selection = adjustedSelection
            )
            if (normalized != lastEmitted) {
                lastEmitted = normalized
                onValueChange(normalized)
            }
        },
        singleLine = singleLine,
        minLines = minLines,
        maxLines = maxLines,
        keyboardOptions = effectiveKeyboardOptions,
        textStyle = TextStyle(
            color = pc.textPrimary,
            fontSize = 13.sp,
            fontFamily = if (monospace) FontFamily.Monospace else FontFamily.Default
        ),
        cursorBrush = SolidColor(pc.cyanBright),
        modifier = modifier
            .focusRequester(focusRequester)
            .clip(shape)
            .background(pc.inputBg)
            .border(1.dp, pc.inputBorder, shape)
            .heightIn(min = if (singleLine) 44.dp else 96.dp)
            .clickable { focusRequester.requestFocus() }
            .then(if (testTag.isNotEmpty()) Modifier.testTag(testTag) else Modifier),
        decorationBox = { innerTextField ->
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 10.dp),
                contentAlignment = if (singleLine) Alignment.CenterStart else Alignment.TopStart
            ) {
                if (textFieldValue.text.isEmpty() && placeholder.isNotEmpty()) {
                    Text(
                        text = placeholder,
                        color = pc.textDim,
                        fontSize = 12.sp,
                        fontFamily = if (monospace) FontFamily.Monospace else FontFamily.Default,
                        maxLines = if (singleLine) 1 else 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                innerTextField()
            }
        }
    )
}

@Composable
fun PanelPickerBox(
    value: String,
    placeholder: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    showArrow: Boolean = true,
    trailing: (@Composable () -> Unit)? = null,
    testTag: String = ""
) {
    val pc = LocalPanelColors.current
    val shape = RoundedCornerShape(8.dp)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(pc.inputBg)
            .border(1.dp, pc.inputBorder, shape)
            .clickable(onClick = onClick)
            .heightIn(min = 42.dp)
            .padding(horizontal = 10.dp, vertical = 8.dp)
            .then(if (testTag.isNotEmpty()) Modifier.testTag(testTag) else Modifier),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = value.ifBlank { placeholder },
            color = if (value.isBlank()) pc.textDim else pc.textPrimary,
            fontSize = 12.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f)
        )
        if (trailing != null) {
            Spacer(Modifier.width(6.dp))
            trailing()
        } else if (showArrow) {
            Icon(
                Icons.Default.ExpandMore,
                contentDescription = null,
                tint = pc.textMuted,
                modifier = Modifier.size(16.dp)
            )
        }
    }
}

@Composable
fun PanelDarkButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    containerColor: Color = LocalPanelColors.current.inputBg,
    borderColor: Color = LocalPanelColors.current.inputBorder,
    textColor: Color = LocalPanelColors.current.textPrimary,
    enabled: Boolean = true,
    testTag: String = ""
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(8.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = textColor,
            disabledContainerColor = containerColor.copy(alpha = 0.5f),
            disabledContentColor = textColor.copy(alpha = 0.5f)
        ),
        border = BorderStroke(1.dp, borderColor),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
        modifier = modifier
            .heightIn(min = 40.dp)
            .then(if (testTag.isNotEmpty()) Modifier.testTag(testTag) else Modifier)
    ) {
        Text(
            text = text,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
fun PanelSectionTitleWithPill(
    title: String,
    titleColor: Color,
    pillText: String? = null,
    pillColor: Color = LocalPanelColors.current.cyanBright
) {
    val pc = LocalPanelColors.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(
            text = title,
            color = titleColor,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            letterSpacing = 0.5.sp
        )
        if (!pillText.isNullOrBlank()) {
            Surface(
                color = pc.inputBg,
                shape = RoundedCornerShape(999.dp),
                border = BorderStroke(1.dp, pc.inputBorder)
            ) {
                Text(
                    text = pillText,
                    color = pillColor,
                    fontSize = 10.sp,
                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                )
            }
        }
    }
}

@Composable
fun PanelFieldCaption(text: String) {
    val pc = LocalPanelColors.current
    Text(
        text = text,
        color = pc.textMuted,
        fontSize = 10.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 0.4.sp,
        modifier = Modifier.padding(bottom = 4.dp)
    )
}
