import WidgetKit
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit

// MARK: - Live Activity: a practice simulation (Lock Screen, Dynamic Island compact / expanded / minimal, Smart Stack)
//
// The app's own navy field and gold, white text on the navy and gold on it (contrast above 4.5:1). Digits are Latin
// whatever the language; the layout direction follows the language the app wrote the state in, on every island region.
// Built on the shared kit's views: numbers roll, text grows only to the first accessibility size, VoiceOver reads one
// sentence, the Always-On display is dimmed, and a designed small view serves the Apple Watch Smart Stack (iOS 18+).
// A stale card says so: no running timer, «paused». The overall result and the person's answers are never drawn here
// (the owner's decision: «report ready» only); the catalogue title is marked private so a locked phone redacts it.

@available(iOS 16.2, *)
private struct LiveBadge: View {
    let finished: Bool
    var dim = false
    var body: some View {
        Image(systemName: finished ? "checkmark.seal.fill" : "play.fill")
            .font(.system(size: 14, weight: .bold))
            .foregroundStyle(WijahaPalette.deep)
            .frame(width: 30, height: 30)
            .background(Circle().fill(LiveDim.color(WijahaPalette.gold, dim)))
            .accessibilityHidden(true)
    }
}

/// Steps, not time: a gold bar that moves one situation at a time (the system animates the change between updates). It fills
/// from the reading start because the view's layout direction is the card's language.
@available(iOS 16.2, *)
private struct StepBar: View {
    let state: WijahaLiveState
    var dim = false
    var body: some View {
        ProgressView(value: Double(min(max(state.position, 1), max(state.total, 1))), total: Double(max(state.total, 1)))
            .progressViewStyle(.linear)
            .tint(LiveDim.color(WijahaPalette.gold, dim))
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

/// «افتح» (the simulation in the app) or «شاهد التقرير» (once it is over), and «إخفاء» (this card only).
@available(iOS 16.2, *)
private struct LiveButtons: View {
    let state: WijahaLiveState
    let runId: String
    var body: some View {
        if #available(iOS 17.0, *) {
            let finished = state.phase == .finished
            HStack(spacing: 8) {
                Link(destination: finished ? WijahaLink.reportURL(runId: runId) : WijahaLink.url("practice")) {
                    Label(finished ? WijahaLiveWords.report(state.arabic) : WijahaLiveWords.open(state.arabic),
                          systemImage: finished ? "doc.text.magnifyingglass" : "arrow.up.forward.app").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).tint(WijahaPalette.gold)
                Button(intent: HideWijahaLiveActivityIntent()) {
                    Label(WijahaLiveWords.hide(state.arabic), systemImage: "eye.slash").frame(maxWidth: .infinity)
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
    let runId: String
    let state: WijahaLiveState
    let stale: Bool
    @Environment(\.isLuminanceReduced) private var dim
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        let finished = state.phase == .finished
        let big = type.isAccessibilitySize
        VStack(alignment: .leading, spacing: 10) {
            // One sentence for VoiceOver for the whole reading; the buttons below stay separate controls.
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 10) {
                    LiveBadge(finished: finished, dim: dim)
                    Text(WijahaLiveWords.label(state, stale: stale)).font(.system(.subheadline, design: .rounded).weight(.bold))
                        .foregroundStyle(LiveDim.color(WijahaPalette.gold, dim))
                    Spacer(minLength: 8)
                    Text(WijahaLiveWords.brand(state.arabic)).font(.system(.caption2, design: .rounded).weight(.heavy)).foregroundStyle(.white.opacity(0.78))
                }
                if !big {
                    Text(title).font(.system(.headline, design: .rounded)).foregroundStyle(.white).lineLimit(2).minimumScaleFactor(0.8)
                        .privacySensitive()
                }
                if finished {
                    Text(WijahaLiveWords.ready(state.arabic)).font(.system(.title3, design: .rounded).weight(.bold)).foregroundStyle(.white)
                } else {
                    HStack(alignment: .firstTextBaseline) {
                        Text(WijahaLiveWords.step(state)).font(.system(.title3, design: .rounded).weight(.bold)).liveNumeric().foregroundStyle(.white)
                            .lineLimit(1).minimumScaleFactor(0.7)
                        Spacer(minLength: 8)
                        if stale {
                            Text(WijahaLiveWords.old(state.arabic)).font(.caption).foregroundStyle(.white.opacity(0.78)).lineLimit(1).minimumScaleFactor(0.7)
                        } else if !big && !dim {
                            // A running timer redraws every second: not on the Always-On display, not at the biggest type sizes.
                            HStack(spacing: 5) {
                                Text(WijahaLiveWords.elapsed(state.arabic)).font(.caption).foregroundStyle(.white.opacity(0.78))
                                Elapsed(since: state.startedAt).font(.system(.callout, design: .rounded).weight(.bold)).foregroundStyle(.white)
                            }
                        }
                    }
                    StepBar(state: state, dim: dim)
                }
            }
            .liveSpoken(WijahaLiveWords.spoken(state, stale: stale))
            if !big { LiveButtons(state: state, runId: runId) }
        }
        .foregroundStyle(.white)
        .padding(16)
        .background(LiveDim.background(WijahaPalette.deep, dim))
        .liveDirection(english: !state.arabic)
        .liveTypeCap()
    }
}

/// The designed small view (Apple Watch Smart Stack): the step and nothing else.
@available(iOS 18.0, *)
private struct SmallSimulation: View {
    let state: WijahaLiveState
    let stale: Bool
    @Environment(\.isLuminanceReduced) private var dim
    var body: some View {
        let finished = state.phase == .finished
        VStack(spacing: 4) {
            Image(systemName: finished ? "checkmark.seal.fill" : "play.fill").font(.caption.weight(.bold))
                .foregroundStyle(LiveDim.color(WijahaPalette.gold, dim)).accessibilityHidden(true)
            if finished {
                Text(WijahaLiveWords.ready(state.arabic)).font(.system(.footnote, design: .rounded).weight(.bold)).multilineTextAlignment(.center)
                    .minimumScaleFactor(0.7).lineLimit(2)
            } else {
                Text(verbatim: "\(state.position)/\(state.total)").font(.system(.title3, design: .rounded).weight(.heavy)).liveNumeric()
                    .foregroundStyle(stale ? .white.opacity(0.6) : .white)
                StepBar(state: state, dim: dim)
            }
        }
        .foregroundStyle(.white)
        .padding(8)
        .liveDirection(english: !state.arabic)
        .liveTypeCap()
        .liveSpoken(WijahaLiveWords.spoken(state, stale: stale))
    }
}

@available(iOS 16.2, *)
private struct SimulationCard: View {
    let title: String
    let runId: String
    let state: WijahaLiveState
    let stale: Bool
    var body: some View {
        LiveFamily {
            if #available(iOS 18.0, *) { SmallSimulation(state: state, stale: stale) }
        } full: {
            LockScreenSimulation(title: title, runId: runId, state: state, stale: stale)
        }
    }
}

/// One island region's destination: the simulation while it runs, its report once it is over.
@available(iOS 16.2, *)
private func regionURL(_ state: WijahaLiveState, runId: String) -> URL {
    state.phase == .finished ? WijahaLink.reportURL(runId: runId) : WijahaLink.url("practice")
}

@available(iOS 16.2, *)
struct WijahaSimulationLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WijahaLiveAttributes.self) { context in
            SimulationCard(title: context.attributes.scenarioTitle, runId: context.attributes.runId, state: context.state, stale: context.isStale)
                .activityBackgroundTint(WijahaPalette.deep)
                .activitySystemActionForegroundColor(WijahaPalette.gold)
                .widgetURL(regionURL(context.state, runId: context.attributes.runId))
        } dynamicIsland: { context in
            let s = context.state
            let finished = s.phase == .finished
            let stale = context.isStale
            let url = regionURL(s, runId: context.attributes.runId)
            let words = WijahaLiveWords.spoken(s, stale: stale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Link(destination: url) {
                        HStack(spacing: 6) {
                            LiveBadge(finished: finished)
                            Text(WijahaLiveWords.label(s, stale: stale)).font(.subheadline.weight(.bold)).foregroundStyle(WijahaPalette.gold)
                                .lineLimit(1).minimumScaleFactor(0.7)
                        }
                    }
                    .padding(.leading, 4)
                    .liveDirection(english: !s.arabic).liveTypeCap()
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if !finished && !stale {
                        Link(destination: url) {
                            Elapsed(since: s.startedAt).font(.system(.title3, design: .rounded).weight(.heavy)).foregroundStyle(.white)
                                .frame(maxWidth: 100, alignment: .trailing).minimumScaleFactor(0.6).lineLimit(1).padding(.trailing, 4)
                        }
                        .liveTypeCap()
                    }
                }
                DynamicIslandExpandedRegion(.center) {
                    Link(destination: url) {
                        Text(finished ? WijahaLiveWords.ready(s.arabic) : WijahaLiveWords.step(s))
                            .font(.system(.subheadline, design: .rounded).weight(.bold)).liveNumeric().foregroundStyle(.white)
                            .lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .liveDirection(english: !s.arabic).liveTypeCap()
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 6) {
                        Text(context.attributes.scenarioTitle).font(.footnote.weight(.semibold)).foregroundStyle(.white.opacity(0.9)).lineLimit(1)
                            .privacySensitive()
                        if stale { Text(WijahaLiveWords.old(s.arabic)).font(.caption).foregroundStyle(.white.opacity(0.78)).lineLimit(1) }
                        else if !finished { StepBar(state: s) }
                        LiveButtons(state: s, runId: context.attributes.runId)
                    }
                    .liveDirection(english: !s.arabic).liveTypeCap()
                }
            } compactLeading: {
                Image(systemName: finished ? "checkmark.seal.fill" : "play.fill").foregroundStyle(stale ? WijahaPalette.gold.opacity(0.6) : WijahaPalette.gold)
                    .accessibilityLabel(Text(verbatim: WijahaLiveWords.label(s, stale: stale)))
            } compactTrailing: {
                // A stale reading is not drawn as a live count: a dash, not an old number that looks current.
                Text(verbatim: finished ? "✓" : stale ? "–" : "\(s.position)/\(s.total)")
                    .font(.system(.caption, design: .rounded).weight(.bold)).liveNumeric()
                    .foregroundStyle(stale ? WijahaPalette.gold.opacity(0.6) : WijahaPalette.gold)
                    .liveDirection(english: true).liveTypeCap()
                    .accessibilityLabel(Text(verbatim: words))
            } minimal: {
                Image(systemName: finished ? "checkmark.seal.fill" : "play.fill").foregroundStyle(stale ? WijahaPalette.gold.opacity(0.6) : WijahaPalette.gold)
                    .accessibilityLabel(Text(verbatim: words))
            }
            .keylineTint(WijahaPalette.gold)
            .widgetURL(url)
        }
        .liveSmallFamily()
    }
}
#endif
