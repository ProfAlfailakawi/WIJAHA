import Foundation

// MARK: - When the wrist taps for the event day (pure rules; the tap itself is the kit's `WatchKitHaptic.play`)
//
// Two taps per step at most: «تذكير» one minute before the step ends (only for a step longer than two minutes) and «نداء»
// when its time is up (the step overran, or it is time to move on). One event id each, so the same fact arriving twice,
// or a step re-read after a delay, never taps twice. A cue that passed more than `staleAfter` ago is consumed, never played.

struct WijahaEventCue: Equatable {
    let id: String
    let at: Date
    let kind: WatchHapticKind
}

enum WijahaEventCues {
    static let staleAfter: TimeInterval = WatchTimerCues.staleAfter

    /// `runKey` names the run (the first step's start in seconds); the step number and the moment finish the id.
    static func cues(for steps: [WatchItem], runKey: String) -> [WijahaEventCue] {
        var out: [WijahaEventCue] = []
        for (i, s) in steps.enumerated() {
            if s.end.timeIntervalSince(s.start) > 120 {
                out.append(WijahaEventCue(id: "wjev.\(runKey).\(i + 1).min", at: s.end.addingTimeInterval(-60), kind: .reminder))
            }
            out.append(WijahaEventCue(id: "wjev.\(runKey).\(i + 1).end", at: s.end, kind: .call))
        }
        return out.sorted { $0.at < $1.at }
    }

    static func runKey(_ steps: [WatchItem]) -> String {
        String(Int((steps.map(\.start).min() ?? .distantPast).timeIntervalSince1970))
    }

    /// `play`: the one current cue (the latest due one, if it is fresh). `consume`: every due cue, never to be played later.
    static func resume(_ cues: [WijahaEventCue], at now: Date, taken: Set<String>) -> (play: WijahaEventCue?, consume: [WijahaEventCue]) {
        let due = cues.filter { $0.at <= now && !taken.contains($0.id) }
        let current = due.last.flatMap { now.timeIntervalSince($0.at) <= staleAfter ? $0 : nil }
        return (current, due)
    }

    /// The next moment the watch should be woken for (a background refresh asks for it).
    static func nextWake(_ cues: [WijahaEventCue], after now: Date, taken: Set<String>) -> Date? {
        cues.filter { $0.at > now && !taken.contains($0.id) }.map(\.at).min()
    }
}

// MARK: - The speaking timer

enum WijahaSpeakingTimer {
    /// Targets offered on the wrist, in minutes.
    static let presets = [3, 5, 10]
    static let defaultMinutes = 5

    /// A unique session id per run: the kit's ledger remembers events, so a second run must never reuse the first's ids.
    static func sessionID(_ uuid: UUID = UUID()) -> String { "wjspeak.\(uuid.uuidString)" }

    static func cues(minutes: Int, session: String) -> WatchTimerCues {
        WatchTimerCues(target: TimeInterval(max(minutes, 1) * 60), session: session)
    }

    enum Stage: Equatable { case early, pastHalf, lastMinute, over }

    static func stage(elapsed: TimeInterval, target: TimeInterval) -> Stage {
        if elapsed >= target { return .over }
        if target > 120, elapsed >= target - 60 { return .lastMinute }
        return elapsed >= target / 2 ? .pastHalf : .early
    }

    /// The moments the screen must redraw (stage changes), so nothing redraws every second.
    static func redrawDates(start: Date, target: TimeInterval) -> [Date] {
        var d = [start, start.addingTimeInterval(target / 2)]
        if target > 120 { d.append(start.addingTimeInterval(target - 60)) }
        d.append(start.addingTimeInterval(target))
        return d
    }
}
