package com.etsawaa.mail.notifications

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.etsawaa.mail.MainActivity
import com.etsawaa.mail.R
import com.etsawaa.mail.data.MailDao
import com.etsawaa.mail.data.NotifiedMessageEntity
import com.etsawaa.mail.domain.MessageSummary

object AppNotificationHelper {
    const val CHANNEL_NEW_MAIL = "etsawaa_new_mail"
    private const val GROUP_KEY_INBOX = "com.etsawaa.mail.INBOX_GROUP"
    private const val SUMMARY_NOTIFICATION_ID = 9001

    const val EXTRA_OPEN_MESSAGE_ID = "extra_open_message_id"
    const val EXTRA_OPEN_MAILBOX_ID = "extra_open_mailbox_id"

    fun ensureChannels(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_NEW_MAIL,
            context.getString(R.string.notif_channel_mail),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = context.getString(R.string.notif_channel_mail_desc)
            setShowBadge(true)
        }
        nm.createNotificationChannel(channel)
    }

    fun hasNotificationPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        }
    }

    /**
     * Gmail-style notification dispatcher:
     * - If app is open in foreground: shows NO notification (inbox updates live).
     * - If app is closed/background: posts notification with Sender + Subject, tapping opens that exact message,
     *   groups 2+ messages under an expandable InboxStyle summary, and never re-notifies already-notified messages.
     */
    suspend fun processIncomingMessages(
        context: Context,
        dao: MailDao,
        inboxMailboxId: String,
        newUnreadInboxMessages: List<MessageSummary>,
        seedOnlyWithoutShowing: Boolean,
    ) {
        ensureChannels(context)
        val alreadyNotifiedIds = dao.getAllNotified().map { it.messageId }.toSet()
        val fresh = newUnreadInboxMessages.filter { it.id !in alreadyNotifiedIds && it.isUnread }

        if (fresh.isEmpty()) return

        // If seeding initial inbox on first login OR app is currently visible in the foreground,
        // record them so we don't notify retroactively, without showing any OS notification!
        if (seedOnlyWithoutShowing || AppVisibilityTracker.isForeground.value || !hasNotificationPermission(context)) {
            dao.upsertNotified(
                fresh.map { m ->
                    NotifiedMessageEntity(
                        messageId = m.id,
                        sender = m.from?.firstOrNull()?.displayShort() ?: "—",
                        subject = m.subject?.takeIf { it.isNotBlank() } ?: context.getString(R.string.no_subject),
                        preview = m.preview,
                        notifiedAt = System.currentTimeMillis(),
                        isActiveInShade = false,
                    )
                }
            )
            return
        }

        val now = System.currentTimeMillis()
        val entities = fresh.map { m ->
            NotifiedMessageEntity(
                messageId = m.id,
                sender = m.from?.firstOrNull()?.displayShort() ?: "—",
                subject = m.subject?.takeIf { it.isNotBlank() } ?: context.getString(R.string.no_subject),
                preview = m.preview,
                notifiedAt = now,
                isActiveInShade = true,
            )
        }
        dao.upsertNotified(entities)

        val nm = NotificationManagerCompat.from(context)
        for (item in entities) {
            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_OPEN_MESSAGE_ID, item.messageId)
                putExtra(EXTRA_OPEN_MAILBOX_ID, inboxMailboxId)
            }
            val pi = PendingIntent.getActivity(
                context,
                item.messageId.hashCode(),
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

            val notif = NotificationCompat.Builder(context, CHANNEL_NEW_MAIL)
                .setSmallIcon(R.drawable.ic_stat_etsawaa_mail)
                .setColor(ContextCompat.getColor(context, R.color.brand_red))
                .setContentTitle(item.sender)
                .setContentText(item.subject)
                .setStyle(
                    NotificationCompat.BigTextStyle()
                        .setBigContentTitle(item.sender)
                        .setSummaryText(item.subject)
                        .bigText(if (item.preview.isNotBlank()) "${item.subject}\n${item.preview}" else item.subject)
                )
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setGroup(GROUP_KEY_INBOX)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_EMAIL)
                .build()

            try {
                nm.notify(item.messageId, item.messageId.hashCode(), notif)
            } catch (_: SecurityException) {
                // Permission revoked mid-flight
            }
        }

        refreshGroupSummary(context, dao)
    }

    /**
     * Clears notifications automatically as soon as messages are read, moved out of Inbox, or deleted.
     */
    suspend fun clearNotificationsForMessages(context: Context, dao: MailDao, messageIds: List<String>) {
        if (messageIds.isEmpty()) return
        dao.markNotificationsCleared(messageIds)
        val nm = NotificationManagerCompat.from(context)
        for (id in messageIds) {
            nm.cancel(id, id.hashCode())
        }
        refreshGroupSummary(context, dao)
    }

    private suspend fun refreshGroupSummary(context: Context, dao: MailDao) {
        val nm = NotificationManagerCompat.from(context)
        val active = dao.getActiveShadeNotifications()
        if (active.size < 2 || !hasNotificationPermission(context)) {
            if (active.isEmpty()) {
                nm.cancel(SUMMARY_NOTIFICATION_ID)
            }
            return
        }

        val inboxIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            SUMMARY_NOTIFICATION_ID,
            inboxIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val inboxStyle = NotificationCompat.InboxStyle()
            .setBigContentTitle(context.resources.getQuantityString(R.plurals.notif_summary_title, active.size, active.size))
        active.take(6).forEach { item ->
            inboxStyle.addLine("${item.sender} — ${item.subject}")
        }

        val summary = NotificationCompat.Builder(context, CHANNEL_NEW_MAIL)
            .setSmallIcon(R.drawable.ic_stat_etsawaa_mail)
            .setColor(ContextCompat.getColor(context, R.color.brand_red))
            .setContentTitle(context.getString(R.string.app_name))
            .setContentText(context.resources.getQuantityString(R.plurals.notif_summary_title, active.size, active.size))
            .setStyle(inboxStyle)
            .setContentIntent(pi)
            .setGroup(GROUP_KEY_INBOX)
            .setGroupSummary(true)
            .setAutoCancel(true)
            .build()

        try {
            nm.notify(SUMMARY_NOTIFICATION_ID, summary)
        } catch (_: SecurityException) {
            // ignore
        }
    }

    fun cancelAllNotifications(context: Context) {
        context.getSystemService(android.app.NotificationManager::class.java).activeNotifications.filter { it.tag != "staff" }.forEach { NotificationManagerCompat.from(context).cancel(it.tag, it.id) }
    }
}
