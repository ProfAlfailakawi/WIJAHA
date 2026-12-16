import WidgetKit
import SwiftUI

@main
struct WijahaWidgetsBundle: WidgetBundle {
    var body: some Widget {
        if #available(iOS 17.0, *) { WijahaQuickAccessWidget() }
        WijahaProjectsWidget()
        WijahaPracticeWidget()
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) { WijahaSimulationLiveActivity() }
        if #available(iOS 16.2, *) { WijahaMomentLiveActivity() }
        #endif
        if #available(iOS 18.0, *) { WijahaAskControl() }
    }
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
    static let sample = WijahaBriefing(account: "", updatedAt: Date(), arabic: true, count: 3, destination: "projects")
}

struct WijahaProjectsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WijahaProjects", provider: WijahaProvider()) { entry in
            WijahaProjectsView(entry: entry).widgetURL(WijahaLink.url(entry.briefing?.destination ?? "projects"))
        }
        .configurationDisplayName("وجاهة")
        .description("عدد مشاريعك الحديثة للوصول السريع.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline, .accessoryCircular])
        .accountCarPlayPolicy()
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

    // Only the count, never a project's title (a widget is seen by others).
    private var count: Int { entry.briefing?.count ?? 0 }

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
            if entry.briefing != nil {
                if count > 0 {
                    Text("\(count)").font(.system(size: 40, weight: .bold, design: .serif).monospacedDigit()).foregroundStyle(.white)
                    Text(t("مشاريع حديثة", "Recent projects")).font(.caption).foregroundStyle(.white.opacity(0.75))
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
            Spacer(minLength: 0)
            if entry.briefing != nil, count > 0 {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("\(count)").font(.system(size: 44, weight: .bold, design: .serif).monospacedDigit()).foregroundStyle(.white)
                    Text(t("مشاريع حديثة في انتظارك", "recent projects are waiting")).font(.subheadline.weight(.semibold)).foregroundStyle(.white.opacity(0.85))
                }
            } else {
                Text(entry.briefing == nil ? t("افتح وجاهة", "Open WIJAHA") : t("ابدأ مشروعك الأول", "Start your first project"))
                    .font(.title3.weight(.bold)).foregroundStyle(.white)
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}


// Home Screen reading of the app's existing, role-scoped briefing.
@available(iOS 17.0, *)
struct WijahaQuickAccessWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "WijahaQuickAccess", provider: WijahaProvider()) { entry in
            QuickPanel(title: "وجاهة", tint: Color(red: 0.2863, green: 0.2275, blue: 0.1882),
                first: ("المشاريع", "folder", WijahaLink.url("projects")),
                second: ("التدريب", "person.crop.circle", WijahaLink.url("practice")), reading: reading(entry), symbol: "folder")
        }
        .configurationDisplayName("وجاهة · نظرة موجزة")
        .description("نظرة على المعلومات المتاحة في التطبيق.")
        .supportedFamilies([.systemMedium, .systemLarge])
        .accountCarPlayPolicy()
    }

    private func reading(_ entry: WijahaEntry) -> QuickReading? {
        guard let b = entry.briefing, !b.account.isEmpty else { return nil }
        return QuickReading(headline: b.arabic ? "المشاريع" : "Projects", detail: "",
            metrics: [(b.arabic ? "مشاريع حديثة" : "Recent projects", b.count)],
            url: WijahaLink.url(b.destination), date: b.updatedAt, english: !b.arabic)
    }
}

@available(iOS 17.0, *)
private struct QuickReading {
    var headline: String
    var detail: String
    var metrics: [(String, Int)]
    var url: URL
    var date: Date?
    var english = false
    var progress: Double? = nil
}

@available(iOS 17.0, *)
private struct QuickPanel: View {
    let title: String
    let tint: Color
    let first: (String, String, URL)
    let second: (String, String, URL)
    let reading: QuickReading?
    let symbol: String
    @Environment(\.widgetFamily) private var family

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(spacing: 7) {
                Image(systemName: symbol).font(.caption.weight(.semibold))
                    .padding(6).background(.white.opacity(0.17), in: Circle())
                Text(title).font(.subheadline.weight(.semibold))
                Spacer(minLength: 0)
                if let date = reading?.date {
                    Text(date, style: .relative).font(.caption2).foregroundStyle(.white.opacity(0.8))
                }
            }
            if let reading {
                Link(destination: reading.url) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(reading.headline).font(.headline.weight(.semibold)).lineLimit(family == .systemLarge ? 4 : 2)
                        if !reading.detail.isEmpty {
                            Text(reading.detail).font(.caption).foregroundStyle(.white.opacity(0.84)).lineLimit(2)
                        }
                        if let progress = reading.progress {
                            ProgressView(value: progress).tint(.white)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }.privacySensitive()
                if !reading.metrics.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(Array(reading.metrics.prefix(2).enumerated()), id: \.offset) { _, metric in
                            HStack(spacing: 5) {
                                Text("\(metric.1)").font(.subheadline.monospacedDigit().weight(.bold))
                                Text(metric.0).font(.caption2).lineLimit(1).minimumScaleFactor(0.7)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 5)
                            .background(.white.opacity(0.15), in: RoundedRectangle(cornerRadius: 9))
                        }
                    }.privacySensitive()
                }
            }
            if family == .systemLarge || reading == nil {
                Spacer(minLength: 0)
                HStack(spacing: 8) {
                    shortcut(first)
                    shortcut(second)
                }
            }
        }
        .foregroundStyle(.white)
        .environment(\.layoutDirection, reading?.english == true ? .leftToRight : .rightToLeft)
        .containerBackground(for: .widget) {
            ZStack(alignment: .topTrailing) {
                LinearGradient(colors: [tint, tint.opacity(0.85), Color(white: 0.09)], startPoint: .topLeading, endPoint: .bottomTrailing)
                Circle().stroke(.white.opacity(0.08), lineWidth: 20).frame(width: 120, height: 120).offset(x: 35, y: -65)
            }.clipped()
        }
    }

    private func shortcut(_ item: (String, String, URL)) -> some View {
        Link(destination: item.2) {
            HStack(spacing: 6) {
                Image(systemName: item.1).font(.caption.weight(.semibold))
                Text(item.0).font(.caption.weight(.semibold)).lineLimit(2)
                Spacer(minLength: 0)
            }.padding(9).frame(maxWidth: .infinity, alignment: .leading)
                .background(.white.opacity(0.16), in: RoundedRectangle(cornerRadius: 11))
        }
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
