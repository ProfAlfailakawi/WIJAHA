import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Control Center: «اسأل وجاهة» opens the home request box
//
// Compiled into the app and into the widget extension. The extension only draws the control; pressing it brings
// the app forward and the app runs `perform()`: the home screen with its request box ready. Nothing is written
// into the box and nothing is sent; the person types and presses send themselves.

@available(iOS 18.0, *)
struct OpenWijahaAskControlIntent: AppIntent {
    static var title: LocalizedStringResource = "افتح صندوق الطلب في وجاهة"
    static var description = IntentDescription("تفتح الرئيسية على صندوق الطلب لتكتب مناسبتك أو سؤالك بنفسك.")
    /// iOS 18–25. From iOS 26 `supportedModes` below is the declaration the system reads.
    static var openAppWhenRun = true
    /// Siri and Shortcuts already offer «اكتب طلباً في وجاهة»; this one backs the control only.
    static var isDiscoverable = false

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    init() {}

    func perform() async throws -> some IntentResult {
        #if !WIJAHA_WIDGETS_EXTENSION
        await MainActor.run { WijahaCompanion.shared.openAskBox() }
        #endif
        return .result()
    }
}
