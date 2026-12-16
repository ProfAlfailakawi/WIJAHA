import SwiftUI
import Combine

// MARK: - Which web destination each native screen replaces

enum WijahaScreen: String, CaseIterable {
    case home = "/"
    case projects = "/projects"
    case tools = "/tools"
    case practice = "/practice"

    /// The route the page publishes for it (also the id of its tab).
    var root: String { rawValue }

    /// Web-first (design/wow, Dec 2026): the owner finds the web pages more beautiful, so home, projects and tools
    /// show the page itself inside the shell (tab bar, Duo rail, widgets and Siri unchanged). Practice stays native:
    /// its runner owns the practice Live Activity on the Lock Screen.
    var isNative: Bool { WRoute.phoneNativeRoots.contains(root) }
}

extension WijahaTheme {
    /// The page's primary button: ink on paper in light, paper on ink in dark (--primary / --primary-fg).
    static var primary: Color { .kitDynamic(light: "#0F1B33", dark: "#F2ECE0") }
    static var onPrimary: Color { .kitDynamic(light: "#F5F0E6", dark: "#0B1324") }
}

// MARK: - A native screen laid over the web view that stays underneath it

/// What a native screen may ask of the page that lives underneath it.
@MainActor
final class WijahaHostActions: ObservableObject {
    fileprivate var openPath: (String) -> Void = { _ in }
    fileprivate var openPage: () -> Void = {}
    /// Open an internal route of the page (a project, a tool, a result).
    func open(_ path: String) { openPath(path) }
    /// The page is already doing something (search submitted, sign-in opened): bring it forward.
    func showPage() { openPage() }

    init() {}
    /// A host that is not the iOS shell (the Mac app) says itself what «open» and «show the page» do.
    init(open: @escaping (String) -> Void, showPage: @escaping () -> Void) {
        openPath = open
        openPage = showPage
    }
}

extension View {
    /// The iOS bar's title size; the Mac has no such bar style (its toolbar shows the title as it is).
    @ViewBuilder
    func wijahaTitleDisplay(large: Bool) -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(large ? .large : .inline)
        #else
        self
        #endif
    }
}

extension Notification.Name {
    /// The person came back from the page to a native screen: what they did there may have changed the readings.
    static let wijahaReturnedFromPage = Notification.Name("WijahaReturnedFromPage")
}

#if os(iOS)
/// The web view is never taken out of the window (sign-in, the AI result stream, editors, print and the shell's
/// own navigation all live in it). The native screen is drawn above the very slot the page would have filled; a
/// deeper page of the same family (a project, a result) or an explicit «افتح في الويب» lifts the native layer.
struct WijahaHost<Content: View>: View {
    let screen: WijahaScreen
    let placement: ShellPlacement
    var stopsAtBottomBar = false
    var ignoredEdges: Edge.Set = [.top, .bottom]
    @ViewBuilder var native: () -> Content

    @ObservedObject private var data = WijahaNative.shared
    @ObservedObject private var shell = ShellModel.shared
    @StateObject private var actions = WijahaHostActions()
    @State private var forcedWeb = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var showWeb: Bool { forcedWeb || WRoute.isDeep(path: data.path, root: screen.root) }

    var body: some View {
        GeometryReader { geometry in
            ZStack {
                WebSlot(placement: placement, stopsAtBottomBar: stopsAtBottomBar)
                    .ignoresSafeArea(edges: ignoredEdges)
                    .accessibilityHidden(!showWeb)
                    .allowsHitTesting(showWeb)
                if !showWeb {
                    Group {
                        let origin = geometry.frame(in: .global).minY
                        if shell.duoPosture == .stand && shell.duoStandBottom > origin {
                            VStack(spacing: 0) {
                                Text(shell.label(for: screen.root))
                                    .font(WijahaType.display(.title))
                                    .foregroundStyle(KitTheme.textPrimary)
                                    .frame(maxWidth: .infinity)
                                    .frame(height: max(0, shell.duoStandTop - origin))
                                    .accessibilityAddTraits(.isHeader)
                                Color.clear.frame(height: max(0, shell.duoStandBottom - shell.duoStandTop))
                                    .accessibilityHidden(true)
                                native()
                            }
                        } else {
                            native()
                        }
                    }
                        .environmentObject(actions)
                        .environment(\.layoutDirection, data.arabic ? .rightToLeft : .leftToRight)
                        .environment(\.locale, KitConfig.locale(english: !data.arabic))
                        .background(KitBackdrop().ignoresSafeArea())
                        .kitPageEnter()
                        .transition(KitMotion.page(reduce: reduceMotion))
                }
            }
            .environment(\.wijahaColumnWidth, geometry.size.width)
        }
        .overlay(alignment: .bottomLeading) {
            if showWeb {
                Button { backToNative() } label: {
                    Label(data.arabic ? "الشاشة الأصلية" : "Native screen", systemImage: "rectangle.on.rectangle.angled")
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 16).padding(.vertical, 10)
                        .background(.regularMaterial, in: Capsule())
                        .overlay(Capsule().strokeBorder(KitTheme.separator, lineWidth: 0.5))
                }
                .buttonStyle(KitPress())
                .foregroundStyle(KitTheme.accent)
                .padding(14)
                .transition(.scale.combined(with: .opacity))
            }
        }
        .onAppear { ShellModel.shared.nativeScreenShown = !showWeb }
        .onChange(of: showWeb) { web in ShellModel.shared.nativeScreenShown = !web }
        .onDisappear { ShellModel.shared.nativeScreenShown = false }
        .onAppear {
            actions.openPath = { path in
                KitHaptics.select()
                withAnimation(KitMotion.animation(KitMotion.quick, reduce: reduceMotion)) { forcedWeb = true }
                WijahaNative.shared.goWeb(path)
            }
            actions.openPage = {
                withAnimation(KitMotion.animation(KitMotion.quick, reduce: reduceMotion)) { forcedWeb = true }
            }
        }
        // The page came back to this screen's own root by itself (its back button): the native screen returns.
        .onChange(of: data.path) { path in
            if forcedWeb, WRoute.isRoot(path: path, root: screen.root) { backToNativeState() }
        }
        // Siri or Shortcuts asked this screen for a tool (the page comes forward and opens it) or for a prefilled
        // request (the box is filled, natively and in the page; nothing is sent until the person presses send).
        .onReceive(data.$requestedPage.compactMap { $0 }.filter { [root = screen.root] in $0.root == root }) { req in
            data.requestedPage = nil
            if let path = req.path {
                withAnimation(KitMotion.animation(KitMotion.quick, reduce: reduceMotion)) { forcedWeb = true }
                WijahaNative.shared.goWeb(path)
            }
            if let draft = req.draft {
                WijahaNative.shared.prefillQuery(draft)
                if !draft.isEmpty { WijahaNative.shared.homeDraft = draft }
            }
        }
        // Signed in (or out) through the page: the native screen returns once the account is known.
        .onChange(of: data.account) { _ in
            if forcedWeb, WRoute.isRoot(path: data.path, root: screen.root) { backToNativeState() }
        }
    }

    private func backToNative() {
        KitHaptics.select()
        WijahaNative.shared.goWeb(screen.root)
        backToNativeState()
    }

    private func backToNativeState() {
        withAnimation(KitMotion.animation(KitMotion.quick, reduce: reduceMotion)) { forcedWeb = false }
        NotificationCenter.default.post(name: .wijahaReturnedFromPage, object: nil)
    }
}

/// What a destination shows: the native screen when it has one, else the page as before.
struct WijahaContent: View {
    @ObservedObject var model: ShellModel
    let id: String
    let placement: ShellPlacement
    var stopsAtBottomBar = false
    var ignoredEdges: Edge.Set = [.top, .bottom]

    var body: some View {
        if let screen = WijahaScreen(rawValue: id), screen.isNative {
            WijahaHost(screen: screen, placement: placement, stopsAtBottomBar: stopsAtBottomBar, ignoredEdges: ignoredEdges) {
                WijahaScreens.view(screen, model: model)
            }
        } else {
            WebSlot(placement: placement, stopsAtBottomBar: stopsAtBottomBar)
                .ignoresSafeArea(edges: ignoredEdges)
        }
    }
}

@MainActor
enum WijahaScreens {
    @ViewBuilder
    static func view(_ screen: WijahaScreen, model: ShellModel) -> some View {
        switch screen {
        case .home: WijahaHomeScreen(model: model)
        case .projects: WijahaProjectsScreen(model: model)
        case .tools: WijahaToolsScreen()
        case .practice: WijahaPracticeScreen()
        }
    }
}
#endif

// MARK: - Small building blocks

/// The reading width on a wide screen (iPad, Mac, Duo open): content never stretches edge to edge.
struct WijahaReadable: ViewModifier {
    var maxWidth: CGFloat = 760
    func body(content: Content) -> some View {
        content.frame(maxWidth: maxWidth).frame(maxWidth: .infinity)
    }
}
extension View { func wijahaReadable(_ width: CGFloat = 760) -> some View { modifier(WijahaReadable(maxWidth: width)) } }

/// Measure the actual content column after SwiftUI has placed its sidebar.
/// The window's size class can remain regular while the detail is one Duo leaf.
private struct WijahaColumnWidthKey: EnvironmentKey {
    static let defaultValue: CGFloat = 0
}
extension EnvironmentValues {
    var wijahaColumnWidth: CGFloat {
        get { self[WijahaColumnWidthKey.self] }
        set { self[WijahaColumnWidthKey.self] = newValue }
    }
}

/// «المزيد» in a native screen's bar: refresh when available.
struct WijahaMenu: ToolbarContent {
    var arabic: Bool
    var refresh: (() -> Void)?
    var openWeb: (() -> Void)?
    var body: some ToolbarContent {
        ToolbarItemGroup(placement: .primaryAction) {
            if refresh != nil {
                Menu {
                    if let refresh { Button { refresh() } label: { Label(arabic ? "تحديث" : "Refresh", systemImage: "arrow.clockwise") } }
                } label: { Image(systemName: "ellipsis.circle") }
                    .accessibilityLabel(arabic ? "المزيد من الخيارات" : "More options")
            }
#if canImport(UIKit) // Duo rail: the shell that defines these buttons is iPhone/iPad only
            // One capsule, options first, then search and alerts: الجدول's order (NativeToolbar there).
            ShellRailButtons()
#endif
        }
    }
}

/// A failed action, inline; the screen stays as it was.
struct WijahaBanner: View {
    let message: String
    var tone: Color = KitTheme.danger
    var symbol = "exclamationmark.circle.fill"
    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: symbol)
            Text(message).font(.footnote).fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(tone)
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(tone.opacity(0.1), in: RoundedRectangle(cornerRadius: KitTheme.Radius.s, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// The page's primary button.
struct WijahaPrimaryButton: View {
    let title: String
    var symbol: String?
    var busy = false
    var disabled = false
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if busy { ProgressView().tint(WijahaTheme.onPrimary) }
                else if let symbol { Image(systemName: symbol) }
                Text(title).fixedSize(horizontal: false, vertical: true)
            }
            .font(.body.weight(.semibold))
            .foregroundStyle(WijahaTheme.onPrimary)
            .frame(maxWidth: .infinity, minHeight: 48)
            .padding(.horizontal, 16)
            .background(WijahaTheme.primary.opacity(disabled ? 0.35 : 1), in: RoundedRectangle(cornerRadius: KitTheme.Radius.s + 2, style: .continuous))
        }
        .buttonStyle(KitPress())
        .disabled(disabled || busy)
    }
}

/// A visitor on a screen that needs an account (projects).
struct WijahaSignInPrompt: View {
    let arabic: Bool
    let signIn: () -> Void
    var body: some View {
        KitEmptyView(symbol: "folder", title: arabic ? "ادخل لترى مشاريعك" : "Sign in to see your projects",
                     message: arabic ? "تُحفظ خططك ومشاريعك في حسابك." : "Your plans and projects are saved to your account.",
                     actionTitle: arabic ? "دخول" : "Sign in", action: signIn)
    }
}

// MARK: - The page's signature: emblem, star lattice, page head, demo notice

/// The brand mark exactly as the page draws it (`WijahaEmblem`, viewBox 36): an ink rounded square, a gold
/// diamond and a gold dot. Same geometry, same colours; never redrawn.
struct WijahaEmblem: View {
    var size: CGFloat = 56
    var body: some View {
        Canvas { ctx, canvas in
            let k = canvas.width / 36
            let square = Path(roundedRect: CGRect(x: 4 * k, y: 4 * k, width: 28 * k, height: 28 * k), cornerRadius: 6 * k)
            ctx.stroke(square, with: .color(KitTheme.textPrimary), lineWidth: 1.5 * k)
            var diamond = Path()
            diamond.move(to: CGPoint(x: 18 * k, y: 8.5 * k))
            diamond.addLine(to: CGPoint(x: 26.5 * k, y: 18 * k))
            diamond.addLine(to: CGPoint(x: 18 * k, y: 27.5 * k))
            diamond.addLine(to: CGPoint(x: 9.5 * k, y: 18 * k))
            diamond.closeSubpath()
            ctx.stroke(diamond, with: .color(WijahaTheme.gold), lineWidth: 1.5 * k)
            ctx.fill(Path(ellipseIn: CGRect(x: 15.8 * k, y: 15.8 * k, width: 4.4 * k, height: 4.4 * k)), with: .color(WijahaTheme.gold))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// The brand's eight-point star lattice (the page's 72-pt tile: two 36-pt squares, one turned 45°, and a 6-pt ring).
struct WijahaStarLattice: View {
    var lineWidth: CGFloat = 1
    var body: some View {
        Canvas { ctx, canvas in
            let tile: CGFloat = 72
            var path = Path()
            var y: CGFloat = 0
            while y < canvas.height {
                var x: CGFloat = 0
                while x < canvas.width {
                    let c = CGPoint(x: x + 36, y: y + 36)
                    path.addRect(CGRect(x: x + 18, y: y + 18, width: 36, height: 36))
                    let r: CGFloat = 18 * 2.squareRoot()
                    path.move(to: CGPoint(x: c.x, y: c.y - r))
                    path.addLine(to: CGPoint(x: c.x + r, y: c.y))
                    path.addLine(to: CGPoint(x: c.x, y: c.y + r))
                    path.addLine(to: CGPoint(x: c.x - r, y: c.y))
                    path.closeSubpath()
                    path.addEllipse(in: CGRect(x: c.x - 6, y: c.y - 6, width: 12, height: 12))
                    x += tile
                }
                y += tile
            }
            ctx.stroke(path, with: .color(WijahaTheme.gold), lineWidth: lineWidth)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// «سيناريو تجريبي»: the page's demo-content notice (a gold dot and the label on a quiet tile).
struct WijahaDemoNotice: View {
    let arabic: Bool
    var body: some View {
        HStack(spacing: 8) {
            Circle().fill(WijahaTheme.gold).frame(width: 6, height: 6).accessibilityHidden(true)
            Text(arabic ? "سيناريو تجريبي" : "Demo Scenario").font(.caption)
        }
        .foregroundStyle(KitTheme.textSecondary)
        .padding(.horizontal, 10).padding(.vertical, 4)
        .background(KitTheme.surfaceRaised, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).strokeBorder(KitTheme.separator, lineWidth: 1))
        .accessibilityElement(children: .combine)
    }
}

enum WijahaType {
    /// The page's display face (Amiri / Cormorant Garamond) is a serif: the system serif carries it natively,
    /// with Dynamic Type and Arabic shaping.
    static func display(_ style: Font.TextStyle = .title) -> Font { .system(style, design: .serif).weight(.bold) }
}

/// The page head (`.wj-page-head`): a serif title with a 44 × 2 gold rule under it; on a wide screen the star
/// lattice returns as one quiet band at the trailing end, fading toward the title.
struct WijahaPageHead<Trailing: View>: View {
    let title: String
    @ViewBuilder var trailing: () -> Trailing
    #if os(iOS)
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.wijahaColumnWidth) private var columnWidth
    private var wide: Bool { columnWidth > 0 ? columnWidth >= 600 : sizeClass == .regular }
    #else
    private var wide: Bool { true }
    #endif

    init(_ title: String, @ViewBuilder trailing: @escaping () -> Trailing) {
        self.title = title
        self.trailing = trailing
    }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .center, spacing: 16) { heading; Spacer(minLength: 8); trailing() }
            VStack(alignment: .leading, spacing: 12) { heading; trailing() }
        }
        .frame(maxWidth: .infinity, minHeight: wide ? 96 : nil, alignment: .leading)
        .background {
            if wide {
                GeometryReader { geo in
                    WijahaStarLattice()
                        .opacity(0.28)
                        .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.8)],
                                             startPoint: .leading, endPoint: .trailing))
                        .flipsForRightToLeftLayoutDirection(true)
                        .frame(width: min(geo.size.width * 0.46, 560))
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .trailing)
                }
                .padding(.top, -24)
            }
        }
    }

    private var heading: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).font(WijahaType.display(wide ? .largeTitle : .title)).foregroundStyle(KitTheme.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            Capsule().fill(WijahaTheme.gold).frame(width: 44, height: 2).accessibilityHidden(true)
        }
    }
}

extension WijahaPageHead where Trailing == EmptyView {
    init(_ title: String) { self.init(title) { EmptyView() } }
}

extension View {
    /// A screen whose title is drawn by the page head inside its content: the bar keeps the title (back button,
    /// app switcher, accessibility) but shows it small, so the serif head is the one the eye reads.
    @ViewBuilder
    func wijahaHeadTitle(_ title: String) -> some View {
        #if os(iOS)
        self.navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .principal) { Text(verbatim: "").accessibilityHidden(true) } }
        #else
        self.navigationTitle(title)
        #endif
    }
}
