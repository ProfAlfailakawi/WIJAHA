import Foundation

// MARK: - What the widget shows (a reading of what the person's own Projects screen already shows)
//
// Written by the app, read by the widget extension. It holds no token, cookie, password, e-mail or project
// content: only the titles of the last few projects and their count. Foundation only, so tests run it.

struct WijahaBriefing: Codable, Equatable {
    /// Who the reading belongs to (the page's uid): a different person never sees it.
    var account: String
    var updatedAt: Date
    var arabic: Bool
    /// Titles of the most recent projects, newest first (at most 3).
    var recent: [String]
    /// Destination the widget opens (`wijaha://open/<id>`).
    var destination: String

    static let maxRecent = 3

    static func make(account: String?, arabic: Bool, titles: [String], now: Date = Date()) -> WijahaBriefing? {
        guard let account, !account.isEmpty else { return nil }
        let clean = titles.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        return WijahaBriefing(account: account, updatedAt: now, arabic: arabic, recent: Array(clean.prefix(maxRecent)),
                              destination: clean.isEmpty ? "tools" : "projects")
    }
}

enum WijahaLink {
    static let scheme = "wijaha"
    /// The destinations a link may name, and the route each is (the page publishes these routes as its tab ids).
    static let routes: [String: String] = ["home": "/", "projects": "/projects", "tools": "/tools", "practice": "/practice"]

    static func url(_ destination: String) -> URL { URL(string: "\(scheme)://open/\(destination)")! }

    /// `wijaha://open/<id>` → `<id>`; nothing for any other shape (`wijaha://auth` belongs to sign-in).
    static func destination(from url: URL) -> String? {
        guard url.scheme == scheme, url.host == "open" else { return nil }
        let id = url.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        return routes[id] == nil ? nil : id
    }

    /// A project id is the server's own (letters, digits, `-` and `_`): anything else never becomes a route.
    static func projectRoute(_ id: String) -> String? {
        guard !id.isEmpty, id.count <= 64, id.range(of: #"^[A-Za-z0-9_\-]+$"#, options: .regularExpression) != nil else { return nil }
        return "/projects/" + id
    }
}
