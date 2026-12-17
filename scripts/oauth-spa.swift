import WebKit

// A disposable WKWebView, separate from the installed app. Only fixed read requests
// can cross the bridge. Neither the credential nor a generic HTTP client enters JS.
@MainActor
final class SPAProbe: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    private let token: String?
    private let session: URLSession
    private var initial = true
    private var loaded = Set<String>()
    private var expectedTopics: [String]?
    private let queries: Set<String> = [
        "action=bootstrap&home=1", "action=projects", "action=home_summary_info",
        "action=activity_feed&limit=200", "action=dm_conversations&offset=0&limit=50",
        "action=new_for_you&limit=1", "action=new_for_you&limit=30"
    ]

    init(token: String?) {
        self.token = token
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.urlCache = nil
        config.timeoutIntervalForRequest = 12
        session = URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard initial, action.request.url == origin.appendingPathComponent("dcamp/") else { return .cancel }
        initial = false
        return .allow
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame, let query = message.body as? String,
              queries.contains(query), loaded.insert(query).inserted else { return (nil, "Blocked") }
        let url = origin.appendingPathComponent("support/dcamp/api.adp")
        var request = URLRequest(url: URL(string: "?" + query, relativeTo: url)!.absoluteURL)
        do {
            let data: Data
            if let token {
                request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
                let (body, response) = try await session.data(for: request)
                guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                data = body
            } else {
                data = Data(fixture(query).utf8)
            }
            guard let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  json["ok"] as? Bool != false, let body = String(data: data, encoding: .utf8),
                  !body.contains(token ?? "fixture-secret") else { throw URLError(.cannotParseResponse) }
            if query.hasPrefix("action=bootstrap"), memberID(json) == nil {
                throw URLError(.userAuthenticationRequired)
            }
            if query == "action=new_for_you&limit=30" {
                guard let rows = json["items"] as? [[String: Any]] else { throw URLError(.cannotParseResponse) }
                expectedTopics = try rows.map { row in
                    guard let mid = row["mid"] else { throw URLError(.cannotParseResponse) }
                    return "t" + String(describing: mid)
                }.sorted()
                print(rows.isEmpty ? "No unread topics returned." : "Unread topics returned.")
            }
            print("SPA read accepted: " + query)
            return (body, nil)
        } catch {
            print("SPA read failed: " + query)
            return (nil, "Read failed")
        }
    }

    private func fixture(_ query: String) -> String {
        if query.hasPrefix("action=bootstrap") {
            return #"{"me":{"id":1,"name":"Fixture"},"projects":[{"id":8,"slug":"forum","name":"Forum"}],"categories":[],"home":{"info":{"hours":24}},"lang":"en"}"#
        }
        if query.hasPrefix("action=activity_feed") { return #"{"items":[]}"# }
        if query.hasPrefix("action=dm_conversations") { return #"{"conversations":[]}"# }
        return #"{"items":[{"mid":101,"project_id":8,"subject":"Fixture topic","latest_author":{"name":"Fixture"},"latest_at":1780000000,"unread":1}],"total_topics":1}"#
    }

    func run() async throws -> Outcome {
        defer { session.invalidateAndCancel() }
        let assets = Bundle.main.resourceURL!
        var html = try String(contentsOf: assets.appendingPathComponent("index.html"), encoding: .utf8)
        guard html.contains("<head>"), html.contains("window.DCAMP_AUTHED = 0;") else {
            return .inconclusive("Unexpected SPA entry document.")
        }
        let policy = "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; base-uri 'none'; form-action 'none'"
        html = html.replacingOccurrences(of: "<head>", with: "<head><meta http-equiv=\"Content-Security-Policy\" content=\"\(policy)\">")
        html = html.replacingOccurrences(of: "window.DCAMP_AUTHED = 0;", with: "window.DCAMP_AUTHED = 1;")
        for match in html.matches(of: /(?:src|href)="([^"]+\.(?:js|css)(?:\?[^"]*)?)"/).reversed() {
            let path = String(match.1)
            let file = URL(string: path)!.lastPathComponent
            let data = try Data(contentsOf: assets.appendingPathComponent(file))
            let type = file.hasSuffix(".js") ? "text/javascript" : "text/css"
            html.replaceSubrange(match.1.startIndex..<match.1.endIndex, with: "data:\(type);base64," + data.base64EncodedString())
        }

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let controller = config.userContentController
        controller.addScriptMessageHandler(self, contentWorld: .page, name: "read")
        let bridge = """
        window.fetch = async (input, init = {}) => {
            const url = new URL(input, location.href);
            if (url.origin !== location.origin || url.pathname !== '/support/dcamp/api.adp' ||
                (init.method || 'GET') !== 'GET' || init.body) throw Error('Blocked');
            const body = await webkit.messageHandlers.read.postMessage(url.search.slice(1));
            return new Response(body, {headers:{'Content-Type':'application/json'}});
        };
        """
        controller.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 850), configuration: config)
        web.navigationDelegate = self
        web.loadHTMLString(html, baseURL: origin.appendingPathComponent("dcamp/"))
        var opened = false
        for _ in 0..<100 {
            try await Task.sleep(for: .milliseconds(200))
            if !opened {
                opened = try await web.evaluateJavaScript("""
                    (() => {
                      const button = document.querySelector('#app .nfy-go');
                      if (!button || !document.querySelector('#app .proj-card')) return false;
                      button.click(); return true;
                    })()
                    """) as? Bool == true
                if opened { print("SPA rendered Home and opened New.") }
            } else if let expectedTopics {
                let topics = try await web.evaluateJavaScript("""
                    (() => {
                      const panel = document.querySelector('#app .nfy-out:not(.nfy-docked)');
                      if (!panel || panel.querySelector('.loading, .err, .nfy-err') ||
                          !panel.querySelector('.nfy-list, .act-empty')) return null;
                      return Array.from(panel.querySelectorAll('.nfy-row[data-id^=t] .act-title'),
                        title => title.closest('.nfy-row').dataset.id).sort();
                    })()
                    """) as? [String]
                if topics == expectedTopics {
                    return .confirmed("SPA rendered New matching the topic response.")
                }
            }
        }
        return .inconclusive("Did not verify both Home and New topic rows.")
    }
}
