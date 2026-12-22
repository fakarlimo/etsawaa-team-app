package com.etsawaa.calls

import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

class EtsawaaCallsModule : Module() {
  private var actionObserver: ((Bundle) -> Unit)? = null
  private var pushObserver: ((Bundle) -> Unit)? = null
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
    }
    OnDestroy {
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
}
