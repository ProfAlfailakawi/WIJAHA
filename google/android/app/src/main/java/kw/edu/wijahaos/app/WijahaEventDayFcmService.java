package kw.edu.wijahaos.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.util.Log;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.security.MessageDigest;
import java.util.Map;
import kw.edu.livekit.LiveChannels;
import kw.edu.livekit.LiveFcm;
import kw.edu.livekit.LiveNotificationBuilder;

/** Receives only data messages; validates binding, expiry and monotonic revision before touching the one card. */
public class WijahaEventDayFcmService extends FirebaseMessagingService {
    private static final String PREFS = "wijaha.eventday";
    private static final String CHANNEL = "wijaha_eventday";
    private static final int ID = 4301;
    private static final String TAG = "WijahaEventDay";

    @Override public void onNewToken(String token) {
        super.onNewToken(token);
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("fcmToken", token).apply();
        WijahaEventDayPlugin.refreshRegistration(this, token);
    }

    @Override public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();
        LiveFcm.Event parsed = LiveFcm.parse(data, System.currentTimeMillis());
        if (parsed == null || !"eventday".equals(parsed.kind) || !parsed.key.matches("[a-f0-9]{64}")) return;
        android.content.SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (!constantEquals(hash(WijahaEventDayPlugin.deviceKey(this)), data.get("liveDeviceKeyHash"))) return;
        if (parsed.key.equals(prefs.getString("hiddenKey", ""))) return;
        if (!parsed.key.equals(prefs.getString("key", ""))) return;
        long revision = number(data.get("liveRevision"), 0, Long.MAX_VALUE);
        long eventAt = number(data.get("liveAt"), 0, Long.MAX_VALUE);
        long now = System.currentTimeMillis();
        long noticeUntil;
        try { noticeUntil = Long.parseLong(data.get("liveStaleAt")); }
        catch (Exception invalidExpiry) { return; }
        if (noticeUntil <= now || noticeUntil > now + 9L * 60 * 60 * 1000) return;
        String priorKey = prefs.getString("key", "");
        if (eventAt < prefs.getLong("eventAt", 0) || (parsed.key.equals(priorKey) && revision <= prefs.getLong("revision", 0))) return;
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        if ("end".equals(parsed.action)) {
            prefs.edit().putLong("revision", revision).putLong("eventAt", eventAt).remove("key").remove("registration")
                .remove("activityId").remove("sourceRunId").putBoolean("remoteActive", false).apply(); cancel(this); return;
        }
        String phase = data.get("livePhase");
        if (!("before".equals(phase) || "running".equals(phase) || "between".equals(phase) || "done".equals(phase))) return;
        boolean ar = "1".equals(data.get("liveArabic"));
        String title = ar ? ("running".equals(phase) ? "يوم الفعالية · جارٍ" : "يوم الفعالية") : ("running".equals(phase) ? "Event day · in progress" : "Event day");
        int index = (int) number(data.get("liveIndex"), 0, 23) + 1;
        int count = (int) number(data.get("liveCount"), 1, 24);
        String detail = "done".equals(phase) ? (ar ? "انتهت الفعالية" : "Event finished") : ar ? "الموقف " + index + " من " + count : "Situation " + index + " of " + count;
        LiveChannels.ensure(this, CHANNEL, CHANNEL + "_alert", ar ? "يوم الفعالية" : "Event day", ar ? "موعد الفعالية" : "Event alert");
        try {
            NotificationManagerCompat.from(this).cancel(ID);
            android.app.Notification n = buildNotice(this, title, detail, noticeUntil, ar);
            NotificationManagerCompat.from(this).notify(ID, n);
            prefs.edit().putString("key", parsed.key).putLong("revision", revision).putLong("eventAt", eventAt).apply();
        } catch (SecurityException refused) { Log.w(TAG, "Notification permission was refused"); }
    }

    static void cancel(Context context) { NotificationManagerCompat.from(context).cancel(ID); }
    static void showPinned(Context context, boolean arabic) {
        LiveChannels.ensure(context, CHANNEL, CHANNEL + "_alert", arabic ? "يوم الفعالية" : "Event day", arabic ? "موعد الفعالية" : "Event alert");
        String title = arabic ? "يوم الفعالية" : "Event day";
        String detail = arabic ? "البطاقة مفعّلة" : "Your live card is active";
        android.app.Notification notice = buildNotice(context, title, detail, System.currentTimeMillis() + 9L * 60 * 60 * 1000, arabic);
        try { NotificationManagerCompat.from(context).notify(ID, notice); }
        catch (SecurityException refused) { Log.w(TAG, "Notification permission was refused"); }
    }
    private static android.app.Notification buildNotice(Context context, String title, String detail, long expiresAt, boolean arabic) {
        android.app.Notification publicVersion = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_wijaha_live).setContentTitle(arabic ? "وجاهة · لديك تحديث" : "WIJAHA · You have an update")
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).build();
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("https://wijaha.web.app/live"), context, MainActivity.class);
        android.app.PendingIntent tap = android.app.PendingIntent.getActivity(context, 4301, open,
            android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
        Intent hide = new Intent(context, WijahaEventDayHideReceiver.class);
        android.app.PendingIntent hideAction = android.app.PendingIntent.getBroadcast(context, 4302, hide,
            android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_wijaha_live).setContentTitle(title).setContentText(detail).setContentIntent(tap)
            .setOngoing(true).setOnlyAlertOnce(true).setSilent(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion).addAction(0, arabic ? "إخفاء" : "Hide", hideAction)
            .setTimeoutAfter(Math.max(1, expiresAt - System.currentTimeMillis())).build();
    }
    private static long number(String value, long min, long max) { try { long n = Long.parseLong(value); return n >= min && n <= max ? n : min; } catch (Exception e) { return min; } }
    private static String hash(String text) { try { byte[] b = MessageDigest.getInstance("SHA-256").digest(text.getBytes(java.nio.charset.StandardCharsets.UTF_8)); StringBuilder o = new StringBuilder(); for (byte x : b) o.append(String.format(java.util.Locale.ROOT, "%02x", x & 255)); return o.toString(); } catch (Exception e) { return ""; } }
    private static boolean constantEquals(String a, String b) { return a != null && b != null && MessageDigest.isEqual(a.getBytes(java.nio.charset.StandardCharsets.UTF_8), b.getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
}
