package com.etsawaa.calls

import android.content.Context
import android.os.Bundle
import androidx.core.os.bundleOf

/** Shared state between the push service, the notification buttons, the activity and JavaScript. */
object CallStore {
  private const val PREFS = "etsawaa_calls"
  const val EXTRA_ACTION = "etsawaa_call_action"
  const val EXTRA_CALL = "etsawaa_call_id"
  const val EXTRA_KIND = "etsawaa_call_kind"

  /** The last call action that opened the app ("answer" or "show"), until JavaScript takes it. */
  @Volatile var launch: Bundle? = null
  val actionObservers = mutableSetOf<(Bundle) -> Unit>()
  val pushObservers = mutableSetOf<(Bundle) -> Unit>()

  fun deliverAction(action: String, callId: String, kind: String?) {
    val b = bundleOf("action" to action, "call_id" to callId, "kind" to kind)
    // Hang up belongs to the call that runs now; it must not wait for the next start.
    if (action != "hangup") launch = b
    actionObservers.toList().forEach { it(b) }
  }

  fun deliverPush(data: Map<String, String>) {
    val b = Bundle()
    data.forEach { (k, v) -> b.putString(k, v) }
    pushObservers.toList().forEach { it(b) }
  }

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /** The signed-in session, so Decline on the notification can tell the server without opening the app. */
  fun setAuth(context: Context, url: String?, key: String?, token: String?, expiresAt: Double?) {
    val e = prefs(context).edit()
    if (url.isNullOrBlank() || token.isNullOrBlank()) e.remove("url").remove("key").remove("token").remove("exp")
    else e.putString("url", url).putString("key", key).putString("token", token).putLong("exp", ((expiresAt ?: 0.0) * 1000).toLong())
    e.apply()
  }

  /** Arabic for the fixed titles the portal stores in English. Empty when the app is in English. */
  fun setWords(context: Context, arabic: Boolean, json: String) {
    prefs(context).edit().putBoolean("arabic", arabic).putString("words", json).apply()
  }

  /** The text in the app's language, or null when it has none (Arabic app, English sentence). */
  fun words(context: Context, text: String): String? {
    if (text.isBlank()) return null
    val p = prefs(context)
    if (!p.getBoolean("arabic", false)) return text
    val known = runCatching { org.json.JSONObject(p.getString("words", "{}") ?: "{}").optString(text) }.getOrNull()
    if (!known.isNullOrBlank()) return known
    return text.takeIf { t -> t.any { it in '\u0600'..'\u06FF' } }
  }

  data class Auth(val url: String, val key: String, val token: String)

  /** The server and its public key. Still known when the session has expired: a phone closed for hours rings too. */
  fun server(context: Context): Pair<String, String>? {
    val p = prefs(context)
    val url = p.getString("url", null) ?: return null
    val key = p.getString("key", null)?.ifBlank { null } ?: return null
    return url to key
  }

  fun auth(context: Context): Auth? {
    val p = prefs(context)
    val url = p.getString("url", null) ?: return null
    val token = p.getString("token", null) ?: return null
    if (p.getLong("exp", 0L) < System.currentTimeMillis() + 15_000) return null
    return Auth(url, p.getString("key", "") ?: "", token)
  }

  /** Declines that could not reach the server; JavaScript sends them on the next start. */
  fun addPendingDecline(context: Context, callId: String) {
    val p = prefs(context)
    val set = (p.getStringSet("declines", emptySet()) ?: emptySet()).toMutableSet()
    set.add(callId)
    p.edit().putStringSet("declines", set).apply()
  }

  fun takePendingDeclines(context: Context): List<String> {
    val p = prefs(context)
    val set = p.getStringSet("declines", emptySet())?.toList() ?: emptyList()
    p.edit().remove("declines").apply()
    return set
  }
}
