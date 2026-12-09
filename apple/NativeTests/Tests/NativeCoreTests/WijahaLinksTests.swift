import XCTest
@testable import WijahaLogic

/// Universal Links: only the site's own pages open in the app, never the API, sign-in or pricing.
final class WijahaLinksTests: XCTestCase {
    private let host = "wijaha.web.app"
    private func route(_ s: String) -> String? { WijahaLinks.route(URL(string: s), host: host)?.absoluteString }

    func testSitePagesOpen() {
        XCTAssertEqual(route("https://wijaha.web.app/"), "https://wijaha.web.app/")
        XCTAssertEqual(route("https://wijaha.web.app"), "https://wijaha.web.app/")
        XCTAssertEqual(route("https://wijaha.web.app/share/abc123"), "https://wijaha.web.app/share/abc123")
        XCTAssertEqual(route("https://wijaha.web.app/practice/state-visit"), "https://wijaha.web.app/practice/state-visit")
        XCTAssertEqual(route("https://WIJAHA.web.app/legal/terms"), "https://WIJAHA.web.app/legal/terms")
        XCTAssertEqual(route("https://wijaha.web.app/administration"), "https://wijaha.web.app/administration")
    }

    func testRouteQueryKeptSecretsDropped() {
        XCTAssertEqual(route("https://wijaha.web.app/r/live?q=%D8%B9%D8%B4%D8%A7%D8%A1&code=XYZ&token=t"),
                       "https://wijaha.web.app/r/live?q=%D8%B9%D8%B4%D8%A7%D8%A1")
        XCTAssertEqual(route("https://wijaha.web.app/learn?code=1"), "https://wijaha.web.app/learn")
    }

    func testBlockedPathsAndOtherHosts() {
        for s in ["https://wijaha.web.app/api/auth/me", "https://wijaha.web.app/auth/native?code=1",
                  "https://wijaha.web.app/__/auth/handler", "https://wijaha.web.app/admin",
                  "https://wijaha.web.app/admin/rules", "https://wijaha.web.app/pricing",
                  "https://wijaha.web.app/assets/index-abc.js", "http://wijaha.web.app/",
                  "https://evil.example/", "https://wijaha.web.app.evil.example/", "wijaha://open/home"] {
            XCTAssertNil(route(s), s)
        }
        XCTAssertNil(WijahaLinks.route(nil, host: host))
        XCTAssertNil(WijahaLinks.route(URL(string: "https://wijaha.web.app/"), host: ""))
    }
}
