import AppIntents
import SwiftUI

// MARK: - Siri, Shortcuts and Spotlight actions
//
// Every action opens the app on the screen it names, through the shell's own routes (ShellModel.open, the page's
// own `go` / `prefillQuery`; a request is only written into the box, never sent). Nothing is spoken: no intent returns a dialog, and the one read-only action shows a
// silent card. Nothing is deleted, sent or paid from here. Scenarios come from the catalogue the Practice screen
// loads (kept in the shared keychain item), projects from the Projects screen's own cached list and the page's
// recent ones; a signed-out device has none.

// MARK: Entities

@available(iOS 16.0, *)
struct ScenarioEntity: AppEntity {
    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "سيناريو محاكاة")
    static var defaultQuery = ScenarioQuery()

    var id: String
    var title: String
    var minutes: Int
    var arabic: Bool

    init(_ s: WijahaPracticeCard.Scenario, arabic: Bool) {
        id = s.id; title = s.title(arabic: arabic); minutes = s.minutes; self.arabic = arabic
    }

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(title)",
                              subtitle: arabic ? "\(minutes) دقائق" : "\(minutes) min",
                              image: DisplayRepresentation.Image(systemName: "person.2.wave.2"))
    }
}

@available(iOS 16.0, *)
struct ScenarioQuery: EntityStringQuery {
    private static func card() -> WijahaPracticeCard? { WijahaShared.readPracticeAsShown() }

    func entities(for identifiers: [ScenarioEntity.ID]) async throws -> [ScenarioEntity] {
        guard let card = Self.card() else { return [] }
        return card.catalogue.filter { identifiers.contains($0.id) }.map { ScenarioEntity($0, arabic: card.arabic) }
    }

    /// The suggestions first (what the widget would start), then the rest of the catalogue.
    func suggestedEntities() async throws -> [ScenarioEntity] {
        guard let card = Self.card() else { return [] }
        let first = WijahaPracticeRules.suggestions(card)
        let rest = card.catalogue.filter { s in !first.contains { $0.id == s.id } }
        return (first + rest).map { ScenarioEntity($0, arabic: card.arabic) }
    }

    func entities(matching string: String) async throws -> [ScenarioEntity] {
        let card = Self.card()
        return WijahaPracticeRules.matching(card, string).map { ScenarioEntity($0, arabic: card?.arabic ?? true) }
    }
}

@available(iOS 16.0, *)
struct ProjectEntity: AppEntity {
    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "مشروع")
    static var defaultQuery = ProjectQuery()

    var id: String
    var title: String

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(title)", image: DisplayRepresentation.Image(systemName: "folder"))
    }
}

@available(iOS 16.0, *)
struct ProjectQuery: EntityStringQuery {
    /// The Projects screen's cached list (the signed-in person's own folder) and the page's recent projects.
    @MainActor private static func all() -> [ProjectEntity] {
        let native = WijahaNative.shared
        guard native.isSignedIn else { return [] }
        let cached = native.store.load(WProjectList.self, key: "projects")?.value.projects ?? []
        return WProjects.merge(cached: cached, recent: native.recentProjects).map { ProjectEntity(id: $0.id, title: $0.title) }
    }

    func entities(for identifiers: [ProjectEntity.ID]) async throws -> [ProjectEntity] {
        await MainActor.run { Self.all() }.filter { identifiers.contains($0.id) }
    }

    func suggestedEntities() async throws -> [ProjectEntity] { await MainActor.run { Self.all() } }

    func entities(matching string: String) async throws -> [ProjectEntity] {
        let all = await MainActor.run { Self.all() }
        let hits = Set(WProjects.filter(all.map { WProject(id: $0.id, title: $0.title) }, query: string).map(\.id))
        return all.filter { hits.contains($0.id) }
    }
}

// MARK: Enums

@available(iOS 16.0, *)
enum WijahaSectionOption: String, AppEnum {
    case home, projects, tools, practice

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "قسم")
    static var caseDisplayRepresentations: [WijahaSectionOption: DisplayRepresentation] = [
        .home: DisplayRepresentation(title: "الرئيسية", image: .init(systemName: "house")),
        .projects: DisplayRepresentation(title: "مشاريعي", image: .init(systemName: "folder")),
        .tools: DisplayRepresentation(title: "الأدوات", image: .init(systemName: "square.grid.2x2")),
        .practice: DisplayRepresentation(title: "المحاكاة", image: .init(systemName: "person.2.wave.2")),
    ]

    var screen: WijahaScreen {
        switch self {
        case .home: return .home
        case .projects: return .projects
        case .tools: return .tools
        case .practice: return .practice
        }
    }
}

@available(iOS 16.0, *)
enum WijahaToolOption: String, AppEnum {
    case seating, visuals, showcase, posture, live, voice, photoCheck, event, orgProtocol, occasions, learn, check, review

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "أداة")
    static var caseDisplayRepresentations: [WijahaToolOption: DisplayRepresentation] = [
        .seating: DisplayRepresentation(title: "الجلوس", image: .init(systemName: "chair.lounge")),
        .visuals: DisplayRepresentation(title: "المرئيات", image: .init(systemName: "square.on.square.squareshape.controlhandles")),
        .showcase: DisplayRepresentation(title: "المعرض", image: .init(systemName: "diamond")),
        .posture: DisplayRepresentation(title: "لغة الجسد", image: .init(systemName: "figure.stand")),
        .live: DisplayRepresentation(title: "وجاهة مباشر", image: .init(systemName: "dot.radiowaves.left.and.right")),
        .voice: DisplayRepresentation(title: "محاكاة صوتية", image: .init(systemName: "mic")),
        .photoCheck: DisplayRepresentation(title: "فحص الصورة", image: .init(systemName: "camera")),
        .event: DisplayRepresentation(title: "ملف الفعالية", image: .init(systemName: "list.clipboard")),
        .orgProtocol: DisplayRepresentation(title: "بروتوكول المؤسسة", image: .init(systemName: "building.2")),
        .occasions: DisplayRepresentation(title: "رادار المناسبات", image: .init(systemName: "dot.scope")),
        .learn: DisplayRepresentation(title: "التعلّم", image: .init(systemName: "rosette")),
        .check: DisplayRepresentation(title: "فحص الخطة", image: .init(systemName: "checkmark.seal")),
        .review: DisplayRepresentation(title: "حالة المراجعة", image: .init(systemName: "checkmark.shield")),
    ]

    var key: WijahaToolKey { WijahaToolKey(rawValue: rawValue) ?? .seating }
}

// MARK: Intents

/// «ابدأ تدريباً»: the next suggested scenario (the report's recommendation first), or the one named.
@available(iOS 16.0, *)
struct StartPracticeIntent: AppIntent {
    static var title: LocalizedStringResource = "ابدأ تدريباً"
    static var description = IntentDescription("تفتح المحاكاة على السيناريو التالي المقترح لك، أو على السيناريو الذي تختاره.")
    static var openAppWhenRun = true
    /// iOS 26+: the declaration the system reads (`openAppWhenRun` above serves iOS 16–25).
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @Parameter(title: "السيناريو")
    var scenario: ScenarioEntity?

    static var parameterSummary: some ParameterSummary { Summary("ابدأ \(\.$scenario)") }

    init() {}
    init(scenario: ScenarioEntity?) { self.scenario = scenario }

    func perform() async throws -> some IntentResult {
        let id = scenario?.id
        await MainActor.run { WijahaCompanion.shared.startPractice(scenarioId: id) }
        return .result()
    }
}

@available(iOS 16.0, *)
struct OpenProjectIntent: AppIntent {
    static var title: LocalizedStringResource = "افتح مشروعاً"
    static var description = IntentDescription("تفتح أحد مشاريعك في وجاهة.")
    static var openAppWhenRun = true
    /// iOS 26+: the declaration the system reads (`openAppWhenRun` above serves iOS 16–25).
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @Parameter(title: "المشروع")
    var project: ProjectEntity

    static var parameterSummary: some ParameterSummary { Summary("افتح \(\.$project)") }

    func perform() async throws -> some IntentResult {
        let id = project.id
        await MainActor.run { _ = WijahaCompanion.shared.openProject(id: id) }
        return .result()
    }
}

@available(iOS 16.0, *)
struct OpenSectionIntent: AppIntent {
    static var title: LocalizedStringResource = "افتح قسماً في وجاهة"
    static var description = IntentDescription("تفتح الرئيسية أو مشاريعك أو الأدوات أو المحاكاة.")
    static var openAppWhenRun = true
    /// iOS 26+: the declaration the system reads (`openAppWhenRun` above serves iOS 16–25).
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @Parameter(title: "القسم", default: .practice)
    var section: WijahaSectionOption

    static var parameterSummary: some ParameterSummary { Summary("افتح \(\.$section)") }

    func perform() async throws -> some IntentResult {
        let root = section.screen.root
        await MainActor.run { ShellModel.shared.open(root) }
        return .result()
    }
}

/// One of the thirteen tools (seating, body language, voice practice…), opened as the Tools screen opens it.
@available(iOS 16.0, *)
struct OpenToolIntent: AppIntent {
    static var title: LocalizedStringResource = "افتح أداة"
    static var description = IntentDescription("تفتح أداة من أدوات وجاهة، مثل المحاكاة الصوتية أو لغة الجسد أو الجلوس.")
    static var openAppWhenRun = true
    /// iOS 26+: the declaration the system reads (`openAppWhenRun` above serves iOS 16–25).
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @Parameter(title: "الأداة", default: .voice)
    var tool: WijahaToolOption

    static var parameterSummary: some ParameterSummary { Summary("افتح \(\.$tool)") }

    func perform() async throws -> some IntentResult {
        let path = tool.key.path
        await MainActor.run {
            ShellModel.shared.open(WijahaScreen.tools.root)
            guard let req = WPageRequest.tool(path) else { return }
            ShellModel.shared.whenSignedIn { WijahaNative.shared.requestPage(req) }
        }
        return .result()
    }
}

/// The home request box, prefilled: the text is written into the box and the person presses send themselves.
/// Nothing is submitted (no AI request runs) from Siri or Shortcuts. Blank, it just opens the box.
@available(iOS 16.0, *)
struct AskWijahaIntent: AppIntent {
    static var title: LocalizedStringResource = "اكتب طلباً في وجاهة"
    static var description = IntentDescription("تفتح صندوق الطلب في الرئيسية وتكتب فيه مناسبتك أو سؤالك؛ تراجعه ثم تضغط إرسال بنفسك.")
    static var openAppWhenRun = true
    /// iOS 26+: the declaration the system reads (`openAppWhenRun` above serves iOS 16–25).
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    /// Optional: Siri never asks for it aloud; without it the box opens empty.
    @Parameter(title: "الطلب", inputOptions: String.IntentInputOptions(multiline: true))
    var request: String?

    static var parameterSummary: some ParameterSummary { Summary("اكتب \(\.$request) في صندوق الطلب") }

    func perform() async throws -> some IntentResult {
        let text = request
        await MainActor.run {
            ShellModel.shared.open(WijahaScreen.home.root)
            guard let req = WPageRequest.prefill(text) else { return }
            ShellModel.shared.whenSignedIn { WijahaNative.shared.requestPage(req) }
        }
        return .result()
    }
}

/// A silent card: the streak, today, and the next scenario. No dialog, nothing spoken.
@available(iOS 16.0, *)
struct PracticeProgressIntent: AppIntent {
    static var title: LocalizedStringResource = "تقدّمي في التدريب"
    static var description = IntentDescription("تعرض أيامك المتتالية في المحاكاة والسيناريو التالي، دون أن تفتح التطبيق.")

    func perform() async throws -> some IntentResult & ShowsSnippetView {
        let card = WijahaShared.readPracticeAsShown()
        return .result(view: PracticeSnippet(card: card, now: Date()))
    }
}

// MARK: The silent card

@available(iOS 16.0, *)
struct PracticeSnippet: View {
    let card: WijahaPracticeCard?
    let now: Date

    private var arabic: Bool { card?.arabic ?? true }
    private func t(_ ar: String, _ en: String) -> String { arabic ? ar : en }

    var body: some View {
        let streak = WijahaPracticeRules.streak(card, now: now)
        let today = WijahaPracticeRules.practicedToday(card, now: now)
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Image(systemName: today ? "flame.fill" : "flame").font(.title2).foregroundStyle(WijahaPalette.gold)
                VStack(alignment: .leading, spacing: 2) {
                    Text(card == nil ? t("افتح وجاهة وسجّل الدخول", "Open WIJAHA and sign in")
                         : streak == 0 ? t("ابدأ سلسلتك اليوم", "Start your streak today")
                         : t("\(streak) أيام متتالية", "\(streak)-day streak"))
                        .font(.headline.monospacedDigit())
                    Text(today ? t("تمرّنت اليوم", "You practised today") : t("لم تتمرّن اليوم بعد", "Not practised today yet"))
                        .font(.subheadline).foregroundStyle(.secondary)
                }
            }
            if let next = WijahaPracticeRules.next(card) {
                Divider()
                Label {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(t("التالي", "Next")).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                        Text(next.title(arabic: arabic)).font(.body.weight(.semibold)).lineLimit(2)
                        Text(t("\(next.minutes) دقائق", "\(next.minutes) min")).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                    }
                } icon: { Image(systemName: "person.2.wave.2").foregroundStyle(WijahaPalette.gold) }
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .environment(\.layoutDirection, arabic ? .rightToLeft : .leftToRight)
    }
}

// MARK: Shortcuts (English phrases here, Arabic in ar.lproj/AppShortcuts.strings; every phrase names the app)

@available(iOS 16.0, *)
struct WijahaShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: StartPracticeIntent(), phrases: [
            "Start practice in \(.applicationName)",
            "Start a simulation in \(.applicationName)",
            "Practice with \(.applicationName)",
            "Start \(\.$scenario) in \(.applicationName)",
        ], shortTitle: "ابدأ تدريباً", systemImageName: "figure.wave")
        AppShortcut(intent: PracticeProgressIntent(), phrases: [
            "My progress in \(.applicationName)",
            "My practice streak in \(.applicationName)",
        ], shortTitle: "تقدّمي", systemImageName: "flame")
        AppShortcut(intent: OpenToolIntent(), phrases: [
            "Open \(\.$tool) in \(.applicationName)",
            "Open a tool in \(.applicationName)",
        ], shortTitle: "افتح أداة", systemImageName: "square.grid.2x2")
        AppShortcut(intent: OpenProjectIntent(), phrases: [
            "Open my project in \(.applicationName)",
            "Open \(\.$project) in \(.applicationName)",
        ], shortTitle: "افتح مشروعاً", systemImageName: "folder")
        AppShortcut(intent: AskWijahaIntent(), phrases: [
            "Write a request in \(.applicationName)",
        ], shortTitle: "اكتب طلباً", systemImageName: "square.and.pencil")
        AppShortcut(intent: OpenSectionIntent(), phrases: [
            "Open \(\.$section) in \(.applicationName)",
        ], shortTitle: "افتح قسماً", systemImageName: "rectangle.grid.1x2")
    }
}
