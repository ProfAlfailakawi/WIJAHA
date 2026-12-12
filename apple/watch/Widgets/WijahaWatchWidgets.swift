import RelevanceKit
import SwiftUI
import WidgetKit

// MARK: - Complications and the Smart Stack
//
// Both widgets read the reading the watch app keeps in the shared keychain item (WatchVault): no network, no App Group.
// The face says one thing: the event step («الخطوة 4 من 12»), else the count of new requests, else today's practice.
// The timeline has an entry at each moment the meaning changes; each carries its relevance for the Smart Stack.

@main
struct WijahaWatchWidgets: WidgetBundle {
    var body: some Widget {
        WijahaFaceComplication()
        WijahaEventStackWidget()
    }
}

struct WijahaEntry: TimelineEntry {
    let date: Date
    let snapshot: WatchSnapshot?
    let relevance: TimelineEntryRelevance?
}

struct WijahaProvider: TimelineProvider {
    func placeholder(in context: Context) -> WijahaEntry {
        WijahaEntry(date: Date(), snapshot: WijahaWristSample.snapshot("event", at: Date(), arabic: WijahaWristText.current.arabic), relevance: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (WijahaEntry) -> Void) {
        let now = Date()
        let kept = WatchVault.read()
        completion(WijahaEntry(date: now, snapshot: context.isPreview && kept == nil ? WijahaWristSample.snapshot("event", at: now, arabic: WijahaWristText.current.arabic) : kept, relevance: nil))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WijahaEntry>) -> Void) {
        let now = Date()
        guard let s = WatchVault.read() else {
            completion(Timeline(entries: [WijahaEntry(date: now, snapshot: nil, relevance: nil)], policy: .never))
            return
        }
        let entries = WijahaWrist.timelineDates(s, from: now).map { date in
            WijahaEntry(date: date, snapshot: s, relevance: TimelineEntryRelevance(score: WijahaWrist.relevance(s, at: date)))
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    func relevance() async -> WidgetRelevance<Void> {
        WidgetRelevance(WijahaWrist.relevantSpans(WatchVault.read(), from: Date()).map { span in
            if #available(watchOS 26.0, *) { return WidgetRelevanceAttribute(context: .date(interval: span, kind: .scheduled)) }
            return WidgetRelevanceAttribute(context: .date(from: span.start, to: span.end))
        })
    }
}

struct WijahaFaceComplication: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WijahaWristKinds.next, provider: WijahaProvider()) { entry in
            FaceView(entry: entry)
        }
        .configurationDisplayName(WijahaWristText.current.nextName)
        .description(WijahaWristText.current.nextDescription)
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .accessoryCorner])
    }
}

struct WijahaEventStackWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WijahaWristKinds.day, provider: WijahaProvider()) { entry in
            StackView(entry: entry)
        }
        .configurationDisplayName(WijahaWristText.current.dayName)
        .description(WijahaWristText.current.dayDescription)
        .supportedFamilies([.accessoryRectangular])
    }
}

// MARK: - What an entry says

private struct Glance {
    let face: WijahaFace
    let snapshot: WatchSnapshot?
    let date: Date
    let text = WijahaWristText.current

    init(_ entry: WijahaEntry) {
        face = WijahaWrist.face(entry.snapshot, at: entry.date)
        snapshot = entry.snapshot
        date = entry.date
    }

    var symbol: String {
        switch face {
        case .event: return WijahaWristStyle.stepSymbol
        case .requests: return WijahaWristStyle.requestsSymbol
        case .practice(let done, _): return done ? "checkmark.circle" : WijahaWristStyle.practiceSymbol
        case .state(let day): return WijahaWristStyle.symbol(for: day)
        }
    }

    /// The one line a face may carry: «الخطوة 4 من 12», «طلبات جديدة: 3», «تدريب اليوم: تم», or the state's short line.
    var line: String {
        switch face {
        case .event(let e):
            switch e.phase {
            case .running: return text.stepFace(e)
            case .before: return text.eventStartsIn
            case .between: return text.nextStepIn
            case .done: return text.eventDone
            }
        case .requests(let n): return text.requests(n)
        case .practice(let done, _): return text.practiceToday(done)
        case .state(let day): return text.shortLine(for: day)
        }
    }

    /// A big short value for the circle and the corner: the step number, the count, the streak.
    var number: String? {
        switch face {
        case .event(let e): return String(e.number)
        case .requests(let n): return WatchWaiting.shown(n)
        case .practice(_, let streak): return streak > 0 ? String(streak) : nil
        case .state: return nil
        }
    }

    /// The count to draw beside the line, only while the reading is trusted.
    var countdown: ClosedRange<Date>? {
        guard case .event(let e) = face, let t = e.target, t > date, let s = snapshot, WijahaWrist.isTrusted(s, at: date) else { return nil }
        return date...t
    }
}

struct FaceView: View {
    let entry: WijahaEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        let g = Glance(entry)
        content(g)
            .watchLanguage(arabic: g.text.arabic)
            .containerBackground(for: .widget) { WijahaWristStyle.field }
    }

    @ViewBuilder
    private func content(_ g: Glance) -> some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                if case .event(let e) = g.face, e.phase == .running, g.countdown != nil {
                    ProgressView(timerInterval: e.start...e.end, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                        .progressViewStyle(.circular).tint(WijahaWristStyle.gold)
                } else {
                    AccessoryWidgetBackground()
                }
                VStack(spacing: 0) {
                    Image(systemName: g.symbol).font(.system(size: 10)).widgetAccentable()
                    if let n = g.number {
                        Text(verbatim: n).font(.system(.body, design: .rounded).weight(.semibold).monospacedDigit()).minimumScaleFactor(0.6).lineLimit(1)
                    }
                }
            }
        case .accessoryCorner:
            Text(verbatim: g.number ?? "·")
                .font(.system(.title3, design: .rounded).weight(.semibold).monospacedDigit())
                .widgetCurvesContent()
                .widgetLabel { Text(g.line) }
        case .accessoryInline:
            Text(g.line)
        default:
            RectLines(g: g)
        }
    }
}

struct StackView: View {
    let entry: WijahaEntry

    var body: some View {
        let g = Glance(entry)
        RectLines(g: g)
            .watchLanguage(arabic: g.text.arabic)
            .containerBackground(for: .widget) { WijahaWristStyle.field }
    }
}

/// Three lines: the app and what it is, the step's name (the event) and the live count.
private struct RectLines: View {
    let g: Glance

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Label(g.line, systemImage: g.symbol)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(WijahaWristStyle.gold)
                .widgetAccentable()
                .lineLimit(1)
            if case .event(let e) = g.face, e.phase != .done, !e.title.isEmpty {
                Text(e.title).font(.headline).lineLimit(1)
            } else if case .state(.stale(let read)) = g.face {
                Text(g.text.lastUpdate(g.text.kit.when(read, now: g.date, zone: g.snapshot?.timeZone ?? .current))).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            } else {
                Text(g.text.appName).font(.headline).lineLimit(1)
            }
            if let r = g.countdown {
                Text(timerInterval: r, countsDown: true).font(.caption2).monospacedDigit().foregroundStyle(WijahaWristStyle.gold).clockDirection().fixedSize()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
