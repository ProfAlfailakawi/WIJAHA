import AppIntents
import SwiftUI
import WatchKit

// MARK: - The two things that tap: the event day's cues and the speaking timer
//
// Every tap goes through the kit's single function `WatchKitHaptic.play`. Nothing here taps on a schedule of its own.
//
// Event day: «تذكير» a minute before a step ends, «نداء» when its time is up (see `WijahaEventCues`). The cues are
// consumed from a small ledger so one never repeats. They are played when the app is on screen, when the iPhone sends a
// reading, and when the system grants the background refresh this asks for at the next cue (the system decides the exact
// moment and may be late: a cue more than 30 seconds old is consumed, never played).
//
// Speaking timer: no extended runtime session. Apple offers four types (self-care, mindfulness, physical therapy and
// alarm) and none is a speech rehearsal; declaring one would misstate what the app does. The supported approach is used
// instead: while the timer runs the app stays in front (the person started it and the screen is theirs), the kit's
// `WatchKitTimerRunner` waits for each cue and taps once through the kit, and if the screen slept and the app wakes
// late, `WatchTimerCues.resume` plays at most the current cue.

@MainActor
final class WijahaEventHaptics {
    static let shared = WijahaEventHaptics()
    private static let takenKey = "wijaha.event.taken"
    private var loop: Task<Void, Never>?

    private var taken: Set<String> {
        get { Set(UserDefaults.standard.stringArray(forKey: Self.takenKey) ?? []) }
        set { UserDefaults.standard.set(Array(newValue.sorted().suffix(200)), forKey: Self.takenKey) }
    }

    /// Plays what is due now (once each), then asks for the next wake-up.
    func runDue(now: Date = Date()) async {
        guard let s = WatchVault.read(), s.status == .signedIn, WijahaWrist.isTrusted(s, at: now) else { return }
        let steps = WijahaWrist.steps(of: s)
        let cues = WijahaEventCues.cues(for: steps, runKey: WijahaEventCues.runKey(steps))
        let r = WijahaEventCues.resume(cues, at: now, taken: taken)
        if !r.consume.isEmpty { taken.formUnion(r.consume.map(\.id)) }
        if let play = r.play {
            WatchKitHaptic.fire(play.kind, eventID: play.id, at: now, zone: s.timeZone)
        }
        if let wake = WijahaEventCues.nextWake(cues, after: now, taken: taken) {
            WKApplication.shared().scheduleBackgroundRefresh(withPreferredDate: wake, userInfo: nil) { _ in }
        }
    }

    /// While the app is on screen: wait for the next cue and run again.
    func watchWhileVisible() {
        loop?.cancel()
        loop = Task { [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                await self.runDue()
                let steps = WatchVault.read().map(WijahaWrist.steps(of:)) ?? []
                let cues = WijahaEventCues.cues(for: steps, runKey: WijahaEventCues.runKey(steps))
                let wait = WijahaEventCues.nextWake(cues, after: Date(), taken: self.taken)?.timeIntervalSinceNow ?? 60
                try? await Task.sleep(nanoseconds: UInt64(min(max(wait, 1), 300) * 1_000_000_000))
            }
        }
    }

    func stopWatching() { loop?.cancel(); loop = nil }
}

@MainActor
final class WijahaSpeechSession: ObservableObject {
    static let shared = WijahaSpeechSession()

    enum State: Equatable {
        case idle
        case running(start: Date, minutes: Int)
        case finished(elapsed: TimeInterval, minutes: Int)
    }

    @Published private(set) var state: State = .idle
    @Published var minutes = WijahaSpeakingTimer.defaultMinutes
    private let runner = WatchKitTimerRunner()

    var isRunning: Bool { if case .running = state { return true }; return false }

    /// A new session id every run, so the kit's once-per-event ledger never silences a second run.
    func start(now: Date = Date()) {
        guard !isRunning else { return }
        let cues = WijahaSpeakingTimer.cues(minutes: minutes, session: WijahaSpeakingTimer.sessionID())
        runner.start(cues, at: now)
        state = .running(start: now, minutes: minutes)
    }

    func stop(now: Date = Date()) {
        guard case .running(let start, let m) = state else { return }
        runner.stop()
        state = .finished(elapsed: now.timeIntervalSince(start), minutes: m)
    }

    func reset() { if !isRunning { state = .idle } }

    func toggle() { isRunning ? stop() : start() }
}

// MARK: - The Action button (Apple Watch Ultra)

/// «ابدأ أو أوقف مؤقت الإلقاء»: one intent, offered as a shortcut. The person assigns it to the Action button in the
/// watch's Settings; it opens the app and starts the timer, or stops it if it is running.
struct ToggleSpeechTimerIntent: AppIntent {
    static let title: LocalizedStringResource = "ابدأ أو أوقف مؤقت الإلقاء"
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        WijahaSpeechSession.shared.toggle()
        return .result()
    }
}

struct WijahaWatchShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: ToggleSpeechTimerIntent(), phrases: ["مؤقت الإلقاء في \(.applicationName)", "Speaking timer in \(.applicationName)"],
                    shortTitle: "مؤقت الإلقاء", systemImageName: "timer")
    }
}
