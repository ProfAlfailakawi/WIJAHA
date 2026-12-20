import XCTest
import CoreGraphics
import CoreGraphics
@testable import WijahaLogic

/// The Duo-closed gate for the rail's top capsule on web tabs: UIKit's occlusion report only, never the window's shape.
final class DuoRailTests: XCTestCase {
    func testWindowPosturesUseActualDivisions() {
        let window = CGRect(x: 0, y: 0, width: 951, height: 669)
        XCTAssertEqual(DuoShellPosture.resolve(bounds: window, divisions: []), .single)
        XCTAssertEqual(DuoShellPosture.resolve(bounds: window, divisions: [
            CGRect(x: 470, y: 0, width: 8, height: 669)
        ]), .book)
        XCTAssertEqual(DuoShellPosture.resolve(bounds: CGRect(x: 0, y: 0, width: 669, height: 951), divisions: [
            CGRect(x: 0, y: 470, width: 669, height: 8)
        ]), .stand)
        XCTAssertEqual(DuoShellPosture.resolve(bounds: window, divisions: [
            CGRect(x: 951, y: 0, width: 8, height: 669)
        ]), .single)
        XCTAssertEqual(DuoShellPosture.resolve(bounds: .zero, divisions: []), .single)
    }

    private let duo = CGSize(width: 466, height: 678)
    private let clock = CGRect(x: 392, y: 20, width: 74, height: 146)   // the clock/battery column, top trailing

    func testDuoClosedIsTheTopTrailingOcclusionWithNoHinge() {
        XCTAssertTrue(DuoRailLogic.isClosed(occlusions: [clock], divisions: [], bounds: duo))
    }

    func testNoOcclusionIsNeverDuoClosedWhateverTheShape() {
        // iPad Split View ½ landscape, Stage Manager, the app on a Mac, an iPhone with the keyboard up: no report.
        for size in [CGSize(width: 590, height: 820), CGSize(width: 500, height: 700), CGSize(width: 402, height: 520), CGSize(width: 466, height: 678)] {
            XCTAssertFalse(DuoRailLogic.isClosed(occlusions: [], divisions: [], bounds: size), "\(size)")
        }
    }

    func testOpenedDuoWithAHingeIsNotClosed() {
        XCTAssertFalse(DuoRailLogic.isClosed(occlusions: [clock], divisions: [CGRect(x: 470, y: 0, width: 8, height: 951)], bounds: CGSize(width: 951, height: 669)))
    }

    func testAnOcclusionAwayFromTheTopTrailingCornerIsNotTheRail() {
        // A landscape iPhone's island sits mid-height at a side edge; one at the leading edge is not the column either.
        XCTAssertFalse(DuoRailLogic.isClosed(occlusions: [CGRect(x: 840, y: 160, width: 34, height: 120)], divisions: [], bounds: CGSize(width: 874, height: 402)))
        XCTAssertFalse(DuoRailLogic.isClosed(occlusions: [CGRect(x: 0, y: 20, width: 74, height: 146)], divisions: [], bounds: duo))
        XCTAssertFalse(DuoRailLogic.isClosed(occlusions: [.zero], divisions: [], bounds: duo))
        XCTAssertFalse(DuoRailLogic.isClosed(occlusions: [clock], divisions: [], bounds: .zero))
    }

    func testTheBarShowsOnlyOnDuoClosedWithAButtonToDraw() {
        XCTAssertTrue(DuoRailLogic.showsBar(closed: true, search: true, alerts: false))
        XCTAssertTrue(DuoRailLogic.showsBar(closed: true, search: false, alerts: true))
        XCTAssertTrue(DuoRailLogic.showsBar(closed: true, search: false, guide: true, alerts: false))
        // Nothing to draw: no bar, so no blank band above the page.
        XCTAssertFalse(DuoRailLogic.showsBar(closed: true, search: false, guide: false, alerts: false))
        // Not Duo closed: never a bar, whatever the buttons.
        XCTAssertFalse(DuoRailLogic.showsBar(closed: false, search: true, guide: true, alerts: true))
    }

    func testWithTheBarThePageStartsBelowItAndWithoutItRunsUnderTheTopEdgeAsBefore() {
        XCTAssertFalse(DuoRailLogic.ignoresTopSafeArea(bar: true))
        XCTAssertTrue(DuoRailLogic.ignoresTopSafeArea(bar: false))
    }

    func testOnlyAWebTabWithTheBarMarksThePage() {
        XCTAssertTrue(DuoRailLogic.marksPage(bar: true, place: .webTab))
        // «المزيد» pages and a native screen's web layer run under a titled bar: never marked.
        XCTAssertFalse(DuoRailLogic.marksPage(bar: true, place: .more))
        XCTAssertFalse(DuoRailLogic.marksPage(bar: true, place: .nativeScreen))
        XCTAssertFalse(DuoRailLogic.marksPage(bar: true, place: .elsewhere))
        XCTAssertFalse(DuoRailLogic.marksPage(bar: false, place: .webTab))
    }

    func testThePageIsToldOnlyThroughOneFixedAttribute() {
        XCTAssertEqual(DuoRailLogic.railAttribute, "data-duo-rail")
        XCTAssertEqual(DuoRailLogic.attributeScript(mark: true),
                       "document.documentElement.setAttribute('data-duo-rail','1');try{sessionStorage.setItem('duo-rail','1')}catch(e){}")
        XCTAssertEqual(DuoRailLogic.attributeScript(mark: false),
                       "document.documentElement.removeAttribute('data-duo-rail');try{sessionStorage.removeItem('duo-rail')}catch(e){}")
        // A reload re-applies the mark before the first paint, and only the same fixed attribute.
        XCTAssertEqual(DuoRailLogic.documentStartScript,
                       "try{if(sessionStorage.getItem('duo-rail')==='1')document.documentElement.setAttribute('data-duo-rail','1')}catch(e){}")
    }

    func testARegularIPhonesStatusBarStripIsNotTheClockColumn() {
        // What the window reports on an iPhone 17 (simulator, iOS 27.2): the status bar strip, touching the trailing edge.
        let portrait = CGSize(width: 402, height: 874), landscape = CGSize(width: 874, height: 402)
        XCTAssertFalse(DuoRailLogic.isClosed(occlusions: DuoRailLogic.sideColumns([CGRect(x: 0, y: 0, width: 402, height: 54)], in: portrait), divisions: [], bounds: portrait))
        XCTAssertFalse(DuoRailLogic.isClosed(occlusions: DuoRailLogic.sideColumns([CGRect(x: 820, y: 0, width: 54, height: 402)], in: landscape), divisions: [], bounds: landscape))
        XCTAssertFalse(DuoRailLogic.isClosed(occlusions: DuoRailLogic.sideColumns([CGRect(x: 0, y: 0, width: 54, height: 402)], in: landscape), divisions: [], bounds: landscape))
        // Duo closed keeps its column and camera circle through the same filter.
        let duoSize = CGSize(width: 466, height: 678)
        let duoWindow = [CGRect(x: 382, y: 0, width: 84, height: 174), CGRect(x: 399.7, y: 29.3, width: 37, height: 37)]
        XCTAssertEqual(DuoRailLogic.sideColumns(duoWindow, in: duoSize).count, 2)
        XCTAssertTrue(DuoRailLogic.isClosed(occlusions: DuoRailLogic.sideColumns(duoWindow, in: duoSize), divisions: [], bounds: duoSize))
    }
}
