import Foundation
#if canImport(ActivityKit) && os(iOS)
import ActivityKit
#endif

// MARK: - Live Activity: a practice simulation in progress
//
// Shared by the app and the widget extension (one file, two targets). Started when a practice simulation really
// starts, updated at each situation, and ended when the person leaves it or finishes it (a «report is ready» state
// then stays a few minutes). The app moves it itself; the server only ends a card the person walked away from, and
// knows nothing but the card's push token and this reading (src/server/live, apple/LIVE_ACTIVITY.md). No App Group.
// It carries the step, the number of steps, the start time and a language flag; the scenario title is a catalogue
// title, never the person's own words: their answers, feedback, scores and the overall result never reach the Lock
// Screen (the owner's decision: «report ready» only). Foundation only, so the unit tests run the rules.

struct WijahaLiveState: Codable, Hashable, Sendable {
    enum Phase: String, Codable, Sendable { case playing, finished }
    var phase: Phase
    /// The situation the person is on (1-based) and how many there are.
    var position: Int
    var total: Int
    var startedAt: Date
    var arabic: Bool

    /// The page's progress bar: the share of situations reached, 0...100 (all of it once finished).
    var percent: Int {
        if phase == .finished { return 100 }
        guard total > 0 else { return 20 }
        return Int((Double(min(max(position, 1), total)) / Double(total) * 100).rounded())
    }
}

enum WijahaLiveRules {
    /// A run left open stops claiming the Lock Screen after this long without a step.
    static let staleAfter: TimeInterval = 30 * 60
    /// How long «the report is ready» stays after the last situation.
    static let finishedStays: TimeInterval = 10 * 60
    /// The server ends a card whose reading did not change for this long (a force quit leaves nothing to end it).
    /// It is longer than `staleAfter`, so a card first shows «paused» and only then goes. Mirrors LIVE_ABANDON_AFTER_MS.
    static let serverEndsAfter: TimeInterval = 45 * 60
    /// Which card shows in the Dynamic Island when another app's card competes: a run in progress over a finished one.
    static func relevance(_ s: WijahaLiveState) -> Double { s.phase == .playing ? 60 : 30 }

    static func playing(position: Int, total: Int, startedAt: Date, arabic: Bool) -> WijahaLiveState {
        let t = max(total, 1)
        return WijahaLiveState(phase: .playing, position: min(max(position, 1), t), total: t, startedAt: startedAt, arabic: arabic)
    }

    /// Whether a state last touched at `touchedAt` still shows at `now` (Mac menu bar; same limits as the Lock Screen).
    static func stillShows(_ s: WijahaLiveState, touchedAt: Date, now: Date) -> Bool {
        now.timeIntervalSince(touchedAt) < (s.phase == .finished ? finishedStays : staleAfter)
    }

    static func finished(from s: WijahaLiveState) -> WijahaLiveState {
        var f = s; f.phase = .finished; f.position = s.total; return f
    }
}

// MARK: - Which run owns the card

/// One card for one run. A screen that is closing (`onDisappear`) or a late answer can belong to a run that is already
/// over while the next run has begun, so every move names its run and is ignored when it is not the current one.
/// Without this, a closing screen of run A ended the card of run B that had just begun.
struct WijahaLiveRunGuard: Equatable {
    private(set) var runId: String?
    private(set) var finished = false

    func owns(_ id: String?) -> Bool { id != nil && id == runId }

    /// A new run replaces whatever came before it.
    mutating func begin(_ id: String) { runId = id; finished = false }

    /// The card of `id` may move to another situation.
    func canUpdate(_ id: String?) -> Bool { owns(id) && !finished }

    /// The last situation of `id` was answered; false when that run is not the current one.
    mutating func finish(_ id: String?) -> Bool {
        guard owns(id), !finished else { return false }
        finished = true
        return true
    }

    /// The person left `id` before its end: true when its card must go now. A «report ready» card keeps its time.
    mutating func leave(_ id: String?) -> Bool {
        guard owns(id), !finished else { return false }
        runId = nil
        return true
    }

    /// Everything goes (sign-out, another person, the feature switched off).
    mutating func reset() { runId = nil; finished = false }
}

// MARK: - What the server is told

/// The two requests the app makes to its own server about a card (through the kit's native POST, not the page).
/// A flat object of strings: the same keys the server's `parseRegistration` reads (checked by wijaha-live-contract.json).
enum WijahaLiveWire {
    static let registerPath = "/api/live-activity/register"
    static let unregisterPath = "/api/live-activity/unregister"

    static func registration(activityID: String, token: String, state s: WijahaLiveState) -> [String: String] {
        [
            "activityId": activityID, "token": token,
            "position": String(s.position), "total": String(s.total),
            "startedAtMs": String(Int64((s.startedAt.timeIntervalSince1970 * 1000).rounded())),
            "arabic": s.arabic ? "1" : "0",
        ]
    }
}

// MARK: - The card's words (shared by the Lock Screen, the island, the watch view and VoiceOver)

enum WijahaLiveWords {
    static func label(_ s: WijahaLiveState, stale: Bool) -> String {
        if s.phase == .finished { return s.arabic ? "اكتملت المحاكاة" : "Simulation complete" }
        if stale { return s.arabic ? "المحاكاة متوقفة" : "Simulation paused" }
        return s.arabic ? "محاكاة جارية" : "Simulation in progress"
    }
    static func step(_ s: WijahaLiveState) -> String {
        s.arabic ? "الموقف \(s.position) من \(s.total)" : "Situation \(s.position) of \(s.total)"
    }
    static func ready(_ arabic: Bool) -> String { arabic ? "تقرير الأداء جاهز" : "Your report is ready" }
    static func old(_ arabic: Bool) -> String { arabic ? "افتح وجاهة لمتابعة المحاكاة" : "Open WIJAHA to continue" }
    static func elapsed(_ arabic: Bool) -> String { arabic ? "المدة" : "Time" }
    static func open(_ arabic: Bool) -> String { arabic ? "افتح" : "Open" }
    static func report(_ arabic: Bool) -> String { arabic ? "شاهد التقرير" : "View report" }
    static func hide(_ arabic: Bool) -> String { arabic ? "إخفاء" : "Hide" }
    /// The brand, in the card's language: the small views carry it as text, not as a drawing.
    static func brand(_ arabic: Bool) -> String { arabic ? "وجاهة" : "WIJAHA" }

    /// One sentence for the whole card (VoiceOver). Never the scenario's title: it can be read aloud on a locked phone.
    static func spoken(_ s: WijahaLiveState, stale: Bool) -> String {
        var parts = [brand(s.arabic), label(s, stale: stale)]
        if s.phase == .finished { parts.append(ready(s.arabic)) }
        else { parts.append(step(s)); if stale { parts.append(old(s.arabic)) } }
        return parts.filter { !$0.isEmpty }.joined(separator: s.arabic ? "، " : ". ")
    }
}

#if canImport(ActivityKit) && os(iOS)
@available(iOS 16.1, *)
struct WijahaLiveAttributes: ActivityAttributes {
    typealias ContentState = WijahaLiveState
    /// The scenario's catalogue title, in the language it was started in.
    var scenarioTitle: String
    /// The run's own opaque id: «شاهد التقرير» opens that run's report. It says nothing about the person.
    var runId: String
}
#endif
