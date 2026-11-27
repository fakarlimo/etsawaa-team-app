package com.etsawaa.mail.notifications

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.etsawaa.mail.MainActivity
import com.etsawaa.mail.R

/**
 * Staff portal notifications. They arrive as high-priority FCM data messages that carry the id, title, body and
 * link, so they show at once even when the app is closed; the same id is never shown twice.
 */
object StaffNotifications {
    const val CHANNEL_WORK = "etsawaa_work"
    const val CHANNEL_PAY = "etsawaa_pay"
    const val CHANNEL_REMINDERS = "etsawaa_reminders"
    const val EXTRA_HREF = "extra_staff_href"
    private const val PREFS = "etsawaa_staff_notified"

    fun ensureChannels(context: Context, arabic: Boolean) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build()
        fun channel(id: String, ar: String, en: String, desc: Pair<String, String>) = NotificationChannel(id, if (arabic) ar else en, NotificationManager.IMPORTANCE_HIGH).apply {
            description = if (arabic) desc.first else desc.second
            enableVibration(true)
            setSound(sound, attrs)
            setShowBadge(true)
        }
        nm.createNotificationChannels(listOf(
            channel(CHANNEL_WORK, "العمل والتجار", "Work and merchants", "التجار والطلبات والتقييم" to "Merchants, requests and ratings"),
            channel(CHANNEL_PAY, "المرتبات والمكافآت", "Salaries and rewards", "مواعيد الصرف والكشوف" to "Pay dates and statements"),
            channel(CHANNEL_REMINDERS, "تذكير المواعيد", "Appointment reminders", "تذكير قبل مواعيد التجار" to "Reminders before merchant appointments"),
        ))
    }

    private fun channelFor(kind: String?): String = when {
        kind == null -> CHANNEL_WORK
        kind.contains("pay") || kind.contains("salary") || kind.contains("reward") || kind.contains("statement") -> CHANNEL_PAY
        kind.contains("appointment") || kind.contains("reminder") -> CHANNEL_REMINDERS
        else -> CHANNEL_WORK
    }

    /** Shows one portal notification unless this id was already shown. */
    fun show(context: Context, id: String, title: String, body: String?, href: String?, kind: String?, arabic: Boolean) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (prefs.getBoolean(id, false)) return
        ensureChannels(context, arabic)
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_HREF, href ?: "/notifications")
        }
        val pi = PendingIntent.getActivity(context, id.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val n = NotificationCompat.Builder(context, channelFor(kind))
            .setSmallIcon(R.drawable.ic_stat_etsawaa_mail)
            .setColor(0xFFD0201A.toInt())
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(id.hashCode(), n) }
        prefs.edit().putBoolean(id, true).apply()
        // Keep the de-duplication list small.
        if (prefs.all.size > 500) prefs.edit().clear().putBoolean(id, true).apply()
    }
}
