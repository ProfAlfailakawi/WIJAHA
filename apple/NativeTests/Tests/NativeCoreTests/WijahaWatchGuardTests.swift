import XCTest

/// What must never reach WIJAHA's wrist, scanned over every shipped file of the watch app, its widgets, the shared kit and the
/// iPhone's sender (the scan is `WatchGuard`, one file shared with the kit's own tests).
final class WijahaWatchGuardTests: XCTestCase {
    private let apple: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    private var roots: [URL] {
        [apple.appendingPathComponent("watch"), apple.appendingPathComponent("WatchKit/Sources"),
         apple.appendingPathComponent("ios/App/App/WijahaWatchLink.swift")]
    }

    func testTheShippedWatchFilesAreFound() throws {
        let names = try WatchGuard.swiftFiles(under: roots).map(\.lastPathComponent)
        for expected in ["WijahaWatchApp.swift", "WijahaWristViews.swift", "WijahaWatchWidgets.swift", "WijahaWrist.swift", "WatchKitSnapshot.swift", "WijahaWatchLink.swift"] {
            XCTAssertTrue(names.contains(expected), "\(expected) is scanned")
        }
    }

    func testNoMoneyScoresSpeechLoudEffectsOrNetworkOnTheWrist() throws {
        // The iPhone's sender may call the app's own API (an expert's request count); only the watch files and the kit are scanned for the network.
        let wrist = [apple.appendingPathComponent("watch"), apple.appendingPathComponent("WatchKit/Sources")]
        XCTAssertEqual(try WatchGuard.violations(under: wrist), [])
    }

    func testOnlyTheKitsOneFunctionTapsTheWrist() throws {
        XCTAssertEqual(try WatchGuard.deviceCallSites(under: roots), ["WatchKitHapticPlayer.swift": 1])
    }

    /// The wrist never gets a guest, a title typed by the person, a venue, a score, a project title or which emergency is open.
    func testTheIPhoneSendsNoGuestNoTitleNoVenueNoScoreNoEmergencyType() throws {
        let link = try WatchGuard.code(of: apple.appendingPathComponent("ios/App/App/WijahaWatchLink.swift")).lowercased()
        for word in ["guest", "venue", "score", "emergencykind", "cookie", "password", "token", "briefing.title", "recentprojects"] {
            XCTAssertFalse(link.contains(word), "WijahaWatchLink never touches \(word)")
        }
        let wrist = try WatchGuard.code(of: apple.appendingPathComponent("watch/Shared/WijahaWrist.swift")).lowercased()
        for word in ["guest", "venue", "emergency"] { XCTAssertFalse(wrist.contains(word), "the wrist's reading has no \(word)") }
    }

    /// No extended runtime session is declared: Apple's four types (self-care, mindfulness, physical therapy, alarm) do not describe a speech rehearsal.
    func testNoExtendedRuntimeSessionIsDeclared() throws {
        let plist = try String(contentsOf: apple.appendingPathComponent("watch/App/Info.plist"), encoding: .utf8)
        XCTAssertFalse(plist.contains("WKBackgroundModes"))
        let engine = try WatchGuard.code(of: apple.appendingPathComponent("watch/App/WijahaWristEngine.swift"))
        XCTAssertFalse(engine.contains("WKExtendedRuntimeSession"))
    }
}
