import Foundation

// MARK: - Notification buttons: the words and the rules (Foundation only, so the unit tests run them)
//
// The notification's own text is chosen by whoever sends it and stays generic (the Dec 2026 privacy decision: words and
// counts, never names, titles, venues or scores). The buttons add nothing to it. «فتح» only opens the app. «ذكّرني بعد 10»
// schedules one more notification ten minutes later with a fixed generic line; it never copies the original text, so
// nothing the first one said can reappear on the Lock Screen. Neither button changes any data.

enum WijahaNotificationRules {
    static let categoryID = "WIJAHA_ALERT"
    static let eventStartPrefix = "wijaha.eventday."
    static let openAction = "open"
    static let remindAction = "remind10"
    static let remindAfter: TimeInterval = 10 * 60
    static let remindPrefix = "wijaha.remind."

    static func openTitle(arabic: Bool) -> String { arabic ? "فتح" : "Open" }
    static func remindTitle(arabic: Bool) -> String { arabic ? "ذكّرني بعد 10" : "Remind me in 10" }
    static func hiddenPlaceholder(arabic: Bool) -> String { arabic ? "إشعار جديد" : "New notification" }

    /// The only text a reminder ever carries.
    static func reminderTitle(arabic: Bool) -> String { arabic ? "تذكير من وجاهة" : "A reminder from WIJAHA" }
    static func reminderBody(arabic: Bool) -> String { arabic ? "افتح التطبيق للمتابعة." : "Open the app to continue." }

    /// A stable, per-run id lets a page re-sync replace its pending local reminder without making duplicates.
    static func eventStartID(for runId: String) -> String? {
        guard WijahaMomentMessage.isRunId(runId) else { return nil }
        return eventStartPrefix + runId
    }

    static func isEventStartID(_ id: String) -> Bool { id.hasPrefix(eventStartPrefix) }

    /// The screen a notification may name (`destination` in its payload): only the app's own destinations, never a path or a record.
    static func destination(_ userInfo: [AnyHashable: Any]) -> String? {
        guard let id = userInfo["destination"] as? String, WijahaLink.routes[id] != nil else { return nil }
        return id
    }

    /// A reminder's identifier: one pending reminder per original notification, so a second tap replaces the first.
    static func reminderID(for original: String) -> String {
        let safe = original.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) || $0 == "-" || $0 == "." }
        return remindPrefix + String(String.UnicodeScalarView(safe)).prefix(64)
    }
}
