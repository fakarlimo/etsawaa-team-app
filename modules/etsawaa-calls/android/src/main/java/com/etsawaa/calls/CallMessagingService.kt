package com.etsawaa.calls

import android.app.ActivityManager
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Receives the server's call data messages, also when the app is closed. */
class CallMessagingService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val data = message.data
    val callId = data["call_id"].orEmpty()
    when (data["type"]) {
      "call" -> if (callId.isNotEmpty()) {
        // With the app on screen, the app shows its own incoming-call screen and rings itself.
        if (inFront() && CallStore.pushObservers.isNotEmpty()) CallStore.deliverPush(data)
        // The app rings by itself. When Android does not allow that, the notification's own sound has to do.
        else if (!CallRingService.start(applicationContext, data) && CallNotifications.show(applicationContext, data)) RingSignal.tell(applicationContext, callId)
      }
      // With the app on screen, JavaScript hears about it itself and plays the tone.
      "staff_notification" -> if (!inFront()) data["id"]?.let { Notices.show(applicationContext, it) }
      "call_end" -> {
        CallNotifications.cancel(applicationContext, callId)
        CallStore.deliverPush(data)
      }
    }
  }

  override fun onNewToken(token: String) {
    // JavaScript reads the token on every start and registers it again.
    CallStore.deliverPush(mapOf("type" to "token"))
  }

  private fun inFront(): Boolean {
    val info = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(info)
    return info.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }
}
