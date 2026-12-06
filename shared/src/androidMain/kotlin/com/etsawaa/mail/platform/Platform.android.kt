package com.etsawaa.mail.platform

import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.toJavaLocalDateTime
import java.util.UUID

actual fun newId(): String = UUID.randomUUID().toString()

internal actual fun formatLocalDateTime(value: LocalDateTime, pattern: String, arabic: Boolean): String =
    value.toJavaLocalDateTime().format(
        DateTimeFormatter.ofPattern(pattern, if (arabic) Locale.forLanguageTag("ar-EG-u-nu-latn") else Locale.UK)
    )

internal actual fun formatMegabytes(value: Double): String = String.format(Locale.US, "%.1f MB", value)
