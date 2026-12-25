package com.etsawaa.calls

import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

class EtsawaaCallsModule : Module() {
  private var actionObserver: ((Bundle) -> Unit)? = null
  private var pushObserver: ((Bundle) -> Unit)? = null
  private var near: PowerManager.WakeLock? = null
  private val context get() = appContext.reactContext ?: throw IllegalStateException("No context")

  override fun definition() = ModuleDefinition {
    Name("EtsawaaCalls")
    Events("onCallAction", "onCallPush")

    OnCreate {
      val weak = WeakReference(this@EtsawaaCallsModule)
      actionObserver = { b -> weak.get()?.sendEvent("onCallAction", b) }
      pushObserver = { b -> weak.get()?.sendEvent("onCallPush", b) }
      CallStore.actionObservers.add(actionObserver!!)
      CallStore.pushObservers.add(pushObserver!!)
      appContext.reactContext?.let { Notices.ensureChannel(it) }
    }
    OnDestroy {
      proximity(false)
      appContext.reactContext?.let { CallService.stop(it) }
      actionObserver?.let { CallStore.actionObservers.remove(it) }
      pushObserver?.let { CallStore.pushObservers.remove(it) }
    }

    /** The Firebase token for this phone, or null when Firebase is not set up in this build. */
    AsyncFunction("getPushToken") { promise: Promise ->
      try {
        FirebaseMessaging.getInstance().token
          .addOnSuccessListener { promise.resolve(it) }
          .addOnFailureListener { promise.resolve(null) }
      } catch (_: Exception) {
        promise.resolve(null)
      }
    }

    Function("takeLaunchAction") {
      val b = CallStore.launch
      CallStore.launch = null
      b
    }

    Function("takePendingDeclines") { CallStore.takePendingDeclines(context) }

    Function("setAuth") { url: String?, key: String?, token: String?, expiresAt: Double? ->
      CallStore.setAuth(context, url, key, token, expiresAt)
    }

    Function("cancelCall") { callId: String -> CallNotifications.cancel(context, callId) }

    /** A call is running: keep it alive with the screen off. Called again when the camera goes on. */
    Function("startCall") { callId: String, title: String, video: Boolean -> CallService.start(context, callId, title, video) }

    /** No call and nobody ringing: stop the service and hide the app behind the lock screen again. */
    Function("endCall") {
      proximity(false)
      CallService.stop(context)
      val activity = appContext.currentActivity
      if (activity != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) activity.runOnUiThread {
        activity.setShowWhenLocked(false)
        activity.setTurnScreenOn(false)
      }
      Unit
    }

    /** Earpiece calls: the screen goes off against the ear. */
    Function("setProximity") { on: Boolean -> proximity(on) }

    Function("setWords") { arabic: Boolean, json: String -> CallStore.setWords(context, arabic, json) }

    Function("clearNotices") { Notices.clear(context) }

    /** A missed call that came while the app was on the screen. */
    Function("showMissed") { id: String, title: String, body: String -> Notices.missed(context, id, title, body) }
    Function("clearMissed") { Notices.clearMissed(context) }

    AsyncFunction("notificationsAllowed") { NotificationManagerCompat.from(context).areNotificationsEnabled() }

    Function("canFullScreen") {
      if (Build.VERSION.SDK_INT < 34) true
      else context.getSystemService(NotificationManager::class.java).canUseFullScreenIntent()
    }

    Function("openFullScreenSettings") {
      val intent = if (Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))
      else Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      runCatching { context.startActivity(intent) }
      Unit
    }
  }

  @Synchronized
  private fun proximity(on: Boolean) {
    if (!on) {
      near?.let { if (it.isHeld) it.release(PowerManager.RELEASE_FLAG_WAIT_FOR_NO_PROXIMITY) }
      near = null
      return
    }
    if (near != null) return
    val power = appContext.reactContext?.getSystemService(PowerManager::class.java) ?: return
    if (!power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) return
    near = power.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "etsawaa:near").apply {
      setReferenceCounted(false)
      acquire(6 * 60 * 60 * 1000L)
    }
  }
}
