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

    private static func query() -> [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                kSecAttrService as String: service,
                                kSecAttrAccount as String: account]
        if let g = accessGroup { q[kSecAttrAccessGroup as String] = g }
        return q
    }

    static func readBriefing() -> WijahaBriefing? {
        var q = query()
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        let d = JSONDecoder(); d.dateDecodingStrategy = .secondsSince1970
        return try? d.decode(WijahaBriefing.self, from: data)
    }

    static func writeBriefing(_ b: WijahaBriefing) {
        let e = JSONEncoder(); e.dateEncodingStrategy = .secondsSince1970
        guard let data = try? e.encode(b) else { return }
        let update: [String: Any] = [kSecValueData as String: data]
        if SecItemUpdate(query() as CFDictionary, update as CFDictionary) == errSecItemNotFound {
            var add = query()
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(add as CFDictionary, nil)
        }
    }

    static func clear() { SecItemDelete(query() as CFDictionary) }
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
