package com.etsawaa.calls

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/** The app opened from a call notification: show over the lock screen and hand the call to JavaScript. */
class CallActivityListener : ReactActivityLifecycleListener {
  private var activity: Activity? = null

  override fun onCreate(activity: Activity?, savedInstanceState: Bundle?) {
    this.activity = activity
    handle(activity, activity?.intent)
  }

  override fun onNewIntent(intent: Intent?): Boolean {
    handle(activity, intent)
    return false
  }

  override fun onDestroy(activity: Activity?) {
    if (this.activity === activity) this.activity = null
  }

  private fun handle(activity: Activity?, intent: Intent?) {
    // A chat notice that Firebase showed by itself opens the app with the push's own data.
    if (intent?.getStringExtra("type") == "staff_notification") {
      intent.getStringExtra("id")?.let { CallStore.deliverAction("open", it, null) }
      intent.removeExtra("type")
      return
    }
    val action = intent?.getStringExtra(CallStore.EXTRA_ACTION) ?: return
    val callId = intent.getStringExtra(CallStore.EXTRA_CALL) ?: return
    val kind = intent.getStringExtra(CallStore.EXTRA_KIND)
    intent.removeExtra(CallStore.EXTRA_ACTION)
    if (activity != null && (action == "answer" || action == "show")) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        activity.setShowWhenLocked(true)
        activity.setTurnScreenOn(true)
      }
      if (action == "answer") {
        CallNotifications.cancel(activity, callId)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          activity.getSystemService(KeyguardManager::class.java)?.requestDismissKeyguard(activity, null)
        }
      }
    }
    CallStore.deliverAction(action, callId, kind)
  }
}
