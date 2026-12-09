import XCTest
@testable import NativeKit
@testable import WijahaLogic

final class WijahaLogicTests: XCTestCase {

    // MARK: Decoding what the server really sends (shapes taken from server.ts and src/shared/types.ts)

    func testProjectListDecodesAndIgnoresExtraFields() throws {
        let json = """
        {"projects":[{"id":"p1","orgId":"o","ownerUid":"u","title":"عشاء رسمي","intent":"مأدبة","currentVersionId":"v1",
          "dismissedExpertTriggers":[],"createdAt":"2026-12-01T10:00:00.000Z","updatedAt":"2026-12-02T08:30:15.250Z","deletedAt":null},
         {"id":"p2","title":"زيارة وفد"}]}
        """
        let list = try KitAPI.decode(WProjectList.self, from: Data(json.utf8))
        XCTAssertEqual(list.projects.map(\.id), ["p1", "p2"])
        XCTAssertEqual(list.projects[0].intent, "مأدبة")
        XCTAssertNil(list.projects[1].updatedAt)
    }

    func testProjectDateParsingAcceptsFractionalAndPlainISO() {
        XCTAssertNotNil(WProjects.parse("2026-12-02T08:30:15.250Z"))
        XCTAssertNotNil(WProjects.parse("2026-12-02T08:30:15Z"))
        XCTAssertNil(WProjects.parse("yesterday"))
        XCTAssertNil(WProjects.parse(nil))
        XCTAssertNotNil(WProjects.dateText("2026-12-02T08:30:15Z", arabic: true))
    }

    func testProjectFilterMatchesTitleOnlyAndIgnoresCase() {
        let list = [WProject(id: "1", title: "Delegation Dinner", intent: "x", updatedAt: nil),
                    WProject(id: "2", title: "زيارة وفد", intent: "dinner", updatedAt: nil)]
        XCTAssertEqual(WProjects.filter(list, query: "  DINNER ").map(\.id), ["1"])
        XCTAssertEqual(WProjects.filter(list, query: "وفد").map(\.id), ["2"])
        XCTAssertEqual(WProjects.filter(list, query: "   ").count, 2)
        XCTAssertTrue(WProjects.filter(list, query: "zzz").isEmpty)
    }

    func testScenarioListDecodesWithoutNodes() throws {
        let json = """
        {"scenarios":[{"id":"s1","titleAr":"استقبال","titleEn":"Reception","descriptionAr":"و","descriptionEn":"d","audience":["corporate"],
          "level":2,"competencies":["C1","C4"],"learningObjectivesAr":[],"estimatedMinutes":6,"status":"approved","isDemo":true,"nodes":[{"id":"n1"}],"rubric":{}}]}
        """
        let list = try KitAPI.decode(WScenarioList.self, from: Data(json.utf8))
        XCTAssertEqual(list.scenarios.first?.estimatedMinutes, 6)
        XCTAssertEqual(list.scenarios.first?.title(arabic: false), "Reception")
        XCTAssertEqual(list.scenarios.first?.title(arabic: true), "استقبال")
    }

    private let startJSON = """
    {"runId":"run_1","currentNodeId":"n1","scenario":{"id":"s1","titleAr":"ع","titleEn":"E","nodes":[
      {"id":"n1","kind":"choice","narrativeAr":"موقف","narrativeEn":"Situation","persona":{"nameAr":"أ","nameEn":"A","roleAr":"ر","roleEn":"R","styleAr":"س","styleEn":"S"},
       "options":[{"id":"o1","textAr":"أ","textEn":"a","next":"n2","scores":{"C1":2},"feedbackAr":"f","feedbackEn":"f","ruleIds":["R1"]},{"id":"o2","textAr":"ب","textEn":"b"}]},
      {"id":"n2","kind":"free_text","narrativeAr":"اكتب","narrativeEn":"Write","promptHintAr":"تلميح","freeTextCriterionId":"k1"},
      {"id":"end","kind":"choice","narrativeAr":"نهاية","narrativeEn":"End","isEnd":true}]}}
    """

    func testSimulationStartDecodes() throws {
        let s = try KitAPI.decode(WSimulationStart.self, from: Data(startJSON.utf8))
        XCTAssertEqual(s.runId, "run_1")
        XCTAssertEqual(s.scenario.nodes.count, 3)
        XCTAssertEqual(s.scenario.nodes[0].options?.count, 2)
        XCTAssertEqual(s.scenario.nodes[1].hint(arabic: true), "تلميح")
        XCTAssertNil(s.scenario.nodes[1].hint(arabic: false))
    }

    func testSimulationRules() throws {
        let nodes = try KitAPI.decode(WSimulationStart.self, from: Data(startJSON.utf8)).scenario.nodes
        XCTAssertEqual(WSimulation.playable(nodes).map(\.id), ["n1", "n2"])
        XCTAssertEqual(WSimulation.progressPercent(nodeId: "n1", nodes: nodes), 50)
        XCTAssertEqual(WSimulation.progressPercent(nodeId: "n2", nodes: nodes), 100)
        XCTAssertEqual(WSimulation.progressPercent(nodeId: "zzz", nodes: nodes), 50)   // unknown node = first step, as the page
        XCTAssertEqual(WSimulation.progressPercent(nodeId: "n1", nodes: []), 20)
        let choice = nodes[0], free = nodes[1]
        XCTAssertFalse(WSimulation.canSubmit(node: choice, optionId: "", freeText: "long text"))
        XCTAssertTrue(WSimulation.canSubmit(node: choice, optionId: "o1", freeText: ""))
        XCTAssertFalse(WSimulation.canSubmit(node: free, optionId: "", freeText: " a "))
        XCTAssertTrue(WSimulation.canSubmit(node: free, optionId: "", freeText: "نعم"))
    }

    func testStepBodyIsWhatThePageSends() throws {
        let nodes = try KitAPI.decode(WSimulationStart.self, from: Data(startJSON.utf8)).scenario.nodes
        let a = WSimulation.stepBody(node: nodes[0], optionId: "o1", freeText: "stale text")
        XCTAssertEqual(a["nodeId"] as? String, "n1"); XCTAssertEqual(a["optionId"] as? String, "o1"); XCTAssertEqual(a["freeText"] as? String, "")
        let b = WSimulation.stepBody(node: nodes[1], optionId: "stale", freeText: "جواب")
        XCTAssertEqual(b["optionId"] as? String, ""); XCTAssertEqual(b["freeText"] as? String, "جواب")
    }

    func testStepResponseDecodes() throws {
        let json = #"{"finished":false,"nextNodeId":"n2","stepFeedback":{"ar":"أحسنت","en":"Well done","ruleIds":["R1","R2"]},"extra":1}"#
        let r = try KitAPI.decode(WStepResponse.self, from: Data(json.utf8))
        XCTAssertEqual(r.nextNodeId, "n2"); XCTAssertEqual(r.stepFeedback.ruleIds, ["R1", "R2"]); XCTAssertFalse(r.finished)
        let end = try KitAPI.decode(WStepResponse.self, from: Data(#"{"finished":true,"stepFeedback":{"ar":"a","en":"e"}}"#.utf8))
        XCTAssertTrue(end.finished); XCTAssertNil(end.nextNodeId); XCTAssertNil(end.stepFeedback.ruleIds)
    }

    private let reportJSON = """
    {"report":{"runId":"run_1","scenarioId":"s1","scenarioTitleAr":"ع","scenarioTitleEn":"E","completedAt":"2026-12-02T08:00:00.000Z",
     "competencyBreakdown":[{"competency":"C1","score":4,"maxScore":6,"pct":67},{"competency":"C3","score":3,"maxScore":3,"pct":100},{"competency":"C5","score":0,"maxScore":3,"pct":0}],
     "strengths":[{"competency":"C3","noteAr":"قوة","noteEn":"strength"}],
     "gaps":[{"competency":"C1","noteAr":"فجوة","noteEn":"gap","exampleAr":"مثال","exampleEn":"example"}],
     "explanations":[{"stepNodeId":"n1","feedbackAr":"تعليل","feedbackEn":"why","ruleIds":["R1"]}],
     "recommendedNextScenarioId":"s2",
     "expertBridgeSuggestion":{"trigger":"competency_gap","serviceId":"svc","expertSlug":"x","expertName":"خبير","serviceTitle":"مراجعة","reason":"سبب","priceLabel":"20 KWD"},
     "historyPoints":[{"runIndex":1,"avgPct":40,"at":"2026-11-01"},{"runIndex":2,"avgPct":55,"at":"2026-12-01"}]}}
    """

    func testReportDecodesAndNeverNeedsThePrice() throws {
        let env = try KitAPI.decode(WReportEnvelope.self, from: Data(reportJSON.utf8))
        XCTAssertEqual(env.report.competencyBreakdown.count, 3)
        XCTAssertEqual(env.report.expertBridgeSuggestion?.serviceId, "svc")
        XCTAssertEqual(env.report.historyPoints?.last?.avgPct, 55)
        XCTAssertEqual(env.report.recommendedNextScenarioId, "s2")
        // The price label is not even decoded: the iPhone app never shows it (App Store 3.1.1).
        let mirror = Mirror(reflecting: env.report.expertBridgeSuggestion!)
        XCTAssertFalse(mirror.children.contains { $0.label == "priceLabel" })
    }

    func testReportIsCachedAndReadBackPerPerson() throws {
        let env = try KitAPI.decode(WReportEnvelope.self, from: Data(reportJSON.utf8))
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("wijaha-tests-" + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = KitStore(namespace: "wijaha", directory: dir)
        store.identity = "uid-A"
        store.save(env, key: "report|run_1")
        XCTAssertEqual(store.load(WReportEnvelope.self, key: "report|run_1")?.value, env)
        store.identity = "uid-B"
        XCTAssertNil(store.load(WReportEnvelope.self, key: "report|run_1"))
        store.identity = nil
        XCTAssertNil(store.load(WReportEnvelope.self, key: "report|run_1"))
    }

    // MARK: Radar: no invented values

    func testRadarAxesAreHonest() throws {
        let env = try KitAPI.decode(WReportEnvelope.self, from: Data(reportJSON.utf8))
        let axes = WRadar.axes(env.report.competencyBreakdown)
        XCTAssertEqual(axes.count, 7)
        XCTAssertEqual(axes.map(\.pct), [67, nil, 100, nil, 0, nil, nil])
        XCTAssertEqual(WRadar.polygon(axes)?.count, 3)
        // Fewer than three assessed axes: no polygon at all.
        XCTAssertNil(WRadar.polygon(WRadar.axes(Array(env.report.competencyBreakdown.prefix(2)))))
        XCTAssertNil(WRadar.polygon(WRadar.axes([])))
    }

    func testRadarGeometry() {
        let top = WRadar.point(index: 0, pct: 100)
        XCTAssertEqual(top.x, 0, accuracy: 1e-9); XCTAssertEqual(top.y, -1, accuracy: 1e-9)
        let half = WRadar.point(index: 0, pct: 50)
        XCTAssertEqual(half.y, -0.5, accuracy: 1e-9)
        XCTAssertEqual(WRadar.point(index: 3, pct: 400).x * WRadar.point(index: 3, pct: 400).x + WRadar.point(index: 3, pct: 400).y * WRadar.point(index: 3, pct: 400).y, 1, accuracy: 1e-9)  // clamped to 100
        XCTAssertEqual(WRadar.band(75), .strong); XCTAssertEqual(WRadar.band(74), .middle)
        XCTAssertEqual(WRadar.band(50), .middle); XCTAssertEqual(WRadar.band(49), .weak)
    }

    func testCompetencyNames() {
        XCTAssertEqual(WCompetency.label("C2", arabic: true), "C2 · الأسبقية والجلوس")
        XCTAssertEqual(WCompetency.label("C7", arabic: false), "C7 · Planning and coordination")
        XCTAssertEqual(WCompetency.label("C9", arabic: true), "C9 · C9")
    }

    // MARK: Home: parity with src/lib/understanding-preview.ts (expected values produced by running the TypeScript)

    private let vectors: [(String, Bool, [String])] = [
        ("عندنا وفد VIP من الصين بكرة بالمطعم، شنو نجهز؟", true, ["occ:delegation:وفد زائر", "country:country:الصين", "when:when:غداً", "venue:venue:مطعم", "level:level:كبار الضيوف"]),
        ("عندي عشاء رسمي، شلون أتصرف؟", true, ["occ:meal:مأدبة"]),
        ("بنزور شركاء تجاريين في بولندا، شنو نحتاج؟", true, ["occ:trip:زيارة للخارج", "country:country:بولندا", "venue:venue:شركة"]),
        ("يزورنا وفد من ٢٥ شخص يوم الأحد", true, ["occ:delegation:وفد زائر", "count:count:25 ضيوف"]),
        ("Our minister meets the ambassador of Japan tomorrow at the hotel with 12 guests", true, ["country:country:اليابان", "count:count:12 ضيوف", "when:when:غداً", "venue:venue:فندق", "level:level:رفيع المستوى · مراجعة خبير"]),
        ("a", true, []),
        ("abc", true, []),
        ("مرحبا بكم جميعا", true, []),
        ("توقيع مذكرة تفاهم في وزارة الخارجية الكويت الأسبوع القادم", true, ["occ:signing:توقيع اتفاقية", "country:country:الكويت", "when:when:الأسبوع القادم", "venue:venue:جهة حكومية"]),
        ("عندنا وفد VIP من الصين بكرة بالمطعم، شنو نجهز؟", false, ["occ:delegation:Visiting delegation", "country:country:China", "when:when:Tomorrow", "venue:venue:Restaurant", "level:level:VIP guests"]),
        ("عندي عشاء رسمي، شلون أتصرف؟", false, ["occ:meal:Formal meal"]),
        ("بنزور شركاء تجاريين في بولندا، شنو نحتاج؟", false, ["occ:trip:Trip abroad", "country:country:Poland", "venue:venue:Company"]),
        ("يزورنا وفد من ٢٥ شخص يوم الأحد", false, ["occ:delegation:Visiting delegation", "count:count:25 guests"]),
        ("Our minister meets the ambassador of Japan tomorrow at the hotel with 12 guests", false, ["country:country:Japan", "count:count:12 guests", "when:when:Tomorrow", "venue:venue:Hotel", "level:level:High level · expert review"]),
        ("a", false, []),
        ("abc", false, []),
        ("مرحبا بكم جميعا", false, []),
        ("توقيع مذكرة تفاهم في وزارة الخارجية الكويت الأسبوع القادم", false, ["occ:signing:Signing", "country:country:Kuwait", "when:when:Next week", "venue:venue:Government"]),
    ]

    func testUnderstandingPreviewMatchesTheWeb() {
        for (input, arabic, expected) in vectors {
            let got = WUnderstanding.preview(input, arabic: arabic).map { "\($0.key):\($0.icon):\($0.label)" }
            XCTAssertEqual(got, expected, "\(arabic ? "ar" : "en"): \(input)")
        }
    }

    func testEasternDigitsAreConverted() {
        XCTAssertEqual(WUnderstanding.toWestern("٠١٢٣٤٥٦٧٨٩ 10"), "0123456789 10")
    }

    // MARK: Routes

    func testRouteRules() {
        XCTAssertTrue(WRoute.isDeep(path: "/projects/abc", root: "/projects"))
        XCTAssertFalse(WRoute.isDeep(path: "/projects", root: "/projects"))
        XCTAssertFalse(WRoute.isDeep(path: "/projectsX", root: "/projects"))
        XCTAssertTrue(WRoute.isDeep(path: "/r/live", root: "/"))
        XCTAssertFalse(WRoute.isDeep(path: "/", root: "/"))
        XCTAssertFalse(WRoute.isDeep(path: "/tools", root: "/"))
        XCTAssertFalse(WRoute.isDeep(path: nil, root: "/projects"))
        XCTAssertFalse(WRoute.isDeep(path: "", root: "/projects"))
        XCTAssertTrue(WRoute.isRoot(path: "/practice", root: "/practice"))
        XCTAssertTrue(WRoute.isRoot(path: "/practice/", root: "/practice"))
        XCTAssertFalse(WRoute.isRoot(path: "/practice/s1", root: "/practice"))
        XCTAssertEqual(WTools.all.count, 13)
        XCTAssertEqual(Set(WTools.all.map(\.path)).count, 13)
    }

    func testPageDataDecoding() {
        let signedIn: [String: Any] = ["v": 1, "account": "u1", "authenticated": true, "locale": "en",
                                       "recentProjects": [["id": "p1", "title": "T"], ["id": "", "title": "bad"]]]
        let d = WPageData.decode(signedIn)
        XCTAssertEqual(d?.account, "u1"); XCTAssertEqual(d?.arabic, false); XCTAssertEqual(d?.recentProjects.map(\.id), ["p1"])
        XCTAssertNil(WPageData.decode(["v": 2]))
        XCTAssertNil(WPageData.decode(nil))
        let visitor = WPageData.decode(["v": 1, "account": NSNull(), "locale": "ar", "recentProjects": []])
        XCTAssertNil(visitor?.account); XCTAssertEqual(visitor?.arabic, true)
    }

    // MARK: The session the requests ride on (cookie bridge + identity-keyed cache are tested in KitTests)

    func testErrorsAreClassifiedForTheServersErrorShape() {
        // The server answers {"error":{"code":..,"message_key":..}}: a dictionary, not a string. No crash, a generic message.
        let body = Data(#"{"error":{"code":"FORBIDDEN","message_key":"errors.forbidden","ref":"abc12345"}}"#.utf8)
        XCTAssertEqual(KitAPI.classify(status: 403, body: body, session: nil), .forbidden(nil))
        XCTAssertEqual(KitAPI.classify(status: 404, body: body, session: nil), .notFound)
        XCTAssertEqual(KitAPI.classify(status: 500, body: body, session: nil), .server(500, nil))
    }
}

final class WijahaParityLogicTests: XCTestCase {
    private func suggestion(service: String, trigger: String) -> WExpertSuggestion {
        let json = """
        {"trigger":\(String(reflecting: trigger)),"serviceId":\(String(reflecting: service)),"expertSlug":"e","expertName":"خبير",
         "serviceTitle":"مراجعة","reason":"سبب","priceLabel":"10 KWD"}
        """
        return try! KitAPI.decode(WExpertSuggestion.self, from: Data(json.utf8))
    }

    func testExpertLinkEncodesLikeEncodeURIComponent() {
        let s = suggestion(service: "svc 1", trigger: "repeated_gap:C2&x=1/ج")
        XCTAssertEqual(WExpertLink.path(s), "/request/svc%201?trigger=repeated_gap%3AC2%26x%3D1%2F%D8%AC")
        XCTAssertEqual(WExpertLink.path(s, projectId: "p/1"), "/request/svc%201?trigger=repeated_gap%3AC2%26x%3D1%2F%D8%AC&projectId=p%2F1")
        XCTAssertEqual(WExpertLink.encode("a-b_c.d!e~f*g'h(i)"), "a-b_c.d!e~f*g'h(i)")
    }

    func testScenarioIconsRotateInThePageOrder() {
        XCTAssertEqual(WScenarioIcon.symbols.count, 6)
        XCTAssertEqual(WScenarioIcon.symbol(at: 0), WScenarioIcon.symbol(at: 6))
        XCTAssertEqual(WScenarioIcon.symbol(at: 1), "fork.knife")
        XCTAssertEqual(WScenarioIcon.symbol(at: -1), WScenarioIcon.symbols[5])
    }

    func testPassportStampRhythmMatchesThePage() {
        XCTAssertEqual(WPassport.delay(at: 0), 0.12, accuracy: 0.0001)
        XCTAssertEqual(WPassport.delay(at: 3), 0.12 + 3 * 0.36, accuracy: 0.0001)
        XCTAssertEqual(WPassport.delay(at: -2), 0.12, accuracy: 0.0001)
    }
}
