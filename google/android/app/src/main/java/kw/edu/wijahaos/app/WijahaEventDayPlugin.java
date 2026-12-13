package kw.edu.wijahaos.app;

import android.Manifest;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.messaging.FirebaseMessaging;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** User-initiated event-day sync. Only the fixed schedule and a push token go to the existing event-day endpoint. */
@CapacitorPlugin(name = "WijahaMoment", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class WijahaEventDayPlugin extends Plugin {
    private static final String PREFS = "wijaha.eventday";
    private static final String API = "https://wijaha.web.app/api/live-activity/eventday/register";
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static final Object OP_LOCK = new Object();

    @PluginMethod public void syncEventDay(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && !WijahaLiveNotice.allowed(getContext())) {
            requestPermissionForAlias("notifications", call, "afterPermission");
            return;
        }
        register(call);
    }

    @PermissionCallback private void afterPermission(PluginCall call) {
        if (WijahaLiveNotice.allowed(getContext())) register(call); else call.resolve();
    }

    private void register(PluginCall call) {
        final JSONObject body = new JSONObject();
        try {
            Context context = getContext();
            String runId = call.getString("runId", "");
            String template = call.getString("templateId", "");
            String schedule = call.getString("schedule", "");
            if (!WijahaLiveLogic.safeId(runId) || template.isEmpty() || schedule.isEmpty()) { call.reject("Invalid event-day card"); return; }
            android.content.SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            final long generation;
            final String activityId, previous;
            final boolean sameEvent;
            synchronized (OP_LOCK) {
                generation = prefs.getLong("operationGeneration", 0) + 1;
                String existingActivityId = runId.equals(prefs.getString("sourceRunId", "")) ? prefs.getString("activityId", "") : "";
                sameEvent = !existingActivityId.isEmpty();
                activityId = sameEvent ? existingActivityId : java.util.UUID.randomUUID().toString();
                previous = prefs.getString("registration", null);
                body.put("activityId", activityId); body.put("templateId", template); body.put("schedule", schedule);
                body.put("delayMin", call.getInt("delayMin", 0)); body.put("emergency", call.getBoolean("emergency", false));
                body.put("arabic", call.getBoolean("arabic", true)); body.put("others", 0); body.put("alertOk", false);
                android.content.SharedPreferences.Editor edit = prefs.edit().putLong("operationGeneration", generation)
                    .putString("registration", body.toString()).putString("sourceRunId", runId).putString("activityId", activityId)
                    .putBoolean("remoteActive", false);
                if (!sameEvent) edit.putString("key", eventKey(activityId)).putLong("revision", 0).remove("eventAt").remove("hiddenKey");
                edit.apply();
            }
            if (!sameEvent && previous != null) IO.execute(() -> unregisterRegistration(context, previous));
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                if (!isCurrent(prefs, generation)) { call.resolve(); return; }
                if (!task.isSuccessful() || task.getResult() == null) { call.reject("Push registration unavailable"); return; }
                String token = task.getResult();
                String deviceKey = deviceKey(getContext());
                try { body.put("token", ""); body.put("androidToken", token); body.put("androidDeviceKey", deviceKey); }
                catch (Exception invalid) { call.reject("Push registration unavailable"); return; }
                IO.execute(() -> {
                    try {
                        if (!isCurrent(prefs, generation)) { call.resolve(); return; }
                        boolean remote = postRegistration(body);
                        if (remote) {
                            boolean current;
                            synchronized (OP_LOCK) {
                                current = isCurrent(prefs, generation);
                                if (current) {
                                    prefs.edit().putBoolean("remoteActive", true).apply();
                                    if (WijahaLiveNotice.allowed(context)) WijahaEventDayFcmService.showPinned(context, call.getBoolean("arabic", true));
                                }
                            }
                            if (current) call.resolve(); else { unregisterRegistration(context, body.toString()); call.resolve(); }
                        } else call.reject("Event-day sync unavailable");
                    } catch (Exception network) { call.reject("Event-day sync unavailable"); }
                });
            });
        } catch (Exception invalid) { call.reject("Invalid event-day card"); }
    }

    @PluginMethod public void endEventDay(PluginCall call) {
        String requested = call.getString("runId", "");
        android.content.SharedPreferences p = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (requested.isEmpty() || requested.equals(p.getString("sourceRunId", ""))) stopFromNotification(getContext());
        call.resolve();
    }

    static String deviceKey(Context context) {
        android.content.SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String key = p.getString("deviceKey", null);
        if (key != null) return key;
        byte[] bytes = new byte[32]; new SecureRandom().nextBytes(bytes); StringBuilder out = new StringBuilder(64);
        for (byte b : bytes) out.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
        key = out.toString(); p.edit().putString("deviceKey", key).apply(); return key;
    }

    private static String eventKey(String runId) { return sha256(sha256("eventday:" + runId)); }
    private static String sha256(String input) {
        try {
            byte[] bytes = java.security.MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder(64); for (byte b : bytes) out.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
            return out.toString();
        } catch (Exception e) { return ""; }
    }

    static void refreshRegistration(Context context, String token) {
        if (token == null || token.length() < 80 || token.length() > 4096) return;
        android.content.SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        final String raw;
        final long generation;
        synchronized (OP_LOCK) { raw = p.getString("registration", null); generation = p.getLong("operationGeneration", 0); }
        if (raw == null) return;
        IO.execute(() -> {
            try {
                if (!isCurrent(p, generation)) return;
                JSONObject body = new JSONObject(raw).put("token", "").put("androidToken", token).put("androidDeviceKey", deviceKey(context));
                if (postRegistration(body) && !isCurrent(p, generation)) unregisterRegistration(context, raw);
            } catch (Exception ignored) { }
        });
    }

    static void stopFromNotification(Context context) {
        android.content.SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String key, raw;
        synchronized (OP_LOCK) {
            nextGeneration(p);
            key = p.getString("key", ""); raw = p.getString("registration", null);
            p.edit().remove("registration").remove("activityId").remove("sourceRunId").putBoolean("remoteActive", false).putString("hiddenKey", key).apply();
            WijahaEventDayFcmService.cancel(context);
        }
        if (raw == null) return;
        IO.execute(() -> unregisterRegistration(context, raw));
    }

    private static long nextGeneration(android.content.SharedPreferences prefs) {
        synchronized (OP_LOCK) {
            long generation = prefs.getLong("operationGeneration", 0) + 1;
            prefs.edit().putLong("operationGeneration", generation).apply();
            return generation;
        }
    }

    private static boolean isCurrent(android.content.SharedPreferences prefs, long generation) {
        synchronized (OP_LOCK) { return prefs.getLong("operationGeneration", 0) == generation; }
    }

    private static void unregisterRegistration(Context context, String raw) {
        try {
            JSONObject registration = new JSONObject(raw);
            String activityId = registration.optString("activityId", "");
            if (!activityId.matches("[A-Za-z0-9-]{8,64}")) return;
            JSONObject body = new JSONObject().put("activityId", activityId).put("androidDeviceKey", deviceKey(context));
            HttpURLConnection connection = (HttpURLConnection) new URL("https://wijaha.web.app/api/live-activity/eventday/android-unregister").openConnection();
            connection.setRequestMethod("POST"); connection.setConnectTimeout(8000); connection.setReadTimeout(8000); connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json"); connection.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));
            connection.getResponseCode(); connection.disconnect();
        } catch (Exception ignored) { }
    }

    private static boolean postRegistration(JSONObject body) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(API).openConnection();
        connection.setRequestMethod("POST"); connection.setConnectTimeout(8000); connection.setReadTimeout(8000);
        connection.setDoOutput(true); connection.setRequestProperty("Content-Type", "application/json");
        connection.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));
        int status = connection.getResponseCode();
        if (status < 200 || status >= 300) { connection.disconnect(); return false; }
        java.io.InputStream input = connection.getInputStream();
        java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
        byte[] buffer = new byte[1024]; int read;
        while ((read = input.read(buffer)) > 0) output.write(buffer, 0, read);
        input.close(); connection.disconnect();
        JSONObject result = new JSONObject(output.toString(StandardCharsets.UTF_8.name()));
        return result.optBoolean("remote", true);
    }
}
