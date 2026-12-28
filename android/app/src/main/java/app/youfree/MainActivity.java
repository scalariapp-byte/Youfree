package app.youfree;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /**
     * Page gardée en vie après la fermeture de la fenêtre, tant qu'elle joue du son.
     * Sans cela, Android détruit la page avec la fenêtre et la musique s'arrête.
     */
    private static Bridge kept;

    interface Ready {
        void state(String json);
    }

    static boolean hasKept() {
        return kept != null;
    }

    static void dropKept() {
        Bridge b = kept;
        kept = null;
        if (b == null) return;
        b.onDestroy();
        b.onDetachedFromWindow();
    }

    /** Lit ce que joue la page gardée puis l'arrête ; la nouvelle fenêtre reprend au même endroit. */
    static void takeOver(Ready r) {
        if (kept == null) {
            r.state("");
            return;
        }
        boolean[] done = { false };
        Ready once = json -> {
            if (done[0]) return;
            done[0] = true;
            dropKept();
            r.state(json == null || json.equals("null") ? "" : json);
        };
        kept.getWebView().evaluateJavascript("window.__vidzikState?window.__vidzikState():null", once::state);
        // Page bloquée : on n'attend pas.
        new Handler(Looper.getMainLooper()).postDelayed(() -> once.state(""), 1500);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(YoutmusicDownloaderPlugin.class);
        registerPlugin(BackgroundPlaybackPlugin.class);
        registerPlugin(ShareTargetsPlugin.class);
        registerPlugin(GoogleAccountPlugin.class);
        registerPlugin(VoiceSearchPlugin.class);
        registerPlugin(DevicePlugin.class);
        registerPlugin(WebLoginPlugin.class);
        registerPlugin(SocialPlugin.class);
        registerPlugin(TelePlugin.class);
        super.onCreate(savedInstanceState);
        if (getBridge() == null) return;
        WebProfiles.start(this);
        // Accès offerts par Capacitor à toutes les pages intégrées, lecteurs tiers compris (écrire des cookies) : inutilisés ici.
        getBridge().getWebView().removeJavascriptInterface("CapacitorCookiesAndroidInterface");
        getBridge().getWebView().removeJavascriptInterface("CapacitorHttpAndroidInterface");
        // La page garde sa priorité quand elle n'est plus visible : Android la fermait en premier.
        if (android.os.Build.VERSION.SDK_INT >= 26) getBridge().getWebView().setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
    }

    @Override
    public void onDestroy() {
        SocialPane.destroy();
        if (bridge != null && PlaybackService.playing && kept == null) {
            // `bridge` vidé : la fenêtre se ferme sans détruire la page.
            kept = bridge;
            bridge = null;
        } else if (kept == null && PlaybackService.canStopNow()) {
            stopService(new Intent(this, PlaybackService.class));
        }
        super.onDestroy();
    }
}
