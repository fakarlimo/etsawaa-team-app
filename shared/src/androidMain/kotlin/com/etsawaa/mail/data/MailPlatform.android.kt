package com.etsawaa.mail.data

import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import com.etsawaa.mail.domain.AttachmentItem
import com.etsawaa.mail.domain.EmailUtils
import com.etsawaa.mail.domain.MessageSummary
import com.etsawaa.mail.notifications.AppNotificationHelper
import com.etsawaa.mail.notifications.MailWorkScheduler
import com.etsawaa.mail.notifications.PushManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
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

suspend fun MailRepository.uploadFromAndroidUri(context: Context, uri: Uri): Result<AttachmentItem> = runCatching {
    val (name, type, bytes) = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        var name = "attachment"
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
            if (it.moveToFirst()) {
                val column = it.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (column >= 0 && !it.isNull(column)) name = it.getString(column)
                val size = it.getColumnIndex(OpenableColumns.SIZE)
                require(size < 0 || it.isNull(size) || it.getLong(size) <= EmailUtils.MAX_ATTACHMENT_BYTES) { "TOO_LARGE" }
            }
        }
        val bytes = resolver.openInputStream(uri)?.use { input ->
            val limit = EmailUtils.MAX_ATTACHMENT_BYTES.toInt()
            val buffer = ByteArray(8192)
            val output = java.io.ByteArrayOutputStream()
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                require(output.size() + count <= limit) { "TOO_LARGE" }
                output.write(buffer, 0, count)
            }
            output.toByteArray()
        } ?: error("Cannot read selected file")
        Triple(name, resolver.getType(uri) ?: "application/octet-stream", bytes)
    }
    uploadAttachment(name, type, bytes).getOrThrow()
}
