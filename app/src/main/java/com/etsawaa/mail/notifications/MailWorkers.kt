package com.etsawaa.mail.notifications

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.etsawaa.mail.EtsawaaMailApp
import java.util.concurrent.TimeUnit

class PeriodicMailSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as? EtsawaaMailApp ?: return Result.success()
        if (app.sessionStore.getAccessToken() == null) return Result.success()
        return runCatching {
            app.repository.flushPendingWorkAndSync()
            Result.success()
        }.getOrElse { Result.retry() }
    }
}

class OutboxFlushWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as? EtsawaaMailApp ?: return Result.success()
        if (app.sessionStore.getAccessToken() == null) return Result.success()
        return runCatching {
            app.repository.flushPendingWorkAndSync()
            Result.success()
        }.getOrElse { Result.retry() }
    }
}

object MailWorkScheduler {
    private const val PERIODIC_SYNC_WORK = "etsawaa_periodic_mail_sync"
    private const val OUTBOX_FLUSH_WORK = "etsawaa_outbox_flush"

    fun schedulePeriodicSync(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val req = PeriodicWorkRequestBuilder<PeriodicMailSyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            PERIODIC_SYNC_WORK,
            ExistingPeriodicWorkPolicy.KEEP,
            req,
        )
    }

    fun enqueueImmediateFlush(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val req = OneTimeWorkRequestBuilder<OutboxFlushWorker>()
            .setConstraints(constraints)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(
            OUTBOX_FLUSH_WORK,
            ExistingWorkPolicy.REPLACE,
            req,
        )
    }

    fun cancelAllWork(context: Context) {
        val wm = WorkManager.getInstance(context)
        wm.cancelUniqueWork(PERIODIC_SYNC_WORK)
        wm.cancelUniqueWork(OUTBOX_FLUSH_WORK)
    }
}
