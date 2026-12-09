import WidgetKit
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit

// MARK: - Live Activity: a practice simulation (Lock Screen, Dynamic Island compact / expanded / minimal)
//
// The app's own navy field and gold, white text on the navy and gold on it (contrast above 4.5:1). Digits are Latin
// whatever the language; the layout direction follows the language the app wrote the state in.

private enum LiveText {
    static func label(_ s: WijahaLiveState) -> String {
        s.phase == .finished ? (s.arabic ? "اكتملت المحاكاة" : "Simulation complete") : (s.arabic ? "محاكاة جارية" : "Simulation in progress")
    }
    static func step(_ s: WijahaLiveState) -> String {
        s.arabic ? "الموقف \(s.position) من \(s.total)" : "Situation \(s.position) of \(s.total)"
    }
    static func ready(_ ar: Bool) -> String { ar ? "تقرير الأداء جاهز" : "Your report is ready" }
    static func elapsed(_ ar: Bool) -> String { ar ? "المدة" : "Time" }
}

@available(iOS 16.2, *)
private struct LiveBadge: View {
    let finished: Bool
    var body: some View {
        Image(systemName: finished ? "checkmark.seal.fill" : "play.fill")
            .font(.system(size: 14, weight: .bold))
            .foregroundStyle(WijahaPalette.deep)
            .frame(width: 30, height: 30)
            .background(Circle().fill(WijahaPalette.gold))
            .accessibilityHidden(true)
    }
}

@available(iOS 16.2, *)
private struct StepBar: View {
    let percent: Int
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(.white.opacity(0.2))
                Capsule().fill(LinearGradient(colors: [WijahaPalette.gold.opacity(0.75), WijahaPalette.gold], startPoint: .leading, endPoint: .trailing))
                    .frame(width: max(g.size.width * CGFloat(percent) / 100, percent > 0 ? 6 : 0))
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}

@available(iOS 16.2, *)
private struct Elapsed: View {
    let since: Date
    var body: some View {
        if since <= Date() {
            Text(since, style: .timer).monospacedDigit()
                .environment(\.locale, Locale(identifier: "en_US"))
                .environment(\.layoutDirection, .leftToRight)
        }
    }
}

/// iOS 17+: «افتح» (the simulation in the app) and «إخفاء» (this card only; the run goes on in the app).
@available(iOS 16.2, *)
private struct LiveButtons: View {
    let arabic: Bool
    var body: some View {
        if #available(iOS 17.0, *) {
            HStack(spacing: 8) {
                Link(destination: WijahaLink.url("practice")) {
                    Label(arabic ? "افتح" : "Open", systemImage: "arrow.up.forward.app").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).tint(WijahaPalette.gold)
                Button(intent: HideWijahaLiveActivityIntent()) {
                    Label(arabic ? "إخفاء" : "Hide", systemImage: "eye.slash").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered).tint(.white)
            }
            .font(.caption.weight(.semibold))
            .labelStyle(.titleAndIcon)
        }
    }
}

@available(iOS 16.2, *)
private struct LockScreenSimulation: View {
    let title: String
    let state: WijahaLiveState
    let stale: Bool

    var body: some View {
        let finished = state.phase == .finished
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                LiveBadge(finished: finished)
                Text(LiveText.label(state)).font(.system(.subheadline, design: .rounded).weight(.bold)).foregroundStyle(WijahaPalette.gold)
                Spacer(minLength: 8)
                Text(state.arabic ? "وجاهة" : "WIJAHA").font(.system(.caption2, design: .rounded).weight(.heavy)).foregroundStyle(.white.opacity(0.78))
            }
            Text(title).font(.system(.headline, design: .rounded)).foregroundStyle(.white).lineLimit(2).minimumScaleFactor(0.8)
            if finished {
                Text(LiveText.ready(state.arabic)).font(.system(.title3, design: .rounded).weight(.bold)).foregroundStyle(.white)
            } else {
                HStack(alignment: .firstTextBaseline) {
                    Text(LiveText.step(state)).font(.system(.title3, design: .rounded).weight(.bold)).monospacedDigit().foregroundStyle(.white)
                        .lineLimit(1).minimumScaleFactor(0.7)
                    Spacer(minLength: 8)
                    if !stale {
                        HStack(spacing: 5) {
                            Text(LiveText.elapsed(state.arabic)).font(.caption).foregroundStyle(.white.opacity(0.78))
                            Elapsed(since: state.startedAt).font(.system(.callout, design: .rounded).weight(.bold)).foregroundStyle(.white)
                        }
                    }
                }
                StepBar(percent: state.percent)
            }
            LiveButtons(arabic: state.arabic)
        }
        .foregroundStyle(.white)
        .padding(16)
        .background(WijahaPalette.field)
        .environment(\.layoutDirection, state.arabic ? .rightToLeft : .leftToRight)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .accessibilityElement(children: .contain)   // the buttons stay separate for VoiceOver
    }
}

@available(iOS 16.2, *)
struct WijahaSimulationLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WijahaLiveAttributes.self) { context in
            LockScreenSimulation(title: context.attributes.scenarioTitle, state: context.state, stale: context.isStale)
                .activityBackgroundTint(WijahaPalette.deep)
                .activitySystemActionForegroundColor(WijahaPalette.gold)
                .widgetURL(WijahaLink.url("practice"))
        } dynamicIsland: { context in
            let s = context.state
            let finished = s.phase == .finished
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 6) {
                        LiveBadge(finished: finished)
                        Text(LiveText.label(s)).font(.subheadline.weight(.bold)).foregroundStyle(WijahaPalette.gold).lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if !finished && !context.isStale {
                        Elapsed(since: s.startedAt).font(.system(.title3, design: .rounded).weight(.heavy)).foregroundStyle(.white)
                            .frame(maxWidth: 100, alignment: .trailing).minimumScaleFactor(0.6).lineLimit(1).padding(.trailing, 4)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 6) {
                        Text(context.attributes.scenarioTitle).font(.footnote.weight(.semibold)).foregroundStyle(.white.opacity(0.9)).lineLimit(1)
                        if finished {
                            Text(LiveText.ready(s.arabic)).font(.subheadline.weight(.bold)).foregroundStyle(.white)
                        } else {
                            StepBar(percent: s.percent)
                            Text(LiveText.step(s)).font(.caption.weight(.semibold)).monospacedDigit().foregroundStyle(.white.opacity(0.85))
                        }
                        LiveButtons(arabic: s.arabic)
                    }
                    .environment(\.layoutDirection, s.arabic ? .rightToLeft : .leftToRight)
                }
            } compactLeading: {
                Image(systemName: finished ? "checkmark.seal.fill" : "play.fill").foregroundStyle(WijahaPalette.gold)
            } compactTrailing: {
                Text(verbatim: finished ? "100%" : "\(s.position)/\(s.total)")
                    .font(.system(.caption, design: .rounded).weight(.bold)).monospacedDigit().foregroundStyle(WijahaPalette.gold)
                    .environment(\.layoutDirection, .leftToRight)
            } minimal: {
                Image(systemName: finished ? "checkmark.seal.fill" : "play.fill").foregroundStyle(WijahaPalette.gold)
            }
            .keylineTint(WijahaPalette.gold)
            .widgetURL(WijahaLink.url("practice"))
        }
    }
}
#endif
