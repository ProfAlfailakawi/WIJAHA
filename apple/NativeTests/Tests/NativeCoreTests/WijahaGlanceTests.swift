import XCTest
import SwiftUI
import ImageIO
@testable import WijahaLogic

/// The event widgets: what is kept, what each instant says, and every face drawn (PNGs when WIDGET_GALLERY names a folder).
final class WijahaGlanceTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)
    private var utc: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!; return c }

    private func raw(_ kind: String = "eventfile", template: String = "dinner", start: Date, delay: Int = 0, missing: [String] = ["dress", "rsvp"]) -> [String: Any] {
        let offsets = [(-60, 30), (-30, 30), (0, 10), (10, 10)]
        let base = start.addingTimeInterval(Double(delay) * 60)
        let wire = offsets.map { "\(Int(base.timeIntervalSince1970) + $0.0 * 60)-\(Int(base.timeIntervalSince1970) + ($0.0 + $0.1) * 60)" }.joined(separator: ",")
        var d: [String: Any] = ["kind": kind, "op": "sync", "templateId": template, "schedule": wire, "arabic": true,
                                "titles": ["مراجعة الطاولات وبطاقات الأسماء والقوائم", "استقبال الضيوف", "دعوة الضيوف إلى الطاولات", "كلمة المضيف"]]
        d[kind == "eventfile" ? "start" : "eventAt"] = Int(base.timeIntervalSince1970)
        if kind == "eventfile" { d["missing"] = missing } else { d["delayMin"] = delay }
        return d
    }

    private func book(_ start: Date, missing: [String] = ["dress", "rsvp"]) -> WEventBook {
        WEventRules.apply(WEventMessage.parse(raw(start: start, missing: missing))!, to: nil, account: "a", now: now)!
    }

    func testOnlyWellFormedMessagesAreRead() {
        let start = now.addingTimeInterval(86_400)
        XCTAssertNotNil(WEventMessage.parse(raw(start: start)))
        var bad = raw(start: start); bad["templateId"] = "secret-party"
        XCTAssertNil(WEventMessage.parse(bad))
        bad = raw(start: start); bad["titles"] = ["one"]
        XCTAssertNil(WEventMessage.parse(bad))
        XCTAssertNil(WEventMessage.parse(["kind": "plan", "op": "sync"]))
        XCTAssertEqual(WEventMessage.parse(["kind": "eventfile", "op": "clear", "templateId": "dinner"]), .clear(templateId: "dinner"))
    }

    func testUnknownKeysAreNeverKept() throws {
        var d = raw(start: now.addingTimeInterval(86_400), missing: ["dress", "سفير فلان"])
        d["venue"] = "قصر"; d["name"] = "حفل"
        let b = WEventRules.apply(WEventMessage.parse(d)!, to: nil, account: "a", now: now)!
        let stored = String(decoding: try JSONEncoder().encode(b), as: UTF8.self)
        for secret in ["قصر", "حفل", "فلان"] { XCTAssertFalse(stored.contains(secret)) }
        XCTAssertEqual(b.events[0].missing, ["dress"])
    }

    func testNothingIsWrittenWhenNothingChanged() {
        let start = now.addingTimeInterval(86_400)
        let b = book(start)
        XCTAssertNil(WEventRules.apply(WEventMessage.parse(raw(start: start))!, to: b, account: "a", now: now.addingTimeInterval(60)))
        XCTAssertNotNil(WEventRules.apply(WEventMessage.parse(raw(start: start))!, to: b, account: "a", now: now.addingTimeInterval(3600)), "«last opened» stays true")
        XCTAssertNil(WEventRules.apply(.clear(templateId: "dinner"), to: nil, account: "a", now: now))
    }

    func testAnEmptyFormKeepsThePinnedSheet() {
        let sheet = WEventRules.apply(WEventMessage.parse(raw("eventday", start: now.addingTimeInterval(3600)))!, to: nil, account: "a", now: now)!
        XCTAssertNil(WEventRules.apply(.clear(templateId: "dinner"), to: sheet, account: "a", now: now.addingTimeInterval(5)))
        XCTAssertEqual(WEventRules.apply(.clear(templateId: "dinner"), to: book(now.addingTimeInterval(86_400)), account: "a", now: now)!.events, [])
    }

    func testAPastDateDropsTheOldOne() {
        let next = WEventRules.apply(WEventMessage.parse(raw(start: now.addingTimeInterval(-5 * 86_400)))!, to: book(now.addingTimeInterval(86_400)), account: "a", now: now)!
        XCTAssertEqual(next.events, [])
    }

    func testEndingTheSheetGivesTheEventBackToTheForm() {
        let start = now.addingTimeInterval(3600)
        var b = WEventRules.apply(WEventMessage.parse(raw("eventday", start: start, delay: 15))!, to: book(start), account: "a", now: now)!
        let end = WEventMessage.parse(["kind": "eventday", "op": "end", "runId": "ev-dinner-202701151030"])
        XCTAssertEqual(end, .end(templateId: "dinner"))
        b = WEventRules.apply(end!, to: b, account: "a", now: now)!
        XCTAssertFalse(b.events[0].fromSheet); XCTAssertEqual(b.events[0].delayMin, 0)
        b = WEventRules.apply(WEventMessage.parse(raw(start: start))!, to: b, account: "a", now: now)!
        XCTAssertEqual(b.events[0].start, start)
    }

    func testAnEventStillAheadNeverExpires() {
        let b = book(now.addingTimeInterval(90 * 86_400))
        XCTAssertEqual(WEventGlance.make(b, now: now.addingTimeInterval(45 * 86_400))?.age, .old)
    }

    func testTheNextTimelineFollowsTheLastDailyEntry() {
        let b = book(now.addingTimeInterval(20 * 86_400))
        let reload = WEventGlance.reload(now: now, calendar: utc)
        let lastMidnight = utc.date(byAdding: .day, value: 7, to: utc.startOfDay(for: now))!
        XCTAssertTrue(WEventGlance.dates(b, chosen: nil, now: now, calendar: utc).contains(lastMidnight))
        XCTAssertEqual(reload, utc.date(byAdding: .day, value: 1, to: lastMidnight))
    }

    func testAnotherAccountStartsClean() {
        let b = book(now.addingTimeInterval(86_400))
        let next = WEventRules.apply(.clear(templateId: "conference"), to: b, account: "b", now: now)!
        XCTAssertEqual(next.account, "b"); XCTAssertTrue(next.events.isEmpty)
    }

    func testOnePerTemplateAndTheSameDateMovesTemplate() {
        let start = now.addingTimeInterval(86_400)
        var b = book(start)
        b = WEventRules.apply(WEventMessage.parse(raw(start: start.addingTimeInterval(86_400)))!, to: b, account: "a", now: now)!
        XCTAssertEqual(b.events.count, 1)
        b = WEventRules.apply(WEventMessage.parse(raw(template: "conference", start: start.addingTimeInterval(86_400)))!, to: b, account: "a", now: now)!
        XCTAssertEqual(b.events.map(\.templateId), ["conference"])
    }

    func testTheSheetsDelayStandsOverTheForm() {
        let start = now.addingTimeInterval(3600)
        var b = book(start)
        b = WEventRules.apply(WEventMessage.parse(raw("eventday", start: start, delay: 15))!, to: b, account: "a", now: now)!
        XCTAssertEqual(b.events[0].start, start.addingTimeInterval(900)); XCTAssertEqual(b.events[0].missing, ["dress", "rsvp"])
        b = WEventRules.apply(WEventMessage.parse(raw(start: start, missing: []))!, to: b, account: "a", now: now)!
        XCTAssertEqual(b.events[0].start, start.addingTimeInterval(900), "the form does not undo the delay"); XCTAssertEqual(b.events[0].missing, [])
        b = WEventRules.apply(WEventMessage.parse(raw(start: start.addingTimeInterval(7200)))!, to: b, account: "a", now: now)!
        XCTAssertEqual(b.events[0].start, start.addingTimeInterval(7200), "a new time in the form wins")
    }

    func testATrialSheetDoesNotReplaceTheWrittenEvent() {
        let start = now.addingTimeInterval(5 * 86_400)
        XCTAssertNil(WEventRules.apply(WEventMessage.parse(raw("eventday", start: now.addingTimeInterval(7800)))!, to: book(start), account: "a", now: now))
    }

    func testPhasesOfTheDay() {
        let start = now.addingTimeInterval(3 * 86_400)
        let b = book(start)
        func at(_ t: Date) -> WEventGlance? { var c = b; c.updatedAt = t; return WEventGlance.make(c, now: t, calendar: utc) }
        XCTAssertEqual(at(now)?.phase, .ahead); XCTAssertEqual(at(now)?.days, 3)
        XCTAssertEqual(at(start.addingTimeInterval(-50 * 60))?.phase, .running)
        XCTAssertEqual(at(start.addingTimeInterval(5 * 60))?.current, 2)
        XCTAssertEqual(at(start.addingTimeInterval(30 * 60))?.phase, .done)
        XCTAssertNil(at(start.addingTimeInterval(26 * 3600)), "gone a day later")
    }

    func testAgeFollowsThePhonesLastOpen() {
        let start = now.addingTimeInterval(10 * 86_400)
        let b = book(start)
        XCTAssertEqual(WEventGlance.make(b, now: now.addingTimeInterval(3600))?.age, .fresh)
        XCTAssertEqual(WEventGlance.make(b, now: now.addingTimeInterval(2 * 86_400))?.age, .old)
        XCTAssertEqual(WEventGlance.make(b, now: start.addingTimeInterval(-3000))?.age, .old)
    }

    func testTheChosenEventAndItsFallback() {
        var b = book(now.addingTimeInterval(5 * 86_400))
        b = WEventRules.apply(WEventMessage.parse(raw(template: "conference", start: now.addingTimeInterval(2 * 86_400)))!, to: b, account: "a", now: now)!
        XCTAssertEqual(WEventRules.pick(b, chosen: nil, now: now).plan?.templateId, "conference")
        XCTAssertEqual(WEventRules.pick(b, chosen: "dinner", now: now).plan?.templateId, "dinner")
        let gone = WEventRules.pick(b, chosen: "official-reception", now: now)
        XCTAssertEqual(gone.plan?.templateId, "conference"); XCTAssertTrue(gone.fellBack)
        XCTAssertFalse(WEventRules.pick(b, chosen: "auto", now: now).fellBack)
    }

    func testTimelineHasTheBoundaries() {
        let start = now.addingTimeInterval(3600)
        let dates = WEventGlance.dates(book(start), chosen: nil, now: now, calendar: utc)
        XCTAssertEqual(dates.first, now)
        XCTAssertTrue(dates.contains(start))
        XCTAssertTrue(dates.contains(now.addingTimeInterval(30 * 60)), "turns old by itself on the day")
        XCTAssertLessThanOrEqual(dates.count, 40)
        XCTAssertEqual(WEventGlance.dates(nil, chosen: nil, now: now), [now])
    }

    @MainActor func testGallery() throws {
        guard let folder = ProcessInfo.processInfo.environment["WIDGET_GALLERY"] else { return }
        let t = Date()
        func glance(_ startsIn: TimeInterval, missing: [String] = ["dress", "rsvp"], opened: TimeInterval = 0, delay: Int = 0, arabic: Bool = true) -> WEventGlance {
            let start = t.addingTimeInterval(startsIn)
            var b = WEventRules.apply(WEventMessage.parse(raw(start: start, missing: missing))!, to: nil, account: "a", now: t)!
            b.updatedAt = t.addingTimeInterval(-opened); b.arabic = arabic; b.events[0].delayMin = delay
            return WEventGlance.make(b, now: t)!
        }
        let states: [(String, WEventGlance)] = [
            ("ahead", glance(12 * 86_400)), ("busy", glance(300 * 86_400, missing: WEventMessage.fields, delay: 45)),
            ("ready", glance(2 * 86_400, missing: [])), ("today", glance(3 * 3600)), ("running", glance(-5 * 60)),
            ("old", glance(-5 * 60, opened: 3 * 3600)), ("done", glance(-3 * 3600)), ("english", glance(4 * 86_400, arabic: false)),
        ]
        func save<V: View>(_ view: V, _ name: String, _ w: CGFloat, _ h: CGFloat, _ scheme: ColorScheme) throws {
            let ink = WInk.of(scheme)
            let card = view.padding(19).frame(width: w, height: h).background(WInvitationPaper(ink: ink))
                .clipShape(RoundedRectangle(cornerRadius: 22)).environment(\.colorScheme, scheme)
            let renderer = ImageRenderer(content: card)
            renderer.scale = 2
            let image = try XCTUnwrap(renderer.cgImage)
            let url = URL(fileURLWithPath: folder).appendingPathComponent("\(name)-\(scheme == .dark ? "night" : "day").png")
            let dest = try XCTUnwrap(CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil))
            CGImageDestinationAddImage(dest, image, nil)
            XCTAssertTrue(CGImageDestinationFinalize(dest))
        }
        for scheme in [ColorScheme.light, .dark] {
            let ink = WInk.of(scheme)
            for (name, g) in states {
                try save(WEventFace(g: g, size: .small, ink: ink), "event-small-\(name)", 158, 158, scheme)
                try save(WEventFace(g: g, size: .medium, ink: ink), "event-medium-\(name)", 338, 158, scheme)
                try save(WProgrammeFace(g: g, size: .medium, ink: ink), "programme-medium-\(name)", 338, 158, scheme)
                try save(WProgrammeFace(g: g, size: .large, ink: ink), "programme-large-\(name)", 338, 354, scheme)
            }
            try save(WBlankFace(projects: 2, arabic: true, ink: ink), "blank-projects", 158, 158, scheme)
            try save(WBlankFace(projects: nil, arabic: true, ink: ink), "blank-signedout", 158, 158, scheme)
        }
    }
}
