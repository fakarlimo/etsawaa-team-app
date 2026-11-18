package com.etsawaa.mail.notifications

import android.content.Context
import com.etsawaa.mail.data.MobileApiClient
import com.etsawaa.mail.data.SecureSessionStore
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.tasks.await

/**
 * Manages optional Firebase Cloud Messaging registration.
 * When `google-services.json` is absent, `isFirebaseAvailable` returns false with zero errors or crashes,
 * and periodic WorkManager sync continues seamlessly.
 */
object PushManager {
    fun isFirebaseAvailable(context: Context): Boolean {
        return runCatching { FirebaseApp.getApps(context).isNotEmpty() }.getOrDefault(false)
    }

    suspend fun syncFcmTokenIfAvailable(
        context: Context,
        sessionStore: SecureSessionStore,
        apiClient: MobileApiClient,
    ) {
        if (!isFirebaseAvailable(context)) return
        runCatching {
            val messaging = FirebaseMessaging.getInstance()
            messaging.isAutoInitEnabled = true
            val token = messaging.token.await()
            if (!token.isNullOrBlank()) {
                apiClient.registerFcmToken(token)
                sessionStore.setRegisteredFcmToken(token)
            }
        }
    }

    suspend fun unregisterAndDeleteFcmToken(
        context: Context,
        sessionStore: SecureSessionStore,
        apiClient: MobileApiClient,
    ) {
        runCatching { apiClient.unregisterFcmToken() }
        sessionStore.setRegisteredFcmToken(null)
        if (isFirebaseAvailable(context)) {
            runCatching {
                val messaging = FirebaseMessaging.getInstance()
                messaging.isAutoInitEnabled = false
                messaging.deleteToken().await()
            }
        }
    }
}
