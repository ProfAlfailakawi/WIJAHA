import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.backgroundColor = UIColor(named: "ShellBackground") ?? .systemBackground
        // SwiftUI shell (tab bar / sidebar) around the single Capacitor web view.
        #if DEBUG
        // Debug-only comparison switch: launch with `-NativeShellOff YES` to see the previous root.
        window?.rootViewController = UserDefaults.standard.bool(forKey: "NativeShellOff")
            ? MainViewController() : ShellHostingController()
        #else
        window?.rootViewController = ShellHostingController()
        #endif
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
        // Launched from a Home Screen quick action or a Spotlight result (see ShellModel).
        if let item = connectionOptions.shortcutItem { _ = ShellModel.handle(shortcut: item) }
        for activity in connectionOptions.userActivities { if !WijahaWatchLink.open(activity: activity) { _ = ShellModel.handle(activity: activity) } }
        for context in connectionOptions.urlContexts { _ = WijahaCompanion.shared.handle(url: context.url) }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        // wijaha://open/<screen> (widget) is the shell's own; every other URL (wijaha://auth, …) goes on as before.
        let others = URLContexts.filter { !WijahaCompanion.shared.handle(url: $0.url) }
        if !others.isEmpty { SceneDelegateProxy.shared.scene(scene, openURLContexts: others) }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        if WijahaWatchLink.open(activity: userActivity) { return }
        if ShellModel.handle(activity: userActivity) { return }
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(ShellModel.handle(shortcut: shortcutItem))
    }
}
