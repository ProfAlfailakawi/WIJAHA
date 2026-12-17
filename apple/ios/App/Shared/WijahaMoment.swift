import Foundation
#if canImport(ActivityKit) && os(iOS)
import ActivityKit
#endif

// MARK: - The moment cards: event day, the plan being written, the exam in progress
//
// Phase 5 of the Live Activity plan (the owner's final prompt, section 6.12), built on the shared LiveActivityKit calm charter.
// Shared by the app, the widget extension and the unit tests (Foundation and the kit's calm rules only: no UIKit, no SwiftUI).
//
// What a card may carry. The Lock Screen and the island show: a stage or step name from a fixed catalogue (the event templates
// of src/shared/tools/live.ts, the three stages of the plan), a count («Step 4 of 9»), a countdown, a delay in minutes, the
// words «emergency plan open», the «+N» chip. They never carry a guest, a title, a venue, a score, an answer, a question, the
// text of a plan, or which emergency was opened. The names of the steps are the page's catalogue strings, written into the
// card's static attributes on the phone; the server never sees them.
//
// One card for one person. The practice simulation's card (WijahaLive.swift) and these cards compete through the kit's
// `LivePriorityEngine` (see `WijahaMomentRules.candidate`); only the one on top is on the Lock Screen, the rest are the «+N».

enum WijahaMomentKind: String, Codable, CaseIterable, Sendable {
    case eventDay = "eventday"
    case plan
    case quiz
    case speech
}

/// The kinds the app registers with the calm kit (hide memory, the person's switches, the counters). Static labels.
enum WijahaCardKinds {
    static let eventDay = WijahaMomentKind.eventDay.rawValue
    static let practice = "practice"
    static let plan = WijahaMomentKind.plan.rawValue
    static let quiz = WijahaMomentKind.quiz.rawValue
    static let speech = WijahaMomentKind.speech.rawValue
    static let all: Set<String> = [eventDay, practice, plan, quiz, speech]
    /// The only kind that ever makes a sound: the instant the event itself starts.
    static let withAlert: Set<String> = [eventDay]
}

// MARK: - What the card says now

struct WijahaMomentState: Codable, Hashable, Sendable {
    enum Phase: String, Codable, Sendable {
        /// Event day: before the first step, a step running, a gap between two steps, the sheet is over.
        case before, running, between, done
        /// The plan being written: working, then ready.
        case working, ready
        /// The exam: the person is answering.
        case answering
    }
    var phase: Phase
    /// Event day: the current (or next) step, 0-based. Plan: the current stage, 0-based. Exam: the question, 0-based.
    var index: Int
    var count: Int
    /// Event day: what the countdown counts to (the end of the step, or the start of the next one). nil when over.
    var target: Date?
    /// Event day: the first step's start and the last step's end (the line's two ends). Others: nil.
    var since: Date?
    var until: Date?
    /// Event day: the delay the organiser added, in minutes (0 when none).
    var delayMin: Int
    /// Event day: a contingency plan is open. A yes or no: which one is never carried.
    var emergency: Bool
    /// How many other moments wait behind this card (the «+N» chip).
    var others: Int
    var arabic: Bool

    init(phase: Phase, index: Int, count: Int, target: Date? = nil, since: Date? = nil, until: Date? = nil,
         delayMin: Int = 0, emergency: Bool = false, others: Int = 0, arabic: Bool) {
        self.phase = phase
        self.index = index
        self.count = count
        self.target = target
        self.since = since
        self.until = until
        self.delayMin = delayMin
        self.emergency = emergency
        self.others = others
        self.arabic = arabic
    }

    /// The card is in its last state: it stays a few minutes and then goes.
    var isFinal: Bool { phase == .done || phase == .ready }
}

#if canImport(ActivityKit) && os(iOS)
@available(iOS 16.1, *)
struct WijahaMomentAttributes: ActivityAttributes {
    typealias ContentState = WijahaMomentState
    /// `WijahaMomentKind.rawValue`.
    var kind: String
    /// The moment's own opaque id (hide memory and the report link use it). It says nothing about the person.
    var runId: String
    /// Event day: the steps' names, in the card's language, from the catalogue. Plan: the stage names. Exam: empty.
    var titles: [String]
}
#endif

// MARK: - The event's run sheet

/// The run sheet as times. The page builds it (`buildSchedule` and `applyDelay` of src/shared/tools/live.ts) and the app and
/// the server only follow it. `evaluate` is the same rule as `statusAt` there and as `evaluate` in src/server/live/eventDay.ts
/// (the contract test compares the three).
struct WijahaEventSchedule: Equatable, Sendable {
    struct Step: Equatable, Sendable {
        var start: Date
        var end: Date
    }
    enum Phase: String, Sendable { case before, running, between, done }
    struct Evaluation: Equatable, Sendable {
        var phase: Phase
        var index: Int
        var count: Int
        var target: Date?
        var since: Date
        var until: Date
        /// When the state changes next (the card must be rewritten then); nil when over.
        var nextChange: Date?
    }

    var templateId: String
    var steps: [Step]

    static let maxSteps = 24
    static let maxStep: TimeInterval = 6 * 3600
    static let maxSpan: TimeInterval = 20 * 3600
    /// A card may be pinned this long before the first step (the system ends a card after eight hours).
    static let pinWindow: TimeInterval = 6 * 3600

    init(templateId: String, steps: [Step]) {
        self.templateId = templateId
        self.steps = steps
    }

    /// `«s-e,s-e,…»`, seconds since 1970, one pair per step: the page's message and the server's registration. Anything that
    /// does not fit the same rules the server applies is refused whole.
    init?(templateId: String, wire: String) {
        guard Self.validTemplate(templateId), wire.range(of: #"^\d{10}-\d{10}(,\d{10}-\d{10}){0,23}$"#, options: .regularExpression) != nil else { return nil }
        let steps = wire.split(separator: ",").compactMap { pair -> Step? in
            let p = pair.split(separator: "-")
            guard p.count == 2, let s = Double(p[0]), let e = Double(p[1]) else { return nil }
            return Step(start: Date(timeIntervalSince1970: s), end: Date(timeIntervalSince1970: e))
        }
        self.init(templateId: templateId, steps: steps)
        guard self.steps.count == wire.split(separator: ",").count, isSound else { return nil }
    }

    static func validTemplate(_ id: String) -> Bool {
        id.range(of: #"^[a-z0-9-]{1,40}$"#, options: .regularExpression) != nil
    }

    /// Each step has a length, they keep their order, nothing is longer than the system could keep.
    var isSound: Bool {
        guard !steps.isEmpty, steps.count <= Self.maxSteps else { return false }
        for (i, s) in steps.enumerated() {
            guard s.start < s.end, s.end.timeIntervalSince(s.start) <= Self.maxStep else { return false }
            if i > 0, s.start < steps[i - 1].start { return false }
        }
        return until.timeIntervalSince(since) <= Self.maxSpan
    }

    var wire: String {
        steps.map { "\(Int($0.start.timeIntervalSince1970.rounded()))-\(Int($0.end.timeIntervalSince1970.rounded()))" }.joined(separator: ",")
    }

    var since: Date { steps.first?.start ?? .distantPast }
    var until: Date { steps.map(\.end).max() ?? .distantPast }

    func evaluate(at now: Date) -> Evaluation {
        let count = steps.count
        let since = self.since, until = self.until
        func done() -> Evaluation {
            Evaluation(phase: .done, index: max(0, count - 1), count: count, target: nil, since: since, until: until, nextChange: nil)
        }
        guard count > 0, now < until else { return done() }
        if let i = steps.firstIndex(where: { $0.start <= now && now < $0.end }) {
            return Evaluation(phase: .running, index: i, count: count, target: steps[i].end, since: since, until: until, nextChange: steps[i].end)
        }
        guard let next = steps.firstIndex(where: { $0.start > now }) else { return done() }
        return Evaluation(phase: now < since ? .before : .between, index: next, count: count, target: steps[next].start,
                          since: since, until: until, nextChange: steps[next].start)
    }

    /// Whether it may be pinned at `now`: not before the window, not long after it is over.
    func canPin(at now: Date) -> Bool {
        now >= since.addingTimeInterval(-Self.pinWindow) && now < until
    }
}

// MARK: - Season (phase 10, charter 4.6)
//
// Only Ramadan, computed on the device (kit `LiveSeasonCalendar`, no network, no server field). WIJAHA injects no exam or competition
// windows: its event-day countdown is the person's own schedule, not a season. The touch is one small moon beside the brand on the Lock
// Screen card; text, order, layout and the gold/navy face are unchanged. There is NO celebration here: charter 4.4 names four happy
// endings (delivered, tested, recovered, handed in) and none is a WIJAHA card. A finished plan or a last question stays still.
enum WijahaSeason {
    /// Hard kill flag: one line to turn the season touch off in a build. (WIJAHA has no Live Activity control page and no App Group,
    /// so there is no in-app switch the card could read; this flag is the switch.)
    static let enabled = true

    /// The season's look for `now`, or nil. A stale card, a dimmed Always-On screen and an accessibility-size card never show it.
    static func visual(now: Date, stale: Bool = false, dim: Bool = false, big: Bool = false, enabled: Bool = WijahaSeason.enabled,
                       timeZone: TimeZone = .current) -> LiveSeasonVisual? {
        guard enabled, !stale, !dim, !big else { return nil }
        guard LiveSeasonCalendar.current(now: now, timeZone: timeZone) == .ramadan else { return nil }
        return LiveSeasonVisual.of(.ramadan)
    }
}

// MARK: - Rules of the moment cards

enum WijahaMomentRules {
    /// A push later than this after a boundary leaves the card marked old (mirrors EVENTDAY_STALE_GRACE_MS: short, so a system timer never sits at 0:00 for long).
    static let boundaryGrace: TimeInterval = 30
    /// The plan's stage did not move for this long (the page is asleep): the card says it is old.
    static let planStaleAfter: TimeInterval = 120
    /// The exam's question did not change for this long: the card says it is old.
    static let quizStaleAfter: TimeInterval = 30 * 60
    /// «Done» (event day) and «ready» (plan) stay this long, then go (charter rule 5). Never above the kit's 30 minutes.
    static let eventDayLinger: TimeInterval = 10 * 60
    static let planLinger: TimeInterval = 5 * 60
    /// The most a person can pin for: nothing pinned is older than the system's eight hours.
    static let maxAge: TimeInterval = 9 * 3600

    static func state(for evaluation: WijahaEventSchedule.Evaluation, delayMin: Int, emergency: Bool, others: Int, arabic: Bool) -> WijahaMomentState {
        WijahaMomentState(
            phase: WijahaMomentState.Phase(rawValue: evaluation.phase.rawValue) ?? .running, index: evaluation.index, count: evaluation.count,
            target: evaluation.target, since: evaluation.since, until: evaluation.until,
            delayMin: min(max(delayMin, -240), 600), emergency: emergency, others: min(max(others, 0), 9), arabic: arabic)
    }

    /// When a card's content is no longer to be believed. Event day: a little after the next boundary (so a late push shows
    /// «old», never a frozen number). nil: it makes no promise (a final state).
    static func staleDate(_ s: WijahaMomentState, now: Date) -> Date? {
        switch s.phase {
        case .before, .running, .between: return s.target?.addingTimeInterval(boundaryGrace)
        case .working: return now.addingTimeInterval(planStaleAfter)
        case .answering: return now.addingTimeInterval(quizStaleAfter)
        case .done, .ready: return nil
        }
    }

    static func linger(_ kind: WijahaMomentKind) -> TimeInterval {
        min(kind == .eventDay ? eventDayLinger : planLinger, LiveLifetimePolicy.maxLinger)
    }

    /// One card per run: a different run of the same kind (another template or start time) is a new card, never an update of the
    /// old one, because the card's attributes (run id, step names) are fixed when it is requested.
    static func needsNewCard(existingRunId: String?, run: String) -> Bool { existingRunId != nil && existingRunId != run }

    /// The page came back and sent the same run again (a harmless re-sync): it keeps the start time and asks nothing a second time.
    static func isFirstSight(previousRunId: String?, run: String) -> Bool { previousRunId != run }

    /// Charter rule 11: when there is no card, the decisive moment may become one ordinary notification.
    /// A muted event-day alert or a run the person hid stays quiet; quiet hours allow a banner without sound.
    static func fallback(cardVisible: Bool, alreadyNotified: Bool, alertOk: Bool, eventHidden: Bool = false,
                         settings: LiveCalmSettings) -> LiveDelivery {
        // The page's main switch off means nothing from this feature: no card, and no notification in its place.
        guard !settings.allOff, !eventHidden, settings.alertsAllowed(kind: WijahaCardKinds.eventDay) else { return .nothing }
        return settings.fallback.delivery(cardVisible: cardVisible, alreadyNotified: alreadyNotified, verdict: alertOk ? .alert : .silent(.quietHours))
    }

    /// Which card shows in the Dynamic Island when another app's card competes (ActivityKit `relevanceScore`).
    static func relevance(_ kind: WijahaMomentKind, _ s: WijahaMomentState) -> Double {
        switch (kind, s.phase) {
        case (.eventDay, .running), (.eventDay, .before): return 90
        case (.eventDay, .between): return 70
        case (.speech, .running): return 85
        case (.speech, .between): return 55
        case (.quiz, _): return 40
        case (.plan, .working): return 50
        default: return 20
        }
    }

    // MARK: Which card wins (charter rule 2; the owner's order for this app, section 6.12)

    /// The written order. The class decides first (what ends soonest, what needs you, what you only follow); the rank settles
    /// the rest. 0 the event day (it has times and a team waiting), 1 the practice simulation (the person is in it),
    /// 2 the exam (the person is in it), 3 the plan being written (the person only waits). A final state (done, ready) is a
    /// «follow only» whatever it was, so a card the person is working in takes the Lock Screen from a finished one.
    static func candidate(kind: String, runId: String, final: Bool, endsAt: Date?) -> LiveCandidate {
        let rank: Int
        var priority: LivePriorityClass
        switch kind {
        case WijahaCardKinds.eventDay: rank = 0; priority = .endsSoonest
        case WijahaCardKinds.speech: rank = 0; priority = .endsSoonest
        case WijahaCardKinds.practice: rank = 1; priority = .needsYou
        case WijahaCardKinds.quiz: rank = 2; priority = .needsYou
        default: rank = 3; priority = .followOnly
        }
        if final { priority = .followOnly }
        // The card's key is the kind: one live card per kind. The event key changes with the run, so «hide» is remembered per run.
        return LiveCandidate(key: kind, kind: kind, priority: priority, endsAt: final ? nil : endsAt, rank: rank, tiebreak: runId, eventKey: runId)
    }

    /// The one decisive moment: the instant the event itself starts. The app tells the server whether a sound is allowed then.
    static func alertAllowed(at moment: Date, settings: LiveCalmSettings, calendar: Calendar = .current) -> Bool {
        LiveAlertPolicy.verdict(decisive: true, kindAlertsOn: settings.alertsAllowed(kind: WijahaCardKinds.eventDay),
                                quiet: settings.quiet, now: moment, calendar: calendar) == .alert
    }
}

// MARK: - What the app tells the server

enum WijahaMomentWire {
    static let registerPath = "/api/live-activity/eventday/register"
    static let unregisterPath = "/api/live-activity/eventday/unregister"

    /// The same keys the server's `parseEventRegistration` reads (checked by wijaha-eventday-contract.json).
    static func eventDayRegistration(activityID: String, token: String, schedule: WijahaEventSchedule, delayMin: Int,
                                     emergency: Bool, arabic: Bool, others: Int, alertOk: Bool) -> [String: String] {
        [
            "activityId": activityID, "token": token, "templateId": schedule.templateId, "schedule": schedule.wire,
            "delayMin": String(delayMin), "emergency": emergency ? "1" : "0", "arabic": arabic ? "1" : "0",
            "others": String(min(max(others, 0), 9)), "alertOk": alertOk ? "1" : "0",
        ]
    }
}

// MARK: - What the page tells the app

/// The message of the page's «keep on the Lock Screen» (event day), the plan's stage and the exam's question. Anything that does
/// not fit is ignored whole: the page can never put free text on a Lock Screen. The only strings are the step and stage names,
/// each short, each from the page's own catalogue.
struct WijahaMomentMessage: Equatable, Sendable {
    enum Op: String, Sendable { case sync, end }
    var kind: WijahaMomentKind
    var op: Op
    var runId: String
    var arabic: Bool
    // event day
    var schedule: WijahaEventSchedule?
    var delayMin = 0
    var emergency = false
    /// Event day: when the event itself starts (the decisive moment), for the quiet-hours verdict on the one sound.
    var eventAt: Date?
    var titles: [String] = []
    // plan and exam: the stage (0-based) or the question (0-based), and how many
    var index = 0
    var count = 0
    var ready = false

    static let maxTitle = 120
    static let maxTitles = 24

    static func parse(_ raw: Any?) -> WijahaMomentMessage? {
        guard let m = raw as? [String: Any],
              let kind = (m["kind"] as? String).flatMap(WijahaMomentKind.init(rawValue:)),
              let op = (m["op"] as? String).flatMap(Op.init(rawValue:)),
              let runId = m["runId"] as? String, isRunId(runId) else { return nil }
        let arabic = (m["arabic"] as? Bool) ?? true
        var out = WijahaMomentMessage(kind: kind, op: op, runId: runId, arabic: arabic)
        if op == .end { return out }
        switch kind {
        case .eventDay:
            guard let template = m["templateId"] as? String, let wire = m["schedule"] as? String,
                  let schedule = WijahaEventSchedule(templateId: template, wire: wire),
                  let titles = m["titles"] as? [String], titles.count == schedule.steps.count, titles.count <= maxTitles,
                  titles.allSatisfy({ !$0.isEmpty && $0.count <= maxTitle }) else { return nil }
            out.schedule = schedule
            out.titles = titles
            out.delayMin = min(max(int(m["delayMin"]) ?? 0, -240), 600)
            out.emergency = (m["emergency"] as? Bool) ?? false
            if let at = int(m["eventAt"]) { out.eventAt = Date(timeIntervalSince1970: TimeInterval(at)) }
        case .plan:
            guard let titles = m["titles"] as? [String], (1...6).contains(titles.count), titles.allSatisfy({ !$0.isEmpty && $0.count <= 40 }),
                  let stage = int(m["index"]), (0..<titles.count).contains(stage) else { return nil }
            out.titles = titles
            out.index = stage
            out.count = titles.count
            out.ready = (m["ready"] as? Bool) ?? false
        case .speech:
            // Fixed catalogue slots only. No speaker name or free text crosses the bridge.
            let durations: [String: [Int: Int]] = ["conference": [4: 600, 5: 1200], "dinner": [3: 600, 5: 600]]
            guard let template = m["templateId"] as? String, let slot = int(m["slot"]),
                  let duration = durations[template]?[slot], let remaining = int(m["remaining"]),
                  (0...duration).contains(remaining), let paused = m["paused"] as? Bool else { return nil }
            if !paused {
                guard let deadline = int(m["deadline"]), deadline > 0,
                      TimeInterval(deadline) <= Date().timeIntervalSince1970 + TimeInterval(duration + 5) else { return nil }
                out.eventAt = Date(timeIntervalSince1970: TimeInterval(deadline))
            }
            out.index = remaining
            out.count = duration
            out.ready = paused
        case .quiz:
            guard let total = int(m["count"]), (1...200).contains(total), let at = int(m["index"]), (0..<total).contains(at) else { return nil }
            out.index = at
            out.count = total
        }
        return out
    }

    /// A page-made id for one moment: short, letters, digits, `-`, `_`. It is never shown.
    static func isRunId(_ s: String) -> Bool { s.range(of: #"^[A-Za-z0-9_-]{4,64}$"#, options: .regularExpression) != nil }

    private static func int(_ v: Any?) -> Int? {
        if let i = v as? Int { return i }
        if let d = v as? Double, d.isFinite, d == d.rounded() { return Int(d) }
        return nil
    }
}

// MARK: - The words (the Lock Screen, the island, the Smart Stack, VoiceOver)

enum WijahaMomentWords {
    static func pick(_ arabic: Bool, _ ar: String, _ en: String) -> String { arabic ? ar : en }

    static func brand(_ arabic: Bool) -> String { pick(arabic, "وجاهة", "WIJAHA") }
    static func open(_ arabic: Bool) -> String { pick(arabic, "افتح", "Open") }
    static func hide(_ arabic: Bool) -> String { pick(arabic, "إخفاء", "Hide") }
    static func viewPlan(_ arabic: Bool) -> String { pick(arabic, "افتح الخطة", "Open the plan") }

    // event day
    static func startsIn(_ arabic: Bool) -> String { pick(arabic, "تبدأ بعد", "Starts in") }
    static func nextIn(_ arabic: Bool) -> String { pick(arabic, "التالي بعد", "Next in") }
    static func next(_ arabic: Bool, _ title: String) -> String { pick(arabic, "التالي: \(title)", "Next: \(title)") }
    static func first(_ arabic: Bool, _ title: String) -> String { pick(arabic, "الأول: \(title)", "First: \(title)") }
    static func step(_ arabic: Bool, _ n: Int, _ of: Int) -> String { pick(arabic, "الخطوة \(n) من \(of)", "Step \(n) of \(of)") }
    static func delay(_ arabic: Bool, _ minutes: Int) -> String {
        minutes > 0 ? pick(arabic, "تأخير \(minutes) د", "Delay \(minutes) min") : pick(arabic, "تقديم \(-minutes) د", "Ahead \(-minutes) min")
    }
    static func delayShort(_ minutes: Int) -> String { minutes > 0 ? "+\(minutes)" : "\u{2212}\(-minutes)" }
    /// One generic phrase. It never says which emergency it is.
    static func emergencyOpen(_ arabic: Bool) -> String { pick(arabic, "خطة طوارئ مفتوحة", "Emergency plan open") }
    static func emergencyShort(_ arabic: Bool) -> String { pick(arabic, "طوارئ", "Emergency") }
    static func sheetDone(_ arabic: Bool) -> String { pick(arabic, "انتهى الجدول", "Run sheet complete") }
    static func eventDay(_ arabic: Bool) -> String { pick(arabic, "يوم الفعالية", "Event day") }
    static func old(_ arabic: Bool) -> String { pick(arabic, "آخر تحديث قديم", "Last update is old") }
    static func openToRefresh(_ arabic: Bool) -> String { pick(arabic, "افتح وجاهة للتحديث", "Open WIJAHA to refresh") }

    // plan
    static func planTitle(_ arabic: Bool) -> String { pick(arabic, "خطتك", "Your plan") }
    static func planReady(_ arabic: Bool) -> String { pick(arabic, "الخطة جاهزة", "Your plan is ready") }

    static func speechTitle(_ arabic: Bool) -> String { pick(arabic, "مؤقت الإلقاء", "Speech timer") }
    static func speechPaused(_ arabic: Bool) -> String { pick(arabic, "المؤقت متوقف مؤقتاً", "Timer paused") }
    static func speechDone(_ arabic: Bool) -> String { pick(arabic, "انتهى الوقت", "Time elapsed") }

    // exam
    static func examTitle(_ arabic: Bool) -> String { pick(arabic, "الاختبار", "Exam") }
    static func question(_ arabic: Bool, _ n: Int, _ of: Int) -> String { pick(arabic, "السؤال \(n) من \(of)", "Question \(n) of \(of)") }

    // alert (server pushes the same words; see ALERT_WORDS in eventDay.ts)
    static func alertTitle(_ arabic: Bool) -> String { pick(arabic, "وجاهة", "WIJAHA") }
    static func alertBody(_ arabic: Bool) -> String { pick(arabic, "حان موعد بدء الفعالية", "It is time: the event starts now") }

    // the one question the kit allows after the third «hide»
    static func stopQuestion(_ arabic: Bool, kind: String) -> (text: String, stop: String, keep: String) {
        let what: String
        switch kind {
        case WijahaCardKinds.eventDay: what = pick(arabic, "بطاقة يوم الفعالية", "the event-day card")
        case WijahaCardKinds.plan: what = pick(arabic, "بطاقة إعداد الخطة", "the plan card")
        case WijahaCardKinds.quiz: what = pick(arabic, "بطاقة الاختبار", "the exam card")
        default: what = pick(arabic, "بطاقة المحاكاة", "the simulation card")
        }
        return (pick(arabic, "أخفيت \(what) أكثر من مرة. هل نوقفها؟", "You have hidden \(what) a few times. Turn it off?"),
                pick(arabic, "أوقفها", "Turn off"), pick(arabic, "أبقِها", "Keep it"))
    }
}

extension WijahaMomentWords {
    /// The «+N» chip (the kit's own wording, so every app says it the same way).
    static func chip(_ arabic: Bool, _ others: Int) -> String? {
        others > 0 ? (arabic ? "و\(others) غيرها" : "+\(others) more") : nil
    }

    /// The one sentence VoiceOver reads for the whole card. Titles come from the catalogue the page sent.
    static func spoken(_ s: WijahaMomentState, kind: WijahaMomentKind, title: String?, stale: Bool) -> String {
        let a = s.arabic
        var parts: [String] = []
        switch kind {
        case .eventDay:
            parts.append(eventDay(a))
            if s.phase == .done { parts.append(sheetDone(a)) }
            else {
                if let title { parts.append(title) }
                parts.append(step(a, s.index + 1, s.count))
                if s.delayMin != 0 { parts.append(delay(a, s.delayMin)) }
            }
            if s.emergency { parts.append(emergencyOpen(a)) }
        case .plan:
            parts.append(s.phase == .ready ? planReady(a) : planTitle(a))
            if s.phase != .ready, let title { parts.append(title) }
        case .speech:
            parts.append(s.phase == .done || stale ? speechDone(a) : (s.phase == .between ? speechPaused(a) : speechTitle(a)))
        case .quiz:
            parts += [examTitle(a), question(a, s.index + 1, s.count)]
        }
        if stale && kind != .speech { parts.append(old(a)) }
        if let c = chip(a, s.others) { parts.append(c) }
        return parts.joined(separator: ". ")
    }
}
