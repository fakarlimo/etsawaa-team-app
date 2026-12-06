package com.etsawaa.mail.platform

import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.plus
import kotlinx.datetime.minus
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone

val cairoTimeZone = TimeZone.of("Africa/Cairo")

expect fun newId(): String

internal expect fun formatLocalDateTime(value: LocalDateTime, pattern: String, arabic: Boolean): String

internal expect fun formatMegabytes(value: Double): String

internal expect fun formatNumber(value: Number, arabic: Boolean, fractionDigits: Int): String

internal fun LocalDate.plusDays(days: Int) = plus(days, DateTimeUnit.DAY)
internal fun LocalDate.minusDays(days: Int) = minus(days, DateTimeUnit.DAY)
internal fun LocalDate.plusMonths(months: Int) = plus(months, DateTimeUnit.MONTH)
internal fun LocalDate.minusMonths(months: Int) = minus(months, DateTimeUnit.MONTH)
internal fun LocalDate.withDayOfMonth(day: Int) = LocalDate(year, monthNumber, day)

internal fun clockText(hour: Int, minute: Int): String =
    "${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}"

/** True on iPhone/iPad: glass bars and the keyboard Done bar are iOS-only. */
internal expect val isIosPlatform: Boolean
