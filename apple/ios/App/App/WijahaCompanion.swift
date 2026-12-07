import UIKit
import WidgetKit

/// Everything that lives outside the app's own screens: the widget's reading, Spotlight entries for the person's
/// recent projects, and `wijaha://open/<screen>` links. The widget holds only titles and a count (never a token,
/// an e-mail or project content) and the Lock Screen sizes only the count. No audio, no speech.
@MainActor
final class WijahaCompanion {
    static let shared = WijahaCompanion()
    private var last: WijahaBriefing?
    private static let spotlightDomain = "wijaha.projects"
    private static let projectPrefix = "project:"

    // MARK: A new reading

    func update(account: String?, arabic: Bool, recent: [WProject]) {
        guard let b = WijahaBriefing.make(account: account, arabic: arabic, titles: recent.map(\.title)) else { return }
        // A different person than the one the widget shows must never see it: replace it whole.
        var previous = last
        previous?.updatedAt = b.updatedAt
        guard previous != b else { return }
        last = b
        WijahaShared.writeBriefing(b)
        WidgetCenter.shared.reloadAllTimelines()
        index(recent)
    }

    /// Signed out (or another account): nothing of the last person remains outside the app.
    func forget() {
        last = nil
        WijahaShared.clear()
        WidgetCenter.shared.reloadAllTimelines()
        KitSpotlight.clear(domain: Self.spotlightDomain)
    }

    // MARK: Spotlight (the person's own recent projects, by title only)

    private func index(_ recent: [WProject]) {
        let entries = recent.compactMap { p -> KitSpotlight.Entry? in
            guard WijahaLink.projectRoute(p.id) != nil, !p.title.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
            return KitSpotlight.Entry(id: Self.projectPrefix + p.id, title: p.title, detail: "وجاهة", keywords: ["وجاهة", "WIJAHA"])
        }
        KitSpotlight.replace(domain: Self.spotlightDomain, appName: "وجاهة", entries: entries)
    }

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
