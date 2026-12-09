import XCTest
@testable import WijahaLogic

/// The practice widget, «ابدأ تدريباً» and the Siri / Spotlight routes (WijahaPractice.swift, WPageRequest, WProjects.merge).
final class WijahaPracticeTests: XCTestCase {
    private let cal: Calendar = WijahaPracticeRules.calendar(TimeZone(identifier: "Asia/Kuwait")!)

    private func date(_ s: String, hour: Int = 12) -> Date {
        let p = s.split(separator: "-").map { Int($0)! }
        return cal.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: hour))!
    }

    private func scenario(_ id: String, level: Int, ar: String = "س", en: String = "S") -> WijahaPracticeCard.Scenario {
        .init(id: id, titleAr: ar + id, titleEn: en + id, level: level, minutes: 5 + level)
    }

    private func card(days: [String] = [], catalogue: [WijahaPracticeCard.Scenario] = []) -> WijahaPracticeCard {
        var c = WijahaPracticeCard.empty(account: "u1", arabic: true, now: date("2026-12-09"))
        c.days = days
        c.catalogue = catalogue
        return c
    }

    // MARK: Days and streak

    func testRecordKeepsEachDayOnceSortedAndShort() {
        var c = card()
        c = WijahaPracticeRules.record(c, finishedAt: date("2026-12-09", hour: 9), calendar: cal)
        c = WijahaPracticeRules.record(c, finishedAt: date("2026-12-09", hour: 22), calendar: cal)
        c = WijahaPracticeRules.record(c, finishedAt: date("2026-12-07"), calendar: cal)
        XCTAssertEqual(c.days, ["2026-12-07", "2026-12-09"])
        var long = card(days: (1...70).map { String(format: "2026-01-%02d", min($0, 31)) + "-\($0)" })
        long = WijahaPracticeRules.record(long, finishedAt: date("2026-12-09"), calendar: cal)
        XCTAssertEqual(long.days.count, WijahaPracticeCard.keepDays)
    }

    func testDayKeyUsesTheLocalDayNotUTC() {
        // 01:00 in Kuwait is still the previous day in UTC: the person's own day counts.
        XCTAssertEqual(WijahaPracticeRules.dayKey(date("2026-12-09", hour: 1), calendar: cal), "2026-12-09")
    }

    func testStreakCountsBackFromTodayOrYesterday() {
        let now = date("2026-12-09")
        XCTAssertEqual(WijahaPracticeRules.streak(nil, now: now, calendar: cal), 0)
        XCTAssertEqual(WijahaPracticeRules.streak(card(days: ["2026-12-07", "2026-12-08", "2026-12-09"]), now: now, calendar: cal), 3)
        // Today is still open: yesterday's streak is alive.
        XCTAssertEqual(WijahaPracticeRules.streak(card(days: ["2026-12-07", "2026-12-08"]), now: now, calendar: cal), 2)
        // A whole day missed: the streak is gone.
        XCTAssertEqual(WijahaPracticeRules.streak(card(days: ["2026-12-06", "2026-12-07"]), now: now, calendar: cal), 0)
        // A gap breaks the run.
        XCTAssertEqual(WijahaPracticeRules.streak(card(days: ["2026-12-05", "2026-12-07", "2026-12-08", "2026-12-09"]), now: now, calendar: cal), 3)
        // Across a month end.
        XCTAssertEqual(WijahaPracticeRules.streak(card(days: ["2026-11-30", "2026-12-01"]), now: date("2026-12-01"), calendar: cal), 2)
    }

    func testPracticedTodayAndWeek() {
        let c = card(days: ["2026-12-03", "2026-12-08", "2026-12-09"])
        let now = date("2026-12-09")
        XCTAssertTrue(WijahaPracticeRules.practicedToday(c, now: now, calendar: cal))
        XCTAssertFalse(WijahaPracticeRules.practicedToday(c, now: date("2026-12-10"), calendar: cal))
        XCTAssertEqual(WijahaPracticeRules.week(c, now: now, calendar: cal), [true, false, false, false, false, true, true])
        XCTAssertEqual(WijahaPracticeRules.week(nil, now: now, calendar: cal), Array(repeating: false, count: 7))
    }

    // MARK: Suggestions

    func testSuggestionsPutTheRecommendationFirstThenGentlestLevels() {
        var c = card(catalogue: [scenario("a", level: 3), scenario("b", level: 1), scenario("c", level: 2), scenario("d", level: 1)])
        XCTAssertEqual(WijahaPracticeRules.suggestions(c).map(\.id), ["b", "d", "c", "a"])
        c = WijahaPracticeRules.recommend(c, scenarioId: "a")
        XCTAssertEqual(WijahaPracticeRules.suggestions(c).map(\.id), ["a", "b", "d", "c"])
        XCTAssertEqual(WijahaPracticeRules.next(c)?.id, "a")
        // An id the catalogue does not know is not adopted.
        XCTAssertEqual(WijahaPracticeRules.recommend(c, scenarioId: "zzz").recommendedId, "a")
        XCTAssertEqual(WijahaPracticeRules.recommend(c, scenarioId: nil), c)
    }

    func testSuggestionsAreCappedAndShuffleGoesRound() {
        let many = (1...10).map { scenario("s\($0)", level: 1) }
        var c = card(catalogue: many)
        XCTAssertEqual(WijahaPracticeRules.suggestions(c).count, WijahaPracticeCard.maxSuggestions)
        var seen: [String] = []
        for _ in 0..<WijahaPracticeCard.maxSuggestions { seen.append(WijahaPracticeRules.next(c)!.id); c = WijahaPracticeRules.shuffled(c) }
        XCTAssertEqual(Set(seen).count, WijahaPracticeCard.maxSuggestions)
        XCTAssertEqual(WijahaPracticeRules.next(c)?.id, seen.first, "back to the first one")
        XCTAssertNil(WijahaPracticeRules.next(card()))
        XCTAssertEqual(WijahaPracticeRules.shuffled(card()).pick, 0)
    }

    func testAdoptingANewCatalogueKeepsThePickWhenItStillExists() {
        var c = card(catalogue: [scenario("a", level: 1), scenario("b", level: 1), scenario("c", level: 1)])
        c = WijahaPracticeRules.shuffled(c)  // b
        XCTAssertEqual(WijahaPracticeRules.next(c)?.id, "b")
        let kept = WijahaPracticeRules.adopt(c, catalogue: [scenario("x", level: 1), scenario("b", level: 1)], arabic: false)
        XCTAssertEqual(WijahaPracticeRules.next(kept)?.id, "b")
        XCTAssertFalse(kept.arabic)
        let reset = WijahaPracticeRules.adopt(c, catalogue: [scenario("x", level: 1)], arabic: true)
        XCTAssertEqual(WijahaPracticeRules.next(reset)?.id, "x")
    }

    func testCatalogueDropsUnsafeAndDuplicateIdsAndRecommendationGoesWithIt() {
        var c = card(catalogue: [scenario("a", level: 1)])
        c = WijahaPracticeRules.recommend(c, scenarioId: "a")
        let list = [scenario("a b", level: 1), scenario("../x", level: 1), scenario("ok_1", level: 1), scenario("ok_1", level: 2)]
        let next = WijahaPracticeRules.adopt(c, catalogue: list, arabic: true)
        XCTAssertEqual(next.catalogue.map(\.id), ["ok_1"])
        XCTAssertNil(next.recommendedId)
    }

    func testMatchingSearchesBothLanguages() {
        let c = card(catalogue: [.init(id: "a", titleAr: "استقبال وفد", titleEn: "Receiving a delegation", level: 1, minutes: 5),
                                 .init(id: "b", titleAr: "مأدبة عشاء", titleEn: "Formal dinner", level: 2, minutes: 7)])
        XCTAssertEqual(WijahaPracticeRules.matching(c, "وفد").map(\.id), ["a"])
        XCTAssertEqual(WijahaPracticeRules.matching(c, "DINNER").map(\.id), ["b"])
        XCTAssertEqual(WijahaPracticeRules.matching(c, "  ").count, 2)
        XCTAssertTrue(WijahaPracticeRules.matching(nil, "x").isEmpty)
    }

    // MARK: Privacy of what the widget reads

    func testCardHoldsNoAnswersScoresOrProjects() throws {
        let c = WijahaPracticeRules.record(card(catalogue: [scenario("a", level: 1)]), finishedAt: date("2026-12-09"), calendar: cal)
        let json = String(decoding: try JSONEncoder().encode(c), as: UTF8.self).lowercased()
        for forbidden in ["answer", "score", "feedback", "project", "token", "cookie", "@"] { XCTAssertFalse(json.contains(forbidden), forbidden) }
    }

    // MARK: Links

    func testPracticeLinksRoundTripAndRefuseUnsafeIds() throws {
        let url = WijahaLink.practiceURL(scenarioId: "sc_12-a")
        XCTAssertEqual(url.absoluteString, "wijaha://open/practice?scenario=sc_12-a")
        XCTAssertEqual(WijahaLink.destination(from: url), "practice")
        XCTAssertEqual(WijahaLink.scenario(from: url), "sc_12-a")
        XCTAssertEqual(WijahaLink.practiceURL(scenarioId: "a/b").absoluteString, "wijaha://open/practice")
        XCTAssertEqual(WijahaLink.practiceURL(scenarioId: nil).absoluteString, "wijaha://open/practice")
        XCTAssertNil(WijahaLink.scenario(from: try XCTUnwrap(URL(string: "wijaha://open/practice"))))
        XCTAssertNil(WijahaLink.scenario(from: try XCTUnwrap(URL(string: "wijaha://open/projects?scenario=a"))))
        XCTAssertNil(WijahaLink.scenario(from: try XCTUnwrap(URL(string: "wijaha://open/practice?scenario=%2E%2E%2Fx"))))
        XCTAssertNil(WijahaLink.scenario(from: try XCTUnwrap(URL(string: "https://open/practice?scenario=a"))))
    }

    // MARK: Siri and Shortcuts routes

    func testEveryToolKeyIsATileOfTheToolsScreen() {
        XCTAssertEqual(Set(WijahaToolKey.allCases.map(\.path)), Set(WTools.all.map(\.path)))
        XCTAssertEqual(WijahaToolKey.allCases.count, 13)
        XCTAssertEqual(WijahaToolKey.voice.path, "/voice")
        XCTAssertEqual(WijahaToolKey.photoCheck.path, "/photo-check")
    }

    func testPageRequestsNeverSubmitAndPrefillOnlyTheHomeBox() {
        XCTAssertEqual(WPageRequest.tool("/voice"), WPageRequest(root: "/tools", path: "/voice", draft: nil))
        XCTAssertNil(WPageRequest.tool("/admin"), "only the Tools screen's own tiles")
        XCTAssertEqual(WPageRequest.prefill("  عشاء لوفد ياباني  "), WPageRequest(root: "/", path: nil, draft: "عشاء لوفد ياباني"))
        XCTAssertEqual(WPageRequest.prefill(nil)?.draft, "", "blank just opens the box")
        XCTAssertEqual(WPageRequest.prefill("   ")?.draft, "")
        XCTAssertNil(WPageRequest.prefill(String(repeating: "a", count: 2001)))
        XCTAssertNil(WPageRequest.prefill("x")?.path, "a prefill never navigates to a result")
    }

    /// Web-first: home and tools have no native host, so Siri's tool and the ask box go straight to the page.
    func testWebFirstRootsDeliverToThePageAndPracticeToItsHost() {
        XCTAssertEqual(WRoute.phoneNativeRoots, ["/practice"])
        XCTAssertEqual(WPageRequest.tool("/voice")?.delivery(), .page(path: "/voice", draft: nil))
        XCTAssertEqual(WPageRequest.prefill("عشاء")?.delivery(), .page(path: nil, draft: "عشاء"))
        XCTAssertEqual(WPageRequest.prefill(nil)?.delivery(), .page(path: nil, draft: ""), "the Control Center box opens empty")
        XCTAssertEqual(WPageRequest(root: "/practice", path: nil, draft: nil).delivery(), .host)
        XCTAssertEqual(WPageRequest(root: "/", path: nil, draft: "x").delivery(nativeRoots: ["/"]), .host, "a native home would take it itself")
    }

    // MARK: The widget's own pick

    func testWidgetPickIsSeparateAndBelongsToTheSamePerson() throws {
        let c = card(days: ["2026-12-09"], catalogue: [scenario("a", level: 1), scenario("b", level: 1), scenario("c", level: 1)])
        let p1 = WijahaPracticeRules.nextPick(card: c, current: nil)
        XCTAssertEqual(p1, WijahaPracticePick(account: "u1", pick: 1))
        XCTAssertEqual(WijahaPracticeRules.next(WijahaPracticeRules.applying(p1, to: c))?.id, "b")
        let p2 = WijahaPracticeRules.nextPick(card: c, current: p1)
        XCTAssertEqual(WijahaPracticeRules.next(WijahaPracticeRules.applying(p2, to: c))?.id, "c")
        // The card's days are never part of what the widget writes.
        XCTAssertEqual(WijahaPracticeRules.applying(p2, to: c)?.days, c.days)
        // Another person's pick is ignored.
        XCTAssertEqual(WijahaPracticeRules.applying(WijahaPracticePick(account: "other", pick: 2), to: c)?.pick, 0)
        XCTAssertNil(WijahaPracticeRules.applying(p1, to: nil))
    }

    func testPickIsDroppedOnlyWhenSuggestionsChange() {
        let c = card(catalogue: [scenario("a", level: 1), scenario("b", level: 1)])
        XCTAssertTrue(WijahaPracticeRules.invalidatesPick(old: nil, new: c))
        XCTAssertFalse(WijahaPracticeRules.invalidatesPick(old: c, new: WijahaPracticeRules.record(c, finishedAt: date("2026-12-09"), calendar: cal)))
        XCTAssertTrue(WijahaPracticeRules.invalidatesPick(old: c, new: WijahaPracticeRules.recommend(c, scenarioId: "b")))
        XCTAssertTrue(WijahaPracticeRules.invalidatesPick(old: c, new: WijahaPracticeRules.adopt(c, catalogue: [scenario("x", level: 1)], arabic: true)))
        var other = c; other.account = "u2"
        XCTAssertTrue(WijahaPracticeRules.invalidatesPick(old: c, new: other))
    }

    func testProjectsForSiriAreMergedOnceWithTitlesAndSafeIds() {
        let cached = [WProject(id: "p1", title: "خطة الوفد"), WProject(id: "p2", title: "  "), WProject(id: "bad id", title: "x")]
        let recent = [WProject(id: "p1", title: "خطة الوفد"), WProject(id: "p3", title: "Dinner")]
        XCTAssertEqual(WProjects.merge(cached: cached, recent: recent).map(\.id), ["p1", "p3"])
        XCTAssertTrue(WProjects.merge(cached: [], recent: []).isEmpty)
    }
}
