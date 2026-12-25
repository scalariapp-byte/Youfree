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
        if (!WebProfiles.supported()) {
            call.reject(WebProfiles.TOO_OLD);
            return;
        }
        getActivity().runOnUiThread(WebSession::close);
        startActivityForResult(call, new Intent(getContext(), WebLoginActivity.class), "onLogin");
    }

    @ActivityCallback
    private void onLogin(PluginCall call, ActivityResult r) {
        if (call == null) return;
        WebSession.close();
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
        getActivity().runOnUiThread(() -> {
            WebSession.close();
            CookieManager cm = WebProfiles.cookies();
            WebProfiles.forget("https://www.youtube.com/", "https://m.youtube.com/", "https://studio.youtube.com/", "https://accounts.google.com/", "https://www.google.com/", "https://myaccount.google.com/");
            String c = cm == null ? null : cm.getCookie("https://www.youtube.com");
            // Session encore là (cookie posé autrement) : tout est effacé, une déconnexion doit déconnecter.
            if (c != null && (c.contains("SAPISID=") || c.contains("__Secure-3PAPISID="))) cm.removeAllCookies(v -> cm.flush());
            call.resolve();
        });
    }

    /** Site officiel (YouTube Studio, TikTok) avec la session du compte actif. */
    @PluginMethod
    public void site(PluginCall call) {
        if (!WebProfiles.supported()) {
            call.reject(WebProfiles.TOO_OLD);
            return;
        }
        String url = call.getString("url", "");
        if (!SiteActivity.known(url)) {
            call.reject("Adresse refusée");
            return;
        }
        Intent i = new Intent(getContext(), SiteActivity.class).putExtra("url", url).putExtra("before", call.getString("before", ""))
            .putExtra("title", call.getString("title", "")).putExtra("read", Boolean.TRUE.equals(call.getBoolean("read", false)));
        startActivityForResult(call, i, "onSite");
    }

    @ActivityCallback
    private void onSite(PluginCall call, ActivityResult r) {
        if (call == null) return;
        JSObject o = new JSObject();
        o.put("json", r.getResultCode() == Activity.RESULT_OK ? SiteActivity.result : "");
        o.put("tiktok", SiteActivity.tiktokSession());
        SiteActivity.result = "";
        call.resolve(o);
    }

    @PluginMethod
    public void logoutTiktok(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            SocialPane.drop("tiktok");
            WebProfiles.forget("https://www.tiktok.com/", "https://tiktok.com/");
            if (SiteActivity.tiktokSession()) call.reject("TikTok n’a pas pu être déconnecté : déconnecte-toi depuis ses réglages");
            else call.resolve();
        });
    }

    /** Compte actif de l'appli : sa session Google remplace la précédente. */
    @PluginMethod
    public void use(PluginCall call) {
        String id = call.getString("id", "");
        getActivity().runOnUiThread(() -> {
            WebSession.close();
            SocialPane.destroy();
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

    /** Demande faite avec le compte, par le navigateur où il est connecté. Seulement l'interface de YouTube. */
    @PluginMethod
    public void request(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://www.youtube.com/youtubei/")) {
            call.reject("Adresse refusée");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (!WebProfiles.supported()) {
                call.reject(WebProfiles.TOO_OLD);
                return;
            }
            WebSession.request(getContext(), url, call.getObject("headers", new JSObject()), call.getString("body", ""), o -> {
                if (o == null) {
                    call.reject("Pas de réponse");
                    return;
                }
                if (o.has("unsent")) {
                    call.reject("Pas envoyé", "UNSENT");
                    return;
                }
                JSObject r = new JSObject();
                r.put("status", o.optInt("status"));
                r.put("body", o.optString("body"));
                call.resolve(r);
            });
        });
    }

    /** Ce que montre une page de YouTube au compte connecté (sans l'afficher). */
    @PluginMethod
    public void page(PluginCall call) {
        String path = call.getString("path", "");
        if (!path.matches("|signin|profile|feed/(history|subscriptions)")) {
            call.reject("Page refusée");
            return;
        }
        boolean data = Boolean.TRUE.equals(call.getBoolean("data", false));
        getActivity().runOnUiThread(() -> {
            if (!WebProfiles.supported()) {
                call.reject(WebProfiles.TOO_OLD);
                return;
            }
            WebSession.page(getContext(), path, data, o -> {
                if (o == null) {
                    call.reject("YouTube injoignable");
                    return;
                }
                JSObject r = new JSObject();
                r.put("loggedIn", o.optBoolean("loggedIn"));
                r.put("index", o.optString("index", "0"));
                if (data) r.put("data", o.optString("data"));
                call.resolve(r);
            });
        });
    }
}
