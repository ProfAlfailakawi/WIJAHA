# وجاهة on Apple Watch (WIJAHA)

A companion of the iPhone app. Read-only except for the speaking timer. The watch has no sign-in, no network and no
`URLSession`: the iPhone hands over one ready reading (the shared kit in `apple/WatchKit`, see its `WRIST.md`).

## What the wrist shows

| Who | Page 1 (today) | Face / complication |
|---|---|---|
| Event organiser, event day | the step now, countdown to its end, next step, accumulated delay (read-only) | «الخطوة 4 من 12» |
| Event organiser, before the event | «الفعالية تبدأ بعد» + countdown | days/hours until |
| Speech trainer | speaking timer on page 2 | «تدريب اليوم: تم / لم يبدأ» |
| Any user | prep list: practised today, streak, number of projects | same |
| Expert / administrator | practice face for now (the new-requests count is not sent, see gaps) | «تدريب اليوم …» |

Never on the wrist: guest names or titles, scores, project titles, venues, which emergency is open, prices.

## Where the data comes from (no server change)

- Event day: the run sheet the page already pins for the Lock Screen card (`WijahaMomentRun` in `LiveCalmStore`
  prefix `wijaha.moment`): step times with the page's delays already applied, plus the catalogue's step names.
- Counts: the briefing and practice card the widgets already store.
- Expert: only the role is read (`GET /api/auth/me`, once a day, no retry storm). The «new requests» count is NOT read:
  expert request count needs a lightweight server count endpoint (server request, not done). `/api/admin/overview` writes an
  audit row on every call and reads the whole table, so it is not used.

## Haptics (all through the kit's single `WatchKitHaptic.play`)

- Event day: `reminder` one minute before a step ends (steps longer than 2 minutes), `call` when the step is over.
  One event id each; a cue more than 30 seconds late is consumed, never played. Only the kit's quiet hours 22:00-07:00 apply (the app does not pass `systemQuiet`, so Focus does not mute it). A delay added after a step's call has already played does not tap again (that cue id is taken). Apps must use a unique session id per timer run.
- Speaking timer: `reminder` at half time and at one minute before the end, `call` at the target (the kit's
  `WatchTimerCues`). The person started it, so quiet hours do not silence it. Session id is new for every run.

## Speaking timer and extended runtime

Apple allows `WKExtendedRuntimeSession` for self-care, mindfulness, physical therapy and alarm sessions only. None describes
a speech rehearsal, so none is declared. The timer runs while the app is in front (the person started it and the screen is
theirs); `WatchTimerCues.resume` plays at most the current cue if the app wakes late. Limit: if the wrist is lowered and the
app is suspended, the haptic may arrive late (up to the system's wake-up) or, past 30 seconds, not at all. The Action
button can start or stop the timer (`ToggleSpeechTimerIntent`, assign it in Watch Settings, Action button).

## Gaps (kept honest)

1. «التالي» and «تأخير 5 دقائق» are not on the wrist: the web has no endpoint for them (the delay is client-only page state),
   so the wrist is read-only with «افتح على الآيفون».
2. No interview data exists anywhere (no table, no endpoint), so «مقابلتك بعد ساعتين» is not built.
3. No speech report exists, so after a session the wrist says «انتهى التدريب» and opens the practice screen on the iPhone.
4. Expert «طلبات جديدة: N» is not built: it needs a lightweight server count endpoint (server request, not done); the face falls back to practice.
5. Nothing sends notifications yet, so the buttons «فتح» and «ذكّرني بعد 10» are registered for the category `WIJAHA_ALERT`
   and wait for the first sender.
