import WidgetKit
import SwiftUI
import AppIntents

// MARK: - «تدريب اليوم»: the practice streak and the next scenario, with «ابدأ» and «سيناريو آخر»
//
// Reads the practice card the app writes in the shared keychain item (no App Group): the days a simulation was
// finished and the public scenario catalogue. Nothing private: no answer, score, feedback or project. «ابدأ» opens
// the app on that scenario's runner (wijaha://open/practice?scenario=<id>); «سيناريو آخر» (iOS 17, Button(intent:))
// only moves the widget's own pick (a separate keychain item) to the next suggestion, without opening the app.

/// «سيناريو آخر»: the widget's own button. Runs in the widget extension and touches only the practice card.
@available(iOS 17.0, *)
struct NextPracticeScenarioIntent: AppIntent {
    static var title: LocalizedStringResource = "سيناريو آخر"
    static var description = IntentDescription("تعرض الودجت سيناريو المحاكاة المقترح التالي.")
    static var isDiscoverable = false

    func perform() async throws -> some IntentResult {
        // Only the widget's own pick item is written; the app's card (practice days, catalogue) is read, never rewritten.
        if let card = WijahaShared.readPractice() {
            WijahaShared.writePick(WijahaPracticeRules.nextPick(card: card, current: WijahaShared.readPick()))
        }
        WidgetCenter.shared.reloadTimelines(ofKind: WijahaPracticeWidget.kind)
        return .result()
    }
}

struct PracticeEntry: TimelineEntry {
    let date: Date
    let card: WijahaPracticeCard?
}

struct PracticeProvider: TimelineProvider {
    func placeholder(in context: Context) -> PracticeEntry { PracticeEntry(date: Date(), card: Self.sample) }
    func getSnapshot(in context: Context, completion: @escaping (PracticeEntry) -> Void) {
        completion(PracticeEntry(date: Date(), card: WijahaShared.readPracticeAsShown() ?? (context.isPreview ? Self.sample : nil)))
    }
    /// Now, and again at midnight: «تمرّنت اليوم» and the streak follow the day without the app.
    func getTimeline(in context: Context, completion: @escaping (Timeline<PracticeEntry>) -> Void) {
        let now = Date()
        let card = WijahaShared.readPracticeAsShown()
        let cal = WijahaPracticeRules.calendar()
        let midnight = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: now)) ?? now.addingTimeInterval(6 * 3600)
        completion(Timeline(entries: [PracticeEntry(date: now, card: card), PracticeEntry(date: midnight, card: card)],
                            policy: .after(midnight.addingTimeInterval(60))))
    }

    static let sample: WijahaPracticeCard = {
        let today = WijahaPracticeRules.dayKey(Date())
        let yesterday = WijahaPracticeRules.dayKey(Date().addingTimeInterval(-86_400))
        return WijahaPracticeCard(account: "", arabic: true, updatedAt: Date(), days: [yesterday, today],
                                  catalogue: [.init(id: "sample", titleAr: "استقبال وفد رسمي في المطار", titleEn: "Receiving an official delegation",
                                                    level: 1, minutes: 8)],
                                  recommendedId: nil, pick: 0)
    }()
}

struct WijahaPracticeWidget: Widget {
    nonisolated static let kind = "WijahaPractice"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: Self.kind, provider: PracticeProvider()) { entry in
            PracticeWidgetView(entry: entry)
                .widgetURL(WijahaLink.practiceURL(scenarioId: WijahaPracticeRules.next(entry.card)?.id))
        }
        .configurationDisplayName("تدريب اليوم")
        .description("أيامك المتتالية في المحاكاة والسيناريو التالي، لتبدأ بلمسة.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular])
        .accountCarPlayPolicy()
    }
}

private extension View {
    @ViewBuilder func practiceBackground(_ family: WidgetFamily) -> some View {
        let isAccessory = family == .accessoryRectangular || family == .accessoryInline || family == .accessoryCircular
        if #available(iOS 17.0, *) {
            if isAccessory { self.containerBackground(for: .widget) { Color.clear } }
            else { self.containerBackground(for: .widget) { WijahaPalette.field } }
        } else {
            if isAccessory { self } else { self.padding(14).background(WijahaPalette.field) }
        }
    }
}

struct PracticeWidgetView: View {
    let entry: PracticeEntry
    @Environment(\.widgetFamily) private var family

    private var card: WijahaPracticeCard? { entry.card }
    private var arabic: Bool { card?.arabic ?? true }
    private func t(_ ar: String, _ en: String) -> String { arabic ? ar : en }
    private var streak: Int { WijahaPracticeRules.streak(card, now: entry.date) }
    private var today: Bool { WijahaPracticeRules.practicedToday(card, now: entry.date) }
    private var next: WijahaPracticeCard.Scenario? { WijahaPracticeRules.next(card) }
    private var canShuffle: Bool { WijahaPracticeRules.suggestions(card).count > 1 }

    var body: some View {
        Group {
            switch family {
            case .accessoryInline: inline
            case .accessoryCircular: circular
            case .accessoryRectangular: rectangular
            case .systemMedium: medium
            default: small
            }
        }
        .environment(\.layoutDirection, arabic ? .rightToLeft : .leftToRight)
        .practiceBackground(family)
    }

    private var streakText: String {
        streak == 0 ? t("ابدأ سلسلتك", "Start a streak") : t("\(streak) أيام متتالية", "\(streak)-day streak")
    }

    // MARK: Lock Screen

    private var inline: some View {
        Label(card == nil ? t("وجاهة", "WIJAHA") : streakText, systemImage: today ? "flame.fill" : "flame")
    }

    private var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Image(systemName: today ? "flame.fill" : "flame").font(.caption)
                Text("\(streak)").font(.title3.weight(.bold).monospacedDigit())
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(streakText)
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            Label(streakText, systemImage: today ? "flame.fill" : "flame").font(.caption.weight(.semibold).monospacedDigit())
            if let next {
                Text(next.title(arabic: arabic)).font(.headline).lineLimit(2)
            } else {
                Text(card == nil ? t("افتح وجاهة", "Open WIJAHA") : t("افتح المحاكاة", "Open practice")).font(.headline)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: Home Screen

    private var header: some View {
        HStack(spacing: 6) {
            Label(t("تدريب اليوم", "Today's practice"), systemImage: "figure.wave")
                .font(.caption.weight(.semibold)).foregroundStyle(WijahaPalette.gold)
            Spacer(minLength: 0)
            if today {
                Image(systemName: "checkmark.seal.fill").font(.caption).foregroundStyle(WijahaPalette.gold)
                    .accessibilityLabel(t("تمرّنت اليوم", "Practised today"))
            }
        }
    }

    private var flame: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Image(systemName: today ? "flame.fill" : "flame").font(.title3).foregroundStyle(WijahaPalette.gold)
            Text("\(streak)").font(.system(size: 34, weight: .bold, design: .serif).monospacedDigit()).foregroundStyle(.white)
            Text(t("يوم", streak == 1 ? "day" : "days")).font(.caption.weight(.semibold)).foregroundStyle(.white.opacity(0.75))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(streakText)
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 4) {
            header
            Spacer(minLength: 0)
            if card == nil {
                Text(t("افتح وجاهة وابدأ أول محاكاة", "Open WIJAHA and start your first simulation"))
                    .font(.headline).foregroundStyle(.white).lineLimit(3)
            } else {
                flame
                Text(today ? t("أحسنت، تمرّنت اليوم", "Well done today") : t("لم تتمرّن اليوم بعد", "Not practised today"))
                    .font(.caption2).foregroundStyle(.white.opacity(0.75))
                if let next {
                    Text(next.title(arabic: arabic)).font(.caption.weight(.semibold)).foregroundStyle(.white).lineLimit(2)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var medium: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                header
                Spacer(minLength: 0)
                if card == nil {
                    Text(t("افتح وجاهة", "Open WIJAHA")).font(.headline).foregroundStyle(.white)
                } else {
                    flame
                    WeekDots(days: WijahaPracticeRules.week(card, now: entry.date))
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)

            VStack(alignment: .leading, spacing: 6) {
                if let next {
                    Text(t("التالي", "Up next")).font(.caption2.weight(.semibold)).foregroundStyle(.white.opacity(0.7))
                    Text(next.title(arabic: arabic)).font(.subheadline.weight(.semibold)).foregroundStyle(.white).lineLimit(3)
                    Text(t("\(next.minutes) دقائق · المستوى \(next.level)", "\(next.minutes) min · level \(next.level)"))
                        .font(.caption2.monospacedDigit()).foregroundStyle(.white.opacity(0.7))
                    Spacer(minLength: 0)
                    HStack(spacing: 6) {
                        Link(destination: WijahaLink.practiceURL(scenarioId: next.id)) {
                            Label(t("ابدأ", "Start"), systemImage: "play.fill")
                                .font(.caption.weight(.bold)).foregroundStyle(WijahaPalette.deep)
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(Capsule().fill(WijahaPalette.gold))
                        }
                        if canShuffle, #available(iOS 17.0, *) {
                            Button(intent: NextPracticeScenarioIntent()) {
                                Image(systemName: "arrow.triangle.2.circlepath")
                                    .font(.caption.weight(.bold)).foregroundStyle(WijahaPalette.gold)
                                    .padding(6)
                                    .background(Circle().strokeBorder(WijahaPalette.gold.opacity(0.6), lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(t("سيناريو آخر", "Another scenario"))
                        }
                    }
                } else {
                    Spacer(minLength: 0)
                    Text(t("افتح المحاكاة مرة لتظهر هنا السيناريوهات", "Open Practice once to see scenarios here"))
                        .font(.caption).foregroundStyle(.white.opacity(0.8)).lineLimit(3)
                    Spacer(minLength: 0)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}

/// The last seven days, today last (at the reading end): gold where a simulation was finished.
private struct WeekDots: View {
    let days: [Bool]
    var body: some View {
        HStack(spacing: 5) {
            ForEach(Array(days.enumerated()), id: \.offset) { i, done in
                Circle()
                    .fill(done ? WijahaPalette.gold : Color.white.opacity(0.18))
                    .overlay(Circle().strokeBorder(i == days.count - 1 ? Color.white.opacity(0.8) : .clear, lineWidth: 1))
                    .frame(width: 9, height: 9)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(days.filter { $0 }.count)/7")
    }
}
