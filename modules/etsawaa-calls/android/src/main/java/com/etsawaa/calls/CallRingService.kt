package com.etsawaa.calls

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.ServiceCompat
import kotlin.concurrent.thread

/**
 * An incoming call while the app is not on the screen. The service keeps the app awake for the 45 seconds of the ring:
 * Android freezes a closed app a moment after the push, and then nothing of ours would ring or tell the caller.
 */
class CallRingService : Service() {
  companion object {
    /** The call this service rings for, from the moment it was asked to. */
    @Volatile private var ringing: String? = null
    private const val TELL_MS = 3_000L

    /** False when Android refuses: then the notification has to ring by itself. */
    fun start(context: Context, data: Map<String, String>): Boolean {
      val callId = data["call_id"].orEmpty()
      if (callId.isEmpty() || (ringing != null && ringing != callId)) return false
      if (!CallNotifications.allowed(context) || CallNotifications.left(data) < 2_000) return false
      ringing = callId
      val intent = Intent(context, CallRingService::class.java)
      data.forEach { (key, value) -> intent.putExtra(key, value) }
      // A plain start: allowed right after a call push, and it cannot crash the app when it is refused.
      val started = runCatching { context.startService(intent) != null }.getOrDefault(false)
      if (!started) ringing = null
      return started
    }

    /** Answered, declined or over. Also before the service has really started. */
    fun stop(context: Context, callId: String) {
      if (ringing != callId) return
      ringing = null
      runCatching { context.stopService(Intent(context, CallRingService::class.java)) }
    }
  }

  private val main = Handler(Looper.getMainLooper())
  private var awake: PowerManager.WakeLock? = null
  @Volatile private var callId = ""

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val extras = intent?.extras
    val data = extras?.keySet().orEmpty().associateWith { extras?.getString(it).orEmpty() }
    val id = data["call_id"].orEmpty()
    val left = CallNotifications.left(data)
    if (id.isEmpty() || id != ringing || left < 1_000) {
      if (callId.isEmpty()) stopSelf()
      return START_NOT_STICKY
    }
    if (id == callId) return START_NOT_STICKY
    val shown = runCatching {
      val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL else 0
      ServiceCompat.startForeground(this, CallNotifications.idOf(id), CallNotifications.build(this, data, ownRing = true), type)
    }
    if (shown.isFailure) {
      ringing = null
      stopSelf()
      if (CallNotifications.show(applicationContext, data)) RingSignal.tell(applicationContext, id)
      return START_NOT_STICKY
    }
    callId = id
    runCatching {
      awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "etsawaa:ring").apply {
        setReferenceCounted(false)
        acquire(left + 5_000)
      }
    }
    CallRinger.start(this, CallRinger.SERVICE)
    main.postDelayed({ stop(this, id) }, left)
    val app = applicationContext
    // The caller sees "Ringing" for as long as this phone rings.
    thread {
      while (callId == id) {
        RingSignal.send(app, id)
        try { Thread.sleep(TELL_MS) } catch (_: InterruptedException) { break }
      }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    if (ringing == callId) ringing = null
    callId = ""
    main.removeCallbacksAndMessages(null)
    CallRinger.stop(CallRinger.SERVICE)
    awake?.let { if (it.isHeld) it.release() }
    awake = null
    super.onDestroy()
  }
}
