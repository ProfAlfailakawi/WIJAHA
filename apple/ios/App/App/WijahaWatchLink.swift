import Foundation

// MARK: - The Apple Watch: what the iPhone tells it
//
// What crosses (a `WatchSnapshot`, built by `WijahaWristBuilder`):
//   • the event-day run sheet the page pinned (`WijahaMomentRun`, already stored for the Lock Screen card: step times with
//     the page's delays applied, and the catalogue's step names). Read-only: the page owns the sheet;
//   • three counts the widgets already store (recent projects, practised today, the streak);
//   • for an expert or administrator, the number of new service requests.
// Never: an account, a cookie, a token, a project title, a guest, a venue, a score, which emergency is open.
// How it crosses is the kit's `WatchKitPhoneLink` (application context, complication transfer, answer to the watch's request).
// The watch makes no network calls. See apple/watch/README.md.

@MainActor
final class WijahaWatchLink {
    static let shared = WijahaWatchLink()
    static let handoffType = "com.dralfailakawi.wijaha.watch.open"

    private static let forgottenKey = "wijaha.watch.forgotten"
    private static let eventAccountKey = "wijaha.watch.eventAccount"
    private static let readAtKey = "wijaha.watch.readAt"
    private static let expertKey = "wijaha.watch.expert"
    private static let momentStore = LiveCalmStore(prefix: "wijaha.moment")

    private init() {
        WatchKitPhoneLink.shared.source = { [unowned self] now in self.snapshot(at: now) }
    }

    /// At launch, before anything else: the app may have been started in the background only to answer the watch.
    func activate() { WatchKitPhoneLink.shared.activate() }

    // MARK: What the app tells it

    /// The page published (a signed-in reading) or the practice card changed.
    func readingChanged() {
        UserDefaults.standard.removeObject(forKey: Self.forgottenKey)
        UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: Self.readAtKey)
        refreshExpertIfDue()
        WatchKitPhoneLink.shared.schedulePush()
    }

    /// The page pinned, changed or released the event-day run sheet (called after `WijahaMoments.handle`).
    func eventChanged() {
        if let account = WijahaNative.shared.account { UserDefaults.standard.set(account, forKey: Self.eventAccountKey) }
        WatchKitPhoneLink.shared.schedulePush()
    }

    /// Signed out, or another account: nothing of the last person stays on the watch either.
    func signedOut() {
        UserDefaults.standard.set(true, forKey: Self.forgottenKey)
        UserDefaults.standard.removeObject(forKey: Self.eventAccountKey)
        UserDefaults.standard.removeObject(forKey: Self.expertKey)
        WatchKitPhoneLink.shared.schedulePush()
    }

    // MARK: Building the snapshot

    private var zone: TimeZone { .current }

    /// The pinned event's steps, only while they belong to the person now signed in.
    private func eventSteps(account: String) -> (steps: [WijahaEventStep], delay: Int) {
        guard UserDefaults.standard.string(forKey: Self.eventAccountKey) == account else { return ([], 0) }
        let runs = Self.momentStore.load("runs", default: [String: WijahaMomentRun]())
        guard let run = runs[WijahaCardKinds.eventDay], let wire = run.schedule, let template = run.templateId,
              let schedule = WijahaEventSchedule(templateId: template, wire: wire) else { return ([], 0) }
        let titles = run.titles.count == schedule.steps.count ? run.titles : Array(repeating: "", count: schedule.steps.count)
        return (zip(schedule.steps, titles).map { WijahaEventStep(title: $1, start: $0.start, end: $0.end) }, run.delayMin)
    }

    func snapshot(at now: Date) -> WatchSnapshot? {
        let forgotten = UserDefaults.standard.bool(forKey: Self.forgottenKey)
        guard let account = WijahaNative.shared.account else {
            return WatchSnapshot.outgoing(reading: nil, forgotten: forgotten, at: now, zone: zone)
        }
        let briefing = WijahaShared.readBriefing().flatMap { $0.account == account ? $0 : nil }
        let practice = WijahaShared.readPractice().flatMap { $0.account == account ? $0 : nil }
        let event = eventSteps(account: account)
        let facts = WijahaWristFacts(delayMin: event.delay, newRequests: expertCount(account: account), projects: briefing?.count ?? 0,
                                     practisedToday: WijahaPracticeRules.practicedToday(practice, now: now),
                                     streak: WijahaPracticeRules.streak(practice, now: now))
        let stored = UserDefaults.standard.double(forKey: Self.readAtKey)
        let readAt = stored > 0 ? Date(timeIntervalSince1970: stored) : (briefing?.updatedAt ?? now)
        let reading = WijahaWristBuilder.snapshot(steps: event.steps, facts: facts, readAt: min(readAt, now), now: now, zone: zone)
        return WatchSnapshot.outgoing(reading: reading, forgotten: false, at: now, zone: zone)
    }

    // MARK: Experts: how many requests are new (a number only)

    private struct ExpertState: Codable {
        var account: String
        var isExpert: Bool
        var roleCheckedAt: Date
        var count: Int?
        var countAt: Date?
    }

    private var expertBusy = false
    private static let expertRoles: Set<String> = ["expert", "senior_reviewer", "platform_admin"]
    private static let roleEvery: TimeInterval = 24 * 3600
    private static let countEvery: TimeInterval = 60 * 60

    private func expertState(account: String) -> ExpertState? {
        UserDefaults.standard.data(forKey: Self.expertKey).flatMap { try? JSONDecoder().decode(ExpertState.self, from: $0) }.flatMap { $0.account == account ? $0 : nil }
    }

    private func expertCount(account: String) -> Int? {
        guard let s = expertState(account: account), s.isExpert else { return nil }
        return s.count
    }

    private func refreshExpertIfDue() {
        guard let account = WijahaNative.shared.account, !expertBusy else { return }
        let now = Date()
        var state = expertState(account: account) ?? ExpertState(account: account, isExpert: false, roleCheckedAt: .distantPast)
        let roleDue = now.timeIntervalSince(state.roleCheckedAt) > Self.roleEvery
        let countDue = state.isExpert && now.timeIntervalSince(state.countAt ?? .distantPast) > Self.countEvery
        guard roleDue || countDue else { return }
        expertBusy = true
        Task { @MainActor in
            defer { self.expertBusy = false }
            let api = WijahaNative.shared.api
            do {
                if roleDue {
                    struct Me: Decodable { struct A: Decodable { let platformRole: String? }; let actor: A? }
                    let me: Me = try await api.get("/api/auth/me")
                    state.isExpert = Self.expertRoles.contains(me.actor?.platformRole ?? "")
                    state.roleCheckedAt = now
                    if !state.isExpert { state.count = nil }
                }
                if state.isExpert {
                    // The existing admin overview (the page's own): only the number of requests marked new is kept.
                    struct Overview: Decodable { struct R: Decodable { let status: String? }; let serviceRequests: [R]? }
                    let o: Overview = try await api.get("/api/admin/overview", retries: 0)
                    state.count = (o.serviceRequests ?? []).filter { $0.status == "new" }.count
                    state.countAt = now
                }
                guard WijahaNative.shared.account == account else { return }
                if let data = try? JSONEncoder().encode(state) { UserDefaults.standard.set(data, forKey: Self.expertKey) }
                WatchKitPhoneLink.shared.schedulePush()
            } catch {
                // Offline, forbidden, a server hiccup: the watch keeps what it has; the next publish tries again.
            }
        }
    }

    // MARK: «افتح على الآيفون»

    /// The watch's handoff: a screen name (`live`, `practice`…), never a record. Anything else is ignored.
    static func open(activity: NSUserActivity) -> Bool {
        guard activity.activityType == handoffType else { return false }
        let route = (activity.userInfo?["route"] as? String) ?? ""
        guard WijahaLink.routes[route] != nil else { return true }
        _ = WijahaCompanion.shared.handle(url: WijahaLink.url(route))
        return true
    }
}
