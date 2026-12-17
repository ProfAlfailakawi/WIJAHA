import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Starts, updates and ends the practice-simulation Live Activity, on the shared LiveActivityKit. The app moves the
/// card itself while the person is inside a simulation (started from the runner, a real event of data the app already
/// has); the server's one job is to end a card the person walked away from. The kit owns the life cycle: one card,
/// tokens registered again after a launch, «unregister» that survives a lost connection, a swipe, the system switch.
/// What it shows and when: apple/LIVE_ACTIVITY.md.
/// iOS limits what an app can do here: a local activity can only be started while the app is in the foreground,
/// and the system ends it by itself after eight hours.
@MainActor
enum WijahaLive {
    /// Which run the card belongs to (the screens of an earlier run may still be closing when the next one begins).
    private static var run = WijahaLiveRunGuard()
    /// The newest reading of the current run, so a step taken while the earlier cards are still going is not lost.
    private static var latest: WijahaLiveState?

    /// From launch (`didFinishLaunching`). A simulation does not survive its app's launch, so every live card found
    /// now belongs to a run that is gone (a force quit, a crash, a memory kill): it ends. A «report ready» card that is
    /// already ending keeps its time.
    static func observe() {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let host = WijahaLiveHost.shared
        host.coordinator.start()
        host.endLiveCards()
        #endif
    }

    /// A run has started: every earlier card goes (a lingering «report ready» too: one card per person), and only
    /// then is the new one requested, so two cards are never on the Lock Screen and the kit never sees a duplicate.
    static func begin(title: String, runId: String, state: WijahaLiveState) {
        run.begin(runId)
        latest = state
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        Task { @MainActor in
            let host = WijahaLiveHost.shared
            await host.clearCards()
            // The person may have left, finished or started another run while the old cards were going.
            guard run.owns(runId), host.coordinator.enabled, WijahaMoments.cardAllowed(WijahaCardKinds.practice) else { return }
            host.coordinator.request(WijahaLiveAttributes(scenarioTitle: title, runId: runId), content: host.content(latest ?? state))
            // One card per app: the kit's priority order decides whether the event-day card or this one stays.
            await WijahaMoments.recompute()
        }
        #endif
    }

    /// The person moved to another situation of run `runId`.
    static func update(runId: String?, _ state: WijahaLiveState) {
        guard run.canUpdate(runId) else { return }
        latest = state
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let host = WijahaLiveHost.shared
        // A run left open past the stale date is `.stale`, not `.active`: the kit counts both as live, so it moves on.
        let plan = LiveReconcile.plan(host.coordinator.cards(), desired: WijahaLiveHost.key)
        if let card = host.coordinator.activity(plan.keep) { host.coordinator.update(card, content: host.content(state)) }
        #endif
    }

    /// The last situation was answered: «report ready» stays a few minutes, then the system removes it.
    static func finish(runId: String?, _ state: WijahaLiveState) {
        guard run.finish(runId) else { return }
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let host = WijahaLiveHost.shared
        let plan = LiveReconcile.plan(host.coordinator.cards(), desired: WijahaLiveHost.key)
        let done = WijahaLiveRules.finished(from: state)
        if let card = host.coordinator.activity(plan.keep) {
            host.coordinator.end(card, final: done, linger: WijahaLiveRules.finishedStays)
        }
        WijahaMoments.practiceChanged()
        #endif
    }

    /// The person left run `runId` before the end: nothing stays on the Lock Screen. A screen of an earlier run closing
    /// after the next one began changes nothing.
    static func leave(runId: String?) {
        guard run.leave(runId) else { return }
        end()
    }

    /// Everything goes now, a lingering «report ready» too (sign-out, another person, the feature switched off).
    static func end(notify: Bool = true) {
        run.reset()
        latest = nil
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        WijahaLiveHost.shared.coordinator.endAll()
        #endif
        if notify { WijahaMoments.practiceChanged() }
    }

    /// «إخفاء» on the card (a LiveActivityIntent run in the background): the card goes and the server is told before
    /// the intent returns, or the queued «unregister» is sent at the next launch.
    static func hide() async {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let host = WijahaLiveHost.shared
        var unregistering: [Task<Void, Never>] = []
        for card in host.coordinator.cards() where card.phase.isLive {
            if let task = host.coordinator.end(host.coordinator.activity(card.id)) { unregistering.append(task) }
        }
        for task in unregistering { await task.value }
        #endif
    }
}

#if canImport(ActivityKit)
@available(iOS 16.2, *)
@MainActor
final class WijahaLiveHost: LiveHost {
    static let shared = WijahaLiveHost()
    /// There is one card: the run in progress.
    static let key = "simulation"

    private(set) lazy var coordinator = LiveCoordinator(
        host: self,
        paths: LivePaths(register: WijahaLiveWire.registerPath, unregister: WijahaLiveWire.unregisterPath, prefix: "wijaha.live"),
        // The server is reached directly, not through the page: a card can be hidden or ended while no page is loaded.
        // Nothing here is tied to a person, so no cookie or token travels with it.
        transport: LiveTransport(baseURL: WijahaConfig.baseURL))

    func content(_ state: WijahaLiveState) -> ActivityContent<WijahaLiveState> {
        let stale: Date? = state.phase == .finished ? nil : Date().addingTimeInterval(WijahaLiveRules.staleAfter)
        return ActivityContent(state: state, staleDate: stale, relevanceScore: WijahaLiveRules.relevance(state))
    }

    /// Ends every card that is still live and forgets the tokens of those that already ended.
    func endLiveCards() {
        let plan = LiveReconcile.plan(coordinator.cards(), desired: nil)
        for id in plan.forget { coordinator.unregister(id) }
        for id in plan.end { coordinator.end(coordinator.activity(id)) }
    }

    /// Every card of this app goes before a new run's card is requested, and this waits until they are gone.
    /// A card already ended but still lingering on the Lock Screen («report ready») is dismissed too.
    func clearCards() async {
        var going: [Activity<WijahaLiveAttributes>] = []
        for card in coordinator.activities where card.activityState != .dismissed {
            coordinator.end(card)   // the kit's bookkeeping: not a swipe, the token is given back to the server
            going.append(card)
        }
        for card in going { await card.end(nil, dismissalPolicy: .immediate) }
    }

    // MARK: LiveHost

    func liveKey(_ attributes: WijahaLiveAttributes) -> String { Self.key }

    func registration(_ activity: Activity<WijahaLiveAttributes>, token: String) -> [String: String]? {
        // A finished card is never registered: its end is the app's own.
        guard activity.content.state.phase == .playing else { return nil }
        return WijahaLiveWire.registration(activityID: activity.id, token: token, state: activity.content.state)
    }

    func startRegistration(token: String) -> [String: String]? { nil }   // nothing starts a simulation but the person

    func dismissedByPerson(key: String) {}   // a swiped card stays gone until the next run begins another
}
#endif
