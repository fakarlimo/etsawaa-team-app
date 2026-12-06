package com.etsawaa.mail.data

import kotlinx.serialization.encodeToString
import com.etsawaa.mail.IosServices
import com.etsawaa.mail.domain.AccountProfile
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.ThemeMode
import com.etsawaa.mail.staff.StaffSession
import com.etsawaa.mail.staff.StaffTokens
import com.russhwolf.settings.Settings
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

private const val MAIL_SECRET = "mail-session"
private const val STAFF_SECRET = "staff-session"
private const val DEFAULT_MAIL_URL = "https://mail.etsawaa.com"

@Serializable
private data class MailTokens(val access: String, val refresh: String, val account: AccountProfile)

internal class IosMailSession(private val prefs: Settings, private val services: IosServices) : MailSession {
    private val lock = Mutex()
    private val state = MutableStateFlow(snapshot())
    override val prefsFlow = state.asStateFlow()

    private fun tokens(): MailTokens? = services.getSecret(MAIL_SECRET)?.let { Json.decodeFromString<MailTokens>(it) }
    private fun snapshot(): StoredPrefsState {
        val session = tokens()
        return StoredPrefsState(
            isSignedIn = session != null,
            account = session?.account,
            themeMode = runCatching { ThemeMode.valueOf(prefs.getString("theme", "SYSTEM")) }.getOrDefault(ThemeMode.SYSTEM),
            language = if (prefs.getString("language", services.language).substringBefore("-") == "ar") AppLang.AR else AppLang.EN,
            serverUrl = prefs.getString("server", DEFAULT_MAIL_URL),
            askedNotificationPermission = prefs.getBoolean("notificationPrompted", false),
            pushServerConfigured = false,
        )
    }

    private fun replaceSession(session: MailTokens?) {
        check(services.setSecret(MAIL_SECRET, session?.let { Json.encodeToString(it) })) { "Could not save the mail session" }
    }

    private suspend fun update(block: () -> Unit) {
        lock.withLock {
            block()
            state.value = snapshot()
        }
    }

    override suspend fun getAccessToken() = lock.withLock { tokens()?.access }
    override suspend fun getRefreshToken() = lock.withLock { tokens()?.refresh }
    override suspend fun getServerUrl() = state.value.serverUrl

    override suspend fun saveSession(accessToken: String, refreshToken: String, account: AccountProfile, pushConfigured: Boolean) =
        update { replaceSession(MailTokens(accessToken, refreshToken, account)) }

    override suspend fun updateTokens(accessToken: String, refreshToken: String) = update {
        tokens()?.let { replaceSession(it.copy(access = accessToken, refresh = refreshToken)) }
    }

    override suspend fun updateProfile(name: String, signature: String) = update {
        tokens()?.let { replaceSession(it.copy(account = it.account.copy(name = name, signature = signature))) }
    }

    override suspend fun setServerUrl(url: String) = update { prefs.putString("server", url.trim().trimEnd('/')) }
    override suspend fun setThemeMode(mode: ThemeMode) = update { prefs.putString("theme", mode.name) }
    override suspend fun setLanguage(lang: AppLang) = update { prefs.putString("language", lang.tag) }
    override suspend fun markNotificationPermissionAsked() = update { prefs.putBoolean("notificationPrompted", true) }
    override suspend fun getSyncStates() = lock.withLock { prefs.getString("mailboxState", "") to prefs.getString("emailState", "") }
    override suspend fun setSyncStates(mailboxState: String, emailState: String, pushConfigured: Boolean?) {
        lock.withLock {
            prefs.putString("mailboxState", mailboxState)
            prefs.putString("emailState", emailState)
        }
    }

    override suspend fun isInitialNotificationSeeded() = prefs.getBoolean("seeded", false)
    override suspend fun markInitialNotificationSeeded() = prefs.putBoolean("seeded", true)
    override suspend fun setRegisteredFcmToken(token: String?) = Unit
    override suspend fun getRegisteredFcmToken(): String? = null

    override suspend fun clearSessionPreservingAppearance() = update {
        replaceSession(null)
        listOf("mailboxState", "emailState", "seeded").forEach(prefs::remove)
    }
}

@Serializable
private data class IosStaffTokens(val access: String, val refresh: String, val expires: Long, val user: String)

internal class IosStaffSession(private val prefs: Settings, private val services: IosServices) : StaffSession {
    private val lock = Mutex()
    private val epoch = MutableStateFlow(0L)
    override val generation: Long get() = epoch.value
    private val signedIn = MutableStateFlow(tokens() != null)
    private val address = MutableStateFlow(prefs.getStringOrNull("email"))
    override val linked = signedIn.asStateFlow()
    override val email = address.asStateFlow()

    private fun tokens(): IosStaffTokens? = services.getSecret(STAFF_SECRET)?.let { Json.decodeFromString<IosStaffTokens>(it) }

    override suspend fun save(tokens: StaffTokens, expected: Long) {
        lock.withLock {
            if (generation != expected) throw kotlinx.coroutines.CancellationException()
            val session = IosStaffTokens(tokens.access, tokens.refresh, tokens.expiresAt, tokens.userId.ifBlank { this.tokens()?.user.orEmpty() })
            check(services.setSecret(STAFF_SECRET, Json.encodeToString(session))) { "Could not save the staff session" }
            signedIn.value = true
        }
    }

    override suspend fun setEmail(email: String) = lock.withLock {
        prefs.putString("email", email)
        address.value = email
    }

    override suspend fun access() = lock.withLock { tokens()?.access }
    override suspend fun refresh() = lock.withLock { tokens()?.refresh }
    override suspend fun expiresAt() = lock.withLock { tokens()?.expires ?: 0L }
    override suspend fun userId() = lock.withLock { tokens()?.user }
    override suspend fun pushToken() = services.getSecret("staff-push")
    override suspend fun setPushToken(token: String?) {
        check(services.setSecret("staff-push", token)) { "Could not save the notification registration" }
    }

    override suspend fun cachedProfile() = lock.withLock { prefs.getStringOrNull("profile") }
    override suspend fun cacheProfile(json: String, userId: String) = lock.withLock {
        if (tokens()?.user == userId) prefs.putString("profile", json)
    }

    override suspend fun clear() = lock.withLock {
        epoch.value += 1
        check(services.setSecret(STAFF_SECRET, null)) { "Could not clear the staff session" }
        services.setSecret("staff-push", null)
        prefs.clear()
        signedIn.value = false
        address.value = null
    }
}
