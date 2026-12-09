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

/// The report laid out for paper: real A4 pages. The text is set once with TextKit and flowed page by page, so a page
/// ends between lines, never through one, and every page carries its number.
/// Same content and honesty rules as the screen (unassessed competencies stay «not assessed»).
enum WMacReportPDF {
    static let page = CGSize(width: 595, height: 842)
    static let margin: CGFloat = 48
    static let footer: CGFloat = 24

    @MainActor
    static func write(report: WReport, arabic: Bool, to url: URL, exportedAt: Date = Date()) -> Bool {
        let text = WMacReportText.build(report: report, arabic: arabic, exportedAt: exportedAt)
        let storage = NSTextStorage(attributedString: text)
        let layout = NSLayoutManager()
        storage.addLayoutManager(layout)
        let body = CGSize(width: page.width - margin * 2, height: page.height - margin * 2 - footer)
        var containers: [NSTextContainer] = []
        repeat {
            let c = NSTextContainer(size: body)
            c.lineFragmentPadding = 0
            layout.addTextContainer(c)
            containers.append(c)
            _ = layout.glyphRange(for: c)
        } while NSMaxRange(layout.glyphRange(for: containers.last!)) < layout.numberOfGlyphs && containers.count < 60

        var box = CGRect(origin: .zero, size: page)
        let info = [kCGPDFContextTitle as String: WLang.pick(report.scenarioTitleAr, report.scenarioTitleEn, arabic: arabic),
                    kCGPDFContextCreator as String: "WIJAHA"] as CFDictionary
        guard let pdf = CGContext(url as CFURL, mediaBox: &box, info) else { return false }
        var ok = true
        NSAppearance(named: .aqua)?.performAsCurrentDrawingAppearance {
            for (i, c) in containers.enumerated() {
                pdf.beginPDFPage(nil)
                pdf.saveGState()
                // TextKit draws top-down: flip the page.
                pdf.translateBy(x: 0, y: page.height)
                pdf.scaleBy(x: 1, y: -1)
                let ns = NSGraphicsContext(cgContext: pdf, flipped: true)
                NSGraphicsContext.saveGraphicsState()
                NSGraphicsContext.current = ns
                let range = layout.glyphRange(for: c)
                let origin = CGPoint(x: margin, y: margin)
                layout.drawBackground(forGlyphRange: range, at: origin)
                layout.drawGlyphs(forGlyphRange: range, at: origin)
                let number = NSAttributedString(string: "\(i + 1) / \(containers.count)",
                                                attributes: [.font: NSFont.monospacedDigitSystemFont(ofSize: 9, weight: .regular),
                                                             .foregroundColor: WMacReportText.secondary])
                let size = number.size()
                number.draw(at: CGPoint(x: (page.width - size.width) / 2, y: page.height - margin + 6))
                NSGraphicsContext.restoreGraphicsState()
                pdf.restoreGState()
                pdf.endPDFPage()
            }
            pdf.closePDF()
        }
        ok = ok && FileManager.default.fileExists(atPath: url.path)
        return ok
    }
}

/// The report as styled text (the light palette of DESIGN.md, the reading direction of the chosen language).
@MainActor
enum WMacReportText {
    nonisolated static let ink = NSColor(srgbRed: 0x0F / 255.0, green: 0x1B / 255.0, blue: 0x33 / 255.0, alpha: 1)
    nonisolated static let secondary = NSColor(srgbRed: 0x39 / 255.0, green: 0x44 / 255.0, blue: 0x5C / 255.0, alpha: 1)
    nonisolated static let goldInk = NSColor(srgbRed: 0x6E / 255.0, green: 0x51 / 255.0, blue: 0x26 / 255.0, alpha: 1)

    static func build(report r: WReport, arabic ar: Bool, exportedAt: Date) -> NSAttributedString {
        let out = NSMutableAttributedString()
        func para(_ spacingBefore: CGFloat = 0, after: CGFloat = 4, align: NSTextAlignment = .natural) -> NSParagraphStyle {
            let p = NSMutableParagraphStyle()
            p.baseWritingDirection = ar ? .rightToLeft : .leftToRight
            p.alignment = align
            p.paragraphSpacingBefore = spacingBefore
            p.paragraphSpacing = after
            p.lineSpacing = 2
            return p
        }
        func add(_ text: String, font: NSFont, color: NSColor = ink, style: NSParagraphStyle) {
            out.append(NSAttributedString(string: text + "\n", attributes: [.font: font, .foregroundColor: color, .paragraphStyle: style]))
        }
        let serif = NSFont.systemFont(ofSize: 22, weight: .bold).fontDescriptor.withDesign(.serif).flatMap { NSFont(descriptor: $0, size: 22) }
            ?? NSFont.boldSystemFont(ofSize: 22)
        let body = NSFont.systemFont(ofSize: 10.5)
        let small = NSFont.systemFont(ofSize: 9.5)
        let heading = NSFont.systemFont(ofSize: 13, weight: .bold)
        let locale = KitConfig.locale(english: !ar)

        add(ar ? "وجاهة · تقرير الأداء حسب الكفايات" : "WIJAHA · Competency report", font: .systemFont(ofSize: 10, weight: .bold), color: goldInk, style: para(after: 6))
        add(WLang.pick(r.scenarioTitleAr, r.scenarioTitleEn, arabic: ar), font: serif, style: para(after: 6))
        let exported = exportedAt.formatted(Date.FormatStyle(date: .long, time: .shortened).locale(locale))
        // The server's report carries no date of its own: the date printed is when this file was made.
        add((ar ? "تاريخ التصدير: " : "Exported: ") + exported, font: small, color: secondary, style: para(after: 2))
        add(ar ? "هذا التقييم يقيس الأداء داخل المحاكاة، ولا يغني عن التقييم العملي في الميدان."
               : "This assessment measures performance inside the simulation and does not replace practical assessment in the field.",
            font: small, color: secondary, style: para(after: 12))

        // The radar, drawn by the same view as the screen.
        if let image = radarImage(r) {
            let a = NSTextAttachment()
            a.attachmentCell = NSTextAttachmentCell(imageCell: image)
            let s = NSMutableAttributedString(attachment: a)
            s.append(NSAttributedString(string: "\n"))
            s.addAttributes([.paragraphStyle: para(after: 10, align: .center)], range: NSRange(location: 0, length: s.length))
            out.append(s)
        }

        add(ar ? "جواز وجاهة: الكفايات السبع" : "Wijaha passport: the seven competencies", font: heading, style: para(8, after: 6))
        for ax in WRadar.axes(r.competencyBreakdown) {
            let v = ax.pct.map { "\($0)%" } ?? (ar ? "لم تُقيَّم في هذه الجلسة" : "not assessed in this session")
            add(WCompetency.label(ax.code, arabic: ar) + " — " + v, font: body, color: ax.pct == nil ? secondary : ink, style: para(after: 3))
        }

        add(ar ? "أبرز نقاط القوة" : "Key strengths", font: heading, style: para(14, after: 6))
        if r.strengths.isEmpty { add("—", font: body, color: secondary, style: para()) }
        for st in r.strengths { add("• " + (ar ? st.noteAr : st.noteEn), font: body, style: para()) }

        add(ar ? "فرص التحسين المحددة" : "Specific improvement areas", font: heading, style: para(14, after: 6))
        if r.gaps.isEmpty {
            add(ar ? "لم تُرصد فجوات حرجة في هذه الجلسة." : "No critical gaps observed in this session.", font: body, color: secondary, style: para())
        }
        for g in r.gaps {
            add("• " + (ar ? g.noteAr : g.noteEn), font: body, style: para(after: 1))
            if let ex = WLang.pickOptional(g.exampleAr, g.exampleEn, arabic: ar) { add(ex, font: small, color: secondary, style: para()) }
        }

        add(ar ? "التحليل البروتوكولي والقواعد المرجعية" : "Protocol analysis and reference rules", font: heading, style: para(14, after: 6))
        if r.explanations.isEmpty { add("—", font: body, color: secondary, style: para()) }
        for e in r.explanations {
            add(ar ? e.feedbackAr : e.feedbackEn, font: body, style: para(after: 1))
            if let ids = e.ruleIds, !ids.isEmpty { add(ids.joined(separator: " · "), font: .monospacedSystemFont(ofSize: 8.5, weight: .regular), color: secondary, style: para(after: 6)) }
        }
        add("wijaha.web.app", font: small, color: secondary, style: para(16, align: .center))
        return out
    }

    private static func radarImage(_ r: WReport) -> NSImage? {
        let view = RadarChart(items: r.competencyBreakdown).frame(width: 220, height: 220).environment(\.colorScheme, .light)
        let renderer = ImageRenderer(content: view)
        renderer.scale = 2
        var image: NSImage?
        NSAppearance(named: .aqua)?.performAsCurrentDrawingAppearance { image = renderer.nsImage }
        image?.size = CGSize(width: 220, height: 220)
        return image
    }
}
