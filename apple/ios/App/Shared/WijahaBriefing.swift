import Foundation

// MARK: - What the widget shows (a reading of what the person's own Projects screen already shows)
//
// Written by the app, read by the widget extension. It holds no token, cookie, password, e-mail or project
// content, and no project title either (a title can carry a person's or a delegation's name, and a widget is seen
// by whoever holds the phone): only how many recent projects there are. Foundation only, so tests run it.

struct WijahaBriefing: Codable, Equatable {
    /// Who the reading belongs to (the page's uid): a different person never sees it.
    var account: String
    var updatedAt: Date
    var arabic: Bool
    /// How many recent projects the person has (never their titles).
    var count: Int
    /// Destination the widget opens (`wijaha://open/<id>`).
    var destination: String

    init(account: String, updatedAt: Date, arabic: Bool, count: Int, destination: String) {
        self.account = account; self.updatedAt = updatedAt; self.arabic = arabic; self.count = count; self.destination = destination
    }

    /// A reading an older build stored (it carried titles) decodes with a count of 0: the titles are dropped, never kept.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        account = try c.decode(String.self, forKey: .account)
        updatedAt = try c.decode(Date.self, forKey: .updatedAt)
        arabic = try c.decode(Bool.self, forKey: .arabic)
        count = try c.decodeIfPresent(Int.self, forKey: .count) ?? 0
        destination = try c.decode(String.self, forKey: .destination)
    }

    static let maxRecent = 3

    static func make(account: String?, arabic: Bool, count: Int, now: Date = Date()) -> WijahaBriefing? {
        guard let account, !account.isEmpty else { return nil }
        let n = max(0, min(count, maxRecent))
        return WijahaBriefing(account: account, updatedAt: now, arabic: arabic, count: n, destination: n == 0 ? "tools" : "projects")
    }
}

enum WijahaLink {
    static let scheme = "wijaha"
    /// The destinations a link may name, and the route each is (the page publishes these routes as its tab ids).
    static let routes: [String: String] = ["home": "/", "projects": "/projects", "tools": "/tools", "practice": "/practice", "live": "/live", "event": "/event"]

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
