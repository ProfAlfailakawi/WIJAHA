import Foundation

// MARK: - Today's practice: the streak and the next scenario (app, widget extension, App Intents)
//
// Written by the app, read (and only re-pointed by «another scenario») by the widget. It holds the days on which the
// person finished a simulation in this app (a date, nothing else: no answer, no score, no feedback), and a light copy
// of the scenario catalogue the Practice screen already loads (`/api/scenarios`: public catalogue titles, never the
// person's own words). Stored in the shared keychain item (no App Group), erased on sign-out. Foundation only, so the
// unit tests run every rule here.

struct WijahaPracticeCard: Codable, Equatable {
    /// A catalogue scenario, as small as the widget and Siri need it.
    struct Scenario: Codable, Equatable, Hashable, Identifiable {
        var id: String
        var titleAr: String
        var titleEn: String
        var level: Int
        var minutes: Int
        func title(arabic: Bool) -> String { arabic ? titleAr : titleEn }
    }

    /// Who the card belongs to (the page's uid): a different person never sees it.
    var account: String
    var arabic: Bool
    var updatedAt: Date
    /// Local days (`yyyy-MM-dd`) with at least one finished simulation, oldest first, at most `keepDays`.
    var days: [String]
    /// The catalogue, in the server's order (at most `maxCatalogue`).
    var catalogue: [Scenario]
    /// The scenario the last report recommended, if it is in the catalogue.
    var recommendedId: String?
    /// The widget's «another scenario» moves this along the suggestions.
    var pick: Int

    static let keepDays = 60
    static let maxCatalogue = 40
    static let maxSuggestions = 6

    static func empty(account: String, arabic: Bool, now: Date = Date()) -> WijahaPracticeCard {
        WijahaPracticeCard(account: account, arabic: arabic, updatedAt: now, days: [], catalogue: [], recommendedId: nil, pick: 0)
    }
}

enum WijahaPracticeRules {
    // MARK: Days

    static func calendar(_ tz: TimeZone = .current) -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = tz
        return c
    }

    static func dayKey(_ date: Date, calendar: Calendar = calendar()) -> String {
        let p = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", p.year ?? 0, p.month ?? 0, p.day ?? 0)
    }

    /// A finished simulation on `date`: the day is kept once, the list stays sorted and short.
    static func record(_ card: WijahaPracticeCard, finishedAt date: Date, calendar: Calendar = calendar()) -> WijahaPracticeCard {
        var c = card
        let key = dayKey(date, calendar: calendar)
        if !c.days.contains(key) { c.days.append(key) }
        c.days.sort()
        if c.days.count > WijahaPracticeCard.keepDays { c.days.removeFirst(c.days.count - WijahaPracticeCard.keepDays) }
        c.updatedAt = date
        return c
    }

    static func practicedToday(_ card: WijahaPracticeCard?, now: Date = Date(), calendar: Calendar = calendar()) -> Bool {
        guard let card else { return false }
        return card.days.contains(dayKey(now, calendar: calendar))
    }

    /// Consecutive days ending today, or ending yesterday while today is still open (the streak is not lost until a
    /// whole day passes without practice).
    static func streak(_ card: WijahaPracticeCard?, now: Date = Date(), calendar: Calendar = calendar()) -> Int {
        guard let card, !card.days.isEmpty else { return 0 }
        let set = Set(card.days)
        var day = calendar.startOfDay(for: now)
        if !set.contains(dayKey(day, calendar: calendar)) {
            guard let y = calendar.date(byAdding: .day, value: -1, to: day) else { return 0 }
            day = y
        }
        var n = 0
        while set.contains(dayKey(day, calendar: calendar)) {
            n += 1
            guard let prev = calendar.date(byAdding: .day, value: -1, to: day) else { break }
            day = prev
        }
        return n
    }

    /// The last seven days, oldest first, the last one being today: true where a simulation was finished.
    static func week(_ card: WijahaPracticeCard?, now: Date = Date(), calendar: Calendar = calendar()) -> [Bool] {
        let set = Set(card?.days ?? [])
        let today = calendar.startOfDay(for: now)
        return (0..<7).reversed().map { back in
            guard let d = calendar.date(byAdding: .day, value: -back, to: today) else { return false }
            return set.contains(dayKey(d, calendar: calendar))
        }
    }

    // MARK: Catalogue and suggestions

    /// The catalogue as the Practice screen loaded it, trimmed to what the card keeps. Ids that could not be a
    /// route are dropped.
    static func catalogue(_ list: [WijahaPracticeCard.Scenario]) -> [WijahaPracticeCard.Scenario] {
        var seen = Set<String>()
        return list.filter { WijahaLink.isSafeID($0.id) && seen.insert($0.id).inserted }.prefix(WijahaPracticeCard.maxCatalogue).map { $0 }
    }

    /// What to practise next: the report's recommendation first, then the catalogue from the gentlest level up
    /// (the server's order within a level), at most `maxSuggestions`.
    static func suggestions(_ card: WijahaPracticeCard?) -> [WijahaPracticeCard.Scenario] {
        guard let card, !card.catalogue.isEmpty else { return [] }
        let ordered = card.catalogue.enumerated().sorted { a, b in
            a.element.level == b.element.level ? a.offset < b.offset : a.element.level < b.element.level
        }.map(\.element)
        var out: [WijahaPracticeCard.Scenario] = []
        if let r = card.recommendedId, let s = card.catalogue.first(where: { $0.id == r }) { out.append(s) }
        for s in ordered where !out.contains(where: { $0.id == s.id }) { out.append(s) }
        return Array(out.prefix(WijahaPracticeCard.maxSuggestions))
    }

    /// The scenario the widget and «ابدأ تدريباً» start now.
    static func next(_ card: WijahaPracticeCard?) -> WijahaPracticeCard.Scenario? {
        let list = suggestions(card)
        guard !list.isEmpty, let card else { return nil }
        return list[((card.pick % list.count) + list.count) % list.count]
    }

    /// Siri / Shortcuts search: the catalogue scenarios whose Arabic or English title contains the text.
    static func matching(_ card: WijahaPracticeCard?, _ text: String) -> [WijahaPracticeCard.Scenario] {
        let q = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let card else { return [] }
        guard !q.isEmpty else { return card.catalogue }
        return card.catalogue.filter {
            $0.titleAr.range(of: q, options: [.caseInsensitive, .diacriticInsensitive]) != nil
                || $0.titleEn.range(of: q, options: [.caseInsensitive, .diacriticInsensitive]) != nil
        }
    }

    /// «Another scenario» in the widget: the next suggestion, round and round.
    static func shuffled(_ card: WijahaPracticeCard) -> WijahaPracticeCard {
        var c = card
        let n = suggestions(card).count
        c.pick = n == 0 ? 0 : (card.pick + 1) % n
        return c
    }

    /// The report recommended a scenario: it becomes the next one (if the catalogue knows it).
    static func recommend(_ card: WijahaPracticeCard, scenarioId: String?) -> WijahaPracticeCard {
        var c = card
        guard let id = scenarioId, card.catalogue.contains(where: { $0.id == id }) else { return c }
        c.recommendedId = id
        c.pick = 0
        return c
    }

    /// The catalogue changed: the pick goes back to the start only if what it pointed at is gone.
    static func adopt(_ card: WijahaPracticeCard, catalogue list: [WijahaPracticeCard.Scenario], arabic: Bool) -> WijahaPracticeCard {
        var c = card
        let current = next(card)?.id
        c.catalogue = catalogue(list)
        c.arabic = arabic
        if let r = c.recommendedId, !c.catalogue.contains(where: { $0.id == r }) { c.recommendedId = nil }
        let fresh = suggestions(c)
        c.pick = current.flatMap { id in fresh.firstIndex { $0.id == id } } ?? 0
        return c
    }
}

// MARK: - The widget's own pick
//
// «سيناريو آخر» runs in the widget process. It never rewrites the card (the app owns the days and the catalogue):
// it keeps its pick in a keychain item of its own, which the app only deletes when the suggestions change.

struct WijahaPracticePick: Codable, Equatable {
    /// The card's account: a pick made for another person is ignored.
    var account: String
    var pick: Int
}

extension WijahaPracticeRules {
    /// The card as the widget, Siri and «ابدأ تدريباً» see it: the widget's pick applied when it belongs to the same person.
    static func applying(_ pick: WijahaPracticePick?, to card: WijahaPracticeCard?) -> WijahaPracticeCard? {
        guard var c = card else { return nil }
        if let p = pick, p.account == c.account { c.pick = p.pick }
        return c
    }

    /// «سيناريو آخر»: the pick after the one shown now. The card itself is not touched.
    static func nextPick(card: WijahaPracticeCard, current: WijahaPracticePick?) -> WijahaPracticePick {
        let shown = applying(current, to: card) ?? card
        return WijahaPracticePick(account: card.account, pick: shuffled(shown).pick)
    }

    /// The app changed what is suggested (another person, a new catalogue, a new recommendation): the widget's pick goes.
    static func invalidatesPick(old: WijahaPracticeCard?, new: WijahaPracticeCard) -> Bool {
        guard let old else { return true }
        return old.account != new.account || old.catalogue != new.catalogue || old.recommendedId != new.recommendedId
    }
}

// MARK: - Links into practice

extension WijahaLink {
    /// A server id (letters, digits, `-` and `_`, at most 64): anything else never becomes a route or a link.
    static func isSafeID(_ id: String) -> Bool {
        !id.isEmpty && id.count <= 64 && id.range(of: #"^[A-Za-z0-9_\-]+$"#, options: .regularExpression) != nil
    }

    /// `wijaha://open/practice?scenario=<id>`: the widget's «start» and a Spotlight scenario.
    static func practiceURL(scenarioId: String?) -> URL {
        guard let id = scenarioId, isSafeID(id) else { return url("practice") }
        return URL(string: "\(scheme)://open/practice?scenario=\(id)")!
    }

    /// `wijaha://open/practice?report=<runId>`: the Live Activity's «شاهد التقرير» opens that run's report.
    static func reportURL(runId: String) -> URL {
        guard isSafeID(runId) else { return url("practice") }
        return URL(string: "\(scheme)://open/practice?report=\(runId)")!
    }

    /// The report a practice link asks to open, or nil.
    static func report(from url: URL) -> String? {
        guard destination(from: url) == "practice",
              let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "report" })?.value,
              isSafeID(id) else { return nil }
        return id
    }

    /// The scenario a practice link asks to start, or nil.
    static func scenario(from url: URL) -> String? {
        guard destination(from: url) == "practice",
              let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "scenario" })?.value,
              isSafeID(id) else { return nil }
        return id
    }
}

// MARK: - The tools Siri and Shortcuts can open (the Tools screen's list, src/pages/tools/ToolsHubPage.tsx)

enum WijahaToolKey: String, CaseIterable {
    case seating, visuals, showcase, posture, live, voice, photoCheck, event, orgProtocol, occasions, learn, check, review

    /// The page's route for the tool.
    var path: String {
        switch self {
        case .photoCheck: return "/photo-check"
        case .orgProtocol: return "/org-protocol"
        default: return "/" + rawValue
        }
    }
}
