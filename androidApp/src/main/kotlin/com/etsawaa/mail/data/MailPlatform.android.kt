package com.etsawaa.mail.data

import android.content.Context
import android.os.Build
import com.etsawaa.mail.domain.MessageSummary
import com.etsawaa.mail.notifications.AppNotificationHelper
import com.etsawaa.mail.notifications.MailWorkScheduler
import com.etsawaa.mail.notifications.PushManager
import okio.Path.Companion.toOkioPath

class AndroidMailPlatform(
    private val context: Context,
    private val store: SecureSessionStore,
    private val api: MobileApiClient,
) : MailPlatform {
    override val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
    override val cache = context.cacheDir.toOkioPath()

    override suspend fun syncPush() = PushManager.syncFcmTokenIfAvailable(context, store, api)
    override suspend fun unregisterPush() = PushManager.unregisterAndDeleteFcmToken(context, store, api)
    override fun scheduleSync() = MailWorkScheduler.schedulePeriodicSync(context)
    override fun enqueueFlush() = MailWorkScheduler.enqueueImmediateFlush(context)
    override fun cancelWork() = MailWorkScheduler.cancelAllWork(context)
    override fun cancelNotifications() = AppNotificationHelper.cancelAllNotifications(context)

    override suspend fun clearNotifications(dao: MailDao, ids: List<String>) =
        AppNotificationHelper.clearNotificationsForMessages(context, dao, ids)

    override suspend fun processIncomingMessages(
        dao: MailDao,
        inboxMailboxId: String,
        newUnreadInboxMessages: List<MessageSummary>,
        seedOnlyWithoutShowing: Boolean,
    ) = AppNotificationHelper.processIncomingMessages(context, dao, inboxMailboxId, newUnreadInboxMessages, seedOnlyWithoutShowing)
}
