package com.etsawaa.mail.platform

import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone

val cairoTimeZone = TimeZone.of("Africa/Cairo")

expect fun newId(): String

internal expect fun formatLocalDateTime(value: LocalDateTime, pattern: String, arabic: Boolean): String

internal expect fun formatMegabytes(value: Double): String
