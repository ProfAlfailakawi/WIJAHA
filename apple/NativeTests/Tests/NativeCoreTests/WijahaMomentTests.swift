import XCTest
@testable import WijahaLogic

final class WijahaMomentTests: XCTestCase {
    private func schedule(delay: Double = 0, t0: TimeInterval = 1_800_000_000) -> WijahaEventSchedule {
        // nine steps, the event itself (index 4) starts at t0
        let mins: [(Double, Double)] = [(-90, -60), (-60, -30), (-30, -10), (-10, 0), (0, 20), (20, 30), (30, 70), (70, 90), (90, 105)]
        return WijahaEventSchedule(templateId: "official-reception", steps: mins.map {
            .init(start: Date(timeIntervalSince1970: t0 + $0.0 * 60), end: Date(timeIntervalSince1970: t0 + $0.1 * 60))
        })
    }
    private let t0: TimeInterval = 1_800_000_000
    private func at(_ min: Double) -> Date { Date(timeIntervalSince1970: t0 + min * 60 + 17) }

    // MARK: schedule

    func testEvaluatePhases() {
        let s = schedule()
        XCTAssertEqual(s.evaluate(at: at(-130)).phase, .before)
        XCTAssertEqual(s.evaluate(at: at(-130)).index, 0)
        let run = s.evaluate(at: at(5))
        XCTAssertEqual(run.phase, .running)
        XCTAssertEqual(run.index, 4)
        XCTAssertEqual(run.target, Date(timeIntervalSince1970: t0 + 20 * 60))
        XCTAssertEqual(s.evaluate(at: at(200)).phase, .done)
        XCTAssertNil(s.evaluate(at: at(200)).target)
        XCTAssertNil(s.evaluate(at: at(200)).nextChange)
    }

    func testGapIsBetweenAndAimsAtNextStart() {
        var s = schedule()
        s.steps[5].start = s.steps[5].start.addingTimeInterval(6 * 60)
        s.steps[5].end = s.steps[5].end.addingTimeInterval(6 * 60)
        let ev = s.evaluate(at: Date(timeIntervalSince1970: t0 + 21 * 60))
        XCTAssertEqual(ev.phase, .between)
        XCTAssertEqual(ev.index, 5)
        XCTAssertEqual(ev.target, s.steps[5].start)
    }

    func testWireRoundTripAndRefusals() {
        let s = schedule()
        XCTAssertEqual(WijahaEventSchedule(templateId: s.templateId, wire: s.wire), s)
        XCTAssertNil(WijahaEventSchedule(templateId: "Bad Id", wire: s.wire))
        XCTAssertNil(WijahaEventSchedule(templateId: s.templateId, wire: "a-b"))
        XCTAssertNil(WijahaEventSchedule(templateId: s.templateId, wire: "1800000600-1800000000"), "ends before it starts")
        XCTAssertNil(WijahaEventSchedule(templateId: s.templateId, wire: "1800000000-1800030000"), "a step longer than six hours")
        XCTAssertFalse(schedule().canPin(at: Date(timeIntervalSince1970: t0 - 8 * 3600)))
        XCTAssertTrue(schedule().canPin(at: Date(timeIntervalSince1970: t0 - 3 * 3600)))
        XCTAssertFalse(schedule().canPin(at: at(200)))
    }

    // MARK: never 0:00, stale, linger

    func testStaleDateIsAfterTheBoundaryAndFinalStatesPromiseNothing() {
        let s = schedule()
        let st = WijahaMomentRules.state(for: s.evaluate(at: at(5)), delayMin: 0, emergency: false, others: 0, arabic: true)
        XCTAssertEqual(WijahaMomentRules.staleDate(st, now: at(5)), st.target!.addingTimeInterval(WijahaMomentRules.boundaryGrace))
        let done = WijahaMomentRules.state(for: s.evaluate(at: at(200)), delayMin: 0, emergency: false, others: 0, arabic: true)
        XCTAssertNil(WijahaMomentRules.staleDate(done, now: at(200)))
        XCTAssertTrue(done.isFinal)
        XCTAssertLessThanOrEqual(WijahaMomentRules.linger(.eventDay), LiveLifetimePolicy.maxLinger)
        XCTAssertLessThanOrEqual(WijahaMomentRules.linger(.plan), LiveLifetimePolicy.maxLinger)
    }

    func testStateClampsWhatItCarries() {
        let ev = schedule().evaluate(at: at(5))
        let st = WijahaMomentRules.state(for: ev, delayMin: 9999, emergency: true, others: 50, arabic: false)
        XCTAssertEqual(st.delayMin, 600)
        XCTAssertEqual(st.others, 9)
        XCTAssertTrue(st.emergency)
    }

    // MARK: priority, chip, hide (section 10 scenarios)

    func testOneCardAndTheChipWhenSeveralCompete() {
        let ev = WijahaMomentRules.candidate(kind: "eventday", runId: "run-a", final: false, endsAt: at(20))
        let practice = WijahaMomentRules.candidate(kind: "practice", runId: "p1", final: false, endsAt: at(30))
        let plan = WijahaMomentRules.candidate(kind: "plan", runId: "pl", final: false, endsAt: nil)
        let pick = LivePriorityEngine.pick([plan, practice, ev])
        XCTAssertEqual(pick.primary?.kind, "eventday")
        XCTAssertEqual(pick.othersCount, 2)
        XCTAssertEqual(pick.chip(english: true), "+2 more")
        XCTAssertNotNil(pick.chip(english: false))
        XCTAssertNil(LivePriorityEngine.pick([ev]).chip(english: true))
    }

    func testAFinishedCardLosesToOneThePersonIsWorkingIn() {
        let done = WijahaMomentRules.candidate(kind: "eventday", runId: "run-a", final: true, endsAt: nil)
        let quiz = WijahaMomentRules.candidate(kind: "quiz", runId: "q", final: false, endsAt: nil)
        XCTAssertEqual(LivePriorityEngine.pick([done, quiz]).primary?.kind, "quiz")
    }

    func testHiddenCardGivesWayToTheNextOne() {
        let ev = WijahaMomentRules.candidate(kind: "eventday", runId: "run-a", final: false, endsAt: at(20))
        let practice = WijahaMomentRules.candidate(kind: "practice", runId: "p1", final: false, endsAt: at(30))
        let pick = LivePriorityEngine.pick([ev, practice], allowing: { $0.kind != "eventday" })
        XCTAssertEqual(pick.primary?.kind, "practice")
    }

    func testOnlyTheEventDayMayMakeASound() {
        XCTAssertEqual(WijahaCardKinds.withAlert, ["eventday"])
        var settings = LiveCalmSettings()
        let noon = Date(timeIntervalSince1970: 1_800_000_000)
        var cal = Calendar(identifier: .gregorian); cal.timeZone = TimeZone(identifier: "UTC")!
        XCTAssertTrue(WijahaMomentRules.alertAllowed(at: noon, settings: settings, calendar: cal) || settings.quiet.isQuiet(at: noon, calendar: cal))
        settings.mutedAlerts.insert("eventday")
        XCTAssertFalse(WijahaMomentRules.alertAllowed(at: noon, settings: settings, calendar: cal))
    }

    // MARK: page message

    func testPageMessageAcceptsOnlyWhatFits() {
        let s = schedule()
        let titles = (0..<9).map { "Step \($0)" }
        let ok: [String: Any] = ["kind": "eventday", "op": "sync", "runId": "run-12345", "arabic": false, "templateId": s.templateId,
                                 "schedule": s.wire, "titles": titles, "delayMin": 10, "emergency": true]
        let m = WijahaMomentMessage.parse(ok)
        XCTAssertEqual(m?.delayMin, 10)
        XCTAssertEqual(m?.emergency, true)
        var wrongCount = ok; wrongCount["titles"] = Array(titles.dropLast())
        XCTAssertNil(WijahaMomentMessage.parse(wrongCount))
        var longTitle = ok; longTitle["titles"] = titles.dropLast() + [String(repeating: "x", count: 500)]
        XCTAssertNil(WijahaMomentMessage.parse(longTitle))
        var badRun = ok; badRun["runId"] = "../x"
        XCTAssertNil(WijahaMomentMessage.parse(badRun))
        XCTAssertNil(WijahaMomentMessage.parse(["kind": "eventday", "op": "end", "runId": "x"]), "run id too short")
        XCTAssertNotNil(WijahaMomentMessage.parse(["kind": "quiz", "op": "end", "runId": "quiz-1234"]))
        XCTAssertNil(WijahaMomentMessage.parse(["kind": "quiz", "op": "sync", "runId": "quiz-1234", "index": 5, "count": 5]))
        XCTAssertEqual(WijahaMomentMessage.parse(["kind": "quiz", "op": "sync", "runId": "quiz-1234", "index": 2, "count": 10])?.count, 10)
        XCTAssertNil(WijahaMomentMessage.parse(["kind": "plan", "op": "sync", "runId": "plan-1234", "titles": [], "index": 0]))
        XCTAssertNil(WijahaMomentMessage.parse("not a dict"))
    }

    // MARK: lock-screen strings (privacy review)

    func testEveryLockScreenStringIsFixedAndGeneric() {
        var all: [String] = []
        for ar in [true, false] {
            all += [WijahaMomentWords.brand(ar), WijahaMomentWords.open(ar), WijahaMomentWords.hide(ar), WijahaMomentWords.viewPlan(ar),
                    WijahaMomentWords.startsIn(ar), WijahaMomentWords.nextIn(ar), WijahaMomentWords.step(ar, 4, 9), WijahaMomentWords.delay(ar, 10),
                    WijahaMomentWords.delay(ar, -5), WijahaMomentWords.emergencyOpen(ar), WijahaMomentWords.emergencyShort(ar),
                    WijahaMomentWords.sheetDone(ar), WijahaMomentWords.eventDay(ar), WijahaMomentWords.old(ar), WijahaMomentWords.openToRefresh(ar),
                    WijahaMomentWords.planTitle(ar), WijahaMomentWords.planReady(ar), WijahaMomentWords.examTitle(ar), WijahaMomentWords.question(ar, 3, 10),
                    WijahaMomentWords.alertTitle(ar), WijahaMomentWords.alertBody(ar)]
        }
        XCTAssertTrue(all.allSatisfy { !$0.isEmpty && $0.count < 40 })
        let joined = all.joined(separator: "|").lowercased()
        for banned in ["score", "answer", "guest", "vip", "medical", "طبي", "price", "kwd", "درجة", "إجابة", "ضيف"] {
            XCTAssertFalse(joined.contains(banned), banned)
        }
    }

    // MARK: server contract

    func testServerContractDecodes() throws {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("wijaha-eventday-contract.json")
        let root = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let reg = try XCTUnwrap(root["registration"] as? [String: String])
        let schedule = try XCTUnwrap(WijahaEventSchedule(templateId: reg["templateId"]!, wire: reg["schedule"]!))
        // the app builds exactly the keys the server reads
        let built = WijahaMomentWire.eventDayRegistration(activityID: reg["activityId"]!, token: reg["token"]!, schedule: schedule, delayMin: 10,
                                                          emergency: true, arabic: true, others: 2, alertOk: true)
        XCTAssertEqual(built, reg)
        // every pushed state decodes into the app's type, and the app agrees with the server about what a moment is
        let cases = try XCTUnwrap(root["cases"] as? [[String: Any]])
        for c in cases {
            let ms = try XCTUnwrap(c["nowMs"] as? Double)
            let state = try XCTUnwrap(c["state"] as? [String: Any])
            let data = try JSONSerialization.data(withJSONObject: state)
            let dec = JSONDecoder(); dec.dateDecodingStrategy = .secondsSince1970
            // dates on the wire are seconds since 2001 (ActivityKit default); shift to compare
            let ref = JSONDecoder(); ref.dateDecodingStrategy = .deferredToDate
            let decoded = try ref.decode(WijahaMomentState.self, from: data)
            let ev = schedule.evaluate(at: Date(timeIntervalSince1970: ms / 1000))
            XCTAssertEqual(decoded.phase.rawValue, ev.phase.rawValue, c["label"] as? String ?? "")
            XCTAssertEqual(decoded.index, ev.index)
            XCTAssertEqual(decoded.count, ev.count)
            XCTAssertEqual(decoded.target, ev.target, c["label"] as? String ?? "")
            XCTAssertEqual(decoded.others, 2)
            XCTAssertEqual(decoded.delayMin, 10)
            let loud = (c["priority"] as? Int) == 10
            XCTAssertEqual(loud, c["hasAlert"] as? Bool)
        }
    }

    // MARK: section 10: two moments at once, in both orders; a changed run is a new card

    func testTwoSimultaneousMomentsGiveTheSameAnswerInBothOrders() {
        let ev = WijahaMomentRules.candidate(kind: "eventday", runId: "run-a", final: false, endsAt: at(20))
        let practice = WijahaMomentRules.candidate(kind: "practice", runId: "p1", final: false, endsAt: nil)
        for order in [[ev, practice], [practice, ev]] {
            let pick = LivePriorityEngine.pick(order)
            XCTAssertEqual(pick.primary?.kind, "eventday")
            XCTAssertEqual(pick.othersCount, 1)
            XCTAssertEqual(pick.chip(english: true), "+1 more")
        }
        // the practice card first, then the event day is pinned: the event day takes the Lock Screen; unpinned, the practice returns
        XCTAssertEqual(LivePriorityEngine.pick([practice]).primary?.kind, "practice")
        XCTAssertEqual(LivePriorityEngine.pick([practice, ev]).primary?.kind, "eventday")
        XCTAssertEqual(LivePriorityEngine.pick([practice]).chip(english: false), nil)
    }

    func testAnotherTemplateOrStartTimeIsANewCard() {
        XCTAssertFalse(WijahaMomentRules.needsNewCard(existingRunId: nil, run: "ev-a-1"))
        XCTAssertFalse(WijahaMomentRules.needsNewCard(existingRunId: "ev-a-1", run: "ev-a-1"))
        XCTAssertTrue(WijahaMomentRules.needsNewCard(existingRunId: "ev-a-1", run: "ev-a-2"), "time change")
        XCTAssertTrue(WijahaMomentRules.needsNewCard(existingRunId: "ev-a-1", run: "ev-b-1"), "template change")
    }

    func testStaleGraceIsShortAndTheEventDayHasALiveRoute() {
        XCTAssertEqual(WijahaMomentRules.boundaryGrace, 30)
        XCTAssertEqual(WijahaLink.routes["live"], "/live")
        XCTAssertEqual(WijahaLink.destination(from: WijahaLink.url("live")), "live")
    }

    func testFallbackPolicy() {
        var settings = LiveCalmSettings()
        XCTAssertEqual(WijahaMomentRules.fallback(cardVisible: true, alreadyNotified: false, alertOk: true, settings: settings), .liveCard)
        XCTAssertEqual(WijahaMomentRules.fallback(cardVisible: false, alreadyNotified: false, alertOk: true, settings: settings), .regularNotification(silent: false))
        XCTAssertEqual(WijahaMomentRules.fallback(cardVisible: false, alreadyNotified: true, alertOk: true, settings: settings), .nothing)
        XCTAssertEqual(WijahaMomentRules.fallback(cardVisible: false, alreadyNotified: false, alertOk: true, eventHidden: true, settings: settings), .nothing)
        settings.mutedAlerts.insert(WijahaCardKinds.eventDay)
        XCTAssertEqual(WijahaMomentRules.fallback(cardVisible: false, alreadyNotified: false, alertOk: false, settings: settings), .nothing)
        settings.mutedAlerts.remove(WijahaCardKinds.eventDay)
        settings.fallback.enabled = false
        XCTAssertEqual(WijahaMomentRules.fallback(cardVisible: false, alreadyNotified: false, alertOk: true, settings: settings), .nothing)
    }

    func testEventStartNotificationUsesOneSafeIdAndFixedCopy() {
        XCTAssertEqual(WijahaNotificationRules.eventStartID(for: "event-123"), "wijaha.eventday.event-123")
        XCTAssertNil(WijahaNotificationRules.eventStartID(for: "../private-record"))
        XCTAssertTrue(WijahaNotificationRules.isEventStartID("wijaha.eventday.event-123"))
        for arabic in [true, false] {
            XCTAssertEqual(WijahaMomentWords.alertTitle(arabic), arabic ? "وجاهة" : "WIJAHA")
            XCTAssertEqual(WijahaMomentWords.alertBody(arabic), arabic ? "حان موعد بدء الفعالية" : "It is time: the event starts now")
        }
    }

    func testReSyncOfTheSameRunIsNotFirstSight() {
        XCTAssertTrue(WijahaMomentRules.isFirstSight(previousRunId: nil, run: "ev-a-1"))
        XCTAssertFalse(WijahaMomentRules.isFirstSight(previousRunId: "ev-a-1", run: "ev-a-1"), "no second permission question, same card")
        XCTAssertTrue(WijahaMomentRules.isFirstSight(previousRunId: "ev-a-1", run: "ev-a-2"))
    }
}

// MARK: - Phase 10: season touch (Ramadan only), no celebration

final class WijahaSeasonTests: XCTestCase {
    private func day(_ y: Int, _ m: Int, _ d: Int) -> Date {
        var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "Asia/Kuwait")!
        return c.date(from: DateComponents(year: y, month: m, day: d, hour: 12))!
    }
    private let kw = TimeZone(identifier: "Asia/Kuwait")!

    func testRamadanShowsTheMoonOnlyOnItsDays() {
        let v = WijahaSeason.visual(now: day(2027, 2, 20), timeZone: kw)
        XCTAssertEqual(v?.symbol, "moon.stars.fill")
        XCTAssertNil(WijahaSeason.visual(now: day(2027, 2, 7), timeZone: kw))   // eve of 1 Ramadan 1448 (8 Feb 2027)
        XCTAssertNotNil(WijahaSeason.visual(now: day(2027, 2, 8), timeZone: kw))
        XCTAssertNil(WijahaSeason.visual(now: day(2027, 3, 9), timeZone: kw))   // after the 29 days
        XCTAssertNil(WijahaSeason.visual(now: day(2027, 6, 1), timeZone: kw))
    }

    func testSwitchOffStaleDimAndBigShowNothing() {
        let ramadan = day(2027, 2, 20)
        XCTAssertNil(WijahaSeason.visual(now: ramadan, enabled: false, timeZone: kw))
        XCTAssertNil(WijahaSeason.visual(now: ramadan, stale: true, timeZone: kw))
        XCTAssertNil(WijahaSeason.visual(now: ramadan, dim: true, timeZone: kw))
        XCTAssertNil(WijahaSeason.visual(now: ramadan, big: true, timeZone: kw))
        XCTAssertTrue(WijahaSeason.enabled)
    }

    func testNoExamOrCompetitionSeasonIsEverShown() {
        // WIJAHA injects no windows, so only Ramadan can ever answer; any other day is calm.
        for m in 1...12 {
            let v = WijahaSeason.visual(now: day(2028, m, 15), timeZone: kw)
            XCTAssertTrue(v == nil || v?.symbol == "moon.stars.fill")
        }
    }
    func testSpeechTimerAcceptsOnlyCatalogueSlots() {
        var body: [String: Any] = ["kind": "speech", "op": "sync", "runId": "speech-1234",
            "templateId": "conference", "slot": 5, "remaining": 900, "paused": true]
        let paused = WijahaMomentMessage.parse(body)
        XCTAssertEqual(paused?.count, 1200)
        XCTAssertEqual(paused?.index, 900)
        XCTAssertEqual(paused?.ready, true)
        body["slot"] = 3
        XCTAssertNil(WijahaMomentMessage.parse(body))
        body["slot"] = 5
        body["remaining"] = 1201
        XCTAssertNil(WijahaMomentMessage.parse(body))
        body["remaining"] = 900
        body["paused"] = false
        body["deadline"] = Int(Date().timeIntervalSince1970) + 900
        XCTAssertNotNil(WijahaMomentMessage.parse(body)?.eventAt)
        body["deadline"] = Int(Date().timeIntervalSince1970) + 99999
        XCTAssertNil(WijahaMomentMessage.parse(body))
        XCTAssertNotNil(WijahaMomentMessage.parse(["kind": "speech", "op": "end", "runId": "speech-1234"]))
    }

    // MARK: The page's one main switch

    func testTheMainSwitchOffShowsNoCardAndSendsNothingInItsPlace() {
        var settings = LiveCalmSettings()
        settings.setCard(WijahaCardKinds.plan, on: false)
        settings.allOff = true
        for kind in WijahaCardKinds.all {
            let c = WijahaMomentRules.candidate(kind: kind, runId: "r", final: false, endsAt: nil)
            XCTAssertNil(LivePriorityEngine.pick([c], hide: LiveHideMemory(), settings: settings).primary, kind)
        }
        XCTAssertEqual(WijahaMomentRules.fallback(cardVisible: false, alreadyNotified: false, alertOk: true, settings: settings), .nothing)
        settings.allOff = false
        XCTAssertFalse(settings.cardAllowed(kind: WijahaCardKinds.plan), "the per-kind choice comes back as it was")
        XCTAssertTrue(settings.cardAllowed(kind: WijahaCardKinds.eventDay))
    }
}
