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
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        PushRegistrationWorker.enqueue(applicationContext, token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val app = application as? EtsawaaMailApp ?: return
        if (message.data["type"] == "staff_notification") {
            // Enqueue synchronously before the FCM callback returns. Resolve account locally only.
            val account = kotlinx.coroutines.runBlocking { app.staff.client.userId() }
            if (account != null) StaffNotificationWorker.enqueue(app, message.data["id"].orEmpty(), account)
            return
        }
        if (message.data["type"] != "mail_wakeup") return
        MailWorkScheduler.enqueueImmediateFlush(app)
    }
}
