package com.etsawaa.mail.data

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
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit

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
    private val httpClient: OkHttpClient = defaultHttpClient(),
) {
    val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    companion object {
        private fun defaultHttpClient(): OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()

    }

    private val refreshMutex = Mutex()
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    private suspend fun apiBase(): String =
        "${sessionStore.getServerUrl().trimEnd('/')}/api/mobile/v1"

    suspend fun login(email: String, password: String, deviceName: String): LoginResponse =
        withContext(Dispatchers.IO) {
            val payload = """{"email":${json.encodeToString(kotlinx.serialization.serializer(), email)},"password":${json.encodeToString(kotlinx.serialization.serializer(), password)},"deviceName":${json.encodeToString(kotlinx.serialization.serializer(), deviceName)}}"""
            val req = Request.Builder()
                .url("${apiBase()}/auth/login")
                .post(payload.toRequestBody(jsonMedia))
                .build()
            httpClient.newCall(req).execute().use { res ->
                val raw = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    throw parseApiError(res.code, raw)
                }
                json.decodeFromString(LoginResponse.serializer(), raw)
            }
        }

    suspend fun logoutRemote() = withContext(Dispatchers.IO) {
        val token = sessionStore.getAccessToken() ?: return@withContext
        val req = Request.Builder()
            .url("${apiBase()}/auth/logout")
            .header("Authorization", "Bearer $token")
            .post("{}".toRequestBody(jsonMedia))
            .build()
        runCatching { httpClient.newCall(req).execute().close() }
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
        val baseUrl = "${apiBase()}/messages".toHttpUrlOrNull()!!
        val url = baseUrl.newBuilder().apply {
            if (!mailboxId.isNullOrBlank()) addQueryParameter("mailboxId", mailboxId)
            if (query.isNotBlank()) addQueryParameter("q", query)
            if (filter.isNotBlank()) addQueryParameter("filter", filter)
            if (allMail) addQueryParameter("allMail", "1")
            addQueryParameter("position", position.toString())
            addQueryParameter("limit", limit.toString())
        }.build()
        val raw = executeAuthenticatedUrl("GET", url.toString(), null)
        return json.decodeFromString(MessagesListResponse.serializer(), raw)
    }

    suspend fun fetchMessageDetail(messageId: String, showImages: Boolean): MessageDetail {
        val encoded = java.net.URLEncoder.encode(messageId, "UTF-8")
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
            val encodedName = java.net.URLEncoder.encode(name, "UTF-8")
            val media = (mimeType.ifBlank { "application/octet-stream" }).toMediaType()
            val raw = executeAuthenticatedRaw(
                method = "POST",
                url = "${apiBase()}/attachments/upload?name=$encodedName",
                bodyBytes = bytes,
                mediaTypeStr = media.toString(),
            )
            json.decodeFromString(UploadAttachmentResponse.serializer(), raw).attachment
        }

    suspend fun downloadAttachmentToFile(blobId: String, name: String, mimeType: String, destFile: File): File =
        withContext(Dispatchers.IO) {
            val encBlob = java.net.URLEncoder.encode(blobId, "UTF-8")
            val encName = java.net.URLEncoder.encode(name, "UTF-8")
            val encType = java.net.URLEncoder.encode(mimeType, "UTF-8")
            downloadAuthenticatedStream("${apiBase()}/attachments/$encBlob?name=$encName&type=$encType", destFile)
            destFile
        }

    suspend fun saveDraft(payload: SaveDraftRequestPayload): String {
        val body = json.encodeToString(SaveDraftRequestPayload.serializer(), payload)
        val raw = executeAuthenticatedJson("POST", "/drafts", body)
        return json.decodeFromString(SaveDraftResponse.serializer(), raw).serverDraftId
    }

    suspend fun deleteServerDraft(serverDraftId: String) {
        val enc = java.net.URLEncoder.encode(serverDraftId, "UTF-8")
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

    suspend fun downloadUpdateApk(destFile: File, onProgress: (Float) -> Unit = {}): File =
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
            bodyBytes = jsonBody?.toByteArray(Charsets.UTF_8),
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

        val reqBuilder = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer $access")

        when (method) {
            "GET" -> reqBuilder.get()
            "DELETE" -> reqBuilder.delete(bodyBytes?.toRequestBody(mediaTypeStr.toMediaType()))
            else -> reqBuilder.method(method, (bodyBytes ?: ByteArray(0)).toRequestBody(mediaTypeStr.toMediaType()))
        }

        httpClient.newCall(reqBuilder.build()).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            if (res.code == 401) {
                val err = parseApiError(401, raw)
                if (!allowRetry) {
                    throw err
                }
                val refreshed = tryRefreshAccessToken(previousAccess = access)
                if (!refreshed) {
                    if (sessionStore.getAccessToken() == access) onSessionRevoked()
                    throw err
                }
                return@withContext executeAuthenticatedRaw(method, url, bodyBytes, mediaTypeStr, allowRetry = false)
            }
            if (!res.isSuccessful) {
                throw parseApiError(res.code, raw)
            }
            raw
        }
    }

    private suspend fun downloadAuthenticatedStream(
        url: String,
        destFile: File,
        allowRetry: Boolean = true,
        onProgress: (Float) -> Unit = {},
    ) {
        val access = sessionStore.getAccessToken()
            ?: throw ApiHttpException(401, "UNAUTHORIZED", "Not signed in")
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer $access")
            .get()
            .build()

        httpClient.newCall(req).execute().use { res ->
            if (res.code == 401) {
                if (!allowRetry) throw ApiHttpException(401, "UNAUTHORIZED", "Unauthorized")
                if (!tryRefreshAccessToken(access)) {
                    if (sessionStore.getAccessToken() == access) onSessionRevoked()
                    throw ApiHttpException(401, "ACCOUNT_REVOKED", "Unauthorized")
                }
                downloadAuthenticatedStream(url, destFile, allowRetry = false, onProgress = onProgress)
                return
            }
            if (!res.isSuccessful || res.body == null) {
                throw ApiHttpException(res.code, "DOWNLOAD_FAILED", "Download failed (${res.code})")
            }
            destFile.parentFile?.mkdirs()
            val tmpFile = File(destFile.parentFile, "${destFile.name}.part")
            val total = res.body!!.contentLength()
            res.body!!.byteStream().use { input ->
                FileOutputStream(tmpFile).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var done = 0L
                    var lastReported = -1
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        output.write(buffer, 0, read)
                        done += read
                        if (total > 0) {
                            val pct = ((done * 100) / total).toInt()
                            if (pct != lastReported) {
                                lastReported = pct
                                onProgress(pct / 100f)
                            }
                        }
                    }
                }
            }
            if (destFile.exists()) destFile.delete()
            tmpFile.renameTo(destFile)
        }
    }

    private suspend fun tryRefreshAccessToken(previousAccess: String): Boolean = refreshMutex.withLock {
        val currentAccess = sessionStore.getAccessToken()
        if (!currentAccess.isNullOrBlank() && currentAccess != previousAccess) {
            return@withLock true
        }
        val refresh = sessionStore.getRefreshToken() ?: throw ApiHttpException(401, "REFRESH_UNAVAILABLE", "Refresh unavailable")
        val body = """{"refreshToken":${json.encodeToString(kotlinx.serialization.serializer(), refresh)}}"""
        val req = Request.Builder()
            .url("${apiBase()}/auth/refresh")
            .post(body.toRequestBody(jsonMedia))
            .build()
        return@withLock run {
            httpClient.newCall(req).execute().use { res ->
                if (res.code == 401) return@use false
                if (!res.isSuccessful) throw parseApiError(res.code, res.body?.string().orEmpty())
                val parsed = json.decodeFromString(RefreshResponse.serializer(), res.body?.string().orEmpty())
                if (parsed.ok && parsed.accessToken.isNotBlank() && parsed.refreshToken.isNotBlank()) {
                    sessionStore.updateTokens(parsed.accessToken, parsed.refreshToken)
                    true
                } else throw java.io.IOException("Invalid refresh response")
            }
        }
    }

    private fun parseApiError(statusCode: Int, rawBody: String): ApiHttpException {
        val obj = runCatching { json.decodeFromString(JsonObject.serializer(), rawBody) }.getOrNull()
        val msg = obj?.get("error")?.jsonPrimitive?.content ?: "HTTP $statusCode"
        val code = obj?.get("code")?.jsonPrimitive?.content ?: "HTTP_$statusCode"
        val isOk = obj?.get("ok")?.jsonPrimitive?.booleanOrNull
        return ApiHttpException(statusCode, code, if (isOk == false) msg else msg)
    }
}
