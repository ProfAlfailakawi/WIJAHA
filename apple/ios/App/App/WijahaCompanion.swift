import UIKit
import WidgetKit

/// Everything that lives outside the app's own screens: the widget's reading, Spotlight entries for the person's
/// recent projects, and `wijaha://open/<screen>` links. The widget holds only a count (never a token, an e-mail,
/// project content or a project title: a title is free text that can name a person). No audio, no speech.
@MainActor
final class WijahaCompanion {
    static let shared = WijahaCompanion()
    private var last: WijahaBriefing?
    private static let spotlightDomain = "wijaha.projects"
    private static let projectPrefix = "project:"

    // MARK: A new reading

    func update(account: String?, arabic: Bool, recent: [WProject]) {
        guard let b = WijahaBriefing.make(account: account, arabic: arabic, count: recent.count) else { return }
        // A different person than the one the widget shows must never see it: replace it whole.
        var previous = last
        previous?.updatedAt = b.updatedAt
        guard previous != b else { return }
        last = b
        WijahaShared.writeBriefing(b)
        WidgetCenter.shared.reloadAllTimelines()
        // Project titles are never indexed: remove anything an earlier build put there.
        KitSpotlight.clear(domain: Self.spotlightDomain)
    }

    /// Signed out (or another account): nothing of the last person remains outside the app.
    func forget() {
        last = nil
        WijahaLive.end()
        WijahaShared.clear()
        WidgetCenter.shared.reloadAllTimelines()
        KitSpotlight.clear(domain: Self.spotlightDomain)
    }

    // MARK: Spotlight: only the shell's own destinations are indexed (by name), never a project's title.

    /// A Spotlight result: a recent project opens in the page once signed in.
    /// Returns false for any other id (the shell's destinations handle those).
    func openProject(fromSpotlightID id: String) -> Bool {
        guard id.hasPrefix(Self.projectPrefix), let route = WijahaLink.projectRoute(String(id.dropFirst(Self.projectPrefix.count))) else { return false }
        ShellModel.shared.whenSignedIn { WijahaNative.shared.goWeb(route) }
        return true
    }

    // MARK: Links

    /// `wijaha://open/<id>` (widget): opens a destination once the person is signed in. Unknown ids are ignored.
    /// `wijaha://auth` (sign-in) is not ours: it returns false and goes on to Capacitor.
    func handle(url: URL) -> Bool {
        guard let id = WijahaLink.destination(from: url), let route = WijahaLink.routes[id] else { return false }
        ShellModel.shared.open(route)
        return true
    }
}
