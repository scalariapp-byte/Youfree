package app.youfree;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(YoutmusicDownloaderPlugin.class);
        registerPlugin(BackgroundPlaybackPlugin.class);
        registerPlugin(ShareTargetsPlugin.class);
        registerPlugin(GoogleAccountPlugin.class);
        registerPlugin(VoiceSearchPlugin.class);
        registerPlugin(DevicePlugin.class);
        registerPlugin(WebLoginPlugin.class);
        super.onCreate(savedInstanceState);
        // Accès offerts par Capacitor à toutes les pages intégrées, lecteurs tiers compris (écrire des cookies) : inutilisés ici.
        getBridge().getWebView().removeJavascriptInterface("CapacitorCookiesAndroidInterface");
        getBridge().getWebView().removeJavascriptInterface("CapacitorHttpAndroidInterface");
    }
}
