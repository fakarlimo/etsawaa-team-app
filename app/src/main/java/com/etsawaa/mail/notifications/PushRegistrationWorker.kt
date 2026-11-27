package com.etsawaa.mail.notifications

import android.content.Context
import androidx.work.*
import com.etsawaa.mail.EtsawaaMailApp

class PushRegistrationWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context,params) {
    override suspend fun doWork(): Result {
        val app=applicationContext as EtsawaaMailApp
        val token=inputData.getString("token") ?: return Result.success()
        return try {
            if(app.staff.client.userId()!=null) app.staff.registerPush(token)
            if(app.sessionStore.getAccessToken()!=null){app.apiClient.registerFcmToken(token);app.sessionStore.setRegisteredFcmToken(token)}
            Result.success()
        } catch (_: Exception) { Result.retry() }
    }
    companion object {
        fun enqueue(context: Context, token: String) {
            val request=OneTimeWorkRequestBuilder<PushRegistrationWorker>().setInputData(workDataOf("token" to token)).setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
            WorkManager.getInstance(context).enqueueUniqueWork("etsawaa_push_registration",ExistingWorkPolicy.REPLACE,request)
        }
    }
}
