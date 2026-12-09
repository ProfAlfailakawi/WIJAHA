import AppKit
import SwiftUI

// MARK: - «وجاهة الآن» in the menu bar
//
// The simulation running in a window (its situation, the count and the elapsed time), «the report is ready» once
// it ends, else the latest result this Mac has shown. Everything comes from what the app already holds in memory
// or in the signed-in person's sealed store; nothing is fetched here. No price, no answer, no feedback text.

@MainActor
final class WMacLiveStatus: ObservableObject {
    static let shared = WMacLiveStatus()
    @Published private(set) var title = ""
    @Published private(set) var state: WijahaLiveState?
    @Published private(set) var touchedAt = Date.distantPast

    func begin(title: String, state: WijahaLiveState) { self.title = title; self.state = state; touchedAt = Date() }
    func update(_ state: WijahaLiveState) { self.state = state; touchedAt = Date() }
    func clear() { state = nil; title = "" }

    /// The same timing rules as the iPhone's Live Activity: a run left open stops showing after 30 minutes
    /// without a step, and «the report is ready» stays 10 minutes.
    func current(at now: Date) -> WijahaLiveState? {
        guard let state, WijahaLiveRules.stillShows(state, touchedAt: touchedAt, now: now) else { return nil }
        return state
    }
}

struct WMacMenuBarLabel: View {
    @ObservedObject private var live = WMacLiveStatus.shared
    var body: some View {
        let running = live.current(at: Date())?.phase == .playing
        Image(systemName: running ? "person.2.wave.2.fill" : "person.2.wave.2")
            .accessibilityLabel(KitConfig.say(running ? "وجاهة: تدريب جارٍ" : "وجاهة الآن", running ? "WIJAHA: practice running" : "WIJAHA now"))
    }
}

struct WMacMenuBarStatus: View {
    @ObservedObject private var live = WMacLiveStatus.shared
    @ObservedObject private var native = WijahaNative.shared
    @ObservedObject private var results = WMacResultsStore.shared
    @Environment(\.openWindow) private var openWindow

    private var ar: Bool { native.arabic }
    private func t(_ a: String, _ e: String) -> String { ar ? a : e }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            TimelineView(.periodic(from: .now, by: 30)) { context in
                if let s = live.current(at: context.date) { simulation(s) } else { latest }
            }
            Divider()
            footer
        }
        .padding(14)
        .frame(width: 330)
        .tint(WMacStyle.gold)
        .environment(\.layoutDirection, ar ? .rightToLeft : .leftToRight)
        .environment(\.locale, Locale(identifier: ar ? "ar-u-nu-latn" : "en"))
        .onAppear { results.reload() }
    }

    private func simulation(_ s: WijahaLiveState) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(s.phase == .playing ? t("تدريب جارٍ", "Practice in progress") : t("التقرير جاهز", "Report ready"))
                .font(WMacStyle.eyebrow).foregroundStyle(WMacStyle.goldInk)
            if !live.title.isEmpty { Text(live.title).font(.headline).lineLimit(2) }
            ProgressView(value: Double(s.percent), total: 100)
            HStack {
                Text(s.phase == .playing ? t("الموقف \(s.position) من \(s.total)", "Situation \(s.position) of \(s.total)")
                                         : t("انتهت المواقف كلها", "All situations done"))
                    .font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                Spacer()
                if s.phase == .playing {
                    Text(s.startedAt, style: .timer).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var latest: some View {
        if !native.isSignedIn {
            Text(t("سجّل الدخول في وجاهة لتظهر تدريباتك هنا.", "Sign in to WIJAHA to see your practice here."))
                .font(.callout).foregroundStyle(.secondary)
        } else if let r = results.items.first {
            VStack(alignment: .leading, spacing: 4) {
                Text(t("آخر نتيجة", "Latest result")).font(WMacStyle.eyebrow).foregroundStyle(WMacStyle.goldInk)
                Text(r.title(arabic: ar)).font(.headline).lineLimit(2)
                HStack {
                    if let avg = r.average { Text(verbatim: "\(avg)٪").font(KitTheme.number(.title3)) }
                    Spacer()
                    Text(r.savedAt, style: .date).font(.caption).foregroundStyle(.secondary)
                }
            }
            .accessibilityElement(children: .combine)
        } else {
            Text(t("لا تدريب جارٍ الآن. ابدأ محاكاة لتتابعها من هنا.", "No practice running. Start a simulation to follow it here."))
                .font(.callout).foregroundStyle(.secondary)
        }
    }

    private var footer: some View {
        HStack(spacing: 8) {
            Button { show(nil) } label: { Label(t("افتح وجاهة", "Open WIJAHA"), systemImage: "macwindow") }
            Spacer()
            Button { show(.home) } label: { Label(t("اسأل", "Ask"), systemImage: "square.and.pencil") }
            Button { show(.practice) } label: { Label(t("تدرّب", "Practice"), systemImage: "figure.wave") }
        }
        .buttonStyle(.bordered)
        .controlSize(.small)
    }

    /// Brings the window in front forward (the app's windows are a WindowGroup: `openWindow` would add another one), and
    /// opens a window only when none is open. A section asked for before the new window exists waits for it.
    private func show(_ section: WMacSection?) {
        // An open window's own NSWindow (each window hands it to its model).
        let existing = WMacPages.withOpenWindow?.window
        if let section { WMacPages.open(section) }
        if let window = existing {
            if window.isMiniaturized { window.deminiaturize(nil) }
            window.makeKeyAndOrderFront(nil)
        } else {
            openWindow(id: "main")
        }
        NSApplication.shared.activate(ignoringOtherApps: true)
    }
}
