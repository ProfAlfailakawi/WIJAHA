import Foundation

// MARK: - Sample readings for the gallery and for review on a simulator (never real data, never sent anywhere)

enum WijahaWristSample {
    /// A catalogue-style run sheet: twelve steps of ten minutes, the fourth running at `now`.
    static func steps(at now: Date, arabic: Bool) -> [WijahaEventStep] {
        let names = arabic
            ? ["جاهزية القاعة", "إحاطة الفريق", "وصول المدعوين", "الاصطفاف", "وصول الضيف الرئيسي", "الاصطحاب", "الكلمات", "الضيافة", "الصور التذكارية", "التوديع", "ختام الفعالية", "الإغلاق"]
            : ["Hall ready", "Team briefing", "Invitees arrive", "Line-up", "Principal guest arrives", "Escort", "Speeches", "Refreshments", "Group photo", "Farewell", "Close", "Wrap-up"]
        let first = now.addingTimeInterval(-(3 * 600 + 240))
        return names.enumerated().map { i, n in
            let s = first.addingTimeInterval(TimeInterval(i * 600))
            return WijahaEventStep(title: n, start: s, end: s.addingTimeInterval(600))
        }
    }

    static func snapshot(_ name: String, at now: Date, arabic: Bool = true) -> WatchSnapshot? {
        let zone = TimeZone.current
        switch name {
        case "waiting": return nil
        case "signedout": return .signedOut(at: now, zone: zone)
        case "stale":
            let y = now.addingTimeInterval(-26 * 3600)
            return WijahaWristBuilder.snapshot(steps: [], facts: WijahaWristFacts(projects: 2), readAt: y, now: y, zone: zone)
        case "event":
            return WijahaWristBuilder.snapshot(steps: steps(at: now, arabic: arabic), facts: WijahaWristFacts(delayMin: 10, projects: 2, practisedToday: true, streak: 4),
                                               readAt: now, now: now, zone: zone)
        case "requests":
            return WijahaWristBuilder.snapshot(steps: [], facts: WijahaWristFacts(newRequests: 3, projects: 1, practisedToday: false, streak: 0), readAt: now, now: now, zone: zone)
        default:
            return WijahaWristBuilder.snapshot(steps: [], facts: WijahaWristFacts(projects: 3, practisedToday: true, streak: 5), readAt: now, now: now, zone: zone)
        }
    }
}
