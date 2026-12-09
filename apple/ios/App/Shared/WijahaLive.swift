import Foundation
#if canImport(ActivityKit) && os(iOS)
import ActivityKit
#endif

// MARK: - Live Activity: a practice simulation in progress
//
// Shared by the app and the widget extension (one file, two targets). Started when a practice simulation really
// starts, updated at each situation, and ended when the person leaves it or finishes it (a «report is ready» state
// then stays a few minutes). Local only: no push token, no server, no App Group. It carries the step, the number of
// steps, the start time and a language flag; the scenario title is a catalogue title, never the person's own words:
// their answers, feedback and scores never reach the Lock Screen. Foundation only, so the unit tests run the rules.

struct WijahaLiveState: Codable, Hashable {
    enum Phase: String, Codable { case playing, finished }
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

#if canImport(ActivityKit) && os(iOS)
@available(iOS 16.1, *)
struct WijahaLiveAttributes: ActivityAttributes {
    typealias ContentState = WijahaLiveState
    /// The scenario's catalogue title, in the language it was started in.
    var scenarioTitle: String
}
#endif
