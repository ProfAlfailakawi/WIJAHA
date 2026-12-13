package kw.edu.wijahaos.app;

import android.Manifest;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import androidx.core.app.NotificationChannelCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * The simulation's ongoing notification. Android has no Live Activity; this is its counterpart, local only: the page
 * reports each step through the WijahaLive plugin, nothing is fetched and nothing is sent to a server. It removes itself
 * when it goes unused (setTimeoutAfter), when the app is opened fresh (a run does not survive its process), and on «إخفاء».
 */
final class WijahaLiveNotice {

    private static final String TAG = "WijahaLive";
    private static final String PREFS = "wijaha.live";
    private static final String CHANNEL = "wijaha_live";
    private static final int ID = 4301;

    private WijahaLiveNotice() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** True when a notification may be posted: below Android 13 always, above it only once the person allowed it. */
    static boolean allowed(Context context) {
        return Build.VERSION.SDK_INT < 33
            || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    static void hide(Context context, String runId) {
        if (eventDayPinned(context)) return;
        prefs(context).edit().putString("hidden", runId).apply();
        cancel(context);
    }

    static void cancel(Context context) {
        if (eventDayPinned(context)) return;
        NotificationManagerCompat.from(context).cancel(ID);
    }

    private static boolean eventDayPinned(Context context) {
        return context.getSharedPreferences("wijaha.eventday", Context.MODE_PRIVATE).getBoolean("remoteActive", false);
    }

    /** A new run begins: the person's earlier «إخفاء» no longer applies. */
    static void forgetHidden(Context context, String runId) {
        SharedPreferences p = prefs(context);
        if (!WijahaLiveLogic.hidden(runId, p.getString("hidden", ""))) p.edit().remove("hidden").apply();
    }

    static void show(Context context, WijahaLiveLogic.Run run, boolean finished) {
        if (eventDayPinned(context)) return;
        if (!allowed(context)) return;
        if (WijahaLiveLogic.hidden(run.runId, prefs(context).getString("hidden", ""))) return;
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        manager.createNotificationChannel(new NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
            .setName(run.arabic ? "المحاكاة الجارية" : "Practice in progress").build());

        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + MainActivity.APP_LINK_HOST + WijahaLiveLogic.path(run, finished)),
            context, MainActivity.class);
        Intent hide = new Intent(context, WijahaLiveHideReceiver.class).putExtra(WijahaLiveHideReceiver.RUN_ID, run.runId);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        String title = WijahaLiveLogic.label(run, finished, false);
        String text = finished ? WijahaLiveLogic.ready(run.arabic) : WijahaLiveLogic.step(run);
        // The public lock-screen version must never include run-specific state.
        android.app.Notification publicVersion = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher_foreground)
            .setContentTitle(run.arabic ? "وجاهة" : "WIJAHA")
            .setContentText(run.arabic ? "لديك تحديث" : "You have an update")
            .build();
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher_foreground)
            .setContentTitle(title)
            .setContentText(text)
            .setSubText(run.title.isEmpty() ? null : run.title)
            .setContentIntent(PendingIntent.getActivity(context, 0, open, flags))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .addAction(0, finished ? WijahaLiveLogic.report(run.arabic) : WijahaLiveLogic.open(run.arabic), PendingIntent.getActivity(context, 0, open, flags))
            .addAction(0, WijahaLiveLogic.hide(run.arabic), PendingIntent.getBroadcast(context, 1, hide, flags));
        if (finished) {
            builder.setOngoing(false).setAutoCancel(true).setTimeoutAfter(WijahaLiveLogic.FINISHED_STAYS_MS);
        } else {
            // The system's own timer counts up from the start; the bar moves one situation at a time. Android 16
            // «Live Updates» where the system grants it; an ordinary ongoing notification everywhere else.
            builder.setOngoing(true).setShowWhen(true).setUsesChronometer(true).setWhen(run.startedAtMs)
                .setProgress(run.total, run.position, false)
                .setTimeoutAfter(WijahaLiveLogic.TIMEOUT_AFTER_MS)
                .setRequestPromotedOngoing(true);
        }
        try {
            manager.notify(ID, builder.build());
        } catch (SecurityException refused) {
            Log.w(TAG, "notification refused: " + refused);
        }
    }
}
