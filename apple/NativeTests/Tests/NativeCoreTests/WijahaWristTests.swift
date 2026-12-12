import XCTest
@testable import WatchLogic
@testable import WijahaLogic

/// What WIJAHA says on the wrist: the event day (read-only), the speaking timer's cues, the counts, the notification buttons.
final class WijahaWristTests: XCTestCase {
    private let zone = TimeZone(identifier: "Asia/Kuwait")!
    private let t0 = Date(timeIntervalSince1970: 1_800_000_000)

    /// Twelve steps of ten minutes; the fourth is running at `t0`.
    private func steps(at now: Date) -> [WijahaEventStep] {
        let first = now.addingTimeInterval(-(3 * 600 + 240))
        return (0..<12).map { i in
            let s = first.addingTimeInterval(TimeInterval(i * 600))
            return WijahaEventStep(title: "الخطوة \(i + 1)", start: s, end: s.addingTimeInterval(600))
        }
    }

    private func snapshot(_ steps: [WijahaEventStep], _ facts: WijahaWristFacts = WijahaWristFacts(), readAt: Date? = nil, at now: Date? = nil) -> WatchSnapshot {
        WijahaWristBuilder.snapshot(steps: steps, facts: facts, readAt: readAt ?? t0, now: now ?? t0, zone: zone)
    }

    // MARK: Facts

    func testFactsRoundTripAndStayShort() {
        let f = WijahaWristFacts(delayMin: 15, newRequests: 3, projects: 2, practisedToday: true, streak: 5)
        XCTAssertEqual(WijahaWristFacts(term: f.term), f)
        XCTAssertLessThanOrEqual(f.term.count, 60)
        let none = WijahaWristFacts(delayMin: -5, newRequests: nil, projects: 0, practisedToday: false, streak: 0)
        XCTAssertEqual(WijahaWristFacts(term: none.term), none)
    }

    func testFactsAreClampedAndForeignTermsReadAsNothing() {
        let f = WijahaWristFacts(delayMin: 9999, newRequests: 5000, projects: 40, practisedToday: false, streak: 400)
        XCTAssertEqual(f.term, "w1;d=600;x=999;pj=3;pt=0;ps=99")
        XCTAssertNil(WijahaWristFacts(term: "2026-1"))
        XCTAssertNil(WijahaWristFacts(term: ""))
        XCTAssertEqual(WijahaWrist.facts(of: nil), WijahaWristFacts())
    }

    // MARK: The event day

    func testTheRunningStepIsFourOfTwelve() throws {
        let s = snapshot(steps(at: t0), WijahaWristFacts(delayMin: 10))
        guard case .event(let e) = WijahaWrist.face(s, at: t0) else { return XCTFail("the event is the face") }
        XCTAssertEqual(e.phase, .running)
        XCTAssertEqual(e.number, 4)
        XCTAssertEqual(e.total, 12)
        XCTAssertEqual(e.delayMin, 10)
        XCTAssertEqual(e.nextTitle, "الخطوة 5")
        XCTAssertEqual(e.target, e.end)
        XCTAssertEqual(WijahaWristText(arabic: true).stepFace(e), "الخطوة 4 من 12")
        XCTAssertEqual(WijahaWristText(arabic: false).stepFace(e), "Step 4 of 12")
    }

    func testBeforeBetweenAndAfter() {
        let list = steps(at: t0)
        let s = snapshot(list)
        // before the first step
        let early = list[0].start.addingTimeInterval(-3600)
        guard case .event(let b)? = Optional(WijahaWrist.face(s, at: early)) else { return XCTFail() }
        XCTAssertEqual(b.phase, .before)
        XCTAssertEqual(b.target, list[0].start)
        // a gap between two steps
        var gap = list
        gap[5].start = gap[5].start.addingTimeInterval(120)
        let g = snapshot(gap)
        guard case .event(let m) = WijahaWrist.face(g, at: gap[4].end.addingTimeInterval(30)) else { return XCTFail() }
        XCTAssertEqual(m.phase, .between)
        XCTAssertEqual(m.number, 6)
        // over: it lingers ten minutes, then the face is the plain one
        let end = list.last!.end
        guard case .event(let d) = WijahaWrist.face(s, at: end.addingTimeInterval(60)) else { return XCTFail() }
        XCTAssertEqual(d.phase, .done)
        XCTAssertNil(d.target)
        if case .event = WijahaWrist.face(s, at: end.addingTimeInterval(11 * 60)) { XCTFail("gone after the linger") }
    }

    func testAnOldReadingIsNotCountedFrom() {
        let list = steps(at: t0)
        let old = snapshot(list, readAt: t0.addingTimeInterval(-13 * 3600), at: t0.addingTimeInterval(-13 * 3600))
        if case .event = WijahaWrist.face(old, at: t0) { XCTFail("a 13 hour old run sheet is not trusted") }
    }

    func testStepsAreReadOnlyAndCarryOnlyTheCataloguesNames() {
        let s = snapshot(steps(at: t0))
        XCTAssertEqual(WijahaWrist.steps(of: s).count, 12)
        XCTAssertTrue(s.items.allSatisfy { $0.place.isEmpty && $0.code.isEmpty && $0.source.hasPrefix("step:") })
    }

    // MARK: The other faces

    func testRequestsThenPracticeThenStates() {
        let req = snapshot([], WijahaWristFacts(newRequests: 3, projects: 1))
        XCTAssertEqual(WijahaWrist.face(req, at: t0), .requests(3))
        let zero = snapshot([], WijahaWristFacts(newRequests: 0, practisedToday: true, streak: 4))
        XCTAssertEqual(WijahaWrist.face(zero, at: t0), .practice(practisedToday: true, streak: 4))
        let plain = snapshot([], WijahaWristFacts(projects: 2))
        XCTAssertEqual(WijahaWrist.face(plain, at: t0), .practice(practisedToday: false, streak: 0))
        XCTAssertEqual(WijahaWrist.face(nil, at: t0), .state(.waiting))
        XCTAssertEqual(WijahaWrist.face(.signedOut(at: t0, zone: zone), at: t0), .state(.signedOut))
        let yesterday = snapshot([], readAt: t0.addingTimeInterval(-26 * 3600), at: t0.addingTimeInterval(-26 * 3600))
        guard case .state(.stale) = WijahaWrist.face(yesterday, at: t0) else { return XCTFail("yesterday's counts are not today's") }
    }

    func testRequestWordsAreCountsOnly() {
        XCTAssertEqual(WijahaWristText(arabic: true).requests(3), "طلبات جديدة: 3")
        XCTAssertEqual(WijahaWristText(arabic: false).requests(120), "99+ new requests")
    }

    // MARK: The timeline and relevance

    func testTheTimelineChangesAtEveryStepAndMinuteBoundary() {
        let list = steps(at: t0)
        let s = snapshot(list)
        let dates = WijahaWrist.timelineDates(s, from: t0)
        XCTAssertEqual(dates.first, t0)
        XCTAssertEqual(dates, dates.sorted())
        XCTAssertTrue(dates.contains(list[3].end))
        XCTAssertTrue(dates.contains(list[3].end.addingTimeInterval(-60)))
        XCTAssertLessThanOrEqual(dates.count, 60)
    }

    func testRelevanceRisesWithTheEvent() {
        let list = steps(at: t0)
        let s = snapshot(list)
        XCTAssertEqual(WijahaWrist.relevance(s, at: t0), 1)
        XCTAssertGreaterThan(WijahaWrist.relevance(s, at: list[0].start.addingTimeInterval(-1800)), WijahaWrist.relevance(s, at: list[0].start.addingTimeInterval(-6 * 3600)))
        XCTAssertEqual(WijahaWrist.relevance(snapshot([]), at: t0), 0)
        let spans = WijahaWrist.relevantSpans(s, from: t0)
        XCTAssertEqual(spans.count, 1)
        XCTAssertEqual(spans[0].end, list.last!.end)
    }

    // MARK: Haptics

    func testEventCuesAreOneMinuteBeforeAndAtTheEnd() {
        let items = WijahaWrist.steps(of: snapshot(steps(at: t0)))
        let cues = WijahaEventCues.cues(for: items, runKey: WijahaEventCues.runKey(items))
        XCTAssertEqual(cues.count, 24)
        XCTAssertEqual(Set(cues.map(\.id)).count, 24, "one id each")
        let step4 = items[3]
        XCTAssertEqual(cues.first { $0.id.hasSuffix(".4.min") }?.at, step4.end.addingTimeInterval(-60))
        XCTAssertEqual(cues.first { $0.id.hasSuffix(".4.min") }?.kind, .reminder)
        XCTAssertEqual(cues.first { $0.id.hasSuffix(".4.end") }?.kind, .call)
        XCTAssertEqual(Set(cues.map(\.kind)), [.reminder, .call], "never the «done» tap, never anything louder")
    }

    func testAShortStepGetsNoMinuteWarning() {
        let a = WatchItem(id: "x", source: "step:01", title: "", code: "", place: "", start: t0, end: t0.addingTimeInterval(90), count: 1)
        let cues = WijahaEventCues.cues(for: [a], runKey: "k")
        XCTAssertEqual(cues.map(\.kind), [.call])
    }

    func testAStaleCueIsConsumedNeverPlayedAndATakenOneIsNotRepeated() {
        let items = WijahaWrist.steps(of: snapshot(steps(at: t0)))
        let cues = WijahaEventCues.cues(for: items, runKey: "k")
        let now = items[3].end.addingTimeInterval(-60).addingTimeInterval(10)
        let r = WijahaEventCues.resume(cues, at: now, taken: [])
        XCTAssertEqual(r.play?.id, "wjev.k.4.min")
        XCTAssertTrue(r.consume.contains { $0.id == "wjev.k.1.end" }, "earlier ones are consumed silently")
        let later = WijahaEventCues.resume(cues, at: now.addingTimeInterval(600), taken: Set(r.consume.map(\.id)))
        XCTAssertNotEqual(later.play?.id, "wjev.k.4.min")
        let again = WijahaEventCues.resume(cues, at: now, taken: Set(r.consume.map(\.id)))
        XCTAssertNil(again.play)
        let late = WijahaEventCues.resume(cues, at: items[3].end.addingTimeInterval(120), taken: [])
        XCTAssertNil(late.play, "a cue 2 minutes late is not played")
        XCTAssertEqual(WijahaEventCues.nextWake(cues, after: now, taken: Set(r.consume.map(\.id))), items[3].end)
    }

    func testSpeakingTimerCuesAndUniqueSessions() {
        let a = WijahaSpeakingTimer.sessionID(), b = WijahaSpeakingTimer.sessionID()
        XCTAssertNotEqual(a, b)
        let cues = WijahaSpeakingTimer.cues(minutes: 5, session: a)
        XCTAssertEqual(cues.cues.map(\.at), [150, 240, 300])
        XCTAssertEqual(cues.cues.map(\.kind), [.reminder, .reminder, .call])
        XCTAssertTrue(Set(cues.cues.map(\.id)).isDisjoint(with: WijahaSpeakingTimer.cues(minutes: 5, session: b).cues.map(\.id)))
        XCTAssertEqual(WijahaSpeakingTimer.stage(elapsed: 10, target: 300), .early)
        XCTAssertEqual(WijahaSpeakingTimer.stage(elapsed: 160, target: 300), .pastHalf)
        XCTAssertEqual(WijahaSpeakingTimer.stage(elapsed: 250, target: 300), .lastMinute)
        XCTAssertEqual(WijahaSpeakingTimer.stage(elapsed: 301, target: 300), .over)
        XCTAssertEqual(WijahaSpeakingTimer.redrawDates(start: t0, target: 300).count, 4)
    }

    // MARK: Notification buttons

    func testNotificationRulesKeepTextGenericAndDestinationsOwn() {
        XCTAssertEqual(WijahaNotificationRules.destination(["destination": "practice"]), "practice")
        XCTAssertNil(WijahaNotificationRules.destination(["destination": "https://evil.example"]))
        XCTAssertNil(WijahaNotificationRules.destination(["destination": "../x"]))
        XCTAssertNil(WijahaNotificationRules.destination([:]))
        // The exact words, so a change that copies the original notification's text into the reminder fails here.
        XCTAssertEqual(WijahaNotificationRules.reminderTitle(arabic: true), "تذكير من وجاهة")
        XCTAssertEqual(WijahaNotificationRules.reminderBody(arabic: true), "افتح التطبيق للمتابعة.")
        XCTAssertEqual(WijahaNotificationRules.reminderTitle(arabic: false), "A reminder from WIJAHA")
        XCTAssertEqual(WijahaNotificationRules.reminderBody(arabic: false), "Open the app to continue.")
        XCTAssertEqual(WijahaNotificationRules.openTitle(arabic: true), "فتح")
        XCTAssertEqual(WijahaNotificationRules.remindTitle(arabic: true), "ذكّرني بعد 10")
        XCTAssertEqual(WijahaNotificationRules.openTitle(arabic: false), "Open")
        XCTAssertEqual(WijahaNotificationRules.remindTitle(arabic: false), "Remind me in 10")
        XCTAssertEqual(WijahaNotificationRules.hiddenPlaceholder(arabic: true), "إشعار جديد")
        XCTAssertEqual(WijahaNotificationRules.hiddenPlaceholder(arabic: false), "New notification")
        XCTAssertEqual(WijahaNotificationRules.categoryID, "WIJAHA_ALERT")
        XCTAssertEqual(WijahaNotificationRules.remindAfter, 600)
        XCTAssertEqual(WijahaNotificationRules.reminderID(for: "a/b c#1"), "wijaha.remind.abc1")
        XCTAssertEqual(WijahaNotificationRules.reminderID(for: "x"), WijahaNotificationRules.reminderID(for: "x"), "a second tap replaces the first")
    }
}
