import SwiftUI
import WebKit
import Combine

// MARK: - وجاهة's identity for the shared kit

enum WijahaConfig {
    /// The address the web view loads (capacitor.config.json `server.url`): the app's own server.
    static let baseURL: URL = {
        if let url = Bundle.main.url(forResource: "capacitor.config", withExtension: "json"),
           let data = try? Data(contentsOf: url),
           let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let s = (o["server"] as? [String: Any])?["url"] as? String, let u = URL(string: s) { return u }
        return URL(string: "https://wijaha.web.app")!
    }()

    /// Call once at launch, before anything reads `KitConfig.current` or `KitTheme`.
    /// The colours are the web's own tokens (src/index.css: --ink, --gold, --bg, --surface…), not new ones.
    static func install() {
        KitConfig.current = KitConfig(
            appName: "وجاهة", baseURL: baseURL,
            accentLight: "#0F1B33", accentDark: "#C9A66B",
            backgroundLight: "#F5F0E6", backgroundDark: "#0B1324", cacheNamespace: "wijaha",
            identityPath: "/api/auth/me", identityKeyPath: ["actor", "uid"],
            loginPath: "/api/auth/login", logoutPath: "/api/auth/logout", sessionCookieName: "wijaha_session")
        KitTheme.palette = KitPalette(
            surface: ("#FFFDF8", "#111C33"), surfaceRaised: ("#EFE8DA", "#172442"),
            separator: ("#DED4C1", "#26345A"),
            textPrimary: ("#0F1B33", "#F2ECE0"), textSecondary: ("#39445C", "#C8C1B3"),
            success: ("#2B6548", "#6BBF95"), warning: ("#7A4E00", "#E3AE57"),
            danger: ("#962A2A", "#E57B7B"), info: ("#2F5F8A", "#7FB0DD"))
    }
}

enum WijahaTheme {
    /// The page's gold (--gold-ink for text on the paper, --gold for fills and strokes).
    static var gold: Color { .kitDynamic(light: "#A8834A", dark: "#C9A66B") }
    static var goldInk: Color { .kitDynamic(light: "#6E5126", dark: "#DCC08C") }
}

// MARK: - Requests travel through the page

/// Every native request is made by the page itself (`window.fetch` in the web view), not by a second network
/// stack. The session is an HttpOnly cookie and the Firebase ID token lives only in the page's memory: going
/// through the page keeps both exactly where they are (the app never reads either), the anonymous practice
/// cookie behaves as it does for the web's own requests, and a renewed session needs no bridge.
/// Sign-in, the AI result stream, editors, print and downloads stay in the page.
final class WijahaWebTransport: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool {
        guard let host = request.url?.host, host == KitConfig.current.baseURL.host else { return false }
        return request.value(forHTTPHeaderField: "X-Kit-Direct") == nil
    }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() { work?.cancel() }

    private var work: Task<Void, Never>?

    override func startLoading() {
        let request = self.request
        work = Task { [weak self] in
            let outcome = await Self.run(request)
            guard let self, !Task.isCancelled else { return }
            switch outcome {
            case .failure(let code):
                self.client?.urlProtocol(self, didFailWithError: URLError(code))
            case .success(let status, let type, let data):
                let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1",
                                               headerFields: ["Content-Type": type])!
                self.client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
                self.client?.urlProtocol(self, didLoad: data)
                self.client?.urlProtocolDidFinishLoading(self)
            }
        }
    }

    enum Outcome { case success(Int, String, Data); case failure(URLError.Code) }

    static func body(of request: URLRequest) -> String? {
        if let d = request.httpBody { return String(decoding: d, as: UTF8.self) }
        guard let stream = request.httpBodyStream else { return nil }
        stream.open(); defer { stream.close() }
        var data = Data(); var buffer = [UInt8](repeating: 0, count: 8192)
        while stream.hasBytesAvailable {
            let n = stream.read(&buffer, maxLength: buffer.count)
            if n <= 0 { break }
            data.append(buffer, count: n)
        }
        return String(decoding: data, as: UTF8.self)
    }

    /// Only these travel from native; the page adds its own (the bearer token) on top.
    static let forwardedHeaders: Set<String> = ["accept", "accept-language", "content-type"]

    @MainActor
    static func run(_ request: URLRequest) async -> Outcome {
        guard let url = request.url, let webView = WijahaPageLink.webView else { return .failure(.notConnectedToInternet) }
        var headers: [String: String] = [:]
        for (k, v) in request.allHTTPHeaderFields ?? [:] where forwardedHeaders.contains(k.lowercased()) { headers[k] = v }
        let path = (url.path.isEmpty ? "/" : url.path) + (url.query.map { "?" + $0 } ?? "")
        let args: [String: Any] = [
            "method": request.httpMethod ?? "GET", "path": path, "headers": headers,
            "body": body(of: request).map { $0 as Any } ?? NSNull(),
            "host": url.host ?? "", "timeout": max(5, request.timeoutInterval)
        ]
        do {
            let any = try await webView.callAsyncJavaScript(script, arguments: args, in: nil, contentWorld: .page)
            guard let d = any as? [String: Any], let status = (d["status"] as? NSNumber)?.intValue else { return .failure(.networkConnectionLost) }
            switch status {
            case -1: return .failure(.notConnectedToInternet)
            case -2: return .failure(.timedOut)
            case -3: return .failure(.networkConnectionLost)
            default:
                return .success(status, (d["type"] as? String) ?? "application/json", Data(((d["text"] as? String) ?? "").utf8))
            }
        } catch {
            // The page was navigating or reloading while we asked.
            return .failure(.networkConnectionLost)
        }
    }

    /// Runs inside the page, with the page's own credentials: the session cookie and the bearer token
    /// the page publishes through `window.__nativeAuth` (src/native/nativeData.ts). The token is applied
    /// here and never returned to Swift.
    static let script = #"""
    if (location.hostname !== host) return { status: -1 };
    const h = Object.assign({}, headers);
    try { const a = window.__nativeAuth; if (a && typeof a.headers === 'function') Object.assign(h, a.headers()); } catch (e) {}
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout * 1000);
    try {
      const init = { method: method, headers: h, credentials: 'include', cache: 'no-store', signal: ctl.signal };
      if (body !== null && method !== 'GET' && method !== 'HEAD') init.body = body;
      const r = await fetch(path, init);
      const text = await r.text();
      return { status: r.status, type: r.headers.get('content-type') || 'application/json', text: text };
    } catch (e) {
      return { status: (e && e.name === 'AbortError') ? -2 : -3 };
    } finally { clearTimeout(timer); }
    """#
}

// MARK: - The one page the native screens talk to

#if os(iOS)
/// The page underneath the native screens: the shell's single web view. (The Mac app has its own, apple/macos.)
@MainActor
enum WijahaPageLink {
    static var webView: WKWebView? { ShellModel.shared.bridge.webView }
    static func run(_ js: String) { ShellModel.shared.runPage(js) }
    static func quote(_ s: String) -> String { ShellModel.quote(s) }
}
#endif

// MARK: - The page, as the native screens see it

@MainActor
final class WijahaNative: ObservableObject {
    static let shared = WijahaNative()

    let session: KitSession
    /// Who the page says is signed in (nil: a visitor, or the page has not said yet).
    @Published private(set) var account: String?
    /// The page's language: the native screens speak it too.
    @Published private(set) var arabic = true
    @Published private(set) var recentProjects: [WProject] = []
    /// The route the page is on (`window.__nativeNav.path`), so a native screen steps aside for a deeper page.
    @Published private(set) var path: String?
    /// The page has published its data at least once (so «visitor» is a fact, not a wait).
    @Published private(set) var settled = false
    /// A scenario asked for from outside the Practice screen (Siri, Shortcuts, the widget, Spotlight): the Practice
    /// screen opens its runner and clears it.
    @Published var requestedScenario: WScenario?
    /// A report asked for from outside (the Live Activity): the Practice screen opens it.
    @Published var requestedReport: String?
    /// A page asked for from outside a native screen (Siri, Shortcuts): the host of `root` lifts its native layer and
    /// the page opens `path`, or runs the home request `query`, as the screen's own buttons do.
    @Published var requestedPage: WPageRequest?
    /// Text Siri / Shortcuts put in the home request box: the native home screen shows it and clears this. Never sent.
    @Published var homeDraft: String?

    private var sawSignedIn = false
    private static let lastAccountKey = "wijaha.native.lastAccount"

    var api: KitAPI { session.api }
    var store: KitStore { session.store }

    init() {
        WijahaConfig.install()
        let cfg = URLSessionConfiguration.default
        cfg.protocolClasses = [WijahaWebTransport.self] + (cfg.protocolClasses ?? [])
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        session = KitSession(config: KitConfig.current, configuration: cfg)
        // The last signed-in person keeps their folder until the page says otherwise.
        if let last = UserDefaults.standard.string(forKey: Self.lastAccountKey) { store.identity = last; account = last }
    }

    /// Called by the shell every time the page publishes.
    func receive(data: WPageData?, path: String?) {
        if self.path != path { self.path = path }
        guard let data else { return }
        if arabic != data.arabic { arabic = data.arabic }
        KitConfig.english = !data.arabic
        if recentProjects != data.recentProjects { recentProjects = data.recentProjects }
        adopt(account: data.account)
        #if os(iOS)
        if data.account != nil { WijahaCompanion.shared.update(account: data.account, arabic: data.arabic, recent: data.recentProjects); WijahaWatchLink.shared.readingChanged() }
        #endif
        if !settled { settled = true }
    }

    /// A different person than the last one never sees the last one's readings: that folder is erased at once.
    /// A visitor reading (also what the page says for a moment at launch) hides the cache without erasing it,
    /// unless this very run saw the person signed in: then it is a real sign-out and nothing is left behind.
    private func adopt(account next: String?) {
        if let next {
            if let old = UserDefaults.standard.string(forKey: Self.lastAccountKey), old != next { store.eraseAll() }
            store.identity = next
            UserDefaults.standard.set(next, forKey: Self.lastAccountKey)
            sawSignedIn = true
            if account != next { account = next }
        } else {
            if sawSignedIn {
                store.eraseAll()
                UserDefaults.standard.removeObject(forKey: Self.lastAccountKey)
                #if os(iOS)
                WijahaCompanion.shared.forget(); WijahaWatchLink.shared.signedOut()
                #endif
                sawSignedIn = false
            }
            store.identity = nil
            if account != nil { account = nil }
        }
    }

    var isSignedIn: Bool { account != nil }

    func requestScenario(_ scenario: WScenario) { requestedScenario = scenario }
    func requestReport(_ runId: String) { requestedReport = runId }
    func requestPage(_ request: WPageRequest) {
        switch request.delivery() {
        case .host:
            requestedPage = request
        case let .page(path, draft):
            // Web-first root: the page is the screen. Open the tool, or fill the home box (never sent).
            if let path { goWeb(path) }
            if let draft { prefillQuery(draft) }
        }
    }

    // MARK: Native -> page (closed list of safe actions the page offers)

    /// Open an internal route in the page (a project, a tool, a result). The page refuses anything but `/...`.
    func goWeb(_ path: String) {
        WijahaPageLink.run("window.__nativeShell && window.__nativeShell.go(\(WijahaPageLink.quote(path)))")
    }

    /// What the page's own search box does: keeps the draft, opens the live result.
    func submitQuery(_ query: String) {
        WijahaPageLink.run("window.__nativeShell && window.__nativeShell.submitQuery(\(WijahaPageLink.quote(query)))")
    }

    /// The page's home box gets the draft (kept as the page keeps its own) and the page goes home. Nothing is sent.
    func prefillQuery(_ draft: String) {
        WijahaPageLink.run("window.__nativeShell && window.__nativeShell.prefillQuery && window.__nativeShell.prefillQuery(\(WijahaPageLink.quote(draft)))")
    }

    func signIn() {
        WijahaPageLink.run("window.__nativeShell && window.__nativeShell.signIn()")
    }
}
