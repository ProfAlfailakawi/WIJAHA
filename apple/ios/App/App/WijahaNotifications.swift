import UIKit
@preconcurrency import UserNotifications

/// Action buttons on the app's notifications: «فتح» and «ذكّرني بعد 10». A notification carries them only when it is marked
/// with the category `WIJAHA_ALERT` (`aps.category`, or `categoryIdentifier` for a local one); any other shows none, as before.
/// Capacitor's own handler stays the delegate: it still gets every tap; this wrapper only answers its own buttons.
/// The rules and words are `WijahaNotificationRules`; neither button changes data.
@MainActor
final class WijahaNotifications: NSObject, UNUserNotificationCenterDelegate {
    static let shared = WijahaNotifications()

    nonisolated(unsafe) private weak var inner: UNUserNotificationCenterDelegate?

    static func registerCategories() {
        let arabic = (Locale.preferredLanguages.first ?? "ar").hasPrefix("ar")
        let open = UNNotificationAction(identifier: WijahaNotificationRules.openAction, title: WijahaNotificationRules.openTitle(arabic: arabic), options: [.foreground])
        let remind = UNNotificationAction(identifier: WijahaNotificationRules.remindAction, title: WijahaNotificationRules.remindTitle(arabic: arabic), options: [])
        let category = UNNotificationCategory(identifier: WijahaNotificationRules.categoryID, actions: [open, remind], intentIdentifiers: [],
                                              hiddenPreviewsBodyPlaceholder: WijahaNotificationRules.hiddenPlaceholder(arabic: arabic), options: [])
        let center = UNUserNotificationCenter.current()
        center.getNotificationCategories { existing in
            var all = existing.filter { $0.identifier != WijahaNotificationRules.categoryID }
            all.insert(category)
            center.setNotificationCategories(all)
        }
    }

    private var observing = false

    /// Called at launch (AppDelegate), so a tap on «ذكّرني بعد 10» that launches a killed app is answered, and again whenever the
    /// app becomes active and from the page updates: Capacitor's router may take the delegate after launch, and each call
    /// wraps whoever holds it then (Capacitor's handler stays the inner delegate and still gets every other tap). Idempotent.
    func installIfNeeded() {
        let center = UNUserNotificationCenter.current()
        if let current = center.delegate, current !== self { inner = current }
        if center.delegate !== self { center.delegate = self }
        guard !observing else { return }
        observing = true
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.installIfNeeded() }
        }
        // Capacitor's bridge sets its router a moment after launch: wrap it again once it has.
        for delay in [0.5, 2.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.installIfNeeded() }
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        let target = inner
        nonisolated(unsafe) let done = completionHandler
        if let target, target.responds(to: #selector(UNUserNotificationCenterDelegate.userNotificationCenter(_:willPresent:withCompletionHandler:))) {
            target.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: done)
        } else {
            done([.banner, .list])
        }
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let userInfo = response.notification.request.content.userInfo
        let original = response.notification.request.identifier
        // Only the screen name crosses to the main actor: a plain string, never the notification's own text.
        let destination = WijahaNotificationRules.destination(userInfo)
        nonisolated(unsafe) let done = completionHandler
        switch response.actionIdentifier {
        case WijahaNotificationRules.remindAction:
            Task { @MainActor in
                Self.scheduleReminder(for: original, destination: destination)
                done()
            }
        case WijahaNotificationRules.openAction:
            DispatchQueue.main.async {
                if let id = destination { _ = WijahaCompanion.shared.handle(url: WijahaLink.url(id)) }
                done()
            }
        default:
            let target = inner
            if let target, target.responds(to: #selector(UNUserNotificationCenterDelegate.userNotificationCenter(_:didReceive:withCompletionHandler:))) {
                target.userNotificationCenter?(center, didReceive: response, withCompletionHandler: done)
            } else { done() }
        }
    }

    /// One more notification in ten minutes, with the fixed generic line (never the original's text), keeping only the
    /// destination id when it is one of the app's own.
    @MainActor
    private static func scheduleReminder(for original: String, destination: String?) {
        let arabic = WijahaNative.shared.arabic
        let content = UNMutableNotificationContent()
        content.title = WijahaNotificationRules.reminderTitle(arabic: arabic)
        content.body = WijahaNotificationRules.reminderBody(arabic: arabic)
        content.categoryIdentifier = WijahaNotificationRules.categoryID
        if let id = destination { content.userInfo = ["destination": id] }
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: WijahaNotificationRules.remindAfter, repeats: false)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: WijahaNotificationRules.reminderID(for: original), content: content, trigger: trigger)) { _ in }
    }
}
