package com.etsawaa.mail.notifications

import android.content.Context
import androidx.work.*
import com.etsawaa.mail.EtsawaaMailApp
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import kotlinx.coroutines.flow.first
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Fetch content through RLS; FCM contains only a notification id. */
class StaffNotificationWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
    // WorkManager uses a foreground service for expedited work on Android 8–11.
    override suspend fun getForegroundInfo(): ForegroundInfo {
        val app=applicationContext as EtsawaaMailApp
        val ar=app.sessionStore.prefsFlow.first().language==AppLang.AR
        val manager=app.getSystemService(android.app.NotificationManager::class.java)
        manager.createNotificationChannel(android.app.NotificationChannel("staff_sync",if(ar) "مزامنة الإشعارات" else "Notification sync",android.app.NotificationManager.IMPORTANCE_LOW))
        val notification=androidx.core.app.NotificationCompat.Builder(app,"staff_sync")
            .setSmallIcon(com.etsawaa.mail.R.drawable.ic_stat_etsawaa_mail)
            .setContentTitle(if(ar) "مزامنة الإشعارات" else "Notification sync").setOngoing(true).setSilent(true).build()
        return ForegroundInfo(0x53544146,notification)
    }

    override suspend fun doWork(): Result {
        val app = applicationContext as EtsawaaMailApp
        val account = inputData.getString("account") ?: return Result.success()
        if (app.staff.client.userId() != account) return Result.success()
        val epoch = app.staff.generation
        return try {
            val id = inputData.getString("id") ?: return Result.success()
            val row = app.staff.client.select("notifications", "id=eq.$id").firstOrNull() ?: return Result.success()
            if (app.staff.client.userId() != account || epoch != app.staff.generation || row.str("recipient_id") != account || row.strOrNull("read_at") != null) return Result.success()
            val ar = app.sessionStore.prefsFlow.first().language == AppLang.AR
            StaffNotifications.show(app, id, app.staff.i18n.t(row.str("title"), ar), row.strOrNull("body")?.let { app.staff.i18n.t(it, ar) }, row.strOrNull("href"), row.strOrNull("kind"), ar, account)
            app.staff.refreshAllAsync()
            Result.success()
        } catch (_: Exception) { if (runAttemptCount < 10) Result.retry() else Result.failure() }
    }

    companion object {
        fun enqueue(context: Context, id: String, account: String) {
            if (runCatching { UUID.fromString(id) }.isFailure) return
            val work = OneTimeWorkRequestBuilder<StaffNotificationWorker>()
                .setInputData(workDataOf("id" to id, "account" to account))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST).addTag("staff").build()
            WorkManager.getInstance(context).enqueueUniqueWork("staff:$account:$id", ExistingWorkPolicy.KEEP, work)
        }
    }
}
