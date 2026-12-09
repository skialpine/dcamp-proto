import UIKit

// Rust looks up this class at runtime because Cargo also links a dylib
// without access to the containing app's Swift objects.
@objc(DcampShareInboxBridge)
final class ShareInboxBridge: NSObject {
    @objc(peek)
    static func peek() -> [String]? {
        withActiveInbox { inbox -> [String]? in
            guard let record = inbox.peek() else { return nil }
            var fields = [record.id, record.link.url.absoluteString]
            if let title = record.link.title {
                fields.append(title)
            }
            return fields
        } ?? nil
    }

    @objc(ack:)
    static func ack(_ id: String) -> Bool {
        withActiveInbox { $0.acknowledge(id) } ?? false
    }

    private static func withActiveInbox<T>(_ action: @escaping @MainActor (ShareInbox) -> T) -> T? {
        let run = { @MainActor () -> T? in
            guard UIApplication.shared.applicationState == .active,
                  let inbox = ShareInbox() else { return nil }
            return action(inbox)
        }

        if Thread.isMainThread {
            return MainActor.assumeIsolated { run() }
        }
        return DispatchQueue.main.sync { run() }
    }
}
