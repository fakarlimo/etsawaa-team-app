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
    brandPrimary = Color(0xFFB51D36),
    brandAction = Color(0xFFB51D36),
    brandActionText = Color(0xFFB51D36),
    brandActionPressed = Color(0xFF95162B),
    brandInk = Color(0xFF20232C),
    brandSoft = Color(0xFFFBE8EC),
    surfaceBackground = Color(0xFFF5F6F8),
    surfaceCard = Color(0xFFFFFFFF),
    surfaceElevated = Color(0xFFF8F9FB),
    textPrimary = Color(0xFF20232C),
    textBody = Color(0xFF303540),
    textMuted = Color(0xFF626875),
    textFaint = Color(0xFF717885),
    borderSubtle = Color(0xFFE4E6EB),
    borderStrong = Color(0xFFCED2DB),
    statusSuccess = Color(0xFF216D50),
    statusSuccessSoft = Color(0xFFDDF3E4),
    statusWarning = Color(0xFF85600E),
    statusWarningSoft = Color(0xFFFDE9B8),
    statusDanger = Color(0xFFB51D36),
    statusDangerSoft = Color(0xFFFBE8EC),
    avatarReadBg = Color(0xFF20232C),
    hero = Color(0xFF20232C),
    heroText = Color(0xFFFFFFFF),
    heroMuted = Color(0xFFD2D5DC),
    heroChip = Color(0x1FFFFFFF),
    accent = Color(0xFFF2B544),
    onAccent = Color(0xFF20232C),
    navBar = Color(0xFF20232C),
    navInactive = Color(0xFFC2C7D1),
    statusInfo = Color(0xFF3A5E9B),
    statusInfoSoft = Color(0xFFE3EAF7),
)

val DarkEtsawaaPalette = EtsawaaPalette(
    isDark = true,
    brandPrimary = Color(0xFFE85B76),
    brandAction = Color(0xFFB51D36),
    brandActionText = Color(0xFFFFA3B3),
    brandActionPressed = Color(0xFF9B1830),
    brandInk = Color(0xFFF0F2F7),
    brandSoft = Color(0xFF44232D),
    surfaceBackground = Color(0xFF14161C),
    surfaceCard = Color(0xFF1E2129),
    surfaceElevated = Color(0xFF282C36),
    textPrimary = Color(0xFFF0F2F7),
    textBody = Color(0xFFD9DDE6),
    textMuted = Color(0xFFB9C0CD),
    textFaint = Color(0xFFA2AAB9),
    borderSubtle = Color(0xFF353A48),
    borderStrong = Color(0xFF50586B),
    statusSuccess = Color(0xFF5BD08A),
    statusSuccessSoft = Color(0xFF13291C),
    statusWarning = Color(0xFFF2B544),
    statusWarningSoft = Color(0xFF2E2410),
    statusDanger = Color(0xFFFFA3B3),
    statusDangerSoft = Color(0xFF341614),
    avatarReadBg = Color(0xFF303641),
    hero = Color(0xFF20232C),
    heroText = Color(0xFFFFFFFF),
    heroMuted = Color(0xFFBFC6D2),
    heroChip = Color(0x1FFFFFFF),
    accent = Color(0xFFF2B544),
    onAccent = Color(0xFF20232C),
    navBar = Color(0xFF20232C),
    navInactive = Color(0xFFBCC2CE),
    statusInfo = Color(0xFF9DB6EC),
    statusInfoSoft = Color(0xFF1A2233),
)

val LocalEtsawaaPalette = staticCompositionLocalOf { LightEtsawaaPalette }

val CairoFontFamily: FontFamily @Composable get() = FontFamily(
    Font(Res.font.cairo_regular, FontWeight.Normal),
    Font(Res.font.cairo_medium, FontWeight.Medium),
    Font(Res.font.cairo_semibold, FontWeight.SemiBold),
    Font(Res.font.cairo_bold, FontWeight.Bold),
)

val ManropeFontFamily: FontFamily @Composable get() = FontFamily(Font(Res.font.manrope))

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
