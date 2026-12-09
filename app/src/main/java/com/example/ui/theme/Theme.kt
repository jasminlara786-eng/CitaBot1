package com.example.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

@Immutable
data class PanelPalette(
    val isDark: Boolean,
    val bg: Color,
    val cardBg: Color,
    val inputBg: Color,
    val inputBorder: Color,
    val headerStart: Color,
    val headerEnd: Color,
    val textPrimary: Color,
    val textMuted: Color,
    val textDim: Color,
    val emerald: Color,
    val emeraldBright: Color,
    val emeraldBg: Color,
    val violet: Color,
    val violetBright: Color,
    val violetBg: Color,
    val cyan: Color,
    val cyanBright: Color,
    val amber: Color,
    val amberBright: Color,
    val red: Color,
    val orangeCtaStart: Color,
    val orangeCtaEnd: Color,
    val blueAccent: Color
)

val DarkPanelPalette = PanelPalette(
    isDark = true,
    bg = PanelBg,
    cardBg = PanelCardBg,
    inputBg = PanelInputBg,
    inputBorder = PanelInputBorder,
    headerStart = PanelHeaderStart,
    headerEnd = PanelHeaderEnd,
    textPrimary = PanelTextPrimary,
    textMuted = PanelTextMuted,
    textDim = PanelTextDim,
    emerald = PanelEmerald,
    emeraldBright = PanelEmeraldBright,
    emeraldBg = PanelEmeraldBg,
    violet = PanelViolet,
    violetBright = PanelVioletBright,
    violetBg = PanelVioletBg,
    cyan = PanelCyan,
    cyanBright = PanelCyanBright,
    amber = PanelAmber,
    amberBright = PanelAmberBright,
    red = PanelRed,
    orangeCtaStart = PanelOrangeCtaStart,
    orangeCtaEnd = PanelOrangeCtaEnd,
    blueAccent = PanelBlueAccent
)

val LightPanelPalette = PanelPalette(
    isDark = false,
    bg = PanelLightBg,
    cardBg = PanelLightCardBg,
    inputBg = PanelLightInputBg,
    inputBorder = PanelLightInputBorder,
    headerStart = PanelLightHeaderStart,
    headerEnd = PanelLightHeaderEnd,
    textPrimary = PanelLightTextPrimary,
    textMuted = PanelLightTextMuted,
    textDim = PanelLightTextDim,
    emerald = PanelLightEmerald,
    emeraldBright = PanelLightEmeraldBright,
    emeraldBg = PanelLightEmeraldBg,
    violet = PanelLightViolet,
    violetBright = PanelLightVioletBright,
    violetBg = PanelLightVioletBg,
    cyan = PanelLightCyan,
    cyanBright = PanelLightCyanBright,
    amber = PanelLightAmber,
    amberBright = PanelLightAmberBright,
    red = PanelLightRed,
    orangeCtaStart = PanelOrangeCtaStart,
    orangeCtaEnd = PanelOrangeCtaEnd,
    blueAccent = PanelLightBlueAccent
)

val LocalPanelColors = staticCompositionLocalOf { DarkPanelPalette }

private val LightColors = lightColorScheme(
    primary = CobaltPrimary,
    onPrimary = Color.White,
    primaryContainer = CobaltContainer,
    onPrimaryContainer = OnCobaltContainer,
    secondary = SaffronGold,
    onSecondary = Color.White,
    secondaryContainer = SaffronContainer,
    onSecondaryContainer = OnSaffronContainer,
    tertiary = EmeraldConfirm,
    onTertiary = Color.White,
    tertiaryContainer = EmeraldContainer,
    onTertiaryContainer = OnEmeraldContainer,
    error = AlertRed,
    onError = Color.White,
    errorContainer = AlertRedContainer,
    background = SurfaceLight,
    onBackground = Color(0xFF0F172A),
    surface = SurfaceCardLight,
    onSurface = Color(0xFF0F172A),
    surfaceVariant = SurfaceVariantLight,
    onSurfaceVariant = Color(0xFF475569),
    outline = OutlineLight
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF60A5FA),
    onPrimary = CobaltDeep,
    primaryContainer = Color(0xFF1E3A8A),
    onPrimaryContainer = Color(0xFFDBEAFE),
    secondary = SaffronBright,
    onSecondary = Color(0xFF271500),
    secondaryContainer = Color(0xFF543300),
    onSecondaryContainer = SaffronContainer,
    tertiary = EmeraldBright,
    onTertiary = Color(0xFF022C13),
    tertiaryContainer = Color(0xFF064E26),
    onTertiaryContainer = EmeraldContainer,
    error = Color(0xFFF87171),
    onError = Color(0xFF450A0A),
    errorContainer = Color(0xFF7F1D1D),
    background = SurfaceDark,
    onBackground = Color(0xFFE2E8F0),
    surface = SurfaceCardDark,
    onSurface = Color(0xFFE2E8F0),
    surfaceVariant = SurfaceVariantDark,
    onSurfaceVariant = Color(0xFF94A3B8),
    outline = OutlineDark
)

@Composable
fun CitaBotTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit
) {
    val context = LocalContext.current
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        darkTheme -> DarkColors
        else -> LightColors
    }
    val panelPalette = if (darkTheme) DarkPanelPalette else LightPanelPalette

    CompositionLocalProvider(LocalPanelColors provides panelPalette) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = CitaTypography,
            shapes = CitaShapes,
            content = content
        )
    }
}

