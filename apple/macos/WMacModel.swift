import AppKit
import SwiftUI
import WebKit

// MARK: - Sidebar destinations

/// What the sidebar can show. Native screens (the iOS screens, compiled for the Mac), every tool of the web's
/// tools hub (WTools.all, the iOS screens' own list), and the destinations the page publishes for this account
/// (`window.__nativeNav`: services, organization, administration — the same list as the iPhone shell).
enum WMacSection: Hashable {
    case home, practice, results, projects, tools
    case tool(String)
    case web(String)
    case account

    var isNative: Bool { [.home, .practice, .results, .projects, .tools].contains(self) }

    /// A plain string for window restoration (@SceneStorage).
    var storage: String {
        switch self {
        case .home: return "home"
        case .practice: return "practice"
        case .results: return "results"
        case .projects: return "projects"
        case .tools: return "tools"
        case .tool(let p): return "tool:" + p
        case .web(let id): return "web:" + id
        case .account: return "account"
        }
    }

    init?(storage: String) {
        switch storage {
        case "home": self = .home
        case "practice": self = .practice
        case "results": self = .results
        case "projects": self = .projects
        case "tools": self = .tools
        case "account": self = .account
        default:
            if storage.hasPrefix("tool:"), WTools.all.contains(where: { $0.path == String(storage.dropFirst(5)) }) { self = .tool(String(storage.dropFirst(5))) }
            else if storage.hasPrefix("web:"), WMacNavPolicy.isSafePath(String(storage.dropFirst(4))) { self = .web(String(storage.dropFirst(4))) }
            else { return nil }
        }
    }

    /// The route of the page this section stands for.
    var path: String {
        switch self {
        case .home: return "/"
        case .practice: return "/practice"
        case .results: return "/practice"
        case .projects: return "/projects"
        case .tools: return "/tools"
        case .tool(let p): return p
        case .web(let id): return id
        case .account: return "/account"
        }
    }
}

/// One destination the page publishes (src/native/nativeNav.ts).
struct WMacDestination: Identifiable, Hashable {
    let id: String
    let label: String
    let symbol: String
    let group: String
    let badge: Int
}

// MARK: - One window: its web view, its page, its section

@MainActor
final class WMacWindowModel: NSObject, ObservableObject {
    static let base = WijahaConfig.baseURL
    /// Routes the native screens stand for: the page never shows them in place of the native screen.
    static let nativeRoots: Set<String> = WRoute.nativeRoots

    @Published var selection: WMacSection = .home
    /// A native section asked the page for something deeper (a project, a result, a tool): the page is in front.
    @Published var pageOverNative = false
    @Published private(set) var destinations: [WMacDestination] = []
    @Published private(set) var pagePath: String?
    @Published private(set) var pageTitle = ""
    @Published private(set) var isLoading = false
    @Published private(set) var progress: Double = 0
    @Published private(set) var loadError: KitError?
    @Published private(set) var canGoBack = false
    @Published private(set) var canGoForward = false
    @Published var signingIn = false
    @Published var authMessage: String?
    @Published var popup: WMacPopup?
    @Published var lastDownload: URL?
    /// Where the person chose to save each running download (the save panel's answer), for «Show in Finder».
    private var downloadTargets: [ObjectIdentifier: URL] = [:]
    @Published var findVisible = false
    @Published var searchFocusRequest = 0

    let webView: WKWebView
    let actions: WijahaHostActions
    weak var window: NSWindow?
    private let signIn = WMacSignIn()
    private var observers: [NSKeyValueObservation] = []
    private var loadedOnce = false

    /// The page is in front of the detail column.
    var showsPage: Bool { !selection.isNative || pageOverNative }

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        // No window opens without a click (a third-party frame cannot pop a window or a sign-in by itself).
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.preferences.isElementFullscreenEnabled = true
        config.applicationNameForUserAgent = "WijahaMac"
        let controller = WKUserContentController()
        controller.addUserScript(WKUserScript(source: WMacScript.source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController = controller
        webView = WKWebView(frame: .zero, configuration: config)
        var openPath: (String) -> Void = { _ in }
        var showPage: () -> Void = {}
        actions = WijahaHostActions(open: { openPath($0) }, showPage: { showPage() })
        super.init()
        openPath = { [weak self] path in self?.openOverNative(path) }
        showPage = { [weak self] in self?.revealPage() }
        controller.add(WMacScriptHandler(self), name: WMacScript.handler)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = true
        webView.underPageBackgroundColor = .clear
        observers = [
            webView.observe(\.estimatedProgress, options: [.new]) { [weak self] wv, _ in Task { @MainActor in self?.progress = wv.estimatedProgress } },
            webView.observe(\.canGoBack, options: [.new]) { [weak self] wv, _ in Task { @MainActor in self?.canGoBack = wv.canGoBack } },
            webView.observe(\.canGoForward, options: [.new]) { [weak self] wv, _ in Task { @MainActor in self?.canGoForward = wv.canGoForward } },
            webView.observe(\.title, options: [.new]) { [weak self] wv, _ in Task { @MainActor in self?.pageTitle = wv.title ?? "" } },
        ]
        WMacPages.register(self)
    }

    /// First appearance of the window: the page loads once, at the restored section's route.
    func start(restoring raw: String?) {
        if let raw, let s = WMacSection(storage: raw) { selection = s }
        // A section asked for from the menu bar while no window was open: this new window opens on it.
        if let wanted = WMacPages.takePending() { selection = wanted }
        guard !loadedOnce else { return }
        loadedOnce = true
        load(path: selection.isNative ? "/" : selection.path)
    }

    // MARK: Moving around

    func select(_ s: WMacSection) {
        let same = s == selection
        selection = s
        if s.isNative {
            pageOverNative = false
            if same { NotificationCenter.default.post(name: .wijahaReturnedFromPage, object: nil) }
            return
        }
        go(s.path)
    }

    /// The shared screens' «open this in the web» (a project, a tool, a result, the expert request).
    func openOverNative(_ path: String) {
        guard WMacNavPolicy.isSafePath(path) else { return }
        if let tool = WTools.all.first(where: { $0.path == path }) { select(.tool(tool.path)); return }
        withAnimation(KitMotion.quick) { pageOverNative = selection.isNative }
        go(path)
    }

    func revealPage() { withAnimation(KitMotion.quick) { pageOverNative = selection.isNative } }

    func backToNative() {
        withAnimation(KitMotion.quick) { pageOverNative = false }
        NotificationCenter.default.post(name: .wijahaReturnedFromPage, object: nil)
    }

    /// Inside the page when it is ours and running (the web's own navigate()), otherwise a fresh load.
    func go(_ path: String) {
        guard WMacNavPolicy.isSafePath(path) else { return }
        let onSite = WMacNavPolicy.appHosts(base: Self.base).contains(webView.url?.host?.lowercased() ?? "") && loadError == nil
        guard onSite else { load(path: path); return }
        let js = "return (window.__nativeNavActions && typeof window.__nativeNavActions.go === 'function') ? (window.__nativeNavActions.go(p), true) : false;"
        webView.callAsyncJavaScript(js, arguments: ["p": path], in: nil, in: .page) { [weak self] result in
            if case .success(let v) = result, (v as? Bool) == true { return }
            self?.load(path: path)
        }
    }

    func load(path: String) {
        guard let url = URL(string: path, relativeTo: Self.base)?.absoluteURL else { return }
        loadError = nil
        webView.load(URLRequest(url: url))
    }

    func reload() {
        if showsPage || webView.url == nil {
            if loadError != nil, let url = webView.url ?? URL(string: "/", relativeTo: Self.base) { loadError = nil; webView.load(URLRequest(url: url)) }
            else { webView.reload() }
        } else {
            NotificationCenter.default.post(name: .wijahaReturnedFromPage, object: nil)
            webView.evaluateJavaScript("window.__nativeShell && window.__nativeShell.refresh()", completionHandler: nil)
        }
    }

    func goBack() { if webView.canGoBack { webView.goBack() } }
    func goForward() { if webView.canGoForward { webView.goForward() } }

    func find() {
        if showsPage { findVisible = true } else { searchFocusRequest += 1 }
    }

    func printPage() {
        guard let window else { return }
        let info = NSPrintInfo.shared.copy() as! NSPrintInfo
        info.horizontalPagination = .fit
        info.isVerticallyCentered = false
        let op = webView.printOperation(with: info)
        op.view?.frame = webView.bounds
        op.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }

    // MARK: Sign-in

    func startSignIn() {
        guard !signIn.isRunning else { return }
        authMessage = nil
        signingIn = true
        signIn.start(base: Self.base, anchor: window) { [weak self] outcome in
            guard let self else { return }
            self.signingIn = false
            switch outcome {
            case .exchange(let url):
                self.pageOverNative = false
                self.loadError = nil
                self.webView.load(URLRequest(url: url))
            case .cancelled: break
            case .failed:
                self.authMessage = KitConfig.say("تعذّر إكمال تسجيل الدخول. حاول مرة أخرى.", "Sign-in could not be completed. Try again.")
            }
        }
    }

    // MARK: Page → app

    fileprivate func receive(message body: Any) {
        guard let d = body as? [String: Any] else { return }
        switch d["kind"] as? String {
        case "signIn": startSignIn()
        case "print": printPage()
        case "state":
            let list: [WMacDestination] = (d["dock"] as? [[String: Any]] ?? []).compactMap { i in
                guard let id = i["id"] as? String, WMacNavPolicy.isSafePath(id), !Self.nativeRoots.contains(id), id != "/account" else { return nil }
                return WMacDestination(id: id, label: (i["label"] as? String) ?? id, symbol: (i["symbol"] as? String) ?? "circle",
                                       group: (i["group"] as? String) ?? "", badge: (i["badge"] as? Int) ?? 0)
            }
            if list != destinations { destinations = list }
            let path = d["path"] as? String
            if path != pagePath { pagePath = path }
            if WMacPages.current === self { WijahaNative.shared.receive(data: WPageData.decode(d["data"]), path: path) }
        default: break
        }
    }

    func becameKey() {
        WMacPages.focus(self)
        webView.evaluateJavaScript("window.__nativeShell && window.__nativeShell.refresh()", completionHandler: nil)
    }

    /// Handoff: the page on screen can be continued on the iPhone (or in Safari).
    var handoffURL: URL? {
        showsPage ? KitContinuity.safeURL(webView.url, base: Self.base) : URL(string: selection.path, relativeTo: Self.base)?.absoluteURL
    }

    func continueActivity(_ activity: NSUserActivity) {
        guard let url = KitContinuity.incoming(activity, bundleID: Bundle.main.bundleIdentifier ?? "com.dralfailakawi.wijaha", base: Self.base) else { return }
        let path = url.path.isEmpty ? "/" : url.path
        if let root = WijahaScreen(rawValue: path) {
            select(root == .home ? .home : root == .projects ? .projects : root == .tools ? .tools : .practice)
        } else { openOverNative(path + (url.query.map { "?" + $0 } ?? "")) }
    }
}

// MARK: - The page script: the web's own destinations, its own actions; nothing the page does not already offer

enum WMacScript {
    static let handler = "wijahaMac"
    static let source = #"""
    (function () {
      if (window.__wijahaMacShell) return;
      window.__wijahaMacShell = true;
      // Read by the page before its first render: the Mac app is an Apple app (src/lib/appleNativeShell.ts).
      window.__wijahaAppleShell = 'macos';
      var MH = window.webkit && window.webkit.messageHandlers;
      if (!MH || !MH.wijahaMac) return;
      var root = document.documentElement;
      function post(msg) { try { MH.wijahaMac.postMessage(msg); } catch (e) {} }
      // window.print() has no public WebKit hook on the Mac: the app prints the page itself.
      window.print = function () { post({ kind: 'print' }); };
      function read() {
        var n = window.__nativeNav || {};
        var items = Array.isArray(n.items) ? n.items : [];
        return { kind: 'state',
                 dock: items.map(function (i) { return { id: String(i.id), label: String(i.label || i.id), badge: Number(i.badge) || 0,
                   symbol: String(i.symbol || 'circle'), group: String(i.group || '') }; }),
                 path: String(n.path || location.pathname), lang: String(root.lang || ''),
                 data: window.__nativeData || null };
      }
      var last = '', timer = 0;
      function send() { timer = 0; var json = JSON.stringify(read()); if (json === last) return; last = json; post(JSON.parse(json)); }
      function schedule() { if (!timer) timer = setTimeout(send, 80); }
      function act(name, arg) { var a = window.__nativeNavActions; if (a && typeof a[name] === 'function') { a[name](arg); schedule(); return true; } return false; }
      window.__nativeShell = {
        place: function () {},
        dock: function (id) { return act('open', id); },
        search: function () { return act('search'); },
        account: function () { return act('account'); },
        go: function (p) { return act('go', p); },
        submitQuery: function (q) { return act('submitQuery', q); },
        signIn: function () { return act('signIn'); },
        refresh: function () { last = ''; schedule(); }
      };
      function start() {
        // The sidebar is the app's navigation: the web's bottom bar steps aside (src/design/signature.css).
        root.setAttribute('data-native-shell', 'split');
        window.addEventListener('native-nav', schedule);
        window.addEventListener('native-data', function () { last = ''; schedule(); });
        window.addEventListener('popstate', schedule);
        schedule();
      }
      if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
    })();
    """#
}

/// Weak bridge (the content controller keeps its handlers alive). Main frame of our own site only.
final class WMacScriptHandler: NSObject, WKScriptMessageHandler {
    private weak var model: WMacWindowModel?
    init(_ model: WMacWindowModel) { self.model = model }
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              WMacNavPolicy.appHosts(base: WijahaConfig.baseURL).contains(message.frameInfo.securityOrigin.host.lowercased()) else { return }
        // Popups share this content controller: only the window's own web view speaks for the sidebar and the data.
        let body = message.body
        Task { @MainActor [weak model, weak sender = message.webView] in
            guard let model, let sender, sender === model.webView else { return }
            model.receive(message: body)
        }
    }
}

// MARK: - Navigation, downloads, panels, popups, microphone

extension WMacWindowModel: WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        let mainFrame = action.targetFrame?.isMainFrame ?? true
        switch WMacNavPolicy.decide(url: action.request.url, isMainFrame: mainFrame, base: Self.base) {
        case .allow: decisionHandler(.allow)
        case .openExternally:
            if mainFrame && WMacAuthLogic.isGoogleSignInPopup(action.request.url) { startSignIn() }
            else if let url = action.request.url { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel)
        case .cancel: decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        isLoading = true; loadError = nil
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isLoading = false
        if let q = webView.url?.query, q.contains("native_signin=failed") {
            authMessage = KitConfig.say("تعذّر إكمال تسجيل الدخول. حاول مرة أخرى.", "Sign-in could not be completed. Try again.")
        }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    private func failed(_ error: Error) {
        isLoading = false
        let ns = error as NSError
        // A cancelled load (a newer one took its place) or a link handed to a download is not a failure.
        if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { return }
        if ns.domain == "WebKitErrorDomain" && (ns.code == 102 || ns.code == 204) { return }
        loadError = KitAPI.classify(error)
    }

    // Panels: as sheets on this window.

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
        let alert = WMacPanels.alert(message, host: frame.securityOrigin.host)
        alert.addButton(withTitle: KitConfig.say("حسناً", "OK"))
        WMacPanels.run(alert, on: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        let alert = WMacPanels.alert(message, host: frame.securityOrigin.host)
        alert.addButton(withTitle: KitConfig.say("موافق", "OK"))
        alert.addButton(withTitle: KitConfig.say("إلغاء", "Cancel"))
        WMacPanels.run(alert, on: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (String?) -> Void) {
        WMacPanels.prompt(prompt, defaultText: defaultText, host: frame.securityOrigin.host, on: window, done: completionHandler)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        WMacPanels.open(parameters, on: window, done: completionHandler)
    }

    /// `window.open` / `target=_blank`: Google's sign-in goes to the system sheet; our own pages open in a real child web
    /// view in a sheet (it must use the configuration WebKit hands over); anything else opens in the default browser.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        let url = action.request.url
        let fromOurPage = action.sourceFrame.isMainFrame
            && WMacNavPolicy.appHosts(base: Self.base).contains(action.sourceFrame.securityOrigin.host.lowercased())
        guard fromOurPage else {
            // An embedded frame (a map, a video) may only hand a link to the browser, and only on a real click.
            if action.navigationType == .linkActivated, let url, url.scheme == "https" { NSWorkspace.shared.open(url) }
            return nil
        }
        if WMacAuthLogic.isGoogleSignInPopup(url) { startSignIn(); return nil }
        if let url, url.scheme != "about", WMacNavPolicy.decide(url: url, isMainFrame: true, base: Self.base) == .openExternally {
            NSWorkspace.shared.open(url); return nil
        }
        let child = WKWebView(frame: .zero, configuration: configuration)
        let p = WMacPopup(webView: child, owner: self)
        child.navigationDelegate = p
        child.uiDelegate = p
        popup = p
        return child
    }

    func webViewDidClose(_ webView: WKWebView) {}

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
        // Voice practice (/voice) listens through the microphone; the app has no camera access at all.
        decisionHandler(type == .microphone && WMacNavPolicy.mayCapture(originHost: origin.host, base: Self.base) ? .prompt : .deny)
    }

    // Downloads: a save panel opened at Downloads.

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping @MainActor (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.directoryURL = WMacPanels.downloadsFolder
        panel.canCreateDirectories = true
        let key = ObjectIdentifier(download)
        let finish: (NSApplication.ModalResponse) -> Void = { [weak self] r in
            let url = r == .OK ? panel.url : nil
            if let url { self?.downloadTargets[key] = url }
            completionHandler(url)
        }
        if let window { panel.beginSheetModal(for: window, completionHandler: finish) } else { finish(panel.runModal()) }
    }

    func download(_ download: WKDownload, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, decisionHandler: @escaping @MainActor (WKDownload.RedirectPolicy) -> Void) {
        decisionHandler(request.url?.scheme == "https" ? .allow : .cancel)
    }

    func downloadDidFinish(_ download: WKDownload) {
        lastDownload = downloadTargets.removeValue(forKey: ObjectIdentifier(download))
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadTargets.removeValue(forKey: ObjectIdentifier(download))
        authMessage = KitConfig.say("تعذّر تنزيل الملف.", "The file could not be downloaded.")
    }
}

@MainActor
enum WMacPanels {
    static func alert(_ text: String, host: String) -> NSAlert {
        let a = NSAlert()
        a.messageText = host.isEmpty ? (KitConfig.english ? "WIJAHA" : "وجاهة") : host
        a.informativeText = text
        return a
    }

    static func run(_ alert: NSAlert, on window: NSWindow?, done: @escaping @MainActor (NSApplication.ModalResponse) -> Void) {
        if let window { alert.beginSheetModal(for: window) { r in MainActor.assumeIsolated { done(r) } } }
        else { done(alert.runModal()) }
    }

    static func prompt(_ text: String, defaultText: String?, host: String, on window: NSWindow?, done: @escaping @MainActor (String?) -> Void) {
        let alert = alert(text, host: host)
        let field = NSTextField(string: defaultText ?? "")
        field.frame = NSRect(x: 0, y: 0, width: 280, height: 24)
        alert.accessoryView = field
        alert.addButton(withTitle: KitConfig.say("موافق", "OK"))
        alert.addButton(withTitle: KitConfig.say("إلغاء", "Cancel"))
        alert.window.initialFirstResponder = field
        run(alert, on: window) { done($0 == .alertFirstButtonReturn ? field.stringValue : nil) }
    }

    static func open(_ parameters: WKOpenPanelParameters, on window: NSWindow?, done: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = true
        panel.prompt = KitConfig.say("اختر", "Choose")
        if let window { panel.beginSheetModal(for: window) { r in MainActor.assumeIsolated { done(r == .OK ? panel.urls : nil) } } }
        else { done(panel.runModal() == .OK ? panel.urls : nil) }
    }

    /// The person's own Downloads folder (the sandbox's home is the container; the save panel can reach the real one).
    static var downloadsFolder: URL? {
        guard let pw = getpwuid(getuid()), let dir = pw.pointee.pw_dir else { return nil }
        return URL(fileURLWithPath: String(cString: dir)).appendingPathComponent("Downloads", isDirectory: true)
    }
}

// MARK: - A popup the page opened (window.open on our own site): a real child web view in a sheet

@MainActor
final class WMacPopup: NSObject, ObservableObject, Identifiable, WKNavigationDelegate, WKUIDelegate {
    let id = UUID()
    let webView: WKWebView
    @Published var title = ""
    private weak var owner: WMacWindowModel?
    private var titleObservation: NSKeyValueObservation?

    init(webView: WKWebView, owner: WMacWindowModel) {
        self.webView = webView
        self.owner = owner
        super.init()
        titleObservation = webView.observe(\.title, options: [.new]) { [weak self] wv, _ in Task { @MainActor in self?.title = wv.title ?? "" } }
    }

    func close() { owner?.popup = nil }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        let url = action.request.url
        if WMacAuthLogic.isGoogleSignInPopup(url) { decisionHandler(.cancel); close(); owner?.startSignIn(); return }
        switch WMacNavPolicy.decide(url: url, isMainFrame: action.targetFrame?.isMainFrame ?? true, base: WMacWindowModel.base) {
        case .allow: decisionHandler(.allow)
        case .openExternally:
            if let url { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel)
            if webView.url == nil || webView.url?.absoluteString == "about:blank" { close() }
        case .cancel: decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = owner }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = owner }
    func webViewDidClose(_ webView: WKWebView) { close() }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { webView.load(URLRequest(url: url)) }
        return nil
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
        let alert = WMacPanels.alert(message, host: frame.securityOrigin.host)
        alert.addButton(withTitle: KitConfig.say("حسناً", "OK"))
        WMacPanels.run(alert, on: webView.window) { _ in completionHandler() }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        let alert = WMacPanels.alert(message, host: frame.securityOrigin.host)
        alert.addButton(withTitle: KitConfig.say("موافق", "OK"))
        alert.addButton(withTitle: KitConfig.say("إلغاء", "Cancel"))
        WMacPanels.run(alert, on: webView.window) { completionHandler($0 == .alertFirstButtonReturn) }
    }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (String?) -> Void) {
        WMacPanels.prompt(prompt, defaultText: defaultText, host: frame.securityOrigin.host, on: webView.window, done: completionHandler)
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        WMacPanels.open(parameters, on: webView.window, done: completionHandler)
    }
}
