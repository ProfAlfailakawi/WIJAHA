import SwiftUI

// MARK: - قائمة المشاريع (GET /api/projects)

@MainActor
final class WijahaProjectsModel: ObservableObject {
    let resource = KitResource<WProjectList>()
    @Published var failure: String?
    @Published var deleting: Set<String> = []
    private var native: WijahaNative { WijahaNative.shared }
    private static let key = "projects"

    func load(force: Bool = false) async {
        guard native.isSignedIn else { return }
        await resource.load(key: Self.key, store: native.store, force: force) { [native] in
            try await native.api.get("/api/projects")
        }
        #if os(iOS)
        // The person's own projects become searchable (only while the device is unlocked) and open from Siri.
        if let list = resource.value { WijahaCompanion.shared.indexProjects(list.projects) }
        #endif
    }

    /// DELETE /api/projects/:id: moves it to the deleted ones and stops its share links, as the page does.
    func delete(_ project: WProject) async {
        guard !deleting.contains(project.id) else { return }   // a second tap while the first is running does nothing
        failure = nil
        deleting.insert(project.id)
        defer { deleting.remove(project.id) }
        do {
            try await native.api.sendIgnoringBody("DELETE", "/api/projects/" + (project.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? project.id))
            if var list = resource.value {
                list.projects.removeAll { $0.id == project.id }
                resource.replace(list)
                native.store.save(list, key: Self.key)
                #if os(iOS)
                WijahaCompanion.shared.indexProjects(list.projects)
                #endif
            }
            KitHaptics.success()
        } catch let error as KitError {
            failure = error.message
            KitHaptics.error()
        } catch { failure = KitError.server(0, nil).message }
    }
}

#if os(iOS)
struct WijahaProjectsScreen: View {
    @ObservedObject var model: ShellModel
    @ObservedObject private var native = WijahaNative.shared
    @EnvironmentObject private var actions: WijahaHostActions
    @StateObject private var projects = WijahaProjectsModel()
    @State private var query = ""
    @State private var pendingDelete: WProject?
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.wijahaColumnWidth) private var columnWidth
    private var roomy: Bool { columnWidth > 0 ? columnWidth >= 400 : sizeClass == .regular }

    private var ar: Bool { native.arabic }

    var body: some View {
        NavigationStack {
            Group {
                if !native.settled {
                    KitSkeletonList(rows: 4)
                } else if !native.isSignedIn {
                    ScrollView {
                        VStack(spacing: 0) {
                            WijahaSignInPrompt(arabic: ar) { native.signIn(); actions.showPage() }
                            ProjectsGuide(arabic: ar)
                        }
                    }
                } else {
                    KitResourceView(resource: projects.resource, retry: { Task { await projects.load(force: true) } }) { list in
                        content(list.projects)
                    }
                }
            }
            .kitBackdrop()
            .navigationTitle(ar ? "مشاريعي المحفوظة" : "My saved projects")
            // On a wide screen the serif page head carries the title (as on the page); the bar keeps it small and quiet.
            .navigationBarTitleDisplayMode(roomy ? .inline : .large)
            .toolbar {
                if roomy, native.isSignedIn {
                    ToolbarItem(placement: .principal) { Text(verbatim: "").accessibilityHidden(true) }
                }
                WijahaMenu(arabic: ar, refresh: native.isSignedIn ? { Task { await projects.load(force: true) } } : nil,
                           openWeb: { actions.open("/projects") })
            }
        }
        .task(id: native.account) { await projects.load() }
        .onAppear { Task { await projects.load(force: true) } }
        .onChange(of: scenePhase) { phase in if phase == .active { Task { await projects.load(force: true) } } }
        .onReceive(NotificationCenter.default.publisher(for: .wijahaReturnedFromPage)) { _ in Task { await projects.load(force: true) } }
        .confirmationDialog(ar ? "حذف المشروع" : "Delete project", isPresented: Binding(get: { pendingDelete != nil }, set: { if !$0 { pendingDelete = nil } }),
                            titleVisibility: .visible, presenting: pendingDelete) { p in
            Button(ar ? "حذف المشروع" : "Delete project", role: .destructive) { Task { await projects.delete(p) } }
            Button(ar ? "إلغاء" : "Cancel", role: .cancel) {}
        } message: { _ in
            Text(ar ? "هل تريد نقل هذا المشروع إلى المحذوفات وإيقاف روابط مشاركته فوراً؟" : "Move this project to deleted items and stop its share links right away?")
        }
    }

    @ViewBuilder
    private func content(_ all: [WProject]) -> some View {
        let shown = WProjects.filter(all, query: query)
        VStack(spacing: 0) {
            if let failure = projects.failure {
                WijahaBanner(message: failure).padding([.horizontal, .top], KitTheme.Space.l)
            }
            if all.isEmpty {
                ScrollView {
                    VStack(spacing: 0) {
                        KitEmptyView(symbol: "folder", title: ar ? "لا مشاريع بعد. ابدأ بسؤال من الصفحة الرئيسية." : "No projects yet. Start with a question on the home page.",
                                     actionTitle: ar ? "ابدأ من الصفحة الرئيسية" : "Start from the home page") { model.open("/") }
                        ProjectsGuide(arabic: ar)
                    }
                }
            } else if roomy {
                cards(shown)
            } else {
                List {
                    ForEach(shown) { p in
                        Button { actions.open("/projects/" + (p.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? p.id)) } label: {
                            ProjectRow(project: p, arabic: ar)
                        }
                        .buttonStyle(.plain)
                        .listRowBackground(KitTheme.surface)
                        .opacity(projects.deleting.contains(p.id) ? 0.4 : 1)
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            Button(role: .destructive) { KitHaptics.warning(); pendingDelete = p } label: {
                                Label(ar ? "حذف" : "Delete", systemImage: "trash")
                            }
                        }
                        .contextMenu {
                            Button { actions.open("/projects/" + (p.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? p.id)) } label: {
                                Label(ar ? "افتح" : "Open", systemImage: "folder")
                            }
                            Button(role: .destructive) { pendingDelete = p } label: { Label(ar ? "حذف المشروع" : "Delete project", systemImage: "trash") }
                        }
                    }
                    if shown.isEmpty {
                        Text(ar ? "لا نتائج لهذا البحث." : "No results for this search.")
                            .font(.subheadline).foregroundStyle(KitTheme.textSecondary)
                            .frame(maxWidth: .infinity, alignment: .center)
                            .listRowBackground(Color.clear)
                    }
                }
                .scrollContentBackground(.hidden)
                .listStyle(.insetGrouped)
                .refreshable { await projects.load(force: true) }
                .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .automatic),
                            prompt: ar ? "ابحث في مشاريعك…" : "Search your projects…")
                .wijahaReadable(900)
            }
        }
    }

    private func open(_ p: WProject) {
        actions.open("/projects/" + (p.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? p.id))
    }

    /// iPad, Duo open: the page's card grid (`.wj-itemgrid`): bordered surface cards in two columns, a serif page
    /// head with its gold rule; delete stays one long press away, with the same confirmation.
    private func cards(_ shown: [WProject]) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: KitTheme.Space.xl) {
                WijahaPageHead(ar ? "مشاريعي المحفوظة" : "My saved projects")
                LazyVGrid(columns: [GridItem(.flexible(), spacing: KitTheme.Space.xl), GridItem(.flexible(), spacing: KitTheme.Space.xl)],
                          spacing: KitTheme.Space.xl) {
                    ForEach(shown) { p in
                        Button { open(p) } label: { ProjectRow(project: p, arabic: ar).padding(.vertical, 4).kitCard() }
                            .buttonStyle(KitPress())
                            .opacity(projects.deleting.contains(p.id) ? 0.4 : 1)
                            .contextMenu {
                                Button { open(p) } label: { Label(ar ? "افتح" : "Open", systemImage: "folder") }
                                Button(role: .destructive) { KitHaptics.warning(); pendingDelete = p } label: {
                                    Label(ar ? "حذف المشروع" : "Delete project", systemImage: "trash")
                                }
                            }
                            .accessibilityAction(named: Text(ar ? "حذف المشروع" : "Delete project")) { pendingDelete = p }
                    }
                }
                if shown.isEmpty {
                    Text(ar ? "لا نتائج لهذا البحث." : "No results for this search.")
                        .font(.subheadline).foregroundStyle(KitTheme.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .center)
                }
            }
            .padding(KitTheme.Space.l)
            .wijahaReadable(1000)
        }
        .refreshable { await projects.load(force: true) }
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .automatic),
                    prompt: ar ? "ابحث في مشاريعك…" : "Search your projects…")
    }
}

private struct ProjectRow: View {
    let project: WProject
    let arabic: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let intent = project.intent, !intent.isEmpty {
                Text(intent).font(.caption).foregroundStyle(WijahaTheme.goldInk)
            }
            Text(project.title).font(.body.weight(.semibold)).foregroundStyle(KitTheme.textPrimary).fixedSize(horizontal: false, vertical: true)
            if let date = WProjects.dateText(project.updatedAt, arabic: arabic) {
                Label((arabic ? "آخر تعديل: " : "Last updated: ") + date, systemImage: "clock")
                    .font(.footnote.monospacedDigit()).foregroundStyle(KitTheme.textSecondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 6)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint(arabic ? "يفتح المشروع في الويب" : "Opens the project on the web")
    }
}
#endif

/// What saving a result keeps: the same three lines as the page's `/projects` guide.
private struct ProjectsGuide: View {
    let arabic: Bool

    private var items: [(symbol: String, title: String, text: String)] {
        arabic ? [
            ("magnifyingglass", "اسأل واحفظ", "اكتب موقفك في الصفحة الرئيسية، ثم اضغط «احفظ كمشروع» تحت النتيجة."),
            ("clock", "إصدارات محفوظة", "تغيّر العدد أو الموعد؟ حدّث الخطة، وترى ما تغيّر وتستعيد أي إصدار سابق."),
            ("square.and.arrow.up", "رابط مشاركة مؤقت", "أرسل الخطة لفريقك برابط له تاريخ انتهاء، وألغِه متى شئت."),
        ] : [
            ("magnifyingglass", "Ask, then save", "Describe your situation on the home page, then press “Save as project” under the result."),
            ("clock", "Kept versions", "Numbers or date changed? Update the plan, see what changed and restore any earlier version."),
            ("square.and.arrow.up", "A temporary share link", "Send the plan to your team with a link that expires, and revoke it whenever you like."),
        ]
    }

    var body: some View {
        VStack(alignment: .leading, spacing: KitTheme.Space.m) {
            Text(arabic ? "ماذا يحفظ لك المشروع؟" : "What does a project keep for you?")
                .font(KitTheme.headline()).accessibilityAddTraits(.isHeader)
            ForEach(items, id: \.title) { item in
                HStack(alignment: .top, spacing: KitTheme.Space.m) {
                    Image(systemName: item.symbol).font(.title3).foregroundStyle(WijahaTheme.goldInk)
                        .frame(width: 32).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.title).font(.subheadline.weight(.bold)).foregroundStyle(KitTheme.textPrimary)
                        Text(item.text).font(.footnote).foregroundStyle(KitTheme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                }
                .padding(KitTheme.Space.m)
                .background(KitTheme.surface, in: RoundedRectangle(cornerRadius: KitTheme.Radius.l, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: KitTheme.Radius.l, style: .continuous).strokeBorder(KitTheme.separator, lineWidth: 1))
                .accessibilityElement(children: .combine)
            }
        }
        .padding(KitTheme.Space.l)
        .wijahaReadable(680)
    }
}
