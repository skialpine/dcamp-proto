import Foundation

struct SharedLink {
    let url: URL
    let title: String?

    init?(url: URL, title: String?) {
        guard let scheme = url.scheme?.lowercased(),
              scheme == "http" || scheme == "https",
              let host = url.host, !host.isEmpty,
              url.user == nil, url.password == nil,
              url.absoluteString.utf8.count <= 8192 else {
            return nil
        }
        self.url = url
        let cleaned = title?.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "\0", with: "")
        self.title = cleaned.flatMap { $0.isEmpty ? nil : String($0.prefix(512)) }
    }
}

struct ShareInbox {
    private static let group = "group.com.decentespresso.dcamp.prototype"
    private let directory: URL

    init?() {
        guard let container = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: Self.group
        ) else { return nil }
        directory = container.appendingPathComponent("SharedLinks", isDirectory: true)
    }

    func save(_ link: SharedLink) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let milliseconds = Int64(Date().timeIntervalSince1970 * 1000)
        let file = directory.appendingPathComponent("\(milliseconds)-\(UUID().uuidString).json")
        var record = ["url": link.url.absoluteString]
        record["title"] = link.title
        // Publish the file before ending the extension. A pending preferences
        // write can be lost when the share sheet closes.
        try JSONEncoder().encode(record).write(to: file, options: .atomic)
    }

    func peek() -> (id: String, link: SharedLink)? {
        let manager = FileManager.default
        let files = (try? manager.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
        for file in files.filter({ $0.pathExtension == "json" }).sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
            guard let data = try? Data(contentsOf: file) else { continue }
            if let record = try? JSONDecoder().decode([String: String].self, from: data),
               let value = record["url"], let url = URL(string: value),
               let link = SharedLink(url: url, title: record["title"]) {
                return (file.deletingPathExtension().lastPathComponent, link)
            }
            // An invalid record cannot be delivered.
            try? manager.removeItem(at: file)
        }
        return nil
    }

    func acknowledge(_ id: String) -> Bool {
        let fields = id.split(separator: "-", maxSplits: 1)
        guard fields.count == 2, Int64(fields[0]) != nil,
              UUID(uuidString: String(fields[1])) != nil else { return false }

        let file = directory.appendingPathComponent(id).appendingPathExtension("json")
        do {
            try FileManager.default.removeItem(at: file)
            return true
        } catch let error as NSError {
            return error.domain == NSCocoaErrorDomain && error.code == NSFileNoSuchFileError
        }
    }
}
