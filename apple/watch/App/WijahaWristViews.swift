import SwiftUI

// MARK: - Two pages, the crown scrolls between them
//
// 1. «يوم الفعالية»: the event step now (read-only), or the new requests, or today's practice; under it the three-item prep
//    list (counts only). 2. «مؤقت الإلقاء». One hero per page; nothing redraws each second except the system's own count.

struct WijahaRootView: View {
    @ObservedObject private var receiver = WatchReceiver.shared
    @Environment(\.scenePhase) private var scenePhase
    private let text = WijahaWristText.current

    var body: some View {
        TabView {
            TimelineView(.everyMinute) { context in
                DayPage(snapshot: receiver.snapshot, now: context.date, text: text)
            }
            SpeakingPage(text: text)
        }
        .tabViewStyle(.verticalPage)
        .containerBackground(WijahaWristStyle.field, for: .tabView)
        .tint(WijahaWristStyle.gold)
        .watchKitTheme(WijahaWristStyle.theme)
        .watchLanguage(arabic: text.arabic)
        .onAppear { receiver.ask(); WijahaEventHaptics.shared.watchWhileVisible() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { receiver.ask(); WijahaEventHaptics.shared.watchWhileVisible() } else { WijahaEventHaptics.shared.stopWatching() }
        }
        .onChange(of: receiver.snapshot) { _, _ in Task { await WijahaEventHaptics.shared.runDue() } }
    }
}

// MARK: Page 1

private struct DayPage: View {
    let snapshot: WatchSnapshot?
    let now: Date
    let text: WijahaWristText
    private let handoff = WatchHandoff.activityType(bundleID: "com.dralfailakawi.wijaha")

    var body: some View {
        let face = WijahaWrist.face(snapshot, at: now)
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                switch face {
                case .event(let e):
                    EventCard(event: e, readAt: snapshot?.readAt ?? now, now: now, text: text)
                    Text(text.readOnly).font(.caption2).foregroundStyle(.secondary)
                    WatchOpenOnPhone(route: "live", activityType: handoff, words: text.kit)
                case .requests(let n):
                    CountCard(symbol: WijahaWristStyle.requestsSymbol, line: text.requests(n), count: n)
                case .practice:
                    EmptyView()
                case .state(let day):
                    if let lines = text.card(for: day, now: now, zone: snapshot?.timeZone ?? .current) {
                        WatchKitStateCard(symbol: WijahaWristStyle.symbol(for: day), lines: lines)
                    }
                }
                if let s = snapshot, s.status == .signedIn, s.isCurrent(at: now) {
                    PrepList(facts: WijahaWrist.facts(of: s), text: text)
                    WatchKitUpdatedLine(readAt: s.readAt, now: now, zone: s.timeZone, words: text.kit)
                }
                WatchKitQuietHoursButton(arabic: text.kit.arabic)
            }
            .padding(.horizontal, 2)
        }
        .navigationTitle(text.appName)
    }
}

private struct EventCard: View {
    let event: WijahaEventNow
    let readAt: Date
    let now: Date
    let text: WijahaWristText
    @Environment(\.isLuminanceReduced) private var dimmed
    @Environment(\.watchKitTheme) private var theme

    private var heading: String {
        switch event.phase {
        case .running: return text.step(event.number, of: event.total)
        case .before: return text.eventStartsIn
        case .between: return text.nextStepIn
        case .done: return text.eventDone
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(heading)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(theme.accent)
            if event.phase != .done, !event.title.isEmpty {
                Text(event.title)
                    .font(.headline)
                    .lineLimit(3)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let target = event.target {
                if dimmed {
                    Text(WatchDeadline.coarse(target.timeIntervalSince(now), words: text.kit))
                        .font(.system(.title2, design: .rounded).weight(.semibold))
                        .foregroundStyle(theme.highlight)
                } else {
                    Text(timerInterval: now...max(target, now), countsDown: true)
                        .font(.system(.title2, design: .rounded).weight(.semibold).monospacedDigit())
                        .foregroundStyle(theme.highlight)
                        .clockDirection()
                }
            }
            if event.phase == .running, let next = event.nextTitle, !next.isEmpty {
                Text(text.next(next)).font(.footnote).foregroundStyle(.secondary).lineLimit(2)
            }
            if event.delayMin != 0 {
                Text(text.delay(event.delayMin)).font(.caption.weight(.semibold)).foregroundStyle(theme.near)
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(theme.card) }
        .overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(theme.accent.opacity(0.4), lineWidth: 1) }
    }
}

private struct CountCard: View {
    let symbol: String
    let line: String
    let count: Int
    @Environment(\.watchKitTheme) private var theme

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Image(systemName: symbol).font(.title3).foregroundStyle(theme.accent)
            WatchCountBadge(count: count, oldestAge: nil)
            Text(line).font(.footnote).foregroundStyle(.secondary)
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(theme.card) }
    }
}

/// «تجهيزك»: three read-only counts, never content.
private struct PrepList: View {
    let facts: WijahaWristFacts
    let text: WijahaWristText
    @Environment(\.watchKitTheme) private var theme

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(text.prepTitle).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
            row(facts.practisedToday ? "checkmark.circle.fill" : "circle", text.practiceToday(facts.practisedToday))
            row("flame", text.streak(facts.streak))
            row("folder", text.projects(facts.projects))
        }
    }

    private func row(_ symbol: String, _ line: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: symbol).font(.footnote).foregroundStyle(theme.accent).frame(width: 18)
            Text(line).font(.footnote)
            Spacer(minLength: 0)
        }
    }
}

// MARK: Page 2

private struct SpeakingPage: View {
    let text: WijahaWristText
    @ObservedObject private var session = WijahaSpeechSession.shared
    @Environment(\.watchKitTheme) private var theme
    private let handoff = WatchHandoff.activityType(bundleID: "com.dralfailakawi.wijaha")

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                Label(text.trainerTitle, systemImage: WijahaWristStyle.timerSymbol)
                    .font(.caption2.weight(.semibold)).foregroundStyle(theme.accent)
                switch session.state {
                case .idle: idle
                case .running(let start, let minutes): Running(start: start, minutes: minutes, text: text)
                case .finished(let elapsed, let minutes): finished(elapsed: elapsed, minutes: minutes)
                }
            }
            .padding(.horizontal, 2)
        }
    }

    private var idle: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                ForEach(WijahaSpeakingTimer.presets, id: \.self) { m in
                    Button { session.minutes = m } label: {
                        Text(verbatim: String(m)).font(.headline.monospacedDigit()).frame(maxWidth: .infinity)
                    }
                    .tint(session.minutes == m ? theme.accent : .gray)
                }
            }
            Text(text.target(text.clock(TimeInterval(session.minutes * 60)))).font(.footnote).foregroundStyle(.secondary)
            Button { session.start() } label: { Label(text.start, systemImage: "play.fill").frame(maxWidth: .infinity) }
                .tint(theme.accent)
        }
    }

    private func finished(elapsed: TimeInterval, minutes: Int) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(text.sessionDone).font(.headline)
            Text(text.clock(elapsed)).font(.system(.title2, design: .rounded).weight(.semibold).monospacedDigit())
                .foregroundStyle(elapsed > TimeInterval(minutes * 60) ? theme.late : theme.highlight).clockDirection()
            Text(text.target(text.clock(TimeInterval(minutes * 60)))).font(.footnote).foregroundStyle(.secondary)
            Text(text.sessionDoneDetail).font(.caption2).foregroundStyle(.secondary)
            WatchOpenOnPhone(route: "practice", activityType: handoff, words: text.kit)
            Button { session.reset() } label: { Text(text.start).frame(maxWidth: .infinity) }
        }
    }
}

private struct Running: View {
    let start: Date
    let minutes: Int
    let text: WijahaWristText
    @ObservedObject private var session = WijahaSpeechSession.shared
    @Environment(\.isLuminanceReduced) private var dimmed
    @Environment(\.watchKitTheme) private var theme
    private var target: TimeInterval { TimeInterval(minutes * 60) }

    var body: some View {
        // Redraws only when the stage changes (half, last minute, over): no per-second work of ours.
        TimelineView(.explicit(WijahaSpeakingTimer.redrawDates(start: start, target: target))) { context in
            let stage = WijahaSpeakingTimer.stage(elapsed: context.date.timeIntervalSince(start), target: target)
            let tone: Color = stage == .over ? theme.late : (stage == .lastMinute ? theme.near : theme.highlight)
            VStack(alignment: .leading, spacing: 6) {
                if dimmed {
                    Image(systemName: WijahaWristStyle.timerSymbol).font(.title2).foregroundStyle(tone)
                } else {
                    Text(timerInterval: start...start.addingTimeInterval(6 * 3600), countsDown: false)
                        .font(.system(.title, design: .rounded).weight(.semibold).monospacedDigit())
                        .foregroundStyle(tone).clockDirection()
                    ProgressView(timerInterval: start...start.addingTimeInterval(max(target, 1)), countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                        .tint(tone)
                }
                Text(stage == .over ? text.overTime : text.target(text.clock(target))).font(.footnote).foregroundStyle(stage == .over ? theme.late : .secondary)
                Button { session.stop() } label: { Label(text.stop, systemImage: "stop.fill").frame(maxWidth: .infinity) }.tint(theme.late)
            }
        }
    }
}
