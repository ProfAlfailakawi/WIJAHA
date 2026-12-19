# WIJAHA Live Activity (practice simulation)

One card, for one thing: a practice simulation that is running. Built on the shared `apple/LiveActivityKit`
(copied from Order's main; read its README before touching either copy). Android has an ongoing notification
for the same run (see below). The Mac app has none (see "Not applicable").

## What it shows

- Lock Screen, Smart Stack, Dynamic Island (compact, expanded, minimal): a state label («محاكاة جارية»), the
  scenario's catalogue title, "Situation N of M" with a step bar, and a running timer from the start of the run.
- Buttons: «افتح» (back into the simulation) and «إخفاء» (this card only). Once the run is over: «شاهد التقرير».
- When the last situation is answered the card becomes «اكتملت المحاكاة — تقرير الأداء جاهز» and the system
  removes it a few minutes later. The owner's decision: **no score, no percentage, no result** appears on the lock
  screen. Only that the report is ready.
- A card nobody has touched for 30 minutes goes stale: the timer stops and it says «متوقفة».
- Apple Watch Smart Stack: a designed small view (step and bar only), iOS 18+.
- Dynamic Type up to the first accessibility size, then the title and timer drop out; one VoiceOver sentence;
  Always-On display is dimmed with no running timer; the title is `privacySensitive` (redacted on a locked phone).
- Arabic and English: the layout direction follows the language the app wrote into the state; digits stay Latin.

## What it never shows or sends

No name, email, answer, score or result. The server stores, per card: a hash of the system's activity id, the
push token, step and total, start time, language, and bookkeeping times. Nothing about the person or the scenario.

## When it starts and ends

- Starts: when the person starts a simulation in the app (iOS foreground; a local card). Nothing else starts one,
  and the server never does. Every earlier card of the app goes first, a lingering «report ready» too, and the new one
  is requested only after they are gone: never two cards at once.
- One run owns the card (`WijahaLiveRunGuard`): a screen of an earlier run closing after the next one began, or a late
  step of it, changes nothing.
- Moves: the app updates it as the person moves between situations.
- Ends: «إخفاء»; leaving the simulation before the end; sign-out; the app being launched again (a run does not
  survive its process, so any card found at launch is ended); the system's own 8-hour limit; and, for a card
  nobody used for 45 minutes, a server wake-up that sends one low-priority `end` push (the app was killed).

## Server

`src/server/live/*`, routes `/api/live-activity/register`, `/api/live-activity/unregister` (rate-limited, mounted
before the snapshot hold so a card row never costs a bucket upload, 503 + Retry-After during a deploy freeze) and
`/internal/live-wake` (Cloud Tasks only: OIDC token of the trigger account with an audience on this service;
fails closed when not configured; 300/min ceiling in front of the check). The wake-up runs under a single owner;
concurrent wakes answer 204 at once and one follow-up run is guaranteed. One Cloud Task per 5-minute slot is booked
by the register call itself; a failed dispatch books a fallback wake. No always-on CPU, no Scheduler job.

Table: `live_activity_cards` (migration `0002_live_activity_cards`). Free tier only.

## Android

The practice notification remains local and client-driven. The event-day card now uses FCM data-only updates from the same
server schedule as iPhone (`WijahaEventDayPlugin`, `WijahaEventDayFcmService`, and `src/server/live/fcm.ts`). It is user-pinned
only; nothing starts while the app is closed. Android stores a random per-install proof locally; the server stores its hash,
the FCM token and a monotonic revision. Payloads contain fixed phase/index/count/language values only, never names, template
titles, venue, or free text. A single private notification ID is updated and ends with the server schedule. The feature flag
`WIJAHA_ANDROID_LIVE_FCM` is off by default; the owner deploys the server and applies migration `0004_eventday_android_fcm`
before enabling it. Android event-day alerts stay quiet until a user-facing alert preference exists. Version 1.0.3 / versionCode 5.

The small notification icon is a dedicated monochrome vector. `google-services.json` remains local/ignored and is not committed.
CI compiles Android; local Android Gradle was not run. No real-device, Doze, FCM-delivery, screenshot, or Google Play validation
was performed. The local practice notification's device validation is also still outstanding.

## Tests

- `src/server/live/live.test.ts` compares the server's contract output with the committed
  `apple/NativeTests/Tests/NativeCoreTests/wijaha-live-contract.json` and fails on any difference. After a deliberate
  contract change regenerate it with `UPDATE_LIVE_CONTRACT=1 npm test` and commit it with the Swift side.
- `src/native/liveCardLayout.test.ts` checks the card's source (what it reads, `privacySensitive` on the title, no timer
  on Always-On or at accessibility sizes, type caps), since the widget target is not rendered in CI.
- `WijahaLiveRunGuardTests` (swift test) cover the run ownership rules.

## What is still unverified

`swift test` (kit and NativeTests) passes, but the Xcode project was never built: the widget target, `WijahaCompanion`,
`WijahaPracticeScreens`, `AppDelegate` and the full App scheme are not compiled. No real push was sent and the setup
script was not run.

## Not applicable (and why)

- Server-driven updates while the app is closed apply only to the user-pinned event-day card. Practice simulation remains
  a conversation with the app on screen and has no push-to-update path.
- Push-to-start: nothing on the server starts a simulation.
- Mac app: Live Activities do not exist on macOS (the Mac mirrors iPhone activities in the menu bar by itself).
  `WMacSupport.swift` only had its `begin` signature kept in step.
- Real push verification: no real push was sent in any test. The APNs path is covered by fake senders and a
  contract JSON shared with the Swift tests.

## Deploy (not done in this PR)

1. Merge, then run `bash scripts/setup-live-activity-wake.sh` once (idempotent, least privilege, does not touch the
   Cloud Run service). It prints the exact deploy command. `bash scripts/setup-live-activity-wake.sh --check` is
   read-only (it only describes resources and prints the command); `bash scripts/test-setup-live-activity-wake.sh`
   self-checks the script against a fake `gcloud` and works on macOS bash 3.2.
2. Put the team's APNs `.p8` into Secret Manager (`wijaha-apns-key`) and re-run the script so the runtime account can read it.
3. Deploy ONLY with `gcloud builds submit --config cloudbuild.yaml` (freeze-and-snapshot), passing the env through
   `_DEPLOY_FLAGS` as the script prints. The env list inside it is joined with `^#^`, not `^@^`: the trigger account's
   email contains an `@`, which would split the value. A plain `gcloud run services update` can lose writes.
4. For every Apple upload, choose a build number greater than the latest build in App Store Connect. Android versionCode is 5.

# Phase 5: moment cards (event day, plan, exam)

One new Live Activity type (`WijahaMomentAttributes`, widget `WijahaMomentLiveActivity`) with three kinds, built on the kit's
calm charter. Shared rules and words: `Shared/WijahaMoment.swift`; the app side: `App/WijahaMoments.swift`; server:
`src/server/live/eventDay.ts`, `eventDayStore.ts`, routes `POST /api/live-activity/eventday/register|unregister`,
table `live_activity_eventday` (migration `drizzle/0003_live_activity_eventday.sql`, applied by `npm run db:migrate` at boot).

| Kind | Source | Pushed by the server | Sound |
| --- | --- | --- | --- |
| `eventday` | the page's «Keep on Lock Screen» (iPhone app only) | yes, one wake-up per step boundary, priority 5 | one, at the event's start, priority 10, only if quiet hours and the person's switch allow |
| `plan` | the app/page while a plan is written | no (the app moves it) | never |
| `quiz` | the exam screen | no | never |

Order when several compete (`WijahaMomentRules.candidate`, section 6.12): event day, then the practice simulation, then the exam,
then the plan; a card in its final state («done», «ready») only follows. One card is on the Lock Screen, the rest are the «+N»
chip («و٢ غيرها» / «+2 more»). Hide is remembered per run; the third hide of a kind asks once whether to stop it; the first pin
asks once (never at launch) whether such updates are wanted. Counters (shown and hidden per kind) stay on the phone; a tapped counter is not recorded yet (the card's links are plain deep links).

## Every string that can appear on a locked phone

Fixed phrases (ar / en): وجاهة / WIJAHA; افتح / Open; إخفاء / Hide; افتح الخطة / Open the plan; تبدأ بعد / Starts in;
التالي بعد / Next in; الخطوة N من M / Step N of M; تأخير N د / Delay N min (or تقديم / Ahead); خطة طوارئ مفتوحة / Emergency plan
open (a yes/no: never which emergency); طوارئ / Emergency; انتهى الجدول / Run sheet complete; يوم الفعالية / Event day;
آخر تحديث قديم / Last update is old; افتح وجاهة للتحديث / Open WIJAHA to refresh; خطتك / Your plan; الخطة جاهزة / Your plan is
ready; الاختبار / Exam; السؤال N من M / Question N of M; «و N غيرها» / «+N more»; the push alert (the one sound, server side since 2026-12-19): 🎬 بدأت الفعالية /
الخطوة N من M, 🎬 The event has started / Step N of M (numbers only; the local fallback notification keeps وجاهة / حان موعد بدء الفعالية). Digits and countdowns. The only free strings are the step
and stage names, from the page's own catalogue (`src/shared/tools/live.ts`), marked `privacySensitive` (redacted on a locked
phone), and the next step's name in the same way. Never shown or sent: guest names, a title the person typed, venue, answers,
scores, which emergency, any price. The server stores template id, times, delay, three flags and the push token, no names.

## Honest limits

- A countdown is the system's own `Text(timerInterval:)`. The kit's hero text is static, so a ticking timer needs its own view:
  between the target and the next push (at most the 30-second stale grace) the system timer would read 0:00. The card hides the
  countdown once the target has passed at render time and, at the stale date, says «last update is old / open WIJAHA».
- A card can be pinned at most six hours before the first step (the system ends a card after eight hours); a longer wait is not
  pinned. The practice simulation's own card carries no «+N» chip (its state is under the server contract); it is ended when the
  event-day card outranks it.
- Plan and exam cards have no page trigger in this PR (the Swift side, the widget and the rules
  are in place and tested; the page hook for them is the next step).

## Review round 1 changes
- The page ends the old run before syncing another and never syncs a sheet that belongs to another run. Leaving the page does NOT end the card; the pinned run is remembered (localStorage) and restored on return.
  The app makes a new card (not an update) when the run id of the same kind changes.
- The practice simulation's begin / finish / leave / end now call the moment engine, so event day and practice never show two cards.
- A failed, claimed or key-less event-day push backs off 30 s (5 min with no key), and an event-day store failure cannot break the
  practice chain. The sound is made only within two minutes of the event's start. The stale grace is 30 s.
- «Open» goes to `/live` (new route `live`). Lock Screen natural height measured at xxxLarge: 95 to 136 pt across all variants (limit 160).
- Charter rule 11 schedules one generic local event-start notification when there is no visible event-day Live Activity. iOS owns its
  delivery after the app closes; a muted or hidden run is suppressed, while quiet hours remove the sound.

## The page forgetting a card (orphans)
The page remembers its pinned run in localStorage (the real sheet as times, the delay, a yes/no for an open emergency, when it was
pinned). A record is dropped, and its run ended in the app, when the sheet is over or it is older than nine hours. If site data is
cleared or localStorage is unavailable, the page forgets the card but the card is not stuck: the server ends it at the last step and
it lingers ten minutes, the app drops a run older than nine hours, a swipe or «Hide» removes it, pinning the same run again takes it
over, and a different run replaces it (`needsNewCard`). A link to the same event restores the pin; a link to another event ends the
old card. The restore keeps the recorded sheet exactly (it is not rebuilt from the total delay).
