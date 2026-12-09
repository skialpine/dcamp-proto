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

    func take() -> SharedLink? {
        let manager = FileManager.default
        let files = (try? manager.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
        for file in files.filter({ $0.pathExtension == "json" }).sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
            guard let data = try? Data(contentsOf: file) else { continue }
            guard (try? manager.removeItem(at: file)) != nil else { continue }
            if let record = try? JSONDecoder().decode([String: String].self, from: data),
               let value = record["url"], let url = URL(string: value),
               let link = SharedLink(url: url, title: record["title"]) {
                return link
            }
        }
        return nil
    }
}
