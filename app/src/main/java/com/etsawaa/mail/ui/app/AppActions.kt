package com.etsawaa.mail.ui.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.RoundIcon

/** App-wide actions every screen can reach without threading view models through. */
data class AppActions(
    val isDark: Boolean = false,
    val arabic: Boolean = false,
    val toggleTheme: () -> Unit = {},
    val toggleLanguage: () -> Unit = {},
    val statusBarHero: (Boolean) -> Unit = {},
)

val LocalAppActions = staticCompositionLocalOf { AppActions() }

/** The round language and light/dark buttons shown at the top of every screen. One tap switches at once. */
@Composable
fun ThemeLangButtons(onHero: Boolean = false, modifier: Modifier = Modifier) {
    val a = LocalAppActions.current
    val t = tr()
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        RoundIcon(AppIcons.Languages, t.pick("English", "العربية"), a.toggleLanguage, onHero = onHero)
        RoundIcon(
            if (a.isDark) AppIcons.Sun else AppIcons.Moon,
            if (a.isDark) t.pick("الوضع الفاتح", "Light mode") else t.pick("الوضع الداكن", "Dark mode"),
            a.toggleTheme,
            onHero = onHero,
        )
    }
}
