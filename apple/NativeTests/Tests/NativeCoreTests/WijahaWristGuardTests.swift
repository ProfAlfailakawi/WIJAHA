import XCTest

/// WIJAHA's own privacy scan, on top of the kit's `WatchGuard` (which is shared and not edited here): across every shipped
/// Swift file of the watch app, its widgets and the shared wrist files, and the iPhone's sender, no code or string may name a
/// guest, a venue, an emergency, a phone number or an address. (Comments are stripped first: they may say what is never sent.)
final class WijahaWristGuardTests: XCTestCase {
    private let apple: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    static let forbidden = #"(?i)guest|venue|emergenc|attendee|invitee|\baddress|phone ?number|\bmobile\b|الضيف|المدعو|المكان|القاعة|الطوارئ|العنوان|الجوال|رقم الهاتف"#

    static func violations(in code: String) -> [String] {
        var out: [String] = []
        var search = code.startIndex..<code.endIndex
        while let r = code.range(of: forbidden, options: .regularExpression, range: search) {
            out.append(String(code[r])); search = r.upperBound..<code.endIndex
        }
        return out
    }

    private var roots: [URL] {
        [apple.appendingPathComponent("watch"), apple.appendingPathComponent("ios/App/App/WijahaWatchLink.swift")]
    }

    func testTheScannerCatchesWhatItIsFor() {
        XCTAssertFalse(Self.violations(in: "Text(event.guestName)").isEmpty)
        XCTAssertFalse(Self.violations(in: "let place = venue").isEmpty)
        XCTAssertFalse(Self.violations(in: #"Text("الضيف")"#).isEmpty)
        XCTAssertTrue(Self.violations(in: WatchGuard.strippingComments("Text(event.title) // never a guest")).isEmpty)
    }

    func testNoGuestVenueEmergencyPhoneOrAddressAnywhereOnTheWrist() throws {
        var found: [String] = []
        let files = try WatchGuard.swiftFiles(under: roots)
        XCTAssertGreaterThanOrEqual(files.count, 10)
        for f in files {
            let v = Self.violations(in: try WatchGuard.code(of: f))
            if !v.isEmpty { found.append("\(f.lastPathComponent): \(v)") }
        }
        XCTAssertEqual(found, [])
    }

    /// `NativeCoreTests/WatchGuard.swift` is a copy of the kit's file: they must not drift apart.
    func testTheGuardIsTheKitsOwnFile() throws {
        let kit = try Data(contentsOf: apple.appendingPathComponent("WatchKit/Tests/WatchKitTests/WatchGuard.swift"))
        let here = try Data(contentsOf: URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("WatchGuard.swift"))
        XCTAssertEqual(kit, here)
    }

    /// A tap on «ذكّرني بعد 10» that launches a killed app must find the wrapper already installed: AppDelegate installs it
    /// inside `didFinishLaunching`, not only from a page update.
    func testTheNotificationWrapperIsInstalledAtLaunch() throws {
        let code = try WatchGuard.code(of: apple.appendingPathComponent("ios/App/App/AppDelegate.swift"))
        let launch = try XCTUnwrap(code.range(of: "didFinishLaunchingWithOptions"))
        let install = try XCTUnwrap(code.range(of: "WijahaNotifications.shared.installIfNeeded()"))
        let ret = try XCTUnwrap(code.range(of: "return true", range: launch.upperBound..<code.endIndex))
        XCTAssertTrue(launch.upperBound < install.lowerBound && install.upperBound < ret.lowerBound)
        XCTAssertTrue(code.contains("WijahaNotifications.registerCategories()"))
        let wrapper = try WatchGuard.code(of: apple.appendingPathComponent("ios/App/App/WijahaNotifications.swift"))
        XCTAssertTrue(wrapper.contains("didBecomeActiveNotification"), "it re-wraps whenever the app becomes active")
    }

    /// The expert's request count must not call the audited, heavy overview endpoint.
    func testTheSenderDoesNotCallTheAdminOverview() throws {
        let link = try WatchGuard.code(of: apple.appendingPathComponent("ios/App/App/WijahaWatchLink.swift"))
        XCTAssertFalse(link.contains("/api/admin"))
    }
}
