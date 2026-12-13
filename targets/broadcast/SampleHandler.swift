import ReplayKit
import CoreImage
import UIKit
import ImageIO

/// Sends the screen to the Etsawaa app over a local socket in the shared app group.
/// The app (LiveKit WebRTC) listens on `<group container>/rtc_SSFD` and reads framed JPEG images.
final class SampleHandler: RPBroadcastSampleHandler {
  private let queue = DispatchQueue(label: "etsawaa.broadcast.send")
  private let context = CIContext(options: [.useSoftwareRenderer: false])
  private var socket: Int32 = -1
  private var busy = false
  private var lastSent: CFTimeInterval = 0

  /// The signer renames IDs to `<app id>.broadcast` and the group to `group.<app id>`.
  private var groupIdentifier: String {
    let own = Bundle.main.bundleIdentifier ?? ""
    let app = own.hasSuffix(".broadcast") ? String(own.dropLast(".broadcast".count)) : own
    return "group." + app
  }

  override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
    queue.async { [weak self] in
      guard let self else { return }
      for _ in 0..<20 {
        if self.connect() { return }
        Thread.sleep(forTimeInterval: 0.25)
      }
      self.stop("افتح الاجتماع في تطبيق إتسوء أولًا.")
    }
  }

  override func broadcastFinished() {
    queue.async { [weak self] in self?.closeSocket() }
  }

  override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
    guard sampleBufferType == .video, socket >= 0, !busy else { return }
    let now = CACurrentMediaTime()
    if now - lastSent < 1.0 / 15.0 { return }
    guard let pixels = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    var orientation: Int32 = 1
    if let value = CMGetAttachment(sampleBuffer, key: RPVideoSampleOrientationKey as CFString, attachmentModeOut: nil) as? NSNumber {
      orientation = value.int32Value
    }
    busy = true
    lastSent = now
    let image = CIImage(cvPixelBuffer: pixels)
    let scale: CGFloat = 0.5
    let scaled = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
    let width = Int(scaled.extent.width), height = Int(scaled.extent.height)
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
          let jpeg = context.jpegRepresentation(of: scaled, colorSpace: space, options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.6]) else {
      busy = false
      return
    }
    queue.async { [weak self] in
      guard let self else { return }
      defer { self.busy = false }
      let message = CFHTTPMessageCreateResponse(nil, 200, nil, kCFHTTPVersion1_1).takeRetainedValue()
      CFHTTPMessageSetHeaderFieldValue(message, "Content-Length" as CFString, String(jpeg.count) as CFString)
      CFHTTPMessageSetHeaderFieldValue(message, "Buffer-Width" as CFString, String(width) as CFString)
      CFHTTPMessageSetHeaderFieldValue(message, "Buffer-Height" as CFString, String(height) as CFString)
      CFHTTPMessageSetHeaderFieldValue(message, "Buffer-Orientation" as CFString, String(orientation) as CFString)
      CFHTTPMessageSetBody(message, jpeg as CFData)
      guard let serialized = CFHTTPMessageCopySerializedMessage(message)?.takeRetainedValue() else { return }
      let data = serialized as Data
      if !self.write(data) { self.stop("توقفت مشاركة الشاشة.") }
    }
  }

  private func connect() -> Bool {
    guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupIdentifier) else { return false }
    let path = container.appendingPathComponent("rtc_SSFD").path
    let fd = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
    if fd < 0 { return false }
    var one: Int32 = 1
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, socklen_t(MemoryLayout<Int32>.size))
    var address = sockaddr_un()
    address.sun_family = sa_family_t(AF_UNIX)
    let bytes = Array(path.utf8CString)
    let capacity = MemoryLayout.size(ofValue: address.sun_path)
    if bytes.count > capacity { Darwin.close(fd); return false }
    withUnsafeMutableBytes(of: &address.sun_path) { raw in
      for (i, b) in bytes.enumerated() { raw[i] = UInt8(bitPattern: b) }
    }
    let ok = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        Darwin.connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) == 0
      }
    }
    if !ok { Darwin.close(fd); return false }
    socket = fd
    return true
  }

  private func write(_ data: Data) -> Bool {
    guard socket >= 0 else { return false }
    return data.withUnsafeBytes { raw -> Bool in
      guard var p = raw.baseAddress else { return false }
      var left = raw.count
      while left > 0 {
        let n = Darwin.send(socket, p, left, 0)
        if n <= 0 { return false }
        left -= n
        p = p.advanced(by: n)
      }
      return true
    }
  }

  private func closeSocket() {
    if socket >= 0 { Darwin.close(socket) }
    socket = -1
  }

  private func stop(_ reason: String) {
    closeSocket()
    finishBroadcastWithError(NSError(domain: "Etsawaa", code: 1, userInfo: [NSLocalizedDescriptionKey: reason]))
  }
}
