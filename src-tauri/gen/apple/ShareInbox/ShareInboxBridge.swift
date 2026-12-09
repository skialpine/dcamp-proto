import UIKit

// Rust looks up this class at runtime because Cargo also links a dylib
// without access to the containing app's Swift objects.
@objc(DcampShareInboxBridge)
final class ShareInboxBridge: NSObject {
    @objc(take)
    static func take() -> [String]? {
        let takeLink = { @MainActor () -> [String]? in
            guard UIApplication.shared.applicationState == .active,
                  let link = ShareInbox()?.take() else {
                return nil
            }
            var fields = [link.url.absoluteString]
            if let title = link.title {
                fields.append(title)
            }
            return fields
        }

        if Thread.isMainThread {
            return MainActor.assumeIsolated { takeLink() }
        }
        return DispatchQueue.main.sync { takeLink() }
    }
}
