import SwiftUI

private struct WMacTool: Identifiable {
    let path: String
    let title: String
    let detail: String
    let symbol: String
    var id: String { path }
}

struct WMacStudio: View {
    @ObservedObject var model: WMacModel
    @State private var query = ""
    private let gold = Color(red: 0.79, green: 0.65, blue: 0.42)
    private let navy = Color(red: 0.06, green: 0.11, blue: 0.20)
    private let columns = [GridItem(.adaptive(minimum: 260, maximum: 390), spacing: 18)]

    private let tools: [WMacTool] = [
        .init(path: "/seating", title: "الجلوس", detail: "خطط توزيع الضيوف والمقاعد بوضوح.", symbol: "chair"),
        .init(path: "/visuals", title: "المرئيات", detail: "استكشف عرض المراسم بصورة تفاعلية.", symbol: "square.on.square"),
        .init(path: "/showcase", title: "المعرض ثلاثي الأبعاد", detail: "اعرض التفاصيل البصرية للمناسبة.", symbol: "cube.transparent"),
        .init(path: "/posture", title: "لغة الجسد", detail: "تدرّب على الوقفة والحضور.", symbol: "figure.stand"),
        .init(path: "/live", title: "وجاهة مباشر", detail: "تابع خطوات البروتوكول أثناء الحدث.", symbol: "dot.radiowaves.left.and.right"),
        .init(path: "/voice", title: "محاكاة صوتية", detail: "تدرّب على الإجابة والتقديم.", symbol: "mic"),
        .init(path: "/photo-check", title: "فحص الصورة", detail: "راجع عناصر صورتك المهنية.", symbol: "camera.viewfinder"),
        .init(path: "/event", title: "ملف الفعالية", detail: "نظّم تفاصيل المناسبة في مكان واحد.", symbol: "calendar.badge.clock"),
        .init(path: "/org-protocol", title: "بروتوكول المؤسسة", detail: "ارجع إلى دليل العمل المؤسسي.", symbol: "building.2"),
        .init(path: "/occasions", title: "رادار المناسبات", detail: "تعرّف على ما يناسب السياق.", symbol: "radar"),
        .init(path: "/learn", title: "التعلّم", detail: "تقدّم في وحدات المعرفة.", symbol: "graduationcap"),
        .init(path: "/check", title: "فحص الخطة", detail: "تحقّق من جاهزية خطتك.", symbol: "checklist"),
        .init(path: "/review", title: "حالة المراجعة", detail: "تابع مراجعة المحتوى.", symbol: "checkmark.shield"),
    ]

    private var shownTools: [WMacTool] {
        let tokens = query.split(whereSeparator: { $0.isWhitespace }).map { $0.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current) }
        return tools.filter { tool in
            let text = (tool.title + " " + tool.detail).folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
            return tokens.allSatisfy { text.contains($0) }
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 27) {
                hero
                switch model.section {
                case .home: homeContent
                case .studio: toolsContent
                case .practice: practiceContent
                case .projects: projectsContent
                case .website: EmptyView()
                }
            }
            .padding(32)
            .frame(maxWidth: 1320, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .background(Color(nsColor: .windowBackgroundColor))
        .searchable(text: $query, prompt: "ابحث في أدوات وجاهة")
    }

    private var hero: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("وجاهة · استوديو المراسم")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(gold)
                Spacer()
                Text("WIJAHA")
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .tracking(2)
                    .foregroundStyle(.secondary)
            }
            Text(model.section == .home ? "حضور يليق بالموقف" : model.section.rawValue)
                .font(.system(size: 40, weight: .bold, design: .serif))
            Text(subtitle)
                .font(.body)
                .foregroundStyle(.secondary)
            Rectangle().fill(gold.opacity(0.45)).frame(height: 2)
        }
        .accessibilityElement(children: .combine)
    }

    private var subtitle: String {
        switch model.section {
        case .home: "أدوات عملية للتخطيط والتدرّب على المراسم والإتيكيت."
        case .studio: "اختر أداة ثم أكمل عملك في المساحة التفاعلية."
        case .practice: "تدرّب على المواقف قبل أن تواجهها."
        case .projects: "ارجع إلى أعمالك المحفوظة في حسابك."
        case .website: ""
        }
    }

    private var homeContent: some View {
        VStack(alignment: .leading, spacing: 20) {
            LazyVGrid(columns: columns, alignment: .leading, spacing: 18) {
                feature(title: "استوديو الأدوات", detail: "الجلوس والمرئيات والفعاليات والمهارات.", symbol: "square.grid.2x2", tint: gold) { model.select(.studio) }
                feature(title: "التدريب العملي", detail: "سيناريوهات تفاعلية لتطوير حضورك.", symbol: "rosette", tint: gold) { model.select(.practice) }
                feature(title: "مشاريعي", detail: "تابع المشاريع التي حفظتها بعد الدخول.", symbol: "folder", tint: gold) { model.select(.projects) }
            }
            if model.signedIn && !model.projects.isEmpty {
                Text("آخر المشاريع").font(.title2.bold())
                projectGrid
            }
        }
    }

    private var toolsContent: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(verbatim: "\(shownTools.count) أداة").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
            if shownTools.isEmpty {
                ContentUnavailableView.search(text: query).frame(maxWidth: .infinity, minHeight: 280)
            } else {
                LazyVGrid(columns: columns, alignment: .leading, spacing: 18) {
                    ForEach(shownTools) { tool in
                        feature(title: tool.title, detail: tool.detail, symbol: tool.symbol, tint: gold) { model.open(tool.path) }
                    }
                }
            }
        }
    }

    private var practiceContent: some View {
        VStack(alignment: .leading, spacing: 18) {
            feature(title: "ابدأ التدريب", detail: "اختر سيناريو من مكتبة المواقف، ثم راجع تقرير الأداء داخل وجاهة.", symbol: "figure.speech", tint: gold) { model.open("/practice") }
            feature(title: "محاكاة صوتية", detail: "تمرّن على أسلوب الإجابة والتحدث في المواقف الرسمية.", symbol: "mic", tint: gold) { model.open("/voice") }
        }
    }

    private var projectsContent: some View {
        VStack(alignment: .leading, spacing: 18) {
            if model.signedIn {
                if model.projects.isEmpty {
                    ContentUnavailableView("لا مشاريع حديثة", systemImage: "folder", description: Text("تظهر هنا أحدث مشاريعك بعد حفظها."))
                        .frame(maxWidth: .infinity, minHeight: 280)
                } else { projectGrid }
                Button("عرض جميع المشاريع") { model.open("/projects") }
                    .buttonStyle(.borderedProminent)
            } else {
                ContentUnavailableView("سجّل الدخول لمشاريعك", systemImage: "person.crop.circle", description: Text("بيانات المشاريع مرتبطة بحسابك في وجاهة."))
                    .frame(maxWidth: .infinity, minHeight: 260)
                Button("افتح صفحة الدخول") { model.open("/projects") }
                    .buttonStyle(.borderedProminent)
            }
        }
    }

    private var projectGrid: some View {
        LazyVGrid(columns: columns, alignment: .leading, spacing: 18) {
            ForEach(model.projects) { project in
                feature(title: project.title, detail: "افتح مساحة المشروع", symbol: "folder.fill", tint: gold) {
                    model.open("/projects/\(project.id)")
                }
            }
        }
    }

    private func feature(title: String, detail: String, symbol: String, tint: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 17) {
                Image(systemName: symbol)
                    .font(.system(size: 25, weight: .medium))
                    .foregroundStyle(tint)
                    .frame(width: 52, height: 52)
                    .background(tint.opacity(0.12), in: RoundedRectangle(cornerRadius: 15))
                Text(title)
                    .font(.system(size: 22, weight: .semibold, design: .serif))
                    .foregroundStyle(.primary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text(detail)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Spacer(minLength: 0)
                Label("افتح", systemImage: "arrow.up.left")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(tint)
            }
            .frame(maxWidth: .infinity, minHeight: 190, alignment: .topLeading)
            .padding(20)
            .background(Color(nsColor: .controlBackgroundColor), in: RoundedRectangle(cornerRadius: 20))
            .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(tint.opacity(0.20)))
            .contentShape(RoundedRectangle(cornerRadius: 20))
        }
        .buttonStyle(.plain)
    }
}
