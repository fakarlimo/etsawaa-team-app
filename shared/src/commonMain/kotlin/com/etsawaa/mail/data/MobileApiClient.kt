package com.etsawaa.mail.data

import kotlinx.coroutines.IO
import com.etsawaa.mail.platform.newId
import io.ktor.client.HttpClient
import io.ktor.client.request.request
import io.ktor.client.request.prepareGet
import io.ktor.client.statement.bodyAsText
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.URLBuilder
import io.ktor.http.contentLength
import io.ktor.http.isSuccess
import io.ktor.http.encodeURLParameter
import io.ktor.utils.io.readAvailable
import io.ktor.utils.io.errors.IOException
import okio.FileSystem
import okio.Path
import okio.buffer
import okio.use
import com.etsawaa.mail.domain.AccountProfile
import com.etsawaa.mail.domain.AppReleaseInfo
import com.etsawaa.mail.domain.AttachmentItem
import com.etsawaa.mail.domain.MailSetupInfo
import com.etsawaa.mail.domain.MailboxFolder
import com.etsawaa.mail.domain.MessageDetail
import com.etsawaa.mail.domain.MessageSummary
import com.etsawaa.mail.domain.VacationConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.jsonPrimitive

class ApiHttpException(
    val statusCode: Int,
    val errorCode: String,
    override val message: String,
) : Exception(message)

@Serializable
data class LoginResponse(
    val ok: Boolean,
    val accessToken: String = "",
    val refreshToken: String = "",
    val expiresAt: Long = 0L,
    val account: AccountProfile? = null,
    val mailboxes: List<MailboxFolder> = emptyList(),
    val pushConfigured: Boolean = false,
    val error: String? = null,
    val code: String? = null,
)

@Serializable
data class RefreshResponse(
    val ok: Boolean,
    val accessToken: String = "",
    val refreshToken: String = "",
    val expiresAt: Long = 0L,
)

@Serializable
data class BootstrapResponse(
    val ok: Boolean,
    val account: AccountProfile,
    val mailboxes: List<MailboxFolder>,
    val mailboxState: String = "",
    val emailState: String = "",
    val pushConfigured: Boolean = false,
)

@Serializable
data class MessagesListResponse(
    val ok: Boolean,
    val items: List<MessageSummary> = emptyList(),
    val total: Int = 0,
    val position: Int = 0,
    val limit: Int = 50,
    val queryState: String = "",
    val emailState: String = "",
)

@Serializable
data class MessageDetailResponse(
    val ok: Boolean,
    val message: MessageDetail,
)

@Serializable
data class SyncRequestPayload(
    val mailboxState: String,
    val emailState: String,
)

@Serializable
data class SyncResponse(
    val ok: Boolean,
    val resetRequired: Boolean = false,
    val hasChanges: Boolean = false,
    val mailboxes: List<MailboxFolder> = emptyList(),
    val mailboxState: String = "",
    val emailState: String = "",
    val createdIds: List<String> = emptyList(),
    val updatedIds: List<String> = emptyList(),
    val upserted: List<MessageSummary> = emptyList(),
    val destroyedIds: List<String> = emptyList(),
)

@Serializable
data class DirectoryPerson(val name: String = "", val email: String)

@Serializable
data class DirectoryResponse(val ok: Boolean, val people: List<DirectoryPerson> = emptyList())

@Serializable
data class GroupRequestPayload(
    val intent: String,
    val id: String? = null,
    val name: String? = null,
    val color: String? = null,
    val messages: String? = null,
)

@Serializable
data class GroupResponse(
    val ok: Boolean,
    val partial: Boolean = false,
    val id: String? = null,
    val mailboxes: List<MailboxFolder> = emptyList(),
)

@Serializable
data class ActionsRequestPayload(
    val ids: List<String>,
    val action: String,
    val targetMailboxId: String? = null,
)

@Serializable
data class ActionsResponse(
    val ok: Boolean,
    val mailboxes: List<MailboxFolder> = emptyList(),
)

@Serializable
data class UploadAttachmentResponse(
    val ok: Boolean,
    val attachment: AttachmentItem,
)

@Serializable
data class SaveDraftRequestPayload(
    val replaceServerDraftId: String? = null,
    val to: String = "",
    val cc: String = "",
    val bcc: String = "",
    val subject: String = "",
    val htmlBody: String = "",
    val textBody: String = "",
    val inReplyTo: String = "",
    val references: List<String> = emptyList(),
    val attachments: List<AttachmentItem> = emptyList(),
)

@Serializable
data class SaveDraftResponse(
    val ok: Boolean,
    val serverDraftId: String,
)

@Serializable
data class SendMessageRequestPayload(
    val to: String,
    val cc: String = "",
    val bcc: String = "",
    val subject: String = "",
    val htmlBody: String = "",
    val textBody: String = "",
    val quoteHead: String = "",
    val quoteText: String = "",
    val inReplyTo: String = "",
    val references: List<String> = emptyList(),
    val draftIdToDelete: String? = null,
    val attachments: List<AttachmentItem> = emptyList(),
)

@Serializable
data class SendMessageResponse(
    val ok: Boolean,
    val messageId: String = "",
    val error: String? = null,
    val code: String? = null,
    val badAddress: String? = null,
)

@Serializable
data class SettingsResponse(
    val ok: Boolean,
    val email: String,
    val displayName: String,
    val signature: String = "",
    val vacation: VacationConfig = VacationConfig(),
    val mailSetup: MailSetupInfo,
    val pushConfigured: Boolean = false,
)

@Serializable
data class PasswordChangeResponse(
    val ok: Boolean,
    val accessToken: String = "",
    val refreshToken: String = "",
    val expiresAt: Long = 0L,
    val error: String? = null,
    val code: String? = null,
)

@Serializable
data class AppUpdateCheckResponse(
    val ok: Boolean,
    val available: Boolean = false,
    val release: AppReleaseInfo? = null,
)

interface MailCredentials {
    suspend fun getAccessToken(): String?
    suspend fun getRefreshToken(): String?
    suspend fun getServerUrl(): String
    suspend fun updateTokens(accessToken: String, refreshToken: String)
}

class MobileApiClient(
    private val sessionStore: MailCredentials,
    private val onSessionRevoked: suspend () -> Unit,
    private val httpClient: HttpClient = createHttpClient(20, 45, 60),
) {
    val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    private val refreshMutex = Mutex()

    private suspend fun apiBase(): String =
        "${sessionStore.getServerUrl().trimEnd('/')}/api/mobile/v1"

    suspend fun login(email: String, password: String, deviceName: String): LoginResponse =
        withContext(Dispatchers.IO) {
            val payload = """{"email":${json.encodeToString(kotlinx.serialization.serializer(), email)},"password":${json.encodeToString(kotlinx.serialization.serializer(), password)},"deviceName":${json.encodeToString(kotlinx.serialization.serializer(), deviceName)}}"""
            val res = httpClient.request("${apiBase()}/auth/login") {
                requestData("POST", bytes = payload.encodeToByteArray())
            }
            val raw = res.bodyAsText()
            if (!res.status.isSuccess()) throw parseApiError(res.status.value, raw)
            json.decodeFromString(LoginResponse.serializer(), raw)
        }

    suspend fun logoutRemote() {
        val token = sessionStore.getAccessToken() ?: return
        runCatching {
            httpClient.request("${apiBase()}/auth/logout") {
                requestData("POST", token, "{}".encodeToByteArray())
            }
        }
    }

    suspend fun registerFcmToken(fcmToken: String) {
        val body = """{"fcmToken":${json.encodeToString(kotlinx.serialization.serializer(), fcmToken)}}"""
        executeAuthenticatedJson("POST", "/devices", body)
    }

    suspend fun unregisterFcmToken() {
        runCatching { executeAuthenticatedJson("DELETE", "/devices", null) }
    }

    suspend fun bootstrap(): BootstrapResponse {
        val raw = executeAuthenticatedJson("GET", "/bootstrap", null)
        return json.decodeFromString(BootstrapResponse.serializer(), raw)
    }

    suspend fun fetchMessages(
        mailboxId: String?,
        query: String,
        filter: String,
        allMail: Boolean,
        position: Int = 0,
        limit: Int = 50,
    ): MessagesListResponse {
        val url = URLBuilder("${apiBase()}/messages").apply {
            if (!mailboxId.isNullOrBlank()) parameters.append("mailboxId", mailboxId)
            if (query.isNotBlank()) parameters.append("q", query)
            if (filter.isNotBlank()) parameters.append("filter", filter)
            if (allMail) parameters.append("allMail", "1")
            parameters.append("position", position.toString())
            parameters.append("limit", limit.toString())
        }.build()
        val raw = executeAuthenticatedUrl("GET", url.toString(), null)
        return json.decodeFromString(MessagesListResponse.serializer(), raw)
    }

    suspend fun fetchMessageDetail(messageId: String, showImages: Boolean): MessageDetail {
        val encoded = messageId.encodeURLParameter(spaceToPlus = true)
        val flag = if (showImages) "1" else "0"
        val raw = executeAuthenticatedJson("GET", "/messages/$encoded?showImages=$flag", null)
        return json.decodeFromString(MessageDetailResponse.serializer(), raw).message
    }

    suspend fun syncDelta(mailboxState: String, emailState: String): SyncResponse {
        val body = json.encodeToString(SyncRequestPayload.serializer(), SyncRequestPayload(mailboxState, emailState))
        val raw = executeAuthenticatedJson("POST", "/sync", body)
        return json.decodeFromString(SyncResponse.serializer(), raw)
    }

    suspend fun performMessageActions(ids: List<String>, action: String, targetMailboxId: String? = null): List<MailboxFolder> {
        val body = json.encodeToString(ActionsRequestPayload.serializer(), ActionsRequestPayload(ids, action, targetMailboxId))
        val raw = executeAuthenticatedJson("POST", "/messages/actions", body)
        return json.decodeFromString(ActionsResponse.serializer(), raw).mailboxes
    }

    /** Staff mailboxes only (system mailboxes hidden), same list as the webmail compose picker. */
    suspend fun fetchDirectory(): List<DirectoryPerson> {
        val raw = executeAuthenticatedJson("GET", "/directory", null)
        return json.decodeFromString(DirectoryResponse.serializer(), raw).people
    }

    /** intent: create | edit | delete. color is a webmail colour key (slate, red, ...). */
    suspend fun saveGroup(payload: GroupRequestPayload): GroupResponse {
        val body = json.encodeToString(GroupRequestPayload.serializer(), payload)
        val raw = executeAuthenticatedJson("POST", "/groups", body)
        return json.decodeFromString(GroupResponse.serializer(), raw)
    }

    suspend fun uploadAttachment(name: String, mimeType: String, bytes: ByteArray): AttachmentItem =
        withContext(Dispatchers.IO) {
            val encodedName = name.encodeURLParameter(spaceToPlus = true)
            val media = mimeType.ifBlank { "application/octet-stream" }
            val raw = executeAuthenticatedRaw(
                method = "POST",
                url = "${apiBase()}/attachments/upload?name=$encodedName",
                bodyBytes = bytes,
                mediaTypeStr = media.toString(),
            )
            json.decodeFromString(UploadAttachmentResponse.serializer(), raw).attachment
        }

    suspend fun downloadAttachmentToFile(blobId: String, name: String, mimeType: String, destFile: Path): Path =
        withContext(Dispatchers.IO) {
            val encBlob = blobId.encodeURLParameter(spaceToPlus = true)
            val encName = name.encodeURLParameter(spaceToPlus = true)
            val encType = mimeType.encodeURLParameter(spaceToPlus = true)
            downloadAuthenticatedStream("${apiBase()}/attachments/$encBlob?name=$encName&type=$encType", destFile)
            destFile
        }

    suspend fun saveDraft(payload: SaveDraftRequestPayload): String {
        val body = json.encodeToString(SaveDraftRequestPayload.serializer(), payload)
        val raw = executeAuthenticatedJson("POST", "/drafts", body)
        return json.decodeFromString(SaveDraftResponse.serializer(), raw).serverDraftId
    }

    suspend fun deleteServerDraft(serverDraftId: String) {
        val enc = serverDraftId.encodeURLParameter(spaceToPlus = true)
        executeAuthenticatedJson("DELETE", "/drafts/$enc", null)
    }

    suspend fun sendMessage(payload: SendMessageRequestPayload): String {
        val body = json.encodeToString(SendMessageRequestPayload.serializer(), payload)
        val raw = executeAuthenticatedJson("POST", "/messages/send", body)
        return json.decodeFromString(SendMessageResponse.serializer(), raw).messageId
    }

    suspend fun fetchSettings(): SettingsResponse {
        val raw = executeAuthenticatedJson("GET", "/settings", null)
        return json.decodeFromString(SettingsResponse.serializer(), raw)
    }

    suspend fun saveProfile(displayName: String, signature: String) {
        val body = """{"displayName":${json.encodeToString(kotlinx.serialization.serializer(), displayName)},"signature":${json.encodeToString(kotlinx.serialization.serializer(), signature)}}"""
        executeAuthenticatedJson("POST", "/settings/profile", body)
    }

    suspend fun changePassword(current: String, next: String, confirm: String): PasswordChangeResponse {
        val body = """{"currentPassword":${json.encodeToString(kotlinx.serialization.serializer(), current)},"newPassword":${json.encodeToString(kotlinx.serialization.serializer(), next)},"confirmPassword":${json.encodeToString(kotlinx.serialization.serializer(), confirm)}}"""
        val raw = executeAuthenticatedJson("POST", "/settings/password", body)
        val parsed = json.decodeFromString(PasswordChangeResponse.serializer(), raw)
        if (parsed.ok && parsed.accessToken.isNotBlank() && parsed.refreshToken.isNotBlank()) {
            sessionStore.updateTokens(parsed.accessToken, parsed.refreshToken)
        }
        return parsed
    }

    suspend fun saveVacation(config: VacationConfig) {
        val body = json.encodeToString(VacationConfig.serializer(), config)
        executeAuthenticatedJson("POST", "/settings/vacation", body)
    }

    suspend fun checkAppUpdate(): AppReleaseInfo? {
        val raw = executeAuthenticatedJson("GET", "/app/update", null)
        val parsed = json.decodeFromString(AppUpdateCheckResponse.serializer(), raw)
        return if (parsed.available) parsed.release else null
    }

    suspend fun downloadUpdateApk(destFile: Path, onProgress: (Float) -> Unit = {}): Path =
        withContext(Dispatchers.IO) {
            downloadAuthenticatedStream("${apiBase()}/app/download", destFile, onProgress = onProgress)
            destFile
        }

    private suspend fun executeAuthenticatedJson(method: String, relativePath: String, jsonBody: String?): String =
        executeAuthenticatedUrl(method, "${apiBase()}$relativePath", jsonBody)

    private suspend fun executeAuthenticatedUrl(method: String, fullUrl: String, jsonBody: String?): String =
        executeAuthenticatedRaw(
            method = method,
            url = fullUrl,
            bodyBytes = jsonBody?.encodeToByteArray(),
            mediaTypeStr = "application/json; charset=utf-8",
        )

    private suspend fun executeAuthenticatedRaw(
        method: String,
        url: String,
        bodyBytes: ByteArray?,
        mediaTypeStr: String,
        allowRetry: Boolean = true,
    ): String = withContext(Dispatchers.IO) {
        val access = sessionStore.getAccessToken()
            ?: throw ApiHttpException(401, "UNAUTHORIZED", "Not signed in")

        val res = httpClient.request(url) {
            val content = if (method == "GET" || method == "DELETE") bodyBytes else bodyBytes ?: ByteArray(0)
            requestData(method, access, content, mediaTypeStr)
        }
        val raw = res.bodyAsText()
        if (res.status.value == 401) {
            val error = parseApiError(401, raw)
            if (!allowRetry) throw error
            if (!tryRefreshAccessToken(access)) {
                if (sessionStore.getAccessToken() == access) onSessionRevoked()
                throw error
            }
            return@withContext executeAuthenticatedRaw(method, url, bodyBytes, mediaTypeStr, allowRetry = false)
        }
        if (!res.status.isSuccess()) throw parseApiError(res.status.value, raw)
        raw
    }

    private suspend fun downloadAuthenticatedStream(
        url: String,
        destFile: Path,
        allowRetry: Boolean = true,
        onProgress: (Float) -> Unit = {},
    ) {
        val access = sessionStore.getAccessToken()
            ?: throw ApiHttpException(401, "UNAUTHORIZED", "Not signed in")
        val downloaded = httpClient.prepareGet(url) {
            requestData("GET", access)
        }.execute { res ->
            if (res.status.value == 401) return@execute false
            if (!res.status.isSuccess()) {
                val code = res.status.value
                throw ApiHttpException(code, "DOWNLOAD_FAILED", "Download failed ($code)")
            }
            val fs = FileSystem.SYSTEM
            val parent = requireNotNull(destFile.parent)
            fs.createDirectories(parent)
            val temp = parent / "${destFile.name}.${newId()}.part"
            try {
                val total = res.contentLength()
                val channel = res.bodyAsChannel()
                fs.sink(temp).buffer().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var done = 0L
                    var lastReported = -1
                    while (true) {
                        val count = channel.readAvailable(buffer, 0, buffer.size)
                        if (count < 0) break
                        output.write(buffer, 0, count)
                        done += count
                        if (total != null && total > 0) {
                            val percent = ((done * 100) / total).toInt().coerceAtMost(100)
                            if (percent != lastReported) {
                                lastReported = percent
                                onProgress(percent / 100f)
                            }
                        }
                    }
                    if (total != null && done != total) throw IOException("Incomplete download")
                }
                fs.atomicMove(temp, destFile)
            } finally {
                fs.delete(temp)
            }
            true
        }
        if (downloaded) return
        if (!allowRetry) throw ApiHttpException(401, "UNAUTHORIZED", "Unauthorized")
        if (!tryRefreshAccessToken(access)) {
            if (sessionStore.getAccessToken() == access) onSessionRevoked()
            throw ApiHttpException(401, "ACCOUNT_REVOKED", "Unauthorized")
        }
        downloadAuthenticatedStream(url, destFile, allowRetry = false, onProgress = onProgress)
    }

    private suspend fun tryRefreshAccessToken(previousAccess: String): Boolean = refreshMutex.withLock {
        val currentAccess = sessionStore.getAccessToken()
        if (!currentAccess.isNullOrBlank() && currentAccess != previousAccess) return@withLock true
        val refresh = sessionStore.getRefreshToken()
            ?: throw ApiHttpException(401, "REFRESH_UNAVAILABLE", "Refresh unavailable")
        val body = """{"refreshToken":${json.encodeToString(kotlinx.serialization.serializer(), refresh)}}"""
        val res = httpClient.request("${apiBase()}/auth/refresh") {
            requestData("POST", bytes = body.encodeToByteArray())
        }
        if (res.status.value == 401) return@withLock false
        val raw = res.bodyAsText()
        if (!res.status.isSuccess()) throw parseApiError(res.status.value, raw)
        val parsed = json.decodeFromString(RefreshResponse.serializer(), raw)
        if (!parsed.ok || parsed.accessToken.isBlank() || parsed.refreshToken.isBlank()) {
            throw IOException("Invalid refresh response")
        }
        sessionStore.updateTokens(parsed.accessToken, parsed.refreshToken)
        true
    }

    private fun parseApiError(statusCode: Int, rawBody: String): ApiHttpException {
        val obj = runCatching { json.decodeFromString(JsonObject.serializer(), rawBody) }.getOrNull()
        val msg = obj?.get("error")?.jsonPrimitive?.content ?: "HTTP $statusCode"
        val code = obj?.get("code")?.jsonPrimitive?.content ?: "HTTP_$statusCode"
        val isOk = obj?.get("ok")?.jsonPrimitive?.booleanOrNull
        return ApiHttpException(statusCode, code, if (isOk == false) msg else msg)
    }
}
