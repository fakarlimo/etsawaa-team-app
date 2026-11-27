package com.etsawaa.mail.notifications

import com.etsawaa.mail.EtsawaaMailApp
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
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
            runCatching { if (app.staff.client.userId() != null) app.staff.registerPush(token) }
        }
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
        val app = application as? EtsawaaMailApp ?: return
        if (message.data["type"] == "staff_notification") {
            // The push carries only the id. Read the notification (RLS) and show it; fall back to a short
            // generic line if the phone has no connection right now.
            val id = message.data["id"].orEmpty()
            serviceScope.launch {
                val arabic = runCatching { app.sessionStore.prefsFlow.first().language == com.etsawaa.mail.domain.AppLang.AR }.getOrDefault(true)
                val row = runCatching { app.staff.client.select("notifications", "id=eq.$id").firstOrNull() }.getOrNull()
                val title = row?.let { app.staff.i18n.t(it["title"]?.toString()?.trim('"').orEmpty(), arabic) }
                    ?: if (arabic) "إشعار جديد من بوابة الموظفين" else "New staff portal notification"
                val body = row?.get("body")?.toString()?.trim('"')?.takeIf { it.isNotBlank() && it != "null" }?.let { app.staff.i18n.t(it, arabic) }
                val href = row?.get("href")?.toString()?.trim('"')?.takeIf { it != "null" }
                StaffNotifications.show(app, id.ifBlank { System.currentTimeMillis().toString() }, title, body, href, message.data["kind"], arabic)
                app.staff.refreshAllAsync()
            }
            return
        }
        if (message.data["type"] != "mail_wakeup") return
        serviceScope.launch {
            runCatching {
                app.repository.syncNow()
            }
        }
    }
}
