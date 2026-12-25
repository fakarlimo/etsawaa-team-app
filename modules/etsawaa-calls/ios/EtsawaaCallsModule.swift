import ExpoModulesCore

/// iPhone side of the calls module. There is no Apple push for this app, so the app stays awake in the
/// background, hears about calls over its own connection and rings with a local notification.
public final class EtsawaaCallsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EtsawaaCalls")
    Events("onCallAction", "onCallPush")

    OnCreate {
      CallAlerts.shared.onAction = { [weak self] action in self?.sendEvent("onCallAction", action) }
    }
    OnDestroy {
      CallAlerts.shared.onAction = nil
    }

    Function("takeLaunchAction") { () -> [String: String]? in CallAlerts.shared.takeLaunch() }

    AsyncFunction("askNotifications") { (promise: Promise) in
      CallAlerts.shared.ask { promise.resolve($0) }
    }
    AsyncFunction("notificationsAllowed") { (promise: Promise) in
      CallAlerts.shared.allowed { promise.resolve($0) }
    }

    /// Signed in: keep running in the background so calls can arrive.
    Function("setKeepAlive") { (on: Bool) in
      DispatchQueue.main.async { CallAlerts.shared.setKeepAlive(on) }
    }
    Function("ringCall") { (id: String, title: String, text: String, answer: String, decline: String) in
      DispatchQueue.main.async { CallAlerts.shared.ring(id: id, title: title, text: text, answer: answer, decline: decline) }
    }
    Function("cancelCall") { (id: String) in
      DispatchQueue.main.async { CallAlerts.shared.stopRing(id: id) }
    }
    Function("showNotice") { (id: String, title: String, body: String) in
      DispatchQueue.main.async { CallAlerts.shared.notice(id: id, title: title, body: body) }
    }
    Function("clearNotices") {
      DispatchQueue.main.async { CallAlerts.shared.clearNotices() }
    }
    /// A missed call stays in the list of notifications, also when it came with the app on the screen.
    Function("showMissed") { (id: String, title: String, body: String) in
      DispatchQueue.main.async { CallAlerts.shared.notice(id: id, title: title, body: body, missed: true) }
    }
    Function("clearMissed") {
      DispatchQueue.main.async { CallAlerts.shared.clearNotices(prefix: CallAlerts.missedPrefix) }
    }
    Function("startCall") { (_: String, _: String, _: Bool) in
      DispatchQueue.main.async { CallAlerts.shared.setInCall(true) }
    }
    Function("endCall") {
      DispatchQueue.main.async { CallAlerts.shared.setInCall(false) }
    }
    Function("setProximity") { (on: Bool) in
      DispatchQueue.main.async { UIDevice.current.isProximityMonitoringEnabled = on }
    }
  }
}

public final class EtsawaaCallsDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    CallAlerts.shared.begin()
    return true
  }
}
