import WidgetKit
import SwiftUI

@main
struct WijahaWidgetsBundle: WidgetBundle {
    var body: some Widget { WijahaProjectsWidget() }
}

struct WijahaEntry: TimelineEntry {
    let date: Date
    let briefing: WijahaBriefing?
}

struct WijahaProvider: TimelineProvider {
    func placeholder(in context: Context) -> WijahaEntry { WijahaEntry(date: Date(), briefing: Self.sample) }
    func getSnapshot(in context: Context, completion: @escaping (WijahaEntry) -> Void) {
        completion(WijahaEntry(date: Date(), briefing: WijahaShared.readBriefing() ?? (context.isPreview ? Self.sample : nil)))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<WijahaEntry>) -> Void) {
        let now = Date()
        completion(Timeline(entries: [WijahaEntry(date: now, briefing: WijahaShared.readBriefing())], policy: .after(now.addingTimeInterval(60 * 60))))
    }
    static let sample = WijahaBriefing(account: "", updatedAt: Date(), arabic: true,
                                       recent: ["حفل استقبال وفد رسمي", "مؤتمر صحفي", "عشاء رسمي"], destination: "projects")
}

struct WijahaProjectsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WijahaProjects", provider: WijahaProvider()) { entry in
            WijahaProjectsView(entry: entry).widgetURL(WijahaLink.url(entry.briefing?.destination ?? "projects"))
        }
        .configurationDisplayName("وجاهة")
        .description("آخر مشاريعك للوصول السريع.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular])
    }
}

private extension View {
    /// iOS 17+: containerBackground لكل الأحجام (شفاف لشاشة القفل). iOS 16: خلفية مع حشوة للأحجام الرئيسية فقط.
    @ViewBuilder func fieldBackground(_ family: WidgetFamily) -> some View {
        let isAccessory = family == .accessoryRectangular || family == .accessoryInline || family == .accessoryCircular
        if #available(iOS 17.0, *) {
            if isAccessory { self.containerBackground(for: .widget) { Color.clear } }
            else { self.containerBackground(for: .widget) { WijahaPalette.field } }
        } else {
            if isAccessory { self } else { self.padding(14).background(WijahaPalette.field) }
        }
    }
}

struct WijahaProjectsView: View {
    let entry: WijahaEntry
    @Environment(\.widgetFamily) private var family

    private var arabic: Bool { entry.briefing?.arabic ?? true }
    private func t(_ ar: String, _ en: String) -> String { arabic ? ar : en }
    private var name: String { t("وجاهة", "WIJAHA") }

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
        .fieldBackground(family)
    }

    // Lock Screen: only the count, never a project's title (a Lock Screen is seen by others).
    private var count: Int { entry.briefing?.recent.count ?? 0 }

    private var inline: some View {
        if entry.briefing != nil { Text("\(name) · \(count)") } else { Text(name) }
    }

    private var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Text("\(count)").font(.title3.weight(.bold).monospacedDigit())
                Image(systemName: "folder").font(.caption2)
            }
        }
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(name).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
            if entry.briefing != nil {
                Text(t("مشاريعي", "My projects")).font(.headline)
                Text(count == 0 ? t("لا مشاريع بعد", "No projects yet") : t("\(count) مشاريع حديثة", "\(count) recent projects")).font(.caption)
            } else { Text(t("افتح وجاهة", "Open WIJAHA")).font(.headline) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(name, systemImage: "folder").font(.caption.weight(.semibold)).foregroundStyle(WijahaPalette.gold)
            Spacer(minLength: 0)
            if let b = entry.briefing {
                if let first = b.recent.first {
                    Text(t("آخر مشروع", "Latest project")).font(.caption2).foregroundStyle(.white.opacity(0.75))
                    Text(first).font(.headline).foregroundStyle(.white).lineLimit(3)
                } else {
                    Text(t("ابدأ مشروعك الأول", "Start your first project")).font(.headline).foregroundStyle(.white).lineLimit(3)
                }
            } else { Text(t("افتح وجاهة", "Open WIJAHA")).font(.headline).foregroundStyle(.white) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private var medium: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label(name, systemImage: "folder").font(.caption.weight(.semibold)).foregroundStyle(WijahaPalette.gold)
            if let b = entry.briefing, !b.recent.isEmpty {
                ForEach(Array(b.recent.enumerated()), id: \.offset) { _, title in
                    HStack(spacing: 8) {
                        Circle().fill(WijahaPalette.gold).frame(width: 5, height: 5)
                        Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(.white).lineLimit(1)
                    }
                }
            } else {
                Spacer(minLength: 0)
                Text(entry.briefing == nil ? t("افتح وجاهة", "Open WIJAHA") : t("ابدأ مشروعك الأول", "Start your first project"))
                    .font(.title3.weight(.bold)).foregroundStyle(.white)
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}
