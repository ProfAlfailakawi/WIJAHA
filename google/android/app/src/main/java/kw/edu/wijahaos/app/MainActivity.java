package kw.edu.wijahaos.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Android App Links: the host verified by https://wijaha.web.app/.well-known/assetlinks.json */
    static final String APP_LINK_HOST = "wijaha.web.app";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The page reports the simulation's steps to this plugin (src/native/liveSimulation.ts).
        registerPlugin(WijahaLivePlugin.class);
        registerPlugin(WijahaEventDayPlugin.class);
        registerPlugin(NavShortcutsPlugin.class);
        super.onCreate(savedInstanceState);
        // Between the opening screen and the first paint: the page's own dark background, not a light flash.
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        if (night && getBridge() != null) getBridge().getWebView().setBackgroundColor(Color.parseColor("#0B1324"));
        // A simulation does not survive its process: a notification left by one that was killed goes now.
        if (savedInstanceState == null) WijahaLiveNotice.cancel(getApplicationContext());
        if (savedInstanceState == null) openAppLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openAppLink(intent);
    }

    /**
     * Mirrors the exclusions in apple-app-site-association for Android versions before 15,
     * which ignore the manifest's uri-relative-filter-group: such links go back to the browser.
     */
    static boolean staysInBrowser(Uri uri) {
        return false;
    }

    /** Loads a verified link (https://wijaha.web.app/...) inside the app, like a universal link on iOS. */
    private void openAppLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri uri = intent.getData();
        if (uri == null || !"https".equals(uri.getScheme()) || !APP_LINK_HOST.equalsIgnoreCase(uri.getHost())) return;
        // MainActivity is exported, so another app can send an explicit ACTION_VIEW for any URL on this
        // host (explicit intents skip the intent filter). Only the paths the manifest's App Links filter
        // claims open in the signed-in WebView; anything else goes to the browser.
        if (!AppLinkPaths.allows(uri.getPath(), uri.getPort()) || staysInBrowser(uri)) {
            openInBrowser(uri);
            return;
        }
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView != null) webView.post(() -> webView.loadUrl(uri.toString()));
    }

    private void openInBrowser(Uri uri) {
        Intent browser = new Intent(Intent.ACTION_VIEW, uri);
        browser.addCategory(Intent.CATEGORY_BROWSABLE);
        browser.setSelector(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_BROWSER));
        try {
            startActivity(browser);
        } catch (ActivityNotFoundException ignored) {
            // No browser installed: the app stays on its current page.
        }
    }
}
