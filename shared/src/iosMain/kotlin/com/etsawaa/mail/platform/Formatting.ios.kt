@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.etsawaa.mail.platform

import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toInstant
import platform.Foundation.*

internal actual fun formatLocalDateTime(value: LocalDateTime, pattern: String, arabic: Boolean): String =
    NSDateFormatter().apply {
        locale = NSLocale(localeIdentifier = if (arabic) "ar_EG@numbers=latn" else "en_GB")
        timeZone = NSTimeZone.timeZoneForSecondsFromGMT(0)
        dateFormat = pattern
    }.stringFromDate(NSDate.dateWithTimeIntervalSince1970(value.toInstant(TimeZone.UTC).epochSeconds.toDouble()))

internal actual fun formatMegabytes(value: Double): String = NSNumberFormatter().apply {
    locale = NSLocale(localeIdentifier = "en_US")
    numberStyle = NSNumberFormatterDecimalStyle
    usesGroupingSeparator = false
    minimumFractionDigits = 1uL
    maximumFractionDigits = 1uL
}.stringFromNumber(NSNumber.numberWithDouble(value)).orEmpty() + " MB"

internal actual fun formatNumber(value: Number, arabic: Boolean, fractionDigits: Int): String =
    NSNumberFormatter().apply {
        locale = NSLocale(localeIdentifier = if (arabic) "ar_EG@numbers=latn" else "en_GB")
        numberStyle = NSNumberFormatterDecimalStyle
        minimumFractionDigits = 0uL
        maximumFractionDigits = fractionDigits.toULong()
    }.stringFromNumber(NSNumber.numberWithDouble(value.toDouble())).orEmpty()
