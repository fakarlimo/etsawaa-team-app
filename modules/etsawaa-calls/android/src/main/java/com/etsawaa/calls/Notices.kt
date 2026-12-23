package com.etsawaa.calls

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** Work notifications (not calls), with our own tone. The push carries only an id; the text is read from the portal. */
object Notices {
  // A channel's sound cannot change after it is made, so a new tone needs a new channel id (also in the manifest).
  const val CHANNEL = "etsawaa_notices_v1"
  private const val TAG = "etsawaa_notice"

  private fun tone(context: Context) = Uri.parse("android.resource://${context.packageName}/${R.raw.etsawaa_notice}")

  fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = context.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL) != null) return
    val ch = NotificationChannel(CHANNEL, context.getString(R.string.etsawaa_notices_channel), NotificationManager.IMPORTANCE_HIGH)
    ch.enableVibration(true)
    ch.setSound(tone(context), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
    nm.createNotificationChannel(ch)
  }

  /** Runs on Firebase's worker thread. */
  fun show(context: Context, id: String) {
    ensureChannel(context)
    val row = runCatching { read(context, id) }.getOrNull()
    if (row != null && !row.isNull("read_at")) return
    val title = row?.optString("title").orEmpty()
    val body = if (row == null || row.isNull("body")) "" else row.optString("body")
    val shownTitle = CallStore.words(context, title) ?: context.getString(R.string.etsawaa_notices_new)
    val shownBody = CallStore.words(context, body).orEmpty()
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()
    open.setPackage(context.packageName)
    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    open.putExtra(CallStore.EXTRA_ACTION, "open").putExtra(CallStore.EXTRA_CALL, id)
    val tap = PendingIntent.getActivity(context, id.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val built = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.etsawaa_call_icon)
      .setContentTitle(shownTitle)
      .setContentText(shownBody.ifBlank { null })
      .setStyle(if (shownBody.length > 40) NotificationCompat.BigTextStyle().bigText(shownBody) else null)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setSound(tone(context))
      .setAutoCancel(true)
      .setContentIntent(tap)
      .setColor(0xFFE00505.toInt())
      .build()
    runCatching { NotificationManagerCompat.from(context).notify(TAG, id.hashCode(), built) }
  }

  /** The app is open: its notices (and the chat ones Firebase showed itself) are no longer needed. */
  fun clear(context: Context) {
    runCatching {
      val nm = context.getSystemService(NotificationManager::class.java)
      nm.activeNotifications.filter { it.tag == TAG || it.tag?.startsWith("FCM-Notification") == true }.forEach { nm.cancel(it.tag, it.id) }
    }
  }

  private fun read(context: Context, id: String): JSONObject? {
    val auth = CallStore.auth(context) ?: return null
    val url = "${auth.url.trimEnd('/')}/rest/v1/notifications?select=title,body,read_at&id=eq.${URLEncoder.encode(id, "UTF-8")}"
    val conn = URL(url).openConnection() as HttpURLConnection
    try {
      conn.connectTimeout = 6_000
      conn.readTimeout = 6_000
      conn.setRequestProperty("Authorization", "Bearer ${auth.token}")
      if (auth.key.isNotBlank()) conn.setRequestProperty("apikey", auth.key)
      if (conn.responseCode != 200) return null
      return JSONArray(conn.inputStream.bufferedReader().use { it.readText() }).optJSONObject(0)
    } finally { conn.disconnect() }
  }
}
