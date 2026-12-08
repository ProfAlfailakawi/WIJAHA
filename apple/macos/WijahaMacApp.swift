import AppKit
import SwiftUI
import WebKit

enum WMacSection: String, CaseIterable, Identifiable {
    case home = "الرئيسية", studio = "الاستوديو", practice = "التدريب", projects = "مشاريعي", website = "الموقع"
    var id: String { rawValue }
    var symbol: String {
        switch self {
        case .home: "house"
        case .studio: "square.grid.2x2"
        case .practice: "rosette"
        case .projects: "folder"
        case .website: "globe"
        }
    }
}

struct WMacProject: Decodable, Identifiable, Hashable {
    let id: String
    let title: String
}

private struct WMacSnapshot: Decodable {
    let v: Int
    let account: String?
    let authenticated: Bool
    let locale: String
    let recentProjects: [WMacProject]
}

@MainActor
final class WMacModel: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    static let home = URL(string: "https://wijaha.web.app")!
    @Published var section: WMacSection = .home
    @Published private(set) var isLoading = true
    @Published private(set) var connectionFailed = false
    @Published private(set) var signedIn = false
    @Published private(set) var projects: [WMacProject] = []
    @Published private(set) var canGoBack = false
    @Published private(set) var canGoForward = false
    let webView: WKWebView

    override init() {
        let config = WKWebViewConfiguration()
        #if DEBUG
        config.websiteDataStore = .nonPersistent()
        #else
        config.websiteDataStore = .default()
        #endif
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.load(URLRequest(url: Self.home))
    }

    func select(_ next: WMacSection) {
        section = next
        Task { await readPageData() }
    }

    func open(_ path: String) {
        let fixed: Set<String> = ["/", "/tools", "/practice", "/projects", "/seating", "/visuals", "/showcase", "/posture", "/live", "/voice", "/photo-check", "/event", "/org-protocol", "/occasions", "/learn", "/check", "/review"]
        let projectPath = path.range(of: #"^/projects/[A-Za-z0-9_-]{1,120}$"#, options: .regularExpression) != nil
        guard fixed.contains(path) || projectPath,
              let url = URL(string: path, relativeTo: Self.home)?.absoluteURL else { return }
        section = .website
        webView.load(URLRequest(url: url))
    }

    func refresh() {
        if section == .website { webView.reload() }
        else { Task { await readPageData() } }
    }

    func continueActivity(_ activity: NSUserActivity) {
        guard activity.activityType == "com.dralfailakawi.wijaha.browsing",
              let url = activity.webpageURL,
              url.scheme == "https", url.host == Self.home.host,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              ["/", "/tools", "/practice", "/projects"].contains(url.path) else { return }
        section = .website
        webView.load(URLRequest(url: url))
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        isLoading = true; connectionFailed = false
        signedIn = false; projects = []
        updateHistory()
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isLoading = false; connectionFailed = false; updateHistory()
        Task { await readPageData() }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        isLoading = false; connectionFailed = true; updateHistory()
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        isLoading = false; connectionFailed = true; updateHistory()
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        let host = url.host?.lowercased() ?? ""
        let inApp = host == "wijaha.web.app" || host == "wijaha.firebaseapp.com"
        if url.scheme == "https" && inApp {
            if action.targetFrame == nil { webView.load(action.request); decisionHandler(.cancel) }
            else { decisionHandler(.allow) }
        } else {
            if url.scheme == "https" || url.scheme == "mailto" { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel)
        }
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }

    private func updateHistory() {
        canGoBack = webView.canGoBack
        canGoForward = webView.canGoForward
    }

    private func readPageData() async {
        let script = "return window.__nativeData || null;"
        for attempt in 0..<8 {
            if Task.isCancelled { return }
            if let value = try? await webView.callAsyncJavaScript(script, arguments: [:], in: nil, contentWorld: .page),
               let object = value as? [String: Any],
               let data = try? JSONSerialization.data(withJSONObject: object),
               let result = try? JSONDecoder().decode(WMacSnapshot.self, from: data), result.v == 1 {
                signedIn = result.authenticated && result.account != nil
                projects = signedIn ? result.recentProjects : []
                return
            }
            if attempt < 7 { try? await Task.sleep(nanoseconds: 500_000_000) }
        }
        signedIn = false
        projects = []
    }
}

@main
struct WijahaMacApp: App {
    @StateObject private var model = WMacModel()
    var body: some Scene {
        WindowGroup {
            WMacWindow(model: model)
                .frame(minWidth: 960, minHeight: 640)
                .onContinueUserActivity("com.dralfailakawi.wijaha.browsing") { model.continueActivity($0) }
        }
        .defaultSize(width: 1320, height: 860)
        .commands {
            CommandMenu("التنقّل") {
                Button("الرئيسية") { model.select(.home) }.keyboardShortcut("1", modifiers: .command)
                Button("الاستوديو") { model.select(.studio) }.keyboardShortcut("2", modifiers: .command)
                Button("التدريب") { model.select(.practice) }.keyboardShortcut("3", modifiers: .command)
                Button("مشاريعي") { model.select(.projects) }.keyboardShortcut("4", modifiers: .command)
                Button("الموقع") { model.select(.website) }.keyboardShortcut("5", modifiers: .command)
                Divider()
                Button("تحديث") { model.refresh() }.keyboardShortcut("r", modifiers: .command)
            }
        }
    }
}

private struct WMacWindow: View {
    @ObservedObject var model: WMacModel
    private let navy = Color(red: 0.06, green: 0.11, blue: 0.20)
    private let gold = Color(red: 0.79, green: 0.65, blue: 0.42)
    var body: some View {
        NavigationSplitView {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 10) {
                    Image(systemName: "star.square.on.square")
                        .font(.title2).foregroundStyle(gold)
                        .frame(width: 42, height: 42)
                        .background(gold.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                    VStack(alignment: .leading, spacing: 2) {
                        Text("وجاهة").font(.title3.bold())
                        Text("المراسم والإتيكيت").font(.caption).foregroundStyle(.secondary)
                    }
                }
                .padding(.horizontal, 14).padding(.top, 23)
                List(selection: Binding(get: { model.section }, set: { model.select($0) })) {
                    Section("مساحتك") {
                        ForEach(WMacSection.allCases) { section in
                            Label(section.rawValue, systemImage: section.symbol).tag(section)
                        }
                    }
                }
                .listStyle(.sidebar)
            }
            .navigationSplitViewColumnWidth(min: 220, ideal: 260)
        } detail: {
            Group {
                if model.section == .website {
                    ZStack {
                        WMacWebView(webView: model.webView)
                        if model.connectionFailed {
                            ContentUnavailableView("تعذّر الاتصال", systemImage: "wifi.exclamationmark", description: Text("تحقق من اتصال الإنترنت ثم أعد المحاولة."))
                        }
                    }
                } else {
                    WMacStudio(model: model)
                }
            }
            .toolbar {
                ToolbarItemGroup {
                    if model.isLoading { ProgressView().controlSize(.small) }
                    if model.section == .website {
                        Button { if model.canGoBack { model.webView.goBack() } } label: { Image(systemName: "chevron.right") }
                            .disabled(!model.canGoBack).help("السابق")
                        Button { if model.canGoForward { model.webView.goForward() } } label: { Image(systemName: "chevron.left") }
                            .disabled(!model.canGoForward).help("التالي")
                    }
                    Button(action: model.refresh) { Image(systemName: "arrow.clockwise") }.help("تحديث")
                }
            }
        }
        .tint(gold)
        .environment(\.layoutDirection, .rightToLeft)
    }
}

private struct WMacWebView: NSViewRepresentable {
    let webView: WKWebView
    func makeNSView(context: Context) -> WKWebView { webView }
    func updateNSView(_ nsView: WKWebView, context: Context) {}
}
