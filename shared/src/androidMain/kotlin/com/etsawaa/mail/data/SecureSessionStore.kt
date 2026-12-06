package com.etsawaa.mail.data

import android.content.Context
import android.util.Base64
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.etsawaa.mail.BuildConfig
import com.etsawaa.mail.domain.AccountProfile
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.ThemeMode
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeyTemplates
import com.google.crypto.tink.aead.AeadConfig
import com.google.crypto.tink.integration.android.AndroidKeysetManager
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.mailDataStore: DataStore<Preferences> by preferencesDataStore(name = "etsawaa_mail_prefs")

data class StoredPrefsState(
    val isSignedIn: Boolean = false,
    val account: AccountProfile? = null,
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val language: AppLang = AppLang.EN,
    val serverUrl: String = BuildConfig.DEFAULT_SERVER_URL,
    val askedNotificationPermission: Boolean = false,
    val pushServerConfigured: Boolean = false,
)

class SecureSessionStore(private val context: Context) : MailCredentials {
    companion object {
        private val KEY_ENC_ACCESS = stringPreferencesKey("enc_access_token")
        private val KEY_ENC_REFRESH = stringPreferencesKey("enc_refresh_token")
        private val KEY_EMAIL = stringPreferencesKey("account_email")
        private val KEY_NAME = stringPreferencesKey("account_name")
        private val KEY_SIGNATURE = stringPreferencesKey("account_signature")
        private val KEY_THEME = stringPreferencesKey("theme_mode")
        private val KEY_LANG = stringPreferencesKey("app_lang")
        private val KEY_SERVER_URL = stringPreferencesKey("server_url")
        private val KEY_MAILBOX_STATE = stringPreferencesKey("jmap_mailbox_state")
        private val KEY_EMAIL_STATE = stringPreferencesKey("jmap_email_state")
        private val KEY_INITIAL_SYNC_DONE = booleanPreferencesKey("initial_notif_seeded")
        private val KEY_ASKED_NOTIF = booleanPreferencesKey("asked_notif_permission")
        private val KEY_PUSH_SERVER_CFG = booleanPreferencesKey("push_server_configured")
        private val KEY_REGISTERED_FCM = stringPreferencesKey("registered_fcm_token")

        private val ASSOCIATED_DATA = "com.etsawaa.mail.session.v1".toByteArray(Charsets.UTF_8)
    }

    private val aead: Aead by lazy {
        AeadConfig.register()
        AndroidKeysetManager.Builder()
            .withSharedPref(context, "etsawaa_tink_keyset", "etsawaa_tink_keyset_prefs")
            .withKeyTemplate(KeyTemplates.get("AES256_GCM"))
            .withMasterKeyUri("android-keystore://etsawaa_mail_master_key")
            .build()
            .keysetHandle
            .getPrimitive(Aead::class.java)
    }

    private fun encrypt(plain: String): String {
        val bytes = aead.encrypt(plain.toByteArray(Charsets.UTF_8), ASSOCIATED_DATA)
        return Base64.encodeToString(bytes, Base64.NO_WRAP)
    }

    private fun decrypt(cipherBase64: String?): String? {
        if (cipherBase64.isNullOrBlank()) return null
        return runCatching {
            val raw = Base64.decode(cipherBase64, Base64.NO_WRAP)
            String(aead.decrypt(raw, ASSOCIATED_DATA), Charsets.UTF_8)
        }.getOrNull()
    }

    val prefsFlow: Flow<StoredPrefsState> = context.mailDataStore.data.map { p ->
        val email = p[KEY_EMAIL]
        val hasAccess = !p[KEY_ENC_ACCESS].isNullOrBlank()
        StoredPrefsState(
            isSignedIn = !email.isNullOrBlank() && hasAccess,
            account = if (!email.isNullOrBlank()) {
                AccountProfile(
                    email = email,
                    name = p[KEY_NAME].orEmpty().ifBlank { email.substringBefore("@") },
                    signature = p[KEY_SIGNATURE].orEmpty(),
                )
            } else null,
            themeMode = runCatching { ThemeMode.valueOf(p[KEY_THEME] ?: ThemeMode.SYSTEM.name) }.getOrDefault(ThemeMode.SYSTEM),
            language = when (p[KEY_LANG]) {
                "ar" -> AppLang.AR
                "en" -> AppLang.EN
                else -> if (java.util.Locale.getDefault().language == "ar") AppLang.AR else AppLang.EN
            },
            serverUrl = p[KEY_SERVER_URL]?.takeIf { it.isNotBlank() } ?: BuildConfig.DEFAULT_SERVER_URL,
            askedNotificationPermission = p[KEY_ASKED_NOTIF] ?: false,
            pushServerConfigured = p[KEY_PUSH_SERVER_CFG] ?: false,
        )
    }

    suspend fun saveSession(
        accessToken: String,
        refreshToken: String,
        account: AccountProfile,
        pushConfigured: Boolean,
    ) {
        val encAccess = encrypt(accessToken)
        val encRefresh = encrypt(refreshToken)
        context.mailDataStore.edit { p ->
            p[KEY_ENC_ACCESS] = encAccess
            p[KEY_ENC_REFRESH] = encRefresh
            p[KEY_EMAIL] = account.email
            p[KEY_NAME] = account.name
            p[KEY_SIGNATURE] = account.signature
            p[KEY_PUSH_SERVER_CFG] = pushConfigured
        }
    }

    override suspend fun updateTokens(accessToken: String, refreshToken: String) {
        val encAccess = encrypt(accessToken)
        val encRefresh = encrypt(refreshToken)
        context.mailDataStore.edit { p ->
            p[KEY_ENC_ACCESS] = encAccess
            p[KEY_ENC_REFRESH] = encRefresh
        }
    }

    suspend fun updateProfile(name: String, signature: String) {
        context.mailDataStore.edit { p ->
            p[KEY_NAME] = name
            p[KEY_SIGNATURE] = signature
        }
    }

    override suspend fun getAccessToken(): String? {
        val p = context.mailDataStore.data.first()
        return decrypt(p[KEY_ENC_ACCESS])
    }

    override suspend fun getRefreshToken(): String? {
        val p = context.mailDataStore.data.first()
        return decrypt(p[KEY_ENC_REFRESH])
    }

    override suspend fun getServerUrl(): String {
        val p = context.mailDataStore.data.first()
        return p[KEY_SERVER_URL]?.takeIf { it.isNotBlank() } ?: BuildConfig.DEFAULT_SERVER_URL
    }

    suspend fun setServerUrl(url: String) {
        context.mailDataStore.edit { p ->
            p[KEY_SERVER_URL] = url.trim().trimEnd('/')
        }
    }

    suspend fun setThemeMode(mode: ThemeMode) {
        context.mailDataStore.edit { p -> p[KEY_THEME] = mode.name }
    }

    suspend fun setLanguage(lang: AppLang) {
        context.mailDataStore.edit { p -> p[KEY_LANG] = lang.tag }
    }

    suspend fun markNotificationPermissionAsked() {
        context.mailDataStore.edit { p -> p[KEY_ASKED_NOTIF] = true }
    }

    suspend fun getSyncStates(): Pair<String, String> {
        val p = context.mailDataStore.data.first()
        return (p[KEY_MAILBOX_STATE].orEmpty()) to (p[KEY_EMAIL_STATE].orEmpty())
    }

    suspend fun setSyncStates(mailboxState: String, emailState: String, pushConfigured: Boolean? = null) {
        context.mailDataStore.edit { p ->
            p[KEY_MAILBOX_STATE] = mailboxState
            p[KEY_EMAIL_STATE] = emailState
            if (pushConfigured != null) p[KEY_PUSH_SERVER_CFG] = pushConfigured
        }
    }

    suspend fun isInitialNotificationSeeded(): Boolean =
        context.mailDataStore.data.first()[KEY_INITIAL_SYNC_DONE] ?: false

    suspend fun markInitialNotificationSeeded() {
        context.mailDataStore.edit { p -> p[KEY_INITIAL_SYNC_DONE] = true }
    }

    suspend fun setRegisteredFcmToken(token: String?) {
        context.mailDataStore.edit { p ->
            if (token.isNullOrBlank()) p.remove(KEY_REGISTERED_FCM)
            else p[KEY_REGISTERED_FCM] = token
        }
    }

    suspend fun getRegisteredFcmToken(): String? =
        context.mailDataStore.data.first()[KEY_REGISTERED_FCM]

    suspend fun clearSessionPreservingAppearance() {
        context.mailDataStore.edit { p ->
            p.remove(KEY_ENC_ACCESS)
            p.remove(KEY_ENC_REFRESH)
            p.remove(KEY_EMAIL)
            p.remove(KEY_NAME)
            p.remove(KEY_SIGNATURE)
            p.remove(KEY_MAILBOX_STATE)
            p.remove(KEY_EMAIL_STATE)
            p.remove(KEY_INITIAL_SYNC_DONE)
            p.remove(KEY_REGISTERED_FCM)
            p.remove(KEY_PUSH_SERVER_CFG)
        }
    }
}
