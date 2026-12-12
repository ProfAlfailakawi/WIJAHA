import Foundation

// MARK: - The wrist's words (وجاهة)
//
// Arabic first, with English; short lines for a glance; Latin digits. Everything here is a fixed word or a number:
// no guest, no title typed by the person, no project title, no score. The step names come from the page's own
// catalogue and are the only free text, clipped by the kit.

struct WijahaWristText {
    let arabic: Bool

    static var current: WijahaWristText {
        WijahaWristText(arabic: (Bundle.main.preferredLocalizations.first ?? "ar").hasPrefix("ar"))
    }

    var appName: String { arabic ? "وجاهة" : "WIJAHA" }

    var kit: WatchKitWords {
        WatchKitWords(arabic: arabic, appName: appName, nothingToday: nothingToday, nothingShort: nothingShort,
                      dayDone: eventDone, holiday: arabic ? "عطلة" : "It's a day off")
    }

    // States
    var nothingToday: String { arabic ? "لا فعالية اليوم" : "No event today" }
    var nothingShort: String { arabic ? "لا فعالية" : "No event" }
    var eventDone: String { arabic ? "انتهت الفعالية" : "The event is over" }
    var waiting: String { arabic ? "افتح وجاهة على الآيفون" : "Open WIJAHA on your iPhone" }
    var waitingDetail: String { arabic ? "تصل قراءتك إلى الساعة بعد أول فتح." : "Your reading comes over after you open it once." }
    var stale: String { arabic ? "لم تصل قراءة اليوم بعد" : "Today's reading hasn't arrived" }
    var staleDetail: String { arabic ? "افتح وجاهة على الآيفون لتصل." : "Open WIJAHA on your iPhone to bring it over." }
    var signIn: String { kit.signIn }
    var openOnPhone: String { kit.openOnPhone }
    var openPhoneShort: String { kit.openPhoneShort }
    func lastUpdate(_ when: String) -> String { kit.lastUpdate(when) }

    func card(for day: WatchDay, now: Date, zone: TimeZone) -> WatchKitWords.Lines? {
        switch day {
        case .waiting: return .init(title: waiting, detail: waitingDetail, footnote: nil)
        case .stale(let read): return .init(title: stale, detail: staleDetail, footnote: lastUpdate(kit.when(read, now: now, zone: zone)))
        default: return kit.card(for: day, now: now, zone: zone)
        }
    }

    func shortLine(for day: WatchDay) -> String {
        switch day {
        case .waiting, .stale, .partial: return openPhoneShort
        default: return kit.shortLine(for: day)
        }
    }

    // Event day
    var eventTitle: String { arabic ? "يوم الفعالية" : "Event day" }
    func step(_ n: Int, of total: Int) -> String { kit.step(n, of: total) }
    var stepEnds: String { arabic ? "تنتهي بعد" : "Ends in" }
    var startsIn: String { arabic ? "تبدأ بعد" : "Starts in" }
    var nextStepIn: String { arabic ? "الخطوة التالية بعد" : "Next step in" }
    var eventStartsIn: String { arabic ? "الفعالية تبدأ بعد" : "Event starts in" }
    func next(_ title: String) -> String { arabic ? "التالية: \(title)" : "Next: \(title)" }
    func delay(_ minutes: Int) -> String {
        if minutes == 0 { return "" }
        let m = abs(minutes)
        if arabic { return minutes > 0 ? "تأخير \(m) د" : "تقديم \(m) د" }
        return minutes > 0 ? "Delay \(m) min" : "Ahead \(m) min"
    }
    var readOnly: String { arabic ? "التأخير والتالي من الآيفون" : "Delay and next are on the iPhone" }

    // Counts and the three-item checklist
    var requestsTitle: String { arabic ? "طلبات جديدة" : "New requests" }
    func requests(_ n: Int) -> String { arabic ? "طلبات جديدة: \(WatchWaiting.shown(n))" : "\(WatchWaiting.shown(n)) new requests" }
    var prepTitle: String { arabic ? "تجهيزك" : "Your prep" }
    func practiceToday(_ done: Bool) -> String { arabic ? (done ? "تدريب اليوم: تم" : "تدريب اليوم: لم يبدأ") : (done ? "Practice today: done" : "Practice today: not yet") }
    func streak(_ n: Int) -> String { arabic ? "سلسلة التدريب: \(n)" : "Practice streak: \(n)" }
    func projects(_ n: Int) -> String { arabic ? "مشاريعك: \(n)" : "Your projects: \(n)" }
    var practiceShort: String { arabic ? "تدريب" : "Practice" }

    // Speaking timer
    var trainerTitle: String { arabic ? "مؤقت الإلقاء" : "Speaking timer" }
    func target(_ clock: String) -> String { arabic ? "الهدف \(clock)" : "Target \(clock)" }
    var start: String { arabic ? "ابدأ" : "Start" }
    var stop: String { arabic ? "أوقف" : "Stop" }
    func minutes(_ n: Int) -> String { arabic ? "\(n) د" : "\(n) min" }
    var overTime: String { arabic ? "تجاوزت الوقت" : "Over time" }
    var sessionDone: String { arabic ? "انتهى التدريب" : "Practice finished" }
    var sessionDoneDetail: String { arabic ? "تابع على الآيفون." : "Continue on the iPhone." }

    // Widget gallery
    var nextName: String { arabic ? "وجاهة" : "WIJAHA" }
    var nextDescription: String { arabic ? "خطوة الفعالية الآن، أو طلباتك الجديدة، أو تدريب اليوم." : "The event step now, your new requests, or today's practice." }
    var dayName: String { arabic ? "يوم الفعالية" : "Event day" }
    var dayDescription: String { arabic ? "تصعد في المجموعة الذكية عند اقتراب فعاليتك." : "Rises in the Smart Stack as your event nears." }

    // Small helpers
    func stepFace(_ e: WijahaEventNow) -> String { step(e.number, of: e.total) }
    func clock(_ seconds: TimeInterval) -> String {
        let s = Int(max(seconds, 0)); return String(format: "%d:%02d", s / 60, s % 60)
    }
}
