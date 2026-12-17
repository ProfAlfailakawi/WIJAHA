import Foundation

// MARK: - «فعاليتي»: what the Home Screen widgets know about the person's own event
//
// Everything here is already on this phone: the event page's form and the pinned run sheet. No server, no key, no push.
// What is kept: the template's id (a fixed catalogue), the times, the step names of that catalogue and WHICH fields are
// still empty. Never the event's name, the venue, the host, a guest or any typed text: a widget is seen by others.
// Shared by the app, the widget extension and the unit tests (Foundation and GlanceKit's age rules only).

struct WEventPlan: Codable, Equatable, Sendable {
    struct Step: Codable, Equatable, Sendable {
        var start: Date
        var end: Date
        var title: String
    }
    var templateId: String
    /// Minute 0 of the template: the event itself.
    var start: Date
    var steps: [Step]
    /// Fields of the event page still empty (ids of its own readiness list); nil when the page never said.
    var missing: [String]?
    var delayMin: Int
    /// The times come from the pinned run sheet (delays included), not from the form.
    var fromSheet: Bool

    var since: Date { steps.first?.start ?? start }
    var until: Date { steps.map(\.end).max() ?? start }
}

struct WEventBook: Codable, Equatable, Sendable {
    /// Who the reading belongs to (the page's uid).
    var account: String
    var arabic: Bool
    /// When the app last heard this from its own screens.
    var updatedAt: Date
    /// One per template at most.
    var events: [WEventPlan]

    static func empty(account: String, arabic: Bool, now: Date) -> WEventBook {
        WEventBook(account: account, arabic: arabic, updatedAt: now, events: [])
    }
}

/// What the app's own screens say. Whatever does not fit is ignored whole.
enum WEventMessage: Equatable {
    case file(WEventPlan, arabic: Bool)
    case sheet(WEventPlan, arabic: Bool)
    case clear(templateId: String)
    /// The pinned run sheet was taken off.
    case end(templateId: String)

    static let fields = ["name", "when", "venue", "host", "dress", "rsvp", "guests", "clash"]
    static let templates = ["official-reception", "conference", "dinner"]
    static let maxTitle = 90

    static func parse(_ raw: Any?) -> WEventMessage? {
        guard let d = raw as? [String: Any], let kind = d["kind"] as? String, let op = d["op"] as? String,
              kind == "eventfile" || kind == "eventday" else { return nil }
        // The page ends a sheet by its run id alone: «ev-<template>-<start digits>».
        if kind == "eventday", op == "end" {
            let run = d["runId"] as? String ?? ""
            return templates.first { run.hasPrefix("ev-\($0)-") }.map { .end(templateId: $0) }
        }
        let template = d["templateId"] as? String ?? ""
        if kind == "eventfile", op == "clear" { return templates.contains(template) ? .clear(templateId: template) : nil }
        guard op == "sync", templates.contains(template), let wire = d["schedule"] as? String,
              let schedule = WijahaEventSchedule(templateId: template, wire: wire),
              let titles = d["titles"] as? [String], titles.count == schedule.steps.count,
              titles.allSatisfy({ !$0.isEmpty && $0.count <= maxTitle }),
              let at = number(d[kind == "eventfile" ? "start" : "eventAt"]), at > 1_000_000_000, at < 10_000_000_000 else { return nil }
        let steps = zip(schedule.steps, titles).map { WEventPlan.Step(start: $0.start, end: $0.end, title: $1) }
        let missing = (d["missing"] as? [String]).map { list in fields.filter(list.contains) }
        let delay = Int(max(0, min(number(d["delayMin"]) ?? 0, 600)))
        let plan = WEventPlan(templateId: template, start: Date(timeIntervalSince1970: at), steps: steps,
                              missing: kind == "eventfile" ? missing : nil, delayMin: delay, fromSheet: kind == "eventday")
        let arabic = d["arabic"] as? Bool ?? true
        return kind == "eventfile" ? .file(plan, arabic: arabic) : .sheet(plan, arabic: arabic)
    }

    private static func number(_ v: Any?) -> Double? { (v as? NSNumber)?.doubleValue }
}

enum WEventRules {
    /// The form and its pinned sheet are one event when they are this close.
    static let sameEvent: TimeInterval = 12 * 3600
    /// A finished event stays this long, then leaves.
    static let linger: TimeInterval = 24 * 3600
    /// Re-saved (so «last opened» stays true) at most this often when nothing changed.
    static let touchEvery: TimeInterval = 10 * 60

    /// The book after one message, or nil when there is nothing to write.
    static func apply(_ message: WEventMessage, to stored: WEventBook?, account: String, now: Date) -> WEventBook? {
        var book = stored?.account == account ? stored! : .empty(account: account, arabic: stored?.arabic ?? true, now: now)
        let before = book
        book.events.removeAll { now.timeIntervalSince($0.until) > linger }
        switch message {
        case .clear(let template):
            // An empty form says nothing about a sheet the person pinned.
            book.events.removeAll { $0.templateId == template && !$0.fromSheet }
        case .end(let template):
            if let i = book.events.firstIndex(where: { $0.templateId == template && $0.fromSheet }) {
                book.events[i].fromSheet = false
                book.events[i].delayMin = 0
            }
        case .file(var plan, let arabic):
            book.arabic = arabic
            // The same date under another template is the same event, re-typed.
            book.events.removeAll { $0.templateId != plan.templateId && $0.start == plan.start }
            if let old = book.events.first(where: { $0.templateId == plan.templateId }),
               // A delay given after minute 0 leaves the start where it was, so anything between the two is the same event.
               old.fromSheet, (-60...Double(old.delayMin) * 60 + 60).contains(old.start.timeIntervalSince(plan.start)) {
                // The run sheet's delayed times stand; only the form's own facts are new.
                var kept = old
                kept.missing = plan.missing
                plan = kept
            }
            // A new date replaces the written one even when it is already past.
            book.events.removeAll { $0.templateId == plan.templateId && !$0.fromSheet }
            if now.timeIntervalSince(plan.until) <= linger { put(plan, into: &book) }
        case .sheet(var plan, let arabic):
            book.arabic = arabic
            if let old = book.events.first(where: { $0.templateId == plan.templateId }), abs(old.start.timeIntervalSince(plan.start)) < sameEvent {
                plan.missing = old.missing
            } else if book.events.contains(where: { $0.templateId == plan.templateId && $0.start > now && !$0.fromSheet }) {
                // A trial sheet for another day never replaces the event the person wrote down.
                return nil
            }
            if now.timeIntervalSince(plan.until) <= linger { put(plan, into: &book) }
        }
        book.events.sort { $0.since < $1.since }
        var same = book
        same.updatedAt = before.updatedAt
        if stored?.account == account, same == before, now.timeIntervalSince(before.updatedAt) < touchEvery { return nil }
        if stored == nil, book.events.isEmpty { return nil }
        book.updatedAt = now
        return book
    }

    private static func put(_ plan: WEventPlan, into book: inout WEventBook) {
        book.events.removeAll { $0.templateId == plan.templateId }
        book.events.append(plan)
    }

    /// The chosen event, or else the nearest one not over, or else one that finished within a day.
    static func pick(_ book: WEventBook?, chosen: String?, now: Date) -> (plan: WEventPlan?, fellBack: Bool) {
        let alive = (book?.events ?? []).filter { now.timeIntervalSince($0.until) <= linger }
        if let chosen, chosen != autoChoice, let hit = alive.first(where: { $0.templateId == chosen }) { return (hit, false) }
        let auto = alive.filter { $0.until > now }.min { $0.since < $1.since } ?? alive.max { $0.until < $1.until }
        return (auto, chosen != nil && chosen != autoChoice)
    }

    static let autoChoice = "auto"
}

// MARK: - What a widget says at one instant

struct WEventGlance: Equatable {
    enum Phase: Equatable { case ahead, today, running, between, done }
    var plan: WEventPlan
    var phase: Phase
    /// Calendar days to the event (0 today).
    var days: Int
    /// The running step, or nil.
    var current: Int?
    /// The next step to start, or nil.
    var next: Int?
    /// What the countdown counts to on the day.
    var target: Date?
    var age: GlanceAge
    var checkedAt: Date
    var arabic: Bool
    var fellBack: Bool

    var onTheDay: Bool { phase != .ahead && phase != .done }
    var progress: Double {
        let span = plan.until.timeIntervalSince(plan.since)
        return span > 0 ? min(1, max(0, 1 - plan.until.timeIntervalSince(at) / span)) : 1
    }
    var at: Date

    /// The source is this phone itself, so the numbers stay far longer than a server reading's would; «old» only says so.
    static func limits(onTheDay: Bool) -> GlanceLimits {
        GlanceLimits(oldMinutes: onTheDay ? 30 : 24 * 60, expiredMinutes: 30 * 24 * 60)
    }

    static func make(_ book: WEventBook?, chosen: String? = nil, now: Date, calendar: Calendar = .current) -> WEventGlance? {
        guard let book else { return nil }
        let picked = WEventRules.pick(book, chosen: chosen, now: now)
        guard let plan = picked.plan else { return nil }
        let days = max(0, calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: plan.start)).day ?? 0)
        let current = plan.steps.firstIndex { $0.start <= now && now < $0.end }
        let next = plan.steps.firstIndex { $0.start > now }
        let phase: Phase
        if now >= plan.until { phase = .done }
        else if current != nil { phase = .running }
        else if now >= plan.since { phase = .between }
        else { phase = days == 0 ? .today : .ahead }
        let onDay = phase != .ahead && phase != .done
        let age = limits(onTheDay: onDay).age(of: book.updatedAt, at: now)
        // An event still ahead is never dropped for its age: it only says it is old.
        if age == .expired, plan.until <= now { return nil }
        return WEventGlance(plan: plan, phase: phase, days: days, current: current, next: next,
                            target: current.map { plan.steps[$0].end } ?? next.map { plan.steps[$0].start },
                            age: age == .expired ? .old : age, checkedAt: book.updatedAt, arabic: book.arabic, fellBack: picked.fellBack, at: now)
    }

    static let dailyEntries = 7

    /// When to build the next timeline: the midnight after the last daily one, so the day count keeps moving.
    static func reload(now: Date, calendar: Calendar = .current) -> Date {
        calendar.date(byAdding: .day, value: dailyEntries + 1, to: calendar.startOfDay(for: now)) ?? now.addingTimeInterval(86_400)
    }

    /// The instants a timeline needs: each boundary of the day, the midnights, and the change of age.
    static func dates(_ book: WEventBook?, chosen: String?, now: Date, calendar: Calendar = .current) -> [Date] {
        guard let book, let plan = WEventRules.pick(book, chosen: chosen, now: now).plan else { return [now] }
        var moments = plan.steps.flatMap { [$0.start, $0.end] }
        moments.append(plan.until.addingTimeInterval(WEventRules.linger + 1))
        let today = calendar.startOfDay(for: now)
        moments += (1...dailyEntries).compactMap { calendar.date(byAdding: .day, value: $0, to: today) }
        let onDay = make(book, chosen: chosen, now: now, calendar: calendar)?.onTheDay ?? false
        return GlanceSchedule.dates(now: now, updatedAt: book.updatedAt, limits: limits(onTheDay: onDay || calendar.isDate(plan.start, inSameDayAs: now)), moments: moments)
    }

    /// How much the system should think of showing it now; quiet days weigh nothing.
    var relevance: Float {
        switch phase {
        case .running, .between: return 100
        case .today: return 70
        case .ahead: return days <= 3 ? 20 : 0
        case .done: return 0
        }
    }
}

// MARK: - Words

enum WEventWords {
    static func say(_ ar: String, _ en: String, _ arabic: Bool) -> String { arabic ? ar : en }

    static func template(_ id: String, _ arabic: Bool) -> String {
        switch id {
        case "official-reception": return say("استقبال رسمي", "Official reception", arabic)
        case "conference": return say("مؤتمر", "Conference", arabic)
        case "dinner": return say("مأدبة عشاء", "Formal dinner", arabic)
        default: return say("فعالية", "Event", arabic)
        }
    }

    static func field(_ id: String, _ arabic: Bool) -> String {
        switch id {
        case "name": return say("اسم الفعالية", "Event name", arabic)
        case "when": return say("الموعد", "Date and time", arabic)
        case "venue": return say("المكان", "Venue", arabic)
        case "host": return say("المضيف", "Host", arabic)
        case "dress": return say("الزي", "Dress code", arabic)
        case "rsvp": return say("تأكيد الحضور", "RSVP", arabic)
        case "guests": return say("قائمة الضيوف", "Guest list", arabic)
        default: return say("تعارض مع مناسبة", "Holiday clash", arabic)
        }
    }

    static func countdown(days: Int, _ arabic: Bool) -> String {
        switch days {
        case 0: return say("اليوم", "Today", arabic)
        case 1: return say("غداً", "Tomorrow", arabic)
        case 2: return say("بعد يومين", "In 2 days", arabic)
        case 3...10: return say("بعد \(days) أيام", "In \(days) days", arabic)
        default: return say("بعد \(days) يوماً", "In \(days) days", arabic)
        }
    }

    static func dayUnit(_ days: Int, _ arabic: Bool) -> String {
        switch days {
        case 1: return say("يوم", "day", arabic)
        case 2: return say("يومان", "days", arabic)
        case 3...10: return say("أيام", "days", arabic)
        default: return say("يوماً", "days", arabic)
        }
    }

    static func left(_ count: Int, _ arabic: Bool) -> String {
        switch count {
        case 0: return say("التجهيزات مكتملة", "All set", arabic)
        case 1: return say("بقي أمر واحد", "1 thing left", arabic)
        case 2: return say("بقي أمران", "2 things left", arabic)
        default: return say("بقيت \(count) أمور", "\(count) things left", arabic)
        }
    }

    static func locale(_ arabic: Bool) -> Locale { Locale(identifier: arabic ? "ar@numbers=latn" : "en_GB") }

    static func day(_ date: Date, _ arabic: Bool, timeZone: TimeZone = .current) -> String { format(date, "EEEEdMMMM", arabic, timeZone) }
    static func time(_ date: Date, _ arabic: Bool, timeZone: TimeZone = .current) -> String { format(date, "jmm", arabic, timeZone) }
    private static func format(_ date: Date, _ template: String, _ arabic: Bool, _ timeZone: TimeZone) -> String {
        let f = DateFormatter()
        f.locale = locale(arabic)
        f.timeZone = timeZone
        f.setLocalizedDateFormatFromTemplate(template)
        return f.string(from: date)
    }

    static func phase(_ g: WEventGlance) -> String {
        switch g.phase {
        case .ahead, .today: return say("يبدأ البرنامج", "Programme starts", g.arabic)
        case .running: return say("الآن", "Now", g.arabic)
        case .between: return say("التالي", "Next", g.arabic)
        case .done: return say("تمت الفعالية", "Event complete", g.arabic)
        }
    }

    static func old(_ checkedAt: Date, now: Date, _ arabic: Bool) -> String {
        let hours = max(0, Int(now.timeIntervalSince(checkedAt) / 3600))
        if hours >= 48 { return say("آخر فتح قبل \(hours / 24) أيام", "Opened \(hours / 24) days ago", arabic) }
        if hours >= 1 { return say("آخر فتح قبل \(hours) س", "Opened \(hours)h ago", arabic) }
        let m = max(1, Int(now.timeIntervalSince(checkedAt) / 60))
        return say("آخر فتح قبل \(m) د", "Opened \(m)m ago", arabic)
    }
}
