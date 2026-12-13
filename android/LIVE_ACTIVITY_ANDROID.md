# Android live run notice

The practice notice follows an active run after the page sends its state to the native plugin. It does not start remotely while the app is closed. Android 16 may promote the ongoing notice; earlier versions show a normal notification.

The event-day notice can receive data-only FCM updates after the user pins the event card. It uses the event-day schedule already stored for iPhone, fixed state fields, and a per-install device proof. The feature flag `WIJAHA_ANDROID_LIVE_FCM` is off by default. Apply `drizzle/0004_eventday_android_fcm.sql`, deploy the server, then enable the flag explicitly. No alert sound is sent for Android event-day cards. Firebase config is local and ignored by Git.

The public lock-screen version contains only “وجاهة · لديك تحديث” or “WIJAHA · You have an update”. The run title, step and report state remain private.

No app build was uploaded to Google Play. Device delivery, Doze and screenshot behavior remain unverified. Server deployment and feature-flag activation remain the owner's step.
