import SwiftUI
import WatchKit

// MARK: - وجاهة on Apple Watch
//
// A companion of the iPhone app: the event day as the page pinned it (read-only), the speaking timer, and a few
// plain counts. No sign-in and no network: the iPhone hands over a ready reading (`WijahaWatchLink` there, the kit's
// `WatchReceiver` here). See apple/watch/README.md.

@main
struct WijahaWatchApp: App {
    init() {
        WatchKitConfig.relevanceKinds = [WijahaWristKinds.next, WijahaWristKinds.day]
        #if DEBUG
        // `-WijahaWristSample event|trainer|requests|practice|waiting|stale|signedout`: a demo reading for review on a simulator.
        WatchKitConfig.debugSeed = {
            guard let name = UserDefaults.standard.string(forKey: "WijahaWristSample") else { return nil }
            return WijahaWristSample.snapshot(name, at: Date())
        }
        #endif
        WatchReceiver.shared.activate()
    }

    var body: some Scene {
        WindowGroup {
            WijahaRootView()
        }
        // The system wakes the app for data from the iPhone (a complication transfer) and for the refresh the event cues ask for.
        .backgroundTask(.watchConnectivity) {
            await WatchReceiver.shared.drain()
            await WijahaEventHaptics.shared.runDue()
        }
        .backgroundTask(.appRefresh) { _ in
            await WijahaEventHaptics.shared.runDue()
        }
    }
}
