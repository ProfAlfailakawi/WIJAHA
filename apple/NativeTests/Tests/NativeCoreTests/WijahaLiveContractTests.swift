import XCTest
@testable import WijahaLogic

/// wijaha-live-contract.json is written by src/server/live/live.test.ts from the SERVER's code. Decoding it here with the
/// app's own types means a field renamed or added on one side only fails one of the two test suites.
final class WijahaLiveContractTests: XCTestCase {
    private func fixture() throws -> [String: Any] {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("wijaha-live-contract.json")
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
    }

    func testTheEndPushDecodesAsActivityKitWillDecodeIt() throws {
        let aps = try XCTUnwrap((try fixture()["end"] as? [String: Any])?["aps"] as? [String: Any])
        XCTAssertEqual(aps["event"] as? String, "end")
        XCTAssertNil(aps["alert"], "the server never makes a sound for a card it ends")
        let object = try XCTUnwrap(aps["content-state"])
        let state = try JSONDecoder().decode(WijahaLiveState.self, from: JSONSerialization.data(withJSONObject: object))
        // Every key the server sent survived the decode: Swift's own encoding has the same keys and values.
        let back = try JSONSerialization.jsonObject(with: JSONEncoder().encode(state))
        XCTAssertEqual(back as? NSDictionary, object as? NSDictionary)
        XCTAssertEqual(state, WijahaLiveRules.playing(position: 3, total: 7, startedAt: Date(timeIntervalSince1970: 1_800_000_000), arabic: true))
    }

    func testTheRegistrationTheAppBuildsIsTheOneTheServerParses() throws {
        let registration = try XCTUnwrap(try fixture()["registration"] as? [String: String])
        let body = WijahaLiveWire.registration(
            activityID: try XCTUnwrap(registration["activityId"]), token: try XCTUnwrap(registration["token"]),
            state: WijahaLiveRules.playing(position: 3, total: 7, startedAt: Date(timeIntervalSince1970: 1_800_000_000), arabic: true))
        XCTAssertEqual(body, registration)
        XCTAssertEqual(try fixture()["parsedByServer"] as? Bool, true)
    }
}
