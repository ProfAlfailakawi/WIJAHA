import XCTest
@testable import WijahaLogic

final class WijahaBriefingTests: XCTestCase {
    func testBriefingKeepsOnlyACountNeverATitle() throws {
        let b = try XCTUnwrap(WijahaBriefing.make(account: "u1", arabic: true, count: 9))
        XCTAssertEqual(b.count, 3, "at most three")
        XCTAssertEqual(b.destination, "projects")
        let json = String(decoding: try JSONEncoder().encode(b), as: UTF8.self)
        XCTAssertFalse(json.contains("recent"), "no titles are stored")
        for forbidden in ["token", "cookie", "password", "@", "intent"] { XCTAssertFalse(json.lowercased().contains(forbidden), forbidden) }
    }

    func testNoAccountNoReadingAndEmptyListOpensTools() throws {
        XCTAssertNil(WijahaBriefing.make(account: nil, arabic: true, count: 1))
        XCTAssertNil(WijahaBriefing.make(account: "", arabic: true, count: 1))
        XCTAssertEqual(try XCTUnwrap(WijahaBriefing.make(account: "u", arabic: false, count: 0)).destination, "tools")
    }

    func testRoundTripsThroughJSON() throws {
        let b = try XCTUnwrap(WijahaBriefing.make(account: "u1", arabic: false, count: 2, now: Date(timeIntervalSince1970: 1_800_000_000)))
        let e = JSONEncoder(); e.dateEncodingStrategy = .secondsSince1970
        let d = JSONDecoder(); d.dateDecodingStrategy = .secondsSince1970
        XCTAssertEqual(try d.decode(WijahaBriefing.self, from: e.encode(b)), b)
    }

    func testAnOlderReadingWithTitlesDecodesWithoutThem() throws {
        let old = #"{"account":"u1","updatedAt":1800000000,"arabic":true,"recent":["حفل وفد رسمي"],"destination":"projects"}"#
        let d = JSONDecoder(); d.dateDecodingStrategy = .secondsSince1970
        let b = try d.decode(WijahaBriefing.self, from: Data(old.utf8))
        XCTAssertEqual(b.count, 0)
        let e = JSONEncoder(); e.dateEncodingStrategy = .secondsSince1970
        XCTAssertFalse(String(decoding: try e.encode(b), as: UTF8.self).contains("حفل"))
    }

    func testLinksNameOnlyKnownDestinationsAndLeaveSignInAlone() {
        XCTAssertEqual(WijahaLink.destination(from: URL(string: "wijaha://open/projects")!), "projects")
        XCTAssertNil(WijahaLink.destination(from: URL(string: "wijaha://open/admin")!))
        XCTAssertNil(WijahaLink.destination(from: URL(string: "wijaha://auth?code=1")!), "sign-in links belong to Capacitor")
        XCTAssertNil(WijahaLink.destination(from: URL(string: "https://open/projects")!))
    }

    func testProjectRouteAcceptsOnlyServerShapedIDs() {
        XCTAssertEqual(WijahaLink.projectRoute("abc_12-X"), "/projects/abc_12-X")
        XCTAssertNil(WijahaLink.projectRoute("../admin"))
        XCTAssertNil(WijahaLink.projectRoute("a/b"))
        XCTAssertNil(WijahaLink.projectRoute(""))
        XCTAssertNil(WijahaLink.projectRoute(String(repeating: "a", count: 65)))
    }
}
