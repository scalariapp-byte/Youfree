package app.youfree;

import android.content.Context;
import android.webkit.CookieManager;
import android.webkit.WebView;
import androidx.webkit.Profile;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.net.CookieHandler;
import java.net.URI;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * Un compte de l'appli = une session Google à part (cookies séparés).
 * "" : le premier compte, session d'origine du navigateur intégré.
 */
final class WebProfiles {
    private static final String PREFS = "vidzik-comptes", KEY = "actif";
    static final String TOO_OLD = "Plusieurs comptes Google : mets d’abord à jour « Android System WebView » (ou Chrome) dans le Play Store.";
    private static volatile String name = "";
    /** Lu depuis le réseau : préparé à l'avance sur le fil principal. Null : session impossible à séparer. */
    private static volatile CookieManager jar;

    private WebProfiles() {}

    static boolean supported() {
        return name.isEmpty() || WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
    }

    /** Fil principal. Au démarrage de l'appli, avant la première requête. */
    static void start(Context c) {
        select(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, ""));
        // Les cookies reçus vont au compte actif, et ceux déjà choisis par l'appli ne sont pas complétés par un autre compte.
        CookieHandler.setDefault(new CookieHandler() {
            @Override
            public Map<String, List<String>> get(URI uri, Map<String, List<String>> headers) {
                if (headers != null) for (String h : headers.keySet()) if ("cookie".equalsIgnoreCase(h)) return Collections.emptyMap();
                CookieManager cm = jar;
                String v = cm == null || uri == null ? null : cm.getCookie(uri.toString());
                return v == null ? Collections.emptyMap() : Collections.singletonMap("Cookie", Collections.singletonList(v));
            }

            @Override
            public void put(URI uri, Map<String, List<String>> headers) {
                CookieManager cm = jar;
                if (cm == null || uri == null || headers == null) return;
                for (Map.Entry<String, List<String>> e : headers.entrySet())
                    if ("set-cookie".equalsIgnoreCase(e.getKey()) && e.getValue() != null) for (String v : e.getValue()) cm.setCookie(uri.toString(), v);
            }
        });
    }

    /** Fil principal. */
    static void use(Context c, String id) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, id).commit();
        select(id);
    }

    private static void select(String id) {
        name = id != null && id.matches("[a-z0-9]{1,40}") ? id : "";
        jar = null;
        if (name.isEmpty()) jar = CookieManager.getInstance();
        else if (supported()) jar = ProfileStore.getInstance().getOrCreateProfile(name).getCookieManager();
        if (jar != null) jar.setAcceptCookie(true);
    }

    /** Session du compte actif, null si le téléphone ne sait pas les séparer. */
    static CookieManager cookies() {
        return jar;
    }

    /** Fil principal. Déconnecte un seul site : la session des autres (YouTube, TikTok, Spotify) reste. */
    static void forget(String... urls) {
        CookieManager cm = jar;
        if (cm == null) return;
        for (String url : urls) {
            String all = cm.getCookie(url), host = java.net.URI.create(url).getHost();
            if (all == null) continue;
            for (String c : all.split(";")) {
                String n = c.split("=", 2)[0].trim();
                if (n.isEmpty()) continue;
                String gone = n + "=; Max-Age=0; Path=/; Secure";
                cm.setCookie(url, gone);
                // Posé pour le domaine entier (« .youtube.com ») ou seulement pour cette adresse.
                for (String d = host; d.contains("."); d = d.substring(d.indexOf('.') + 1)) cm.setCookie(url, gone + "; Domain=." + d);
            }
        }
        cm.flush();
    }

    /** À appeler juste après la création de la fenêtre web, avant tout le reste. */
    static void attach(WebView w) {
        if (!name.isEmpty() && supported()) WebViewCompat.setProfile(w, name);
    }

    /** Fil principal. Efface la session d'un compte supprimé. */
    static void delete(String id) {
        if (id == null || !id.matches("[a-z0-9]{1,40}") || id.equals(name) || !WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) return;
        Profile p = ProfileStore.getInstance().getProfile(id);
        if (p == null) return;
        p.getCookieManager().removeAllCookies(null);
        p.getCookieManager().flush();
        try {
            ProfileStore.getInstance().deleteProfile(id);
        } catch (IllegalStateException inUse) {
            // Session ouverte depuis le lancement : cookies déjà effacés, le reste partira avec l'appli.
        }
    }
}
