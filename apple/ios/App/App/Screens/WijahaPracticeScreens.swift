import SwiftUI
import Combine
import AVFoundation

// MARK: - التدريب: القائمة، المشغّل، التقرير

enum WPracticeRoute: Hashable {
    case run(WScenario)
    case report(String)
}

struct WijahaPracticeScreen: View {
    @ObservedObject private var native = WijahaNative.shared
    @EnvironmentObject private var actions: WijahaHostActions
    @StateObject private var list = KitResource<WScenarioList>()
    @State private var path: [WPracticeRoute] = []

    private var ar: Bool { native.arabic }

    var body: some View {
        NavigationStack(path: $path) {
            KitResourceView(resource: list, retry: { Task { await load(force: true) } }) { payload in
                ScrollView {
                    VStack(alignment: .leading, spacing: KitTheme.Space.xl) {
                        // The page head carries the demo-content label, as the page does (content honesty).
                        WijahaPageHead(ar ? "المحاكاة" : "Practice") { WijahaDemoNotice(arabic: ar) }
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 340), spacing: KitTheme.Space.xl)], spacing: KitTheme.Space.l) {
                            ForEach(Array(payload.scenarios.enumerated()), id: \.element.id) { index, sc in
                                Button { KitHaptics.select(); path.append(.run(sc)) } label: {
                                    ScenarioCard(scenario: sc, arabic: ar, symbol: WScenarioIcon.symbol(at: index))
                                }
                                .buttonStyle(KitPress())
                            }
                        }
                    }
                    .padding(KitTheme.Space.l)
                    .wijahaReadable(1000)
                }
                .refreshable { await load(force: true) }
            }
            .kitBackdrop()
            .wijahaHeadTitle(ar ? "المحاكاة" : "Practice")
            .toolbar { WijahaMenu(arabic: ar, refresh: { Task { await load(force: true) } }, openWeb: { actions.open("/practice") }) }
            .navigationDestination(for: WPracticeRoute.self) { route in
                switch route {
                case .run(let sc):
                    WijahaRunnerScreen(scenario: sc, finish: { runId in
                        if !path.isEmpty { path.removeLast() }
                        path.append(.report(runId))
                    })
                case .report(let runId):
                    WijahaReportScreen(runId: runId, openScenario: { id in
                        let target = list.value?.scenarios.first { $0.id == id }
                        path.removeAll()
                        if let target { path.append(.run(target)) }
                    }, backToList: { path.removeAll() })
                }
            }
        }
        .task(id: native.account) { await load() }
        // «ابدأ تدريباً» from Siri, Shortcuts, the widget or Spotlight: straight to that scenario's runner.
        .onReceive(native.$requestedScenario.compactMap { $0 }) { sc in
            native.requestedScenario = nil
            path = [.run(sc)]
        }
        // «شاهد التقرير» on the Live Activity: straight to that run's report.
        .onReceive(native.$requestedReport.compactMap { $0 }) { runId in
            native.requestedReport = nil
            path = [.report(runId)]
        }
    }

    private func load(force: Bool = false) async {
        await list.load(key: "scenarios", store: native.store, force: force) { [native] in
            try await native.api.get("/api/scenarios")
        }
        #if os(iOS)
        // The practice widget and Siri suggest from the same catalogue.
        if let v = list.value { WijahaCompanion.shared.practiceCatalogue(v.scenarios) }
        #endif
    }
}

private struct ScenarioCard: View {
    let scenario: WScenario
    let arabic: Bool
    var symbol = "person.2.wave.2"
    private var level: String {
        switch scenario.level {
        case 1: return arabic ? "المستوى 1 · أساسي" : "Level 1 · Basic"
        case 2: return arabic ? "المستوى 2 · متوسط" : "Level 2 · Intermediate"
        default: return arabic ? "المستوى 3 · متقدم" : "Level 3 · Advanced"
        }
    }
    var body: some View {
        HStack(alignment: .center, spacing: 16) {
            Image(systemName: symbol).font(.title2).foregroundStyle(WijahaTheme.goldInk)
                .frame(width: 56, height: 56)
                .background(WijahaTheme.gold.opacity(0.14), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 8) {
                Text(scenario.title(arabic: arabic)).font(.body.weight(.semibold)).foregroundStyle(KitTheme.textPrimary)
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                if let s = scenario.summary(arabic: arabic) {
                    Text(s).font(.footnote).foregroundStyle(KitTheme.textSecondary).lineLimit(3).multilineTextAlignment(.leading)
                }
                HStack(spacing: 6) {
                    KitChip(text: level, tint: KitTheme.textSecondary)
                    KitChip(text: "\(scenario.estimatedMinutes) " + (arabic ? "دقائق" : "min"), tint: KitTheme.textSecondary)
                }
            }
            Spacer(minLength: 4)
            // Points along the reading direction, as the page's `.wj-flip-rtl`.
            Image(systemName: "play.fill").font(.footnote).foregroundStyle(WijahaTheme.goldInk)
                .flipsForRightToLeftLayoutDirection(true)
                .accessibilityHidden(true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .kitCard()
        .accessibilityElement(children: .combine)
        .accessibilityHint(arabic ? "يبدأ المحاكاة" : "Starts the simulation")
    }
}

// MARK: - المشغّل (POST /api/simulations, POST /api/simulations/:id/step)

@MainActor
final class WijahaRunner: ObservableObject {
    enum Phase { case starting, failed(String), playing }

    @Published var phase: Phase = .starting
    private var startInFlight = false
    private var startedAt = Date()
    @Published var runId: String?
    @Published var scenario: WScenarioFull?
    @Published var nodeId = ""
    @Published var optionId = ""
    @Published var freeText = ""
    @Published var submitting = false
    @Published var outcome: Outcome?
    @Published var stepError: String?

    struct Outcome: Equatable { var feedback: String; var ruleIds: [String]; var finished: Bool; var nextNodeId: String? }

    private var native: WijahaNative { WijahaNative.shared }

    var node: WNode? { scenario.flatMap { sc in WSimulation.playable(sc.nodes).first { $0.id == nodeId } } }

    func start(scenarioId: String) async {
        guard !startInFlight else { return }   // a second tap must not start a second session
        startInFlight = true; defer { startInFlight = false }
        phase = .starting
        do {
            let r: WSimulationStart = try await native.api.send("POST", "/api/simulations",
                json: ["scenarioId": scenarioId, "locale": native.arabic ? "ar" : "en"])
            runId = r.runId
            scenario = r.scenario
            nodeId = r.currentNodeId ?? WSimulation.playable(r.scenario.nodes).first?.id ?? ""
            phase = .playing
            startedAt = Date()
            WijahaLive.begin(title: r.scenario.title(arabic: native.arabic), runId: r.runId, state: liveState())
        } catch let e as KitError { phase = .failed(e.message) }
        catch { phase = .failed(KitError.server(0, nil).message) }
    }

    func submit() async {
        guard !submitting, let runId, let node, WSimulation.canSubmit(node: node, optionId: optionId, freeText: freeText) else { return }
        submitting = true; stepError = nil
        defer { submitting = false }
        do {
            let r: WStepResponse = try await native.api.send("POST", "/api/simulations/\(runId)/step",
                json: WSimulation.stepBody(node: node, optionId: optionId, freeText: freeText))
            outcome = Outcome(feedback: WLang.pick(r.stepFeedback.ar, r.stepFeedback.en, arabic: native.arabic),
                              ruleIds: r.stepFeedback.ruleIds ?? [], finished: r.finished, nextNodeId: r.nextNodeId)
            KitHaptics.success()
            if r.finished {
                WijahaLive.finish(runId: runId, liveState())
                #if os(iOS)
                WijahaCompanion.shared.practiceFinished()
                #endif
            }
        } catch let e as KitError { stepError = e.message; KitHaptics.error() }
        catch { stepError = KitError.server(0, nil).message }
    }

    /// The Live Activity's reading of where the person is: the situation, the number of situations, since when.
    private func liveState() -> WijahaLiveState {
        let nodes = scenario?.nodes ?? []
        return WijahaLiveRules.playing(position: (WSimulation.index(of: nodeId, in: nodes) ?? 0) + 1, total: WSimulation.playable(nodes).count,
                                       startedAt: startedAt, arabic: native.arabic)
    }

    /// Moves on; returns the run id when the simulation is over (the report is next).
    func advance() -> String? {
        guard let outcome else { return nil }
        if outcome.finished { return runId }
        if let next = outcome.nextNodeId {
            nodeId = next; optionId = ""; freeText = ""; self.outcome = nil
            WijahaLive.update(runId: runId, liveState())
        }
        return nil
    }
}

struct WijahaRunnerScreen: View {
    let scenario: WScenario
    let finish: (String) -> Void
    @ObservedObject private var native = WijahaNative.shared
    @StateObject private var run = WijahaRunner()
    @FocusState private var typing: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var ar: Bool { native.arabic }

    var body: some View {
        Group {
            switch run.phase {
            case .starting: KitSkeletonList(rows: 3)
            case .failed(let message):
                KitEmptyView(symbol: "exclamationmark.triangle", title: message,
                             actionTitle: ar ? "أعد المحاولة" : "Try again") { Task { await run.start(scenarioId: scenario.id) } }
            case .playing: playing
            }
        }
        .kitBackdrop()
        .navigationTitle(scenario.title(arabic: ar))
        .wijahaTitleDisplay(large: false)
        .task { if run.runId == nil { await run.start(scenarioId: scenario.id) } }
        .onDisappear { WijahaLive.leave(runId: run.runId) }
    }

    @ViewBuilder
    private var playing: some View {
        if let sc = run.scenario, let node = run.node {
            let steps = WSimulation.playable(sc.nodes)
            let position = (WSimulation.index(of: node.id, in: sc.nodes) ?? 0) + 1
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: KitTheme.Space.l) {
                        // The whole title, as the page's h1 (the bar's inline title cuts long Arabic titles).
                        Text(scenario.title(arabic: ar)).font(WijahaType.display(.title2)).foregroundStyle(KitTheme.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityAddTraits(.isHeader)
                        progress(position: position, total: steps.count, percent: WSimulation.progressPercent(nodeId: node.id, nodes: sc.nodes))
                        VStack(alignment: .leading, spacing: KitTheme.Space.l) {
                            if let p = node.persona { persona(p) }
                            Text(node.narrative(arabic: ar)).font(.body).lineSpacing(5).foregroundStyle(KitTheme.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                            if let outcome = run.outcome { feedback(outcome).id("feedback") }
                            else { form(node) }
                        }
                        .kitCard(padding: KitTheme.Space.l)
                    }
                    .padding(KitTheme.Space.l)
                    .wijahaReadable(760)
                    .padding(.bottom, 24)
                }
                .scrollDismissesKeyboard(.interactively)
                .onChange(of: run.outcome) { o in
                    if o != nil { withAnimation(KitMotion.animation(KitMotion.appear, reduce: reduceMotion)) { proxy.scrollTo("feedback", anchor: .center) } }
                }
            }
        }
    }

    private func progress(position: Int, total: Int, percent: Int) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                KitChip(text: ar ? "سيناريو تجريبي" : "Demo scenario", tint: KitTheme.textSecondary)
                Spacer()
                Text((ar ? "تقدم الموقف: " : "Progress: ") + "\(position) / \(total)").font(.footnote.monospacedDigit()).foregroundStyle(KitTheme.textSecondary)
            }
            ProgressView(value: Double(percent), total: 100).tint(WijahaTheme.gold)
                .accessibilityLabel(ar ? "تقدم الموقف" : "Progress").accessibilityValue("\(percent)%")
        }
    }

    private func persona(_ p: WPersona) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            (Text(ar ? p.nameAr : p.nameEn).fontWeight(.bold) + Text(" · ") + Text(ar ? p.roleAr : p.roleEn).foregroundColor(WijahaTheme.goldInk))
                .font(.footnote)
            if let style = WLang.pickOptional(p.styleAr, p.styleEn, arabic: ar) {
                Text(style).font(.footnote).foregroundStyle(KitTheme.textSecondary)
            }
        }
        .padding(12).frame(maxWidth: .infinity, alignment: .leading)
        .background(KitTheme.surfaceRaised, in: RoundedRectangle(cornerRadius: KitTheme.Radius.s, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func form(_ node: WNode) -> some View {
        if node.isChoice {
            VStack(spacing: 10) {
                ForEach(node.options ?? []) { opt in
                    let active = run.optionId == opt.id
                    Button { KitHaptics.select(); run.optionId = opt.id } label: {
                        HStack(alignment: .top, spacing: 10) {
                            Image(systemName: active ? "largecircle.fill.circle" : "circle").foregroundStyle(active ? WijahaTheme.gold : KitTheme.textSecondary)
                            Text(ar ? opt.textAr : opt.textEn).font(.subheadline).multilineTextAlignment(.leading)
                                .foregroundStyle(KitTheme.textPrimary).fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 0)
                        }
                        .padding(14).frame(maxWidth: .infinity, alignment: .leading)
                        .background(active ? KitTheme.surfaceRaised : KitTheme.background, in: RoundedRectangle(cornerRadius: KitTheme.Radius.m, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: KitTheme.Radius.m, style: .continuous)
                            .strokeBorder(active ? WijahaTheme.gold : KitTheme.separator, lineWidth: active ? 1.5 : 1))
                    }
                    .buttonStyle(KitPress())
                    .accessibilityAddTraits(active ? .isSelected : [])
                }
            }
            submitButton(node)
        } else {
            VStack(alignment: .leading, spacing: 8) {
                Text(ar ? "اكتب رسالتك أو تصرفك المقترح (جملتان إلى أربع جمل):" : "Write your message or proposed action (two to four sentences):")
                    .font(.footnote.weight(.bold)).foregroundStyle(KitTheme.textSecondary)
                if let hint = node.hint(arabic: ar) { Text(hint).font(.footnote).foregroundStyle(KitTheme.textSecondary) }
                TextField("", text: $run.freeText, axis: .vertical)
                    .lineLimit(4...10)
                    .focused($typing)
                    .padding(12)
                    .background(KitTheme.background, in: RoundedRectangle(cornerRadius: KitTheme.Radius.m, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: KitTheme.Radius.m, style: .continuous).strokeBorder(KitTheme.separator, lineWidth: 1))
                    .accessibilityLabel(ar ? "رسالتك" : "Your message")
            }
            submitButton(node)
        }
    }

    private func submitButton(_ node: WNode) -> some View {
        VStack(spacing: 10) {
            if let e = run.stepError { WijahaBanner(message: e) }
            WijahaPrimaryButton(title: ar ? "تأكيد القرار والمتابعة" : "Confirm decision and continue", busy: run.submitting,
                                disabled: !WSimulation.canSubmit(node: node, optionId: run.optionId, freeText: run.freeText)) {
                typing = false
                Task { await run.submit() }
            }
        }
    }

    private func feedback(_ o: WijahaRunner.Outcome) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "book").foregroundStyle(WijahaTheme.goldInk)
                VStack(alignment: .leading, spacing: 6) {
                    Text(o.feedback).font(.subheadline).lineSpacing(4).foregroundStyle(KitTheme.textPrimary).fixedSize(horizontal: false, vertical: true)
                    if !o.ruleIds.isEmpty {
                        Text(o.ruleIds.map { $0.replacingOccurrences(of: "-", with: "\u{2011}") }.joined(separator: " · ")).font(.caption.monospaced()).foregroundStyle(KitTheme.textSecondary)
                            .environment(\.layoutDirection, .leftToRight)
                    }
                }
            }
            WijahaPrimaryButton(title: o.finished ? (ar ? "عرض تقرير الأداء" : "View performance report") : (ar ? "المتابعة للموقف التالي" : "Continue to the next situation")) {
                KitHaptics.tap()
                if let id = run.advance() { finish(id) }
            }
        }
        .padding(16)
        .background(KitTheme.surfaceRaised, in: RoundedRectangle(cornerRadius: KitTheme.Radius.m, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: KitTheme.Radius.m, style: .continuous).strokeBorder(WijahaTheme.gold.opacity(0.55), lineWidth: 1))
    }
}

// MARK: - التقرير (GET /api/simulations/:id/report)

extension Notification.Name {
    /// A performance report was read from the server (userInfo["report"]: WReport).
    static let wijahaReportShown = Notification.Name("WijahaReportShown")
}

struct WijahaReportScreen: View {
    let runId: String
    let openScenario: (String) -> Void
    let backToList: () -> Void
    @ObservedObject private var native = WijahaNative.shared
    @EnvironmentObject private var actions: WijahaHostActions
    @StateObject private var resource = KitResource<WReportEnvelope>()
    @State private var dismissedBridge = false

    private var ar: Bool { native.arabic }

    var body: some View {
        KitResourceView(resource: resource, retry: { Task { await load(force: true) } }) { env in
            let r = env.report
            ScrollView {
                VStack(alignment: .leading, spacing: KitTheme.Space.l) {
                    header(r).kitReveal()
                    passport(r).kitReveal(delay: 0.03)
                    breakdown(r).kitReveal(delay: 0.06)
                    if let h = r.historyPoints, h.count > 1 { history(h).kitReveal(delay: 0.09) }
                    notes(r).kitReveal(delay: 0.12)
                    explanations(r).kitReveal(delay: 0.15)
                    if let s = r.expertBridgeSuggestion, !dismissedBridge { expert(s) }
                    actionsRow(r)
                }
                .padding(KitTheme.Space.l)
                .wijahaReadable(860)
            }
        }
        .kitBackdrop()
        .navigationTitle(ar ? "تقرير الأداء حسب الكفايات" : "Competency report")
        .wijahaTitleDisplay(large: false)
        .navigationBarBackButtonHidden(false)
        #if os(macOS)
        .toolbar { if let r = resource.value?.report { WMacReportToolbar(report: r, arabic: ar) } }
        #endif
        .task { await load() }
    }

    private func load(force: Bool = false) async {
        await resource.load(key: "report|" + runId, store: native.store, force: force) { [native] in
            try await native.api.get("/api/simulations/\(runId)/report")
        }
        // A real report is on screen: a host that keeps a list of results (the Mac app) notes it. Nothing listens on iOS.
        if let report = resource.value?.report {
            NotificationCenter.default.post(name: .wijahaReportShown, object: nil, userInfo: ["report": report])
            #if os(iOS)
            // The report's recommendation becomes the practice widget's next scenario.
            WijahaCompanion.shared.practiceRecommended(report.recommendedNextScenarioId)
            #endif
        }
    }

    private func header(_ r: WReport) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            KitChip(text: ar ? "سيناريو تجريبي" : "Demo scenario", tint: KitTheme.textSecondary)
            Text(WLang.pick(r.scenarioTitleAr, r.scenarioTitleEn, arabic: ar)).font(WijahaType.display(.title)).foregroundStyle(KitTheme.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            Capsule().fill(WijahaTheme.gold).frame(width: 44, height: 2).accessibilityHidden(true)
            // Mandatory methodology disclaimer (the page: Section 14.3).
            Label(ar ? "هذا التقييم يقيس الأداء داخل المحاكاة، ولا يغني عن التقييم العملي في الميدان."
                     : "This assessment measures performance inside the simulation and does not replace practical assessment in the field.",
                  systemImage: "mappin.and.ellipse")
                .font(.footnote).foregroundStyle(KitTheme.textSecondary)
                .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                .background(KitTheme.surfaceRaised, in: RoundedRectangle(cornerRadius: KitTheme.Radius.s, style: .continuous))
            Button { actions.open("/posture") } label: {
                Label(ar ? "شاهد الوضعية الصحيحة" : "See the right posture", systemImage: "figure.stand").font(.subheadline.weight(.semibold))
            }.tint(WijahaTheme.goldInk)
        }
    }

    private func passport(_ r: WReport) -> some View {
        WijahaPassport(axes: WRadar.axes(r.competencyBreakdown), arabic: ar)
    }

    private func breakdown(_ r: WReport) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .center, spacing: 24) { RadarChart(items: r.competencyBreakdown).frame(width: 240, height: 240); bars(r) }
            VStack(spacing: 20) { RadarChart(items: r.competencyBreakdown).frame(width: 240, height: 240); bars(r) }
        }
        .kitCard()
    }

    private func bars(_ r: WReport) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            ForEach(r.competencyBreakdown, id: \.competency) { cb in
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(WCompetency.label(cb.competency, arabic: ar)).font(.footnote.weight(.bold)).foregroundStyle(KitTheme.textPrimary)
                        Spacer(minLength: 8)
                        Text("\(Int(cb.score)) / \(Int(cb.maxScore)) (\(cb.pct)%)").font(.footnote.monospacedDigit()).foregroundStyle(KitTheme.textSecondary)
                    }
                    GeometryReader { g in
                        ZStack(alignment: .leading) {
                            Capsule().fill(KitTheme.separator.opacity(0.6))
                            Capsule().fill(color(WRadar.band(cb.pct))).frame(width: max(g.size.width * 0.08, g.size.width * CGFloat(cb.pct) / 100))
                        }
                    }.frame(height: 10)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(WCompetency.label(cb.competency, arabic: ar))
                .accessibilityValue("\(cb.pct)%")
            }
        }
    }

    private func color(_ b: WRadar.Band) -> Color { b == .strong ? KitTheme.success : b == .middle ? WijahaTheme.gold : KitTheme.warning }

    private func history(_ points: [WHistoryPoint]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(ar ? "منحنى تطور الأداء عبر الجلسات" : "Performance over sessions", systemImage: "chart.bar").font(KitTheme.headline())
            HStack(alignment: .bottom, spacing: 14) {
                ForEach(points, id: \.runIndex) { pt in
                    VStack(spacing: 6) {
                        Text("\(pt.avgPct)%").font(.caption.monospacedDigit()).foregroundStyle(KitTheme.textSecondary)
                        ZStack(alignment: .bottom) {
                            RoundedRectangle(cornerRadius: 6, style: .continuous).fill(KitTheme.separator.opacity(0.6))
                            RoundedRectangle(cornerRadius: 6, style: .continuous).fill(KitTheme.accent)
                                .frame(height: max(12, 96 * CGFloat(pt.avgPct) / 100))
                        }.frame(width: 40, height: 96)
                        Text("#\(pt.runIndex)").font(.caption.monospacedDigit()).foregroundStyle(KitTheme.textSecondary)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("#\(pt.runIndex)").accessibilityValue("\(pt.avgPct)%")
                }
            }
        }
        .kitCard()
    }

    private func notes(_ r: WReport) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: 16) { strengths(r); gaps(r) }
            VStack(spacing: 16) { strengths(r); gaps(r) }
        }
    }

    private func strengths(_ r: WReport) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(ar ? "أبرز نقاط القوة" : "Key strengths", systemImage: "rosette").font(KitTheme.headline()).foregroundStyle(KitTheme.success)
            ForEach(Array(r.strengths.enumerated()), id: \.offset) { _, s in
                Label { Text(ar ? s.noteAr : s.noteEn).font(.subheadline).fixedSize(horizontal: false, vertical: true) }
                    icon: { Image(systemName: "checkmark").foregroundStyle(KitTheme.success) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).kitCard()
    }

    private func gaps(_ r: WReport) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(ar ? "فرص التحسين المحددة" : "Specific improvement areas", systemImage: "mappin.and.ellipse").font(KitTheme.headline()).foregroundStyle(WijahaTheme.goldInk)
            if r.gaps.isEmpty {
                Text(ar ? "لم تُرصد فجوات حرجة في هذه الجلسة؛ يمكنك تجربة سيناريو بمستوى أعلى لتوسيع نطاق التحدي."
                        : "No critical gaps observed in this session; try a higher-level scenario to test additional competencies.")
                    .font(.subheadline).foregroundStyle(KitTheme.textSecondary)
            }
            ForEach(Array(r.gaps.enumerated()), id: \.offset) { _, g in
                VStack(alignment: .leading, spacing: 3) {
                    Text(ar ? g.noteAr : g.noteEn).font(.subheadline)
                    if let ex = WLang.pickOptional(g.exampleAr, g.exampleEn, arabic: ar) { Text(ex).font(.footnote).foregroundStyle(KitTheme.textSecondary) }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).kitCard()
    }

    private func explanations(_ r: WReport) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(ar ? "التحليل البروتوكولي والقواعد المرجعية" : "Protocol analysis and reference rules").font(KitTheme.headline()).accessibilityAddTraits(.isHeader)
            ForEach(Array(r.explanations.enumerated()), id: \.offset) { i, ex in
                if i > 0 { Divider() }
                VStack(alignment: .leading, spacing: 4) {
                    Text(ar ? ex.feedbackAr : ex.feedbackEn).font(.subheadline).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                    if let ids = ex.ruleIds, !ids.isEmpty {
                        Text(ids.map { $0.replacingOccurrences(of: "-", with: "\u{2011}") }.joined(separator: " · ")).font(.caption.monospaced()).foregroundStyle(KitTheme.textSecondary)
                            .environment(\.layoutDirection, .leftToRight)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).kitCard()
    }

    /// The expert bridge, without a price: inside the iPhone app the page hides it too (App Store 3.1.1).
    private func expert(_ s: WExpertSuggestion) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(s.expertName).font(.caption).foregroundStyle(WijahaTheme.goldInk)
            Text(s.serviceTitle).font(.body.weight(.bold))
            Text(s.reason).font(.subheadline).foregroundStyle(KitTheme.textSecondary).fixedSize(horizontal: false, vertical: true)
            HStack {
                Button { actions.open(WExpertLink.path(s)) } label: { Text(ar ? "اطلب مراجعة الخبير" : "Request Expert Review") }
                    .buttonStyle(.borderedProminent).tint(WijahaTheme.primary)
                Button { withAnimation { dismissedBridge = true } } label: { Text(ar ? "لا، شكراً" : "No, thanks") }.buttonStyle(.borderless)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).kitCard()
    }

    private func actionsRow(_ r: WReport) -> some View {
        VStack(spacing: 10) {
            if let next = r.recommendedNextScenarioId {
                WijahaPrimaryButton(title: ar ? "انتقل للسيناريو التالي المقترح" : "Try Next Recommended Scenario") { KitHaptics.tap(); openScenario(next) }
            }
            Button { backToList() } label: { Text(ar ? "المحاكاة" : "Simulations").frame(maxWidth: .infinity, minHeight: 44) }
                .buttonStyle(.bordered).tint(KitTheme.accent)
        }
    }
}

/// The report's radar: honest by construction (an unassessed axis has no point; fewer than three assessed axes, no polygon).
struct RadarChart: View {
    let items: [WCompetencyScore]
    var body: some View {
        let axes = WRadar.axes(items)
        Canvas { ctx, size in
            let c = CGPoint(x: size.width / 2, y: size.height / 2)
            let radius = min(size.width, size.height) / 2 - 22
            func pt(_ i: Int, _ pct: Double) -> CGPoint { let p = WRadar.point(index: i, pct: pct); return CGPoint(x: c.x + p.x * radius, y: c.y + p.y * radius) }
            for ring in [0.33, 0.66, 1.0] {
                ctx.stroke(Path(ellipseIn: CGRect(x: c.x - radius * ring, y: c.y - radius * ring, width: radius * 2 * ring, height: radius * 2 * ring)),
                           with: .color(Color.gray.opacity(0.35)), lineWidth: 1)
            }
            for ax in axes {
                var spoke = Path(); spoke.move(to: c); spoke.addLine(to: pt(ax.index, 100))
                ctx.stroke(spoke, with: .color(Color.gray.opacity(0.35)), style: StrokeStyle(lineWidth: 1, dash: [2, 2]))
            }
            if let poly = WRadar.polygon(axes) {
                var path = Path()
                for (n, p) in poly.enumerated() {
                    let q = CGPoint(x: c.x + p.x * radius, y: c.y + p.y * radius)
                    n == 0 ? path.move(to: q) : path.addLine(to: q)
                }
                path.closeSubpath()
                ctx.fill(path, with: .color(WijahaTheme.gold.opacity(0.22)))
                ctx.stroke(path, with: .color(WijahaTheme.gold), lineWidth: 2)
            }
            for ax in axes {
                if let v = ax.pct {
                    var line = Path(); line.move(to: c); line.addLine(to: pt(ax.index, Double(v)))
                    ctx.stroke(line, with: .color(WijahaTheme.gold), style: StrokeStyle(lineWidth: 3, lineCap: .round))
                    let p = pt(ax.index, Double(v))
                    ctx.fill(Path(ellipseIn: CGRect(x: p.x - 4, y: p.y - 4, width: 8, height: 8)), with: .color(KitTheme.accent))
                }
                let lp = WRadar.point(index: ax.index, pct: 100)
                let label = CGPoint(x: c.x + lp.x * (radius + 14), y: c.y + lp.y * (radius + 14))
                ctx.draw(Text(ax.code).font(.caption2.weight(ax.pct != nil ? .bold : .regular)).foregroundColor(ax.pct != nil ? KitTheme.textPrimary : KitTheme.textSecondary), at: label)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Radar")
        .accessibilityValue(axes.compactMap { a in a.pct.map { "\(a.code) \($0)%" } }.joined(separator: ", "))
    }
}

// MARK: - جواز وجاهة: diamond seals stamped one after another (the page's PassportSeals)

/// Each competency is a diamond seal: stamped in gold when it was assessed, dashed and empty when not. The seals
/// stamp in one by one (360 ms apart) with a soft haptic thud; «أعد الختم بالصوت» replays them with the page's
/// paper thud. Nothing sounds unless the person presses that button. With Reduce Motion the seals simply appear.
struct WijahaPassport: View {
    let axes: [WRadar.Axis]
    let arabic: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var stamped: Set<String> = []
    @State private var run = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .center, spacing: 8) {
                Text(arabic ? "جواز وجاهة: الكفايات السبع" : "Wijaha passport: the seven competencies")
                    .font(WijahaType.display(.title3)).foregroundStyle(KitTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                if !reduceMotion {
                    Button { replay() } label: {
                        Label(arabic ? "أعد الختم بالصوت" : "Stamp again with sound", systemImage: "speaker.wave.2")
                            .font(.caption.weight(.bold)).foregroundStyle(KitTheme.textPrimary)
                            .padding(.horizontal, 14).frame(minHeight: 40)
                            .background(KitTheme.surface, in: Capsule())
                            .overlay(Capsule().strokeBorder(KitTheme.separator, lineWidth: 1))
                    }
                    .buttonStyle(KitPress())
                }
            }
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 104), spacing: 12)], alignment: .center, spacing: 20) {
                ForEach(Array(axes.enumerated()), id: \.element.code) { _, ax in seal(ax) }
            }
        }
        .kitCard()
        .task(id: run) { await stamp(sound: run > 0) }
    }

    private func seal(_ ax: WRadar.Axis) -> some View {
        let isStamped = ax.pct != nil
        let shown = !isStamped || reduceMotion || stamped.contains(ax.code)
        let shape = RoundedRectangle(cornerRadius: 8, style: .continuous)
        return VStack(spacing: 10) {
            ZStack {
                if isStamped {
                    shape.fill(RadialGradient(colors: [WijahaTheme.gold.opacity(0.30), WijahaTheme.gold.opacity(0.08)],
                                              center: UnitPoint(x: 0.35, y: 0.30), startRadius: 0, endRadius: 48))
                        .background(shape.fill(KitTheme.surface))
                    shape.inset(by: 4).strokeBorder(WijahaTheme.gold.opacity(0.35), lineWidth: 1)
                    shape.strokeBorder(WijahaTheme.gold, lineWidth: 2)
                } else {
                    shape.strokeBorder(KitTheme.separator, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
                }
            }
            .frame(width: 62, height: 62)
            .rotationEffect(.degrees(45))
            .overlay {
                VStack(spacing: 1) {
                    Text(ax.code).font(.footnote.weight(.bold))
                    if let pct = ax.pct { Text("\(pct)%").font(.footnote.monospacedDigit()) }
                }
                .foregroundStyle(isStamped ? WijahaTheme.goldInk : KitTheme.textSecondary)
                .environment(\.layoutDirection, .leftToRight)
            }
            .frame(width: 88, height: 88)
            .scaleEffect(shown ? 1 : 2.1)
            .opacity(shown ? 1 : 0)
            Text(WCompetency.name(ax.code, arabic: arabic))
                .font(.footnote).foregroundStyle(KitTheme.textSecondary)
                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(WCompetency.label(ax.code, arabic: arabic))
        .accessibilityValue(ax.pct.map { "\($0)%" } ?? (arabic ? "لم تُقيَّم في هذه الجلسة" : "not assessed in this session"))
    }

    private func replay() {
        KitHaptics.tap()
        run += 1
    }

    @MainActor
    private func stamp(sound: Bool) async {
        guard !reduceMotion else { return }
        stamped = []
        var previous = 0.0
        for (i, ax) in axes.enumerated() where ax.pct != nil {
            let at = WPassport.delay(at: i)
            try? await Task.sleep(nanoseconds: UInt64(max(0, at - previous) * 1_000_000_000))
            if Task.isCancelled { return }
            previous = at
            withAnimation(.timingCurve(0.2, 0.9, 0.25, 1.2, duration: 0.52)) { _ = stamped.insert(ax.code) }
            // The seal lands about 220 ms into its motion: the thud follows it.
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: 220_000_000)
                KitHaptics.tap()
                if sound { WijahaThud.play() }
            }
        }
    }
}

/// The page's paper thud (a 150 → 55 Hz sine, 0.26 s), generated in memory: no audio file ships. Played only from
/// the person's own press of «أعد الختم بالصوت», never on its own, and quietly mixed with other audio.
enum WijahaThud {
    private static let wav: Data = {
        let rate = 44_100.0, duration = 0.26
        let count = Int(rate * duration)
        var samples = [Int16](repeating: 0, count: count)
        var phase = 0.0
        for n in 0..<count {
            let t = Double(n) / rate
            let freq = 150 * pow(55.0 / 150.0, min(t / 0.18, 1))
            phase += 2 * Double.pi * freq / rate
            let gain = t < 0.01 ? 0.0001 * pow(0.16 / 0.0001, t / 0.01) : 0.16 * pow(0.0001 / 0.16, min((t - 0.01) / 0.23, 1))
            samples[n] = Int16(max(-1, min(1, sin(phase) * gain)) * Double(Int16.max))
        }
        var data = Data()
        func put<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { data.append(contentsOf: $0) } }
        let bytes = UInt32(count * 2)
        data.append(contentsOf: Array("RIFF".utf8)); put(UInt32(36) + bytes)
        data.append(contentsOf: Array("WAVE".utf8)); data.append(contentsOf: Array("fmt ".utf8))
        put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(UInt32(rate)); put(UInt32(rate) * 2); put(UInt16(2)); put(UInt16(16))
        data.append(contentsOf: Array("data".utf8)); put(bytes)
        samples.forEach { put($0) }
        return data
    }()
    @MainActor private static var players: [AVAudioPlayer] = []

    @MainActor
    static func play() {
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setCategory(.ambient, options: [.mixWithOthers])
        #endif
        guard let player = try? AVAudioPlayer(data: wav) else { return }
        players.removeAll { !$0.isPlaying }
        players.append(player)
        player.play()
    }
}
