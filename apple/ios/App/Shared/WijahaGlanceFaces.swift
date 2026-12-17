import SwiftUI

// MARK: - The widgets' faces: «بطاقة الدعوة»
//
// An engraved invitation: ivory paper by day, navy by night, a double gold hairline with cut corners, a round seal that
// holds the count of days, and on the day a gold thread with a lozenge for each step of the programme.
// No WidgetKit here, so the tests can draw every state.

struct WInk {
    let paper, surface, ink, muted, gold, goldText: Color
    private static func hex(_ v: UInt32) -> Color {
        Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
    /// The values of DESIGN.md (--bg, --surface, --ink, --ink-3, --gold, --gold-ink), day and night.
    static let day = WInk(paper: hex(0xF5F0E6), surface: hex(0xFFFDF8), ink: hex(0x0F1B33), muted: hex(0x5A6377), gold: hex(0xA8834A), goldText: hex(0x6E5126))
    static let night = WInk(paper: hex(0x0B1324), surface: hex(0x111C33), ink: hex(0xF2ECE0), muted: hex(0xA0A7B6), gold: hex(0xC9A66B), goldText: hex(0xDCC08C))
    static func of(_ scheme: ColorScheme) -> WInk { scheme == .dark ? night : day }
}

/// A rectangle whose corners are cut inwards, as on an engraved card.
struct WCardBorder: Shape {
    var notch: CGFloat
    func path(in r: CGRect) -> Path {
        var p = Path()
        let n = min(notch, min(r.width, r.height) / 4)
        p.move(to: CGPoint(x: r.minX + n, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX - n, y: r.minY))
        p.addQuadCurve(to: CGPoint(x: r.maxX, y: r.minY + n), control: CGPoint(x: r.maxX - n, y: r.minY + n))
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY - n))
        p.addQuadCurve(to: CGPoint(x: r.maxX - n, y: r.maxY), control: CGPoint(x: r.maxX - n, y: r.maxY - n))
        p.addLine(to: CGPoint(x: r.minX + n, y: r.maxY))
        p.addQuadCurve(to: CGPoint(x: r.minX, y: r.maxY - n), control: CGPoint(x: r.minX + n, y: r.maxY - n))
        p.addLine(to: CGPoint(x: r.minX, y: r.minY + n))
        p.addQuadCurve(to: CGPoint(x: r.minX + n, y: r.minY), control: CGPoint(x: r.minX + n, y: r.minY + n))
        p.closeSubpath()
        return p
    }
}

/// The paper and its two gold rules.
struct WInvitationPaper: View {
    let ink: WInk
    var body: some View {
        ZStack {
            ink.paper
            WCardBorder(notch: 14).fill(ink.surface).padding(5)
            WCardBorder(notch: 14).stroke(ink.gold, lineWidth: 1).padding(5)
            WCardBorder(notch: 11).stroke(ink.gold.opacity(0.45), lineWidth: 0.5).padding(8.5)
        }
    }
}

private struct WLozenge: View {
    var filled: Bool
    var color: Color
    var size: CGFloat = 7
    var body: some View {
        Rectangle()
            .fill(filled ? color : Color.clear)
            .overlay(Rectangle().strokeBorder(color, lineWidth: 1))
            .frame(width: size, height: size)
            .rotationEffect(.degrees(45))
            .frame(width: size * 1.5, height: size * 1.5)
    }
}

/// The seal: a fine dotted ring; on the day its gold arc is the programme already passed.
struct WSeal<Content: View>: View {
    let ink: WInk
    var progress: Double? = nil
    @ViewBuilder var content: Content
    var body: some View {
        ZStack {
            Circle().stroke(ink.gold.opacity(0.55), style: StrokeStyle(lineWidth: 3, lineCap: .round, dash: [0.1, 6]))
            Circle().stroke(ink.gold.opacity(0.6), lineWidth: 0.75).padding(5)
            if let progress {
                Circle().trim(from: 0, to: progress).stroke(ink.gold, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                    .rotationEffect(.degrees(-90)).padding(5)
            }
            content.padding(9)
        }
        .aspectRatio(1, contentMode: .fit)
    }
}

enum WFaceSize: CaseIterable { case small, medium, large }

private struct WFootnote: View {
    let g: WEventGlance
    let ink: WInk
    var body: some View {
        if g.fellBack {
            line("arrow.uturn.backward", WEventWords.say("اختيارك لم يعد محفوظاً", "Your choice is gone", g.arabic))
        } else if g.age == .old {
            line("clock.arrow.circlepath", WEventWords.old(g.checkedAt, now: g.at, g.arabic))
        } else if g.plan.delayMin > 0, g.phase != .done {
            line("plus.circle", WEventWords.say("تأخير \(g.plan.delayMin) د", "\(g.plan.delayMin) min late", g.arabic))
        }
    }
    private func line(_ symbol: String, _ text: String) -> some View {
        HStack(spacing: 3) {
            Image(systemName: symbol)
            Text(text).lineLimit(1).minimumScaleFactor(0.7)
        }
        .font(.caption2).foregroundStyle(ink.muted)
    }
}

private struct WHeading: View {
    let g: WEventGlance
    let ink: WInk
    var body: some View {
        HStack(spacing: 4) {
            WLozenge(filled: true, color: ink.gold, size: 5)
            Text(WEventWords.template(g.plan.templateId, g.arabic))
                .font(.caption.weight(.bold)).foregroundStyle(ink.goldText).lineLimit(1).minimumScaleFactor(0.75)
        }
    }
}

/// What sits inside the seal: the days left, the countdown of the day, or a check.
private struct WSealFace: View {
    let g: WEventGlance
    let ink: WInk
    var body: some View {
        VStack(spacing: 0) {
            switch g.phase {
            case .ahead:
                Text("\(g.days)").font(.system(size: 34, weight: .bold, design: .serif)).monospacedDigit().foregroundStyle(ink.ink)
                    .lineLimit(1).minimumScaleFactor(0.5)
                Text(WEventWords.dayUnit(g.days, g.arabic)).font(.caption2.weight(.semibold)).foregroundStyle(ink.muted)
            case .done:
                Image(systemName: "checkmark").font(.title.weight(.semibold)).foregroundStyle(ink.goldText)
            default:
                if let target = g.target {
                    Text(target, style: .timer).font(.system(size: 18, weight: .bold, design: .serif)).monospacedDigit()
                        .foregroundStyle(ink.ink).multilineTextAlignment(.center).lineLimit(1).minimumScaleFactor(0.5)
                    Text(g.phase == .running ? WEventWords.say("تنتهي", "ends", g.arabic) : WEventWords.say("تبدأ", "starts", g.arabic))
                        .font(.caption2).foregroundStyle(ink.muted)
                }
            }
        }
    }
}

/// «ما فعاليتي القادمة؟»
struct WEventFace: View {
    let g: WEventGlance
    var size: WFaceSize = .small
    let ink: WInk

    private var dayLine: String { WEventWords.day(g.plan.start, g.arabic) }
    private var timeLine: String { WEventWords.time(g.plan.start, g.arabic) }
    private var progress: Double? { g.onTheDay && g.age == .fresh ? g.progress : nil }

    var body: some View {
        Group {
            if size == .small { small } else { medium }
        }
        .opacity(g.age == .old && g.onTheDay ? 0.75 : 1)
        .environment(\.layoutDirection, g.arabic ? .rightToLeft : .leftToRight)
    }

    private var small: some View {
        VStack(spacing: 4) {
            WHeading(g: g, ink: ink)
            WSeal(ink: ink, progress: progress) { WSealFace(g: g, ink: ink) }.frame(maxHeight: .infinity)
            if g.phase == .done {
                Text(WEventWords.phase(g)).font(.caption.weight(.semibold)).foregroundStyle(ink.ink)
            } else {
                Text(g.onTheDay ? WEventWords.say("اليوم · \(timeLine)", "Today · \(timeLine)", g.arabic) : dayLine)
                    .font(.caption2.weight(.semibold)).foregroundStyle(ink.ink).lineLimit(1).minimumScaleFactor(0.7)
            }
            WFootnote(g: g, ink: ink)
        }
    }

    private var medium: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 5) {
                WHeading(g: g, ink: ink)
                Spacer(minLength: 0)
                Text(g.phase == .done ? WEventWords.phase(g) : WEventWords.countdown(days: g.days, g.arabic))
                    .font(.system(.title2, design: .serif).weight(.bold)).foregroundStyle(ink.ink).lineLimit(1).minimumScaleFactor(0.7)
                Text(dayLine).font(.caption.weight(.semibold)).foregroundStyle(ink.ink).lineLimit(1).minimumScaleFactor(0.8)
                Text(timeLine).font(.caption.monospacedDigit()).foregroundStyle(ink.muted)
                Spacer(minLength: 0)
                WFootnote(g: g, ink: ink)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            WSeal(ink: ink, progress: progress) { WSealFace(g: g, ink: ink) }.frame(width: 104)
        }
    }
}

/// «ما برنامج الفعالية؟»: what is still to prepare before the day, and the current and next step on it.
struct WProgrammeFace: View {
    let g: WEventGlance
    var size: WFaceSize = .medium
    let ink: WInk

    private var preparing: Bool { g.phase == .ahead }

    var body: some View {
        VStack(alignment: .leading, spacing: size == .large ? 8 : 4) {
            HStack(spacing: 6) {
                WHeading(g: g, ink: ink)
                Spacer(minLength: 0)
                Text(g.phase == .done ? WEventWords.phase(g) : WEventWords.countdown(days: g.days, g.arabic))
                    .font(.caption.weight(.semibold)).foregroundStyle(ink.ink).lineLimit(1)
            }
            Rectangle().fill(ink.gold.opacity(0.5)).frame(height: 0.5)
            if preparing { preparations } else if g.phase == .done { finished } else { programme }
            Spacer(minLength: 0)
            WFootnote(g: g, ink: ink)
        }
        .opacity(g.age == .old && g.onTheDay ? 0.75 : 1)
        .environment(\.layoutDirection, g.arabic ? .rightToLeft : .leftToRight)
    }

    private var finished: some View {
        HStack(spacing: 6) {
            Image(systemName: "checkmark.seal").font(.title2).foregroundStyle(ink.goldText)
            Text(WEventWords.say("انتهى البرنامج", "The programme is over", g.arabic)).font(.headline).foregroundStyle(ink.ink)
        }
        .frame(maxWidth: .infinity, alignment: .center)
        .padding(.top, 8)
    }

    @ViewBuilder private var preparations: some View {
        if let missing = g.plan.missing {
            Text(WEventWords.left(missing.count, g.arabic)).font(.subheadline.weight(.bold)).foregroundStyle(ink.ink)
            if missing.isEmpty {
                Text(WEventWords.say("يبدأ البرنامج \(WEventWords.time(g.plan.since, true))", "Programme starts \(WEventWords.time(g.plan.since, false))", g.arabic))
                    .font(.caption).foregroundStyle(ink.muted)
            } else {
                let limit = size == .large ? 8 : 4
                LazyVGrid(columns: [GridItem(.flexible(), alignment: .leading), GridItem(.flexible(), alignment: .leading)], alignment: .leading, spacing: size == .large ? 10 : 3) {
                    ForEach(Array(missing.prefix(limit)), id: \.self) { id in
                        HStack(spacing: 4) {
                            WLozenge(filled: false, color: ink.gold)
                            Text(WEventWords.field(id, g.arabic)).font(.caption).foregroundStyle(ink.ink).lineLimit(1).minimumScaleFactor(0.75)
                        }
                    }
                }
                if missing.count > limit { Text("+\(missing.count - limit)").font(.caption2).foregroundStyle(ink.muted) }
            }
            if size == .large {
                Rectangle().fill(ink.gold.opacity(0.5)).frame(height: 0.5).padding(.vertical, 2)
                Text(WEventWords.say("البرنامج", "Programme", g.arabic)).font(.caption.weight(.semibold)).foregroundStyle(ink.goldText)
                thread(from: 0, rows: missing.count > 4 ? 4 : 5)
            }
        } else {
            thread(from: 0, rows: size == .large ? 8 : 3)
        }
    }

    @ViewBuilder private var programme: some View {
        let rows = size == .large ? 7 : (g.age == .old || g.fellBack || g.plan.delayMin > 0 ? 2 : 3)
        let focus = g.current ?? g.next ?? 0
        // The large card keeps one finished step above the current one, for the place in the day.
        thread(from: min(max(0, focus - (size == .large ? 1 : 0)), max(0, g.plan.steps.count - rows)), rows: rows)
    }

    private func thread(from first: Int, rows: Int) -> some View {
        let shown = Array(g.plan.steps.enumerated()).dropFirst(first).prefix(rows)
        return VStack(alignment: .leading, spacing: size == .large ? 9 : 3) {
            ForEach(Array(shown), id: \.offset) { i, step in
                let now = g.current == i
                let past = step.end <= g.at
                HStack(spacing: 6) {
                    WLozenge(filled: now || past, color: past && !now ? ink.gold.opacity(0.5) : ink.gold)
                    Text(WEventWords.time(step.start, g.arabic)).font(.caption2.monospacedDigit()).foregroundStyle(ink.muted)
                        .lineLimit(1).fixedSize()
                    Text(step.title).font(now ? .caption.weight(.bold) : .caption)
                        .foregroundStyle(past && !now ? ink.muted : ink.ink).lineLimit(size == .large ? 2 : 1)
                    Spacer(minLength: 0)
                    if now, let target = g.target {
                        Text(target, style: .timer).font(.caption2.weight(.bold).monospacedDigit()).foregroundStyle(ink.goldText)
                            .multilineTextAlignment(.trailing).frame(width: 46)
                    }
                }
            }
        }
    }
}

/// Lock Screen: a number or a sentence, never a name.
struct WEventAccessory: View {
    enum Kind { case circular, rectangular, inline }
    let g: WEventGlance
    let kind: Kind

    private var title: String { WEventWords.template(g.plan.templateId, g.arabic) }
    private var when: String {
        switch g.phase {
        case .ahead: return "\(WEventWords.countdown(days: g.days, g.arabic)) · \(WEventWords.time(g.plan.start, g.arabic))"
        case .done: return WEventWords.phase(g)
        default: return "\(WEventWords.phase(g)) · \(g.target.map { WEventWords.time($0, g.arabic) } ?? "")"
        }
    }

    var body: some View {
        Group {
            switch kind {
            case .inline: Text("\(title) · \(when)")
            case .circular:
                VStack(spacing: 0) {
                    if g.phase == .ahead {
                        Text("\(g.days)").font(.system(.title2, design: .serif).weight(.bold)).monospacedDigit().minimumScaleFactor(0.6)
                        Text(WEventWords.dayUnit(g.days, g.arabic)).font(.caption2)
                    } else {
                        Image(systemName: g.phase == .done ? "checkmark" : "rhombus.fill").font(.caption2)
                        if g.phase != .done, let target = g.target {
                            Text(WEventWords.time(target, g.arabic)).font(.caption2.weight(.bold).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.5)
                        }
                    }
                }
            case .rectangular:
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.caption2.weight(.semibold))
                    Text(when).font(.headline).lineLimit(1).minimumScaleFactor(0.7)
                    if let i = g.current ?? (g.onTheDay ? g.next : nil) {
                        Text(g.plan.steps[i].title).font(.caption).lineLimit(1)
                    } else if let missing = g.plan.missing, g.phase == .ahead {
                        Text(WEventWords.left(missing.count, g.arabic)).font(.caption)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .environment(\.layoutDirection, g.arabic ? .rightToLeft : .leftToRight)
    }
}

/// No event yet: the invitation is blank, with the recent projects the widget showed before.
struct WBlankFace: View {
    let projects: Int?
    let arabic: Bool
    var size: WFaceSize = .small
    let ink: WInk

    var body: some View {
        VStack(spacing: size == .large ? 12 : 5) {
            HStack(spacing: 8) {
                Rectangle().fill(ink.gold).frame(width: 22, height: 0.75)
                WLozenge(filled: true, color: ink.gold, size: 5)
                Rectangle().fill(ink.gold).frame(width: 22, height: 0.75)
            }
            if let projects, projects > 0 {
                Text("\(projects)").font(.system(size: 34, weight: .bold, design: .serif)).monospacedDigit().foregroundStyle(ink.ink)
                Text(WEventWords.say("مشاريع حديثة", "Recent projects", arabic)).font(.caption.weight(.semibold)).foregroundStyle(ink.ink)
            } else {
                Text(projects == nil ? WEventWords.say("افتح وجاهة", "Open WIJAHA", arabic) : WEventWords.say("لا فعالية قادمة", "No event ahead", arabic))
                    .font(.system(.headline, design: .serif).weight(.bold)).foregroundStyle(ink.ink).multilineTextAlignment(.center)
            }
            if projects != nil {
                Text(WEventWords.say("حدّد موعد فعاليتك", "Set your event's date", arabic)).font(.caption2).foregroundStyle(ink.muted)
                    .lineLimit(2).multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .environment(\.layoutDirection, arabic ? .rightToLeft : .leftToRight)
    }
}
