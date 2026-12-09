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
    @StateObject private var actions = WijahaHostActions()
    @State private var forcedWeb = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var showWeb: Bool { forcedWeb || WRoute.isDeep(path: data.path, root: screen.root) }

    var body: some View {
        ZStack {
            WebSlot(placement: placement, stopsAtBottomBar: stopsAtBottomBar)
                .ignoresSafeArea(edges: ignoredEdges)
                .accessibilityHidden(!showWeb)
                .allowsHitTesting(showWeb)
            if !showWeb {
                native()
                    .environmentObject(actions)
                    .environment(\.layoutDirection, data.arabic ? .rightToLeft : .leftToRight)
                    .environment(\.locale, KitConfig.locale(english: !data.arabic))
                    .background(KitBackdrop().ignoresSafeArea())
                    .kitPageEnter()
                    .transition(KitMotion.page(reduce: reduceMotion))
            }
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
        if let screen = WijahaScreen(rawValue: id) {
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

/// «المزيد» in a native screen's bar: refresh and «open on the web».
struct WijahaMenu: ToolbarContent {
    var arabic: Bool
    var refresh: (() -> Void)?
    var openWeb: (() -> Void)?
    var body: some ToolbarContent {
        ToolbarItemGroup(placement: .primaryAction) {
            if refresh != nil || openWeb != nil {
                Menu {
                    if let refresh { Button { refresh() } label: { Label(arabic ? "تحديث" : "Refresh", systemImage: "arrow.clockwise") } }
                    if let openWeb { Button { openWeb() } label: { Label(arabic ? "افتح هذه الشاشة في الويب" : "Open this screen on the web", systemImage: "safari") } }
                } label: { Image(systemName: "ellipsis.circle") }
                    .accessibilityLabel(arabic ? "المزيد من الخيارات" : "More options")
            }
        }
#if canImport(UIKit) // Duo rail: the shell that defines these buttons is iPhone/iPad only
        ShellRailSpacer()
        ToolbarItemGroup(placement: .primaryAction) {
            ShellRailButtons()
        }
#endif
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
