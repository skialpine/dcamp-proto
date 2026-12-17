// Development only. No Tauri bridge, persistent cookie store or custom URL scheme registration.
import AppKit
import AuthenticationServices
import CryptoKit

let origin = URL(string: "https://decentespresso.com")!
let client = "dcamp-ios"
let redirect = "dcamp://auth"

func base64url(_ data: Data) -> String {
    data.base64EncodedString().replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
}

struct Attempt {
    let verifier = base64url(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) })
    let state = UUID().uuidString
    var authorization: URL {
        var url = URLComponents(url: origin.appendingPathComponent("support/oauth2/authorize"),
                                resolvingAgainstBaseURL: false)!
        let challenge = base64url(Data(SHA256.hash(data: Data(verifier.utf8))))
        url.queryItems = ["client_id": client, "redirect_uri": redirect, "response_type": "code",
                          "state": state, "code_challenge_method": "S256", "code_challenge": challenge]
            .map { URLQueryItem(name: $0.key, value: $0.value) }
        return url.url!
    }

    func code(from callback: URL) -> String? {
        guard let url = URLComponents(url: callback, resolvingAgainstBaseURL: false),
              url.scheme == "dcamp", url.host == "auth", url.path.isEmpty,
              url.user == nil, url.password == nil, url.port == nil, url.fragment == nil,
              let items = url.queryItems, !items.contains(where: { $0.name == "error" }) else { return nil }
        let codes = items.filter { $0.name == "code" }
        guard items.filter({ $0.name == "state" }) == [URLQueryItem(name: "state", value: state)],
              codes.count == 1, let code = codes.first?.value, !code.isEmpty else { return nil }
        return code
    }
}

final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

func form(_ path: String, _ fields: [String: String]) -> URLRequest {
    var request = URLRequest(url: origin.appendingPathComponent(path))
    request.httpMethod = "POST"
    request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
    request.httpBody = Data(fields.map { key, value in
        key + "=" + value.addingPercentEncoding(withAllowedCharacters: .alphanumerics)!
    }.joined(separator: "&").utf8)
    return request
}

func memberID(_ result: [String: Any]?) -> UInt64? {
    guard result?["ok"] as? Bool != false, let me = result?["me"] as? [String: Any] else { return nil }
    let value = me["id"]
    let digits: String
    if let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() {
        digits = number.stringValue
    } else if let string = value as? String {
        digits = string
    } else {
        return nil
    }
    guard digits.wholeMatch(of: /[0-9]+/) != nil, let id = UInt64(digits), id > 0 else { return nil }
    return id
}

enum Outcome {
    case confirmed(String)
    case signedOut(String)
    case inconclusive(String)
}

func inspect(_ attempt: Attempt, code: String) async throws -> Outcome {
    let config = URLSessionConfiguration.ephemeral
    config.urlCache = nil
    config.urlCredentialStorage = nil
    config.timeoutIntervalForRequest = 20
    let session = URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
    defer { session.invalidateAndCancel() }

    func fetch(_ request: URLRequest) async throws -> Data {
        let (data, response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return data
    }

    func member(_ request: URLRequest) async throws -> UInt64? {
        let data = try await fetch(request)
        let result = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        return memberID(result)
    }

    let tokenRequest = form("support/oauth2/token", [
        "grant_type": "authorization_code", "code": code, "code_verifier": attempt.verifier,
        "client_id": client, "redirect_uri": redirect, "device_id": UUID().uuidString
    ])
    print("Validated browser callback. Checking token exchange.")
    let data = try await fetch(tokenRequest)
    let result = try JSONSerialization.jsonObject(with: data) as? [String: Any]
    guard let token = result?["access_token"] as? String, !token.isEmpty else {
        return .inconclusive("The exchange did not return an access token.")
    }
    if CommandLine.arguments.last == "--live-spa" {
        return try await SPAProbe(token: token).run()
    }
    print("Token received. Checking native bootstrap.")
    let exchangeCookies = session.configuration.httpCookieStorage?.cookies?.isEmpty == false
    var native = form("support/dcamp/api.adp", ["action": "bootstrap", "client": "native"])
    // Allow the native response to establish cookies if the exchange supplied none.
    native.httpShouldHandleCookies = !exchangeCookies
    native.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
    guard let id = try await member(native) else { return .inconclusive("Token issued, native membership unconfirmed.") }

    // Reproduce a fresh SPA load with cookies alone. Never put bearer credentials in a webview.
    print("Native bootstrap succeeded. Checking website session.")
    let html = try await fetch(URLRequest(url: origin.appendingPathComponent("dcamp/")))
    let page = String(decoding: html, as: UTF8.self)
    let summary = "Native API accepted. Token response cookies: " + (exchangeCookies ? "yes." : "none.")
    if page.contains("window.DCAMP_AUTHED = 0;") { return .signedOut(summary + " The website still shows sign-in.") }
    guard page.contains("window.DCAMP_AUTHED = 1;") else { return .inconclusive(summary + " Unknown website login state.") }
    let api = URL(string: "/support/dcamp/api.adp?action=bootstrap", relativeTo: origin)!.absoluteURL
    guard try await member(URLRequest(url: api)) == id else {
        return .inconclusive(summary + " Website membership unconfirmed.")
    }
    return .confirmed(summary + " Website cookies authenticated the same member.")
}

@MainActor
final class Probe: NSObject, ASWebAuthenticationPresentationContextProviding {
    let anchor = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 400, height: 120),
                          styleMask: [.titled], backing: .buffered, defer: false)
    var session: ASWebAuthenticationSession?
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { anchor }

    func start() {
        anchor.title = "dcamp browser sign-in test"
        anchor.center()
        anchor.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        let attempt = Attempt()
        let login = ASWebAuthenticationSession(url: attempt.authorization, callbackURLScheme: "dcamp") {
            @Sendable callback, error in
            Task { @MainActor in
                guard error == nil, let callback, let code = attempt.code(from: callback) else {
                    self.finish(.inconclusive("Sign-in canceled or callback rejected."))
                }
                do { self.finish(try await inspect(attempt, code: code)) }
                catch { self.finish(.inconclusive("Session check inconclusive. Request failed.")) }
            }
        }
        login.presentationContextProvider = self
        session = login
        if !login.start() { finish(.inconclusive("Browser sign-in could not start.")) }
    }

    func finish(_ outcome: Outcome) -> Never {
        switch outcome {
        case .confirmed(let message): print(message); exit(0)
        case .signedOut(let message): print(message); exit(2)
        case .inconclusive(let message): print(message); exit(1)
        }
    }
}

if CommandLine.arguments.count == 2, ["--live", "--live-spa", "--fixture-spa"].contains(CommandLine.arguments[1]) {
    let app = NSApplication.shared
    app.setActivationPolicy(.regular)
    let probe = Probe()
    Task { @MainActor in
        if CommandLine.arguments.last == "--fixture-spa" {
            do { probe.finish(try await SPAProbe(token: nil).run()) }
            catch { probe.finish(.inconclusive("Fixture failed.")) }
        }
        probe.start()
    }
    app.run()
} else if CommandLine.arguments.count == 1 {
    for invalid in [NSNull(), true, false, 0, -1, 1.5, "", "0", "+1", " 1", "1x", [], [:]] as [Any] {
        precondition(memberID(["me": ["id": invalid]]) == nil)
    }
    precondition(memberID(["ok": false, "me": ["id": 42]]) == nil)
    precondition(memberID(["me": ["id": 42]]) == 42)
    precondition(memberID(["me": ["id": "42"]]) == 42)
    let attempt = Attempt()
    let callback = redirect + "?code=fixture&state=" + attempt.state
    precondition(attempt.code(from: URL(string: callback)!) == "fixture")
    precondition(Attempt().code(from: URL(string: callback)!) == nil)
    for invalid in [callback + "&code=other", callback + "&error=denied", callback + "&state=bad",
                    callback.replacingOccurrences(of: "://auth", with: "://other")] {
        precondition(attempt.code(from: URL(string: invalid)!) == nil)
    }
    print("Offline callback and member ID checks passed.")
} else {
    print("Usage: oauth-session-probe.sh [--live | --live-spa | --fixture-spa]")
    exit(64)
}
