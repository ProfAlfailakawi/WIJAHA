import Foundation
import CryptoKit
import Security

// MARK: - The Mac app's pure rules (Foundation only; unit-tested in apple/NativeTests)

/// Google sign-in on the Mac: the same one-time handoff the iPhone app uses (server.ts `/api/auth/native-handoff`).
/// ASWebAuthenticationSession opens `/auth/native?challenge=…`, the page signs in with Google where Google allows it,
/// and hands back `wijaha://auth?code=…`. The app then loads `/api/auth/native-exchange?code=…&verifier=…` in its own
/// web view, which sets the session cookie there. The verifier never leaves the app; the browser only saw its hash.
enum WMacAuthLogic {
    static let callbackScheme = "wijaha"

    static func base64url(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// 32 random bytes → 43 characters (what the server's `^[A-Za-z0-9_-]{43,128}$` expects).
    static func verifier(from bytes: [UInt8]) -> String { base64url(Data(bytes)) }

    static func newVerifier() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        if SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) != errSecSuccess {
            bytes = (0..<32).map { _ in UInt8.random(in: 0...255) }
        }
        return verifier(from: bytes)
    }

    /// SHA-256 of the verifier, base64url (the page's `challengeFor`, the server's check).
    static func challenge(for verifier: String) -> String { base64url(Data(SHA256.hash(data: Data(verifier.utf8)))) }

    static func isToken(_ s: String, min: Int = 43, max: Int = 43) -> Bool {
        (min...max).contains(s.count) && s.unicodeScalars.allSatisfy { CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_").contains($0) }
    }

    static func startURL(base: URL, challenge: String) -> URL? {
        guard isToken(challenge) else { return nil }
        var c = URLComponents(url: base, resolvingAgainstBaseURL: false)
        c?.path = "/auth/native"
        c?.queryItems = [URLQueryItem(name: "challenge", value: challenge)]
        return c?.url
    }

    /// The code from `wijaha://auth?code=…`; nil for anything else.
    static func code(fromCallback url: URL?) -> String? {
        guard let url, url.scheme?.lowercased() == callbackScheme, url.host?.lowercased() == "auth",
              let code = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "code" })?.value,
              isToken(code) else { return nil }
        return code
    }

    static func exchangeURL(base: URL, code: String, verifier: String) -> URL? {
        guard isToken(code), isToken(verifier, max: 128) else { return nil }
        var c = URLComponents(url: base, resolvingAgainstBaseURL: false)
        c?.path = "/api/auth/native-exchange"
        c?.queryItems = [URLQueryItem(name: "code", value: code), URLQueryItem(name: "verifier", value: verifier)]
        return c?.url
    }

    /// A popup the page opens for Google (Firebase `signInWithPopup`): Google refuses it inside an embedded web view,
    /// so the app runs the native flow instead of opening it.
    static func isGoogleSignInPopup(_ url: URL?) -> Bool {
        guard let url, let host = url.host?.lowercased() else { return false }
        if host == "accounts.google.com" { return true }
        return host.hasSuffix(".firebaseapp.com") && url.path.hasPrefix("/__/auth/")
    }
}

/// Where a link may go inside the app's window.
enum WMacNavPolicy {
    enum Decision: Equatable { case allow, openExternally, cancel }

    /// Hosts the main frame may show: the app's own site (and its Firebase Hosting twin). Nothing broader.
    static func appHosts(base: URL) -> Set<String> {
        var hosts: Set<String> = []
        if let h = base.host?.lowercased() {
            hosts.insert(h)
            if h.hasSuffix(".web.app") { hosts.insert(String(h.dropLast(".web.app".count)) + ".firebaseapp.com") }
        }
        return hosts
    }

    /// Only main-frame navigations are held to the allowlist; an embedded frame (a map, a video) loads as the page asked.
    static func decide(url: URL?, isMainFrame: Bool, base: URL) -> Decision {
        guard let url, let scheme = url.scheme?.lowercased() else { return .cancel }
        if ["about", "blob", "data"].contains(scheme) { return isMainFrame && scheme == "data" ? .cancel : .allow }
        if !isMainFrame { return scheme == "https" ? .allow : .cancel }
        if scheme == "https", appHosts(base: base).contains(url.host?.lowercased() ?? "") {
            return url.user == nil && url.password == nil ? .allow : .cancel
        }
        if ["https", "mailto", "tel"].contains(scheme) { return .openExternally }
        return .cancel
    }

    /// The microphone (voice practice) is offered to the app's own pages only.
    static func mayCapture(originHost: String, base: URL) -> Bool { appHosts(base: base).contains(originHost.lowercased()) }

    /// Routes the Mac app opens inside its window: an internal path only (one slash, no scheme, no control characters).
    static func isSafePath(_ path: String) -> Bool {
        guard path.hasPrefix("/"), !path.hasPrefix("//"), path.count < 600 else { return false }
        return !path.unicodeScalars.contains { $0.value < 0x20 || $0 == "\\" }
    }
}

/// The practice reports this Mac has shown, newest first (ids and catalogue titles only; the report is read from the server).
struct WMacResult: Codable, Hashable, Identifiable {
    var id: String
    var titleAr: String
    var titleEn: String
    /// Mean of the assessed competencies, nil when none was assessed.
    var average: Int?
    var assessed: Int
    var savedAt: Date

    func title(arabic: Bool) -> String { arabic ? titleAr : (titleEn.isEmpty ? titleAr : titleEn) }
}

enum WMacResults {
    static let cap = 200

    static func average(_ items: [WCompetencyScore]) -> Int? {
        guard !items.isEmpty else { return nil }
        return Int((Double(items.reduce(0) { $0 + $1.pct }) / Double(items.count)).rounded())
    }

    static func entry(from report: WReport, at date: Date) -> WMacResult {
        WMacResult(id: report.runId, titleAr: report.scenarioTitleAr, titleEn: report.scenarioTitleEn,
                   average: average(report.competencyBreakdown), assessed: report.competencyBreakdown.count, savedAt: date)
    }

    /// Adds or refreshes one run; a run seen again keeps the date it was first seen.
    static func record(_ list: [WMacResult], _ new: WMacResult) -> [WMacResult] {
        var out = list
        if let i = out.firstIndex(where: { $0.id == new.id }) {
            var kept = new; kept.savedAt = out[i].savedAt; out[i] = kept
        } else { out.append(new) }
        out.sort { $0.savedAt > $1.savedAt }
        return Array(out.prefix(cap))
    }

    /// «وجاهة - تقرير - <title> - 2026-12-09.pdf»: Latin digits, no characters Finder refuses.
    static func pdfFileName(title: String, date: Date, arabic: Bool) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = .current; f.dateFormat = "yyyy-MM-dd"
        let clean = title.components(separatedBy: CharacterSet(charactersIn: "/:\\?%*|\"<>\n\r\t")).joined(separator: " ")
            .trimmingCharacters(in: .whitespaces)
        let head = arabic ? "وجاهة - تقرير" : "WIJAHA - Report"
        let body = clean.isEmpty ? head : head + " - " + String(clean.prefix(80))
        return body + " - " + f.string(from: date) + ".pdf"
    }
}
