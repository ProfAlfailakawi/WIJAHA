import Foundation
import UIKit
import UserNotifications
#if canImport(ActivityKit)
import ActivityKit
#endif

// MARK: - The moment cards in the app: pinning from the page, one card per app, hide, permission, quiet hours, metrics
//
// The page (event day) or the app's own screens tell `WijahaMoments` what is going on; this decides what is on the Lock Screen.
// One card per app: the kit's `LivePriorityEngine` picks the one on top (see `WijahaMomentRules.candidate`), the others are the
// «+N» chip. A card the person hides stays hidden for that moment; the third hide of a kind asks once whether to stop it.
// The first pin asks once, in words, whether such updates are wanted (never at launch). Quiet hours take away the one sound.
// Counters stay on the phone: shown, hidden, tapped per kind, nothing else.

struct WijahaMomentRun: Codable, Equatable {
    var kind: String
    var runId: String
    var arabic: Bool
    var titles: [String]
    var startedAt: Date
    // event day
    var templateId: String?
    var schedule: String?
    var delayMin = 0
    var emergency = false
    var eventAt: Date?
    // plan, exam
    var index = 0
    var count = 0
    var ready = false
    var readyAt: Date?
}

@MainActor
enum WijahaMoments {
    private static let store = LiveCalmStore(prefix: "wijaha.moment")
    private static var runs: [String: WijahaMomentRun] {
        get { store.load("runs", default: [:]) }
        set { store.save(newValue, "runs") }
    }
    private static var settings: LiveCalmSettings {
        get { store.load("settings", default: LiveCalmSettings()) }
        set { store.save(newValue, "settings") }
    }
    private static var hideMemory: LiveHideMemory {
        get { store.load("hide", default: LiveHideMemory()) }
        set { store.save(newValue, "hide") }
    }
    private static var metrics: LiveMetrics {
        get { store.load("metrics", default: LiveMetrics()) }
        set { store.save(newValue, "metrics") }
    }
    private static var permission: LivePermissionState {
        get { store.load("permission", default: LivePermissionState()) }
        set { store.save(newValue, "permission") }
    }
    private static var shownKinds: Set<String> = []

    // MARK: The «شاشة القفل» page

    static func cardAllowed(_ kind: String) -> Bool { settings.cardAllowed(kind: kind) }

    /// What the page starts from: a kind stopped by the person's answer reads OFF there, so no switch shows «on» for a card
    /// that is not coming back.
    static func pageSettings() -> LiveCalmSettings {
        var current = settings
        for kind in hideMemory.stopped where !current.disabledCards.contains(kind) { current.setCard(kind, on: false) }
        if current != settings { settings = current }
        return current
    }

    /// An edit from the page: kept, a kind switched back on is no longer «stopped», and the Lock Screen follows at once.
    static func apply(_ edited: LiveCalmSettings) {
        let old = settings
        settings = edited
        var memory = hideMemory
        for kind in WijahaCardKinds.all where old.disabledCards.contains(kind) && !edited.disabledCards.contains(kind) { memory.resume(kind: kind) }
        hideMemory = memory
        if !edited.cardAllowed(kind: WijahaCardKinds.practice) { WijahaLive.end(notify: false) }
        Task { @MainActor in await recompute() }
    }

    static func record(_ event: LiveMetrics.Event, _ kind: String) {
        var m = metrics
        m.record(event, kind: kind, allowed: WijahaCardKinds.all)
        metrics = m
    }

    // MARK: From the page and the screens

    /// Anything the page sent; whatever does not fit is ignored whole.
    static func handle(_ raw: Any?) {
        guard let message = WijahaMomentMessage.parse(raw) else { return }
        let kind = message.kind.rawValue
        var all = runs
        if message.op == .end {
            if all[kind]?.runId == message.runId { all[kind] = nil; runs = all }
            Task { await recompute() }
            return
        }
        let previous = all[kind]
        var run = WijahaMomentRun(kind: kind, runId: message.runId, arabic: message.arabic, titles: message.titles,
                                  startedAt: previous?.runId == message.runId ? (previous?.startedAt ?? Date()) : Date())
        run.templateId = message.schedule?.templateId
        run.schedule = message.schedule?.wire
        run.delayMin = message.delayMin
        run.emergency = message.emergency
        run.eventAt = message.eventAt
        run.index = message.index
        run.count = message.count
        run.ready = message.ready
        run.readyAt = message.ready ? (previous?.readyAt ?? Date()) : nil
        all[kind] = run
        runs = all
        Task { @MainActor in
            if message.kind == .eventDay, WijahaMomentRules.isFirstSight(previousRunId: previous?.runId, run: message.runId) { await askOnce() }
            await recompute()
        }
    }

    /// The first pin is the first worthy moment: one question, once, and never at launch.
    private static func askOnce() async {
        // Switched off on the «شاشة القفل» page: nothing to ask.
        guard !settings.allOff else { return }
        let center = UNUserNotificationCenter.current()
        let current = await center.notificationSettings()
        let status: LivePermissionStatus = current.authorizationStatus == .notDetermined ? .notDetermined
            : (current.authorizationStatus == .denied ? .denied : .allowed)
        guard permission.decide(worthyEvent: true, status: status) == .ask else { return }
        var state = permission
        state.recordAsked(now: Date())
        permission = state
        let arabic = runs[WijahaCardKinds.eventDay]?.arabic ?? true
        let q = LivePermissionCopy.question(english: !arabic)
        let yes: Bool = await withCheckedContinuation { cont in
            guard let top = topController() else { cont.resume(returning: false); return }
            let alert = UIAlertController(title: nil, message: q.text, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: q.notNow, style: .cancel) { _ in cont.resume(returning: false) })
            alert.addAction(UIAlertAction(title: q.yes, style: .default) { _ in cont.resume(returning: true) })
            top.present(alert, animated: true)
        }
        var answered = permission
        answered.recordAnswer(yes: yes)
        permission = answered
        if yes { _ = try? await center.requestAuthorization(options: [.alert, .sound]) }
    }

    private static func topController() -> UIViewController? {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first { $0.activationState == .foregroundActive }
        var top = scene?.windows.first(where: \.isKeyWindow)?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }

    // MARK: Hide («إخفاء» on the card)

    static func hide(kind: String) async {
        guard WijahaCardKinds.all.contains(kind) else { return }
        var memory = hideMemory
        let eventKey = runs[kind]?.runId ?? kind
        let outcome = memory.hide(eventKey: eventKey, kind: kind, now: Date())
        hideMemory = memory
        record(.hidden, kind)
        await recompute()
        if case .askToStop = outcome { await askToStop(kind: kind) }
    }

    private static func askToStop(kind: String) async {
        let arabic = runs[kind]?.arabic ?? true
        let q = WijahaMomentWords.stopQuestion(arabic, kind: kind)
        let stop: Bool = await withCheckedContinuation { cont in
            guard let top = topController() else { cont.resume(returning: false); return }
            let alert = UIAlertController(title: nil, message: q.text, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: q.keep, style: .cancel) { _ in cont.resume(returning: false) })
            alert.addAction(UIAlertAction(title: q.stop, style: .destructive) { _ in cont.resume(returning: true) })
            top.present(alert, animated: true)
        }
        var memory = hideMemory
        memory.answerStop(kind: kind, stop: stop)
        hideMemory = memory
        if stop {
            var current = settings
            current.setCard(kind, on: false)
            settings = current
            await recompute()
        }
    }

    /// Everything goes (sign-out, the feature switched off).
    static func endAll() {
        runs = [:]
        Task { await recompute() }
    }

    static func observe() {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) { WijahaMomentHost.shared.coordinator.start() }
        #endif
        // Rebuild pending local alerts from the device's saved event run on every launch. The alert must not
        // depend on a web session still being alive or on a page having re-sent the run after startup.
        Task { @MainActor in await recompute() }
    }

    /// The app came to the front: the card says what is true now (the clock moved while it was away).
    static func appActive() { Task { await recompute() } }

    /// The practice simulation started, finished or left: who is on top may have changed.
    static func practiceChanged() { Task { await recompute() } }

    // MARK: One card per app

    static func recompute(now: Date = Date()) async {
        // 1. Forget what is over. A finished card stays its linger, then its run goes.
        var all = runs
        for (kind, run) in all {
            guard let k = WijahaMomentKind(rawValue: kind) else { all[kind] = nil; continue }
            if now.timeIntervalSince(run.startedAt) > WijahaMomentRules.maxAge { all[kind] = nil; continue }
            if let schedule = schedule(run), schedule.evaluate(at: now).phase == .done,
               now.timeIntervalSince(schedule.until) > WijahaMomentRules.linger(k) { all[kind] = nil }
            if k == .speech, let end = run.eventAt, now.timeIntervalSince(end) > WijahaMomentRules.planLinger { all[kind] = nil }
            if k == .plan, run.ready, let at = run.readyAt, now.timeIntervalSince(at) > WijahaMomentRules.linger(k) { all[kind] = nil }
        }
        if all != runs { runs = all }

        let eventRun = all[WijahaCardKinds.eventDay]

        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else {
            await syncEventStartNotification(run: eventRun, cardVisible: false, now: now)
            return
        }
        let host = WijahaMomentHost.shared
        // 2. Who competes: these runs, and the practice simulation when its own card is live.
        var candidates = all.values.compactMap { candidate($0, now: now) }
        let practiceOn = settings.cardAllowed(kind: WijahaCardKinds.practice)
        if !practiceOn { WijahaLiveHost.shared.endLiveCards() }
        let practiceLive = practiceOn && !WijahaLiveHost.shared.coordinator.cards().filter { $0.phase.isLive }.isEmpty
        if practiceLive { candidates.append(WijahaMomentRules.candidate(kind: WijahaCardKinds.practice, runId: "practice", final: false, endsAt: nil)) }
        let pick = LivePriorityEngine.pick(candidates, hide: hideMemory, settings: settings)
        let wanted = pick.primary.flatMap { $0.kind == WijahaCardKinds.practice ? nil : all[$0.kind] }
        // 3. The card: one, the winner; every other moment card goes.
        let plan = LiveReconcile.plan(host.coordinator.cards(), desired: wanted?.kind)
        for id in plan.forget { host.coordinator.unregister(id) }
        for id in plan.end { host.coordinator.end(host.coordinator.activity(id)) }
        if pick.primary?.kind == WijahaCardKinds.eventDay, practiceLive { WijahaLive.end(notify: false) }
        guard let run = wanted, let kind = WijahaMomentKind(rawValue: run.kind) else {
            await syncEventStartNotification(run: eventRun, cardVisible: eventDayCardVisible(runId: eventRun?.runId), now: now)
            return
        }
        guard host.coordinator.enabled else {
            await syncEventStartNotification(run: eventRun, cardVisible: false, now: now)
            return
        }
        let state = momentState(run, others: pick.othersCount, now: now)
        host.current = run
        let content = host.content(state, kind: kind, now: now)
        var keep = host.coordinator.activity(plan.keep)
        if let old = keep, WijahaMomentRules.needsNewCard(existingRunId: old.attributes.runId, run: run.runId) {
            // Another template or start time: the old card's fixed attributes and registration are wrong now. It goes first.
            host.coordinator.end(old)
            await old.end(nil, dismissalPolicy: .immediate)
            keep = nil
        }
        if let card = keep {
            host.coordinator.update(card, content: content)
        } else {
            if UIApplication.shared.applicationState == .active {   // iOS starts a local card only in the foreground
                host.coordinator.request(WijahaMomentAttributes(kind: run.kind, runId: run.runId, titles: run.titles), content: content)
                record(.shown, run.kind)
            }
        }
        await syncEventStartNotification(run: eventRun, cardVisible: eventDayCardVisible(runId: eventRun?.runId), now: now)
        #else
        await syncEventStartNotification(run: eventRun, cardVisible: false, now: now)
        #endif
    }

    private static func eventDayCardVisible(runId: String?) -> Bool {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *), let runId else { return false }
        let coordinator = WijahaMomentHost.shared.coordinator
        return coordinator.cards().contains { card in
            guard card.key == WijahaCardKinds.eventDay, card.phase.isLive else { return false }
            return coordinator.activity(card.id)?.attributes.runId == runId
        }
        #else
        return false
        #endif
    }

    private static func syncEventStartNotification(run: WijahaMomentRun?, cardVisible: Bool, now: Date) async {
        let center = UNUserNotificationCenter.current()
        let pending = await center.pendingNotificationRequests()
        let requestID = run.flatMap { WijahaNotificationRules.eventStartID(for: $0.runId) }
        for request in pending where WijahaNotificationRules.isEventStartID(request.identifier) && request.identifier != requestID {
            center.removePendingNotificationRequests(withIdentifiers: [request.identifier])
        }

        guard let run, let requestID, let eventAt = eventStart(run), eventAt > now else {
            if let requestID { center.removePendingNotificationRequests(withIdentifiers: [requestID]) }
            return
        }

        let delivered = await center.deliveredNotifications()
        let alreadyNotified = delivered.contains { $0.request.identifier == requestID }
        let eventHidden = !hideMemory.allows(eventKey: run.runId, kind: WijahaCardKinds.eventDay)
        let delivery = WijahaMomentRules.fallback(cardVisible: cardVisible, alreadyNotified: alreadyNotified,
                                                   alertOk: alertOk(run), eventHidden: eventHidden, settings: settings)
        guard case let .regularNotification(silent) = delivery else {
            center.removePendingNotificationRequests(withIdentifiers: [requestID])
            return
        }

        let notificationSettings = await center.notificationSettings()
        guard notificationSettings.authorizationStatus == .authorized || notificationSettings.authorizationStatus == .provisional
                || notificationSettings.authorizationStatus == .ephemeral,
              notificationSettings.alertSetting == .enabled else {
            center.removePendingNotificationRequests(withIdentifiers: [requestID])
            return
        }

        let content = UNMutableNotificationContent()
        content.title = WijahaMomentWords.alertTitle(run.arabic)
        content.body = WijahaMomentWords.alertBody(run.arabic)
        content.categoryIdentifier = WijahaNotificationRules.categoryID
        content.userInfo = ["destination": "live"]
        content.sound = silent ? nil : .default

        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = TimeZone(secondsFromGMT: 0)!
        var date = utc.dateComponents([.year, .month, .day, .hour, .minute, .second], from: eventAt)
        date.calendar = utc
        date.timeZone = utc.timeZone
        let trigger = UNCalendarNotificationTrigger(dateMatching: date, repeats: false)
        let request = UNNotificationRequest(identifier: requestID, content: content, trigger: trigger)
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            center.add(request) { error in
                if error != nil { print("[WIJAHA] Event-day notification could not be scheduled") }
                continuation.resume()
            }
        }
    }

    private static func eventStart(_ run: WijahaMomentRun) -> Date? {
        guard let eventAt = run.eventAt, let schedule = schedule(run),
              schedule.steps.contains(where: { abs($0.start.timeIntervalSince(eventAt)) <= 1 }) else { return nil }
        return eventAt
    }

    private static func schedule(_ run: WijahaMomentRun) -> WijahaEventSchedule? {
        guard let t = run.templateId, let w = run.schedule else { return nil }
        return WijahaEventSchedule(templateId: t, wire: w)
    }

    private static func candidate(_ run: WijahaMomentRun, now: Date) -> LiveCandidate? {
        guard let kind = WijahaMomentKind(rawValue: run.kind) else { return nil }
        if kind == .eventDay {
            guard let s = schedule(run), s.canPin(at: now) || s.evaluate(at: now).phase == .done else { return nil }
            let ev = s.evaluate(at: now)
            return WijahaMomentRules.candidate(kind: run.kind, runId: run.runId, final: ev.phase == .done, endsAt: ev.target)
        }
        return WijahaMomentRules.candidate(kind: run.kind, runId: run.runId, final: kind == .speech ? (momentState(run, others: 0, now: now).phase == .done) : run.ready, endsAt: kind == .speech ? run.eventAt : nil)
    }

    static func momentState(_ run: WijahaMomentRun, others: Int, now: Date) -> WijahaMomentState {
        switch WijahaMomentKind(rawValue: run.kind) ?? .eventDay {
        case .eventDay:
            let ev = schedule(run)?.evaluate(at: now)
                ?? WijahaEventSchedule.Evaluation(phase: .done, index: 0, count: 1, target: nil, since: now, until: now, nextChange: nil)
            return WijahaMomentRules.state(for: ev, delayMin: run.delayMin, emergency: run.emergency, others: others, arabic: run.arabic)
        case .plan:
            return WijahaMomentState(phase: run.ready ? .ready : .working, index: run.index, count: run.count, others: min(others, 9), arabic: run.arabic)
        case .speech:
            let ended = run.ready ? run.index == 0 : (run.eventAt.map { $0 <= now } ?? true)
            let phase: WijahaMomentState.Phase = ended ? .done : (run.ready ? .between : .running)
            return WijahaMomentState(phase: phase, index: run.index, count: run.count,
                target: phase == .running ? run.eventAt : nil,
                since: run.eventAt?.addingTimeInterval(-TimeInterval(run.count)), until: run.eventAt,
                others: min(others, 9), arabic: run.arabic)
        case .quiz:
            return WijahaMomentState(phase: .answering, index: run.index, count: run.count, others: min(others, 9), arabic: run.arabic)
        }
    }

    /// Whether the one sound may be made at the event's start (quiet hours, the person's switch).
    static func alertOk(_ run: WijahaMomentRun) -> Bool {
        guard let at = eventStart(run) else { return false }
        return WijahaMomentRules.alertAllowed(at: at, settings: settings)
    }

    static func schedule(forRegistration run: WijahaMomentRun) -> WijahaEventSchedule? { schedule(run) }
}

#if canImport(ActivityKit)
@available(iOS 16.2, *)
@MainActor
final class WijahaMomentHost: LiveHost {
    static let shared = WijahaMomentHost()
    /// The run the newest card was made from; the registration reads the sheet from it.
    var current: WijahaMomentRun?

    private(set) lazy var coordinator = LiveCoordinator(
        host: self,
        paths: LivePaths(register: WijahaMomentWire.registerPath, unregister: WijahaMomentWire.unregisterPath, prefix: "wijaha.moment"),
        transport: LiveTransport(baseURL: WijahaConfig.baseURL))

    func content(_ state: WijahaMomentState, kind: WijahaMomentKind, now: Date) -> ActivityContent<WijahaMomentState> {
        ActivityContent(state: state, staleDate: kind == .speech ? state.target : WijahaMomentRules.staleDate(state, now: now), relevanceScore: WijahaMomentRules.relevance(kind, state))
    }

    func liveKey(_ attributes: WijahaMomentAttributes) -> String { attributes.kind }

    func registration(_ activity: Activity<WijahaMomentAttributes>, token: String) -> [String: String]? {
        // Only the event day is pushed (a plan and an exam are the app's own); a finished card is never registered.
        guard activity.attributes.kind == WijahaCardKinds.eventDay, WijahaMoments.cardAllowed(WijahaCardKinds.eventDay), let run = current, run.runId == activity.attributes.runId,
              let schedule = WijahaMoments.schedule(forRegistration: run), !activity.content.state.isFinal else { return nil }
        return WijahaMomentWire.eventDayRegistration(
            activityID: activity.id, token: token, schedule: schedule, delayMin: run.delayMin, emergency: run.emergency,
            arabic: run.arabic, others: activity.content.state.others, alertOk: WijahaMoments.alertOk(run))
    }

    func startRegistration(token: String) -> [String: String]? { nil }

    func dismissedByPerson(key: String) {
        // A swipe is a hide of this moment (same memory as the button).
        Task { await WijahaMoments.hide(kind: key) }
    }
}
#endif
