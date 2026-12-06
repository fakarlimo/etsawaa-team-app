package com.etsawaa.mail.staff

import android.util.Base64
import com.etsawaa.mail.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.UUID
import java.util.concurrent.TimeUnit

/** An error from the staff portal; [code] is the server's code (e.g. CODE_INVALID, NOT_ALLOWED). */
class StaffException(val code: String, message: String = code, val status: Int = 0) : Exception(message)

data class StaffTokens(val access: String, val refresh: String, val expiresAt: Long, val userId: String)

data class TotpEnrollment(val factorId: String, val secret: String, val uri: String)

/**
 * Thin client for the staff portal's Supabase project (auth, tables, RPCs, edge functions, storage).
 * Business rules stay on the server (RLS, app_command, operations function) so the iPhone version can reuse
 * the same calls.
 */
class StaffClient(private val store: StaffSessionStore) {
    private val base = BuildConfig.STAFF_SUPABASE_URL.trimEnd('/')
    private val key = BuildConfig.STAFF_SUPABASE_KEY
    private val json = Json { ignoreUnknownKeys = true; isLenient = true; explicitNulls = false }
    private val jsonType = "application/json; charset=utf-8".toMediaType()
    private val refreshLock = Mutex()
    private val http = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(120, TimeUnit.SECONDS)
        .build()

    /** Called when the refresh token is no longer valid; the app returns to the linking screen. */
    var onSessionLost: () -> Unit = {}

    val configured: Boolean get() = base.startsWith("https://") && key.isNotBlank()

    // ---------- auth ----------

    suspend fun signIn(email: String, password: String): StaffTokens {
        val epoch = store.generation
        val body = buildJsonObject { put("email", email.trim()); put("password", password) }
        val res = raw("POST", "$base/auth/v1/token?grant_type=password", body.toString(), token = null)
        return saveTokens(res, epoch)
    }

    suspend fun signOut(onCleared: () -> Unit = {}) {
        val access = store.access()
        val push = store.pushToken()
        // Clear first: a slow remote logout must never erase a subsequently linked account.
        store.clear()
        onCleared()
        if (access != null) {
            if (push != null) runCatching { raw("POST", "$base/rest/v1/rpc/unregister_push_device", buildJsonObject { put("p_token", push) }.toString(), token = access) }
            runCatching { raw("POST", "$base/auth/v1/logout", "{}", token = access) }
        }
    }

    suspend fun currentAal(): String = store.access()?.let { claim(it, "aal") } ?: "aal1"

    suspend fun userId(): String? = store.userId()

    suspend fun user(): JsonObject = authed("GET", "$base/auth/v1/user", null).jsonObject

    /** Verified and unverified TOTP factors of the signed-in user. */
    suspend fun factors(): List<JsonObject> =
        (user()["factors"] as? JsonArray)?.map { it.jsonObject }?.filter { it.str("factor_type") == "totp" } ?: emptyList()

    suspend fun enrollTotp(): TotpEnrollment {
        for (f in factors()) if (f.str("status") == "unverified") unenroll(f.str("id"))
        val body = buildJsonObject {
            put("factor_type", "totp")
            put("friendly_name", "Etsawaa app ${System.currentTimeMillis()}")
        }
        val res = authed("POST", "$base/auth/v1/factors", body.toString()).jsonObject
        val totp = res["totp"]?.jsonObject ?: throw StaffException("ENROLL_FAILED")
        return TotpEnrollment(res.str("id"), totp.str("secret"), totp.str("uri"))
    }

    suspend fun unenroll(factorId: String) {
        authed("DELETE", "$base/auth/v1/factors/$factorId", null)
    }

    /** Challenge + verify in one step; on success the session is upgraded to aal2. */
    suspend fun verifyTotp(factorId: String, code: String) {
        val epoch = store.generation
        val challenge = authed("POST", "$base/auth/v1/factors/$factorId/challenge", "{}").jsonObject
        val body = buildJsonObject { put("challenge_id", challenge.str("id")); put("code", code) }
        val res = try {
            authed("POST", "$base/auth/v1/factors/$factorId/verify", body.toString()).jsonObject
        } catch (e: StaffException) {
            throw StaffException("CODE_INVALID", e.message ?: "CODE_INVALID", e.status)
        }
        saveTokens(res, epoch)
    }

    suspend fun updateUser(fields: JsonObject) {
        authed("PUT", "$base/auth/v1/user", fields.toString())
    }

    // ---------- data ----------

    /** Every row of [table] the user may read (RLS applies), paged by primary key like the website. */
    suspend fun rows(table: String, pk: String = primaryKey(table)): List<JsonObject> {
        val out = ArrayList<JsonObject>()
        var cursor: String? = null
        while (true) {
            val url = "$base/rest/v1/$table".toHttpUrl().newBuilder()
                .addQueryParameter("select", "*")
                .addQueryParameter("order", pk)
                .addQueryParameter("limit", "1000")
                .apply { if (cursor != null) addQueryParameter(pk, "gt.$cursor") }
                .build().toString()
            val page = authed("GET", url, null).jsonArray.map { it.jsonObject }
            out.addAll(page)
            if (page.size < 1000) break
            cursor = page.last().str(pk)
        }
        return out
    }

    /** One filtered query, e.g. select("profiles", "id=eq.123"). */
    suspend fun select(table: String, filter: String): List<JsonObject> =
        authed("GET", "$base/rest/v1/$table?select=*&$filter", null).jsonArray.map { it.jsonObject }

    suspend fun upsert(table: String, row: JsonObject) {
        authed("POST", "$base/rest/v1/$table", row.toString(), extra = mapOf("Prefer" to "resolution=merge-duplicates,return=minimal"))
    }

    suspend fun delete(table: String, filter: String) {
        authed("DELETE", "$base/rest/v1/$table?$filter", null)
    }

    suspend fun rpc(name: String, args: JsonObject = JsonObject(emptyMap())): JsonElement =
        authed("POST", "$base/rest/v1/rpc/$name", args.toString())

    suspend fun rpcRows(name: String, args: JsonObject): List<JsonObject> {
        val rows = mutableListOf<JsonObject>()
        while (true) {
            val endpoint = "$base/rest/v1/rpc/$name?offset=${rows.size}&limit=1000"
            val page = authed("POST", endpoint, args.toString()).jsonArray.map { it.jsonObject }
            rows.addAll(page)
            if (page.size < 1000) return rows
        }
    }

    /** The website's generic write path: app_command(action, payload, idempotency key). */
    suspend fun command(action: String, payload: JsonObject, key: String = UUID.randomUUID().toString()): JsonObject {
        val args = buildJsonObject {
            put("p_action", action)
            put("p_payload", payload)
            put("p_key", key)
        }
        return (rpc("app_command", args) as? JsonObject) ?: JsonObject(emptyMap())
    }

    /** Server-only actions that run in the `operations` edge function. */
    suspend fun serverCommand(action: String, payload: JsonObject = JsonObject(emptyMap())): JsonObject {
        val body = buildJsonObject { put("action", action); put("payload", payload) }
        val res = authed("POST", "$base/functions/v1/operations", body.toString()) as? JsonObject
            ?: JsonObject(emptyMap())
        res.strOrNull("error")?.let { throw StaffException(it) }
        return res
    }

    // ---------- storage ----------

    suspend fun signedUrl(bucket: String, path: String, seconds: Int = 3600): String {
        val body = buildJsonObject { put("expiresIn", seconds) }
        val res = authed("POST", "$base/storage/v1/object/sign/$bucket/${path.trimStart('/')}", body.toString()).jsonObject
        val signed = res.strOrNull("signedURL") ?: res.strOrNull("signedUrl") ?: throw StaffException("SIGN_FAILED")
        return "$base/storage/v1${if (signed.startsWith("/")) signed else "/$signed"}"
    }

    suspend fun upload(bucket: String, path: String, bytes: ByteArray, mime: String, upsert: Boolean = true) {
        withContext(Dispatchers.IO) {
            suspend fun send(token: String): okhttp3.Response = http.newCall(
                Request.Builder().url("$base/storage/v1/object/$bucket/${path.trimStart('/')}")
                    .header("apikey", key)
                    .header("Authorization", "Bearer $token")
                    .header("x-upsert", upsert.toString())
                    .post(bytes.toRequestBody(mime.toMediaType()))
                    .build(),
            ).execute()
            var res = send(validAccess())
            if (res.code == 401) { res.close(); res = send(forceRefresh()) }
            res.use { if (!it.isSuccessful) throw StaffException("UPLOAD_FAILED", it.body?.string().orEmpty(), it.code) }
        }
    }

    /** Removes storage objects (paths returned by delete_* RPCs). */
    suspend fun removeObjects(bucket: String, paths: List<String>) {
        if (paths.isEmpty()) return
        val body = buildJsonObject { put("prefixes", JsonArray(paths.map { JsonPrimitive(it) })) }
        authed("DELETE", "$base/storage/v1/object/$bucket", body.toString())
    }

    suspend fun download(url: String, portalStorage: Boolean = true): ByteArray = withContext(Dispatchers.IO) {
        val request = Request.Builder().url(url)
        if (portalStorage) request.header("apikey", key)
        val maxBytes = if (portalStorage) 20 * 1024 * 1024 else 1024 * 1024
        http.newCall(request.build()).execute().use {
            if (!it.isSuccessful) throw StaffException("DOWNLOAD_FAILED", status = it.code)
            it.body?.byteStream()?.use { input ->
                val output = java.io.ByteArrayOutputStream(); val buffer = ByteArray(8192)
                while (true) { val count = input.read(buffer); if (count < 0) break; if (output.size() + count > maxBytes) throw StaffException("DOWNLOAD_FAILED");output.write(buffer,0,count) };output.toByteArray()
            } ?: ByteArray(0)
        }
    }

    // ---------- plumbing ----------

    private suspend fun authed(method: String, url: String, body: String?, extra: Map<String, String> = emptyMap()): JsonElement {
        return try {
            raw(method, url, body, validAccess(), extra)
        } catch (e: StaffException) {
            if (e.status != 401) throw e
            raw(method, url, body, forceRefresh(), extra)
        }
    }

    private suspend fun validAccess(): String {
        val access = store.access() ?: throw StaffException("NOT_SIGNED_IN", status = 401)
        if (store.expiresAt() - 60_000 > System.currentTimeMillis()) return access
        return forceRefresh(access)
    }

    private suspend fun forceRefresh(previous: String? = null): String = refreshLock.withLock {
        val now = store.access()
        if (now != null && previous != null && now != previous) return@withLock now
        val epoch = store.generation
        val refresh = store.refresh() ?: run { onSessionLost(); throw StaffException("NOT_SIGNED_IN", status = 401) }
        val body = buildJsonObject { put("refresh_token", refresh) }
        try {
            saveTokens(raw("POST", "$base/auth/v1/token?grant_type=refresh_token", body.toString(), token = null), epoch).access
        } catch (e: StaffException) {
            if (e.status in listOf(400, 401) && epoch == store.generation) { store.clear(); onSessionLost() }
            throw e
        }
    }

    private suspend fun saveTokens(res: JsonElement, epoch: Long = store.generation): StaffTokens {
        val o = res.jsonObject
        val access = o.str("access_token")
        val tokens = StaffTokens(
            access = access,
            refresh = o.str("refresh_token"),
            expiresAt = System.currentTimeMillis() + (o["expires_in"]?.toString()?.toLongOrNull() ?: 3600L) * 1000,
            userId = o["user"]?.jsonObject?.str("id") ?: claim(access, "sub").orEmpty(),
        )
        if (tokens.access.isBlank() || tokens.refresh.isBlank()) throw StaffException("SIGN_IN_FAILED")
        store.save(tokens, epoch)
        return tokens
    }

    private suspend fun raw(
        method: String,
        url: String,
        body: String?,
        token: String?,
        extra: Map<String, String> = emptyMap(),
    ): JsonElement = withContext(Dispatchers.IO) {
        val builder = Request.Builder().url(url)
            .header("apikey", key)
            .header("Accept", "application/json")
            .header("Authorization", "Bearer ${token ?: key}")
        extra.forEach { (k, v) -> builder.header(k, v) }
        val reqBody = body?.toRequestBody(jsonType)
        when (method) {
            "GET" -> builder.get()
            "DELETE" -> if (reqBody != null) builder.delete(reqBody) else builder.delete()
            else -> builder.method(method, reqBody ?: "{}".toRequestBody(jsonType))
        }
        val res = try {
            http.newCall(builder.build()).execute()
        } catch (e: java.io.IOException) {
            throw StaffException("OFFLINE", e.message ?: "OFFLINE")
        }
        res.use {
            val text = it.body?.string().orEmpty()
            if (!it.isSuccessful) throw StaffException(errorCode(text, it.code), errorMessage(text), it.code)
            if (text.isBlank()) JsonNull else runCatching { json.parseToJsonElement(text) }.getOrDefault(JsonNull)
        }
    }

    private fun errorCode(text: String, status: Int): String {
        val o = runCatching { json.parseToJsonElement(text).jsonObject }.getOrNull()
        val msg = listOfNotNull(o?.strOrNull("message"), o?.strOrNull("msg"), o?.strOrNull("error"),
            o?.strOrNull("error_description"), o?.strOrNull("error_code")).joinToString(" ")
        if (status == 400 && msg.contains("Invalid login", true)) return "INVALID_LOGIN"
        if (status == 429) return "RATE_LIMIT"
        KNOWN_CODES.firstOrNull { msg.contains(it) }?.let { return it }
        if (status == 401) return "NOT_SIGNED_IN"
        if (status == 403) return "NOT_ALLOWED"
        return msg.ifBlank { "REQUEST_FAILED" }
    }

    private fun errorMessage(text: String): String =
        runCatching { json.parseToJsonElement(text).jsonObject.strOrNull("message") }.getOrNull() ?: text.take(300)

    private fun claim(jwt: String, name: String): String? = runCatching {
        val part = jwt.split(".")[1]
        val decoded = String(Base64.decode(part, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
        json.parseToJsonElement(decoded).jsonObject.strOrNull(name)
    }.getOrNull()

    companion object {
        fun primaryKey(table: String) = when (table) {
            "system_settings" -> "key"
            "manager_permissions" -> "employee_id"
            "shipping_companies", "packaging_suppliers", "target_credits" -> "business_id"
            "appointment_outcomes" -> "appointment_id"
            else -> "id"
        }

        val KNOWN_CODES = listOf(
            "RECOVERY_UNAVAILABLE", "RECOVERY_LOCKED", "CODE_RATE_LIMIT", "CODE_INVALID", "ANSWER_INVALID",
            "EMAIL_CODE_REQUIRED", "EMAIL_SEND_FAILED", "RATINGS_LOCKED", "INVALID_RATING_DATE",
            "RATINGS_NOT_APPROVED", "RATINGS_NOT_READY", "CANNOT_RATE_SELF", "NOT_ALLOWED", "INVALID_PHONE",
            "DUPLICATE_RECORD", "RECORD_ALREADY_EXISTS", "RECORD_CHANGED", "PERIOD_LOCKED", "ATTENDANCE_INCOMPLETE",
            "PENDING_REQUESTS", "DEDUCTIONS_EXCEED_SALARY", "CYCLE_NOT_ENDED", "COMMENT_REQUIRED",
            "STORE_URL_REQUIRED", "REJECTION_REASON_REQUIRED", "USE_CYCLE_START", "DOCUMENT_LOCKED",
            "INVALID_INPUT", "REASON_REQUIRED", "FIELD_REQUIRED",
        )
    }
}

// ---------- small JSON helpers used across the staff screens ----------

fun JsonObject.str(name: String): String = strOrNull(name).orEmpty()

fun JsonObject.strOrNull(name: String): String? = when (val v = this[name]) {
    null, is JsonNull -> null
    is JsonPrimitive -> v.content
    else -> v.toString()
}

fun JsonObject.num(name: String): Double = strOrNull(name)?.toDoubleOrNull() ?: 0.0

fun JsonObject.bool(name: String): Boolean = strOrNull(name) == "true"

fun JsonObject.obj(name: String): JsonObject? = this[name] as? JsonObject

fun JsonObject.arr(name: String): List<JsonElement> = (this[name] as? JsonArray) ?: emptyList()
