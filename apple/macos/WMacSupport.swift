import SwiftUI
import WebKit

// MARK: - What the shared iOS screens expect from their host, answered by the Mac app

/// The page the shared native screens talk to (WijahaNative, WijahaWebTransport): the focused window's web view.
@MainActor
enum WijahaPageLink {
    static var webView: WKWebView? { WMacPages.current?.webView }
    static func run(_ js: String) { WMacPages.current?.webView.evaluateJavaScript(js, completionHandler: nil) }
    static func quote(_ s: String) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: [s])) ?? Data("[\"\"]".utf8)
        return String(String(decoding: data, as: UTF8.self).dropFirst().dropLast())
    }
}

/// Every open window registers its model; the one in front answers for the shared screens.
@MainActor
enum WMacPages {
    private final class Box { weak var model: WMacWindowModel?; init(_ m: WMacWindowModel) { model = m } }
    private static var all: [Box] = []
    private(set) static weak var focused: WMacWindowModel?

    static func register(_ model: WMacWindowModel) {
        all.removeAll { $0.model == nil }
        if !all.contains(where: { $0.model === model }) { all.append(Box(model)) }
        if focused == nil { focused = model }
    }
    static func focus(_ model: WMacWindowModel) { focused = model }

    /// The model whose window is still open: the focused one first, else any other.
    static var withOpenWindow: WMacWindowModel? {
        func open(_ m: WMacWindowModel?) -> Bool { m?.window.map { $0.isVisible || $0.isMiniaturized } ?? false }
        if open(focused) { return focused }
        return all.lazy.compactMap(\.model).first(where: { open($0) })
    }

    /// A section asked for while no window is open (the menu bar): the next window to start takes it.
    private static var pending: WMacSection?
    static func open(_ section: WMacSection) {
        if let model = withOpenWindow { model.select(section) } else { pending = section }
    }
    static func takePending() -> WMacSection? {
        defer { pending = nil }
        return pending
    }
    static var current: WMacWindowModel? { focused ?? all.lazy.compactMap(\.model).first }
}

/// Live Activities are an iPhone feature: on the Mac the same calls feed the menu bar's «وجاهة الآن»
/// (WMacLiveStatus), in memory only. Step, count, start time and the catalogue title; never an answer or score.
@MainActor
enum WijahaLive {
    /// A closing screen of an earlier run must not clear the next run's line (same rule as the iPhone card).
    private static var run = WijahaLiveRunGuard()
    static func begin(title: String, runId: String, state: WijahaLiveState) { run.begin(runId); WMacLiveStatus.shared.begin(title: title, state: state) }
    static func update(runId: String?, _ state: WijahaLiveState) { if run.canUpdate(runId) { WMacLiveStatus.shared.update(state) } }
    static func finish(runId: String?, _ state: WijahaLiveState) { if run.finish(runId) { WMacLiveStatus.shared.update(WijahaLiveRules.finished(from: state)) } }
    static func leave(runId: String?) { if run.leave(runId) { WMacLiveStatus.shared.clear() } }
}

// MARK: - وجاهة on the Mac: the web's own tokens (DESIGN.md), nothing new

enum WMacStyle {
    /// --gold: hairlines, rules, the focus ring and progress only (never a surface).
    static var gold: Color { WijahaTheme.gold }
    static var goldInk: Color { WijahaTheme.goldInk }
    static var ink: Color { KitTheme.textPrimary }
    /// The page title's ceremonial face (Amiri on the web; the system serif on the Mac).
    static func pageTitle(_ size: CGFloat = 32) -> Font { .system(size: size, weight: .bold, design: .serif) }
    static let eyebrow = Font.system(size: 13, weight: .bold)
}

/// The web's 44×2 gold rule under a page title.
struct WMacTitleRule: View {
    var body: some View { Capsule().fill(WMacStyle.gold).frame(width: 44, height: 2).accessibilityHidden(true) }
}

/// A Mac card that answers the pointer: a gold hairline and a slight lift (no movement with Reduce Motion).
struct WMacHoverCard: ViewModifier {
    @State private var hover = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func body(content: Content) -> some View {
        content
            .overlay(RoundedRectangle(cornerRadius: KitTheme.Radius.m, style: .continuous)
                .strokeBorder(WMacStyle.gold.opacity(hover ? 0.9 : 0), lineWidth: 1))
            .scaleEffect(hover && !reduceMotion ? 1.012 : 1)
            .shadow(color: .black.opacity(hover ? 0.08 : 0), radius: 16, y: 8)
            .animation(KitMotion.animation(.easeOut(duration: 0.15), reduce: reduceMotion), value: hover)
            .onHover { hover = $0 }
    }
}
extension View { func wmacHoverCard() -> some View { modifier(WMacHoverCard()) } }
