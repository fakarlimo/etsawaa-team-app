package com.etsawaa.calls

import android.content.Context
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** The caller sees "Ringing": the same live message JavaScript sends while the app is open (ringSignal.ts). */
object RingSignal {
  /** On its own thread, so the message that ends the call is not held up. Twice, in case the caller was not listening yet. */
  fun tell(context: Context, callId: String) {
    thread {
      send(context, callId)
      try { Thread.sleep(2_500) } catch (_: InterruptedException) { return@thread }
      send(context, callId)
    }
  }

  /** Waits for the network: never on the main thread. */
  fun send(context: Context, callId: String) {
    val (url, key) = CallStore.server(context) ?: return
    val safe = callId.replace("\"", "")
    val body = "{\"messages\":[{\"topic\":\"call-ring:$safe\",\"event\":\"ringing\",\"payload\":{\"call_id\":\"$safe\"}}]}".toByteArray()
    runCatching {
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
    }
  }
}
