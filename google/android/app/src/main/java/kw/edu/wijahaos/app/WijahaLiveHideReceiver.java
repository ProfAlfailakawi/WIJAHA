package kw.edu.wijahaos.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** «إخفاء» on the notification: this run's card only. The run itself goes on in the page. */
public class WijahaLiveHideReceiver extends BroadcastReceiver {

    static final String RUN_ID = "runId";

    @Override
    public void onReceive(Context context, Intent intent) {
        String runId = intent == null ? null : intent.getStringExtra(RUN_ID);
        WijahaLiveNotice.hide(context, runId == null ? "" : runId);
    }
}
