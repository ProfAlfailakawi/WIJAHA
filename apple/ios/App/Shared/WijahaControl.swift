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

// MARK: - Live Activity button: «إخفاء»

/// Ends the simulation's Live Activity on this device. The simulation itself goes on in the app; the next run starts a
/// new card. The app runs it (the extension compiles an empty body). Only the card's own push token is withdrawn from
/// the server; nothing is scored or deleted.
@available(iOS 17.0, *)
struct HideWijahaLiveActivityIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "إخفاء بطاقة المحاكاة"
    static var description = IntentDescription("تخفي بطاقة المحاكاة الجارية من شاشة القفل والجزيرة التفاعلية.")
    static var isDiscoverable = false

    init() {}

    func perform() async throws -> some IntentResult {
        #if !WIJAHA_WIDGETS_EXTENSION && canImport(ActivityKit)
        await WijahaLive.hide()
        #endif
        return .result()
    }
}

/// «إخفاء» on an event-day, plan or exam card: this card goes, the hide is remembered for this moment only. The app runs it
/// (the extension compiles an empty body). The server is told the card is gone; nothing is scored or deleted.
@available(iOS 17.0, *)
struct HideWijahaMomentIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "إخفاء البطاقة"
    static var description = IntentDescription("تخفي بطاقة يوم الفعالية أو الخطة أو الاختبار من شاشة القفل والجزيرة التفاعلية.")
    static var isDiscoverable = false

    @Parameter(title: "النوع") var kind: String

    init() { kind = "" }
    init(kind: String) { self.kind = kind }

    func perform() async throws -> some IntentResult {
        #if !WIJAHA_WIDGETS_EXTENSION && canImport(ActivityKit)
        await WijahaMoments.hide(kind: kind)
        #endif
        return .result()
    }
}
