package com.etsawaa.mail.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

@Composable
expect fun SafeMailWebView(
    sanitizedHtml: String,
    allowRemoteImages: Boolean,
    useDarkSurface: Boolean,
    isRtlUi: Boolean,
    modifier: Modifier = Modifier,
)
