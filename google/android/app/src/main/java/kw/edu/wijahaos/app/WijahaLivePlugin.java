package kw.edu.wijahaos.app;

import android.Manifest;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * The page's side of the simulation notification (src/native/liveSimulation.ts). The page tells it where the run is;
 * it posts or removes the notification. The first run asks for the notification permission once, at that moment.
 */
@CapacitorPlugin(name = "WijahaLive", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class WijahaLivePlugin extends Plugin {

    private static final String ASKED = "asked";

    private WijahaLiveLogic.Run read(PluginCall call) {
        return new WijahaLiveLogic.Run(call.getString("runId", ""), call.getInt("position", 1), call.getInt("total", 1),
            call.getLong("startedAtMs", System.currentTimeMillis()), Boolean.TRUE.equals(call.getBoolean("arabic", true)), call.getString("title", ""));
    }

    @PluginMethod
    public void update(PluginCall call) {
        post(call, false);
    }

    @PluginMethod
    public void finish(PluginCall call) {
        post(call, true);
    }

    private void post(PluginCall call, boolean finished) {
        Context context = getContext();
        WijahaLiveLogic.Run run = read(call);
        WijahaLiveNotice.forgetHidden(context, run.runId);
        if (!WijahaLiveNotice.allowed(context) && Build.VERSION.SDK_INT >= 33
            && !context.getSharedPreferences("wijaha.live", Context.MODE_PRIVATE).getBoolean(ASKED, false)
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            // Once per install: asked at the first run, a moment the person started themselves.
            context.getSharedPreferences("wijaha.live", Context.MODE_PRIVATE).edit().putBoolean(ASKED, true).apply();
            requestPermissionForAlias("notifications", call, finished ? "afterAskFinish" : "afterAskUpdate");
            return;
        }
        WijahaLiveNotice.show(context, run, finished);
        call.resolve();
    }

    @PermissionCallback
    private void afterAskUpdate(PluginCall call) {
        WijahaLiveNotice.show(getContext(), read(call), false);
        call.resolve();
    }

    @PermissionCallback
    private void afterAskFinish(PluginCall call) {
        WijahaLiveNotice.show(getContext(), read(call), true);
        call.resolve();
    }

    @PluginMethod
    public void end(PluginCall call) {
        WijahaLiveNotice.cancel(getContext());
        call.resolve(new JSObject());
    }
}
