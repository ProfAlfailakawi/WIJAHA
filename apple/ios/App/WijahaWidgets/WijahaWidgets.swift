import WidgetKit
import SwiftUI
import AppIntents

@main
struct WijahaWidgetsBundle: WidgetBundle {
    var body: some Widget {
        if #available(iOS 17.0, *) { WijahaQuickAccessWidget() }
        WijahaProjectsWidget()
        WijahaPracticeWidget()
        if #available(iOS 17.0, *) { WijahaEventChosenWidget() }
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) { WijahaSimulationLiveActivity() }
        if #available(iOS 16.2, *) { WijahaMomentLiveActivity() }
        #endif
        if #available(iOS 18.0, *) { WijahaAskControl() }
    }
}

// MARK: - The person's event, read from the shared keychain item: no network, no key

struct WijahaEntry: TimelineEntry {
    let date: Date
    let briefing: WijahaBriefing?
    let book: WEventBook?
    var chosen: String? = nil

    var glance: WEventGlance? { WEventGlance.make(book, chosen: chosen, now: date) }
    var arabic: Bool { book?.arabic ?? briefing?.arabic ?? true }
    var relevance: TimelineEntryRelevance? { TimelineEntryRelevance(score: glance?.relevance ?? 0) }
}

enum WijahaReading {
    static func entry(at date: Date, preview: Bool, chosen: String? = nil) -> WijahaEntry {
        var book = WijahaShared.readEvents()
        var briefing = WijahaShared.readBriefing()
        // Another person's event never stands next to this person's projects.
        if let b = book, let who = briefing?.account, b.account != who { book = nil }
        if preview, book?.events.isEmpty != false { book = sample(date); briefing = nil }
        return WijahaEntry(date: date, briefing: briefing, book: book, chosen: chosen)
    }

    static func timeline(chosen: String? = nil) -> Timeline<WijahaEntry> {
        let now = Date()
        let first = entry(at: now, preview: false, chosen: chosen)
        let dates = WEventGlance.dates(first.book, chosen: chosen, now: now)
        let entries = dates.map { WijahaEntry(date: $0, briefing: first.briefing, book: first.book, chosen: chosen) }
        // The app reloads on every real change; the system only needs to come back once these entries are spent.
        return Timeline(entries: entries, policy: entries.count > 1 ? .atEnd : .never)
    }

    static func sample(_ now: Date) -> WEventBook {
        let start = now.addingTimeInterval(3 * 86_400)
        return WEventBook(account: "", arabic: true, updatedAt: now, events: [
            WEventPlan(templateId: "official-reception", start: start,
                       steps: [.init(start: start, end: start.addingTimeInterval(600), title: "وصول الضيف الرئيسي والاستقبال والسلام")],
                       missing: ["dress", "rsvp"], delayMin: 0, fromSheet: false)])
    }
}

struct WijahaProvider: TimelineProvider {
    func placeholder(in context: Context) -> WijahaEntry { WijahaEntry(date: Date(), briefing: nil, book: WijahaReading.sample(Date())) }
    func getSnapshot(in context: Context, completion: @escaping (WijahaEntry) -> Void) {
        completion(WijahaReading.entry(at: Date(), preview: context.isPreview))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<WijahaEntry>) -> Void) {
        completion(WijahaReading.timeline())
    }
}

/// «ما فعاليتي القادمة؟» (same kind as before: a placed widget keeps working).
struct WijahaProjectsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WijahaProjects", provider: WijahaProvider()) { entry in
            WijahaEventWidgetView(entry: entry)
        }
        .configurationDisplayName("فعاليتي القادمة")
        .description("اليوم والوقت والعدّ التنازلي على بطاقة دعوة.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular])
        .accountCarPlayPolicy()
    }
}

/// «ما برنامج الفعالية؟»
@available(iOS 17.0, *)
struct WijahaQuickAccessWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WijahaQuickAccess", provider: WijahaProvider()) { entry in
            WijahaProgrammeWidgetView(entry: entry)
        }
        .configurationDisplayName("برنامج الفعالية")
        .description("التجهيزات الباقية قبل الموعد، والفقرة الحالية والتالية يومه.")
        .supportedFamilies([.systemMedium, .systemLarge])
        .accountCarPlayPolicy()
    }
}

private extension View {
    /// The invitation paper on Home Screen sizes (removed by the system in StandBy and tinted modes), clear on the Lock Screen.
    @ViewBuilder func invitation(_ family: WidgetFamily, _ ink: WInk) -> some View {
        let isAccessory = family == .accessoryRectangular || family == .accessoryInline || family == .accessoryCircular
        if #available(iOS 17.0, *) {
            if isAccessory { self.containerBackground(for: .widget) { Color.clear } }
            else { self.padding(3).containerBackground(for: .widget) { WInvitationPaper(ink: ink) } }
        } else {
            if isAccessory { self } else { self.padding(16).background(WInvitationPaper(ink: ink)) }
        }
    }
}

/// StandBy and the tinted Home Screen drop the paper: the night inks then read on the dark ground.
private struct PaperInk<Content: View>: View {
    @ViewBuilder var content: (WInk) -> Content
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        if #available(iOS 17.0, *) { Removable(scheme: scheme, content: content) } else { content(.of(scheme)) }
    }
    @available(iOS 17.0, *)
    private struct Removable: View {
        let scheme: ColorScheme
        let content: (WInk) -> Content
        @Environment(\.showsWidgetContainerBackground) private var paper
        var body: some View { content(paper ? .of(scheme) : .night) }
    }
}

struct WijahaEventWidgetView: View {
    let entry: WijahaEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        content
            .widgetURL(WijahaLink.url(destination))
            .invitation(family, .of(scheme))
    }

    private var destination: String {
        guard let g = entry.glance else { return entry.briefing?.destination ?? "projects" }
        return g.onTheDay ? "live" : "event"
    }

    @ViewBuilder private var content: some View {
        let glance = entry.glance
        switch family {
        case .accessoryInline:
            if let glance { WEventAccessory(g: glance, kind: .inline).privacySensitive() }
            else { Text(WEventWords.say("وجاهة", "WIJAHA", entry.arabic)) }
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                if let glance { WEventAccessory(g: glance, kind: .circular).privacySensitive() }
                else { Image(systemName: "envelope").font(.title3) }
            }
        case .accessoryRectangular:
            if let glance { WEventAccessory(g: glance, kind: .rectangular).privacySensitive() }
            else { Text(WEventWords.say("وجاهة · لا فعالية قادمة", "WIJAHA · no event ahead", entry.arabic)).font(.headline) }
        default:
            PaperInk { ink in
                if let glance {
                    WEventFace(g: glance, size: family == .systemMedium ? .medium : .small, ink: ink).privacySensitive()
                } else {
                    WBlankFace(projects: entry.briefing?.count, arabic: entry.arabic, ink: ink).privacySensitive()
                }
            }
        }
    }
}

@available(iOS 17.0, *)
struct WijahaProgrammeWidgetView: View {
    let entry: WijahaEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let glance = entry.glance
        PaperInk { ink in
            VStack(spacing: 6) {
                if let glance {
                    WProgrammeFace(g: glance, size: family == .systemLarge ? .large : .medium, ink: ink).privacySensitive()
                } else {
                    WBlankFace(projects: entry.briefing?.count, arabic: entry.arabic, size: family == .systemLarge ? .large : .medium, ink: ink)
                        .privacySensitive()
                }
                if family == .systemLarge || glance == nil {
                    HStack(spacing: 8) {
                        shortcut(WEventWords.say("ملف الفعالية", "Event file", entry.arabic), "envelope.open", "event", ink)
                        shortcut(WEventWords.say("يوم الفعالية", "Event day", entry.arabic), "list.number", "live", ink)
                    }
                }
            }
        }
        .environment(\.layoutDirection, entry.arabic ? .rightToLeft : .leftToRight)
        .widgetURL(WijahaLink.url(glance.map { $0.onTheDay ? "live" : "event" } ?? "projects"))
        .invitation(family, .of(scheme))
    }

    private func shortcut(_ title: String, _ symbol: String, _ destination: String, _ ink: WInk) -> some View {
        Link(destination: WijahaLink.url(destination)) {
            Label(title, systemImage: symbol).font(.caption.weight(.semibold)).foregroundStyle(ink.goldText).lineLimit(1)
                .frame(maxWidth: .infinity).padding(.vertical, 6)
                .background(Capsule().strokeBorder(ink.gold.opacity(0.6), lineWidth: 1))
        }
    }
}

// MARK: - «فعالية محددة»

@available(iOS 17.0, *)
struct WijahaEventChoice: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "فعالية"
    static var defaultQuery = WijahaEventChoiceQuery()
    var id: String
    var title: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }

    static var automatic: WijahaEventChoice { WijahaEventChoice(id: WEventRules.autoChoice, title: "تلقائي (الأقرب)") }
    static var all: [WijahaEventChoice] {
        let book = WijahaShared.readEvents()
        let arabic = book?.arabic ?? true
        return [automatic] + (book?.events ?? []).map {
            WijahaEventChoice(id: $0.templateId, title: "\(WEventWords.template($0.templateId, arabic)) · \(WEventWords.day($0.start, arabic))")
        }
    }
}

@available(iOS 17.0, *)
struct WijahaEventChoiceQuery: EntityQuery {
    /// A choice that is gone still resolves, so the widget can say so and fall back to the nearest.
    func entities(for identifiers: [String]) async throws -> [WijahaEventChoice] {
        let known = WijahaEventChoice.all
        return identifiers.map { id in known.first { $0.id == id } ?? WijahaEventChoice(id: id, title: WEventWords.template(id, true)) }
    }
    func suggestedEntities() async throws -> [WijahaEventChoice] { WijahaEventChoice.all }
    func defaultResult() async -> WijahaEventChoice? { .automatic }
}

@available(iOS 17.0, *)
struct WijahaEventChoiceIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "فعالية محددة"
    static var description = IntentDescription("اختر الفعالية التي تعرضها الودجت.")
    @Parameter(title: "الفعالية") var event: WijahaEventChoice?
}

@available(iOS 17.0, *)
struct WijahaChosenProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> WijahaEntry { WijahaEntry(date: Date(), briefing: nil, book: WijahaReading.sample(Date())) }
    func snapshot(for configuration: WijahaEventChoiceIntent, in context: Context) async -> WijahaEntry {
        WijahaReading.entry(at: Date(), preview: context.isPreview, chosen: configuration.event?.id)
    }
    func timeline(for configuration: WijahaEventChoiceIntent, in context: Context) async -> Timeline<WijahaEntry> {
        WijahaReading.timeline(chosen: configuration.event?.id)
    }
}

@available(iOS 17.0, *)
struct WijahaEventChosenWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "WijahaEventChosen", intent: WijahaEventChoiceIntent.self, provider: WijahaChosenProvider()) { entry in
            WijahaEventWidgetView(entry: entry)
        }
        .configurationDisplayName("فعالية محددة")
        .description("ثبّت بطاقة فعالية تختارها.")
        .supportedFamilies([.systemSmall, .systemMedium])
        .accountCarPlayPolicy()
    }
}

/// CarPlay displays small widgets in a shared vehicle. Keep account-specific screens disfavored there.
extension WidgetConfiguration {
    func accountCarPlayPolicy() -> some WidgetConfiguration {
        if #available(iOS 17.0, *) {
            return disfavoredLocations(carPlayAccountLocations, for: [.systemSmall])
        }
        return self
    }
}

@available(iOS 17.0, *)
private var carPlayAccountLocations: [WidgetLocation] {
    if #available(iOS 26.0, *) { return [.carPlay] }
    return []
}
