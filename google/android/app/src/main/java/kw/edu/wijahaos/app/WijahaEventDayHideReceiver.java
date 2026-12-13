package kw.edu.wijahaos.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class WijahaEventDayHideReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        WijahaEventDayPlugin.stopFromNotification(context);
    }
}
