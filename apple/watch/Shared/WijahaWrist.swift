import Foundation

// MARK: - What WIJAHA says on the wrist (the reading, both ends)
//
// The iPhone builds one `WatchSnapshot` (the shared kit's wire format) from data the app already holds:
//   • the event-day run sheet the page pinned (`WijahaMomentRun`: step times already shifted by the page's delays, and the
//     catalogue's step names). Read-only on the wrist: the page owns the sheet, so «التالي» and «تأخير» are phone actions;
//   • three plain counts (recent projects, practised today, the streak) that the widgets already store;
//   • for an expert or administrator, how many service requests are new (a number, never who asked or what).
// The kit's `WatchItem` carries each step (`source` = "step:NN", `count` = its number); everything else rides in `term`
// as `w1;d=15;x=3;pj=2;pt=1;ps=5`. Foundation only, so the unit tests run it. Never on the wrist: guests, titles typed by
// the person, venues, scores, project titles, which emergency is open.

struct WijahaWristFacts: Equatable {
    /// The delay the organiser added, in minutes (negative: moved earlier).
    var delayMin = 0
    /// New service requests; nil for everyone who is not an expert.
    var newRequests: Int?
    /// How many recent projects the person has (never their titles), 0 to 3.
    var projects = 0
    var practisedToday = false
    var streak = 0

    static let tag = "w1"

    var term: String {
        var parts = [Self.tag, "d=\(min(max(delayMin, -240), 600))", "pj=\(min(max(projects, 0), 3))", "pt=\(practisedToday ? 1 : 0)", "ps=\(min(max(streak, 0), 99))"]
        if let n = newRequests { parts.insert("x=\(min(max(n, 0), 999))", at: 2) }
        return parts.joined(separator: ";")
    }

    init(delayMin: Int = 0, newRequests: Int? = nil, projects: Int = 0, practisedToday: Bool = false, streak: Int = 0) {
        self.delayMin = delayMin; self.newRequests = newRequests; self.projects = projects
        self.practisedToday = practisedToday; self.streak = streak
    }

    /// Anything that is not this version's term reads as «no facts» (the plain «open on iPhone» state), never as a guess.
    init?(term: String) {
        let parts = term.split(separator: ";").map(String.init)
        guard parts.first == Self.tag else { return nil }
        var f = WijahaWristFacts()
        for p in parts.dropFirst() {
            let kv = p.split(separator: "=", maxSplits: 1).map(String.init)
            guard kv.count == 2, let n = Int(kv[1]) else { continue }
            switch kv[0] {
            case "d": f.delayMin = min(max(n, -240), 600)
            case "x": f.newRequests = min(max(n, 0), 999)
            case "pj": f.projects = min(max(n, 0), 3)
            case "pt": f.practisedToday = n == 1
            case "ps": f.streak = min(max(n, 0), 99)
            default: break
            }
        }
        self = f
    }
}

/// One step of the run sheet as the phone hands it over.
struct WijahaEventStep: Equatable {
    var title: String
    var start: Date
    var end: Date
}

// MARK: - The iPhone side

enum WijahaWristBuilder {
    static let stepPrefix = "step:"

    /// A signed-in reading. `steps` is empty when no event is pinned. At most 24 steps exist (< the kit's 60).
    static func snapshot(steps: [WijahaEventStep], facts: WijahaWristFacts, readAt: Date, now: Date, zone: TimeZone) -> WatchSnapshot {
        let items = steps.prefix(24).enumerated().map { i, s in
            WatchItem(id: "step-\(i + 1)", source: stepPrefix + String(format: "%02d", i + 1), title: s.title, code: "", place: "",
                      start: s.start, end: s.end, count: i + 1)
        }
        return .make(readAt: readAt, sentAt: now, zone: zone, term: facts.term, weekend: false, all: items, badge: nil)
    }
}

// MARK: - The wrist side

/// Where the event is now, from the steps alone (the same rule as `statusAt` in src/shared/tools/live.ts).
struct WijahaEventNow: Equatable {
    enum Phase: String, Equatable { case before, running, between, done }
    let phase: Phase
    /// 0-based: the running step, else the next one (the last one when done).
    let index: Int
    let total: Int
    let title: String
    /// The step after the running one (or after the gap).
    let nextTitle: String?
    let start: Date
    let end: Date
    let delayMin: Int

    var number: Int { index + 1 }
    /// What a countdown counts to: the end of the running step, else the start of the next one. Nil when over.
    var target: Date? {
        switch phase {
        case .running: return end
        case .before, .between: return start
        case .done: return nil
        }
    }
}

enum WijahaFace: Equatable {
    case event(WijahaEventNow)
    case requests(Int)
    case practice(practisedToday: Bool, streak: Int)
    /// Nothing to say yet, signed out, or an old reading: the kit's states.
    case state(WatchDay)
}

enum WijahaWrist {
    /// «انتهت الفعالية» stays this long after the last step, then the event is forgotten (the Lock Screen card's own linger).
    static let eventLinger: TimeInterval = 10 * 60

    static func steps(of s: WatchSnapshot) -> [WatchItem] {
        s.items.filter { $0.source.hasPrefix(WijahaWristBuilder.stepPrefix) }.sorted { ($0.count, $0.id) < ($1.count, $1.id) }
    }

    static func facts(of s: WatchSnapshot?) -> WijahaWristFacts {
        s.flatMap { WijahaWristFacts(term: $0.term) } ?? WijahaWristFacts()
    }

    static func event(_ s: WatchSnapshot?, at now: Date) -> WijahaEventNow? {
        guard let s, s.status == .signedIn else { return nil }
        let list = steps(of: s)
        guard !list.isEmpty else { return nil }
        let count = list.count
        let delay = facts(of: s).delayMin
        let last = list.map(\.end).max() ?? now
        func make(_ phase: WijahaEventNow.Phase, _ i: Int) -> WijahaEventNow {
            let after = i + 1 < count ? list[i + 1].title : nil
            return WijahaEventNow(phase: phase, index: i, total: count, title: list[i].title, nextTitle: after,
                                  start: list[i].start, end: list[i].end, delayMin: delay)
        }
        if let i = list.firstIndex(where: { $0.start <= now && now < $0.end }) { return make(.running, i) }
        if let i = list.firstIndex(where: { $0.start > now }) {
            return make(list[0].start > now ? .before : .between, i)
        }
        // Over. It stays a few minutes, then it is as if there were no event.
        return now.timeIntervalSince(last) <= eventLinger ? make(.done, count - 1) : nil
    }

    /// A reading older than this is too old to count from (the kit's `counterTrustFor`, twelve hours).
    static let trustFor: TimeInterval = 12 * 3600

    static func isTrusted(_ s: WatchSnapshot, at now: Date) -> Bool {
        max(now.timeIntervalSince(s.readAt), 0) <= trustFor
    }

    /// The one thing the face shows: the event first, then new requests, then the day's practice.
    static func face(_ s: WatchSnapshot?, at now: Date) -> WijahaFace {
        guard let s else { return .state(.waiting) }
        if s.status == .signedOut { return .state(.signedOut) }
        if isTrusted(s, at: now), let e = event(s, at: now) { return .event(e) }
        // Counts belong to the day they were read on; an older one is not shown as today's.
        guard s.isCurrent(at: now) else { return .state(.stale(s.readAt)) }
        let f = facts(of: s)
        if let n = f.newRequests, n > 0 { return .requests(n) }
        return .practice(practisedToday: f.practisedToday, streak: f.streak)
    }

    /// When what the faces say changes: every step boundary, a minute before each, the linger's end, midnight.
    static func timelineDates(_ s: WatchSnapshot?, from now: Date, limit: Int = 60) -> [Date] {
        guard let s else { return [now] }
        var dates: Set<Date> = [s.nextDay(after: now)]
        let list = steps(of: s)
        for i in list { dates.formUnion([i.start, i.end, i.end.addingTimeInterval(-60), i.start.addingTimeInterval(-3600)]) }
        if let last = list.map(\.end).max() { dates.insert(last.addingTimeInterval(eventLinger)) }
        return [now] + dates.filter { $0 > now }.sorted().prefix(max(limit - 1, 0))
    }

    /// How much the Smart Stack wants the widget: 1 while a step runs, high near the start, low otherwise.
    static func relevance(_ s: WatchSnapshot?, at now: Date) -> Float {
        switch face(s, at: now) {
        case .event(let e):
            switch e.phase {
            case .running: return 1
            case .between: return 0.9
            case .before: return e.start.timeIntervalSince(now) <= 3600 ? 0.8 : 0.5
            case .done: return 0.2
            }
        case .requests: return 0.4
        default: return 0
        }
    }

    /// The spans the Smart Stack should consider: from 45 minutes before the first step until the last ends.
    static func relevantSpans(_ s: WatchSnapshot?, from now: Date) -> [DateInterval] {
        guard let s, s.status == .signedIn else { return [] }
        let list = steps(of: s)
        guard let first = list.map(\.start).min(), let last = list.map(\.end).max(), last > now else { return [] }
        return [DateInterval(start: max(first.addingTimeInterval(-45 * 60), now), end: last)]
    }
}
