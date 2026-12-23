package com.etsawaa.calls

import android.app.ActivityManager
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** Receives the server's call data messages, also when the app is closed. */
class CallMessagingService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    val data = message.data
    val callId = data["call_id"].orEmpty()
    when (data["type"]) {
      "call" -> if (callId.isNotEmpty()) {
        // With the app on screen, the app shows its own incoming-call screen and rings itself.
        if (inFront() && CallStore.pushObservers.isNotEmpty()) CallStore.deliverPush(data)
        else if (CallNotifications.show(applicationContext, data)) tellRinging(callId)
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

  /** The caller sees "Ringing": the same live message JavaScript sends while the app is open (ringSignal.ts). */
  private fun tellRinging(callId: String) {
    val (url, key) = CallStore.server(applicationContext) ?: return
    val safe = callId.replace("\"", "")
    val body = "{\"messages\":[{\"topic\":\"call-ring:$safe\",\"event\":\"ringing\",\"payload\":{\"call_id\":\"$safe\"}}]}".toByteArray()
    // On its own thread, so the message that ends the call is not held up. Twice, in case the caller was not listening yet.
    thread { for (wait in longArrayOf(0, 2_500)) try {
      if (wait > 0) Thread.sleep(wait)
      val conn = URL("${url.trimEnd('/')}/realtime/v1/api/broadcast").openConnection() as HttpURLConnection
      conn.requestMethod = "POST"
      conn.connectTimeout = 5_000
      conn.readTimeout = 5_000
      conn.doOutput = true
      conn.setRequestProperty("Content-Type", "application/json")
      conn.setRequestProperty("Authorization", "Bearer $key")
      conn.setRequestProperty("apikey", key)
      conn.outputStream.use { it.write(body) }
      conn.responseCode
      conn.disconnect()
    } catch (_: Exception) { } }
  }

  private fun inFront(): Boolean {
    val info = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(info)
    return info.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }
}
