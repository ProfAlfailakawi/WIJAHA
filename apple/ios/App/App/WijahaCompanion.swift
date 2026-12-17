import UIKit
import WidgetKit
@preconcurrency import CoreSpotlight

/// Everything that lives outside the app's own screens: the widgets' readings, Spotlight entries for the person's
/// projects and the practice catalogue, Siri / Shortcuts routes, and `wijaha://open/<screen>` links. The widgets hold
/// only a count, practice days and catalogue titles (never a token, an e-mail, project content or a project title: a
/// title is free text that can name a person). No audio, no speech.
@MainActor
final class WijahaCompanion {
    static let shared = WijahaCompanion()
    private var last: WijahaBriefing?
    private static let spotlightDomain = "wijaha.projects"
    private static let projectPrefix = "project:"
    private static let scenarioPrefix = "scenario:"
    private static let scenarioDomain = "wijaha.scenarios"
    /// The person's projects are searchable only while the device is unlocked (complete protection): a title can name
    /// a person or a delegation, so it never shows in a search from the Lock Screen. Removed on sign-out.
    private lazy var privateIndex = CSSearchableIndex(name: "wijaha.private", protectionClass: .complete)
    private var indexedProjects: [KitSpotlight.Entry] = []
    private var indexedAccount: String?
    private var catalogueFetchedAt: Date?
    /// The full project list, fetched here rather than by the Projects screen: that tab is the web page now
    /// (design/wow), so without this Spotlight and Siri would only ever know the page's 3 recent projects.
    private let projects = WijahaProjectsModel()
    private var projectsFetchedAt: Date?

    // MARK: A new reading

    func update(account: String?, arabic: Bool, recent: [WProject]) {
        guard let b = WijahaBriefing.make(account: account, arabic: arabic, count: recent.count) else { return }
        if let book = WijahaShared.readEvents(), book.account != b.account {
            WijahaShared.writeEvents(.empty(account: b.account, arabic: arabic, now: Date()))
            WidgetCenter.shared.reloadAllTimelines()
        }
        indexProjects(recent: recent)
        refreshProjectsIfNeeded()
        refreshCatalogueIfNeeded()
        pendingEvents.forEach(applyEvent)
        pendingEvents = []
        // A different person than the one the widget shows must never see it: replace it whole.
        var previous = last
        previous?.updatedAt = b.updatedAt
        guard previous != b else { return }
        last = b
        WijahaShared.writeBriefing(b)
        WidgetCenter.shared.reloadAllTimelines()
        // Project titles never go to the default (unprotected) index: remove anything an earlier build put there.
        KitSpotlight.clear(domain: Self.spotlightDomain)
        practice { WijahaPracticeRules.adopt($0, catalogue: $0.catalogue, arabic: arabic) }
    }

    // MARK: «فعاليتي» (the event widgets)

    /// Said before the page told who is signed in: kept until it does, dropped on sign-out.
    private var pendingEvents: [WEventMessage] = []

    /// The event page's form, or the pinned run sheet. Anything else is ignored.
    func eventMessage(_ raw: Any?) {
        guard let message = WEventMessage.parse(raw) else { return }
        guard WijahaNative.shared.account != nil else { pendingEvents = Array((pendingEvents + [message]).suffix(4)); return }
        applyEvent(message)
    }

    private func applyEvent(_ message: WEventMessage) {
        guard let account = WijahaNative.shared.account,
              let next = WEventRules.apply(message, to: WijahaShared.readEvents(), account: account, now: Date()) else { return }
        WijahaShared.writeEvents(next)
        for kind in ["WijahaProjects", "WijahaQuickAccess", "WijahaEventChosen"] { WidgetCenter.shared.reloadTimelines(ofKind: kind) }
    }

    /// Signed out (or another account): nothing of the last person remains outside the app.
    func forget() {
        last = nil
        pendingEvents = []
        indexedProjects = []
        indexedAccount = nil
        catalogueFetchedAt = nil
        projectsFetchedAt = nil
        WijahaLive.end()   // another person: every card goes now, the lingering one too
        WijahaShared.clear()
        WidgetCenter.shared.reloadAllTimelines()
        KitSpotlight.clear(domain: Self.spotlightDomain)
        privateIndex.deleteAllSearchableItems { _ in }
    }

    // MARK: Today's practice (the practice widget, «ابدأ تدريباً»)

    /// Changes the card of the signed-in person (a card of anyone else is replaced by an empty one first).
    private func practice(_ change: (WijahaPracticeCard) -> WijahaPracticeCard) {
        guard let account = WijahaNative.shared.account else { return }
        let arabic = WijahaNative.shared.arabic
        let stored = WijahaShared.readPractice()
        var card = stored ?? .empty(account: account, arabic: arabic)
        if card.account != account { card = .empty(account: account, arabic: arabic) }
        let next = change(card)
        // Written whenever it differs from what is stored (a card of another person is always replaced).
        guard next != stored else { return }
        WijahaShared.writePractice(next)
        if WijahaPracticeRules.invalidatesPick(old: stored, new: next) { WijahaShared.clearPick() }
        WidgetCenter.shared.reloadTimelines(ofKind: "WijahaPractice")
        if next.catalogue != card.catalogue || next.arabic != card.arabic {
            indexScenarios(next)
            if #available(iOS 16.4, *) { WijahaShortcuts.updateAppShortcutParameters() }
        }
    }

    /// The Practice screen (or the fetch below) loaded the catalogue.
    func practiceCatalogue(_ scenarios: [WScenario]) {
        catalogueFetchedAt = Date()
        let list = scenarios.map { WijahaPracticeCard.Scenario(id: $0.id, titleAr: $0.titleAr, titleEn: $0.titleEn, level: $0.level, minutes: $0.estimatedMinutes) }
        practice { WijahaPracticeRules.adopt($0, catalogue: list, arabic: WijahaNative.shared.arabic) }
    }

    /// The last situation of a simulation was answered: today counts.
    func practiceFinished() { practice { WijahaPracticeRules.record($0, finishedAt: Date()) } }

    /// A report recommended what to practise next.
    func practiceRecommended(_ scenarioId: String?) { practice { WijahaPracticeRules.recommend($0, scenarioId: scenarioId) } }

    /// The widget and Siri need the catalogue even before the Practice tab is opened: once per six hours, the same
    /// request the Practice screen makes (through the page).
    /// GET /api/projects at most every 15 minutes while signed in: the list's own load indexes every project
    /// (protected index) and keeps the cache Siri's project query reads.
    private func refreshProjectsIfNeeded() {
        guard WijahaNative.shared.isSignedIn else { return }
        if let at = projectsFetchedAt, Date().timeIntervalSince(at) < 15 * 60 { return }
        projectsFetchedAt = Date()
        Task { @MainActor [projects] in
            await projects.load(force: true)
            if projects.resource.value == nil { self.projectsFetchedAt = nil }
        }
    }

    private func refreshCatalogueIfNeeded() {
        if let at = catalogueFetchedAt, Date().timeIntervalSince(at) < 6 * 3600 { return }
        catalogueFetchedAt = Date()
        Task { @MainActor in
            guard let list: WScenarioList = try? await WijahaNative.shared.api.get("/api/scenarios") else { catalogueFetchedAt = nil; return }
            practiceCatalogue(list.scenarios)
        }
    }

    /// «ابدأ تدريباً» (Siri, Shortcuts, the widget, Spotlight): the Practice tab, then the scenario's runner.
    /// A scenario the card does not know only opens the Practice list.
    func startPractice(scenarioId: String?) {
        let card = WijahaShared.readPracticeAsShown()
        let known = card?.catalogue.first { $0.id == scenarioId }
        ShellModel.shared.open(WijahaScreen.practice.root)
        guard let s = known ?? (scenarioId == nil ? WijahaPracticeRules.next(card) : nil) else { return }
        let scenario = WScenario(id: s.id, titleAr: s.titleAr, titleEn: s.titleEn, level: s.level, estimatedMinutes: s.minutes)
        ShellModel.shared.whenSignedIn { WijahaNative.shared.requestScenario(scenario) }
    }

    /// The Control Center control: the home request box, empty. Nothing is written into it or sent.
    func openAskBox() {
        ShellModel.shared.open(WijahaScreen.home.root)
        guard let req = WPageRequest.prefill(nil) else { return }
        ShellModel.shared.whenSignedIn { WijahaNative.shared.requestPage(req) }
    }

    // MARK: Spotlight

    /// The person's projects (the Projects screen's list, and the page's recent ones), in the protected index.
    func indexProjects(_ list: [WProject]? = nil, recent: [WProject] = []) {
        // Another person's projects never stay next to this person's.
        let account = WijahaNative.shared.account
        let switched = account != indexedAccount
        if switched { indexedProjects = []; indexedAccount = account }
        guard account != nil else { return }
        var entries = list.map { $0.map(Self.entry) } ?? indexedProjects
        for p in recent where !entries.contains(where: { $0.id == Self.projectPrefix + p.id }) { entries.append(Self.entry(p)) }
        entries = entries.filter { !$0.title.trimmingCharacters(in: .whitespaces).isEmpty && WijahaLink.projectRoute(String($0.id.dropFirst(Self.projectPrefix.count))) != nil }
        guard entries != indexedProjects || switched else { return }
        indexedProjects = entries
        if #available(iOS 16.4, *) { WijahaShortcuts.updateAppShortcutParameters() }
        let items = KitSpotlight.items(entries, domain: Self.spotlightDomain, appName: ShellBrand.name, ttlDays: 30)
        let index = privateIndex
        index.deleteSearchableItems(withDomainIdentifiers: [Self.spotlightDomain]) { _ in
            if !items.isEmpty { index.indexSearchableItems(items) { _ in } }
        }
    }

    private static func entry(_ p: WProject) -> KitSpotlight.Entry {
        let arabic = WijahaNative.shared.arabic
        return KitSpotlight.Entry(id: projectPrefix + p.id, title: p.title,
                                  detail: arabic ? "مشروع في وجاهة" : "A WIJAHA project",
                                  keywords: arabic ? ["مشروع", "خطة"] : ["project", "plan"])
    }

    /// The public practice catalogue: «ابدأ» from Spotlight starts the scenario.
    private func indexScenarios(_ card: WijahaPracticeCard) {
        let entries = card.catalogue.map { s in
            KitSpotlight.Entry(id: Self.scenarioPrefix + s.id, title: s.title(arabic: card.arabic),
                               detail: card.arabic ? "محاكاة · \(s.minutes) دقائق" : "Practice · \(s.minutes) min",
                               keywords: card.arabic ? ["محاكاة", "تدريب", "مقابلة"] : ["practice", "simulation", "interview"])
        }
        let items = KitSpotlight.items(entries, domain: Self.scenarioDomain, appName: ShellBrand.name, ttlDays: 30)
        let index = privateIndex
        index.deleteSearchableItems(withDomainIdentifiers: [Self.scenarioDomain]) { _ in
            if !items.isEmpty { index.indexSearchableItems(items) { _ in } }
        }
    }

    /// A Spotlight result: a project opens in the page, a scenario starts, once signed in.
    /// Returns false for any other id (the shell's destinations handle those).
    func open(fromSpotlightID id: String) -> Bool {
        if id.hasPrefix(Self.scenarioPrefix) {
            let sid = String(id.dropFirst(Self.scenarioPrefix.count))
            guard WijahaLink.isSafeID(sid) else { return false }
            startPractice(scenarioId: sid)
            return true
        }
        guard id.hasPrefix(Self.projectPrefix) else { return false }
        return openProject(id: String(id.dropFirst(Self.projectPrefix.count)))
    }

    /// A project (Spotlight, Siri, Shortcuts): its page, once signed in.
    @discardableResult
    func openProject(id: String) -> Bool {
        guard let route = WijahaLink.projectRoute(id) else { return false }
        ShellModel.shared.open(WijahaScreen.projects.root)
        ShellModel.shared.whenSignedIn { WijahaNative.shared.goWeb(route) }
        return true
    }

    // MARK: Links

    /// `wijaha://open/<id>` (widget): opens a destination once the person is signed in. Unknown ids are ignored.
    /// `wijaha://auth` (sign-in) is not ours: it returns false and goes on to Capacitor.
    func handle(url: URL) -> Bool {
        guard let id = WijahaLink.destination(from: url), let route = WijahaLink.routes[id] else { return false }
        if id == "practice", let scenario = WijahaLink.scenario(from: url) { startPractice(scenarioId: scenario); return true }
        // The Live Activity's «شاهد التقرير»: the Practice tab, then that run's report once signed in.
        if id == "practice", let run = WijahaLink.report(from: url) {
            ShellModel.shared.open(route)
            ShellModel.shared.whenSignedIn { WijahaNative.shared.requestReport(run) }
            return true
        }
        ShellModel.shared.open(route)
        return true
    }
}
