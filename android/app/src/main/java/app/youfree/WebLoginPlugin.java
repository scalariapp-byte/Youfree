package app.youfree;

import android.app.Activity;
import android.content.Intent;
import android.webkit.CookieManager;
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
        CookieManager cm = CookieManager.getInstance();
        String c = cm.getCookie("https://www.youtube.com");
        JSObject o = new JSObject();
        o.put("cookie", c == null ? "" : c);
        call.resolve(o);
    }

    @PluginMethod
    public void logout(PluginCall call) {
        CookieManager cm = CookieManager.getInstance();
        cm.removeAllCookies(v -> {
            cm.flush();
            call.resolve();
        });
    }
}
