import Foundation
import CoreGraphics

/// The window owns the hinge. A web detail column may have no hinge of its own.
enum DuoShellPosture: Equatable {
    case single, book, stand

    static func resolve(bounds: CGRect, divisions: [CGRect]) -> Self {
        guard bounds.width > 0, bounds.height > 0 else { return .single }
        for division in divisions {
            let r = division.intersection(bounds)
            guard !r.isNull, r.width > 0, r.height > 0 else { continue }
            if r.height > r.width, r.minX > bounds.minX, r.maxX < bounds.maxX { return .book }
            if r.width > r.height, r.minY > bounds.minY, r.maxY < bounds.maxY { return .stand }
        }
        return .single
    }
}

// MARK: - What the server answers (the screens' copy of the shapes in src/shared/types.ts)
//
// Only the fields a native screen reads are declared; everything else the server sends is ignored.
// Every field the server could leave out is optional, so a newer server never breaks an older app.

enum WLang {
    /// The page's own choice (`window.__nativeData.locale`): the screens speak the same language.
    static func pick(_ ar: String, _ en: String, arabic: Bool) -> String { arabic ? ar : en }
    static func pickOptional(_ ar: String?, _ en: String?, arabic: Bool) -> String? {
        let v = arabic ? ar : en
        return (v?.isEmpty ?? true) ? nil : v
    }
}

// MARK: Projects

struct WProject: Codable, Hashable, Identifiable {
    var id: String
    var title: String
    var intent: String?
    var updatedAt: String?
}

struct WProjectList: Codable, Equatable {
    var projects: [WProject]
}

enum WProjects {
    /// Same filter as the page: the title, case-insensitive, trimmed.
    static func filter(_ list: [WProject], query: String) -> [WProject] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return list }
        return list.filter { $0.title.lowercased().contains(q) }
    }

    /// The server sends ISO-8601 with fractional seconds ("2026-12-01T10:20:30.123Z").
    static func parse(_ iso: String?) -> Date? {
        guard let iso, !iso.isEmpty else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }

    /// Siri and Shortcuts know the projects the Projects screen last loaded plus the page's recent ones, once each,
    /// only those with a title and an id that can be a route.
    static func merge(cached: [WProject], recent: [WProject]) -> [WProject] {
        var out: [WProject] = []
        for p in cached + recent where !out.contains(where: { $0.id == p.id }) {
            guard !p.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, WProjects.safeID(p.id) else { continue }
            out.append(p)
        }
        return out
    }

    static func safeID(_ id: String) -> Bool {
        !id.isEmpty && id.count <= 64 && id.range(of: #"^[A-Za-z0-9_\-]+$"#, options: .regularExpression) != nil
    }

    static func dateText(_ iso: String?, arabic: Bool) -> String? {
        guard let date = parse(iso) else { return nil }
        let f = DateFormatter()
        f.locale = Locale(identifier: arabic ? "ar_KW@numbers=latn" : "en_US")
        f.dateStyle = .medium
        f.timeStyle = .none
        return f.string(from: date)
    }
}

// MARK: Practice

struct WScenario: Codable, Hashable, Identifiable {
    var id: String
    var titleAr: String
    var titleEn: String
    var descriptionAr: String?
    var descriptionEn: String?
    var level: Int
    var estimatedMinutes: Int
    var competencies: [String]?

    func title(arabic: Bool) -> String { WLang.pick(titleAr, titleEn, arabic: arabic) }
    func summary(arabic: Bool) -> String? { WLang.pickOptional(descriptionAr, descriptionEn, arabic: arabic) }
}

struct WScenarioList: Codable, Equatable {
    var scenarios: [WScenario]
}

struct WPersona: Codable, Hashable {
    var nameAr: String
    var nameEn: String
    var roleAr: String
    var roleEn: String
    var styleAr: String?
    var styleEn: String?
}

struct WOption: Codable, Hashable, Identifiable {
    var id: String
    var textAr: String
    var textEn: String
}

struct WNode: Codable, Hashable, Identifiable {
    var id: String
    var narrativeAr: String
    var narrativeEn: String
    var persona: WPersona?
    var kind: String
    var options: [WOption]?
    var promptHintAr: String?
    var promptHintEn: String?
    var isEnd: Bool?

    var isChoice: Bool { kind == "choice" }
    func narrative(arabic: Bool) -> String { WLang.pick(narrativeAr, narrativeEn, arabic: arabic) }
    func hint(arabic: Bool) -> String? { WLang.pickOptional(promptHintAr, promptHintEn, arabic: arabic) }
}

struct WScenarioFull: Codable, Hashable {
    var id: String
    var titleAr: String
    var titleEn: String
    var nodes: [WNode]
    func title(arabic: Bool) -> String { WLang.pick(titleAr, titleEn, arabic: arabic) }
}

struct WSimulationStart: Codable {
    var runId: String
    var scenario: WScenarioFull
    var currentNodeId: String?
}

struct WStepFeedback: Codable, Hashable {
    var ar: String
    var en: String
    var ruleIds: [String]?
}

struct WStepResponse: Codable {
    var finished: Bool
    var nextNodeId: String?
    var stepFeedback: WStepFeedback
}

enum WSimulation {
    /// Steps the person plays (the ending nodes are not steps).
    static func playable(_ nodes: [WNode]) -> [WNode] { nodes.filter { !($0.isEnd ?? false) } }

    static func index(of nodeId: String, in nodes: [WNode]) -> Int? { playable(nodes).firstIndex { $0.id == nodeId } }

    /// The progress bar of the page: (position + 1) / steps, 20 % when the scenario has no steps.
    static func progressPercent(nodeId: String, nodes: [WNode]) -> Int {
        let list = playable(nodes)
        guard !list.isEmpty else { return 20 }
        let i = max(0, list.firstIndex { $0.id == nodeId } ?? 0)
        return Int((Double(i + 1) / Double(list.count) * 100).rounded())
    }

    /// The submit button of the page: a chosen option, or at least two characters of free text.
    static func canSubmit(node: WNode, optionId: String, freeText: String) -> Bool {
        if node.isChoice { return !optionId.isEmpty }
        return freeText.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2
    }

    /// The step body exactly as the page sends it.
    static func stepBody(node: WNode, optionId: String, freeText: String) -> [String: Any] {
        ["nodeId": node.id, "optionId": node.isChoice ? optionId : "", "freeText": node.isChoice ? "" : freeText]
    }
}

// MARK: Report

struct WCompetencyScore: Codable, Hashable {
    var competency: String
    var score: Double
    var maxScore: Double
    var pct: Int
}
struct WStrength: Codable, Hashable { var competency: String; var noteAr: String; var noteEn: String }
struct WGap: Codable, Hashable {
    var competency: String
    var noteAr: String
    var noteEn: String
    var exampleAr: String?
    var exampleEn: String?
}
struct WExplanation: Codable, Hashable {
    var stepNodeId: String?
    var feedbackAr: String
    var feedbackEn: String
    var ruleIds: [String]?
}
struct WHistoryPoint: Codable, Hashable { var runIndex: Int; var avgPct: Int }
struct WExpertSuggestion: Codable, Hashable {
    var trigger: String
    var serviceId: String
    var expertSlug: String
    var expertName: String
    var serviceTitle: String
    var reason: String
}

struct WReport: Codable, Equatable {
    var runId: String
    var scenarioTitleAr: String
    var scenarioTitleEn: String
    var competencyBreakdown: [WCompetencyScore]
    var strengths: [WStrength]
    var gaps: [WGap]
    var explanations: [WExplanation]
    var recommendedNextScenarioId: String?
    var expertBridgeSuggestion: WExpertSuggestion?
    var historyPoints: [WHistoryPoint]?
}

struct WReportEnvelope: Codable, Equatable { var report: WReport }

enum WCompetency {
    static let codes = ["C1", "C2", "C3", "C4", "C5", "C6", "C7"]
    private static let namesAr = ["C1": "الاستقبال والتوديع", "C2": "الأسبقية والجلوس", "C3": "الضيافة وآداب المائدة",
                                  "C4": "التواصل بين الثقافات", "C5": "المراسلات الرسمية", "C6": "إدارة المواقف الطارئة", "C7": "التخطيط والتنسيق"]
    private static let namesEn = ["C1": "Reception and farewell", "C2": "Precedence and seating", "C3": "Hospitality and table etiquette",
                                  "C4": "Intercultural communication", "C5": "Official correspondence", "C6": "Handling emergencies", "C7": "Planning and coordination"]
    static func name(_ code: String, arabic: Bool) -> String { (arabic ? namesAr : namesEn)[code] ?? code }
    static func label(_ code: String, arabic: Bool) -> String { "\(code) · \(name(code, arabic: arabic))" }
}

/// The expert bridge's link, built as the page builds it (`encodeURIComponent` on every value).
enum WExpertLink {
    /// encodeURIComponent's unreserved set: A–Z a–z 0–9 - _ . ! ~ * ' ( )
    private static let component: CharacterSet = {
        var set = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
        set.insert(charactersIn: "-_.!~*'()")
        return set
    }()
    static func encode(_ value: String) -> String { value.addingPercentEncoding(withAllowedCharacters: component) ?? value }
    static func path(_ s: WExpertSuggestion, projectId: String? = nil) -> String {
        var path = "/request/" + encode(s.serviceId) + "?trigger=" + encode(s.trigger)
        if let projectId, !projectId.isEmpty { path += "&projectId=" + encode(projectId) }
        return path
    }
}

/// The practice list's themed icons, in the page's order (Handshake, Utensils, Mic, Plane, Gift, Users), by position.
enum WScenarioIcon {
    static let symbols = ["person.2.wave.2", "fork.knife", "mic", "airplane", "gift", "person.3"]
    static func symbol(at index: Int) -> String { symbols[((index % symbols.count) + symbols.count) % symbols.count] }
}

/// The passport's stamping rhythm (the page: 120 ms lead, one seal every 360 ms).
enum WPassport {
    static let lead: Double = 0.12
    static let step: Double = 0.36
    static func delay(at index: Int) -> Double { lead + Double(max(0, index)) * step }
}

/// The radar of the report, with the page's honesty rule: a competency that was not assessed has no value
/// and no point, and fewer than three assessed axes draw no polygon (it would imply data that does not exist).
enum WRadar {
    struct Axis: Equatable { let code: String; let index: Int; let pct: Int? }

    static func axes(_ items: [WCompetencyScore]) -> [Axis] {
        let map = Dictionary(items.map { ($0.competency, $0.pct) }, uniquingKeysWith: { a, _ in a })
        return WCompetency.codes.enumerated().map { Axis(code: $1, index: $0, pct: map[$1]) }
    }

    /// Unit-circle point (x right, y down) of an axis at `pct` percent of the radius, starting at the top.
    static func point(index: Int, count: Int = 7, pct: Double) -> (x: Double, y: Double) {
        let angle = Double.pi * 2 * Double(index) / Double(count) - Double.pi / 2
        let r = max(0, min(100, pct)) / 100
        return (r * cos(angle), r * sin(angle))
    }

    static func polygon(_ axes: [Axis]) -> [(x: Double, y: Double)]? {
        let assessed = axes.filter { $0.pct != nil }
        guard assessed.count >= 3 else { return nil }
        return assessed.map { point(index: $0.index, pct: Double($0.pct!)) }
    }

    /// The colour band of a bar: >= 75 success, >= 50 gold, otherwise warning.
    enum Band { case strong, middle, weak }
    static func band(_ pct: Int) -> Band { pct >= 75 ? .strong : pct >= 50 ? .middle : .weak }
}

// MARK: Home: a hint of what the request is about (port of src/lib/understanding-preview.ts)

enum WUnderstanding {
    struct Chip: Equatable, Identifiable { let key: String; let icon: String; let label: String; var id: String { key } }

    private static func re(_ p: String) -> NSRegularExpression { try! NSRegularExpression(pattern: p, options: [.caseInsensitive]) }
    private static func has(_ r: NSRegularExpression, _ s: String) -> Bool {
        r.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil
    }

    private static let countries: [(NSRegularExpression, String, String)] = [
        (re("الصين|صيني|china|chinese"), "الصين", "China"),
        (re("اليابان|ياباني|japan"), "اليابان", "Japan"),
        (re("كوري|كوريا|korea"), "كوريا", "Korea"),
        (re("الهند|هندي|india"), "الهند", "India"),
        (re("بولند|وارسو|poland|warsaw"), "بولندا", "Poland"),
        (re("فرنس|باريس|france|paris"), "فرنسا", "France"),
        (re("ألمان|المان|germany|berlin"), "ألمانيا", "Germany"),
        (re("بريطان|لندن|britain|london|\\buk\\b"), "بريطانيا", "United Kingdom"),
        (re("أمريك|امريك|واشنطن|america|\\busa\\b"), "الولايات المتحدة", "United States"),
        (re("تركي|اسطنبول|turkey|türkiye"), "تركيا", "Türkiye"),
        (re("السعودي|الرياض|saudi|riyadh"), "السعودية", "Saudi Arabia"),
        (re("الإمارات|الامارات|دبي|ابوظبي|أبوظبي|uae|dubai"), "الإمارات", "UAE"),
        (re("قطر|الدوحة|qatar|doha"), "قطر", "Qatar"),
        (re("مصر|القاهرة|egypt|cairo"), "مصر", "Egypt"),
        (re("الكويت|كويتي|kuwait"), "الكويت", "Kuwait"),
    ]
    private static let occasions: [(NSRegularExpression, String, String, String)] = [
        (re("وفد|delegation"), "delegation", "وفد زائر", "Visiting delegation"),
        (re("عشاء|عشا|غداء|غدا|عزيم|مائدة|dinner|lunch|banquet"), "meal", "مأدبة", "Formal meal"),
        (re("مذكرة تفاهم|اتفاقي|توقيع|mou|agreement|signing"), "signing", "توقيع اتفاقية", "Signing"),
        (re("هدي|gift"), "gift", "هدية", "Gift"),
        (re("دعوة|invitation"), "invite", "دعوة رسمية", "Invitation"),
        (re("زيارة عمل|نزور|بنزور|رحلة|سفر|business trip|visit to"), "trip", "زيارة للخارج", "Trip abroad"),
        (re("جلوس|ترتيب|الطاولة|seating|precedence"), "seating", "ترتيب جلوس", "Seating"),
    ]
    private static let venues: [(NSRegularExpression, String, String)] = [
        (re("مطعم|restaurant"), "مطعم", "Restaurant"),
        (re("فندق|hotel"), "فندق", "Hotel"),
        (re("جامع|university|campus"), "جامعة", "University"),
        (re("شرك|company|corporate"), "شركة", "Company"),
        (re("وزار|حكوم|ministry|government"), "جهة حكومية", "Government"),
    ]
    private static let whens: [(NSRegularExpression, String, String)] = [
        (re("بكرة|باجر|بكره|غدا|غداً|tomorrow"), "غداً", "Tomorrow"),
        (re("اليوم|الليلة|tonight|today"), "اليوم", "Today"),
        (re("الأسبوع القادم|الاسبوع الجاي|next week"), "الأسبوع القادم", "Next week"),
    ]
    private static let high = re("وزير|معالي|سفير|سفارة|رئيس دولة|سمو|ministe|ambassador|head of state|royal")
    private static let vip = re("vip|كبار|رفيع")
    private static let count = try! NSRegularExpression(pattern: "(?:^|\\s)(\\d{1,4})\\s*(?:شخص|اشخاص|أشخاص|ضيف|ضيوف|مشارك|people|guests|persons)?", options: [.caseInsensitive])

    static func toWestern(_ s: String) -> String {
        var out = ""
        for ch in s {
            if let i = "٠١٢٣٤٥٦٧٨٩".firstIndex(of: ch) { out.append(String("٠١٢٣٤٥٦٧٨٩".distance(from: "٠١٢٣٤٥٦٧٨٩".startIndex, to: i))) } else { out.append(ch) }
        }
        return out
    }

    static func preview(_ raw: String, arabic: Bool) -> [Chip] {
        let text = toWestern(raw.trimmingCharacters(in: .whitespacesAndNewlines))
        guard text.count >= 4 else { return [] }
        var chips: [Chip] = []
        if let o = occasions.first(where: { has($0.0, text) }) { chips.append(Chip(key: "occ", icon: o.1, label: arabic ? o.2 : o.3)) }
        if let c = countries.first(where: { has($0.0, text) }) { chips.append(Chip(key: "country", icon: "country", label: arabic ? c.1 : c.2)) }
        if let m = count.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
           let r = Range(m.range(at: 1), in: text), let n = Int(text[r]), n > 1 {
            chips.append(Chip(key: "count", icon: "count", label: arabic ? "\(n) ضيوف" : "\(n) guests"))
        }
        if let w = whens.first(where: { has($0.0, text) }) { chips.append(Chip(key: "when", icon: "when", label: arabic ? w.1 : w.2)) }
        if let v = venues.first(where: { has($0.0, text) }) { chips.append(Chip(key: "venue", icon: "venue", label: arabic ? v.1 : v.2)) }
        let isHigh = has(high, text)
        if has(vip, text) || isHigh {
            chips.append(Chip(key: "level", icon: "level",
                              label: arabic ? (isHigh ? "رفيع المستوى · مراجعة خبير" : "كبار الضيوف") : (isHigh ? "High level · expert review" : "VIP guests")))
        }
        return chips
    }
}

// MARK: Tools (the page's list in src/pages/tools/ToolsHubPage.tsx; every tool opens in the web for now)

struct WTool: Identifiable, Hashable {
    let path: String
    let symbol: String
    let ar: String
    let en: String
    var id: String { path }
    func title(arabic: Bool) -> String { arabic ? ar : en }
}

enum WTools {
    static let all: [WTool] = [
        WTool(path: "/seating", symbol: "chair.lounge", ar: "الجلوس", en: "Seating"),
        WTool(path: "/visuals", symbol: "square.on.square.squareshape.controlhandles", ar: "المرئيات", en: "Visuals"),
        WTool(path: "/showcase", symbol: "diamond", ar: "المعرض", en: "3D showcase"),
        WTool(path: "/posture", symbol: "figure.stand", ar: "لغة الجسد", en: "Body language"),
        WTool(path: "/live", symbol: "dot.radiowaves.left.and.right", ar: "وجاهة مباشر", en: "Protocol LIVE"),
        WTool(path: "/voice", symbol: "mic", ar: "محاكاة صوتية", en: "Voice practice"),
        WTool(path: "/photo-check", symbol: "camera", ar: "فحص الصورة", en: "Photo check"),
        WTool(path: "/event", symbol: "list.clipboard", ar: "ملف الفعالية", en: "Event file"),
        WTool(path: "/org-protocol", symbol: "building.2", ar: "بروتوكول المؤسسة", en: "Org protocol"),
        WTool(path: "/occasions", symbol: "dot.scope", ar: "رادار المناسبات", en: "Occasions"),
        WTool(path: "/learn", symbol: "rosette", ar: "التعلّم", en: "Learning"),
        WTool(path: "/check", symbol: "checkmark.seal", ar: "فحص الخطة", en: "Plan check"),
        WTool(path: "/review", symbol: "checkmark.shield", ar: "حالة المراجعة", en: "Review status"),
    ]
}

/// What Siri or Shortcuts asks the page for, through the host of a native screen. Nothing here ever sends a request:
/// a tool opens, and a home request is only written into the box (the person presses send themselves).
struct WPageRequest: Equatable {
    var root: String
    var path: String?
    /// Text to put in the home request box (never submitted); empty just opens the box.
    var draft: String?

    /// A tool of the Tools screen (opens over the Tools tab).
    static func tool(_ path: String) -> WPageRequest? {
        guard WTools.all.contains(where: { $0.path == path }) else { return nil }
        return WPageRequest(root: "/tools", path: path, draft: nil)
    }

    /// The home request box, prefilled: trimmed, at most 2000 characters (the box's own limit); blank opens it empty.
    static func prefill(_ raw: String?) -> WPageRequest? {
        let q = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard q.count <= 2000 else { return nil }
        return WPageRequest(root: "/", path: nil, draft: q)
    }

    /// Who carries the request out. A native screen's host lifts its layer and opens it itself. A web-first root
    /// (no native screen there any more) has no host listening, so the page does it directly. Otherwise Siri «افتح أداة»,
    /// «اكتب طلباً» and the Control Center ask box would wait for a host that is never there.
    enum Delivery: Equatable {
        case host
        case page(path: String?, draft: String?)
    }

    func delivery(nativeRoots: Set<String> = WRoute.phoneNativeRoots) -> Delivery {
        nativeRoots.contains(root) ? .host : .page(path: path, draft: draft)
    }
}

// MARK: Where the page is (so the shell knows when a native screen may show)

enum WRoute {
    /// The iPhone/iPad roots that still show a native screen (design/wow: web-first, only Practice keeps its runner
    /// and Live Activity). The Mac keeps its own native studio: `nativeRoots` below is unchanged.
    static let phoneNativeRoots: Set<String> = ["/practice"]

    /// A native screen shows only at its own root. A deeper route of the same family (a project, a result) is the page's.
    static func isDeep(path: String?, root: String) -> Bool {
        guard let path, !path.isEmpty else { return false }
        let clean = String(path.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first ?? "")
        if root == "/" { return clean == "/r" || clean.hasPrefix("/r/") }
        return clean.hasPrefix(root + "/")
    }

    static func isRoot(path: String?, root: String) -> Bool {
        guard let path else { return false }
        let clean = String(path.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).first ?? "")
        return clean == root || clean == root + "/"
    }

    /// Destinations that have a native screen (the ids the page publishes).
    static let nativeRoots: Set<String> = ["/", "/projects", "/tools", "/practice"]
}

/// The page's published snapshot (`window.__nativeData`), as it arrives from the shell script.
struct WPageData: Equatable {
    var account: String?
    var arabic: Bool
    var recentProjects: [WProject]

    static func decode(_ any: Any?) -> WPageData? {
        guard let d = any as? [String: Any], (d["v"] as? Int) == 1 else { return nil }
        let account = (d["account"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        let recent: [WProject] = (d["recentProjects"] as? [[String: Any]] ?? []).compactMap { r in
            guard let id = r["id"] as? String, !id.isEmpty else { return nil }
            return WProject(id: id, title: (r["title"] as? String) ?? "", intent: nil, updatedAt: nil)
        }
        return WPageData(account: account, arabic: (d["locale"] as? String) != "en", recentProjects: recent)
    }
}

// MARK: - Universal Links (a wijaha.web.app link tapped in Mail, Messages, Notes…)

/// Which address a tapped link may open inside the app. The same paths as
/// deploy/hosting/.well-known/apple-app-site-association: the site's pages, never the API,
/// the sign-in handoff or the pricing page. Only the app's own host over https; the query keeps
/// only route parameters, never a sign-in code or token.
enum WijahaLinks {
    static let blockedPrefixes = ["/api/", "/auth/", "/app-handoff/", "/__/", "/admin", "/dev/", "/pricing", "/assets/"]
    static let droppedQuery: Set<String> = ["code", "token", "verifier", "state", "apikey", "oobcode"]

    static func route(_ url: URL?, host: String) -> URL? {
        guard let url, !host.isEmpty, var c = URLComponents(url: url, resolvingAgainstBaseURL: false),
              c.scheme?.lowercased() == "https", c.host?.lowercased() == host.lowercased() else { return nil }
        let path = c.path.isEmpty ? "/" : c.path
        let blocked = blockedPrefixes.contains { p in
            p.hasSuffix("/") ? (path.hasPrefix(p) || path + "/" == p) : (path == p || path.hasPrefix(p + "/"))
        }
        if blocked { return nil }
        if path.contains("..") { return nil }
        c.user = nil; c.password = nil; c.port = nil
        c.path = path
        let kept = (c.queryItems ?? []).filter { !droppedQuery.contains($0.name.lowercased()) }
        c.queryItems = kept.isEmpty ? nil : kept
        return c.url
    }
}


// MARK: - iPhone Duo closed (the side tab rail)

/// The only gate for the rail's top capsule on web tabs: UIKit's own report (iOS 27.1+, `reservedRegions`), never a
/// guess from the window's shape (which misfires on iPad Split View, Stage Manager, the app on a Mac, the keyboard).
/// Duo closed = an active occlusion region (the system's clock/battery column) at the top trailing corner, and no hinge.
enum DuoRailLogic {
    /// Only the column-shaped occlusions may stand for Duo's clock column. A window (unlike the page's own view) also
    /// reports the status bar strip on a regular iPhone: {0, 0, 402, 54} in portrait and {820, 0, 54, 402} in one
    /// landscape, both touching the trailing edge at the top. Passed to isClosed as is, every iPhone looked like Duo
    /// closed. A side column is under half the width and under half the height (Duo's is 84 x 174 of 466 x 678).
    static func sideColumns(_ occlusions: [CGRect], in bounds: CGSize) -> [CGRect] {
        occlusions.filter { $0.size.width > 0 && $0.size.width < bounds.width / 2 && $0.size.height < bounds.height / 2 }
    }

    static func isClosed(occlusions: [CGRect], divisions: [CGRect], bounds: CGSize) -> Bool {
        guard bounds.width > 0, bounds.height > 0, divisions.isEmpty else { return false }
        let trailing: CGFloat = bounds.width - 1
        let topBand: CGFloat = bounds.height * 0.25
        return occlusions.contains { (r: CGRect) -> Bool in
            guard r.size.width > 0, r.size.height > 0 else { return false }
            return r.origin.x + r.size.width >= trailing && r.origin.y < topBand
        }
    }

    /// The bar above a web tab is shown only on Duo closed AND when at least one rail button is drawn:
    /// an empty bar would be a blank band above the page.
    static func showsBar(closed: Bool, search: Bool, guide: Bool = false, alerts: Bool) -> Bool {
        closed && (search || guide || alerts)
    }

    /// With the bar shown, the web tab's page starts below it (a visible bar takes the touches across its frame,
    /// so nothing tappable may sit under it); without the bar the page runs under the top edge as always.
    static func ignoresTopSafeArea(bar: Bool) -> Bool { !bar }

    /// Where the single web view is shown. Only a top-level web tab starts its page below the rail bar; «المزيد»
    /// pages and a native screen's web layer still run under a titled bar, so their page keeps its own inset.
    enum Place: Equatable { case webTab, more, nativeScreen, elsewhere }

    /// The page drops its own top inset (data-duo-rail) only in a web tab whose rail bar is shown.
    static func marksPage(bar: Bool, place: Place) -> Bool { bar && place == .webTab }

    /// The page is told so it drops its own top inset (no double gap). Allow-listed: one fixed attribute, value
    /// "1" or removed, mirrored in sessionStorage so a reload re-applies it at document start (documentStartScript)
    /// before the first paint; nothing from outside reaches either script.
    static let railAttribute = "data-duo-rail"
    static func attributeScript(mark: Bool) -> String {
        mark ? "document.documentElement.setAttribute('data-duo-rail','1');try{sessionStorage.setItem('duo-rail','1')}catch(e){}"
             : "document.documentElement.removeAttribute('data-duo-rail');try{sessionStorage.removeItem('duo-rail')}catch(e){}"
    }
    static let documentStartScript =
        "try{if(sessionStorage.getItem('duo-rail')==='1')document.documentElement.setAttribute('data-duo-rail','1')}catch(e){}"
}
