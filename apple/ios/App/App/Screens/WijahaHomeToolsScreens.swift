import SwiftUI
import Combine

// MARK: - الرئيسية (البحث)
//
// The search box is native; the answer is not: a query goes to the page's own `submitQuery` (draft kept, live result
// opened), because the AI result stream, the consent gate and the result sheets live in the page.

struct WijahaHomeScreen: View {
    #if os(iOS)
    @ObservedObject var model: ShellModel
    #endif
    @ObservedObject private var native = WijahaNative.shared
    @EnvironmentObject private var actions: WijahaHostActions
    /// The draft stays in the box, as the page keeps it (`wijaha_draft_query`): back from the answer, it is still there.
    @SceneStorage("wijaha_draft_query") private var query = ""
    @State private var placeholderIndex = 0
    @FocusState private var focused: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private let ticker = Timer.publish(every: 4, on: .main, in: .common).autoconnect()

    private var ar: Bool { native.arabic }

    private static let placeholders: [Bool: [String]] = [
        true: ["وفد VIP غداً، ماذا نجهز؟", "أول عشاء رسمي، كيف أتصرف؟", "وفد من بولندا لتوقيع مذكرة"],
        false: ["VIP guests tomorrow?",
                "My first formal dinner?", "Hosting an MoU signing"],
    ]
    private static let examples: [Bool: [(label: String, query: String, symbol: String)]] = [
        true: [("عشاء رسمي", "عندي عشاء رسمي، شلون أتصرف؟", "fork.knife"),
               ("استقبال وفد", "عندنا وفد VIP من الصين بكرة بالمطعم، شنو نجهز؟", "person.2"),
               ("زيارة عمل للخارج", "بنزور شركاء تجاريين في بولندا، شنو نحتاج؟", "airplane")],
        false: [("Formal dinner", "I have a formal dinner, how should I behave?", "fork.knife"),
                ("Receiving a delegation", "A VIP delegation from China arrives tomorrow at the restaurant, what do we prepare?", "person.2"),
                ("Business trip abroad", "We are visiting business partners in Poland, what do we need?", "airplane")],
    ]

    private var chips: [WUnderstanding.Chip] { WUnderstanding.preview(query, arabic: ar) }
    private var canSend: Bool { query.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: KitTheme.Space.xl) {
                    VStack(spacing: 10) {
                        HStack(spacing: 12) {
                            WijahaEmblem(size: 56)
                            Text(ar ? "وجاهة" : "WIJAHA").font(WijahaType.display(.largeTitle)).foregroundStyle(KitTheme.textPrimary)
                                .accessibilityAddTraits(.isHeader)
                        }
                        Text(ar ? "اكتب مناسبتك، ونجهّز لك الباقي" : "Describe your occasion and we prepare the rest")
                            .font(.title3).foregroundStyle(KitTheme.textSecondary).multilineTextAlignment(.center)
                    }
                    .padding(.top, KitTheme.Space.xl)

                    searchBox
                    understanding
                    recent

                    Button { actions.open("/about") } label: { Text(ar ? "كيف تعمل وجاهة؟" : "How does Wijaha work?").font(.footnote.weight(.semibold)) }
                        .tint(WijahaTheme.goldInk)
                    doors
                }
                .padding(KitTheme.Space.l)
                .wijahaReadable(680)
            }
            .scrollDismissesKeyboard(.interactively)
            .kitBackdrop()
            .wijahaTitleDisplay(large: false)
            .toolbar { WijahaMenu(arabic: ar, refresh: nil, openWeb: { actions.open("/") }) }
        }
        // Siri / Shortcuts «اكتب طلباً»: the text lands in the box; the person reads it and presses send.
        .onReceive(native.$homeDraft.compactMap { $0 }) { draft in
            native.homeDraft = nil
            query = draft
        }
        .onReceive(ticker) { _ in
            guard !reduceMotion, query.isEmpty else { return }
            placeholderIndex = (placeholderIndex + 1) % (Self.placeholders[ar]?.count ?? 1)
        }
    }

    private var searchBox: some View {
        HStack(alignment: .bottom, spacing: 8) {
            Image(systemName: "magnifyingglass").font(.body).foregroundStyle(KitTheme.textSecondary).frame(width: 28, height: 44).accessibilityHidden(true)
            TextField(Self.placeholders[ar]?[placeholderIndex] ?? "", text: $query, axis: .vertical)
                .lineLimit(1...6)
                .focused($focused)
                .font(.body)
                .submitLabel(.send)
                .onSubmit { submit(query) }
                .onChange(of: query) { v in if v.count > 2000 { query = String(v.prefix(2000)) } }
                .padding(.vertical, 8)
                .accessibilityLabel(ar ? "اكتب مناسبتك" : "Describe your occasion")
            Button { submit(query) } label: {
                Image(systemName: "arrow.forward").font(.body.weight(.semibold))
                    .foregroundStyle(canSend ? WijahaTheme.onPrimary : KitTheme.textSecondary)
                    .frame(width: 44, height: 44)
                    .background(canSend ? WijahaTheme.primary : KitTheme.separator.opacity(0.35), in: Circle())
            }
            .disabled(!canSend)
            .accessibilityLabel(ar ? "إرسال الطلب" : "Send")
        }
        .padding(6)
        .background(KitTheme.surface, in: RoundedRectangle(cornerRadius: KitTheme.Radius.l, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: KitTheme.Radius.l, style: .continuous).strokeBorder(focused ? WijahaTheme.gold : KitTheme.separator, lineWidth: focused ? 1.5 : 1))
        .shadow(color: .black.opacity(focused ? 0.05 : 0), radius: 10, y: 4)
    }

    @ViewBuilder
    private var understanding: some View {
        let found = chips
        VStack(spacing: 10) {
            if !found.isEmpty {
                Text(ar ? "فهمنا:" : "We understood:").font(.subheadline.weight(.bold)).foregroundStyle(WijahaTheme.goldInk)
                FlowChips {
                    ForEach(found) { c in chip(c.label, symbol: Self.symbol(c.icon)) }
                }
            } else {
                FlowChips {
                    ForEach(Array((Self.examples[ar] ?? []).enumerated()), id: \.offset) { _, ex in
                        Button { query = ex.query; submit(ex.query) } label: { chip(ex.label, symbol: ex.symbol) }.buttonStyle(KitPress())
                    }
                }
            }
        }
        .frame(minHeight: 52)
        .animation(KitMotion.animation(KitMotion.quick, reduce: reduceMotion), value: found)
    }

    @ViewBuilder
    private var recent: some View {
        if native.isSignedIn, !native.recentProjects.isEmpty {
            VStack(spacing: 8) {
                Text(ar ? "آخر مشاريعك:" : "Recent projects:").font(.footnote).foregroundStyle(KitTheme.textSecondary)
                FlowChips {
                    ForEach(native.recentProjects.prefix(3)) { p in
                        Button { actions.open("/projects/" + (p.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? p.id)) } label: {
                            chip(p.title, symbol: "folder")
                        }.buttonStyle(KitPress())
                    }
                }
            }
        }
    }

    /// «وفي الدار أيضاً»: the page's four doorways under the search, to what the box does not show.
    private var doors: some View {
        let items: [(path: String, symbol: String, ar: String, en: String)] = [
            ("/showcase", "diamond", "المائدة والمنصة ثلاثية الأبعاد", "3D table and podium"),
            ("/occasions", "dot.scope", "رادار المناسبات", "Occasions radar"),
            ("/live", "dot.radiowaves.left.and.right", "رفيقك يوم الفعالية", "Event-day companion"),
            ("/visuals", "square.on.square.squareshape.controlhandles", "المكتبة المرئية", "Visual library"),
        ]
        return VStack(alignment: .leading, spacing: KitTheme.Space.m) {
            Text(ar ? "وفي الدار أيضاً" : "Also in the house").font(KitTheme.headline()).accessibilityAddTraits(.isHeader)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: KitTheme.Space.m), GridItem(.flexible(), spacing: KitTheme.Space.m)],
                      spacing: KitTheme.Space.m) {
                ForEach(items, id: \.path) { item in
                    Button { actions.open(item.path) } label: {
                        VStack(spacing: 10) {
                            Image(systemName: item.symbol).font(.title2).foregroundStyle(WijahaTheme.goldInk).accessibilityHidden(true)
                            Text(ar ? item.ar : item.en).font(.subheadline.weight(.semibold)).foregroundStyle(KitTheme.textPrimary)
                                .multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity, minHeight: 92)
                        .padding(KitTheme.Space.m)
                        .background(KitTheme.surface, in: RoundedRectangle(cornerRadius: KitTheme.Radius.l, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: KitTheme.Radius.l, style: .continuous).strokeBorder(KitTheme.separator, lineWidth: 1))
                    }
                    .buttonStyle(KitPress())
                }
            }
        }
        .padding(.top, KitTheme.Space.l)
    }

    private func chip(_ text: String, symbol: String) -> some View {
        Label { Text(text).lineLimit(1) } icon: { Image(systemName: symbol).foregroundStyle(WijahaTheme.goldInk) }
            .font(.subheadline).foregroundStyle(KitTheme.textPrimary)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .background(KitTheme.surface, in: Capsule())
            .overlay(Capsule().strokeBorder(KitTheme.separator, lineWidth: 1))
    }

    private func submit(_ raw: String) {
        let q = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard q.count >= 2, q.count <= 2000 else { return }
        focused = false
        KitHaptics.tap()
        native.submitQuery(q)
        actions.showPage()
    }

    private static func symbol(_ icon: String) -> String {
        switch icon {
        case "delegation": return "person.2"
        case "meal": return "fork.knife"
        case "signing": return "signature"
        case "gift": return "gift"
        case "invite": return "envelope"
        case "trip": return "airplane"
        case "seating": return "chair.lounge"
        case "country": return "mappin.and.ellipse"
        case "count": return "person.3"
        case "when": return "calendar"
        case "venue": return "building.2"
        default: return "checkmark.shield"
        }
    }
}

/// Chips that wrap onto as many lines as they need (also at accessibility sizes).
struct FlowChips<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        FlowLayout(spacing: 8) { content }.frame(maxWidth: .infinity)
    }
}

struct FlowLayout: Layout {
    var spacing: CGFloat = 8
    // Layout mirrors itself in right-to-left, so no manual flip.
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? 600, subviews: subviews)
        return CGSize(width: proposal.width ?? rows.maxWidth, height: rows.height)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let rows = arrange(width: bounds.width, subviews: subviews)
        for (index, frame) in rows.frames.enumerated() {
            // Centered rows; the order follows the reading direction.
            let x = bounds.minX + frame.minX
            subviews[index].place(at: CGPoint(x: x, y: bounds.minY + frame.minY), proposal: ProposedViewSize(frame.size))
        }
    }
    private func arrange(width: CGFloat, subviews: Subviews) -> (frames: [CGRect], height: CGFloat, maxWidth: CGFloat) {
        var items: [(index: Int, size: CGSize)] = subviews.enumerated().map { ($0, $1.sizeThatFits(ProposedViewSize(width: width, height: nil))) }
        var frames = [CGRect](repeating: .zero, count: subviews.count)
        var y: CGFloat = 0, maxW: CGFloat = 0
        while !items.isEmpty {
            var rowWidth: CGFloat = 0, rowHeight: CGFloat = 0
            var row: [(index: Int, size: CGSize)] = []
            while let first = items.first {
                let w = rowWidth + (row.isEmpty ? 0 : spacing) + min(first.size.width, width)
                if !row.isEmpty && w > width { break }
                row.append(first); items.removeFirst(); rowWidth = w; rowHeight = max(rowHeight, first.size.height)
            }
            var x = max(0, (width - rowWidth) / 2)
            for r in row {
                let w = min(r.size.width, width)
                frames[r.index] = CGRect(x: x, y: y, width: w, height: r.size.height)
                x += w + spacing
            }
            maxW = max(maxW, rowWidth); y += rowHeight + spacing
        }
        return (frames, max(0, y - spacing), maxW)
    }
}

// MARK: - الأدوات

struct WijahaToolsScreen: View {
    @ObservedObject private var native = WijahaNative.shared
    @EnvironmentObject private var actions: WijahaHostActions
    @Environment(\.dynamicTypeSize) private var typeSize
    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.wijahaColumnWidth) private var columnWidth
    private var wide: Bool { columnWidth > 0 ? columnWidth >= 600 : sizeClass == .regular }
    #else
    private var wide: Bool { true }
    #endif
    private var ar: Bool { native.arabic }

    /// The page's density: three tiles a row on a phone, more on a wide screen; two at accessibility sizes.
    private var columns: [GridItem] {
        if wide { return [GridItem(.adaptive(minimum: 168), spacing: 20)] }
        if !typeSize.isAccessibilitySize { return [GridItem(.adaptive(minimum: 104), spacing: KitTheme.Space.m)] }
        let count = typeSize.isAccessibilitySize ? 2 : 3
        return Array(repeating: GridItem(.flexible(), spacing: KitTheme.Space.m), count: count)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: KitTheme.Space.xl) {
                    WijahaPageHead(ar ? "الأدوات" : "Tools")
                    LazyVGrid(columns: columns, spacing: wide ? 20 : KitTheme.Space.m) {
                        ForEach(WTools.all) { tool in
                            Button { actions.open(tool.path) } label: { ToolTile(tool: tool, arabic: ar, wide: wide) }
                                .buttonStyle(ToolTilePress())
                                .accessibilityHint(ar ? "يفتح الأداة" : "Opens the tool")
                        }
                    }
                }
                .padding(KitTheme.Space.l)
                .wijahaReadable(1000)
            }
            .kitBackdrop()
            .wijahaHeadTitle(ar ? "الأدوات" : "Tools")
            .toolbar { WijahaMenu(arabic: ar, refresh: nil, openWeb: { actions.open("/tools") }) }
        }
    }
}

/// A tool tile as the page draws it (`.wj-toolcard`): the icon in a gold-tint tile (a ringed seal on a wide
/// screen) that fills with gold while pressed.
private struct ToolTile: View {
    let tool: WTool
    let arabic: Bool
    let wide: Bool
    @Environment(\.isToolPressed) private var pressed

    var body: some View {
        VStack(spacing: wide ? 12 : 10) {
            icon
            Text(tool.title(arabic: arabic)).font(wide ? .body.weight(.semibold) : .footnote.weight(.semibold))
                .foregroundStyle(KitTheme.textPrimary)
                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, minHeight: wide ? 148 : 112)
        .kitCard(padding: wide ? KitTheme.Space.l : KitTheme.Space.s + 2)
    }

    @ViewBuilder
    private var icon: some View {
        let glyph = Image(systemName: tool.symbol).font(wide ? .title2 : .title3)
            .foregroundStyle(pressed ? WijahaTheme.onPrimary : WijahaTheme.goldInk)
        if wide {
            glyph.frame(width: 60, height: 60)
                .background(Circle().fill(pressed ? WijahaTheme.gold : WijahaTheme.gold.opacity(0.14)))
                .overlay(Circle().strokeBorder(WijahaTheme.gold.opacity(0.45), lineWidth: 1))
                .padding(6)
                .overlay(Circle().strokeBorder(WijahaTheme.gold.opacity(0.25), lineWidth: 1))
                .accessibilityHidden(true)
        } else {
            glyph.frame(width: 48, height: 48)
                .background(pressed ? WijahaTheme.gold : WijahaTheme.gold.opacity(0.14), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .accessibilityHidden(true)
        }
    }
}

private struct ToolPressedKey: EnvironmentKey { static let defaultValue = false }
private extension EnvironmentValues {
    var isToolPressed: Bool {
        get { self[ToolPressedKey.self] }
        set { self[ToolPressedKey.self] = newValue }
    }
}

/// KitPress's feel, and the tile learns it is pressed (the icon fills with gold, as on hover in the page).
private struct ToolTilePress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        KitPress().makeBody(configuration: configuration)
            .environment(\.isToolPressed, configuration.isPressed)
    }
}
