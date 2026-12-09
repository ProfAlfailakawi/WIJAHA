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
}
