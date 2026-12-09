import XCTest
import CryptoKit
@testable import WijahaLogic

final class WMacLogicTests: XCTestCase {
    private let base = URL(string: "https://wijaha.web.app")!

    // MARK: Sign-in handoff

    func testVerifierAndChallengeMatchTheServerRules() {
        let v = WMacAuthLogic.verifier(from: Array(repeating: 7, count: 32))
        XCTAssertEqual(v.count, 43)
        XCTAssertTrue(WMacAuthLogic.isToken(v))
        let c = WMacAuthLogic.challenge(for: v)
        XCTAssertEqual(c.count, 43)
        // The server compares sha256(verifier) as base64url.
        let expected = Data(SHA256.hash(data: Data(v.utf8))).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
        XCTAssertEqual(c, expected)
        XCTAssertNotEqual(WMacAuthLogic.newVerifier(), WMacAuthLogic.newVerifier())
    }

    func testKnownChallengeVector() {
        // RFC 7636 appendix B.
        XCTAssertEqual(WMacAuthLogic.challenge(for: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    }

    func testStartURL() {
        let c = WMacAuthLogic.challenge(for: WMacAuthLogic.newVerifier())
        XCTAssertEqual(WMacAuthLogic.startURL(base: base, challenge: c)?.absoluteString, "https://wijaha.web.app/auth/native?challenge=" + c)
        XCTAssertNil(WMacAuthLogic.startURL(base: base, challenge: "short"))
    }

    func testCallbackCodeIsTakenOnlyFromTheAppScheme() {
        let code = String(repeating: "a", count: 43)
        XCTAssertEqual(WMacAuthLogic.code(fromCallback: URL(string: "wijaha://auth?code=\(code)")), code)
        XCTAssertNil(WMacAuthLogic.code(fromCallback: URL(string: "https://auth?code=\(code)")))
        XCTAssertNil(WMacAuthLogic.code(fromCallback: URL(string: "wijaha://other?code=\(code)")))
        XCTAssertNil(WMacAuthLogic.code(fromCallback: URL(string: "wijaha://auth?code=abc")))
        XCTAssertNil(WMacAuthLogic.code(fromCallback: URL(string: "wijaha://auth?code=" + String(repeating: "a", count: 42) + "%2F")))
        XCTAssertNil(WMacAuthLogic.code(fromCallback: nil))
    }

    func testExchangeURL() {
        let code = String(repeating: "b", count: 43), v = String(repeating: "c", count: 43)
        XCTAssertEqual(WMacAuthLogic.exchangeURL(base: base, code: code, verifier: v)?.absoluteString,
                       "https://wijaha.web.app/api/auth/native-exchange?code=\(code)&verifier=\(v)")
        XCTAssertNil(WMacAuthLogic.exchangeURL(base: base, code: "x", verifier: v))
        XCTAssertNil(WMacAuthLogic.exchangeURL(base: base, code: code, verifier: "a&b"))
    }

    func testGoogleSignInPopupDetection() {
        XCTAssertTrue(WMacAuthLogic.isGoogleSignInPopup(URL(string: "https://accounts.google.com/o/oauth2/auth?x=1")))
        XCTAssertTrue(WMacAuthLogic.isGoogleSignInPopup(URL(string: "https://wijaha.firebaseapp.com/__/auth/handler?apiKey=1")))
        XCTAssertFalse(WMacAuthLogic.isGoogleSignInPopup(URL(string: "https://wijaha.firebaseapp.com/projects")))
        XCTAssertFalse(WMacAuthLogic.isGoogleSignInPopup(URL(string: "https://example.com/__/auth/handler")))
        XCTAssertFalse(WMacAuthLogic.isGoogleSignInPopup(nil))
    }

    // MARK: Navigation

    func testMainFrameAllowlistIsNarrow() {
        XCTAssertEqual(WMacNavPolicy.appHosts(base: base), ["wijaha.web.app", "wijaha.firebaseapp.com"])
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "https://wijaha.web.app/tools"), isMainFrame: true, base: base), .allow)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "https://WIJAHA.firebaseapp.com/"), isMainFrame: true, base: base), .allow)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "https://firestore.googleapis.com/x"), isMainFrame: true, base: base), .openExternally)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "https://evil.web.app/"), isMainFrame: true, base: base), .openExternally)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "https://user:pw@wijaha.web.app/"), isMainFrame: true, base: base), .cancel)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "http://wijaha.web.app/"), isMainFrame: true, base: base), .cancel)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "mailto:a@b.c"), isMainFrame: true, base: base), .openExternally)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "javascript:alert(1)"), isMainFrame: true, base: base), .cancel)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "data:text/html,x"), isMainFrame: true, base: base), .cancel)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "about:blank"), isMainFrame: true, base: base), .allow)
    }

    func testSubframesAreNotHeldToTheMainFrameList() {
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "https://www.youtube-nocookie.com/embed/x"), isMainFrame: false, base: base), .allow)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "http://insecure.example/"), isMainFrame: false, base: base), .cancel)
        XCTAssertEqual(WMacNavPolicy.decide(url: URL(string: "blob:https://wijaha.web.app/1"), isMainFrame: false, base: base), .allow)
    }

    func testMicrophoneOnlyForTheAppsOwnPages() {
        XCTAssertTrue(WMacNavPolicy.mayCapture(originHost: "wijaha.web.app", base: base))
        XCTAssertFalse(WMacNavPolicy.mayCapture(originHost: "www.youtube.com", base: base))
    }

    func testSafePaths() {
        XCTAssertTrue(WMacNavPolicy.isSafePath("/voice"))
        XCTAssertTrue(WMacNavPolicy.isSafePath("/request/s1?trigger=gap"))
        XCTAssertFalse(WMacNavPolicy.isSafePath("//evil.example"))
        XCTAssertFalse(WMacNavPolicy.isSafePath("https://evil.example"))
        XCTAssertFalse(WMacNavPolicy.isSafePath("/a\nb"))
    }

    // MARK: Results

    private func report(_ id: String, pcts: [Int]) -> WReport {
        WReport(runId: id, scenarioTitleAr: "استقبال وفد", scenarioTitleEn: "Receiving a delegation",
                competencyBreakdown: pcts.enumerated().map { WCompetencyScore(competency: "C\($0.offset + 1)", score: 1, maxScore: 1, pct: $0.element) },
                strengths: [], gaps: [], explanations: [])
    }

    func testAverageOfAssessedCompetenciesOnly() {
        XCTAssertEqual(WMacResults.average(report("r", pcts: [50, 75, 100]).competencyBreakdown), 75)
        XCTAssertNil(WMacResults.average([]))
        let e = WMacResults.entry(from: report("r", pcts: []), at: Date())
        XCTAssertNil(e.average)
        XCTAssertEqual(e.assessed, 0)
    }

    func testRecordKeepsNewestFirstAndDoesNotDuplicate() {
        let t0 = Date(timeIntervalSince1970: 1_000), t1 = Date(timeIntervalSince1970: 2_000), t2 = Date(timeIntervalSince1970: 3_000)
        var list = WMacResults.record([], WMacResults.entry(from: report("a", pcts: [40]), at: t0))
        list = WMacResults.record(list, WMacResults.entry(from: report("b", pcts: [60]), at: t1))
        XCTAssertEqual(list.map(\.id), ["b", "a"])
        // Seeing «a» again updates it but keeps when it was first seen.
        list = WMacResults.record(list, WMacResults.entry(from: report("a", pcts: [90]), at: t2))
        XCTAssertEqual(list.map(\.id), ["b", "a"])
        XCTAssertEqual(list[1].average, 90)
        XCTAssertEqual(list[1].savedAt, t0)
    }

    func testRecordIsCapped() {
        var list: [WMacResult] = []
        for i in 0..<(WMacResults.cap + 5) {
            list = WMacResults.record(list, WMacResults.entry(from: report("r\(i)", pcts: [50]), at: Date(timeIntervalSince1970: Double(i))))
        }
        XCTAssertEqual(list.count, WMacResults.cap)
        XCTAssertEqual(list.first?.id, "r\(WMacResults.cap + 4)")
    }

    func testPDFFileName() {
        var c = DateComponents(); c.year = 2026; c.month = 12; c.day = 9; c.hour = 12
        let d = Calendar(identifier: .gregorian).date(from: c)!
        XCTAssertEqual(WMacResults.pdfFileName(title: "استقبال/وفد: رسمي", date: d, arabic: true), "وجاهة - تقرير - استقبال وفد  رسمي - 2026-12-09.pdf")
        XCTAssertEqual(WMacResults.pdfFileName(title: "", date: d, arabic: false), "WIJAHA - Report - 2026-12-09.pdf")
    }
}
