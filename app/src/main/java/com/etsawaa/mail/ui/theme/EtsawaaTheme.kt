package com.etsawaa.mail.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.R
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.ThemeMode

@Immutable
data class EtsawaaPalette(
    val isDark: Boolean,
    val brandPrimary: Color,
    val brandAction: Color,
    val brandActionText: Color,
    val brandActionPressed: Color,
    val brandInk: Color,
    val brandSoft: Color,
    val surfaceBackground: Color,
    val surfaceCard: Color,
    val surfaceElevated: Color,
    val textPrimary: Color,
    val textBody: Color,
    val textMuted: Color,
    val textFaint: Color,
    val borderSubtle: Color,
    val borderStrong: Color,
    val statusSuccess: Color,
    val statusSuccessSoft: Color,
    val statusWarning: Color,
    val statusWarningSoft: Color,
    val statusDanger: Color,
    val statusDangerSoft: Color,
    val avatarReadBg: Color,
)

val LightEtsawaaPalette = EtsawaaPalette(
    isDark = false,
    brandPrimary = Color(0xFFF30609),
    brandAction = Color(0xFFBE0404),
    brandActionText = Color(0xFFBE0404),
    brandActionPressed = Color(0xFF8D0504),
    brandInk = Color(0xFF510504),
    brandSoft = Color(0xFFFFF4F4),
    surfaceBackground = Color(0xFFF7F7F8),
    surfaceCard = Color(0xFFFFFFFF),
    surfaceElevated = Color(0xFFFAFAFA),
    textPrimary = Color(0xFF111111),
    textBody = Color(0xFF2B2B2B),
    textMuted = Color(0xFF6B6B6B),
    textFaint = Color(0xFF9CA3AF),
    borderSubtle = Color(0xFFE6E6E6),
    borderStrong = Color(0xFFCFCFCF),
    statusSuccess = Color(0xFF15803D),
    statusSuccessSoft = Color(0xFFDCFCE7),
    statusWarning = Color(0xFF92400E),
    statusWarningSoft = Color(0xFFFEF3C7),
    statusDanger = Color(0xFFBE0404),
    statusDangerSoft = Color(0xFFFEE2E2),
    avatarReadBg = Color(0xFF111111),
)

val DarkEtsawaaPalette = EtsawaaPalette(
    isDark = true,
    brandPrimary = Color(0xFFFF3B3F),
    brandAction = Color(0xFFE02424),
    brandActionText = Color(0xFFFF6B70),
    brandActionPressed = Color(0xFF9B1C1C),
    brandInk = Color(0xFF3B0A0A),
    brandSoft = Color(0xFF2B1416),
    surfaceBackground = Color(0xFF0E1015),
    surfaceCard = Color(0xFF161922),
    surfaceElevated = Color(0xFF1E222E),
    textPrimary = Color(0xFFF3F4F6),
    textBody = Color(0xFFD1D5DB),
    textMuted = Color(0xFF9CA3AF),
    textFaint = Color(0xFF6B7280),
    borderSubtle = Color(0xFF252A36),
    borderStrong = Color(0xFF383F52),
    statusSuccess = Color(0xFF4ADE80),
    statusSuccessSoft = Color(0xFF132A1C),
    statusWarning = Color(0xFFFBBF24),
    statusWarningSoft = Color(0xFF2C2210),
    statusDanger = Color(0xFFF87171),
    statusDangerSoft = Color(0xFF2D1416),
    avatarReadBg = Color(0xFF2A3040),
)

val LocalEtsawaaPalette = staticCompositionLocalOf { LightEtsawaaPalette }

val CairoFontFamily = FontFamily(
    Font(R.font.cairo_regular, FontWeight.Normal),
    Font(R.font.cairo_medium, FontWeight.Medium),
    Font(R.font.cairo_semibold, FontWeight.SemiBold),
    Font(R.font.cairo_bold, FontWeight.Bold),
)

private val BasePlatformStyle = PlatformTextStyle(includeFontPadding = false)

val EtsawaaTypography = Typography(
    headlineMedium = TextStyle(
        fontFamily = CairoFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 24.sp,
        lineHeight = 32.sp,
        platformStyle = BasePlatformStyle,
    ),
    headlineSmall = TextStyle(
        fontFamily = CairoFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 20.sp,
        lineHeight = 28.sp,
        platformStyle = BasePlatformStyle,
    ),
    titleLarge = TextStyle(
        fontFamily = CairoFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 18.sp,
        lineHeight = 26.sp,
        platformStyle = BasePlatformStyle,
    ),
    titleMedium = TextStyle(
        fontFamily = CairoFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 22.sp,
        platformStyle = BasePlatformStyle,
    ),
    bodyLarge = TextStyle(
        fontFamily = CairoFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 23.sp,
        platformStyle = BasePlatformStyle,
    ),
    bodyMedium = TextStyle(
        fontFamily = CairoFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        platformStyle = BasePlatformStyle,
    ),
    labelLarge = TextStyle(
        fontFamily = CairoFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        platformStyle = BasePlatformStyle,
    ),
    bodySmall = TextStyle(
        fontFamily = CairoFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 12.5.sp,
        lineHeight = 18.sp,
        platformStyle = BasePlatformStyle,
    ),
    labelSmall = TextStyle(
        fontFamily = CairoFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontFeatureSettings = "tnum",
        platformStyle = BasePlatformStyle,
    ),
)

@Composable
fun EtsawaaTheme(
    themeMode: ThemeMode = ThemeMode.LIGHT,
    language: AppLang = AppLang.EN,
    content: @Composable () -> Unit,
) {
    val useDark = when (themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val palette = if (useDark) DarkEtsawaaPalette else LightEtsawaaPalette
    val colorScheme = if (useDark) {
        darkColorScheme(
            primary = palette.brandAction,
            onPrimary = Color.White,
            primaryContainer = palette.brandSoft,
            onPrimaryContainer = palette.textPrimary,
            secondary = palette.brandActionText,
            background = palette.surfaceBackground,
            onBackground = palette.textBody,
            surface = palette.surfaceCard,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.surfaceElevated,
            onSurfaceVariant = palette.textMuted,
            outline = palette.borderStrong,
            outlineVariant = palette.borderSubtle,
            error = palette.statusDanger,
        )
    } else {
        lightColorScheme(
            primary = palette.brandAction,
            onPrimary = Color.White,
            primaryContainer = palette.brandSoft,
            onPrimaryContainer = palette.textPrimary,
            secondary = palette.brandActionText,
            background = palette.surfaceBackground,
            onBackground = palette.textBody,
            surface = palette.surfaceCard,
            onSurface = palette.textPrimary,
            surfaceVariant = palette.surfaceElevated,
            onSurfaceVariant = palette.textMuted,
            outline = palette.borderStrong,
            outlineVariant = palette.borderSubtle,
            error = palette.statusDanger,
        )
    }
    val layoutDirection = if (language == AppLang.AR) LayoutDirection.Rtl else LayoutDirection.Ltr

    CompositionLocalProvider(
        LocalEtsawaaPalette provides palette,
        LocalLayoutDirection provides layoutDirection,
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = EtsawaaTypography,
            content = content,
        )
    }
}
