package com.etsawaa.mail.ui.app

import androidx.compose.runtime.staticCompositionLocalOf

/**
 * A system tab bar drawn by the platform (iPhone on iOS 26+: Apple's Liquid Glass UITabBar).
 * When present, the app does not draw its own floating bar; it reports the tabs and receives taps.
 */
interface NativeTabs {
    fun show(keys: List<String>, labels: List<String>, active: String, mailBadge: Int)
    fun hide()
    var onSelect: ((String) -> Unit)?
}

val LocalNativeTabs = staticCompositionLocalOf<NativeTabs?> { null }
