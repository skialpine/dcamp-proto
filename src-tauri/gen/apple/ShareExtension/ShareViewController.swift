import UIKit
import UniformTypeIdentifiers

@objc(ShareViewController)
final class ShareViewController: UIViewController {
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !didStart else { return }
        didStart = true
        Task { await importLink() }
    }

    private var didStart = false

    private func importLink() async {
        guard let context = extensionContext else { return }

        for case let item as NSExtensionItem in context.inputItems {
            for provider in item.attachments ?? []
            where provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                let value = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier)
                let url = (value as? URL) ?? (value as? String).flatMap { URL(string: $0) }
                guard let url, let link = SharedLink(
                    url: url, title: item.attributedTitle?.string ?? provider.suggestedName
                ) else { continue }
                guard let inbox = ShareInbox() else {
                    showError("The shared inbox is unavailable.", context: context)
                    return
                }
                do {
                    try inbox.save(link)
                } catch {
                    showError("The shared link couldn’t be saved.", context: context)
                    return
                }
                context.completeRequest(returningItems: nil)
                return
            }
        }
        showError("Choose an HTTP or HTTPS link to share.", context: context)
    }

    private func showError(_ message: String, context: NSExtensionContext) {
        let alert = UIAlertController(title: "Couldn’t save link", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .cancel) { _ in
            context.cancelRequest(withError: NSError(
                domain: "com.decentespresso.dcamp.prototype.share", code: 1,
                userInfo: [NSLocalizedDescriptionKey: message]
            ))
        })
        present(alert, animated: true)
    }
}
