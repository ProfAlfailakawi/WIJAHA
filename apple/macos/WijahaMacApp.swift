import AppKit
import SwiftUI

@main
struct WijahaMacApp: App {
    static let menuBarKey = "wijaha.mac.menuBarStatus"
    @State private var showsMenuBar = UserDefaults.standard.object(forKey: WijahaMacApp.menuBarKey) as? Bool ?? true

    init() {
        // The shared screens' identity (colours, address, cache) and the results list, before any window.
        _ = WijahaNative.shared
        _ = WMacResultsStore.shared
        WMacAppearance.apply(UserDefaults.standard.string(forKey: WMacAppearance.key))
    }

    var body: some Scene {
        WindowGroup(id: "main") {
            WMacWindow()
                .frame(minWidth: 980, minHeight: 640)
        }
        .defaultSize(width: 1320, height: 860)
        .windowToolbarStyle(.unified)
        .commands { WMacCommands() }

        Settings { WMacSettings(showsMenuBar: $showsMenuBar) }

        // «وجاهة الآن»: the simulation in progress, else the latest result, while the app is open.
        MenuBarExtra(isInserted: $showsMenuBar) {
            WMacMenuBarStatus()
        } label: {
            WMacMenuBarLabel()
        }
        .menuBarExtraStyle(.window)
    }
}

// MARK: - Appearance: auto / light / dark (the native screens and the page follow it together)

enum WMacAppearance {
    static let key = "wijaha.mac.theme"
    @MainActor
    static func apply(_ raw: String?) {
        switch KitThemeMode.from(raw) {
        case .light: NSApp?.appearance = NSAppearance(named: .aqua)
        case .dark: NSApp?.appearance = NSAppearance(named: .darkAqua)
        case .auto: NSApp?.appearance = nil
        }
    }
}

// MARK: - Menu bar

struct WMacCommands: Commands {
    @FocusedObject private var model: WMacWindowModel?

    private func say(_ ar: String, _ en: String) -> String { KitConfig.say(ar, en) }

    /// ⌘1…⌘9, in the sidebar's order.
    private var shortcuts: [(WMacSection, String, String, KeyEquivalent)] {
        [(.home, "الرئيسية", "Home", "1"), (.practice, "المحاكاة", "Practice", "2"), (.results, "نتائجي", "My results", "3"),
         (.projects, "مشاريعي", "My projects", "4"), (.tools, "كل الأدوات", "All tools", "5"),
         (.tool("/voice"), "محاكاة صوتية", "Voice practice", "6"), (.tool("/posture"), "لغة الجسد", "Body language", "7"),
         (.tool("/photo-check"), "فحص الصورة", "Photo check", "8"), (.account, "الحساب والإعدادات", "Account & settings", "9")]
    }

    var body: some Commands {
        CommandGroup(replacing: .printItem) {
            Button(say("طباعة الصفحة…", "Print page…")) { model?.printPage() }
                .keyboardShortcut("p").disabled(model?.showsPage != true)
        }
        CommandGroup(after: .pasteboard) {
            Divider()
            Button(say("بحث…", "Find…")) { model?.find() }.keyboardShortcut("f").disabled(model == nil)
        }
        CommandMenu(say("انتقال", "Go")) {
            ForEach(shortcuts, id: \.1) { s in
                Button(say(s.1, s.2)) { model?.select(s.0) }.keyboardShortcut(s.3).disabled(model == nil)
            }
            Divider()
            Button(say("السابق", "Back")) { model?.goBack() }.keyboardShortcut("[").disabled(model?.canGoBack != true || model?.showsPage != true)
            Button(say("التالي", "Forward")) { model?.goForward() }.keyboardShortcut("]").disabled(model?.canGoForward != true || model?.showsPage != true)
            Button(say("تحديث", "Refresh")) { model?.reload() }.keyboardShortcut("r").disabled(model == nil)
            Button(say("العودة إلى شاشة التطبيق", "Back to the app screen")) { model?.backToNative() }
                .keyboardShortcut(.escape, modifiers: .command).disabled(model?.pageOverNative != true)
        }
        CommandMenu(say("الحساب", "Account")) {
            Button(say("الدخول بحساب Google…", "Sign in with Google…")) { model?.startSignIn() }
                .disabled(model == nil || WijahaNative.shared.isSignedIn)
            Button(say("الحساب والإعدادات", "Account & settings")) { model?.select(.account) }
                .disabled(model == nil || !WijahaNative.shared.isSignedIn)
        }
    }
}

// MARK: - Settings (⌘,)

struct WMacSettings: View {
    @AppStorage(WMacAppearance.key) private var theme = KitThemeMode.auto.rawValue
    @Binding var showsMenuBar: Bool
    @ObservedObject private var native = WijahaNative.shared
    private var ar: Bool { native.arabic }

    var body: some View {
        Form {
            Section {
                Picker(ar ? "المظهر" : "Appearance", selection: $theme) {
                    ForEach(KitThemeMode.allCases) { m in
                        Text(ar ? m.title : (m == .auto ? "Automatic" : m == .light ? "Light" : "Dark")).tag(m.rawValue)
                    }
                }
                .pickerStyle(.radioGroup)
                Text(ar ? "«تلقائي» يتبع مظهر الـMac، والصفحات تتبع اختيارك." : "Automatic follows your Mac; the pages follow your choice.")
                    .font(.caption).foregroundStyle(.secondary)
            }
            Section(ar ? "شريط القوائم" : "Menu bar") {
                Toggle(ar ? "إظهار «وجاهة الآن» في شريط القوائم" : "Show “WIJAHA now” in the menu bar", isOn: $showsMenuBar)
            }
            Section(ar ? "الحساب" : "Account") {
                LabeledContent(ar ? "الحالة" : "Status") {
                    Text(native.isSignedIn ? (ar ? "داخل الحساب" : "Signed in") : (ar ? "زائر" : "Visitor"))
                }
                Text(ar ? "الدخول بحساب Google يتم في نافذة النظام الآمنة، ولا يحفظ التطبيق كلمة مرورك." :
                        "Google sign-in runs in the system's secure sheet; the app never stores your password.")
                    .font(.caption).foregroundStyle(.secondary)
            }
            Section(ar ? "اللغة" : "Language") {
                Text(ar ? "لغة التطبيق تتبع اختيارك في الموقع (عربي أو إنجليزي)." : "The app's language follows your choice on the site (Arabic or English).")
                    .font(.caption).foregroundStyle(.secondary)
            }
        }
        .formStyle(.grouped)
        .frame(width: 460)
        .onChange(of: showsMenuBar) { value in
            UserDefaults.standard.set(value, forKey: WijahaMacApp.menuBarKey)
        }
        .environment(\.layoutDirection, ar ? .rightToLeft : .leftToRight)
        .onChange(of: theme) { _, v in WMacAppearance.apply(v) }
    }
}
