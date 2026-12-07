package com.etsawaa.mail.ui.theme

import com.etsawaa.mail.ui.components.LocalMailLanguage
import com.etsawaa.mail.platform.appTextStyle
import com.etsawaa.mail.resources.*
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
import org.jetbrains.compose.resources.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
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
    // Design 4: logo-red hero band, white accents on the hero, docked tab bar.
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
    brandPrimary = Color(0xFFD3121B),
    brandAction = Color(0xFFD3121B),
    brandActionText = Color(0xFFC0101A),
    brandActionPressed = Color(0xFFA50E16),
    brandInk = Color(0xFF1B1416),
    brandSoft = Color(0xFFFDECEC),
    surfaceBackground = Color(0xFFF5F3F3),
    surfaceCard = Color(0xFFFFFFFF),
    surfaceElevated = Color(0xFFF7F2F2),
    textPrimary = Color(0xFF1B1416),
    textBody = Color(0xFF2E2527),
    textMuted = Color(0xFF6B6062),
    textFaint = Color(0xFF776C6E),
    borderSubtle = Color(0xFFEEE6E6),
    borderStrong = Color(0xFFD9CDCE),
    statusSuccess = Color(0xFF15803D),
    statusSuccessSoft = Color(0xFFDCF3E4),
    statusWarning = Color(0xFF8A5A00),
    statusWarningSoft = Color(0xFFFEF1CC),
    statusDanger = Color(0xFFC0101A),
    statusDangerSoft = Color(0xFFFDECEC),
    avatarReadBg = Color(0xFF1B1416),
    hero = Color(0xFFD3121B),
    heroText = Color(0xFFFFFFFF),
    heroMuted = Color(0xFFFFE3E4),
    heroChip = Color(0x29FFFFFF),
    accent = Color(0xFFFFFFFF),
    onAccent = Color(0xFFC0101A),
    navBar = Color(0xFFFFFFFF),
    navInactive = Color(0xFF75696B),
    statusInfo = Color(0xFF1D4ED8),
    statusInfoSoft = Color(0xFFE5ECFB),
)

val DarkEtsawaaPalette = EtsawaaPalette(
    isDark = true,
    brandPrimary = Color(0xFFFF5A60),
    brandAction = Color(0xFFD3121B),
    brandActionText = Color(0xFFFF8A8F),
    brandActionPressed = Color(0xFFA50E16),
    brandInk = Color(0xFFF4EEEE),
    brandSoft = Color(0xFF3A1619),
    surfaceBackground = Color(0xFF110D0E),
    surfaceCard = Color(0xFF1B1517),
    surfaceElevated = Color(0xFF251D1F),
    textPrimary = Color(0xFFF4EEEE),
    textBody = Color(0xFFDDD3D4),
    textMuted = Color(0xFFB5A8AA),
    textFaint = Color(0xFFA3989A),
    borderSubtle = Color(0xFF30272A),
    borderStrong = Color(0xFF4A3E41),
    statusSuccess = Color(0xFF5BD08A),
    statusSuccessSoft = Color(0xFF13291C),
    statusWarning = Color(0xFFF5C451),
    statusWarningSoft = Color(0xFF2E2410),
    statusDanger = Color(0xFFFF8A8F),
    statusDangerSoft = Color(0xFF3A1619),
    avatarReadBg = Color(0xFF302629),
    hero = Color(0xFF7D0C12),
    heroText = Color(0xFFFFFFFF),
    heroMuted = Color(0xFFF3CDCF),
    heroChip = Color(0x24FFFFFF),
    accent = Color(0xFFFFFFFF),
    onAccent = Color(0xFF9E0F16),
    navBar = Color(0xFF1B1517),
    navInactive = Color(0xFFA3989A),
    statusInfo = Color(0xFF9DB6EC),
    statusInfoSoft = Color(0xFF1A2233),
)

val LocalEtsawaaPalette = staticCompositionLocalOf { LightEtsawaaPalette }

/** App font: Tajawal (design 4). The name is kept so every screen picks it up. */
val CairoFontFamily: FontFamily @Composable get() = FontFamily(
    Font(Res.font.tajawal_regular, FontWeight.Normal),
    Font(Res.font.tajawal_medium, FontWeight.Medium),
    Font(Res.font.tajawal_bold, FontWeight.SemiBold),
    Font(Res.font.tajawal_bold, FontWeight.Bold),
    Font(Res.font.tajawal_extrabold, FontWeight.ExtraBold),
    Font(Res.font.tajawal_extrabold, FontWeight.Black),
)

private val BasePlatformStyle = appTextStyle

private val CairoTypography: Typography @Composable get() = Typography().run {
    Typography(
        displayLarge = displayLarge.copy(fontFamily = CairoFontFamily),
        displayMedium = displayMedium.copy(fontFamily = CairoFontFamily),
        displaySmall = displaySmall.copy(fontFamily = CairoFontFamily),
        headlineLarge = headlineLarge.copy(fontFamily = CairoFontFamily),
        titleSmall = titleSmall.copy(fontFamily = CairoFontFamily),
        labelMedium = labelMedium.copy(fontFamily = CairoFontFamily),
    )
}

val EtsawaaTypography: Typography @Composable get() = CairoTypography.copy(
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
        LocalMailLanguage provides language,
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
