import WidgetKit
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit

// MARK: - Live Activity: event day, the plan being written, the exam in progress
//
// WIJAHA's own navy field and gold (WijahaPalette), white text on navy, gold on it. Latin digits whatever the language; the layout
// follows the language the app wrote the state in. One card per app: the one on top of the kit's priority order is on the Lock
// Screen and the rest are the «+N» chip. Everything on a locked phone is a fixed phrase, a step name from the catalogue, a count or a
// countdown (the lock-screen string list is in apple/LIVE_ACTIVITY.md); the step title is `privacySensitive` so a locked phone
// redacts it. A stale card draws no countdown: «last update is old», open the app. Always-On: dimmed, no running timer, no bar.

@available(iOS 16.2, *)
private extension WijahaMomentAttributes {
    var momentKind: WijahaMomentKind { WijahaMomentKind(rawValue: kind) ?? .eventDay }
    func title(_ i: Int) -> String? { titles.indices.contains(i) ? titles[i] : nil }
}

@available(iOS 16.2, *)
private func momentURL(_ kind: WijahaMomentKind) -> URL { WijahaLink.url((kind == .eventDay || kind == .speech) ? "live" : (kind == .plan ? "projects" : "practice")) }

@available(iOS 16.2, *)
private func symbol(_ kind: WijahaMomentKind, _ s: WijahaMomentState) -> String {
    switch kind {
    case .eventDay: return s.phase == .done ? "checkmark.seal.fill" : (s.emergency ? "exclamationmark.triangle.fill" : "calendar.badge.clock")
    case .plan: return s.phase == .ready ? "checkmark.seal.fill" : "doc.text"
    case .speech: return s.phase == .between ? "pause.fill" : (s.phase == .done ? "checkmark.seal.fill" : "timer")
    case .quiz: return "questionmark.bubble.fill"
    }
}

@available(iOS 16.2, *)
private struct Badge: View {
    let kind: WijahaMomentKind
    let state: WijahaMomentState
    var dim = false
    var body: some View {
        Image(systemName: symbol(kind, state)).font(.system(size: 14, weight: .bold)).foregroundStyle(WijahaPalette.deep)
            .frame(width: 30, height: 30).background(Circle().fill(LiveDim.color(WijahaPalette.gold, dim))).accessibilityHidden(true)
    }
}

/// A countdown that is a real timer (the system ticks it) and is drawn only while it is in the future.
@available(iOS 16.2, *)
private struct Countdown: View {
    let target: Date
    var body: some View {
        let now = Date()
        if target > now {
            Text(timerInterval: now...target, countsDown: true, showsHours: target.timeIntervalSince(now) >= 3600)
                .monospacedDigit().environment(\.locale, Locale(identifier: "en_US")).environment(\.layoutDirection, .leftToRight)
        }
    }
}

@available(iOS 16.2, *)
private struct FrozenTime: View {
    let seconds: Int
    var body: some View {
        Text(verbatim: String(format: "%02d:%02d", max(0, seconds) / 60, max(0, seconds) % 60))
            .monospacedDigit().environment(\.layoutDirection, .leftToRight)
    }
}

@available(iOS 16.2, *)
private struct Chip: View {
    let state: WijahaMomentState
    var body: some View {
        if let text = WijahaMomentWords.chip(state.arabic, state.others) {
            Text(text).font(.system(.caption2, design: .rounded).weight(.bold)).foregroundStyle(WijahaPalette.deep)
                .padding(.horizontal, 7).padding(.vertical, 2).background(Capsule().fill(WijahaPalette.gold)).liveNumeric()
        }
    }
}

@available(iOS 16.2, *)
private struct Buttons: View {
    let kind: WijahaMomentKind
    let state: WijahaMomentState
    var body: some View {
        if #available(iOS 17.0, *) {
            HStack(spacing: 8) {
                Link(destination: momentURL(kind)) {
                    Label(kind == .plan && state.phase == .ready ? WijahaMomentWords.viewPlan(state.arabic) : WijahaMomentWords.open(state.arabic),
                          systemImage: "arrow.up.forward.app").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).tint(WijahaPalette.gold).controlSize(.small)
                Button(intent: HideWijahaMomentIntent(kind: kind.rawValue)) {
                    Label(WijahaMomentWords.hide(state.arabic), systemImage: "eye.slash").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered).tint(.white).controlSize(.small)
            }
            .font(.caption.weight(.semibold)).labelStyle(.titleAndIcon)
        }
    }
}

/// What the card says in one line: the step, the question, the stage.
@available(iOS 16.2, *)
private func headline(_ a: WijahaMomentAttributes, _ s: WijahaMomentState) -> String {
    switch a.momentKind {
    case .eventDay:
        switch s.phase {
        case .done: return WijahaMomentWords.sheetDone(s.arabic)
        case .before: return WijahaMomentWords.startsIn(s.arabic)
        case .between: return WijahaMomentWords.nextIn(s.arabic)
        default: return WijahaMomentWords.step(s.arabic, s.index + 1, s.count)
        }
    case .plan: return s.phase == .ready ? WijahaMomentWords.planReady(s.arabic) : WijahaMomentWords.planTitle(s.arabic)
    case .speech:
        return s.phase == .done ? WijahaMomentWords.speechDone(s.arabic) : (s.phase == .between ? WijahaMomentWords.speechPaused(s.arabic) : WijahaMomentWords.speechTitle(s.arabic))
    case .quiz: return WijahaMomentWords.question(s.arabic, s.index + 1, s.count)
    }
}

/// Also drawn by the app's «شاشة القفل» page, with sample data (this file is compiled into both targets).
@available(iOS 16.2, *)
struct LockScreenMoment: View {
    let attributes: WijahaMomentAttributes
    let state: WijahaMomentState
    let stale: Bool
    @Environment(\.isLuminanceReduced) private var dim
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.liveRenderStyle) private var style

    var body: some View {
        let kind = attributes.momentKind
        let big = type.isAccessibilitySize
        let timed = ((kind == .eventDay && !state.isFinal) || (kind == .speech && state.phase == .running)) && !stale && !dim && !big
        // The Lock Screen is 160 points tall at most: four rows (header, title and countdown, bar, buttons), nothing more.
        // The delay rides the header as «+10»; an open emergency plan replaces the brand with one word and a symbol (the full
        // sentence is on the expanded island and when no bar is drawn); which emergency it is is never here.
        let head = headline(attributes, state) + (state.delayMin != 0 && !state.isFinal ? " · \u{2066}" + WijahaMomentWords.delayShort(state.delayMin) + "\u{2069}" : "")
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    Badge(kind: kind, state: state, dim: dim)
                    Text(head).font(.system(.subheadline, design: .rounded).weight(.bold))
                        .foregroundStyle(LiveDim.color(WijahaPalette.gold, dim)).liveNumeric().lineLimit(1).minimumScaleFactor(0.7)
                    Spacer(minLength: 6)
                    Chip(state: state)
                    if state.emergency, kind == .eventDay {
                        Label(WijahaMomentWords.emergencyShort(state.arabic), systemImage: "exclamationmark.triangle.fill")
                            .font(.system(.caption2, design: .rounded).weight(.heavy)).foregroundStyle(WijahaPalette.gold).labelStyle(.titleAndIcon)
                    } else {
                        if let season = WijahaSeason.visual(now: Date(), stale: stale, dim: dim, big: big) {
                            Image(systemName: season.symbol).font(.system(size: 11, weight: .bold))
                                .foregroundStyle(style.color(season.dark.color)).accessibilityHidden(true)
                        }
                        Text(WijahaMomentWords.brand(state.arabic)).font(.system(.caption2, design: .rounded).weight(.heavy)).foregroundStyle(.white.opacity(0.78))
                    }
                }
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    if kind != .speech, !big, !state.isFinal, let t = attributes.title(state.index) {
                        Text(t).font(.system(.headline, design: .rounded)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.75).privacySensitive()
                    }
                    Spacer(minLength: 4)
                    if timed, !stale, let target = state.target {
                        Countdown(target: target).font(.system(.title3, design: .rounded).weight(.heavy)).foregroundStyle(.white)
                    } else if kind == .speech, state.phase == .between {
                        FrozenTime(seconds: state.index).font(.system(.title3, design: .rounded).weight(.heavy)).foregroundStyle(.white)
                    }
                }
                if stale && kind == .speech {
                    Text(WijahaMomentWords.speechDone(state.arabic)).font(.caption).foregroundStyle(.white.opacity(0.78))
                } else if stale {
                    Text(WijahaMomentWords.openToRefresh(state.arabic)).font(.caption).foregroundStyle(.white.opacity(0.78)).lineLimit(1).minimumScaleFactor(0.7)
                } else if timed, let since = state.since, let until = state.until, since < until {
                    ProgressView(timerInterval: since...until, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                        .progressViewStyle(.linear).tint(WijahaPalette.gold).frame(height: 6).accessibilityHidden(true)
                } else if kind == .quiz {
                    ProgressView(value: Double(min(state.index + 1, max(state.count, 1))), total: Double(max(state.count, 1)))
                        .progressViewStyle(.linear).tint(LiveDim.color(WijahaPalette.gold, dim)).frame(height: 6).accessibilityHidden(true)
                } else if kind == .plan, !state.isFinal {
                    ProgressView(value: Double(state.index + 1), total: Double(max(state.count, 1)))
                        .progressViewStyle(.linear).tint(LiveDim.color(WijahaPalette.gold, dim)).frame(height: 6).accessibilityHidden(true)
                }
                if state.emergency, kind == .eventDay, !timed, !stale {
                    Label(WijahaMomentWords.emergencyOpen(state.arabic), systemImage: "exclamationmark.triangle.fill")
                        .font(.caption.weight(.bold)).foregroundStyle(WijahaPalette.gold)
                }
            }
            .liveSpoken(WijahaMomentWords.spoken(state, kind: kind, title: attributes.title(state.index), stale: stale))
            if !big { Buttons(kind: kind, state: state) }
        }
        .foregroundStyle(.white).padding(14)
        .background(LiveDim.background(WijahaPalette.deep, dim))
        .liveDirection(english: !state.arabic).liveTypeCap()
    }
}

/// The designed small view (Apple Watch Smart Stack): the step or the countdown and nothing else.
@available(iOS 18.0, *)
private struct SmallMoment: View {
    let attributes: WijahaMomentAttributes
    let state: WijahaMomentState
    let stale: Bool
    @Environment(\.isLuminanceReduced) private var dim
    var body: some View {
        let kind = attributes.momentKind
        VStack(spacing: 4) {
            Image(systemName: symbol(kind, state)).font(.caption.weight(.bold)).foregroundStyle(LiveDim.color(WijahaPalette.gold, dim)).accessibilityHidden(true)
            if stale && kind == .speech {
                Text(WijahaMomentWords.speechDone(state.arabic)).font(.footnote)
            } else if stale {
                Text(WijahaMomentWords.old(state.arabic)).font(.system(.footnote, design: .rounded)).multilineTextAlignment(.center).minimumScaleFactor(0.7).lineLimit(2)
            } else if (kind == .eventDay || kind == .speech), !state.isFinal, let t = state.target, !dim {
                Countdown(target: t).font(.system(.title3, design: .rounded).weight(.heavy))
                Text(kind == .speech ? WijahaMomentWords.speechTitle(state.arabic) : WijahaMomentWords.step(state.arabic, state.index + 1, state.count)).font(.caption2).liveNumeric().foregroundStyle(.white.opacity(0.8)).lineLimit(1).minimumScaleFactor(0.7)
            } else {
                Text(headline(attributes, state)).font(.system(.footnote, design: .rounded).weight(.bold)).liveNumeric().multilineTextAlignment(.center)
                    .minimumScaleFactor(0.7).lineLimit(2)
            }
        }
        .foregroundStyle(.white).padding(8).liveDirection(english: !state.arabic).liveTypeCap()
        .liveSpoken(WijahaMomentWords.spoken(state, kind: kind, title: attributes.title(state.index), stale: stale))
    }
}

@available(iOS 16.2, *)
private struct MomentCard: View {
    let attributes: WijahaMomentAttributes
    let state: WijahaMomentState
    let stale: Bool
    var body: some View {
        LiveFamily {
            if #available(iOS 18.0, *) { SmallMoment(attributes: attributes, state: state, stale: stale) }
        } full: {
            LockScreenMoment(attributes: attributes, state: state, stale: stale)
        }
    }
}

@available(iOS 16.2, *)
struct WijahaMomentLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WijahaMomentAttributes.self) { context in
            LiveRenderStyleReader { MomentCard(attributes: context.attributes, state: context.state, stale: context.isStale) }
                .activityBackgroundTint(WijahaPalette.deep)
                .activitySystemActionForegroundColor(WijahaPalette.gold)
                .widgetURL(momentURL(context.attributes.momentKind))
        } dynamicIsland: { context in
            let a = context.attributes, s = context.state, kind = a.momentKind
            let stale = context.isStale
            let url = momentURL(kind)
            let words = WijahaMomentWords.spoken(s, kind: kind, title: a.title(s.index), stale: stale)
            let timed = (kind == .eventDay || kind == .speech) && !s.isFinal && !stale && s.target != nil
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Link(destination: url) {
                        HStack(spacing: 6) {
                            Badge(kind: kind, state: s)
                            Text(headline(a, s)).font(.subheadline.weight(.bold)).foregroundStyle(WijahaPalette.gold).liveNumeric().lineLimit(1).minimumScaleFactor(0.7)
                        }
                    }
                    .padding(.leading, 4).liveDirection(english: !s.arabic).liveTypeCap()
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if timed, let t = s.target {
                        Link(destination: url) {
                            Countdown(target: t).font(.system(.title3, design: .rounded).weight(.heavy)).foregroundStyle(.white)
                                .frame(maxWidth: 100, alignment: .trailing).minimumScaleFactor(0.6).lineLimit(1).padding(.trailing, 4)
                        }
                        .liveTypeCap()
                    } else if kind == .speech && s.phase == .between { FrozenTime(seconds: s.index).font(.title3.weight(.bold)).foregroundStyle(.white) } else { Chip(state: s) }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 6) {
                        if kind != .speech, !s.isFinal, let t = a.title(s.index) {
                            Text(t).font(.footnote.weight(.semibold)).foregroundStyle(.white.opacity(0.9)).lineLimit(1).privacySensitive()
                        }
                        if stale && kind == .speech { Text(WijahaMomentWords.speechDone(s.arabic)).font(.caption) }
                        else if stale { Text(WijahaMomentWords.openToRefresh(s.arabic)).font(.caption).foregroundStyle(.white.opacity(0.78)).lineLimit(1) }
                        else if s.emergency, kind == .eventDay {
                            Label(WijahaMomentWords.emergencyOpen(s.arabic), systemImage: "exclamationmark.triangle.fill").font(.caption.weight(.bold)).foregroundStyle(WijahaPalette.gold)
                        }
                        Buttons(kind: kind, state: s)
                    }
                    .liveDirection(english: !s.arabic).liveTypeCap()
                }
            } compactLeading: {
                Image(systemName: symbol(kind, s)).foregroundStyle(stale ? WijahaPalette.gold.opacity(0.6) : WijahaPalette.gold).accessibilityLabel(Text(verbatim: words))
            } compactTrailing: {
                // A stale or finished reading is not drawn as a live count: a dash or a tick, never an old number that looks current.
                Group {
                    if timed, let t = s.target { Countdown(target: t) }
                    else if kind == .speech && s.phase == .between { FrozenTime(seconds: s.index) }
                    else { Text(verbatim: s.isFinal || (kind == .speech && stale) ? "✓" : (stale ? "–" : "\(s.index + 1)/\(s.count)")) }
                }
                .font(.system(.caption, design: .rounded).weight(.bold)).liveNumeric().frame(maxWidth: 52)
                .foregroundStyle(stale ? WijahaPalette.gold.opacity(0.6) : WijahaPalette.gold).liveDirection(english: true).liveTypeCap()
                .accessibilityLabel(Text(verbatim: words))
            } minimal: {
                Image(systemName: symbol(kind, s)).foregroundStyle(stale ? WijahaPalette.gold.opacity(0.6) : WijahaPalette.gold).accessibilityLabel(Text(verbatim: words))
            }
            .keylineTint(WijahaPalette.gold)
            .widgetURL(url)
        }
        .liveSmallFamily()
    }
}
#endif
