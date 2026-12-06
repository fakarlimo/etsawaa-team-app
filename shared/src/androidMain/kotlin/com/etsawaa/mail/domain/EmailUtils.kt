package com.etsawaa.mail.domain

import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

object EmailUtils {
    const val DEFAULT_DOMAIN = "etsawaa.com"
    const val MAX_ATTACHMENT_BYTES = 25L * 1024L * 1024L
    private val EMAIL_REGEX = Regex("^[^\\s@<>(),;:\"]+@[^\\s@<>(),;:\"]+\\.[^\\s@<>(),;:\"]+$")
    private val ANGLE_ADDR_REGEX = Regex("^(.*)<([^>]+)>$")
    private val CAIRO_ZONE: ZoneId = ZoneId.of("Africa/Cairo")

    private val DANGEROUS_EXTENSIONS = setOf(
        "apk", "exe", "bat", "cmd", "com", "scr", "pif", "vbs", "vbe", "js", "jse", "wsf", "msi", "msp", "sh", "jar"
    )

    fun normalizeLoginEmail(raw: String, domain: String = DEFAULT_DOMAIN): String {
        val trimmed = raw.trim().lowercase(Locale.ROOT)
        if (trimmed.isEmpty()) return ""
        return if ("@" in trimmed) trimmed else "$trimmed@$domain"
    }

    data class ParsedAddresses(
        val list: List<EmailAddr>,
        val badToken: String? = null,
    )

    fun parseRecipientList(raw: String): ParsedAddresses {
        val list = mutableListOf<EmailAddr>()
        val tokens = raw.split(',', ';', '\n').map { it.trim() }.filter { it.isNotEmpty() }
        for (piece in tokens) {
            val match = ANGLE_ADDR_REGEX.matchEntire(piece)
            val email = (match?.groupValues?.get(2) ?: piece).trim()
            val name = match?.groupValues?.get(1)?.trim()?.removeSurrounding("\"")?.takeIf { it.isNotEmpty() }
            if (!EMAIL_REGEX.matches(email)) {
                return ParsedAddresses(list, badToken = piece)
            }
            list += EmailAddr(name = name, email = email)
        }
        return ParsedAddresses(list, badToken = null)
    }

    fun formatAddressInput(list: List<EmailAddr>): String =
        list.joinToString(", ") { it.displayFull() }

    fun extractInitials(name: String?, email: String?): String {
        val src = (name?.takeIf { it.isNotBlank() } ?: email?.takeIf { it.isNotBlank() } ?: "?").trim()
        val cleaned = src.substringBefore("@")
        val words = cleaned.split(Regex("[\\s._-]+")).filter { it.isNotEmpty() }
        val rawInitials = if (words.size >= 2) {
            "${words[0].first()}${words[1].first()}"
        } else {
            src.take(1)
        }
        return rawInitials.uppercase(Locale.ROOT)
    }

    fun formatFileSize(bytes: Long): String {
        if (bytes < 1024L) return "$bytes B"
        if (bytes < 1048576L) return "${(bytes / 1024.0).roundToInt().coerceAtLeast(1)} KB"
        return String.format(Locale.US, "%.1f MB", bytes / 1048576.0)
    }

    fun isDangerousAttachmentName(fileName: String): Boolean {
        val clean = fileName.trim().lowercase(Locale.ROOT)
        val ext = clean.substringAfterLast('.', "")
        return ext in DANGEROUS_EXTENSIONS
    }

    fun sanitizeFileName(fileName: String): String {
        val stripped = fileName.replace(Regex("[\\\\/:*?\"<>|\\r\\n]"), "_").trim()
        return stripped.ifEmpty { "attachment" }.take(180)
    }

    fun formatShortDate(iso: String, lang: AppLang, nowInstant: Instant = Instant.now()): String {
        val parsed = runCatching { Instant.parse(iso) }.getOrNull() ?: return iso.take(10)
        val msgTime = ZonedDateTime.ofInstant(parsed, CAIRO_ZONE)
        val nowTime = ZonedDateTime.ofInstant(nowInstant, CAIRO_ZONE)
        val locale = if (lang == AppLang.AR) Locale.forLanguageTag("ar-EG-u-nu-latn") else Locale.UK

        return when {
            msgTime.toLocalDate() == nowTime.toLocalDate() -> {
                DateTimeFormatter.ofPattern("HH:mm", locale).format(msgTime)
            }
            msgTime.year == nowTime.year -> {
                DateTimeFormatter.ofPattern("d MMM", locale).format(msgTime)
            }
            else -> {
                DateTimeFormatter.ofPattern("d MMM yyyy", locale).format(msgTime)
            }
        }
    }

    fun formatLongDate(iso: String, lang: AppLang): String {
        val parsed = runCatching { Instant.parse(iso) }.getOrNull() ?: return iso
        val msgTime = ZonedDateTime.ofInstant(parsed, CAIRO_ZONE)
        val locale = if (lang == AppLang.AR) Locale.forLanguageTag("ar-EG-u-nu-latn") else Locale.UK
        return DateTimeFormatter.ofPattern("EEE, d MMMM yyyy · HH:mm", locale).format(msgTime)
    }
}
