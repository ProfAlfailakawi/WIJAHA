import Foundation
import Security
import SwiftUI

// MARK: - Shared between the app and its widget extension
//
// No App Group: that capability cannot be registered through the App Store Connect API. The app and the widget
// extension share one keychain access group instead; its `$(AppIdentifierPrefix)` form is covered by the team
// wildcard that every automatic profile already carries, so no portal registration is needed.

enum WijahaShared {
    static let account = "briefing"
    static let service = "com.dralfailakawi.wijaha.shared"

    /// Resolved from Info.plist (`$(AppIdentifierPrefix)` is expanded at build time). Nil in unsigned builds.
    static var accessGroup: String? {
        guard let g = Bundle.main.object(forInfoDictionaryKey: "WijahaSharedKeychainGroup") as? String,
              !g.isEmpty, !g.contains("$(") else { return nil }
        return g
    }

    static let eventsAccount = "events"
    /// The person's own event, for the widgets: see WijahaGlance.swift.
    static func readEvents() -> WEventBook? { read(WEventBook.self, item: eventsAccount) }
    static func writeEvents(_ b: WEventBook) { write(b, item: eventsAccount) }

    static let practiceAccount = "practice"
    static let pickAccount = "practice.pick"

    private static func query(_ item: String = account) -> [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                kSecAttrService as String: service,
                                kSecAttrAccount as String: item]
        if let g = accessGroup { q[kSecAttrAccessGroup as String] = g }
        return q
    }

    static func readBriefing() -> WijahaBriefing? { read(WijahaBriefing.self, item: account) }
    static func writeBriefing(_ b: WijahaBriefing) { write(b, item: account) }

    /// Today's practice (streak and next scenario): see WijahaPractice.swift.
    static func readPractice() -> WijahaPracticeCard? { read(WijahaPracticeCard.self, item: practiceAccount) }
    static func writePractice(_ c: WijahaPracticeCard) { write(c, item: practiceAccount) }

    /// The widget's «سيناريو آخر» pick (its own item: the widget never rewrites the card).
    static func readPick() -> WijahaPracticePick? { read(WijahaPracticePick.self, item: pickAccount) }
    static func writePick(_ p: WijahaPracticePick) { write(p, item: pickAccount) }
    static func clearPick() { SecItemDelete(query(pickAccount) as CFDictionary) }

    /// The card with the widget's pick applied: what the widget, Siri and «ابدأ تدريباً» show and start.
    static func readPracticeAsShown() -> WijahaPracticeCard? { WijahaPracticeRules.applying(readPick(), to: readPractice()) }

    private static func read<T: Decodable>(_ type: T.Type, item: String) -> T? {
        var q = query(item)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        let d = JSONDecoder(); d.dateDecodingStrategy = .secondsSince1970
        return try? d.decode(T.self, from: data)
    }

    private static func write<T: Encodable>(_ value: T, item: String) {
        let e = JSONEncoder(); e.dateEncodingStrategy = .secondsSince1970
        guard let data = try? e.encode(value) else { return }
        let update: [String: Any] = [kSecValueData as String: data]
        if SecItemUpdate(query(item) as CFDictionary, update as CFDictionary) == errSecItemNotFound {
            var add = query(item)
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(add as CFDictionary, nil)
        }
    }

    static func clear() {
        SecItemDelete(query(account) as CFDictionary)
        SecItemDelete(query(eventsAccount) as CFDictionary)
        SecItemDelete(query(practiceAccount) as CFDictionary)
        clearPick()
    }
}

/// The page's own colours (src/index.css: --ink, --gold, --bg), not new ones.
enum WijahaPalette {
    static let ink = Color(red: 15 / 255, green: 27 / 255, blue: 51 / 255)
    static let deep = Color(red: 11 / 255, green: 19 / 255, blue: 36 / 255)
    static let gold = Color(red: 201 / 255, green: 166 / 255, blue: 107 / 255)

    static var field: LinearGradient {
        LinearGradient(colors: [ink, deep], startPoint: .topLeading, endPoint: .bottomTrailing)
    }
}
