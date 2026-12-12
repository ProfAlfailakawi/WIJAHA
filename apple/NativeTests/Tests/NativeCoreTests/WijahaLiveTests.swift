import XCTest
@testable import WijahaLogic

/// The simulation Live Activity: what it carries and how it moves.
final class WijahaLiveTests: XCTestCase {
    private let t0 = Date(timeIntervalSince1970: 1_800_000_000)

    func testStepAndPercentFollowThePage() {
        let s = WijahaLiveRules.playing(position: 2, total: 4, startedAt: t0, arabic: true)
        XCTAssertEqual(s.phase, .playing); XCTAssertEqual(s.percent, 50)
        XCTAssertEqual(WijahaLiveRules.playing(position: 1, total: 6, startedAt: t0, arabic: false).percent, 17)
    }

    func testPositionIsClampedAndAnEmptyScenarioStaysSane() {
        let high = WijahaLiveRules.playing(position: 99, total: 3, startedAt: t0, arabic: true)
        XCTAssertEqual(high.position, 3); XCTAssertEqual(high.percent, 100)
        let low = WijahaLiveRules.playing(position: 0, total: 3, startedAt: t0, arabic: true)
        XCTAssertEqual(low.position, 1)
        let none = WijahaLiveRules.playing(position: 1, total: 0, startedAt: t0, arabic: true)
        XCTAssertEqual(none.total, 1, "never a division by zero or a «1 of 0»")
    }

    func testFinishingMarksEverythingDone() {
        let f = WijahaLiveRules.finished(from: WijahaLiveRules.playing(position: 2, total: 5, startedAt: t0, arabic: false))
        XCTAssertEqual(f.phase, .finished); XCTAssertEqual(f.position, 5); XCTAssertEqual(f.percent, 100)
        XCTAssertEqual(f.startedAt, t0)
    }

    func testTheStateRoundTripsAndCarriesNoAnswerText() throws {
        let s = WijahaLiveRules.playing(position: 2, total: 4, startedAt: t0, arabic: true)
        let data = try JSONEncoder().encode(s)
        XCTAssertEqual(try JSONDecoder().decode(WijahaLiveState.self, from: data), s)
        let keys = Set(try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any]).keys)
        XCTAssertEqual(keys, ["phase", "position", "total", "startedAt", "arabic"])
        XCTAssertGreaterThan(WijahaLiveRules.staleAfter, 0)
    }

    func testMenuBarShowsARunUntilItGoesStale() {
        let t0 = Date(timeIntervalSince1970: 1_800_000_000)
        let playing = WijahaLiveRules.playing(position: 2, total: 5, startedAt: t0, arabic: true)
        XCTAssertTrue(WijahaLiveRules.stillShows(playing, touchedAt: t0, now: t0.addingTimeInterval(29 * 60)))
        XCTAssertFalse(WijahaLiveRules.stillShows(playing, touchedAt: t0, now: t0.addingTimeInterval(31 * 60)))
        let done = WijahaLiveRules.finished(from: playing)
        XCTAssertTrue(WijahaLiveRules.stillShows(done, touchedAt: t0, now: t0.addingTimeInterval(9 * 60)))
        XCTAssertFalse(WijahaLiveRules.stillShows(done, touchedAt: t0, now: t0.addingTimeInterval(11 * 60)))
    }

    // MARK: What the server is told

    func testTheRegistrationIsFlatStringsAndCarriesNoPersonOrTitle() {
        let s = WijahaLiveRules.playing(position: 3, total: 7, startedAt: Date(timeIntervalSince1970: 1_800_000_000.4), arabic: true)
        let body = WijahaLiveWire.registration(activityID: "A1B2C3D4-0000-4000-8000-000000000001", token: "abababababababababababababababab", state: s)
        XCTAssertEqual(body, [
            "activityId": "A1B2C3D4-0000-4000-8000-000000000001", "token": "abababababababababababababababab",
            "position": "3", "total": "7", "startedAtMs": "1800000000400", "arabic": "1",
        ])
        XCTAssertEqual(WijahaLiveWire.registration(activityID: "x", token: "y", state: WijahaLiveRules.playing(position: 1, total: 2, startedAt: t0, arabic: false))["arabic"], "0")
    }

    func testTheServerEndsACardOnlyAfterTheAppMarkedItStale() {
        XCTAssertGreaterThan(WijahaLiveRules.serverEndsAfter, WijahaLiveRules.staleAfter)
        XCTAssertEqual(WijahaLiveRules.serverEndsAfter, 45 * 60, "mirrors LIVE_ABANDON_AFTER_MS in src/server/live/liveCard.ts")
    }

    func testRelevanceFavoursARunInProgressOverAFinishedOne() {
        let playing = WijahaLiveRules.playing(position: 1, total: 3, startedAt: t0, arabic: true)
        XCTAssertGreaterThan(WijahaLiveRules.relevance(playing), WijahaLiveRules.relevance(WijahaLiveRules.finished(from: playing)))
    }

    // MARK: Words

    func testTheSentenceCoversTheStateInBothLanguagesWithoutTheTitleOrAnyScore() {
        let ar = WijahaLiveRules.playing(position: 3, total: 7, startedAt: t0, arabic: true)
        XCTAssertEqual(WijahaLiveWords.spoken(ar, stale: false), "وجاهة، محاكاة جارية، الموقف 3 من 7")
        let en = WijahaLiveRules.playing(position: 3, total: 7, startedAt: t0, arabic: false)
        XCTAssertEqual(WijahaLiveWords.spoken(en, stale: false), "WIJAHA. Simulation in progress. Situation 3 of 7")
        XCTAssertTrue(WijahaLiveWords.spoken(en, stale: true).contains("paused"))
        XCTAssertTrue(WijahaLiveWords.spoken(ar, stale: true).contains("متوقفة"))
        XCTAssertEqual(WijahaLiveWords.spoken(WijahaLiveRules.finished(from: ar), stale: false), "وجاهة، اكتملت المحاكاة، تقرير الأداء جاهز")
        for text in [WijahaLiveWords.spoken(ar, stale: false), WijahaLiveWords.spoken(WijahaLiveRules.finished(from: ar), stale: false)] {
            XCTAssertFalse(text.contains("%"), "no score or percentage is ever read out")
        }
    }

    func testAStaleCardIsNeverPresentedAsLive() {
        let s = WijahaLiveRules.playing(position: 2, total: 5, startedAt: t0, arabic: false)
        XCTAssertNotEqual(WijahaLiveWords.label(s, stale: true), WijahaLiveWords.label(s, stale: false))
        XCTAssertEqual(WijahaLiveWords.label(WijahaLiveRules.finished(from: s), stale: true), WijahaLiveWords.label(WijahaLiveRules.finished(from: s), stale: false),
                       "a finished card has nothing left to go stale")
    }

    // MARK: Links

    func testTheReportLinkRoundTripsAndRefusesAnythingThatIsNotAnId() throws {
        let url = WijahaLink.reportURL(runId: "run_01-AB")
        XCTAssertEqual(url.absoluteString, "wijaha://open/practice?report=run_01-AB")
        XCTAssertEqual(WijahaLink.report(from: url), "run_01-AB")
        XCTAssertEqual(WijahaLink.reportURL(runId: "../../x").absoluteString, "wijaha://open/practice")
        XCTAssertNil(WijahaLink.report(from: try XCTUnwrap(URL(string: "wijaha://open/practice?report=a/b"))))
        XCTAssertNil(WijahaLink.report(from: try XCTUnwrap(URL(string: "wijaha://open/home?report=abc"))))
        XCTAssertNil(WijahaLink.scenario(from: url), "a report link does not start a scenario")
    }
}

// MARK: - Which run owns the card

final class WijahaLiveRunGuardTests: XCTestCase {
    func testAClosingScreenOfAnEarlierRunCannotEndTheNextRunsCard() {
        var g = WijahaLiveRunGuard()
        g.begin("A")
        XCTAssertTrue(g.finish("A"))
        g.begin("B")
        XCTAssertFalse(g.leave("A"), "the screen of run A closing after B began changes nothing")
        XCTAssertTrue(g.owns("B")); XCTAssertTrue(g.canUpdate("B"))
        XCTAssertTrue(g.leave("B"))
        XCTAssertFalse(g.owns("B"), "once left, a late begin-task for B finds it no longer owns the card")
    }

    func testAFinishedRunKeepsItsReportCardWhenItsScreenCloses() {
        var g = WijahaLiveRunGuard()
        g.begin("A")
        XCTAssertTrue(g.finish("A"))
        XCTAssertFalse(g.finish("A"), "finishing twice is one finish")
        XCTAssertFalse(g.leave("A"), "«report ready» keeps its few minutes")
        XCTAssertFalse(g.canUpdate("A"), "a finished run does not move again")
    }

    func testOnlyTheCurrentRunMovesTheCard() {
        var g = WijahaLiveRunGuard()
        XCTAssertFalse(g.canUpdate(nil)); XCTAssertFalse(g.leave(nil)); XCTAssertFalse(g.finish(nil))
        g.begin("A"); g.begin("B")
        XCTAssertFalse(g.canUpdate("A")); XCTAssertFalse(g.finish("A")); XCTAssertTrue(g.canUpdate("B"))
    }

    func testResetDropsEveryRun() {
        var g = WijahaLiveRunGuard()
        g.begin("A"); g.reset()
        XCTAssertFalse(g.owns("A")); XCTAssertFalse(g.canUpdate("A"))
        XCTAssertEqual(g, WijahaLiveRunGuard())
    }
}
