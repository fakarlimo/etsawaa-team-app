package com.etsawaa.mail.data

import com.etsawaa.mail.domain.MessageSummary
import okio.Path

interface MailPlatform {
    val deviceName: String
    val cache: Path

    suspend fun syncPush()
    suspend fun unregisterPush()
    fun scheduleSync()
    fun enqueueFlush()
    fun cancelWork()
    fun cancelNotifications()
    suspend fun clearNotifications(dao: MailDao, ids: List<String>)
    suspend fun processIncomingMessages(
        dao: MailDao,
        inboxMailboxId: String,
        newUnreadInboxMessages: List<MessageSummary>,
        seedOnlyWithoutShowing: Boolean,
    )
}
