package com.etsawaa.mail.domain

data class SanitizedEmailResult(
    val html: String,
    val blockedRemoteImages: Boolean,
)

expect object HtmlSanitizer {
    fun sanitizeIncomingEmailHtml(rawHtml: String, showImages: Boolean): SanitizedEmailResult
    fun sanitizeComposedHtml(rawHtml: String): String
    fun plainTextToHtml(text: String): String
    fun htmlToPlainText(html: String): String
}
