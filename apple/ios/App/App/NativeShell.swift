import SwiftUI
import UIKit
import WebKit
import TipKit
import CoreSpotlight
import UniformTypeIdentifiers

// MARK: - Native shell (SwiftUI) around وجاهة's web screens (generated from shellkit)
//
// The app keeps ONE Capacitor web view (MainViewController): passkeys, print,
// downloads, links and the Duo geometry bridge all live on it and keep working
// unchanged. The SwiftUI shell adds native chrome around every state of the page (visitor, loading, any signed-in role):
//   · compact width (iPhone, Duo closed): TabView with the system tab bar;
//   · regular width (iPad, Mac, Duo open):  NavigationSplitView with a sidebar.
// The single web view moves into whichever container is on screen.
//
// The shell never decides what a person may open. It reads the destinations the
// web app itself publishes (src/native/nativeNav.ts, from AppShell.tsx) and, when
// one is chosen, runs the same navigate() the web control runs. Roles, routes and
// rules stay in the web app and the server. The web publishes for everyone, visitors
// included (verified by running the app), so the page is bare only while it has not
// published yet (first paint, the offline page).

/// The shell's own words. They follow the page's language (ShellModel.english), like the page does.
enum ShellText {
    nonisolated(unsafe) static var english = false
    static func say(_ ar: String, _ en: String) -> String { english ? en : ar }
    static var more: String { say("المزيد", "More") }
    static var search: String { say("بحث سريع", "Quick search") }
    static var account: String { say("الحساب والإعدادات", "Account & settings") }
    static var goMenu: String { say("انتقال", "Go") }
}

struct ShellNavItem: Identifiable, Hashable {
    let id: String
    let label: String
    let badge: Int
    /// SF Symbol chosen by the web app for this destination.
    var symbol: String = "square.grid.2x2"
    /// The web app asks for this destination in the iPhone tab bar (at most four).
    var tab: Bool = false
    /// Section title in «المزيد» and the sidebar.
    var group: String = ""
}

struct ShellRequest: Equatable {
    let id: String
    let at = Date()
}

/// Where the web view currently sits; the page's stylesheet hides the web
/// controls the native chrome replaces in that position.
enum ShellPlacement: String {
    case bare = ""        // before the page has published its destinations (first paint, offline page)
    case tabs             // root of an iPhone tab
    case stack            // pushed from «المزيد», under a native navigation bar
    case split            // detail column of the split view
}

enum ShellBrand {
    static let name = "وجاهة"
    static let mark = "و"
    static let primary = Color(red: 0.106, green: 0.165, blue: 0.290)
    static let deep = Color(red: 0.106, green: 0.165, blue: 0.290)
    static let menuID = "com.dralfailakawi.wijaha.go"
}

@MainActor
final class ShellModel: ObservableObject {
    static let shared = ShellModel()

    let bridge = MainViewController()
    /// iPhone Duo closed, as UIKit reports it (MainViewController.publishDuoGeometry → DuoRailLogic.isClosed).
    @Published var duoSideRail = false { didSet { syncDuoRailAttribute() } }
    @Published var duoPosture: DuoShellPosture = .single
    @Published var duoStandTop: CGFloat = 0
    @Published var duoStandBottom: CGFloat = 0
    /// Duo closed with a rail button to draw: web tabs show the bar and their page starts below it.
    var duoRailBar: Bool { duoSideRail && !customRail && ShellRailButtons.drawsAny() }
    /// iPhone Duo open: the app draws its own rail (`DuoRailShell`), so the closed-rail bar logic stays off (rules v1.1).
    @Published var customRail = false { didSet { if customRail != oldValue { syncDuoRailAttribute() } } }
    private var duoRailAttribute: Bool?

    /// Marks the page (data-duo-rail, DuoRailLogic.attributeScript) only while it is shown in a top-level web tab whose
    /// rail bar is visible; «المزيد» and native screens' web layers never. `force` after a load or a reload.
    func syncDuoRailAttribute(force: Bool = false) {
        // A loaded page starts without the split hook too: give it again.
        if force && splitSidebarShown { runPage(Self.splitSidebarScript(true)) }
        let mark = DuoRailLogic.marksPage(bar: duoRailBar || customRail, place: railPlace)
        guard force || mark != duoRailAttribute else { return }
        duoRailAttribute = mark
        bridge.webView?.evaluateJavaScript(DuoRailLogic.attributeScript(mark: mark), completionHandler: nil)
    }

    /// Split shell (iPad, Mac-style windows, Duo open): the native sidebar, which lists the destinations and the
    /// account, is beside the page (anything but `.detailOnly`). The page then drops its header's copies
    /// (`html[data-split-sidebar]`, signature.css). With the sidebar slid away the header keeps them.
    private(set) var splitSidebarShown = false
    func setSplitSidebar(_ on: Bool) {
        guard on != splitSidebarShown else { return }
        splitSidebarShown = on
        runPage(Self.splitSidebarScript(on))
    }
    static func splitSidebarScript(_ on: Bool) -> String {
        on ? "document.documentElement.setAttribute('data-split-sidebar','1')"
           : "document.documentElement.removeAttribute('data-split-sidebar')"
    }

    /// The places on screen, last appeared last (a tab can appear before the previous one disappears).
    private var railPlaces: [(id: String, place: DuoRailLogic.Place)] = []
    var railPlace: DuoRailLogic.Place { railPlaces.last?.place ?? .elsewhere }
    func enterRailPlace(_ id: String, _ place: DuoRailLogic.Place) {
        railPlaces.removeAll { $0.id == id }
        railPlaces.append((id, place))
        syncDuoRailAttribute()
    }
    func leaveRailPlace(_ id: String) {
        railPlaces.removeAll { $0.id == id }
        syncDuoRailAttribute()
    }

    /// Every destination of the teacher's dock, in the web's order, «الرئيسية» first.
    @Published private(set) var destinations: [ShellNavItem] = [] { didSet { syncDuoRailAttribute() } }
    @Published private(set) var active: String?
    /// The web dock offers quick search (admin teachers).
    @Published private(set) var canSearch = false { didSet { syncDuoRailAttribute() } }
    @Published var pageReady = false
    /// The web view has finished loading a document at least once (the site or the offline page).
    @Published var webLoaded = false
    /// A Universal Link that arrived before the page could take it.
    private var pendingLink: URL?
    /// The page's language (html lang): the shell's own words and direction follow it, never a fixed Arabic.
    @Published private(set) var english = false
    @Published var request: ShellRequest?
    /// Split shell with the sidebar away: native screens offer the sidebar button in their own bar (rule q6).
    @Published var sidebarHidden = false
    /// A native screen (with its own bar) is on screen, so the shell adds no title bar of its own.
    @Published var nativeScreenShown = false
    /// The sidebar's «شاشة القفل» row is chosen: the detail column shows that page over what was there.
    @Published var lockScreenShown = false
    var revealSidebar: (() -> Void)?

    /// True once the web app has published its destinations (it does so for visitors too). Before that the page is shown bare.
    var signedIn: Bool { !destinations.isEmpty }

    /// The iPhone tab bar: the destinations the web app marks as tabs (at most four); the rest live under «المزيد».
    var tabs: [ShellNavItem] { Array(destinations.filter(\.tab).prefix(4)) }
    var moreItems: [ShellNavItem] { let t = Set(tabs.map(\.id)); return destinations.filter { !t.contains($0.id) } }
    /// Destinations grouped as the web app groups them, in order.
    func grouped(_ list: [ShellNavItem]) -> [(title: String, items: [ShellNavItem])] {
        var out: [(title: String, items: [ShellNavItem])] = []
        for item in list {
            if let i = out.firstIndex(where: { $0.title == item.group }) { out[i].items.append(item) }
            else { out.append((item.group, [item])) }
        }
        return out
    }

    func label(for id: String) -> String {
        if id == ShellScript.accountID { return ShellText.account }
        if id == ShellScript.searchID { return ShellText.search }
        return destinations.first { $0.id == id }?.label ?? ShellBrand.name
    }

    var placement: ShellPlacement = .bare {
        didSet { if placement != oldValue { pushPlacement() } }
    }

    private var pending: [() -> Void] = []

    // MARK: Web → native

    func receive(_ body: Any) {
        guard let dict = body as? [String: Any] else { return }
        if (dict["kind"] as? String) == "ready" {
            if !pageReady { pageReady = true }
            if splitSidebarShown { runPage(Self.splitSidebarScript(true)) }
            if let link = pendingLink { pendingLink = nil; go(to: link) }
            #if DEBUG
            ShellDebug.readyHook(signedIn: signedIn)
            #endif
            return
        }
        let wasSignedIn = signedIn
        let pageEnglish = ((dict["lang"] as? String) ?? "").lowercased().hasPrefix("en")
        if pageEnglish != english {
            english = pageEnglish
            ShellText.english = pageEnglish
            DispatchQueue.main.async { UIMenuSystem.main.setNeedsRebuild() }
        }
        WijahaNative.shared.receive(data: WPageData.decode(dict["data"]), path: dict["path"] as? String)
        let list: [ShellNavItem] = (dict["dock"] as? [[String: Any]] ?? []).compactMap { d in
            guard let id = d["id"] as? String, !id.isEmpty else { return nil }
            return ShellNavItem(id: id, label: (d["label"] as? String) ?? id, badge: (d["badge"] as? Int) ?? 0,
                                symbol: (d["symbol"] as? String) ?? "square.grid.2x2",
                                tab: (d["tab"] as? Bool) ?? false, group: (d["group"] as? String) ?? "")
        }
        applyTheme(dict["themePref"] as? String)
        ShellContinuity.shared.pageChanged()
        WijahaNotifications.shared.installIfNeeded()
        let search = (dict["search"] as? Bool) ?? false
        if search != canSearch { canSearch = search }
        if list.map(\.id) != destinations.map(\.id) || search != canSearch {
            DispatchQueue.main.async { UIMenuSystem.main.setNeedsRebuild() }
        }
        if list != destinations { destinations = list; publishSystemEntries(list) }
        let a = dict["active"] as? String
        // A page that moved on its own comes back into view.
        if a != active { active = a; lockScreenShown = false }
        if !wasSignedIn && signedIn {
            pageReady = true
            let queue = pending
            pending = []
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { queue.forEach { $0() } }
        }
    }

    // MARK: System entry points — Home Screen quick actions and Spotlight
    //
    // Only the destinations the page already published for the signed-in account. Signing out
    // publishes none, which clears both, so nothing of one account is left for the next.
    private static let spotlightDomain = "shell.destinations"
    private func publishSystemEntries(_ list: [ShellNavItem]) {
        let available = list.filter(\.tab) + list.filter { !$0.tab }
        let titles = ["ابدأ محاكاة", "المحاكاة", "مشاريعي", "المشاريع", "آخر تقرير", "الأدوات"]
        let first = titles.compactMap { title in available.first { $0.label == title } }
        let ordered = first + available.filter { item in !first.contains { $0.id == item.id } }
        UIApplication.shared.shortcutItems = ordered.prefix(4).map {
            UIApplicationShortcutItem(type: "shell.open", localizedTitle: $0.label, localizedSubtitle: nil,
                                      icon: UIApplicationShortcutIcon(systemImageName: $0.symbol),
                                      userInfo: ["id": $0.id as NSString])
        }
        KitSpotlight.replace(domain: Self.spotlightDomain, appName: ShellBrand.name,
                             entries: ordered.map { KitSpotlight.Entry(id: $0.id, title: $0.label, detail: ShellBrand.name, keywords: [$0.label]) })
    }

    /// A Home Screen quick action: opens its destination once the page is signed in.
    static func handle(shortcut: UIApplicationShortcutItem) -> Bool {
        guard shortcut.type == "shell.open", let id = shortcut.userInfo?["id"] as? String else { return false }
        shared.open(id)
        return true
    }

    /// A Spotlight result (a destination or a recent project), or a page continued from another device (Handoff).
    static func handle(activity: NSUserActivity) -> Bool {
        // A wijaha.web.app link tapped elsewhere (Universal Link; see deploy/hosting/.well-known/apple-app-site-association).
        if activity.activityType == NSUserActivityTypeBrowsingWeb {
            guard let url = WijahaLinks.route(activity.webpageURL, host: KitConfig.current.baseURL.host ?? "") else { return false }
            shared.openLink(url)
            return true
        }
        if let id = KitSpotlight.routeID(from: activity) {
            if WijahaCompanion.shared.open(fromSpotlightID: id) { return true }
            shared.open(id)
            return true
        }
        return ShellContinuity.shared.continueActivity(activity)
    }

    /// The page's theme choice (account menu): «فاتح» is the default, «تلقائي» follows the
    /// device. The native bars follow it so they never disagree with the page. Under
    /// «تلقائي» the window stays unspecified, so the page's prefers-color-scheme keeps tracking.
    private var appliedThemePref = ""
    private func applyTheme(_ pref: String?) {
        let p = pref ?? "auto"
        let style: UIUserInterfaceStyle = p == "dark" ? .dark : p == "auto" ? .unspecified : .light
        let windows = bridge.viewIfLoaded?.window?.windowScene?.windows ?? []
        guard p != appliedThemePref || windows.contains(where: { $0.overrideUserInterfaceStyle != style }) else { return }
        appliedThemePref = p
        for w in windows { w.overrideUserInterfaceStyle = style }
    }

    // MARK: Native → web

    func openDestination(_ id: String) {
        // A native screen draws at once; only a web destination can keep the person waiting.
        defer { if !(WijahaScreen(rawValue: id)?.isNative ?? false) { DuoTabLoading.shared.track(bridge.webView) } }
        if id == ShellScript.accountID { run("window.__nativeShell && window.__nativeShell.account()") }
        else if id == ShellScript.searchID { openSearch() }
        else { run("window.__nativeShell && window.__nativeShell.dock(\(Self.quote(id)))") }
    }
    func openSearch() {
        lockScreenShown = false
        run("window.__nativeShell && window.__nativeShell.search()")
        DuoTabLoading.shared.track(bridge.webView)
    }

    /// A destination asked for from outside the page (menu bar, ⌘ shortcut). Selected as a tap would be.
    func open(_ id: String) { whenSignedIn { self.request = ShellRequest(id: id) } }

    /// Opens a validated wijaha.web.app address in the page, signed in or not (shares and public pages need no account).
    func openLink(_ url: URL) {
        if pageReady, bridge.webView != nil { go(to: url) } else { pendingLink = url }
    }

    private func go(to url: URL) {
        runPage("window.location.assign(\(Self.quote(url.absoluteString)))")
    }

    func whenSignedIn(_ action: @escaping () -> Void) {
        if signedIn { action() } else { pending.append(action) }
    }

    func pushPlacement() {
        ShellScript.placement = placement
        run("window.__nativeShell && window.__nativeShell.place(\(Self.quote(placement.rawValue)))")
    }

    private func run(_ js: String) { runPage(js) }

    /// Runs a script in the one web view (the native screens ask the page to open a route, send a query, sign in).
    func runPage(_ js: String) {
        bridge.webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    static func quote(_ s: String) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: [s])) ?? Data("[\"\"]".utf8)
        let arr = String(decoding: data, as: UTF8.self)
        return String(arr.dropFirst().dropLast())
    }
}

// MARK: - The page script (read the web's own dock; press its own controls)

enum ShellScript {
    static let handlerName = "nativeShell"
    static let moreID = "__more"
    static let accountID = "__account"
    /// The native «شاشة القفل» page: not a page of the site, so the web view is never asked for it.
    static let lockID = "__lock"
    static let searchID = "__search"
    /// Read at document start so a reload keeps the right chrome hidden.
    static var placement: ShellPlacement = .bare
    private static var handler: Handler?

    static func install(on webView: WKWebView) {
        let controller = webView.configuration.userContentController
        controller.removeScriptMessageHandler(forName: handlerName)
        let h = Handler()
        handler = h
        controller.add(h, name: handlerName)
        let js = source.replacingOccurrences(of: "__PLACEMENT__", with: placement.rawValue)
        controller.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // The first document may already be loading: run once now as well (idempotent).
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    private final class Handler: NSObject, WKScriptMessageHandler {
        func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame else { return }
            let body = message.body
            Task { @MainActor in ShellModel.shared.receive(body) }
        }
    }

    // CSS: only hides the web dock the native chrome now provides, and only while
    // the page is inside the native shell (html[data-native-shell]).
    private static let source = #"""
    (function () {
      if (window.__nativeShell) return;
      var MH = window.webkit && window.webkit.messageHandlers;
      if (!MH || !MH.nativeShell) return;
      var root = document.documentElement;
      // The web app publishes its own destinations (src/native/nativeNav.ts):
      //   window.__nativeNav = { items:[{id,label,badge,symbol,tab,group}], active, themePref, search }
      //   window.__nativeNavActions = { open(id), account(), search() }
      // and fires 'native-nav' whenever they change. No items yet (first paint, offline page)
      // = the page is shown bare.
      var STYLE = [".wj-tabbar", ".wj-duo-bar"];
      function ensureStyle() {
        if (document.getElementById('native-shell-style')) return;
        var s = document.createElement('style');
        s.id = 'native-shell-style';
        s.textContent = STYLE.map(function (sel) { return 'html[data-native-shell] ' + sel + '{display:none!important}'; }).join('\n');
        (document.head || root).appendChild(s);
      }
      function place(p) {
        if (p) root.setAttribute('data-native-shell', p); else root.removeAttribute('data-native-shell');
        try { window.dispatchEvent(new CustomEvent('native-shell-place', { detail: p || '' })); } catch (e) {}
        schedule();
      }
      function read() {
        var n = window.__nativeNav || {};
        var items = Array.isArray(n.items) ? n.items : [];
        return { dock: items.map(function (i) { return { id: String(i.id), label: String(i.label || i.id), badge: Number(i.badge) || 0,
                   symbol: String(i.symbol || 'square.grid.2x2'), tab: !!i.tab, group: String(i.group || '') }; }),
                 active: items.length ? (n.active || null) : null,
                 themePref: n.themePref || null, search: !!n.search,
                 lang: String(root.lang || ''),
                 path: items.length ? String(n.path || '') : '', data: window.__nativeData || null };
      }
      var last = '', timer = 0;
      function send() {
        timer = 0;
        var json = JSON.stringify(read());
        if (json === last) return;
        last = json;
        post(JSON.parse(json));
      }
      function schedule() { if (!timer) timer = setTimeout(send, 80); }
      function post(msg) { try { MH.nativeShell.postMessage(msg); } catch (e) {} }
      function watchReady() {
        var tries = 0;
        (function look() {
          var r = document.getElementById('root') || document.body;
          if (r && r.firstElementChild && r.textContent.trim().length > 0) {
            requestAnimationFrame(function () { requestAnimationFrame(function () { post({ kind: 'ready' }); }); });
            return;
          }
          if (++tries < 300) setTimeout(look, 100); else post({ kind: 'ready' });
        })();
      }
      function act(name, arg) { var a = window.__nativeNavActions; if (a && typeof a[name] === 'function') { a[name](arg); schedule(); } }
      window.__nativeShell = {
        place: place,
        dock: function (id) { act('open', id); },
        search: function () { act('search'); },
        account: function () { act('account'); },
        go: function (p) { act('go', p); },
        submitQuery: function (q) { act('submitQuery', q); },
        prefillQuery: function (q) { act('prefillQuery', q); },
        signIn: function () { act('signIn'); },
        refresh: function () { last = ''; schedule(); }
      };
      function start() {
        ensureStyle();
        place('__PLACEMENT__');
        window.addEventListener('native-nav', schedule);
        window.addEventListener('native-data', function () { last = ''; schedule(); });
        window.addEventListener('storage', schedule);
        schedule();
        watchReady();
      }
      if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
    })();
    """#
}

// MARK: - The slot that hosts the single web view

/// A container that takes the shared web view when it appears on screen.
final class WebSlotController: UIViewController {
    var placement: ShellPlacement = .bare
    /// iPhone tabs: the page ends above the glass tab bar, so no web control sits under it.
    var stopsAtBottomBar = false
    private var bottom: NSLayoutConstraint?
    private var bottomIsOverBar = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "ShellBackground") ?? .systemBackground
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        adopt()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        adopt()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        // Safety net: a slot that is on screen while the web view is nowhere takes it.
        let web = ShellModel.shared.bridge
        if view.window != nil, web.viewIfLoaded?.window == nil { adopt() }
        pinBottom()
        // A fold or a sidebar can change the page's width without a window transition reaching
        // this slot (half-open iPhone Duo kept a squeezed home page). Any real size change of
        // the web view tells the page to lay out again.
        if web.parent === self {
            let size = web.view.bounds.size
            if size.width > 0, size != lastWebSize {
                lastWebSize = size
                relayoutPage()
            }
        }
    }
    private var lastWebSize: CGSize = .zero

    /// The page stops above the tab bar only while that bar runs along the bottom. When the
    /// system sets the tabs down the side (iPhone Duo closed), the page reaches the bottom edge.
    private var bottomOverBar: Bool {
        guard stopsAtBottomBar, let bar = tabBarController?.tabBar, !bar.isHidden, bar.window != nil else { return false }
        let frame = bar.convert(bar.bounds, to: view)
        return frame.width > frame.height && frame.minY > view.bounds.midY
    }

    private func pinBottom() {
        let web = ShellModel.shared.bridge
        guard web.parent === self, let current = bottom else { return }
        let overBar = bottomOverBar
        if overBar == bottomIsOverBar { return }
        current.isActive = false
        let b = web.view.bottomAnchor.constraint(equalTo: overBar ? view.safeAreaLayoutGuide.bottomAnchor : view.bottomAnchor)
        b.isActive = true
        bottom = b
        bottomIsOverBar = overBar
    }

    func adopt() {
        let model = ShellModel.shared
        let web = model.bridge
        model.placement = placement
        #if DEBUG
        NSLog("[NativeShell] adopt placement=%@ already=%d", placement.rawValue, web.parent === self ? 1 : 0)
        #endif
        guard web.parent !== self else { return }
        if web.parent != nil {
            web.willMove(toParent: nil)
            web.view.removeFromSuperview()
            web.removeFromParent()
        }
        addChild(web)
        web.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web.view)
        let bottomAnchor = stopsAtBottomBar ? view.safeAreaLayoutGuide.bottomAnchor : view.bottomAnchor
        let b = web.view.bottomAnchor.constraint(equalTo: bottomAnchor)
        bottom = b
        bottomIsOverBar = stopsAtBottomBar
        NSLayoutConstraint.activate([
            // Inside the shell the page starts under the status bar, never behind it: the web
            // header has no safe-area padding of its own. Signed out, the page is shown as before.
            web.view.topAnchor.constraint(equalTo: placement == .bare ? view.topAnchor : view.safeAreaLayoutGuide.topAnchor),
            web.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            b
        ])
        web.didMove(toParent: self)
        relayoutPage()
    }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: nil) { [weak self] _ in self?.relayoutPage() }
    }

    /// A page that measured itself while the web view was elsewhere (another slot, another
    /// screen of a foldable) can keep that layout: tell it, the way a window resize would.
    private func relayoutPage() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
            guard let self, ShellModel.shared.bridge.parent === self else { return }
            guard let webView = ShellModel.shared.bridge.webView else { return }
            webView.setNeedsLayout()
            webView.layoutIfNeeded()
            webView.evaluateJavaScript("window.dispatchEvent(new Event('resize'))", completionHandler: nil)
        }
    }
}

struct WebSlot: UIViewControllerRepresentable {
    var placement: ShellPlacement
    var stopsAtBottomBar = false

    func makeUIViewController(context: Context) -> WebSlotController {
        let c = WebSlotController()
        c.placement = placement
        c.stopsAtBottomBar = stopsAtBottomBar
        return c
    }

    func updateUIViewController(_ c: WebSlotController, context: Context) {
        if c.placement != placement || c.stopsAtBottomBar != stopsAtBottomBar {
            c.placement = placement
            c.stopsAtBottomBar = stopsAtBottomBar
            if c.view.window != nil {
                // Re-pin with the new placement.
                let web = ShellModel.shared.bridge
                if web.parent === c {
                    web.willMove(toParent: nil); web.view.removeFromSuperview(); web.removeFromParent()
                }
                c.adopt()
            }
        }
    }
}


// MARK: - Icons for the web's destinations (visual only; unknown ones get a neutral glyph)

@MainActor
enum ShellSymbols {
    static func symbol(for id: String) -> String {
        switch id {
        case ShellScript.searchID: return "magnifyingglass"
        case ShellScript.moreID: return "ellipsis.circle"
        case ShellScript.accountID: return "person.crop.circle"
        default: return ShellModel.shared.destinations.first { $0.id == id }?.symbol ?? "square.grid.2x2"
        }
    }
}

// MARK: - SwiftUI root

struct ShellRoot: View {
    @ObservedObject var model: ShellModel
    @Environment(\.horizontalSizeClass) private var sizeClass

    @State private var curtain = true
    private var isPhone: Bool { UIDevice.current.userInterfaceIdiom == .phone }
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            Group {
                if !model.signedIn {
                    WebSlot(placement: .bare).ignoresSafeArea()
                } else if !isPhone && (model.duoPosture == .book || (sizeClass == .regular && model.duoPosture != .stand)) {
                    SplitShell(model: model)
                } else {
                    // iPhone Duo open gets the same right-hand rail as closed (rules v1.1).
                    TabsShell(model: model, railMode: isPhone && (sizeClass == .regular || model.duoPosture == .book))
                }
            }
            if curtain {
                LaunchCurtain()
                    .transition(.asymmetric(insertion: .identity,
                                            removal: reduceMotion ? .opacity : .opacity.combined(with: .scale(scale: 1.08))))
                    .zIndex(1)
            }
        }
        .onReceive(model.$pageReady) { ready in if ready { lift(after: 0.35) } }
        .onReceive(model.$webLoaded) { loaded in if loaded { lift(after: 0.6) } }
        // Never hold the page hostage, but never lift onto an empty web view either: while the first
        // document is still on its way (a cold server start) the curtain stays, up to a last resort.
        .onAppear { lift(after: 15, onlyIfLoaded: true); lift(after: 45) }
        .duoTypeCap()
        .duoTabLoading()
        .tint(Color("ShellAccent"))
        .environment(\.layoutDirection, model.english ? .leftToRight : .rightToLeft)
        .environment(\.locale, Locale(identifier: model.english ? "en" : "ar-u-nu-latn"))
    }

    private func lift(after delay: Double, onlyIfLoaded: Bool = false) {
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
            guard curtain else { return }
            if onlyIfLoaded && !model.webLoaded && !model.pageReady { return }
            withAnimation(reduceMotion ? .easeOut(duration: 0.2) : .spring(response: 0.6, dampingFraction: 0.9)) { curtain = false }
        }
    }
}

/// Holds the OS launch frame until the page has drawn, then lifts away (no second splash).
struct LaunchCurtain: View {
    // The same flat frame the OS already shows from LaunchScreen.storyboard, so the only
    // splash the person sees is the web one. No re-drawn letter, no second logo.
    var body: some View {
        // The picture is drawn INSIDE a layout-neutral frame. A bare `scaledToFill` image reports
        // its filled size (the splash is square, so a screen-high width), which made the ZStack of
        // ShellRoot wider than the window while the curtain was up: the page was laid out and
        // clipped at that wider width, then jumped into place when the curtain lifted.
        Color.clear
            .overlay { Image("Splash").resizable().scaledToFill() }
            .clipped()
            .ignoresSafeArea()
            .accessibilityHidden(true)
    }
}

private func selectionHaptic() {
    UISelectionFeedbackGenerator().selectionChanged()
}

/// iPhone (and Duo closed): the system tab bar.
struct TabsShell: View {
    @ObservedObject var model: ShellModel
    /// iPhone Duo open: the same rail as closed, drawn by the app (rules v1.1).
    var railMode = false
    @State private var selection = ""
    @State private var morePath: [String] = []

    var body: some View {
        Group { if railMode { railBody } else { tabView } }
        .onAppear { model.customRail = railMode }
        .onChange(of: railMode) { on in model.customRail = on }
        .onDisappear { if railMode { model.customRail = false } }
        .onAppear { if selection.isEmpty { selection = model.tabs.first?.id ?? "" }; follow(model.active) }
        .onReceive(model.$active) { follow($0) }
        .onReceive(model.$request) { r in
            guard let r else { return }
            if model.tabs.contains(where: { $0.id == r.id }) {
                if selection == r.id { model.openDestination(r.id) } else { choose(r.id) }
            } else {
                selection = ShellScript.moreID
                morePath = [r.id]
            }
        }
    }

    private var moreBadge: Int { model.moreItems.reduce(0) { $0 + $1.badge } }

    private var railTabs: [DuoRailTab] {
        model.tabs.map { DuoRailTab(id: $0.id, symbol: ShellSymbols.symbol(for: $0.id), label: $0.label, badge: $0.badge) }
            + [DuoRailTab(id: ShellScript.moreID, symbol: ShellSymbols.symbol(for: ShellScript.moreID), label: ShellText.more, badge: moreBadge)]
    }

    private var railBody: some View {
        DuoRailShell(tabs: railTabs, selection: selection, select: { choose($0) }) {
            // One page on screen: the app has a single web view that moves into the slot being shown.
            if selection == ShellScript.moreID {
                MoreView(model: model, path: $morePath)
                    .modifier(DuoRailPlace(id: ShellScript.moreID, place: .more))
            } else {
                let web = !(WijahaScreen(rawValue: selection)?.isNative ?? false)
                WijahaContent(model: model, id: selection, placement: .tabs, stopsAtBottomBar: false,
                              ignoredEdges: [.top, .bottom])
                    .modifier(DuoRailPlace(id: selection, place: web ? .webTab : .nativeScreen))
                    .id(selection)
            }
        } commands: {
            ShellRailButtons(inRail: true)
        }
    }

    private var tabView: some View {
        TabView(selection: Binding(get: { selection }, set: choose)) {
            ForEach(model.tabs) { item in
                let web = !(WijahaScreen(rawValue: item.id)?.isNative ?? false)
                WijahaContent(model: model, id: item.id, placement: .tabs, stopsAtBottomBar: true,
                          ignoredEdges: DuoRailLogic.ignoresTopSafeArea(bar: web && model.duoRailBar) ? [.top, .bottom] : [.bottom])
                    .modifier(WebTabRail(on: web))
                    .modifier(DuoRailPlace(id: item.id, place: web ? .webTab : .nativeScreen))
                    .tabItem { Label(item.label, systemImage: ShellSymbols.symbol(for: item.id)) }
                    .tag(item.id)
                    .badge(item.badge)
            }
            MoreView(model: model, path: $morePath)
                .modifier(DuoRailPlace(id: ShellScript.moreID, place: .more))
                .tabItem { Label(ShellText.more, systemImage: ShellSymbols.symbol(for: ShellScript.moreID)) }
                .tag(ShellScript.moreID)
                .badge(moreBadge)
        }
    }

    private func choose(_ new: String) {
        if new == selection {
            if new == ShellScript.moreID { morePath = [] }   // re-tap: back to the list
            return
        }
        selection = new
        selectionHaptic()
        if new == ShellScript.moreID { morePath = [] } else { model.openDestination(new) }
    }

    /// The page moved on its own (a card, a link): the tab follows, without navigating again.
    private func follow(_ active: String?) {
        guard let active, selection != ShellScript.moreID, active != selection,
              model.tabs.contains(where: { $0.id == active }) else { return }
        selection = active
    }
}

/// «المزيد»: the rest of the teacher's destinations, search, and the account.
struct MoreView: View {
    @ObservedObject var model: ShellModel
    @Binding var path: [String]

    var body: some View {
        NavigationStack(path: $path) {
            List {
                // The one hint of the app lives here, as the list's first row: never over a bar or a page.
                AppQuickAccessTipRow()
                ForEach(model.grouped(model.moreItems), id: \.title) { g in
                    Section(g.title) {
                        ForEach(g.items) { item in
                            NavigationLink(value: item.id) { ShellRow(item: item) }
                        }
                    }
                }
                if model.canSearch {
                    Section {
                        NavigationLink(value: ShellScript.searchID) {
                            ShellRow(item: ShellNavItem(id: ShellScript.searchID, label: ShellText.search, badge: 0))
                        }
                    }
                }
                Section {
                    NavigationLink(value: ShellScript.lockID) { LockScreenRow() }
                }
                Section {
                    NavigationLink(value: ShellScript.accountID) {
                        ShellRow(item: ShellNavItem(id: ShellScript.accountID, label: ShellText.account, badge: 0), neutral: true)
                    }
                } footer: {
                    Text(model.english ? "Your account and settings, as on the website." : "حسابي والإعدادات — كما في الموقع.")
                }
            }
            .navigationTitle(ShellText.more)
            // Seen once is enough: leaving «المزيد» retires the hint for good (MaxDisplayCount(1) also counts the showing).
            .onDisappear { AppQuickAccessTipRow.markDone() }
            .navigationDestination(for: String.self) { id in
                if id == ShellScript.lockID {
                    WijahaLockScreenPage(english: model.english)
                        .modifier(DuoRailPlace(id: "more/" + id, place: .nativeScreen))
                } else {
                WebSlot(placement: .stack, stopsAtBottomBar: true)
                    .modifier(DuoRailPlace(id: "more/" + id, place: .more))
                    .ignoresSafeArea(edges: [.top, .bottom])
                    .navigationTitle(model.label(for: id))
                    .navigationBarTitleDisplayMode(.inline)
                    .onAppear {
                        selectionHaptic()
                        // The account sheet and search open over the page the teacher was on.
                        model.openDestination(id)
                    }
                    // A new screen asked for while another is pushed is a new view, so it opens too.
                    .id(id)
                }
            }
        }
    }
}

struct ShellRow: View {
    let item: ShellNavItem
    var neutral = false
    var body: some View {
        HStack(spacing: 12) {
            IconTile(symbol: ShellSymbols.symbol(for: item.id), neutral: neutral)
            Text(item.label)
            Spacer(minLength: 8)
            if item.badge > 0 {
                Text(item.badge > 99 ? "99+" : "\(item.badge)")
                    .font(.caption.weight(.semibold).monospacedDigit())
                    .padding(.horizontal, 7).padding(.vertical, 2)
                    .background(Capsule().fill(Color.accentColor))
                    .foregroundStyle(.white)
                    .accessibilityLabel(ShellText.say("\(item.badge) جديدة", "\(item.badge) new"))
            }
        }
    }
}

/// iPad, Mac and Duo open: a sidebar with every destination.
struct SplitShell: View {
    @ObservedObject var model: ShellModel
    @State private var visibility: NavigationSplitViewVisibility = .all
    @State private var hingeSidebarWidth: CGFloat?
    @State private var width: CGFloat = 0

    /// Too narrow for the sidebar and the page side by side (an iPad in portrait, a narrow
    /// Stage Manager window): the sidebar slides over the page, so it gives the page back once
    /// a destination is chosen. A hinge always keeps both columns. 900: an 11" iPad in portrait
    /// (834) slides the sidebar over; an iPhone Duo opened flat (951) keeps both columns.
    private var overlaysPage: Bool { Self.overlays(width: width, hinge: hingeSidebarWidth) }
    private static func overlays(width: CGFloat, hinge: CGFloat?) -> Bool { width > 0 && width < 900 && hinge == nil }

    var body: some View {
        NavigationSplitView(columnVisibility: $visibility) {
            List(selection: Binding(get: { model.lockScreenShown ? ShellScript.lockID : model.active }, set: choose)) {
                ForEach(model.grouped(model.destinations), id: \.title) { g in
                    Section(g.title) {
                        ForEach(g.items) { item in ShellRow(item: item).tag(Optional(item.id)) }
                    }
                }
                Section {
                    LockScreenRow().tag(Optional(ShellScript.lockID))
                    ShellRow(item: ShellNavItem(id: ShellScript.accountID, label: ShellText.account, badge: 0), neutral: true)
                        .tag(Optional(ShellScript.accountID))
                }
            }
            .navigationTitle(ShellBrand.name)
            .toolbar {
                if model.canSearch {
                    ToolbarItem(placement: .primaryAction) {
                        Button { model.openSearch() } label: { Image(systemName: "magnifyingglass") }
                            .accessibilityLabel(ShellText.search)
                    }
                }
            }
            .navigationSplitViewColumnWidth(min: 240, ideal: hingeSidebarWidth ?? 280, max: max(340, hingeSidebarWidth ?? 0))
        } detail: {
            // Top and bottom, plus a thin screen-edge side: the sidebar reports itself as a wide side
            // safe area, so the page still stops at it rather than run underneath (SplitDetailEdges).
            GeometryReader { g in
                WijahaContent(model: model, id: model.active ?? "", placement: .split, ignoredEdges: SplitDetailEdges.ignored(g.safeAreaInsets))
            }
                .toolbar(.hidden, for: .navigationBar)
                .duoMenuBar(shown: visibility == .detailOnly && !model.nativeScreenShown,
                            title: model.label(for: model.active ?? ""),
                            open: { selectionHaptic(); revealSidebar() })
                // Over the page, not instead of it: the one web view stays where it is underneath.
                .accessibilityHidden(model.lockScreenShown)
                .overlay {
                    if model.lockScreenShown {
                        NavigationStack {
                            WijahaLockScreenPage(english: model.english)
                                .toolbar {
                                    ToolbarItem(placement: .navigationBarLeading) {
                                        if visibility == .detailOnly {
                                            Button { revealSidebar() } label: { Image(systemName: "sidebar.leading") }
                                                .accessibilityLabel(ShellText.say("القائمة", "Menu"))
                                        }
                                    }
                                }
                        }
                    }
                }
                // The half-open Duo rounds the page column's outer corners: the same paper behind them, never black.
                .background(Color("ShellBackground").ignoresSafeArea())
        }
        .navigationSplitViewStyle(.balanced)
        .background(Color("ShellBackground").ignoresSafeArea())
        .onChange(of: visibility) { v in model.setSplitSidebar(v != .detailOnly) }
        .onChange(of: visibility) { v in model.sidebarHidden = v == .detailOnly }
        .onAppear {
            model.setSplitSidebar(visibility != .detailOnly)
            model.sidebarHidden = visibility == .detailOnly
            model.revealSidebar = { revealSidebar() }
        }
        .onDisappear { model.setSplitSidebar(false) }
        .onDisappear {
            model.sidebarHidden = false
            model.revealSidebar = nil
        }
        .background(HingeReader(sidebarWidth: $hingeSidebarWidth))
        .background(GeometryReader { g in
            Color.clear
                .onAppear {
                    width = g.size.width
                    if overlaysPage { visibility = .detailOnly }
                    // A split view ignores a visibility set before its first layout: say it again once laid out.
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                        if overlaysPage { visibility = .detailOnly }
                    }
                }
                .onChange(of: g.size.width) { w in
                    width = w
                    visibility = Self.overlays(width: w, hinge: hingeSidebarWidth) ? .detailOnly : .all
                }
                .onChange(of: hingeSidebarWidth) { h in
                    visibility = Self.overlays(width: g.size.width, hinge: h) ? .detailOnly : .all
                }
        })
        .onReceive(model.$request) { r in
            guard let r else { return }
            choose(r.id)
        }
    }

    private func revealSidebar() { withAnimation(.easeInOut(duration: 0.25)) { visibility = .all } }

    private func choose(_ id: String?) {
        guard let id else { return }
        let wasOnLockPage = model.lockScreenShown
        model.lockScreenShown = id == ShellScript.lockID
        if id == ShellScript.lockID {
            selectionHaptic()
            if overlaysPage { withAnimation(.easeInOut(duration: 0.25)) { visibility = .detailOnly } }
            return
        }
        if id != ShellScript.accountID && id == model.active {
            // Back from «شاشة القفل» to the page that was under it.
            if wasOnLockPage { selectionHaptic(); if overlaysPage { visibility = .detailOnly } }
            return
        }
        selectionHaptic()
        model.openDestination(id)
        if overlaysPage { withAnimation(.easeInOut(duration: 0.25)) { visibility = .detailOnly } }
    }
}

/// The split view's detail column carries a side safe area on both sides: the sidebar's side is a wide inset (240 pt
/// or more), the other side is the screen's own edge. A half-open iPhone Duo reports about 20 pt there, and a page
/// that stopped at it left a pure-black strip down that edge. The page runs to a thin screen-edge inset instead (the
/// web view keeps its text inside the safe area itself); the sidebar's side still stops the page, and so does the
/// open Duo's clock column (about 84 pt), which stays the page's own reserve.
enum SplitDetailEdges {
    static let screenEdgeMax: CGFloat = 32
    static func ignored(_ insets: EdgeInsets) -> Edge.Set {
        var edges: Edge.Set = .vertical
        if insets.leading > 0 && insets.leading <= screenEdgeMax { edges.insert(.leading) }
        if insets.trailing > 0 && insets.trailing <= screenEdgeMax { edges.insert(.trailing) }
        return edges
    }
}

/// iPhone Duo open: when the screen reports a vertical division (the hinge), the
/// sidebar ends exactly at it, so the hinge falls between the two columns and
/// never across a control. Verified against the iOS 27.2 SDK: UIView.reservedRegions(kind: .division).
struct HingeReader: UIViewRepresentable {
    @Binding var sidebarWidth: CGFloat?

    func makeUIView(context: Context) -> Probe { Probe { sidebarWidth = $0 } }
    func updateUIView(_ uiView: Probe, context: Context) {}

    final class Probe: UIView {
        let report: (CGFloat?) -> Void
        private var lastValue: CGFloat?? = .none
        init(report: @escaping (CGFloat?) -> Void) {
            self.report = report
            super.init(frame: .zero)
            isUserInteractionEnabled = false
        }
        required init?(coder: NSCoder) { fatalError() }

        override func layoutSubviews() {
            super.layoutSubviews()
            var width: CGFloat?
            if #available(iOS 27.1, *) {
                let bounds: CGRect = self.bounds
                var best: CGRect?
                for region in reservedRegions(kind: .division) where region.isActive {
                    let r: CGRect = region.frame.intersection(bounds)
                    guard r.height > r.width, r.width > 0 else { continue }
                    if best == nil || r.height > best!.height { best = r }
                }
                if let d = best {
                    // RTL: the sidebar sits on the right of the hinge.
                    let rtl: Bool = effectiveUserInterfaceLayoutDirection == .rightToLeft
                    let w: CGFloat = rtl ? bounds.maxX - d.maxX : d.minX
                    if w >= 200 { width = w }
                }
            }
            if case .some(let previous) = lastValue, previous == width { return }
            lastValue = .some(width)
            DispatchQueue.main.async { [report] in report(width) }
        }
    }
}


/// One quiet tile per destination: the brand colour for every screen, neutral grey for the account row.
struct IconTile: View {
    let symbol: String
    var neutral = false
    @ScaledMetric(relativeTo: .body) private var side: CGFloat = 29
    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: side * 0.5, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: side, height: side)
            .background(
                RoundedRectangle(cornerRadius: side * 0.26, style: .continuous)
                    .fill((neutral ? Color.gray : ShellBrand.primary).gradient)
            )
            .accessibilityHidden(true)
    }
}

/// Root view controller for the scene.
final class ShellHostingController: UIHostingController<ShellRoot> {
    init() {
        super.init(rootView: ShellRoot(model: ShellModel.shared))
        // The page handles the keyboard itself, as it did before the shell.
        if #available(iOS 16.4, *) { safeAreaRegions = .container }
    }
    @MainActor required dynamic init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.semanticContentAttribute = .forceRightToLeft
        view.backgroundColor = UIColor(named: "ShellBackground") ?? .systemBackground
    }
}

// MARK: - Menu bar (Mac) and keyboard shortcuts (iPad, Mac)

/// «انتقال» in the Mac menu bar, also listed when ⌘ is held on an iPad keyboard: ⌘1…⌘7 for the
/// teacher's destinations, ⌘K for quick search. Rebuilt whenever the destinations change.
@MainActor
enum ShellMenu {
    static let identifier = UIMenu.Identifier(ShellBrand.menuID)

    static func build(_ builder: UIMenuBuilder) {
        let model = ShellModel.shared
        guard builder.system == .main, model.signedIn else { return }
        let items: [UIMenuElement] = model.destinations.prefix(9).enumerated().map { i, item in
            UIKeyCommand(title: item.label, image: UIImage(systemName: ShellSymbols.symbol(for: item.id)),
                         action: #selector(AppDelegate.shellOpen(_:)), input: "\(i + 1)",
                         modifierFlags: .command, propertyList: item.id)
        }
        var tools: [UIMenuElement] = []
        if model.canSearch {
            tools.append(UIKeyCommand(title: ShellText.search, image: UIImage(systemName: "magnifyingglass"),
                                      action: #selector(AppDelegate.shellOpen(_:)), input: "k",
                                      modifierFlags: .command, propertyList: ShellScript.searchID))
        }
        tools.append(UICommand(title: ShellText.account, image: UIImage(systemName: "person.crop.circle"),
                               action: #selector(AppDelegate.shellOpen(_:)), propertyList: ShellScript.accountID))
        let menu = UIMenu(title: ShellText.goMenu, identifier: identifier, children: [
            UIMenu(options: .displayInline, children: items),
            UIMenu(options: .displayInline, children: tools)
        ])
        builder.remove(menu: identifier)
        builder.insertSibling(menu, afterMenu: .view)
    }
}

#if DEBUG
/// Debug-only hooks for simulator review; not compiled into release builds.
@MainActor
enum ShellDebug {
    static func readyHook(signedIn: Bool) {
        _ = signedIn
    }
}
#endif

@available(iOS 17.0, *)
private struct AppQuickAccessTip: Tip {
    var title: Text { Text("أقسام إضافية") }
    var message: Text? { Text("انتقل بين التحضير والمحاكاة ونتيجتك من أقسام التطبيق.") }
    var image: Image? { Image(systemName: "ellipsis.circle") }
    /// Once, ever: after one showing, a dismissal or leaving «المزيد» it never comes back.
    var options: [TipOption] { [Tips.MaxDisplayCount(1)] }
}

/// The hint is the first row of the «المزيد» list only: never an overlay or a popover, so it never covers the tab bar,
/// a navigation bar or the page, and it cannot block a `.sheet`. Shown once; closing it, tapping a row or leaving the
/// list retires it.
private struct AppQuickAccessTipRow: View {
    static func markDone() {
        if #available(iOS 17.0, *) { AppQuickAccessTip().invalidate(reason: .actionPerformed) }
    }

    var body: some View {
        if #available(iOS 17.0, *) {
            TipView(AppQuickAccessTip())
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                .simultaneousGesture(TapGesture().onEnded { Self.markDone() })
        }
    }
}

// MARK: - The rail's top capsule on web tabs (iPhone Duo closed)

/// A native screen brings its own toolbar, and on iPhone Duo closed the system lifts that toolbar into the
/// glass capsule at the top of the side tab bar. A tab that shows the web page has no toolbar, so its rail
/// lost the capsule. This gives a web tab a bare navigation stack whose only items are the rail buttons,
/// and only on Duo closed (UIKit's occlusion report): everywhere else the page keeps its own header, no second bar.
/// Tells the shell where the single web view is shown, so the page is marked (data-duo-rail) only in a web tab.
struct DuoRailPlace: ViewModifier {
    let id: String
    let place: DuoRailLogic.Place
    func body(content: Content) -> some View {
        content
            .onAppear { ShellModel.shared.enterRailPlace(id, place) }
            .onDisappear { ShellModel.shared.leaveRailPlace(id) }
    }
}

struct WebTabRail: ViewModifier {
    let on: Bool
    /// UIKit's Duo signal, never the window's shape (see DuoRailLogic).
    @ObservedObject private var shell = ShellModel.shared

    /// Duo closed (positive evidence: UIKit's occlusion report) and at least one button to draw.
    private var bar: Bool { shell.duoRailBar }

    func body(content: Content) -> some View {
        if on {
            // With the bar shown the page starts below it (TabsShell: DuoRailLogic.ignoresTopSafeArea) and drops its own
            // top inset (data-duo-rail), so nothing sits under the bar and there is no double gap. Without the bar
            // the page runs under the top edge exactly as before. On Duo closed the system lifts the items into the
            // rail capsule.
            NavigationStack {
                content
                    .toolbar {
                        if bar { ToolbarItemGroup(placement: .primaryAction) { ShellRailButtons() } }
                    }
                    .toolbar(bar ? .visible : .hidden, for: .navigationBar)
                    .toolbarBackground(.hidden, for: .navigationBar)
            }
        } else {
            content
        }
    }
}

// MARK: - The side bar's top capsule (iPhone Duo closed), as in الجدول

/// On Duo closed, SwiftUI places the tab icons along the side and this toolbar above them.
/// Explore remains available even when the page offers no quick search or notifications.
struct ShellRailButtons: View {
    /// Off where the screen already has its own bell (مجال).
    var bell = true
    /// Drawn by the Duo-open rail itself. Native screens' bars skip these while that rail is up (no duplicate controls).
    var inRail = false
    @ObservedObject private var shell = ShellModel.shared

    private var alerts: ShellNavItem? {
        let keys = ["notification", "alert", "inbox", "bell", "إشعار", "تنبيه"]
        return shell.destinations.first { item in
            !shell.tabs.contains(where: { $0.id == item.id })
                && keys.contains { item.id.lowercased().contains($0) || item.label.contains($0) }
        }
    }

    /// Whether this rail draws any button at all (DuoRailLogic.showsBar keeps an empty bar off the page).
    static func drawsAny(bell: Bool = true) -> Bool {
        let shell = ShellModel.shared
        return DuoRailLogic.showsBar(closed: true, search: shell.canSearch, guide: shell.signedIn,
                                alerts: bell && ShellRailButtons(bell: bell).alerts != nil)
    }

    var body: some View {
        if shell.customRail && !inRail {
            EmptyView()
        } else {
        if shell.sidebarHidden {
            Button {
                UISelectionFeedbackGenerator().selectionChanged()
                shell.revealSidebar?()
            } label: { Image(systemName: "sidebar.leading") }
            .accessibilityLabel(ShellText.say("القائمة", "Menu"))
        }
        if shell.canSearch {
            Button {
                UISelectionFeedbackGenerator().selectionChanged()
                shell.openSearch()
            } label: { Image(systemName: "magnifyingglass") }
            .accessibilityLabel("بحث")
        }
        if shell.signedIn && !shell.splitSidebarShown {
            Button {
                UISelectionFeedbackGenerator().selectionChanged()
                shell.open("/explore")
            } label: { Image(systemName: "square.grid.2x2") }
            .accessibilityLabel(ShellText.say("اكتشف وجاهة", "Explore WIJAHA"))
        }
        if bell, let alerts {
            Button {
                UISelectionFeedbackGenerator().selectionChanged()
                shell.open(alerts.id)
            } label: { Image(systemName: alerts.badge > 0 ? "bell.badge" : "bell") }
            .accessibilityLabel(alerts.badge > 0 ? "\(alerts.label)، \(alerts.badge) جديدة" : alerts.label)
        }
        }
    }
}
