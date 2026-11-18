package com.etsawaa.mail.notifications

import com.etsawaa.mail.EtsawaaMailApp
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Receives empty high-priority FCM `data` wake-up signals (`type == "mail_wakeup"`).
 * No email content (no sender, subject, body, or address) ever travels over FCM;
 * this service simply triggers our authenticated Mobile API delta sync.
 */
class EtsawaaFirebaseMessagingService : FirebaseMessagingService() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        val app = application as? EtsawaaMailApp ?: return
        serviceScope.launch {
            runCatching {
                if (app.sessionStore.getAccessToken() != null) {
                    app.apiClient.registerFcmToken(token)
                    app.sessionStore.setRegisteredFcmToken(token)
                }
            }
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        if (message.data["type"] != "mail_wakeup") return
        val app = application as? EtsawaaMailApp ?: return
        serviceScope.launch {
            runCatching {
                app.repository.syncNow()
            }
        }
    }
}
