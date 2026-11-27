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
    // Team app design: dark hero band, amber accent, floating nav pill.
    val hero: Color,
    val heroText: Color,
    val heroMuted: Color,
    val heroChip: Color,
    val accent: Color,
    val onAccent: Color,
    val navBar: Color,
    val navInactive: Color,
    val statusInfo: Color,
    val statusInfoSoft: Color,
)

val LightEtsawaaPalette = EtsawaaPalette(
    isDark = false,
    brandPrimary = Color(0xFFD0201A),
    brandAction = Color(0xFFD0201A),
    brandActionText = Color(0xFFB0170F),
    brandActionPressed = Color(0xFFA3150F),
    brandInk = Color(0xFF17120F),
    brandSoft = Color(0xFFFBE3E0),
    surfaceBackground = Color(0xFFF5F1EC),
    surfaceCard = Color(0xFFFFFFFF),
    surfaceElevated = Color(0xFFFBF8F5),
    textPrimary = Color(0xFF17120F),
    textBody = Color(0xFF2E2622),
    textMuted = Color(0xFF6E6460),
    textFaint = Color(0xFF8F847E),
    borderSubtle = Color(0xFFEDE6DF),
    borderStrong = Color(0xFFD9CFC7),
    statusSuccess = Color(0xFF1F7A45),
    statusSuccessSoft = Color(0xFFDDF3E4),
    statusWarning = Color(0xFF7A4D00),
    statusWarningSoft = Color(0xFFFDE9B8),
    statusDanger = Color(0xFFB0170F),
    statusDangerSoft = Color(0xFFFBE3E0),
    avatarReadBg = Color(0xFF17120F),
    hero = Color(0xFF17120F),
    heroText = Color(0xFFFFFFFF),
    heroMuted = Color(0xFFC9BEB8),
    heroChip = Color(0x1FFFFFFF),
    accent = Color(0xFFF2B544),
    onAccent = Color(0xFF17120F),
    navBar = Color(0xFF17120F),
    navInactive = Color(0xFFB9AEA8),
    statusInfo = Color(0xFF3F63A8),
    statusInfoSoft = Color(0xFFE3EAF7),
)

val DarkEtsawaaPalette = EtsawaaPalette(
    isDark = true,
    brandPrimary = Color(0xFFE0362F),
    brandAction = Color(0xFFD42A23),
    brandActionText = Color(0xFFFF8A82),
    brandActionPressed = Color(0xFFB8241E),
    brandInk = Color(0xFFF7F2EE),
    brandSoft = Color(0xFF3A1A17),
    surfaceBackground = Color(0xFF100C0A),
    surfaceCard = Color(0xFF1C1613),
    surfaceElevated = Color(0xFF251E1A),
    textPrimary = Color(0xFFF7F2EE),
    textBody = Color(0xFFE2D9D3),
    textMuted = Color(0xFFADA29B),
    textFaint = Color(0xFF8C817B),
    borderSubtle = Color(0xFF2C241F),
    borderStrong = Color(0xFF3D332D),
    statusSuccess = Color(0xFF5BD08A),
    statusSuccessSoft = Color(0xFF13291C),
    statusWarning = Color(0xFFF2B544),
    statusWarningSoft = Color(0xFF2E2410),
    statusDanger = Color(0xFFFF8A82),
    statusDangerSoft = Color(0xFF341614),
    avatarReadBg = Color(0xFF3A302A),
    hero = Color(0xFF231A16),
    heroText = Color(0xFFFFFFFF),
    heroMuted = Color(0xFFC0B5AF),
    heroChip = Color(0x1FFFFFFF),
    accent = Color(0xFFF2B544),
    onAccent = Color(0xFF17120F),
    navBar = Color(0xFF2A211D),
    navInactive = Color(0xFFB3A7A0),
    statusInfo = Color(0xFF9DB6EC),
    statusInfoSoft = Color(0xFF1A2233),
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
        fontSize = 26.sp,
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
    themeMode: ThemeMode = ThemeMode.SYSTEM,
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
