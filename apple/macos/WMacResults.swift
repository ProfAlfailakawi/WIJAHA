import AppKit
import SwiftUI
import QuickLook
import PDFKit

// MARK: - «نتائجي»: the practice reports this Mac has shown

/// Run ids and catalogue titles of the reports opened on this Mac, per account (the sealed KitStore folder of the
/// signed-in person, erased with it). The report itself is always read again from the server.
@MainActor
final class WMacResultsStore: ObservableObject {
    static let shared = WMacResultsStore()
    @Published private(set) var items: [WMacResult] = []
    private static let key = "mac.results"
    private var native: WijahaNative { WijahaNative.shared }

    init() {
        NotificationCenter.default.addObserver(forName: .wijahaReportShown, object: nil, queue: .main) { note in
            guard let report = note.userInfo?["report"] as? WReport else { return }
            MainActor.assumeIsolated { WMacResultsStore.shared.note(report) }
        }
    }

    func reload() {
        items = native.isSignedIn ? (native.store.load([WMacResult].self, key: Self.key)?.value ?? []) : []
    }

    func note(_ report: WReport) {
        guard native.isSignedIn else { return }
        reload()
        items = WMacResults.record(items, WMacResults.entry(from: report, at: Date()))
        native.store.save(items, key: Self.key)
    }
}

// MARK: - Export: PDF (save panel), Quick Look, print

struct WMacReportToolbar: ToolbarContent {
    let report: WReport
    let arabic: Bool
    var body: some ToolbarContent {
        ToolbarItem(placement: .primaryAction) { WMacReportActions(report: report, arabic: arabic) }
    }
}

struct WMacReportActions: View {
    let report: WReport
    let arabic: Bool
    @State private var preview: URL?
    @State private var failed = false

    private var title: String { WLang.pick(report.scenarioTitleAr, report.scenarioTitleEn, arabic: arabic) }

    var body: some View {
        ControlGroup {
            Button { quickLook() } label: { Label(arabic ? "معاينة سريعة" : "Quick Look", systemImage: "eye") }
                .help(arabic ? "معاينة التقرير بصيغة PDF" : "Preview the report as PDF")
            Button { exportPDF() } label: { Label(arabic ? "تصدير PDF" : "Export PDF", systemImage: "arrow.down.doc") }
                .help(arabic ? "احفظ التقرير ملف PDF" : "Save the report as a PDF")
            Button { printReport() } label: { Label(arabic ? "طباعة" : "Print", systemImage: "printer") }
                .help(arabic ? "اطبع التقرير" : "Print the report")
        }
        .quickLookPreview($preview)
        .alert(arabic ? "تعذّر إنشاء ملف PDF." : "The PDF could not be created.", isPresented: $failed) { Button(arabic ? "حسناً" : "OK", role: .cancel) {} }
    }

    private func render(to url: URL) -> Bool { WMacReportPDF.write(report: report, arabic: arabic, to: url) }

    private func temporaryFile() -> URL? {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("reports", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent(WMacResults.pdfFileName(title: title, date: Date(), arabic: arabic))
        return render(to: url) ? url : nil
    }

    private func quickLook() {
        if let url = temporaryFile() { preview = url } else { failed = true }
    }

    private func exportPDF() {
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.pdf]
        panel.nameFieldStringValue = WMacResults.pdfFileName(title: title, date: Date(), arabic: arabic)
        panel.directoryURL = WMacPanels.downloadsFolder
        panel.canCreateDirectories = true
        let finish: (NSApplication.ModalResponse) -> Void = { r in
            guard r == .OK, let url = panel.url else { return }
            if !render(to: url) { failed = true }
        }
        if let w = NSApp.keyWindow { panel.beginSheetModal(for: w, completionHandler: finish) } else { finish(panel.runModal()) }
    }

    private func printReport() {
        guard let url = temporaryFile(), let doc = PDFDocument(url: url),
              let op = doc.printOperation(for: NSPrintInfo.shared, scalingMode: .pageScaleToFit, autoRotate: false) else { failed = true; return }
        if let w = NSApp.keyWindow { op.runModal(for: w, delegate: nil, didRun: nil, contextInfo: nil) } else { op.run() }
    }
}

/// The report laid out for paper: A4 pages, the light palette, the same content and honesty rules as the screen.
enum WMacReportPDF {
    static let page = CGSize(width: 595, height: 842)

    @MainActor
    static func write(report: WReport, arabic: Bool, to url: URL) -> Bool {
        let content = WMacReportDocument(report: report, arabic: arabic)
            .frame(width: page.width)
            .environment(\.colorScheme, .light)
            .environment(\.layoutDirection, arabic ? .rightToLeft : .leftToRight)
            .environment(\.locale, KitConfig.locale(english: !arabic))
        let renderer = ImageRenderer(content: content)
        renderer.proposedSize = ProposedViewSize(width: page.width, height: nil)
        var ok = false
        NSAppearance(named: .aqua)?.performAsCurrentDrawingAppearance {
            renderer.render { size, draw in
                var box = CGRect(origin: .zero, size: page)
                guard let pdf = CGContext(url as CFURL, mediaBox: &box, [kCGPDFContextTitle as String: report.scenarioTitleAr] as CFDictionary) else { return }
                let pages = max(1, Int((size.height / page.height).rounded(.up)))
                for i in 0..<pages {
                    pdf.beginPDFPage(nil)
                    pdf.saveGState()
                    // Page i shows the slice [i·H, (i+1)·H] from the top of the content.
                    pdf.translateBy(x: 0, y: CGFloat(i + 1) * page.height - size.height)
                    draw(pdf)
                    pdf.restoreGState()
                    pdf.endPDFPage()
                }
                pdf.closePDF()
                ok = true
            }
        }
        return ok && FileManager.default.fileExists(atPath: url.path)
    }
}

/// Paper version of the report (no scrolling, no buttons).
struct WMacReportDocument: View {
    let report: WReport
    let arabic: Bool
    private var ar: Bool { arabic }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 6) {
                Text(ar ? "وجاهة · تقرير الأداء حسب الكفايات" : "WIJAHA · Competency report").font(.system(size: 11, weight: .bold)).foregroundStyle(WMacStyle.goldInk)
                Text(WLang.pick(report.scenarioTitleAr, report.scenarioTitleEn, arabic: ar)).font(WMacStyle.pageTitle(24)).foregroundStyle(KitTheme.textPrimary)
                WMacTitleRule()
                Text(Date().formatted(Date.FormatStyle(date: .long, time: .shortened).locale(KitConfig.locale(english: !ar))))
                    .font(.system(size: 10)).foregroundStyle(KitTheme.textSecondary)
                Text(ar ? "هذا التقييم يقيس الأداء داخل المحاكاة، ولا يغني عن التقييم العملي في الميدان."
                        : "This assessment measures performance inside the simulation and does not replace practical assessment in the field.")
                    .font(.system(size: 10)).foregroundStyle(KitTheme.textSecondary)
            }
            HStack(alignment: .center, spacing: 18) {
                RadarChart(items: report.competencyBreakdown).frame(width: 190, height: 190)
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(WRadar.axes(report.competencyBreakdown), id: \.code) { ax in
                        HStack {
                            Text(WCompetency.label(ax.code, arabic: ar)).font(.system(size: 10, weight: .semibold))
                            Spacer(minLength: 6)
                            Text(ax.pct.map { "\($0)%" } ?? (ar ? "لم تُقيَّم" : "not assessed")).font(.system(size: 10).monospacedDigit())
                                .foregroundStyle(ax.pct == nil ? KitTheme.textSecondary : KitTheme.textPrimary)
                        }
                    }
                }
            }
            section(ar ? "أبرز نقاط القوة" : "Key strengths", lines: report.strengths.map { ar ? $0.noteAr : $0.noteEn },
                    empty: ar ? "—" : "—")
            section(ar ? "فرص التحسين المحددة" : "Specific improvement areas",
                    lines: report.gaps.map { g in [ar ? g.noteAr : g.noteEn, WLang.pickOptional(g.exampleAr, g.exampleEn, arabic: ar)].compactMap { $0 }.joined(separator: "\n") },
                    empty: ar ? "لم تُرصد فجوات حرجة في هذه الجلسة." : "No critical gaps observed in this session.")
            section(ar ? "التحليل البروتوكولي والقواعد المرجعية" : "Protocol analysis and reference rules",
                    lines: report.explanations.map { e in
                        let ids = (e.ruleIds ?? []).joined(separator: " · ")
                        return (ar ? e.feedbackAr : e.feedbackEn) + (ids.isEmpty ? "" : "\n" + ids)
                    }, empty: "—")
            Text(verbatim: "wijaha.web.app").font(.system(size: 9)).foregroundStyle(KitTheme.textSecondary).frame(maxWidth: .infinity)
        }
        .padding(36)
        .background(Color(kitHex: "#FFFDF8"))
    }

    private func section(_ title: String, lines: [String], empty: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.system(size: 13, weight: .bold)).foregroundStyle(KitTheme.textPrimary)
            Rectangle().fill(Color(kitHex: "#DED4C1")).frame(height: 0.5)
            if lines.isEmpty { Text(empty).font(.system(size: 10)).foregroundStyle(KitTheme.textSecondary) }
            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                Text(line).font(.system(size: 10.5)).foregroundStyle(KitTheme.textPrimary).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
