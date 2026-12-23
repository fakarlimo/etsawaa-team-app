package com.etsawaa.calls

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Keeps a call running while the screen is off or another app is open, with a notification to return or hang up. */
class CallService : Service() {
  companion object {
    private const val CHANNEL = "etsawaa_call_running_v1"
    private const val ID = 0x5ca12
    private const val EXTRA_TITLE = "title"

    /** The app is on screen when a call starts, so a plain start is allowed (and cannot crash the app when refused). */
    fun start(context: Context, callId: String, title: String, video: Boolean) {
      runCatching {
        context.startService(Intent(context, CallService::class.java)
          .putExtra(CallStore.EXTRA_CALL, callId).putExtra(EXTRA_TITLE, title).putExtra(CallStore.EXTRA_KIND, if (video) "video" else "audio"))
      }
    }

    fun stop(context: Context) { runCatching { context.stopService(Intent(context, CallService::class.java)) } }
  }

  private var awake: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val callId = intent?.getStringExtra(CallStore.EXTRA_CALL)
    if (callId == null) { stopSelf(); return START_NOT_STICKY }
    val video = intent.getStringExtra(CallStore.EXTRA_KIND) == "video"
    val shown = runCatching {
      ServiceCompat.startForeground(this, ID, notification(callId, intent.getStringExtra(EXTRA_TITLE).orEmpty(), video), types(video))
    }
    if (shown.isFailure) { stopSelf(); return START_NOT_STICKY }
    if (awake == null) runCatching {
      awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "etsawaa:call").apply {
        setReferenceCounted(false)
        acquire(6 * 60 * 60 * 1000L)
      }
    }
    return START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) { stopSelf() }

  override fun onDestroy() {
    awake?.let { if (it.isHeld) it.release() }
    awake = null
    super.onDestroy()
  }

  private fun allowed(permission: String) = ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

  private fun types(video: Boolean): Int {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return 0
    var types = 0
    if (allowed(Manifest.permission.RECORD_AUDIO)) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
    if (video && allowed(Manifest.permission.CAMERA)) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
    return types
  }

  private fun notification(callId: String, title: String, video: Boolean): android.app.Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(CHANNEL, getString(R.string.etsawaa_calls_running), NotificationManager.IMPORTANCE_LOW)
      channel.setSound(null, null)
      getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }
    val open = packageManager.getLaunchIntentForPackage(packageName) ?: Intent()
    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    open.putExtra(CallStore.EXTRA_ACTION, "return").putExtra(CallStore.EXTRA_CALL, callId)
    val back = PendingIntent.getActivity(this, ID, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val hangUp = PendingIntent.getBroadcast(this, ID + 1,
      Intent(this, CallActionReceiver::class.java).setAction(CallActionReceiver.HANG_UP).putExtra(CallStore.EXTRA_CALL, callId),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val name = title.ifBlank { getString(R.string.etsawaa_calls_running) }
    fun base() = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.etsawaa_call_icon)
      .setContentTitle(name)
      .setContentText(getString(R.string.etsawaa_calls_running))
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setOngoing(true)
      .setUsesChronometer(true)
      .setContentIntent(back)
      .setColor(0xFFE00505.toInt())
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
    return runCatching {
      val person = Person.Builder().setName(name).setImportant(true).build()
      base().setStyle(NotificationCompat.CallStyle.forOngoingCall(person, hangUp).setIsVideo(video)).build()
    }.getOrElse { base().addAction(0, getString(R.string.etsawaa_calls_hang_up), hangUp).build() }
  }
}
