package com.etsawaa.calls

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** Decline on the notification: stop ringing and tell the server, without opening the app. */
class CallActionReceiver : BroadcastReceiver() {
  companion object { const val DECLINE = "com.etsawaa.calls.DECLINE" }

  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != DECLINE) return
    val callId = intent.getStringExtra(CallStore.EXTRA_CALL) ?: return
    CallNotifications.cancel(context, callId)
    val app = context.applicationContext
    val auth = CallStore.auth(app)
    if (auth == null) { CallStore.addPendingDecline(app, callId); return }
    val done = goAsync()
    thread {
      try {
        val conn = URL("${auth.url.trimEnd('/')}/functions/v1/call").openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.connectTimeout = 10_000
        conn.readTimeout = 10_000
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/json")
        conn.setRequestProperty("Authorization", "Bearer ${auth.token}")
        if (auth.key.isNotBlank()) conn.setRequestProperty("apikey", auth.key)
        val safe = callId.replace("\"", "")
        conn.outputStream.use { it.write("{\"action\":\"decline\",\"call_id\":\"$safe\"}".toByteArray()) }
        if (conn.responseCode !in 200..299) CallStore.addPendingDecline(app, callId)
        conn.disconnect()
      } catch (_: Exception) {
        CallStore.addPendingDecline(app, callId)
      } finally {
        done.finish()
      }
    }
  }
}
