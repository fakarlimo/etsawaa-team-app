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
import androidx.core.app.Person

/** The incoming-call notification: our ringtone on repeat, full screen on a locked phone, Answer and Decline. */
object CallNotifications {
  // A channel's sound cannot change after it is made, so a new ringtone needs a new channel id.
  // v1 was made without our ringtone (the release build had dropped the file), so those phones kept their own ring.
  private const val CHANNEL = "etsawaa_calls_ring_v2"
  private const val OLD_CHANNEL = "etsawaa_calls_ring_v1"
  private const val RING_MS = 45_000L

  fun idOf(callId: String) = 0x5ca11 xor callId.hashCode()

  /** By name, not by number: the channel keeps this address, and resource numbers change with every build. */
  fun sound(context: Context, res: Int): Uri =
    Uri.parse("android.resource://${context.packageName}/raw/${context.resources.getResourceEntryName(res)}")

  private fun ringtone(context: Context): Uri = sound(context, R.raw.etsawaa_ringtone)

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = context.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL) != null) return
    nm.deleteNotificationChannel(OLD_CHANNEL)
    val ch = NotificationChannel(CHANNEL, context.getString(R.string.etsawaa_calls_channel), NotificationManager.IMPORTANCE_HIGH)
    ch.description = context.getString(R.string.etsawaa_calls_channel_info)
    ch.enableVibration(true)
    ch.vibrationPattern = longArrayOf(0, 800, 600, 800, 600)
    ch.lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
    val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    ch.setSound(ringtone(context), attrs)
    nm.createNotificationChannel(ch)
  }

  private fun activityIntent(context: Context, action: String, callId: String, kind: String, code: Int): PendingIntent {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()
    launch.setPackage(context.packageName)
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    launch.putExtra(CallStore.EXTRA_ACTION, action).putExtra(CallStore.EXTRA_CALL, callId).putExtra(CallStore.EXTRA_KIND, kind)
    return PendingIntent.getActivity(context, code, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** True when the phone really rings: not too late, and notifications are allowed. */
  fun show(context: Context, data: Map<String, String>): Boolean {
    val callId = data["call_id"] ?: return false
    val kind = data["kind"] ?: "audio"
    val group = data["group"] == "1"
    val sent = runCatching { java.time.Instant.parse(data["sent_at"]).toEpochMilli() }.getOrNull() ?: System.currentTimeMillis()
    val left = RING_MS - (System.currentTimeMillis() - sent)
    if (left < 2_000) return false
    ensureChannel(context)
    val id = idOf(callId)
    val caller = data["caller"].orEmpty()
    val title = data["title"].orEmpty().ifBlank { caller }
    val text = when {
      group -> "${context.getString(R.string.etsawaa_calls_group)} · $caller"
      kind == "video" -> context.getString(R.string.etsawaa_calls_incoming_video)
      else -> context.getString(R.string.etsawaa_calls_incoming_audio)
    }
    val full = activityIntent(context, "show", callId, kind, id)
    val answer = activityIntent(context, "answer", callId, kind, id + 1)
    val decline = PendingIntent.getBroadcast(context, id + 2,
      Intent(context, CallActionReceiver::class.java).setAction(CallActionReceiver.DECLINE).putExtra(CallStore.EXTRA_CALL, callId),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val icon = context.resources.getIdentifier("etsawaa_call_icon", "drawable", context.packageName).takeIf { it != 0 }
      ?: context.applicationInfo.icon
    val builder = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(icon)
      .setContentTitle(title)
      .setContentText(text)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setTimeoutAfter(left)
      .setContentIntent(full)
      .setFullScreenIntent(full, true)
      .setColor(0xFFE00505.toInt())
    builder.setSound(ringtone(context), android.media.AudioManager.STREAM_RING)
    val styled = runCatching {
      val person = Person.Builder().setName(title).setImportant(true).build()
      builder.setStyle(NotificationCompat.CallStyle.forIncomingCall(person, decline, answer).setIsVideo(kind == "video"))
      builder.build()
    }.getOrElse {
      // Older phones, or a refused full-screen permission: plain buttons instead of the call style.
      builder.setStyle(null)
        .addAction(0, context.getString(R.string.etsawaa_calls_decline), decline)
        .addAction(0, context.getString(R.string.etsawaa_calls_answer), answer)
        .build()
    }
    // Insistent: the sound repeats until the notification is answered, declined or cancelled.
    styled.flags = styled.flags or android.app.Notification.FLAG_INSISTENT
    val manager = NotificationManagerCompat.from(context)
    return runCatching { manager.notify(id, styled) }.isSuccess && manager.areNotificationsEnabled()
  }

  fun cancel(context: Context, callId: String) {
    NotificationManagerCompat.from(context).cancel(idOf(callId))
  }
}
