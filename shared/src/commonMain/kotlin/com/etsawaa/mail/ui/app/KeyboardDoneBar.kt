package com.etsawaa.mail.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.platform.isIosPlatform
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal

/**
 * iPhone keyboards have no "close" key in many fields (numbers, multi-line text), so a slim bar with
 * «تم / Done» sits on top of the keyboard whenever it is open, like native iOS apps.
 */
@Composable
fun KeyboardDoneBar(arabic: Boolean, modifier: Modifier = Modifier) {
    if (!isIosPlatform) return
    val open = WindowInsets.ime.getBottom(LocalDensity.current) > 0
    if (!open) return
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    Row(
        modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.ime).height(44.dp)
            .background(pal.surfaceElevated).padding(horizontal = 10.dp),
        horizontalArrangement = Arrangement.End,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.clip(RoundedCornerShape(10.dp)).clickable { focus.clearFocus(force = true); keyboard?.hide() }
                .padding(horizontal = 14.dp, vertical = 8.dp),
        ) { T(if (arabic) "تم" else "Done", size = 16.sp, weight = FontWeight.Bold, color = pal.brandActionText) }
    }
}
