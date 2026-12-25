import AVFoundation
import AudioToolbox
import UIKit
import UserNotifications

final class CallAlerts: NSObject, UNUserNotificationCenterDelegate {
  static let shared = CallAlerts()

  static let missedPrefix = "missed-"
  private static let callCategory = "ETSAWAA_CALL"
  private static let ringSeconds: TimeInterval = 45

  var onAction: (([String: String]) -> Void)?

  private let launchLock = NSLock()
  private var launch: [String: String]?

  // Everything below is used on the main thread only.
  private var keepAlive = false
  private var inCall = false
  private var background = false
  private var quiet: AVAudioPlayer?
  private var watch: Timer?
  private var ringing: String?
  private var ringTimers: [Timer] = []

  func begin() {
    UNUserNotificationCenter.current().delegate = self
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(enteredBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
    center.addObserver(self, selector: #selector(cameToFront), name: UIApplication.willEnterForegroundNotification, object: nil)
    center.addObserver(self, selector: #selector(interrupted(_:)), name: AVAudioSession.interruptionNotification, object: nil)
    center.addObserver(self, selector: #selector(audioReset), name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
  }

  // MARK: - Actions for JavaScript

  func takeLaunch() -> [String: String]? {
    launchLock.lock()
    defer { launchLock.unlock() }
    let action = launch
    launch = nil
    return action
  }

  private func deliver(_ action: String, _ id: String) {
    let value = ["action": action, "call_id": id]
    launchLock.lock()
    launch = value
    launchLock.unlock()
    onAction?(value)
  }

  // MARK: - Permission

  func ask(_ done: @escaping (Bool) -> Void) {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in done(granted) }
  }

  func allowed(_ done: @escaping (Bool) -> Void) {
    UNUserNotificationCenter.current().getNotificationSettings { done($0.authorizationStatus == .authorized && $0.soundSetting != .disabled) }
  }

  // MARK: - Staying awake in the background

  func setKeepAlive(_ on: Bool) {
    keepAlive = on
    if on { stayAwake() } else { rest() }
  }

  func setInCall(_ on: Bool) {
    guard inCall != on else { return }
    inCall = on
    if on {
      // The call's own audio keeps the app running.
      rest()
    } else if background {
      // The call switches its audio off about now; take over after it.
      hold()
      for delay in [0.3, 1.5, 4.0] {
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.stayAwake() }
      }
    }
  }

  @objc private func enteredBackground() {
    background = true
    guard keepAlive, !inCall else { return }
    hold()
    stayAwake()
    // Another part of the app may switch the audio off while it goes to the background.
    for delay in [1.0, 3.0] {
      DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.stayAwake() }
    }
  }

  @objc private func cameToFront() {
    background = false
    rest()
  }

  @objc private func interrupted(_ note: Notification) {
    guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
      AVAudioSession.InterruptionType(rawValue: raw) == .ended else { return }
    DispatchQueue.main.async { self.stayAwake() }
  }

  @objc private func audioReset() {
    DispatchQueue.main.async {
      self.quiet = nil
      self.stayAwake()
    }
  }

  /// Plays silence next to whatever else is playing. iOS keeps an app that plays audio running.
  private func stayAwake() {
    guard keepAlive, background, !inCall else { return }
    if watch == nil {
      let timer = Timer(timeInterval: 15, repeats: true) { [weak self] _ in self?.stayAwake() }
      RunLoop.main.add(timer, forMode: .common)
      watch = timer
    }
    if quiet?.isPlaying == true { return }
    do {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
      try session.setActive(true)
      if quiet == nil, let url = Bundle.main.url(forResource: "etsawaa_quiet", withExtension: "wav") {
        quiet = try AVAudioPlayer(contentsOf: url)
        quiet?.numberOfLoops = -1
        quiet?.volume = 0.01
      }
      quiet?.play()
    } catch {
      quiet = nil
    }
  }

  private func rest() {
    watch?.invalidate()
    watch = nil
    quiet?.stop()
  }

  /// A few extra seconds from iOS while the audio is being switched.
  private func hold() {
    var task = UIBackgroundTaskIdentifier.invalid
    let end = {
      guard task != .invalid else { return }
      UIApplication.shared.endBackgroundTask(task)
      task = .invalid
    }
    task = UIApplication.shared.beginBackgroundTask(expirationHandler: end)
    DispatchQueue.main.asyncAfter(deadline: .now() + 8, execute: end)
  }

  // MARK: - Ringing

  func ring(id: String, title: String, text: String, answer: String, decline: String) {
    guard ringing != id else { return }
    if let old = ringing { stopRing(id: old) }
    ringing = id
    let category = UNNotificationCategory(identifier: Self.callCategory, actions: [
      UNNotificationAction(identifier: "answer", title: answer, options: [.foreground]),
      UNNotificationAction(identifier: "decline", title: decline, options: [.destructive])
    ], intentIdentifiers: [], options: [])
    UNUserNotificationCenter.current().setNotificationCategories([category])

    let show = {
      let content = UNMutableNotificationContent()
      content.title = title
      content.body = text
      content.sound = UNNotificationSound(named: UNNotificationSoundName("etsawaa_ring.wav"))
      content.categoryIdentifier = Self.callCategory
      content.userInfo = ["call_id": id]
      UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "call-\(id)", content: content, trigger: nil))
    }
    show()
    // A notification sound lasts 30 seconds at most, so it starts once more for the rest of the ring.
    let again = Timer(timeInterval: 29.5, repeats: false) { _ in show() }
    let shake = Timer(timeInterval: 2, repeats: true) { _ in AudioServicesPlaySystemSound(kSystemSoundID_Vibrate) }
    let end = Timer(timeInterval: Self.ringSeconds, repeats: false) { [weak self] _ in self?.stopRing(id: id) }
    ringTimers = [again, shake, end]
    ringTimers.forEach { RunLoop.main.add($0, forMode: .common) }
  }

  func stopRing(id: String) {
    let center = UNUserNotificationCenter.current()
    center.removeDeliveredNotifications(withIdentifiers: ["call-\(id)"])
    center.removePendingNotificationRequests(withIdentifiers: ["call-\(id)"])
    guard ringing == id else { return }
    ringing = nil
    ringTimers.forEach { $0.invalidate() }
    ringTimers = []
  }

  // MARK: - Notices

  func notice(id: String, title: String, body: String, missed: Bool = false) {
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = UNNotificationSound(named: UNNotificationSoundName("etsawaa_notice.wav"))
    content.userInfo = ["notice_id": id]
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: (missed ? Self.missedPrefix : "notice-") + id, content: content, trigger: nil))
  }

  func clearNotices(prefix: String = "notice-") {
    let center = UNUserNotificationCenter.current()
    center.getDeliveredNotifications { list in
      let ids = list.map { $0.request.identifier }.filter { $0.hasPrefix(prefix) }
      center.removeDeliveredNotifications(withIdentifiers: ids)
    }
  }

  // MARK: - UNUserNotificationCenterDelegate

  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                              withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    // With the app on screen, it shows the call itself and plays its own tone. A missed call only joins the list.
    completionHandler(notification.request.identifier.hasPrefix(Self.missedPrefix) ? [.list] : [])
  }

  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                              withCompletionHandler completionHandler: @escaping () -> Void) {
    let info = response.notification.request.content.userInfo
    if let id = info["call_id"] as? String {
      DispatchQueue.main.async { self.stopRing(id: id) }
      switch response.actionIdentifier {
      case "answer": deliver("answer", id)
      case "decline": deliver("decline", id)
      default: deliver("show", id)
      }
    } else if let id = info["notice_id"] as? String {
      deliver("open", id)
    }
    completionHandler()
  }
}
