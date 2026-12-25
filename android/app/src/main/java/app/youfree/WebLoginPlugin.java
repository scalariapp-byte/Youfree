package app.youfree;

import android.app.Activity;
import android.content.Intent;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Connexion YouTube par le navigateur intégré ; déconnexion = cookies effacés. */
@CapacitorPlugin(name = "WebLogin")
public class WebLoginPlugin extends Plugin {
    @PluginMethod
    public void login(PluginCall call) {
        if (!WebProfiles.supported()) {
            call.reject(WebProfiles.TOO_OLD);
            return;
        }
        startActivityForResult(call, new Intent(getContext(), WebLoginActivity.class), "onLogin");
    }

    @ActivityCallback
    private void onLogin(PluginCall call, ActivityResult r) {
        if (call == null) return;
        if (r.getResultCode() == Activity.RESULT_OK) call.resolve();
        else call.reject("Connexion annulée");
    }

    /** Ouvre Spotify : l'utilisateur s'y connecte, l'appli lit les listes affichées. */
    @PluginMethod
    public void spotify(PluginCall call) {
        startActivityForResult(call, new Intent(getContext(), SpotifyActivity.class).putExtra("url", call.getString("url", "")), "onSpotify");
    }

    @ActivityCallback
    private void onSpotify(PluginCall call, ActivityResult r) {
        if (call == null) return;
        JSObject o = new JSObject();
        o.put("json", r.getResultCode() == Activity.RESULT_OK ? SpotifyActivity.result : "");
        SpotifyActivity.result = "";
        call.resolve(o);
    }

    /** Cookies YouTube actuels (Google les renouvelle : ceux gardés à la connexion vieillissent). */
    @PluginMethod
    public void cookies(PluginCall call) {
        CookieManager cm = WebProfiles.cookies();
        String c = cm == null ? null : cm.getCookie("https://www.youtube.com");
        JSObject o = new JSObject();
        o.put("cookie", c == null ? "" : c);
        call.resolve(o);
    }

    @PluginMethod
    public void logout(PluginCall call) {
        CookieManager cm = WebProfiles.cookies();
        if (cm == null) {
            call.resolve();
            return;
        }
        cm.removeAllCookies(v -> {
            cm.flush();
            call.resolve();
        });
    }

    /** Compte actif de l'appli : sa session Google remplace la précédente. */
    @PluginMethod
    public void use(PluginCall call) {
        String id = call.getString("id", "");
        getActivity().runOnUiThread(() -> {
            WebProfiles.use(getContext(), id);
            call.resolve();
        });
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String id = call.getString("id", "");
        getActivity().runOnUiThread(() -> {
            WebProfiles.delete(id);
            call.resolve();
        });
    }

    /** Session refusée : youtube.com est ouvert sans l'afficher, le site renouvelle lui-même les cookies. */
    @PluginMethod
    public void refresh(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!WebProfiles.supported()) {
                call.resolve();
                return;
            }
            WebView w = new WebView(getActivity());
            WebProfiles.attach(w);
            w.getSettings().setJavaScriptEnabled(true);
            w.getSettings().setDomStorageEnabled(true);
            w.getSettings().setMediaPlaybackRequiresUserGesture(true);
            w.getSettings().setUserAgentString(w.getSettings().getUserAgentString().replace("; wv", "").replaceAll("Version/[\\d.]+ ", ""));
            boolean[] over = { false };
            Runnable end = () -> {
                if (over[0]) return;
                over[0] = true;
                CookieManager cm = WebProfiles.cookies();
                if (cm != null) cm.flush();
                w.destroy();
                call.resolve();
            };
            w.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                    return !"https".equals(r.getUrl().getScheme());
                }

                @Override
                public void onPageFinished(WebView v, String url) {
                    v.postDelayed(end, 3000);
                }
            });
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(end, 12000);
            w.loadUrl("https://m.youtube.com/");
        });
    }
}
