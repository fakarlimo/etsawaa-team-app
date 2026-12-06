package com.etsawaa.mail.staff

import android.content.Context
import android.util.Base64
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeyTemplates
import com.google.crypto.tink.aead.AeadConfig
import com.google.crypto.tink.integration.android.AndroidKeysetManager
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.staffDataStore: DataStore<Preferences> by preferencesDataStore(name = "etsawaa_staff_prefs")

/** Staff portal session, encrypted with a key held in the Android Keystore (separate from the mail session). */
class StaffSessionStore(private val context: Context) {
    @Volatile var generation: Long = 0; private set
    private val keyAccess = stringPreferencesKey("enc_access")
    private val keyRefresh = stringPreferencesKey("enc_refresh")
    private val keyExpires = longPreferencesKey("expires_at")
    private val keyUser = stringPreferencesKey("user_id")
    private val keyEmail = stringPreferencesKey("email")
    private val keyPushToken = stringPreferencesKey("registered_push_token")
    private val keyCache = stringPreferencesKey("profile_cache")
    private val ad = "com.etsawaa.mail.staff.v1".toByteArray()

    private val aead: Aead by lazy {
        AeadConfig.register()
        AndroidKeysetManager.Builder()
            .withSharedPref(context, "etsawaa_staff_keyset", "etsawaa_staff_keyset_prefs")
            .withKeyTemplate(KeyTemplates.get("AES256_GCM"))
            .withMasterKeyUri("android-keystore://etsawaa_staff_master_key")
            .build()
            .keysetHandle
            .getPrimitive(Aead::class.java)
    }

    private fun enc(v: String) = Base64.encodeToString(aead.encrypt(v.toByteArray(), ad), Base64.NO_WRAP)
    private fun dec(v: String?) = v?.let { runCatching { String(aead.decrypt(Base64.decode(it, Base64.NO_WRAP), ad)) }.getOrNull() }

    /** True while a refresh token is stored (the portal is linked). */
    val linked: Flow<Boolean> = context.staffDataStore.data.map { !it[keyRefresh].isNullOrBlank() }
    val email: Flow<String?> = context.staffDataStore.data.map { it[keyEmail] }

    suspend fun save(t: StaffTokens, expected: Long = generation) {
        context.staffDataStore.edit {
            if (expected != generation) throw kotlinx.coroutines.CancellationException()
            it[keyAccess] = enc(t.access)
            it[keyRefresh] = enc(t.refresh)
            it[keyExpires] = t.expiresAt
            if (t.userId.isNotBlank()) it[keyUser] = t.userId
        }
    }

    suspend fun setEmail(email: String) { context.staffDataStore.edit { it[keyEmail] = email } }
    suspend fun access(): String? = dec(context.staffDataStore.data.first()[keyAccess])
    suspend fun refresh(): String? = dec(context.staffDataStore.data.first()[keyRefresh])
    suspend fun expiresAt(): Long = context.staffDataStore.data.first()[keyExpires] ?: 0L
    suspend fun userId(): String? = context.staffDataStore.data.first()[keyUser]
    suspend fun pushToken(): String? = context.staffDataStore.data.first()[keyPushToken]
    suspend fun setPushToken(token: String?) {
        context.staffDataStore.edit { if (token == null) it.remove(keyPushToken) else it[keyPushToken] = token }
    }

    /** Last known profile JSON, so the shell can draw instantly while the network loads. */
    suspend fun cachedProfile(): String? = context.staffDataStore.data.first()[keyCache]
    suspend fun cacheProfile(json: String, userId: String) { context.staffDataStore.edit { if (it[keyUser] == userId) it[keyCache] = json } }

    suspend fun clear() {
        generation++
        context.staffDataStore.edit { it.clear() }
    }
}
