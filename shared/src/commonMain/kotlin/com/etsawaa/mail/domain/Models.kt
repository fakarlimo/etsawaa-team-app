package com.etsawaa.mail.domain

import kotlinx.serialization.Serializable

@Serializable
data class EmailAddr(
    val name: String? = null,
    val email: String,
) {
    fun displayShort(): String = name?.takeIf { it.isNotBlank() } ?: email.substringBefore("@")
    fun displayFull(): String = if (!name.isNullOrBlank()) "$name <$email>" else email
}

@Serializable
data class MailboxFolder(
    val id: String,
    val name: String,
    val role: String? = null,
    val parentId: String? = null,
    val totalEmails: Int = 0,
    val unreadEmails: Int = 0,
    val sortOrder: Int = 0,
    val color: String? = null,
) {
    val showUnreadBadge: Boolean
        get() = unreadEmails > 0 && role != "sent" && role != "trash" && role != "drafts"
}

@Serializable
data class AttachmentItem(
    val blobId: String,
    val name: String,
    val type: String = "application/octet-stream",
    val size: Long = 0L,
)

@Serializable
data class MessageSummary(
    val id: String,
    val threadId: String = "",
    val mailboxIds: Map<String, Boolean> = emptyMap(),
    val keywords: Map<String, Boolean> = emptyMap(),
    val from: List<EmailAddr>? = null,
    val to: List<EmailAddr>? = null,
    val subject: String? = null,
    val preview: String = "",
    val receivedAt: String = "",
    val hasAttachment: Boolean = false,
) {
    val isUnread: Boolean get() = keywords["\$seen"] != true
    val isFlagged: Boolean get() = keywords["\$flagged"] == true
    val isDraft: Boolean get() = keywords["\$draft"] == true
}

@Serializable
data class MessageDetail(
    val id: String,
    val threadId: String = "",
    val subject: String = "",
    val from: List<EmailAddr> = emptyList(),
    val to: List<EmailAddr> = emptyList(),
    val cc: List<EmailAddr> = emptyList(),
    val bcc: List<EmailAddr> = emptyList(),
    val replyTo: List<EmailAddr> = emptyList(),
    val receivedAt: String = "",
    val keywords: Map<String, Boolean> = emptyMap(),
    val mailboxIds: Map<String, Boolean> = emptyMap(),
    val preview: String = "",
    val textBody: String = "",
    val html: String = "",
    val editableHtml: String = "",
    val blockedImages: Boolean = false,
    val showImages: Boolean = false,
    val headerMessageId: String = "",
    val inReplyTo: String = "",
    val references: List<String> = emptyList(),
    val attachments: List<AttachmentItem> = emptyList(),
) {
    val isUnread: Boolean get() = keywords["\$seen"] != true
    val isFlagged: Boolean get() = keywords["\$flagged"] == true
}

@Serializable
data class AccountProfile(
    val email: String,
    val name: String,
    val signature: String = "",
)

@Serializable
data class VacationConfig(
    val enabled: Boolean = false,
    val subject: String = "",
    val body: String = "",
    val fromDate: String = "",
    val untilDate: String = "",
)

@Serializable
data class MailSetupInfo(
    val username: String,
    val imapHost: String = "mx.etsawaa.com",
    val imapPort: Int = 993,
    val imapSecurity: String = "SSL/TLS",
    val smtpHost: String = "mx.etsawaa.com",
    val smtpPort: Int = 465,
    val smtpSecurity: String = "SSL/TLS",
)

@Serializable
data class AppReleaseInfo(
    val versionCode: Int,
    val versionName: String,
    val minSupportedVersionCode: Int = 1,
    val publishedAt: String = "",
    val changelogEn: String = "",
    val changelogAr: String = "",
    val sizeBytes: Long = 0L,
    val sha256: String,
    val signingCertSha256: String? = null,
    val downloadPath: String = "/api/mobile/v1/app/download",
)

enum class ThemeMode { LIGHT, DARK, SYSTEM }

enum class AppLang(val tag: String) { EN("en"), AR("ar") }

enum class MessageFilter(val apiValue: String) {
    ALL(""),
    UNREAD("unread"),
    STARRED("starred"),
    ATTACHMENTS("attachments"),
}

enum class ComposeMode { NEW, REPLY, REPLY_ALL, FORWARD, DRAFT }

data class LocalDraftData(
    val localId: String,
    val serverDraftId: String? = null,
    val to: String = "",
    val cc: String = "",
    val bcc: String = "",
    val subject: String = "",
    val htmlBody: String = "",
    val textBody: String = "",
    val quoteHead: String = "",
    val quoteText: String = "",
    val inReplyTo: String = "",
    val references: List<String> = emptyList(),
    val attachments: List<AttachmentItem> = emptyList(),
    val updatedAt: Long = kotlinx.datetime.Clock.System.now().toEpochMilliseconds(),
)
