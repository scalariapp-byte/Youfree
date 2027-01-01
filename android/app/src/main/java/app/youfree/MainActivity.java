package app.youfree;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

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

    private static final Pattern LINK = Pattern.compile("https?://[^\\s<>\"]+");

    /** Texte partagé vers l'appli : traité comme un lien touché. */
    private static Intent asLink(Intent i) {
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction())) return i;
        CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        Matcher m = LINK.matcher(t == null ? "" : t);
        // Sans lien : la page dit qu'elle n'en a pas trouvé.
        return i.setAction(Intent.ACTION_VIEW).setData(Uri.parse(m.find() ? m.group() : "https://aucun.lien/"));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(asLink(intent));
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        Intent from = asLink(getIntent());
        // Rouverte depuis les applis récentes : le lien de la dernière fois a déjà été vu.
        if (from != null && (from.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) setIntent(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setClass(this, MainActivity.class));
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
