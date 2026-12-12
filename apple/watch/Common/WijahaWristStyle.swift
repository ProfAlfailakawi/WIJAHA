import SwiftUI

// MARK: - وجاهة's identity on the watch
//
// The page's own tokens (src/index.css: --ink, --gold, --bg), the same values `WijahaPalette` gives the iPhone
// widgets: gold for a touch of colour on the black ground, ink for the card fill. No new colours.

enum WijahaWristStyle {
    static let gold = Color(red: 201 / 255, green: 166 / 255, blue: 107 / 255)
    static let ink = Color(red: 15 / 255, green: 27 / 255, blue: 51 / 255)
    static let deep = Color(red: 11 / 255, green: 19 / 255, blue: 36 / 255)
    /// A soft light gold for what is happening now.
    static let paper = Color(red: 242 / 255, green: 236 / 255, blue: 224 / 255)

    static var field: LinearGradient {
        LinearGradient(colors: [ink, deep], startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    static let stepSymbol = "list.number"
    static let requestsSymbol = "tray.full"
    static let practiceSymbol = "mic"
    static let timerSymbol = "timer"

    static func symbol(for day: WatchDay) -> String {
        switch day {
        case .waiting: return "iphone"
        case .signedOut: return "person.crop.circle.badge.exclamationmark"
        case .stale, .partial: return "clock.arrow.circlepath"
        case .weekend: return "sun.max"
        case .empty: return "calendar"
        case .finished: return "checkmark.circle"
        case .focus: return stepSymbol
        }
    }

    static let theme = WatchKitTheme(accent: gold, highlight: paper, card: ink.opacity(0.85))
}

/// The widget kinds, shared by the app (which reloads them) and the widget extension (which draws them).
enum WijahaWristKinds {
    static let next = "WijahaWatchNext"
    static let day = "WijahaWatchDay"
}
