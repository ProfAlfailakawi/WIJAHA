import UIKit
import WebKit
import Capacitor

/// Native host for the web experience.
/// Adds the platform behaviours a browser tab does not give the user:
/// pull-to-refresh, edge-swipe back/forward, haptic confirmation, an offline
/// banner driven by NWPathMonitor, and state restoration of the last page
/// across launches and window resizes (iPad multitasking, iPhone Duo, Mac).
final class MainViewController: CAPBridgeViewController {

    private let refresh = UIRefreshControl()
    private let offlineBanner = OfflineBanner()
    private let network = NetworkWatcher()
    private static let lastURLKey = "apple.shell.lastURL"
    private var lastDuoGeometryPayload = ""

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView = webView else { return }
        // First, so that a replaced load is never mistaken for an outage (see LaunchGuard).
        LaunchGuard.install(on: webView) { [weak self] in self?.network.isOnline ?? true }
        NativePrint.install(on: webView, host: self)
        NativeBridge.install(on: webView, host: self)
        ShellScript.install(on: webView)
        DuoTextScale.attach(to: webView)
        DuoStandProbe.attach(to: webView)
        // «حسابٌ واحد»: Apple/Google sign-in sheet for linked accounts (iOS 17.4+ only; older iOS: the page hides the buttons).
        if #available(iOS 17.4, *) { IdentitySheetHandler.install(on: webView) }

        view.backgroundColor = UIColor(named: "ShellBackground") ?? .systemBackground
        webView.isOpaque = false
        webView.backgroundColor = view.backgroundColor
        webView.scrollView.backgroundColor = view.backgroundColor
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif

        refresh.addTarget(self, action: #selector(reloadPage), for: .valueChanged)
        webView.scrollView.refreshControl = refresh
        webView.addObserver(self, forKeyPath: #keyPath(WKWebView.url), options: .new, context: nil)
        // A reload keeps the URL, so the URL observer stays silent: the rail mark comes back at document start
        // (sessionStorage) and is re-synced, with the Duo geometry, once the load finishes (isLoading below).
        webView.configuration.userContentController.addUserScript(
            WKUserScript(source: DuoRailLogic.documentStartScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView.addObserver(self, forKeyPath: #keyPath(WKWebView.isLoading), options: .new, context: nil)

        offlineBanner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offlineBanner)
        NSLayoutConstraint.activate([
            offlineBanner.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 12),
            offlineBanner.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -12),
            offlineBanner.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -12)
        ])
        network.onChange = { [weak self] online in
            guard let self else { return }
            self.offlineBanner.setVisible(!online, animated: !UIAccessibility.isReduceMotionEnabled)
            if online, self.webView?.url?.scheme != "https" { self.reloadPage() }
        }
        network.start()
        restoreLastPage()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        publishDuoGeometry()
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        publishDuoGeometry()
    }

    /// UIKit is the source of truth for Duo's clock/battery column and hinge.
    /// The web layer keeps its existing conservative fallback on older iOS;
    /// on iOS 27.1+ these measured regions replace fixed device guesses.
    private func publishDuoGeometry() {
        guard #available(iOS 27.1, *) else { return }

        let occlusions = view.reservedRegions(kind: .occlusion).filter(\.isActive)
        let divisions = view.reservedRegions(kind: .division).filter(\.isActive)
        let bounds = view.bounds
        // The native shell's one Duo-closed signal (the rail's top capsule on web tabs). Asked of the window, not of
        // this view: with the tabs down the side the system already sets the page beside the clock column, so this
        // view's own reserved regions are empty on Duo closed and the capsule never showed over a web tab.
        // No window (the bridge view is being re-parented between shells): keep the last answer, so the bar
        // doesn't flicker off and on again.
        if let window = view.window {
            let windowDivisions = window.reservedRegions(kind: .division).filter(\.isActive).map(\.frame)
            let posture = DuoShellPosture.resolve(bounds: window.bounds, divisions: windowDivisions)
            let standFold = posture == .stand ? windowDivisions.first {
                $0.width > $0.height && $0.minY > window.bounds.minY && $0.maxY < window.bounds.maxY
            } : nil
            let columns = DuoRailLogic.sideColumns(window.reservedRegions(kind: .occlusion).filter(\.isActive).map(\.frame), in: window.bounds.size)
            let sideRail = DuoRailLogic.isClosed(occlusions: columns,
                                            divisions: window.reservedRegions(kind: .division).filter(\.isActive).map(\.frame),
                                            bounds: window.bounds.size)
            // Next turn of the main loop: this runs inside a layout pass the SwiftUI shell may be driving.
            DispatchQueue.main.async {
                if ShellModel.shared.duoPosture != posture { ShellModel.shared.duoPosture = posture }
                let top = standFold?.minY ?? 0, bottom = standFold?.maxY ?? 0
                if ShellModel.shared.duoStandTop != top { ShellModel.shared.duoStandTop = top }
                if ShellModel.shared.duoStandBottom != bottom { ShellModel.shared.duoStandBottom = bottom }
                if ShellModel.shared.duoSideRail != sideRail { ShellModel.shared.duoSideRail = sideRail }
            }
        }
        guard let webView else { return }

        func dictionary(_ region: UIView.ReservedRegion) -> [String: Any] {
            let frame = region.frame.intersection(bounds)
            return [
                "x": frame.minX,
                "y": frame.minY,
                "width": frame.width,
                "height": frame.height,
                "top": region.margins.top,
                "left": region.margins.left,
                "bottom": region.margins.bottom,
                "right": region.margins.right
            ]
        }

        // Report a hinge only when it lies inside this web view. The window's
        // midpoint can belong to the native sidebar instead.
        let verticalFold = divisions.map(\.frame).first {
            $0.height > $0.width && $0.minX > bounds.minX && $0.maxX < bounds.maxX
        }
        let foldX: CGFloat = verticalFold?.midX ?? 0

        let payload: [String: Any] = [
            "foldX": foldX,
            "width": bounds.width,
            "height": bounds.height,
            "safe": [
                "top": view.safeAreaInsets.top,
                "left": view.safeAreaInsets.left,
                "bottom": view.safeAreaInsets.bottom,
                "right": view.safeAreaInsets.right
            ],
            "occlusions": occlusions.map(dictionary),
            "divisions": divisions.map(dictionary)
        ]
        guard JSONSerialization.isValidJSONObject(payload),
              let data = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]),
              let json = String(data: data, encoding: .utf8),
              json != lastDuoGeometryPayload else { return }
        lastDuoGeometryPayload = json

        let script = """
        (() => {
          const native = \(json);
          const apply = () => {
            const root = document.documentElement;
            const sx = native.width > 0 ? root.clientWidth / native.width : 1;
            const sy = native.height > 0 ? window.innerHeight / native.height : sx;
            const right = native.occlusions
              .filter(r => r.width > 0 && r.height > 0 && r.x + r.width >= native.width - 1)
              .sort((a, b) => (b.width * b.height) - (a.width * a.height))[0];
            const division = native.divisions
              .filter(r => r.width > 0 && r.height > 0)
              .sort((a, b) => (b.width * b.height) - (a.width * a.height))[0];
            window.__DUO_NATIVE_GEOMETRY__ = native;
            if (native.foldX > 0) root.style.setProperty('--duo-fold-x', `${native.foldX * sx}px`);
            else root.style.removeProperty('--duo-fold-x');
            root.dataset.duoNativeRegions = 'true';
            root.style.setProperty('--duo-native-safe-top', `${native.safe.top * sy}px`);
            root.style.setProperty('--duo-native-safe-right', `${native.safe.right * sx}px`);
            root.style.setProperty('--duo-native-safe-bottom', `${native.safe.bottom * sy}px`);
            root.style.setProperty('--duo-native-safe-left', `${native.safe.left * sx}px`);
            root.style.setProperty('--duo-widget-w', `${right ? right.width * sx : 0}px`);
            root.style.setProperty('--duo-widget-h', `${right ? right.height * sy : 0}px`);
            root.style.setProperty('--duo-widget-gap', '0px');
            root.style.setProperty('--duo-native-division-x', `${division ? division.x * sx : 0}px`);
            root.style.setProperty('--duo-native-division-y', `${division ? division.y * sy : 0}px`);
            root.style.setProperty('--duo-native-division-w', `${division ? division.width * sx : 0}px`);
            root.style.setProperty('--duo-native-division-h', `${division ? division.height * sy : 0}px`);
            root.dispatchEvent(new CustomEvent('duonativegeometrychange', { detail: native }));
          };
          apply();
          requestAnimationFrame(apply);
          setTimeout(apply, 100);
        })();
        """
        webView.evaluateJavaScript(script) { _, error in
            #if DEBUG
            if let error {
                NSLog("[DuoGeometry] JavaScript bridge failed: %@", error.localizedDescription)
            } else {
                NSLog("[DuoGeometry] %@", json)
            }
            #endif
        }
    }

    /// Reopen the page the user was on (same host, https only) instead of the home page.
    private func restoreLastPage() {
        guard let saved = UserDefaults.standard.string(forKey: Self.lastURLKey),
              let savedURL = URL(string: saved), savedURL.scheme == "https",
              let base = bridge?.config.serverURL, savedURL.host == base.host,
              savedURL.path != "/" && !savedURL.path.isEmpty else { return }
        webView?.load(URLRequest(url: savedURL))
    }

    override func observeValue(forKeyPath keyPath: String?, of object: Any?, change: [NSKeyValueChangeKey: Any]?, context: UnsafeMutableRawPointer?) {
        if keyPath == #keyPath(WKWebView.isLoading) {
            // The first document (the site, or the offline page) has finished loading: the launch curtain may lift.
            if webView?.isLoading == false, webView?.url != nil { ShellModel.shared.webLoaded = true }
            if webView?.isLoading == false { resyncAfterLoad() }
            return
        }
        guard keyPath == #keyPath(WKWebView.url), let url = webView?.url, url.scheme == "https" else { return }
        // Navigation replaces the document and therefore its inline custom properties.
        // Republish after the new document has had a chance to create its root element.
        lastDuoGeometryPayload = ""
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in
            self?.publishDuoGeometry()
            ShellModel.shared.syncDuoRailAttribute(force: true)
        }
        UserDefaults.standard.set(url.absoluteString, forKey: Self.lastURLKey)
    }

    /// Any finished load, a same-URL reload included: the new document lost the geometry and the rail mark.
    private func resyncAfterLoad() {
        lastDuoGeometryPayload = ""
        publishDuoGeometry()
        ShellModel.shared.syncDuoRailAttribute(force: true)
    }

    @objc private func reloadPage() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        if let url = webView?.url, url.scheme == "https" {
            webView?.reload()
        } else if let server = bridge?.config.serverURL {
            webView?.load(URLRequest(url: server))
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in self?.refresh.endRefreshing() }
    }

    deinit {
        webView?.removeObserver(self, forKeyPath: #keyPath(WKWebView.url))
        webView?.removeObserver(self, forKeyPath: #keyPath(WKWebView.isLoading))
    }
}

/// window.print() is a silent no-op inside WKWebView. The page keeps calling it
/// (print stylesheets, dossiers, receipts); this bridges it to the native iOS
/// print sheet, which prints the page with its @media print rules and offers
/// "Save as PDF" through the share button.
enum NativePrint {
    static let handlerName = "nativePrint"
    private static var handler: Handler?

    static func install(on webView: WKWebView, host: UIViewController) {
        let controller = webView.configuration.userContentController
        controller.removeScriptMessageHandler(forName: handlerName)
        let h = Handler(webView: webView, host: host)
        handler = h
        controller.add(h, name: handlerName)
        let js = "window.print = function () { try { window.webkit.messageHandlers.\(handlerName).postMessage(1); } catch (e) {} };"
        controller.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: false))
    }

    private final class Handler: NSObject, WKScriptMessageHandler {
        weak var webView: WKWebView?
        weak var host: UIViewController?
        init(webView: WKWebView, host: UIViewController) { self.webView = webView; self.host = host }

        func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let webView, let host else { return }
            let controller = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = (webView.title?.isEmpty == false ? webView.title! : "Document")
            controller.printInfo = info
            controller.printFormatter = webView.viewPrintFormatter()
            let done: UIPrintInteractionController.CompletionHandler = { [weak webView] _, _, _ in
                webView?.evaluateJavaScript("window.dispatchEvent(new Event('afterprint'))", completionHandler: nil)
            }
            let anchor = CGRect(x: host.view.bounds.midX, y: host.view.safeAreaInsets.top + 8, width: 1, height: 1)
            controller.present(from: anchor, in: host.view, animated: true, completionHandler: done)
        }
    }
}
