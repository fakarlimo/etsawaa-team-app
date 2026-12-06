package com.etsawaa.mail.platform

import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.toJavaLocalDateTime
import java.util.UUID

actual fun newId(): String = UUID.randomUUID().toString()

internal actual fun formatLocalDateTime(value: LocalDateTime, pattern: String, arabic: Boolean): String =
    if (pattern == "EEEEE") {
        value.toJavaLocalDateTime().dayOfWeek.getDisplayName(java.time.format.TextStyle.NARROW, Locale.forLanguageTag("ar-EG"))
    } else {
        value.toJavaLocalDateTime().format(
            DateTimeFormatter.ofPattern(pattern, if (arabic) Locale.forLanguageTag("ar-EG-u-nu-latn") else Locale.UK)
        )
    }

internal actual fun formatMegabytes(value: Double): String = String.format(Locale.US, "%.1f MB", value)

internal actual fun formatNumber(value: Number, arabic: Boolean, fractionDigits: Int): String =
    java.text.NumberFormat.getNumberInstance(if (arabic) Locale.forLanguageTag("ar-EG-u-nu-latn") else Locale.ENGLISH)
        .apply { maximumFractionDigits = fractionDigits; minimumFractionDigits = 0 }.format(value)

internal actual val isIosPlatform: Boolean = false
