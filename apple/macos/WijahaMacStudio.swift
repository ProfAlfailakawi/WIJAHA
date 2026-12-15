import AppKit
import SwiftUI
import WebKit

// MARK: - The window

struct WMacWindow: View {
    @StateObject private var model = WMacWindowModel()
    @ObservedObject private var native = WijahaNative.shared
    @SceneStorage("wijaha.section") private var stored = "home"
    @AppStorage(WMacAppearance.key) private var theme = KitThemeMode.auto.rawValue

    private var ar: Bool { native.arabic }

    var body: some View {
        NavigationSplitView {
            WMacSidebar(model: model)
                .navigationSplitViewColumnWidth(min: 230, ideal: 270, max: 340)
        } detail: {
            WMacDetail(model: model)
        }
        .toolbar { WMacToolbar(model: model, arabic: ar) }
        .navigationTitle(title)
        .environmentObject(model.actions)
        .environment(\.layoutDirection, ar ? .rightToLeft : .leftToRight)
        .environment(\.locale, KitConfig.locale(english: !ar))
        .tint(KitTheme.accent)
        .focusedSceneObject(model)
        .background(WMacWindowReader(model: model))
        .onAppear {
            WMacAppearance.apply(theme)
            model.start(restoring: stored)
        }
        .onChange(of: model.selection) { _, s in stored = s.storage }
        .onChange(of: native.account) { _, _ in WMacResultsStore.shared.reload() }
        .sheet(item: $model.popup) { WMacPopupSheet(popup: $0, arabic: ar) }
        .alert(model.authMessage ?? "", isPresented: Binding(get: { model.authMessage != nil }, set: { if !$0 { model.authMessage = nil } })) {
            Button(ar ? "حسناً" : "OK", role: .cancel) {}
        }
        .userActivity(KitContinuity.activityType(bundleID: Bundle.main.bundleIdentifier ?? "com.dralfailakawi.wijaha"), isActive: model.handoffURL != nil) { a in
            a.title = title
            a.webpageURL = model.handoffURL
            a.isEligibleForHandoff = true
            a.isEligibleForSearch = false
            a.isEligibleForPublicIndexing = false
        }
        .onContinueUserActivity(KitContinuity.activityType(bundleID: Bundle.main.bundleIdentifier ?? "com.dralfailakawi.wijaha")) { model.continueActivity($0) }
    }

    private var title: String {
        if model.showsPage, !model.pageTitle.isEmpty { return model.pageTitle }
        return WMacSidebar.label(for: model.selection, destinations: model.destinations, arabic: ar)
    }
}

/// Hands the window to the model (sheets, the sign-in anchor) and says when it comes to the front.
private struct WMacWindowReader: NSViewRepresentable {
    let model: WMacWindowModel
    func makeNSView(context: Context) -> NSView { Probe(model: model) }
    func updateNSView(_ nsView: NSView, context: Context) {}

    final class Probe: NSView {
        let model: WMacWindowModel
        private var token: NSObjectProtocol?
        init(model: WMacWindowModel) { self.model = model; super.init(frame: .zero) }
        required init?(coder: NSCoder) { nil }
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            if let token { NotificationCenter.default.removeObserver(token) }
            guard let window else { return }
            model.window = window
            window.tabbingMode = .preferred
            token = NotificationCenter.default.addObserver(forName: NSWindow.didBecomeKeyNotification, object: window, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.model.becameKey() }
            }
            if window.isKeyWindow { model.becameKey() }
        }
    }
}

// MARK: - Sidebar

struct WMacSidebar: View {
    @ObservedObject var model: WMacWindowModel
    @ObservedObject private var native = WijahaNative.shared
    @AppStorage("wijaha.mac.toolsExpanded") private var toolsExpanded = true
    private var ar: Bool { native.arabic }

    var body: some View {
        List(selection: Binding<WMacSection?>(get: { model.selection }, set: { if let s = $0 { model.select(s) } })) {
            Section(ar ? "الاستوديو" : "Studio") {
                row(.home, symbol: "magnifyingglass")
                row(.practice, symbol: "theatermasks")
                row(.results, symbol: "chart.bar.doc.horizontal")
                row(.projects, symbol: "folder")
            }
            Section(isExpanded: $toolsExpanded) {
                row(.tools, symbol: "square.grid.2x2")
                ForEach(WTools.all) { t in row(.tool(t.path), symbol: t.symbol) }
            } header: { Text(ar ? "الأدوات" : "Tools") }
            ForEach(groups, id: \.title) { g in
                Section(g.title.isEmpty ? (ar ? "من الموقع" : "From the site") : g.title) {
                    ForEach(g.items) { d in
                        Label(d.label, systemImage: d.symbol)
                            .badge(d.badge)
                            .tag(WMacSection.web(d.id))
                    }
                }
            }
        }
        .listStyle(.sidebar)
        .safeAreaInset(edge: .top, spacing: 0) { brand }
        .safeAreaInset(edge: .bottom, spacing: 0) { account }
    }

    private var groups: [(title: String, items: [WMacDestination])] {
        var out: [(title: String, items: [WMacDestination])] = []
        for d in model.destinations {
            if let i = out.firstIndex(where: { $0.title == d.group }) { out[i].items.append(d) } else { out.append((d.group, [d])) }
        }
        return out
    }

    private func row(_ s: WMacSection, symbol: String) -> some View {
        Label(Self.label(for: s, destinations: [], arabic: ar), systemImage: symbol).tag(s)
    }

    static func label(for s: WMacSection, destinations: [WMacDestination], arabic ar: Bool) -> String {
        switch s {
        case .home: return ar ? "الرئيسية" : "Home"
        case .practice: return ar ? "المحاكاة" : "Practice"
        case .results: return ar ? "نتائجي" : "My results"
        case .projects: return ar ? "مشاريعي" : "My projects"
        case .tools: return ar ? "كل الأدوات" : "All tools"
        case .tool(let p): return WTools.all.first { $0.path == p }?.title(arabic: ar) ?? p
        case .web(let id): return destinations.first { $0.id == id }?.label ?? (ar ? "وجاهة" : "WIJAHA")
        case .account: return ar ? "الحساب والإعدادات" : "Account & settings"
        }
    }

    private var brand: some View {
        HStack(spacing: 12) {
            Image(nsImage: NSApp.applicationIconImage)
                .resizable().frame(width: 38, height: 38)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(ar ? "وجاهة" : "WIJAHA").font(WMacStyle.pageTitle(20)).foregroundStyle(KitTheme.textPrimary)
                Text(ar ? "استوديو الحضور والمراسم" : "Presence & protocol studio")
                    .font(.caption).foregroundStyle(WMacStyle.goldInk)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16).padding(.top, 10).padding(.bottom, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(WMacStyle.gold.opacity(0.35)).frame(height: 0.5).padding(.horizontal, 16) }
        .accessibilityElement(children: .combine)
    }

    private var account: some View {
        VStack(alignment: .leading, spacing: 8) {
            Divider()
            if native.isSignedIn {
                Button { model.select(.account) } label: {
                    Label(ar ? "الحساب والإعدادات" : "Account & settings", systemImage: "person.crop.circle")
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .buttonStyle(.plain)
                .foregroundStyle(model.selection == .account ? WMacStyle.goldInk : KitTheme.textPrimary)
            } else if native.settled {
                Button { model.startSignIn() } label: {
                    HStack(spacing: 8) {
                        if model.signingIn { ProgressView().controlSize(.small) } else { Image(systemName: "person.crop.circle.badge.plus") }
                        Text(ar ? "الدخول بحساب Google" : "Sign in with Google")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(WijahaTheme.primary)
                .controlSize(.large)
                .disabled(model.signingIn)
                Button(ar ? "طرق دخول أخرى (رمز البريد)" : "Other ways (email code)") {
                    native.signIn(); model.revealPage()
                }
                .buttonStyle(.link)
                .font(.caption)
            }
        }
        .padding(.horizontal, 14).padding(.bottom, 12)
        .background(.bar)
    }
}

// MARK: - Detail: the native screen, with the one web view kept underneath (it carries the session)

struct WMacDetail: View {
    @ObservedObject var model: WMacWindowModel
    @ObservedObject private var native = WijahaNative.shared
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            WMacPageView(model: model)
                .opacity(model.showsPage ? 1 : 0)
                .allowsHitTesting(model.showsPage)
                .accessibilityHidden(!model.showsPage)
            if !model.showsPage {
                nativeScreen
                    .background(KitBackdrop().ignoresSafeArea())
                    .transition(KitMotion.page(reduce: reduceMotion))
            }
        }
        .animation(KitMotion.animation(KitMotion.pageAnimation, reduce: reduceMotion), value: model.showsPage)
        .animation(KitMotion.animation(KitMotion.pageAnimation, reduce: reduceMotion), value: model.selection)
    }

    @ViewBuilder
    private var nativeScreen: some View {
        switch model.selection {
        case .home: WijahaHomeScreen().id("home")
        case .practice: WijahaPracticeScreen().id("practice")
        case .results: WMacResultsView(model: model).id("results")
        case .projects: WMacProjectsView(model: model).id("projects")
        case .tools: WMacToolsGallery(model: model).id("tools")
        default: EmptyView()
        }
    }
}

// MARK: - The page

struct WMacPageView: View {
    @ObservedObject var model: WMacWindowModel
    @ObservedObject private var native = WijahaNative.shared
    private var ar: Bool { native.arabic }

    var body: some View {
        ZStack(alignment: .top) {
            WMacWebView(webView: model.webView)
            if let error = model.loadError {
                KitErrorView(error: error, retry: model.reload)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(KitBackdrop())
            }
            if model.isLoading {
                // The web's progress: a gold hairline (DESIGN.md: gold is for lines, never surfaces).
                GeometryReader { g in
                    Rectangle().fill(WMacStyle.gold).frame(width: max(24, g.size.width * model.progress), height: 2)
                        .animation(.easeOut(duration: 0.25), value: model.progress)
                }
                .frame(height: 2)
                .accessibilityHidden(true)
            }
            if model.findVisible { WMacFindBar(model: model, arabic: ar).padding(.top, 10) }
        }
        .overlay(alignment: .bottom) {
            if let file = model.lastDownload {
                HStack(spacing: 10) {
                    Image(systemName: "arrow.down.circle.fill").foregroundStyle(KitTheme.success)
                    Text(file.lastPathComponent).lineLimit(1)
                    Button(ar ? "إظهار في Finder" : "Show in Finder") { NSWorkspace.shared.activateFileViewerSelecting([file]) }
                    Button { model.lastDownload = nil } label: { Image(systemName: "xmark") }.buttonStyle(.borderless)
                        .accessibilityLabel(ar ? "إغلاق" : "Close")
                }
                .font(.callout)
                .padding(.horizontal, 14).padding(.vertical, 9)
                .background(.regularMaterial, in: Capsule())
                .overlay(Capsule().strokeBorder(KitTheme.separator, lineWidth: 0.5))
                .padding(16)
                .transition(.opacity)
            }
        }
    }
}

struct WMacWebView: NSViewRepresentable {
    let webView: WKWebView
    func makeNSView(context: Context) -> WKWebView { webView }
    func updateNSView(_ nsView: WKWebView, context: Context) {}
}

/// ⌘F on a page: WebKit's own find, highlighted in the page.
private struct WMacFindBar: View {
    @ObservedObject var model: WMacWindowModel
    let arabic: Bool
    @State private var text = ""
    @State private var notFound = false
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(KitTheme.textSecondary)
            TextField(arabic ? "ابحث في الصفحة" : "Find in page", text: $text)
                .textFieldStyle(.plain).frame(width: 220).focused($focused)
                .onSubmit { find(backwards: false) }
            if notFound { Text(arabic ? "لا نتائج" : "No matches").font(.caption).foregroundStyle(KitTheme.danger) }
            Button { find(backwards: true) } label: { Image(systemName: "chevron.up") }.accessibilityLabel(arabic ? "السابق" : "Previous")
            Button { find(backwards: false) } label: { Image(systemName: "chevron.down") }.accessibilityLabel(arabic ? "التالي" : "Next")
            Button(arabic ? "تم" : "Done") { model.findVisible = false }.keyboardShortcut(.cancelAction)
        }
        .buttonStyle(.borderless)
        .padding(.horizontal, 12).padding(.vertical, 8)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(WMacStyle.gold.opacity(0.6), lineWidth: 1))
        .shadow(color: .black.opacity(0.12), radius: 12, y: 4)
        .onAppear { focused = true }
    }

    private func find(backwards: Bool) {
        guard !text.isEmpty else { return }
        let c = WKFindConfiguration()
        c.backwards = backwards
        c.wraps = true
        c.caseSensitive = false
        model.webView.find(text, configuration: c) { result in notFound = !result.matchFound }
    }
}

// MARK: - Toolbar

struct WMacToolbar: ToolbarContent {
    @ObservedObject var model: WMacWindowModel
    let arabic: Bool

    var body: some ToolbarContent {
        ToolbarItemGroup(placement: .navigation) {
            if model.showsPage {
                Button(action: model.goBack) { Image(systemName: arabic ? "chevron.right" : "chevron.left") }
                    .disabled(!model.canGoBack).help(arabic ? "السابق" : "Back")
                Button(action: model.goForward) { Image(systemName: arabic ? "chevron.left" : "chevron.right") }
                    .disabled(!model.canGoForward).help(arabic ? "التالي" : "Forward")
            }
        }
        ToolbarItemGroup(placement: .primaryAction) {
            if model.pageOverNative {
                Button(action: model.backToNative) {
                    Label(arabic ? "الشاشة الأصلية" : "Native screen", systemImage: "rectangle.on.rectangle.angled")
                }
                .help(arabic ? "العودة إلى شاشة التطبيق" : "Back to the app screen")
            }
            if !model.showsPage || model.loadError == nil {
                Button(action: model.reload) {
                    if model.isLoading && model.showsPage { ProgressView().controlSize(.small) } else { Image(systemName: "arrow.clockwise") }
                }
                .help(arabic ? "تحديث (⌘R)" : "Refresh (⌘R)")
            }
            if model.showsPage, let url = model.webView.url, url.scheme == "https" {
                ShareLink(item: url) { Image(systemName: "square.and.arrow.up") }.help(arabic ? "مشاركة" : "Share")
            }
        }
    }
}

// MARK: - Popup sheet

private struct WMacPopupSheet: View {
    @ObservedObject var popup: WMacPopup
    let arabic: Bool
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(popup.title.isEmpty ? (arabic ? "وجاهة" : "WIJAHA") : popup.title).font(.headline).lineLimit(1)
                Spacer()
                Button(arabic ? "إغلاق" : "Close") { popup.close() }.keyboardShortcut(.cancelAction)
            }
            .padding(12)
            Divider()
            WMacWebView(webView: popup.webView)
        }
        .frame(minWidth: 760, idealWidth: 900, minHeight: 560, idealHeight: 700)
    }
}

// MARK: - Search in a native list (⌘F focuses it on macOS 15)

private struct WMacSearch: ViewModifier {
    @Binding var text: String
    let prompt: String
    let request: Int
    func body(content: Content) -> some View {
        if #available(macOS 15.0, *) { Focused(content: content, text: $text, prompt: prompt, request: request) }
        else { content.searchable(text: $text, placement: .toolbar, prompt: prompt) }
    }

    @available(macOS 15.0, *)
    private struct Focused<C: View>: View {
        let content: C
        @Binding var text: String
        let prompt: String
        let request: Int
        @FocusState private var focused: Bool
        var body: some View {
            content.searchable(text: $text, placement: .toolbar, prompt: prompt)
                .searchFocused($focused)
                .onChange(of: request) { _, _ in focused = true }
        }
    }
}
extension View {
    func wmacSearchable(_ text: Binding<String>, prompt: String, request: Int) -> some View {
        modifier(WMacSearch(text: text, prompt: prompt, request: request))
    }
}

/// The page-like header of a native Mac screen: eyebrow, serif title, the 44×2 gold rule, one line of purpose.
struct WMacHeader: View {
    let eyebrow: String
    let title: String
    let subtitle: String
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(eyebrow).font(WMacStyle.eyebrow).foregroundStyle(WMacStyle.goldInk)
            Text(title).font(WMacStyle.pageTitle()).foregroundStyle(KitTheme.textPrimary).accessibilityAddTraits(.isHeader)
            WMacTitleRule()
            Text(subtitle).font(.title3).foregroundStyle(KitTheme.textSecondary).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Tools (the iOS screens' list: WTools.all)

struct WMacToolsGallery: View {
    @ObservedObject var model: WMacWindowModel
    @ObservedObject private var native = WijahaNative.shared
    @State private var query = ""
    private var ar: Bool { native.arabic }

    private var shown: [WTool] {
        let q = query.trimmingCharacters(in: .whitespaces).folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
        guard !q.isEmpty else { return WTools.all }
        return WTools.all.filter { t in
            let text = (t.ar + " " + t.en + " " + (WMacToolInfo.detail[t.path]?.0 ?? "") + " " + (WMacToolInfo.detail[t.path]?.1 ?? ""))
                .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
            return text.contains(q)
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                WMacHeader(eyebrow: ar ? "وجاهة · الأدوات" : "WIJAHA · Tools", title: ar ? "أدوات الحضور والمراسم" : "Presence & protocol tools",
                           subtitle: ar ? "كل أداة تعمل داخل النافذة نفسها، بحسابك نفسه." : "Every tool runs in this window, with your own account.")
                if shown.isEmpty {
                    KitEmptyView(symbol: "magnifyingglass", title: ar ? "لا أداة تطابق البحث." : "No tool matches the search.")
                        .frame(maxWidth: .infinity, minHeight: 240)
                } else {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 250, maximum: 360), spacing: 18)], alignment: .leading, spacing: 18) {
                        ForEach(shown) { tool in card(tool) }
                    }
                }
            }
            .padding(36)
            .frame(maxWidth: 1240)
            .frame(maxWidth: .infinity)
        }
        .wmacSearchable($query, prompt: ar ? "ابحث في الأدوات" : "Search tools", request: model.searchFocusRequest)
    }

    private func card(_ tool: WTool) -> some View {
        Button { model.select(.tool(tool.path)) } label: {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top) {
                    Image(systemName: tool.symbol).font(.system(size: 22, weight: .medium)).foregroundStyle(WMacStyle.goldInk)
                        .frame(width: 48, height: 48)
                        .background(WMacStyle.gold.opacity(0.12), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    Spacer()
                    if WMacToolInfo.usesMicrophone.contains(tool.path) {
                        KitChip(text: ar ? "يستخدم الميكروفون" : "Uses the microphone", tint: KitTheme.textSecondary)
                    }
                }
                Text(tool.title(arabic: ar)).font(.system(size: 19, weight: .semibold, design: .serif)).foregroundStyle(KitTheme.textPrimary)
                if let d = WMacToolInfo.detail[tool.path] {
                    Text(ar ? d.0 : d.1).font(.callout).foregroundStyle(KitTheme.textSecondary).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, minHeight: 170, alignment: .topLeading)
            .kitCard(padding: 20)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .wmacHoverCard()
        .accessibilityHint(ar ? "يفتح الأداة" : "Opens the tool")
    }
}

enum WMacToolInfo {
    static let usesMicrophone: Set<String> = ["/voice"]
    static let detail: [String: (String, String)] = [
        "/seating": ("خطط توزيع الضيوف والمقاعد حسب الأسبقية.", "Plan guests and seats by precedence."),
        "/visuals": ("مخططات المراسم والخرائط والبطاقات المرئية.", "Protocol diagrams, maps and visual cards."),
        "/showcase": ("معرض ثلاثي الأبعاد لتفاصيل المناسبة.", "A 3D showcase of the occasion's details."),
        "/posture": ("الوقفة والمصافحة والجلوس الصحيح.", "Stance, handshake and seated posture."),
        "/live": ("خطوات البروتوكول أثناء الحدث لحظة بلحظة.", "Protocol steps during the event, moment by moment."),
        "/voice": ("حاور ضيفاً افتراضياً بصوتك وتدرّب على الردّ.", "Talk with a virtual guest and practise your replies."),
        "/photo-check": ("راجع صورتك المهنية قبل نشرها.", "Review your professional photo before you share it."),
        "/event": ("ملف الفعالية: البرنامج والمهام في مكان واحد.", "The event file: programme and tasks in one place."),
        "/org-protocol": ("دليل البروتوكول الخاص بمؤسستك.", "Your organization's protocol manual."),
        "/occasions": ("ما يناسب كل مناسبة وسياق.", "What suits each occasion and context."),
        "/learn": ("وحدات تعلّم قصيرة في الإتيكيت والمراسم.", "Short lessons in etiquette and protocol."),
        "/check": ("افحص جاهزية خطتك قبل الموعد.", "Check your plan is ready before the day."),
        "/review": ("تابع مراجعة الخبير لطلبك.", "Follow the expert review of your request."),
    ]
}

// MARK: - Projects (GET /api/projects, DELETE /api/projects/:id — the iOS screen's model)

struct WMacProjectsView: View {
    @ObservedObject var model: WMacWindowModel
    @ObservedObject private var native = WijahaNative.shared
    @StateObject private var projects = WijahaProjectsModel()
    @State private var query = ""
    @State private var selection = Set<String>()
    @State private var pendingDelete: WProject?
    @State private var sort = [KeyPathComparator(\WMacProjectRow.updated, order: .reverse)]
    private var ar: Bool { native.arabic }

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            WMacHeader(eyebrow: ar ? "وجاهة · مشاريعي" : "WIJAHA · Projects", title: ar ? "مشاريعي المحفوظة" : "My saved projects",
                       subtitle: ar ? "خططك ومناسباتك المحفوظة في حسابك. انقر نقراً مزدوجاً لفتح مشروع." : "Your saved plans and occasions. Double-click to open a project.")
                .padding([.horizontal, .top], 36)
            content.frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .wmacSearchable($query, prompt: ar ? "ابحث في مشاريعك…" : "Search your projects…", request: model.searchFocusRequest)
        .task(id: native.account) { await projects.load() }
        .onAppear { Task { await projects.load(force: true) } }
        .onReceive(NotificationCenter.default.publisher(for: .wijahaReturnedFromPage)) { _ in Task { await projects.load(force: true) } }
        .confirmationDialog(ar ? "حذف المشروع" : "Delete project", isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }),
                            titleVisibility: .visible, presenting: pendingDelete) { p in
            Button(ar ? "حذف المشروع" : "Delete project", role: .destructive) { Task { await projects.delete(p) } }
            Button(ar ? "إلغاء" : "Cancel", role: .cancel) {}
        } message: { p in
            Text(ar ? "هل تريد نقل «\(p.title)» إلى المحذوفات وإيقاف روابط مشاركته فوراً؟" : "Move “\(p.title)” to deleted items and stop its share links right away?")
        }
    }

    @ViewBuilder
    private var content: some View {
        if !native.settled {
            KitSkeletonList(rows: 5).padding(.horizontal, 36)
        } else if !native.isSignedIn {
            WijahaSignInPrompt(arabic: ar) { model.startSignIn() }
        } else {
            KitResourceView(resource: projects.resource, retry: { Task { await projects.load(force: true) } }) { list in
                table(list.projects)
            }
        }
    }

    @ViewBuilder
    private func table(_ all: [WProject]) -> some View {
        let rows = WProjects.filter(all, query: query).map { WMacProjectRow(project: $0, arabic: ar) }.sorted(using: sort)
        VStack(spacing: 10) {
            if let failure = projects.failure { WijahaBanner(message: failure).padding(.horizontal, 36) }
            if all.isEmpty {
                KitEmptyView(symbol: "folder", title: ar ? "لا مشاريع بعد. ابدأ بسؤال من الصفحة الرئيسية." : "No projects yet. Start with a question on the home page.",
                             actionTitle: ar ? "ابدأ من الصفحة الرئيسية" : "Start from the home page") { model.select(.home) }
            } else if rows.isEmpty {
                KitEmptyView(symbol: "magnifyingglass", title: ar ? "لا نتائج لهذا البحث." : "No results for this search.")
            } else {
                Table(rows, selection: $selection, sortOrder: $sort) {
                    TableColumn(ar ? "المشروع" : "Project", value: \.title) { r in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(r.title).fontWeight(.semibold).lineLimit(1)
                            if !r.intent.isEmpty { Text(r.intent).font(.caption).foregroundStyle(WMacStyle.goldInk).lineLimit(1) }
                        }
                        .padding(.vertical, 4)
                        .opacity(projects.deleting.contains(r.id) ? 0.4 : 1)
                    }
                    TableColumn(ar ? "آخر تعديل" : "Last updated", value: \.updated) { r in
                        Text(r.dateText).monospacedDigit().foregroundStyle(KitTheme.textSecondary)
                    }
                    .width(min: 120, ideal: 160, max: 220)
                }
                .contextMenu(forSelectionType: String.self) { ids in
                    if let id = ids.first, let p = all.first(where: { $0.id == id }) {
                        Button(ar ? "افتح" : "Open") { open(p) }
                        Divider()
                        Button(ar ? "حذف المشروع…" : "Delete project…", role: .destructive) { pendingDelete = p }
                    }
                } primaryAction: { ids in
                    if let id = ids.first, let p = all.first(where: { $0.id == id }) { open(p) }
                }
                .onDeleteCommand { if let id = selection.first, let p = all.first(where: { $0.id == id }) { pendingDelete = p } }
                .scrollContentBackground(.hidden)
                .padding(.horizontal, 28).padding(.bottom, 20)
            }
        }
    }

    private func open(_ p: WProject) {
        model.openOverNative("/projects/" + (p.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? p.id))
    }
}

struct WMacProjectRow: Identifiable {
    let id: String
    let title: String
    let intent: String
    let updated: Date
    let dateText: String
    init(project p: WProject, arabic: Bool) {
        id = p.id; title = p.title; intent = p.intent ?? ""
        updated = WProjects.parse(p.updatedAt) ?? .distantPast
        dateText = WProjects.dateText(p.updatedAt, arabic: arabic) ?? "—"
    }
}

// MARK: - Results (the reports this Mac has shown; each read again from the server)

struct WMacResultsView: View {
    @ObservedObject var model: WMacWindowModel
    @ObservedObject private var native = WijahaNative.shared
    @ObservedObject private var store = WMacResultsStore.shared
    @State private var path: [String] = []
    @State private var query = ""
    private var ar: Bool { native.arabic }

    private var shown: [WMacResult] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty ? store.items : store.items.filter { ($0.titleAr + " " + $0.titleEn).lowercased().contains(q) }
    }

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(alignment: .leading, spacing: 26) {
                    WMacHeader(eyebrow: ar ? "وجاهة · نتائجي" : "WIJAHA · Results", title: ar ? "تقارير الأداء" : "Performance reports",
                               subtitle: ar ? "التقارير التي فتحتها على هذا الـMac، تُقرأ من حسابك في كل مرة. صدّرها PDF أو اعرضها بالمعاينة السريعة."
                                            : "Reports you opened on this Mac, read from your account each time. Export them as PDF or preview them with Quick Look.")
                    content
                }
                .padding(36)
                .frame(maxWidth: 1240)
                .frame(maxWidth: .infinity)
            }
            .navigationDestination(for: String.self) { runId in
                WijahaReportScreen(runId: runId, openScenario: { _ in model.select(.practice) }, backToList: { path.removeAll() })
            }
        }
        .wmacSearchable($query, prompt: ar ? "ابحث في النتائج" : "Search results", request: model.searchFocusRequest)
        .onAppear { store.reload() }
    }

    @ViewBuilder
    private var content: some View {
        if !native.settled {
            KitSkeletonList(rows: 3)
        } else if !native.isSignedIn {
            KitEmptyView(symbol: "chart.bar.doc.horizontal", title: ar ? "ادخل لترى نتائجك" : "Sign in to see your results",
                         message: ar ? "تُحفظ تقارير المحاكاة في حسابك." : "Practice reports are saved to your account.",
                         actionTitle: ar ? "دخول" : "Sign in") { model.startSignIn() }
        } else if store.items.isEmpty {
            KitEmptyView(symbol: "theatermasks", title: ar ? "لا تقارير بعد على هذا الـMac." : "No reports on this Mac yet.",
                         message: ar ? "أكمل محاكاة، وسيظهر تقريرها هنا." : "Finish a practice scenario and its report appears here.",
                         actionTitle: ar ? "ابدأ محاكاة" : "Start practising") { model.select(.practice) }
        } else if shown.isEmpty {
            KitEmptyView(symbol: "magnifyingglass", title: ar ? "لا نتائج لهذا البحث." : "No results for this search.")
        } else {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 280, maximum: 400), spacing: 18)], alignment: .leading, spacing: 18) {
                ForEach(shown) { r in
                    Button { path.append(r.id) } label: { WMacResultCard(result: r, arabic: ar) }
                        .buttonStyle(.plain)
                        .wmacHoverCard()
                }
            }
        }
    }
}

private struct WMacResultCard: View {
    let result: WMacResult
    let arabic: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var drawn = false

    var body: some View {
        HStack(spacing: 18) {
            ZStack {
                Circle().stroke(KitTheme.separator, lineWidth: 5)
                if let avg = result.average {
                    Circle().trim(from: 0, to: drawn ? CGFloat(avg) / 100 : 0)
                        .stroke(color(avg), style: StrokeStyle(lineWidth: 5, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                    Text("\(avg)%").font(KitTheme.number(.headline)).foregroundStyle(KitTheme.textPrimary)
                } else {
                    Text("—").font(.headline).foregroundStyle(KitTheme.textSecondary)
                }
            }
            .frame(width: 64, height: 64)
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 6) {
                Text(result.title(arabic: arabic)).font(.system(size: 17, weight: .semibold, design: .serif)).foregroundStyle(KitTheme.textPrimary)
                    .lineLimit(2).fixedSize(horizontal: false, vertical: true)
                Text(result.savedAt.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened).locale(KitConfig.locale(english: !arabic))))
                    .font(.footnote.monospacedDigit()).foregroundStyle(KitTheme.textSecondary)
                Text(arabic ? "\(result.assessed) كفايات مقيَّمة من 7" : "\(result.assessed) of 7 competencies assessed")
                    .font(.caption).foregroundStyle(WMacStyle.goldInk)
            }
            Spacer(minLength: 0)
            Image(systemName: arabic ? "chevron.left" : "chevron.right").foregroundStyle(KitTheme.textSecondary)
        }
        .kitCard(padding: 18)
        .contentShape(Rectangle())
        .onAppear { withAnimation(KitMotion.animation(.easeOut(duration: 0.9), reduce: reduceMotion)) { drawn = true } }
        .accessibilityElement(children: .combine)
        .accessibilityValue(result.average.map { "\($0)%" } ?? "")
    }

    private func color(_ pct: Int) -> Color {
        switch WRadar.band(pct) { case .strong: return KitTheme.success; case .middle: return WMacStyle.gold; case .weak: return KitTheme.warning }
    }
}
