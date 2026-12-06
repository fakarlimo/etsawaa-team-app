package com.etsawaa.mail.notifications

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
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
 * Staff portal notifications. FCM carries only an id; durable work fetches content through RLS before showing it.
 * Successful deliveries are de-duplicated locally.
 */
object StaffNotifications {
    const val CHANNEL_WORK = "etsawaa_work"
    const val CHANNEL_PAY = "etsawaa_pay"
    const val CHANNEL_REMINDERS = "etsawaa_reminders"
    const val EXTRA_HREF = "extra_staff_href"
    const val EXTRA_ACCOUNT = "extra_staff_account"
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
        kind == "earnings" || kind == "finance" || kind.contains("pay") || kind.contains("salary") || kind.contains("reward") || kind.contains("statement") -> CHANNEL_PAY
        kind.contains("appointment") || kind.contains("reminder") -> CHANNEL_REMINDERS
        else -> CHANNEL_WORK
    }

    fun cancelAll(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.activeNotifications.filter { it.tag == "staff" }.forEach { manager.cancel("staff", it.id) }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }

    /** Shows one portal notification unless this id was already shown. */
    fun show(context: Context, id: String, title: String, body: String?, href: String?, kind: String?, arabic: Boolean, account: String? = null) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (prefs.contains(id)) return
        ensureChannels(context, arabic)
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_HREF, href ?: "/notifications")
            putExtra(EXTRA_ACCOUNT, account)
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
        try { NotificationManagerCompat.from(context).notify("staff", id.hashCode(), n) } catch (_: SecurityException) { return }
        prefs.edit().putLong(id, System.currentTimeMillis()).apply()
        // Keep the de-duplication list small.
        if (prefs.all.size > 500) { val prune = prefs.edit(); prefs.all.entries.sortedBy { it.value as? Long ?: 0L }.take(prefs.all.size - 500).forEach { prune.remove(it.key) }; prune.apply() }
    }
}
