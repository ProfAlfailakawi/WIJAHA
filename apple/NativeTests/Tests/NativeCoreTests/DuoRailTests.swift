import XCTest
import CoreGraphics
@testable import WijahaLogic

/// The Duo-closed gate for the rail's top capsule on web tabs: UIKit's occlusion report only, never the window's shape.
final class DuoRailTests: XCTestCase {
    private let duo = CGSize(width: 466, height: 678)
    private let clock = CGRect(x: 392, y: 20, width: 74, height: 146)   // the clock/battery column, top trailing

    func testDuoClosedIsTheTopTrailingOcclusionWithNoHinge() {
        XCTAssertTrue(DuoRail.isClosed(occlusions: [clock], divisions: [], bounds: duo))
    }

    func testNoOcclusionIsNeverDuoClosedWhateverTheShape() {
        // iPad Split View ½ landscape, Stage Manager, the app on a Mac, an iPhone with the keyboard up: no report.
        for size in [CGSize(width: 590, height: 820), CGSize(width: 500, height: 700), CGSize(width: 402, height: 520), CGSize(width: 466, height: 678)] {
            XCTAssertFalse(DuoRail.isClosed(occlusions: [], divisions: [], bounds: size), "\(size)")
        }
    }

    func testOpenedDuoWithAHingeIsNotClosed() {
        XCTAssertFalse(DuoRail.isClosed(occlusions: [clock], divisions: [CGRect(x: 470, y: 0, width: 8, height: 951)], bounds: CGSize(width: 951, height: 669)))
    }

    func testAnOcclusionAwayFromTheTopTrailingCornerIsNotTheRail() {
        // A landscape iPhone's island sits mid-height at a side edge; one at the leading edge is not the column either.
        XCTAssertFalse(DuoRail.isClosed(occlusions: [CGRect(x: 840, y: 160, width: 34, height: 120)], divisions: [], bounds: CGSize(width: 874, height: 402)))
        XCTAssertFalse(DuoRail.isClosed(occlusions: [CGRect(x: 0, y: 20, width: 74, height: 146)], divisions: [], bounds: duo))
        XCTAssertFalse(DuoRail.isClosed(occlusions: [.zero], divisions: [], bounds: duo))
        XCTAssertFalse(DuoRail.isClosed(occlusions: [clock], divisions: [], bounds: .zero))
    }

    func testTheBarShowsOnlyOnDuoClosedWithAButtonToDraw() {
        XCTAssertTrue(DuoRail.showsBar(closed: true, search: true, alerts: false))
        XCTAssertTrue(DuoRail.showsBar(closed: true, search: false, alerts: true))
        XCTAssertTrue(DuoRail.showsBar(closed: true, search: false, guide: true, alerts: false))
        // Nothing to draw: no bar, so no blank band above the page.
        XCTAssertFalse(DuoRail.showsBar(closed: true, search: false, guide: false, alerts: false))
        // Not Duo closed: never a bar, whatever the buttons.
        XCTAssertFalse(DuoRail.showsBar(closed: false, search: true, guide: true, alerts: true))
    }

    func testWithTheBarThePageStartsBelowItAndWithoutItRunsUnderTheTopEdgeAsBefore() {
        XCTAssertFalse(DuoRail.ignoresTopSafeArea(bar: true))
        XCTAssertTrue(DuoRail.ignoresTopSafeArea(bar: false))
    }

    func testOnlyAWebTabWithTheBarMarksThePage() {
        XCTAssertTrue(DuoRail.marksPage(bar: true, place: .webTab))
        // «المزيد» pages and a native screen's web layer run under a titled bar: never marked.
        XCTAssertFalse(DuoRail.marksPage(bar: true, place: .more))
        XCTAssertFalse(DuoRail.marksPage(bar: true, place: .nativeScreen))
        XCTAssertFalse(DuoRail.marksPage(bar: true, place: .elsewhere))
        XCTAssertFalse(DuoRail.marksPage(bar: false, place: .webTab))
    }

    func testThePageIsToldOnlyThroughOneFixedAttribute() {
        XCTAssertEqual(DuoRail.railAttribute, "data-duo-rail")
        XCTAssertEqual(DuoRail.attributeScript(mark: true),
                       "document.documentElement.setAttribute('data-duo-rail','1');try{sessionStorage.setItem('duo-rail','1')}catch(e){}")
        XCTAssertEqual(DuoRail.attributeScript(mark: false),
                       "document.documentElement.removeAttribute('data-duo-rail');try{sessionStorage.removeItem('duo-rail')}catch(e){}")
        // A reload re-applies the mark before the first paint, and only the same fixed attribute.
        XCTAssertEqual(DuoRail.documentStartScript,
                       "try{if(sessionStorage.getItem('duo-rail')==='1')document.documentElement.setAttribute('data-duo-rail','1')}catch(e){}")
    }
}
