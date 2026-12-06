import AVFoundation
import BackgroundTasks
import PhotosUI
import Security
import Shared
import SwiftUI
import UniformTypeIdentifiers
import UserNotifications

@main
struct EtsawaaTeamApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate

    var body: some Scene {
        WindowGroup {
            ComposeHost(runtime: delegate.runtime, services: delegate.services)
                .ignoresSafeArea(.container)
                .ignoresSafeArea(.keyboard)
        }
    }
}

private struct ComposeHost: UIViewControllerRepresentable {
    let runtime: IosApp
    let services: NativeServices

    func makeUIViewController(context: Context) -> UIViewController {
        let host = StatusController(content: runtime.mainViewController(), onBack: runtime.swipeBack,
                                    onSelectTab: { key in runtime.selectTab(key: key) })
        services.host = host
        return host
    }

    func updateUIViewController(_ uiViewController: UIViewController, context: Context) {}
}

private final class StatusController: UIViewController, UITabBarDelegate {
    private let content: UIViewController
    private let onBack: () -> Void
    private let onSelectTab: (String) -> Void
    var lightStatusBar = true
    /// iOS 26+ only: Apple's tab bar (Liquid Glass). Older iPhones keep the app's own bar.
    private var tabBar: UITabBar?
    private var tabKeys: [String] = []

    init(content: UIViewController, onBack: @escaping () -> Void, onSelectTab: @escaping (String) -> Void) {
        self.content = content
        self.onBack = onBack
        self.onSelectTab = onSelectTab
        super.init(nibName: nil, bundle: nil)
    }

    private static func symbol(_ key: String, selected: Bool) -> UIImage? {
        let name: String
        switch key {
        case "HOME": name = selected ? "house.fill" : "house"
        case "MERCHANTS": name = selected ? "storefront.fill" : "storefront"
        case "WORKSPACE": name = selected ? "person.3.fill" : "person.3"
        case "CALENDAR": name = selected ? "calendar.circle.fill" : "calendar"
        case "MAIL": name = selected ? "envelope.fill" : "envelope"
        default: name = "line.3.horizontal"
        }
        return UIImage(systemName: name)
    }

    func showTabs(keys: [String], labels: [String], active: String, mailBadge: Int) {
        let bar: UITabBar
        if let existing = tabBar {
            bar = existing
        } else {
            bar = UITabBar()
            bar.delegate = self
            bar.translatesAutoresizingMaskIntoConstraints = false
            bar.tintColor = UIColor(red: 0.71, green: 0.11, blue: 0.21, alpha: 1)
            view.addSubview(bar)
            NSLayoutConstraint.activate([
                bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                bar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                bar.bottomAnchor.constraint(equalTo: view.bottomAnchor)
            ])
            tabBar = bar
        }
        if keys != tabKeys || bar.items?.map({ $0.title ?? "" }) != labels {
            tabKeys = keys
            bar.items = zip(keys, labels).enumerated().map { index, pair in
                let item = UITabBarItem(title: pair.1, image: Self.symbol(pair.0, selected: false), selectedImage: Self.symbol(pair.0, selected: true))
                item.tag = index
                return item
            }
        }
        if let index = keys.firstIndex(of: active), let items = bar.items, index < items.count {
            if bar.selectedItem !== items[index] { bar.selectedItem = items[index] }
        }
        if let mail = keys.firstIndex(of: "MAIL"), let items = bar.items, mail < items.count {
            items[mail].badgeValue = mailBadge > 0 ? (mailBadge > 99 ? "99+" : String(mailBadge)) : nil
        }
        bar.isHidden = false
        view.bringSubviewToFront(bar)
    }

    func hideTabs() { tabBar?.isHidden = true }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard item.tag >= 0, item.tag < tabKeys.count else { return }
        onSelectTab(tabKeys[item.tag])
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is unavailable") }

    override func viewDidLoad() {
        super.viewDidLoad()
        addChild(content)
        view.addSubview(content.view)
        content.view.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            content.view.topAnchor.constraint(equalTo: view.topAnchor),
            content.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            content.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            content.view.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        content.didMove(toParent: self)
        for edge: UIRectEdge in [.left, .right] {
            let gesture = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(back(_:)))
            gesture.edges = edge
            gesture.cancelsTouchesInView = false
            content.view.addGestureRecognizer(gesture)
        }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        lightStatusBar ? .lightContent : .darkContent
    }

    @objc private func back(_ gesture: UIScreenEdgePanGestureRecognizer) {
        if gesture.state == .ended && abs(gesture.translation(in: content.view).x) > 44 { onBack() }
    }
}

private final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    private let refreshID = "com.etsawaa.team.refresh"
    let services = NativeServices()
    lazy var runtime = IosApp(
        services: services,
        staffUrl: Bundle.main.object(forInfoDictionaryKey: "EtsawaaStaffURL") as? String ?? "https://hug-api.etsawaa.com",
        staffKey: Bundle.main.object(forInfoDictionaryKey: "EtsawaaStaffKey") as? String ?? "",
        version: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "",
        build: Int32(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "") ?? 0
    )

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        BGTaskScheduler.shared.register(forTaskWithIdentifier: refreshID, using: DispatchQueue.main) { [weak self] task in
            guard let self, let refresh = task as? BGAppRefreshTask else {
                task.setTaskCompleted(success: false)
                return
            }
            self.refresh(refresh)
        }
        if runtime.usesRemotePush() {
            application.registerForRemoteNotifications()
        }
        NotificationCenter.default.addObserver(self, selector: #selector(becameActive),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(enteredBackground),
                                               name: UIApplication.didEnterBackgroundNotification, object: nil)
        scheduleRefresh()
        return true
    }

    @objc private func becameActive() { runtime.foregroundChanged(active: true) }

    @objc private func enteredBackground() {
        runtime.foregroundChanged(active: false)
        scheduleRefresh()
    }

    private func scheduleRefresh() {
        let request = BGAppRefreshTaskRequest(identifier: refreshID)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: refreshID)
        try? BGTaskScheduler.shared.submit(request)
    }

    private func refresh(_ task: BGAppRefreshTask) {
        scheduleRefresh()
        let result = RefreshResult(task)
        let job = runtime.refreshInBackground(receiver: result)
        task.expirationHandler = { DispatchQueue.main.async { job.cancel(); result.completed(success: false) } }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler complete: @escaping (UNNotificationPresentationOptions) -> Void) {
        complete([])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler complete: @escaping () -> Void) {
        let info = response.notification.request.content.userInfo
        let route = info["route"] as? String ?? ""
        let owner = info["owner"] as? String ?? ""
        let id = response.notification.request.identifier
        DispatchQueue.main.async {
            self.runtime.openNotification(route: route, id: String(id.dropFirst(id.hasPrefix("mail:") ? 5 : 0)), owner: owner)
            complete()
        }
    }
}

private final class RefreshResult: NSObject, IosRefreshReceiver {
    private weak var task: BGAppRefreshTask?
    init(_ task: BGAppRefreshTask) { self.task = task }
    func completed(success: Bool) {
        task?.setTaskCompleted(success: success)
        task = nil
    }
}

private final class NativeServices: NSObject, IosServices,
    UIDocumentPickerDelegate, PHPickerViewControllerDelegate, UIImagePickerControllerDelegate,
    UINavigationControllerDelegate, UIAdaptivePresentationControllerDelegate {

    fileprivate weak var host: StatusController?
    private var receiver: IosFilesReceiver?
    private let files = FileManager.default
    private let keychainService = "com.etsawaa.team.session"

    var supportDirectory: String { files.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].path }
    var cacheDirectory: String { files.urls(for: .cachesDirectory, in: .userDomainMask)[0].path }
    var language: String { Locale.preferredLanguages.first ?? "en" }
    private var presenter: UIViewController? {
        var viewController: UIViewController? = host
        while let next = viewController?.presentedViewController, !next.isBeingDismissed { viewController = next }
        return viewController
    }

    /// The system (Liquid Glass) tab bar is used on iOS 26 and later only; older iPhones keep the app's own bar.
    var nativeTabBar: Bool {
        if #available(iOS 26.0, *) { return true }
        return false
    }

    func showTabs(keys: [String], labels: [String], active: String, mailBadge: Int32) {
        DispatchQueue.main.async { self.host?.showTabs(keys: keys, labels: labels, active: active, mailBadge: Int(mailBadge)) }
    }

    func hideTabs() {
        DispatchQueue.main.async { self.host?.hideTabs() }
    }

    func updateStatusBar(dark: Bool, hero: Bool) {
        let light = dark || hero
        guard host?.lightStatusBar != light else { return }
        host?.lightStatusBar = light
        host?.setNeedsStatusBarAppearanceUpdate()
    }

    func pick(mode: String, mimeTypes: [String], receiver: IosFilesReceiver) {
        guard self.receiver == nil, let presenter else { receiver.received(paths: []); return }
        let picker: UIViewController
        switch mode {
        case "PHOTO", "PHOTOS":
            var config = PHPickerConfiguration()
            config.filter = .images
            config.selectionLimit = mode == "PHOTO" ? 1 : 10
            let photos = PHPickerViewController(configuration: config)
            photos.delegate = self
            picker = photos
        case "CAMERA":
            guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
                receiver.received(paths: [])
                return
            }
            let camera = UIImagePickerController()
            camera.delegate = self
            camera.sourceType = .camera
            camera.mediaTypes = [UTType.image.identifier]
            picker = camera
        default:
            let requested = mimeTypes.compactMap { UTType(mimeType: $0) }
            let document = UIDocumentPickerViewController(forOpeningContentTypes: requested.isEmpty ? [.item] : requested, asCopy: true)
            document.allowsMultipleSelection = mode == "DOCUMENTS"
            document.delegate = self
            picker = document
        }
        self.receiver = receiver
        picker.presentationController?.delegate = self
        presenter.present(picker, animated: true)
    }

    private func completePick(_ paths: [String]) {
        let callback = receiver
        receiver = nil
        callback?.received(paths: paths)
    }

    private func copyPickedFile(_ url: URL) throws -> String {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard size <= 25 * 1024 * 1024 else { throw CocoaError(.fileReadTooLarge) }
        let folder = URL(fileURLWithPath: cacheDirectory, isDirectory: true)
            .appendingPathComponent("picked", isDirectory: true)
            .appendingPathComponent(UUID().uuidString, isDirectory: true)
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        let output = folder.appendingPathComponent(url.lastPathComponent)
        try files.copyItem(at: url, to: output)
        return output.path
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        completePick(urls.compactMap { try? copyPickedFile($0) })
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { completePick([]) }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { completePick([]) }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard !results.isEmpty else { completePick([]); return }
        let group = DispatchGroup()
        var paths: [Int: String] = [:]
        for (index, result) in results.enumerated() {
            guard let type = result.itemProvider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .image) == true }) else { continue }
            group.enter()
            result.itemProvider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
                let path = url.flatMap { try? self.copyPickedFile($0) }
                DispatchQueue.main.async {
                    paths[index] = path
                    group.leave()
                }
            }
        }
        group.notify(queue: .main) { self.completePick(paths.keys.sorted().compactMap { paths[$0] }) }
    }

    func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        picker.dismiss(animated: true)
        guard let image = info[.originalImage] as? UIImage, let jpeg = image.jpegData(compressionQuality: 0.92) else {
            completePick([])
            return
        }
        let file = URL(fileURLWithPath: cacheDirectory).appendingPathComponent("camera-\(UUID().uuidString).jpg")
        do { try jpeg.write(to: file, options: .atomic); completePick([file.path]) }
        catch { completePick([]) }
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        completePick([])
    }

    func mimeType(path: String) -> String {
        UTType(filenameExtension: URL(fileURLWithPath: path).pathExtension)?.preferredMIMEType ?? "application/octet-stream"
    }

    func openUrl(url: String) -> Bool {
        guard let url = URL(string: url), ["https", "http", "mailto", "tel", "otpauth"].contains(url.scheme?.lowercased() ?? "") else { return false }
        UIApplication.shared.open(url)
        return true
    }

    func openSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
    }

    func setClipboard(text: String, sensitive: Bool) {
        if sensitive {
            UIPasteboard.general.setItems([[UTType.plainText.identifier: text]], options: [.localOnly: true, .expirationDate: Date(timeIntervalSinceNow: 120)])
        } else {
            UIPasteboard.general.string = text
        }
    }

    func share(path: String, receiver: IosPermissionReceiver) {
        guard let presenter, files.fileExists(atPath: path) else { receiver.received(allowed: false); return }
        let activity = UIActivityViewController(activityItems: [URL(fileURLWithPath: path)], applicationActivities: nil)
        activity.popoverPresentationController?.sourceView = presenter.view
        activity.popoverPresentationController?.sourceRect = presenter.view.bounds.insetBy(dx: presenter.view.bounds.width / 2, dy: presenter.view.bounds.height / 2)
        activity.completionWithItemsHandler = { _, _, _, error in receiver.received(allowed: error == nil) }
        presenter.present(activity, animated: true)
    }

    func printHtml(html: String, jobName: String) {
        guard let presenter else { return }
        let printer = UIPrintInteractionController.shared
        let info = UIPrintInfo(dictionary: nil)
        info.jobName = jobName
        info.outputType = .general
        printer.printInfo = info
        printer.printFormatter = UIMarkupTextPrintFormatter(markupText: html)
        if UIDevice.current.userInterfaceIdiom == .pad {
            printer.present(from: presenter.view.bounds, in: presenter.view, animated: true, completionHandler: nil)
        } else {
            printer.present(animated: true, completionHandler: nil)
        }
    }

    func requestMicrophone(receiver: IosPermissionReceiver) {
        AVAudioSession.sharedInstance().requestRecordPermission { allowed in
            DispatchQueue.main.async { receiver.received(allowed: allowed) }
        }
    }

    func recordVoice(path: String) -> IosRecording? {
        let recorder = Recorder(path: path)
        return recorder.isRecording ? recorder : nil
    }
    func createVoicePlayer() -> IosVoicePlayer { Player() }

    func requestNotifications() { UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound]) { _, _ in } }

    func postNotification(id: String, title: String, body: String, route: String, owner: String) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.userInfo = ["route": route, "owner": owner]
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
    }

    func removeNotifications(ids: [String]) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ids)
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ids)
    }

    func removeNotificationsWithPrefix(prefix: String) {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { requests in
            center.removePendingNotificationRequests(withIdentifiers: requests.map(\.identifier).filter { $0.hasPrefix(prefix) })
        }
        center.getDeliveredNotifications { notifications in
            center.removeDeliveredNotifications(withIdentifiers: notifications.map(\.request.identifier).filter { $0.hasPrefix(prefix) })
        }
    }

    private func secretQuery(_ name: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: keychainService,
         kSecAttrAccount as String: name]
    }

    func getSecret(name: String) -> String? {
        var query = secretQuery(name)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    func setSecret(name: String, value: String?) -> Bool {
        let query = secretQuery(name)
        guard let value else {
            let status = SecItemDelete(query as CFDictionary)
            return status == errSecSuccess || status == errSecItemNotFound
        }
        let data = Data(value.utf8)
        let update = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if update == errSecSuccess { return true }
        guard update == errSecItemNotFound else { return false }
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(add as CFDictionary, nil) == errSecSuccess
    }
}

private final class Recorder: NSObject, IosRecording {
    private var recorder: AVAudioRecorder?
    var isRecording: Bool { recorder?.isRecording == true }

    init(path: String) {
        super.init()
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try session.setActive(true)
            let audio = try AVAudioRecorder(url: URL(fileURLWithPath: path), settings: [
                AVFormatIDKey: kAudioFormatMPEG4AAC,
                AVSampleRateKey: 44_100,
                AVNumberOfChannelsKey: 1,
                AVEncoderBitRateKey: 64_000
            ])
            guard audio.record(forDuration: 600) else { return }
            recorder = audio
        } catch {
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
        }
    }

    func close() {
        recorder?.stop()
        recorder = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}

private final class Player: NSObject, IosVoicePlayer, AVAudioPlayerDelegate {
    private var task: URLSessionDataTask?
    private var playback: AVAudioPlayer?
    private var receiver: IosPermissionReceiver?

    func play(url: String, receiver: IosPermissionReceiver) {
        dispose()
        guard let url = URL(string: url), url.scheme == "https" else { receiver.received(allowed: false); return }
        self.receiver = receiver
        let request = URLSession.shared.dataTask(with: url) { [weak self] data, response, _ in
            DispatchQueue.main.async {
                guard let self, self.receiver === receiver else { return }
                guard let data, let response = response as? HTTPURLResponse, (200..<300).contains(response.statusCode) else {
                    self.complete(false)
                    return
                }
                do {
                    try AVAudioSession.sharedInstance().setCategory(.playback)
                    try AVAudioSession.sharedInstance().setActive(true)
                    let audio = try AVAudioPlayer(data: data)
                    audio.delegate = self
                    self.playback = audio
                    if !audio.play() { self.complete(false) }
                } catch {
                    self.complete(false)
                }
            }
        }
        task = request
        request.resume()
    }

    func pause() { playback?.pause() }
    func resume() { playback?.play() }
    func dispose() {
        task?.cancel()
        task = nil
        playback?.stop()
        playback = nil
        receiver = nil
    }
    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) { complete(flag) }
    func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) { complete(false) }

    private func complete(_ success: Bool) {
        let result = receiver
        dispose()
        result?.received(allowed: success)
    }
}
