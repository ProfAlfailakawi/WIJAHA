import AppIntents
import SwiftUI
import WidgetKit

/// Control Center, the Lock Screen and the Action button: one press opens the request box.
@available(iOS 18.0, *)
struct WijahaAskControl: ControlWidget {
    static let kind = "com.dralfailakawi.wijaha.ask-control"

    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: Self.kind) {
            ControlWidgetButton(action: OpenWijahaAskControlIntent()) {
                Label("اسأل وجاهة", systemImage: "square.and.pencil")
            }
        }
        .displayName("اسأل وجاهة")
        .description("افتح صندوق الطلب في وجاهة. Open the WIJAHA request box.")
    }
}
