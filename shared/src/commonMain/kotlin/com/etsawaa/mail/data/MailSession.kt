package com.etsawaa.mail.data

import com.etsawaa.mail.domain.AccountProfile
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.ThemeMode
import kotlinx.coroutines.flow.Flow

data class StoredPrefsState(
    val isSignedIn: Boolean = false,
    val account: AccountProfile? = null,
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val language: AppLang = AppLang.EN,
    val serverUrl: String = "https://mail.etsawaa.com",
    val askedNotificationPermission: Boolean = false,
    val pushServerConfigured: Boolean = false,
)

interface MailSession : MailCredentials {
    val prefsFlow: Flow<StoredPrefsState>
    suspend fun saveSession(accessToken: String, refreshToken: String, account: AccountProfile, pushConfigured: Boolean)
    suspend fun updateProfile(name: String, signature: String)
    suspend fun setServerUrl(url: String)
    suspend fun setThemeMode(mode: ThemeMode)
    suspend fun setLanguage(lang: AppLang)
    suspend fun markNotificationPermissionAsked()
    suspend fun getSyncStates(): Pair<String, String>
    suspend fun setSyncStates(mailboxState: String, emailState: String, pushConfigured: Boolean? = null)
    suspend fun isInitialNotificationSeeded(): Boolean
    suspend fun markInitialNotificationSeeded()
    suspend fun setRegisteredFcmToken(token: String?)
    suspend fun getRegisteredFcmToken(): String?
    suspend fun clearSessionPreservingAppearance()
}
