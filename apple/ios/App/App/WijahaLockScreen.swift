import SwiftUI

// MARK: - «شاشة القفل»: the one page for WIJAHA's cards (the shared look: `LiveScreenPage`)
//
// Opened from one row only: «المزيد» on the iPhone, the sidebar on iPad and an open Duo.

struct WijahaLockScreenPage: View {
    @StateObject private var model: LiveControlCenterModel

    init(english: Bool) {
        // Only the cards something actually sends: the exam and plan cards have no sender, so they get no switch.
        func say(_ ar: String, _ en: String) -> String { english ? en : ar }
        let kinds = [
            LiveControlKind(kind: WijahaCardKinds.eventDay, title: say("يوم الفعالية", "Event day"),
                            detail: say("الخطوة الحالية والوقت المتبقي", "The current step and the time left"), symbol: "calendar.badge.clock"),
            LiveControlKind(kind: WijahaCardKinds.practice, title: say("المحاكاة", "Practice simulation"),
                            detail: say("أثناء تدريبك على موقف", "While you practise a situation"), symbol: "play.fill", hasAlert: false),
            LiveControlKind(kind: WijahaCardKinds.speech, title: say("مؤقت الإلقاء", "Speech timer"),
                            detail: say("الوقت المتبقي لكلمتك", "The time left for your speech"), symbol: "timer", hasAlert: false)]
        _model = StateObject(wrappedValue: LiveControlCenterModel(kinds: kinds, settings: WijahaMoments.pageSettings(), english: english) {
            WijahaMoments.apply($0)
        })
    }

    var body: some View {
        let en = model.english
        LiveScreenPage(tint: Color("ShellAccent"),
                       summary: en ? "A card appears on your event day, and while you practise or time a speech."
                                   : "تظهر البطاقة يوم فعاليتك، وأثناء المحاكاة أو مؤقت الإلقاء.",
                       privacy: en ? "No names, answers or results." : "بلا أسماء ولا إجابات ولا نتائج.",
                       model: model) {
            sample(english: en)
        }
    }

    /// The real event-day card, with made-up steps.
    @ViewBuilder private func sample(english en: Bool) -> some View {
        if #available(iOS 16.2, *) {
            let now = Date()
            let titles = en ? ["Reception", "Opening words", "Closing"] : ["الاستقبال", "كلمة الافتتاح", "الختام"]
            LockScreenMoment(
                attributes: WijahaMomentAttributes(kind: WijahaCardKinds.eventDay, runId: "sample", titles: titles),
                state: WijahaMomentState(phase: .running, index: 1, count: 3, target: now.addingTimeInterval(12 * 60),
                                         since: now.addingTimeInterval(-20 * 60), until: now.addingTimeInterval(45 * 60), arabic: !en),
                stale: false)
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
    }
}

/// «شاشة القفل»: the one row that opens the page, the same in «المزيد» and the sidebar.
struct LockScreenRow: View {
    var body: some View {
        HStack(spacing: 12) {
            IconTile(symbol: "lock.iphone", neutral: true)
            Text(ShellText.say("شاشة القفل", "Lock Screen"))
            Spacer(minLength: 8)
        }
    }
}
