package com.etsawaa.mail.platform

import com.etsawaa.mail.notifications.PushRegistrationWorker
import android.content.Context
import com.etsawaa.mail.notifications.PushManager
import com.etsawaa.mail.notifications.StaffNotificationWorker
import com.etsawaa.mail.staff.StaffRepository
import com.etsawaa.mail.staff.str
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.tasks.await

class AndroidStaffDevice(private val context: Context) : StaffDevice {
    override suspend fun registerStaffPush(repo: StaffRepository) {
        if (PushManager.isFirebaseAvailable(context)) repo.registerPush(FirebaseMessaging.getInstance().token.await())
    }

    override suspend fun onStaffForeground(repo: StaffRepository) {
        if (PushManager.isFirebaseAvailable(context)) {
            PushRegistrationWorker.enqueue(context, FirebaseMessaging.getInstance().token.await())
        }
        val id = repo.client.userId() ?: return
        repo.client.select("notifications", "recipient_id=eq.$id&read_at=is.null").forEach {
            StaffNotificationWorker.enqueue(context, it.str("id"), id)
        }
    }
}
