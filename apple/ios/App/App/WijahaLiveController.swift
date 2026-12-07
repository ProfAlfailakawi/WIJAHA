import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Starts, updates and ends the practice-simulation Live Activity from the app itself. Local only: no push token, no server.
/// It exists only while the person is inside a simulation (started from the runner, a real event of data the app
/// already has) and ends when they leave it. After the last situation it shows «report ready» for a few minutes.
/// iOS limits what an app can do here: a local activity can only be started while the app is in the foreground,
/// and the system ends it by itself after eight hours.
@MainActor
enum WijahaLive {
    private static var finished = false

    /// A run has started: any earlier activity goes, a new one begins.
    static func begin(title: String, state: WijahaLiveState) {
        finished = false
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        for a in Activity<WijahaLiveAttributes>.activities { Task { await a.end(nil, dismissalPolicy: .immediate) } }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(WijahaLiveRules.staleAfter))
        do { _ = try Activity.request(attributes: WijahaLiveAttributes(scenarioTitle: title), content: content, pushType: nil) }
        catch { NSLog("[Live] request failed: %@", String(describing: error)) }
        #endif
    }

    /// The person moved to another situation.
    static func update(_ state: WijahaLiveState) {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(WijahaLiveRules.staleAfter))
        // A run left open past the stale date is `.stale`, not `.active`: it must still move on to the next situation.
        for a in Activity<WijahaLiveAttributes>.activities where a.activityState == .active || a.activityState == .stale { Task { await a.update(content) } }
        #endif
    }

    /// The last situation was answered: «report ready» stays a few minutes, then the system removes it.
    static func finish(_ state: WijahaLiveState) {
        finished = true
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        let done = WijahaLiveRules.finished(from: state)
        let content = ActivityContent(state: done, staleDate: nil)
        let leaves = Date().addingTimeInterval(WijahaLiveRules.finishedStays)
        for a in Activity<WijahaLiveAttributes>.activities { Task { await a.end(content, dismissalPolicy: .after(leaves)) } }
        #endif
    }

    /// The person left the simulation (or signed out) before the end: nothing stays on the Lock Screen.
    static func leave() {
        guard !finished else { return }
        end()
    }

    static func end() {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        for a in Activity<WijahaLiveAttributes>.activities { Task { await a.end(nil, dismissalPolicy: .immediate) } }
        #endif
    }
}
